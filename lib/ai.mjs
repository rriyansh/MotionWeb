import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildChatSystemPrompt,
  buildFrontierMotionPrompt,
  buildLocalMotionPrompt,
  buildMotionRepairPrompt,
  buildReferenceAddendum,
} from "./prompts.mjs";
import { detectIntent } from "../public/studio-brief.mjs";
import { choices } from "../public/motion-kit.mjs";
import { composeStudio } from "../public/studio-scene.mjs";
import { renderKineticScript } from "./kinetic-script.mjs";
import { OllamaUnavailableError, streamCompletion } from "./providers.mjs";
import { isTaggedReasoningModel } from "./reasoning-stream.mjs";
import { asksForVisibleMotion, completeStylesheet, hasChangingKeyframes, sceneTokenBudget } from "./scene-output.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const memoryDir = path.resolve(__dirname, "..", "memory");
const rulesFile = path.join(memoryDir, "rules.md");

const DEFAULT_RULES = `- Always use "Google Sans", "DM Sans", sans-serif typography.
- Keep layouts balanced across 16:9, 9:16, and 1:1 using vmin units.
- Prefer smooth cubic-bezier(0.16, 1, 0.3, 1) easing over linear motion.`;

export function loadTasteRules() {
  try {
    if (fs.existsSync(rulesFile)) {
      return fs.readFileSync(rulesFile, "utf-8").trim();
    }
  } catch {
    // Fall back to defaults
  }
  return DEFAULT_RULES;
}

export function saveTasteRules(text) {
  fs.mkdirSync(memoryDir, { recursive: true });
  const clean = typeof text === "string" ? text.trim() : "";
  fs.writeFileSync(rulesFile, clean ? `${clean}\n` : "", "utf-8");
  return clean;
}

function appendTasteRule(rule) {
  const cleanRule = (rule || "").replace(/^[-•*]\s*/, "").trim();
  if (!cleanRule || cleanRule.length < 8 || cleanRule.length > 220) return false;

  const lines = loadTasteRules()
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.some((l) => l.toLowerCase().includes(cleanRule.toLowerCase()))) {
    return false;
  }

  lines.push(`- ${cleanRule}`);
  saveTasteRules(lines.slice(-20).join("\n"));
  return true;
}

function isSurgicalEditRequest(message) {
  const editPattern =
    /\b(change|edit|fix|update|tweak|modify|adjust|make it|faster|slower|bigger|smaller|replace|remove|only|just|shift|move|color|background|text|title|heading|font|speed|delay|badlo|hatao|bada|chota|sirf)\b/i;
  const freshPattern =
    /\b(from scratch|brand new|completely new|start over|new video|new animation|recreate)\b/i;
  const newDraftPattern = /^\s*(?:please\s+)?(?:create|generate|build|design)\s+(?!(?:it|this|that|the current)\b)/i;
  return editPattern.test(message) && !freshPattern.test(message) && !newDraftPattern.test(message);
}

function stripFences(code) {
  return (code || "")
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function sanitizeHtml(rawHtml) {
  if (!rawHtml) return "";
  return rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .trim();
}

function sanitizeCss(rawCss) {
  if (!rawCss) return "";
  return rawCss.replace(/<\/?style[^>]*>/gi, "").trim();
}

function extractOpenOrClosed(text, tag) {
  const openRe = new RegExp(`<${tag}>`, "i");
  const openMatch = openRe.exec(text);
  if (!openMatch) return { found: false, closed: false, content: "" };

  const start = openMatch.index + openMatch[0].length;
  const rest = text.slice(start);
  const closeRe = new RegExp(`<\\/${tag}>`, "i");
  const closeMatch = closeRe.exec(rest);

  if (closeMatch) {
    return { found: true, closed: true, content: stripFences(rest.slice(0, closeMatch.index)) };
  }

  return {
    found: true,
    closed: false,
    content: stripFences(rest.replace(/<\/?[a-z_]*$/i, "")),
  };
}

function splitFullHtmlDocument(rawHtml) {
  if (!rawHtml) return { html: "", css: "" };
  const styleMatches = [...rawHtml.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)];
  const extractedCss = styleMatches.map((m) => m[1].trim()).join("\n\n");

  const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const cleanHtml = (bodyMatch ? bodyMatch[1] : rawHtml)
    .replace(/<!DOCTYPE[^>]*>/gi, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<head[^>]*>[\s\S]*?<\/head>/gi, "")
    .replace(/<\/?(html|body)[^>]*>/gi, "")
    .trim();

  return { html: cleanHtml, css: extractedCss };
}

function extractFence(text, lang) {
  const match = text.match(new RegExp("```" + lang + "\\s*([\\s\\S]*?)```", "i"));
  return match ? match[1].trim() : "";
}

function applySearchReplacePatches(source, patchText) {
  if (!source || !patchText) return { applied: 0, code: source };

  let current = source.replace(/\r\n/g, "\n");
  const normalizedPatch = patchText.replace(/\r\n/g, "\n");
  const blockRegex = /<<<SEARCH\s*\n([\s\S]*?)\n===\s*\n([\s\S]*?)\n>>>/g;
  let applied = 0;

  const blocks = [...normalizedPatch.matchAll(blockRegex)];
  for (const match of blocks) {
    const searchBlock = match[1];
    const replaceBlock = match[2];

    if (searchBlock && current.includes(searchBlock)) {
      current = current.replace(searchBlock, replaceBlock);
      applied += 1;
      continue;
    }

    const srcLines = current.split("\n");
    const searchLines = searchBlock.split("\n").map((l) => l.trim());
    if (searchLines.length === 0) continue;

    for (let i = 0; i <= srcLines.length - searchLines.length; i++) {
      let ok = true;
      for (let j = 0; j < searchLines.length; j++) {
        if (srcLines[i + j].trim() !== searchLines[j]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        srcLines.splice(i, searchLines.length, replaceBlock);
        current = srcLines.join("\n");
        applied += 1;
        break;
      }
    }
  }

  return applied === blocks.length && applied > 0
    ? { applied, code: current }
    : { applied: 0, code: source };
}

function parseFinalMotionOutput(fullText, existingHtml, existingCss) {
  const analysisTag = extractOpenOrClosed(fullText, "analysis");
  const htmlTag = extractOpenOrClosed(fullText, "html_code");
  const cssTag = extractOpenOrClosed(fullText, "css_code");
  const patchHtmlTag = extractOpenOrClosed(fullText, "patch_html");
  const patchCssTag = extractOpenOrClosed(fullText, "patch_css");
  const altHtmlTag = extractOpenOrClosed(fullText, "html");
  const altCssTag = extractOpenOrClosed(fullText, "css");
  const voiceoverTag = extractOpenOrClosed(fullText, "voiceover");
  const memoryTag = extractOpenOrClosed(fullText, "memory_rule");
  const replyTag = extractOpenOrClosed(fullText, "reply");

  const incompleteHtml = [htmlTag, altHtmlTag].some(t => t.found && !t.closed);
  const incompleteCss = [cssTag, altCssTag].some(t => t.found && !t.closed);
  const failedPatch = [patchHtmlTag, patchCssTag].some(t => t.found && !t.closed);
  let patchFailed = failedPatch;
  let html = "";
  let css = "";
  let patched = false;

  if (patchHtmlTag.found && patchHtmlTag.closed) {
    const res = applySearchReplacePatches(existingHtml, patchHtmlTag.content);
    if (res.applied > 0) {
      html = res.code;
      patched = true;
    } else patchFailed = true;
  }

  if (patchCssTag.found && patchCssTag.closed) {
    const res = applySearchReplacePatches(existingCss, patchCssTag.content);
    if (res.applied > 0) {
      css = res.code;
      patched = true;
    } else patchFailed = true;
  }

  if (!html && !incompleteHtml) {
    html =
      (htmlTag.found ? htmlTag.content : "") ||
      (altHtmlTag.found ? altHtmlTag.content : "") ||
      extractFence(fullText, "html");
  }

  if (!css && !incompleteCss) {
    css =
      (cssTag.found ? cssTag.content : "") ||
      (altCssTag.found ? altCssTag.content : "") ||
      extractFence(fullText, "css");
  }

  if (html && (/<style/i.test(html) || /<body/i.test(html) || /<!DOCTYPE/i.test(html))) {
    const split = splitFullHtmlDocument(html);
    html = split.html;
    if (!css && split.css) css = split.css;
  }

  if (!html && !patched && !incompleteHtml) {
    const divMatch = fullText.match(/(<div[\s\S]*<\/div>)/i);
    if (divMatch) html = divMatch[1].trim();
  }

  return {
    analysis: analysisTag.found ? analysisTag.content.trim() : "",
    html: sanitizeHtml(html),
    css: sanitizeCss(css),
    voiceover: voiceoverTag.found ? voiceoverTag.content.trim() : "",
    memoryRule: memoryTag.found ? memoryTag.content.trim() : "",
    reply: replyTag.found ? replyTag.content.trim() : "",
    patched, incompleteHtml, incompleteCss, patchFailed,
  };
}

function countLines(str) {
  return str ? str.split("\n").length : 0;
}

function buildWorkflowAddendum({ tasteRules, allowPatching, duration, refFrameCount }) {
  const sections = [];

  if (tasteRules) {
    sections.push(`PERSISTENT USER TASTE RULES (Defaults only; current brief overrides these):\n${tasteRules}`);
  }

  if (refFrameCount > 0) {
    sections.push(buildReferenceAddendum(refFrameCount));
  }

  if (allowPatching) {
    sections.push(`SURGICAL EDIT MODE (PREFERRED FOR TARGETED CHANGES):
If only specific lines need to change, output <patch_html> and/or <patch_css> instead of rewriting untouched files:
<patch_css>
<<<SEARCH
exact existing lines
===
updated replacement lines
>>>
</patch_css>
For major redesigns, output complete <html_code> and <css_code>.`);
  }

  sections.push(`OPTIONAL EXTRA TAGS (include ONLY when relevant):
- <voiceover>If the user requests narration/voiceover, write a crisp script paced within ${duration}s.</voiceover>
- <memory_rule>If the user states a permanent style preference, distill it into one short rule.</memory_rule>`);

  return sections.join("\n\n");
}

export async function streamChat({
  message,
  studioBrief = "",
  studioLook,
  project,
  config,
  aiConfig,
  referenceFrames = [],
  signal,
  onEvent,
}) {
  if (/^\/script(?:\s|$)/i.test(message)) {
    if (referenceFrames.length) throw new Error("Remove the reference attachment to use /script locally.");
    return renderKineticScript(message, config.duration);
  }
  function draft(look, reason, title) {
    const scene = composeStudio(message.replace(/^\/studio\s*/i, ""), {
      ...look, literalTitle: title, duration: config.duration, fps: config.fps,
    });
    return { ...scene, intent:"code", reply:reason, codeUpdated:true, voiceover:null, memoryAdded:false };
  }
  if (/^\/studio(?:\s|$)/i.test(message)) {
    if (referenceFrames.length) throw new Error("Remove the reference attachment to compose locally.");
    return draft(studioLook, "Created an editable studio scene locally without a model.");
  }
  const hasRef = referenceFrames.length > 0;
  const intent = detectIntent(message, hasRef);
  const isCloudApi = aiConfig.mode === "api" && (Boolean(aiConfig.apiKey) || aiConfig.provider === "kilo");
  const tasteRules = loadTasteRules();

  const recentHistory = (project.history || []).slice(-8).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  let localModelNote = "";
  const complete = (request) => streamCompletion({
    ...request,
    onLocalModel: ({ model, requested, substituted }) => {
      const label = `Using installed Ollama model: ${model}`;
      if (substituted || model !== requested) {
        localModelNote = `${label}.`;
        onEvent({ type: "status", label });
      }
    },
  });
  const withLocalModelNote = (reply) => localModelNote ? `${localModelNote}\n\n${reply}` : reply;
  const isLocalUnavailable = (error) =>
    !signal?.aborted && aiConfig.mode === "local" && error instanceof OllamaUnavailableError;
  const unchanged = (reply) => ({
    intent, reply, html: project.html, css: project.css,
    voiceover: null, memoryAdded: false, codeUpdated: false,
  });

  if (intent === "chat") {
    onEvent({ type: "status", label: "Thinking..." });

    let fullReply;
    try {
      fullReply = await complete({
        aiConfig,
        signal,
        systemPrompt: `${buildChatSystemPrompt(config)}\n\nUSER PREFERENCES:\n${tasteRules}`,
        messages: [...recentHistory, { role: "user", content: message }],
        temperature: 0.65,
        maxTokens: 1024,
        onDelta: (delta) => onEvent({ type: "reply_delta", delta }),
      });
    } catch (error) {
      if (!isLocalUnavailable(error)) throw error;
      return unchanged("Ollama is unavailable. Studio Draft still works without a model. Describe a scene or send /studio followed by your brief.");
    }

    const trimmed = fullReply.trim();
    if (!trimmed) {
      throw new Error("Model returned an empty response. Check Settings > Test Key.");
    }

    return unchanged(withLocalModelNote(trimmed));
  }

  const isEdit = !hasRef && isSurgicalEditRequest(message) && Boolean(project.html && project.css);
  const offlineDraft = () => {
    if (isEdit || hasRef) return unchanged("Ollama is unavailable. The current scene is unchanged. Start Ollama to retry this request, or use /studio with a new, text-only scene brief.");
    onEvent({ type: "status", label: "Composing with the offline Studio Draft engine…" });
    return draft(studioLook, "Ollama is unavailable. Created an editable draft with Studio Draft, without a model or API key.");
  };
  const allowPatching = isCloudApi && isEdit;
  const attachImages = isCloudApi && aiConfig.provider !== "kilo" ? referenceFrames : [];
  if (hasRef && aiConfig.provider === "kilo" && isCloudApi) throw new Error("Kilo Free handles text only. Choose another provider for visual references.");

  onEvent({
    type: "phase",
    phase: "analysis",
    label: hasRef
      ? `Analyzing ${referenceFrames.length} keyframe(s)...`
      : isEdit
        ? "Planning edit..."
        : "Analyzing prompt...",
  });

  const basePrompt = isCloudApi
    ? buildFrontierMotionPrompt(config, message)
    : buildLocalMotionPrompt(config, message);

  // Only offer the compact output contract for self-contained, short requests.
  const canPlan = !hasRef && !isEdit && !studioBrief && [...message].length <= 100 &&
    /\b(saas|dashboard|kinetic|typography|brand|bento|mockup)\b/i.test(message);
  const planPrompt = canPlan ? `
For a brief that fits a sync dashboard, kinetic heading or abstract brand deck, prefer this alternative to HTML/CSS. Return only <studio_spec>{"scene":"type","title":"…","type":"wave"}</studio_spec>. The renderer supplies the animation and adaptive colors. Use only a short title copied from the request (max 64 characters), and optional values from ${JSON.stringify(choices)}. Use full code for custom copy, precise palette, media, audio, or other layouts.` : "";
  const systemPrompt = `${basePrompt}${planPrompt}\n\n${buildWorkflowAddendum({
    tasteRules,
    allowPatching,
    duration: config.duration,
    refFrameCount: attachImages.length,
  })}`;

  const includeCurrentCode = Boolean(project.html || project.css) && isEdit;
  const optionalDirection = studioBrief
    ? `\n\nOPTIONAL STUDIO DIRECTION (user-reviewed; follow the original request first):\n${studioBrief}`
    : "";
  const sourceRequest = optionalDirection
    ? `${message}${optionalDirection}

Before finalizing, compare your output with the original request above. Keep its literal content and constraints unchanged.`
    : message;
  const userPayload = includeCurrentCode
    ? `CURRENT HTML:\n${project.html}\n\nCURRENT CSS:\n${project.css}\n\nUSER REQUEST:\n${sourceRequest}`
    : `USER REQUEST:\n${sourceRequest}`;

  let fullText = "";
  let finishReason;
  let lastPhase = "analysis";
  let lastLabel = "";
  let lastAnalysisSent = "";
  const maxTokens = sceneTokenBudget(aiConfig);

  const emitPhase = (phase, label) => {
    if (phase !== lastPhase || label !== lastLabel) {
      lastPhase = phase;
      lastLabel = label;
      onEvent({ type: "phase", phase, label });
    }
  };

  let lastPreview = -Infinity;
  const publishPreview = () => {
    lastPreview = performance.now();
    const analysisSec = extractOpenOrClosed(fullText, "analysis");
    const htmlSec = extractOpenOrClosed(fullText, "html_code");
    const cssSec = extractOpenOrClosed(fullText, "css_code");
    const patchHtmlSec = extractOpenOrClosed(fullText, "patch_html");
    const patchCssSec = extractOpenOrClosed(fullText, "patch_css");
    const replySec = extractOpenOrClosed(fullText, "reply");

    if (analysisSec.found && analysisSec.content !== lastAnalysisSent) {
      lastAnalysisSent = analysisSec.content;
      onEvent({ type: "analysis", content: analysisSec.content });
    }

    if (replySec.found) {
      emitPhase("render", "Checking the scene…");
    } else if (patchCssSec.found || cssSec.found) {
      emitPhase("css", "Choreographing the transitions…");
    } else if (patchHtmlSec.found || htmlSec.found) {
      emitPhase("html", "Building the scene layers…");
    }
  };

  try {
    await complete({
      aiConfig,
      signal,
      systemPrompt,
      messages: [
        ...(isEdit || hasRef ? recentHistory : []),
        { role: "user", content: userPayload, images: attachImages },
      ],
      temperature: isCloudApi ? (isEdit ? 0.2 : 0.35) : 0.18,
      maxTokens,
      scene: true,
      onFinish: (reason) => { finishReason = reason; },
      onDelta: (delta) => {
        if (fullText.length + delta.length > 1024 * 1024) throw new Error("Generated scene exceeded the 1 MiB output limit. Previous scene kept.");
        fullText += delta;
        // Partial previews are cumulative, so streaming them every token adds
        // disproportionate parsing, serialization and browser repaint work.
        if (performance.now() - lastPreview >= 80) publishPreview();
      },
    });
  } catch (error) {
    if (isLocalUnavailable(error)) return offlineDraft();
    throw error;
  }
  if (signal?.aborted) throw signal.reason;
  publishPreview();

  const plan = canPlan && fullText.trim().match(/^<studio_spec>([\s\S]+)<\/studio_spec>$/i);
  if (plan) {
    let spec;
    try { spec = JSON.parse(plan[1]); } catch { /* rejected below */ }
    const title = typeof spec?.title === "string" ? spec.title.trim() : "";
    const literal = message.match(/["“]([^"”]+)["”]/u)?.[1];
    if (!title || !message.includes(title) || (literal && title !== literal) ||
        !choices.scene.includes(spec.scene)) {
      throw new Error("Invalid studio plan. Try Compose locally with a quoted title.");
    }
    return draft(spec, withLocalModelNote("Composed an editable scene from the model’s studio plan."), title);
  }

  let parsed = parseFinalMotionOutput(fullText, project.html, project.css);
  const motionRequired = !isEdit && asksForVisibleMotion(message);
  const validCss = css => completeStylesheet(css) && (!motionRequired || hasChangingKeyframes(css));
  if (finishReason === "content_filter") {
    throw new Error("The provider stopped generation before completing the scene. Previous scene kept.");
  }
  const invalidEdit = (output) => output.patchFailed || output.incompleteHtml || output.incompleteCss ||
    (output.css && !validCss(output.css));
  const retryEdit = isEdit && isCloudApi && finishReason === "length" &&
    (invalidEdit(parsed) || (!parsed.html && !parsed.css));
  if ((parsed.patchFailed || (isEdit && invalidEdit(parsed))) && !retryEdit) {
    throw new Error("The edit was incomplete or did not match the current scene. Previous scene kept.");
  }

  if (!isEdit && ((!parsed.html && validCss(parsed.css)) || (parsed.html && !validCss(parsed.css)))) {
    const target = parsed.html ? "css" : "html";
    const retained = target === "css" ? parsed.html : parsed.css;
    emitPhase(target, target === "css" ? "Repairing the timeline…" : "Completing the scene layers…");
    let repairedRaw, repairFinish;
    try {
      repairedRaw = await complete({
        aiConfig,
        signal,
        systemPrompt: buildMotionRepairPrompt(target, config, message),
        messages: [{ role: "user", content: `REQUEST: ${sourceRequest}\n\n${target === "css" ? "HTML" : "CSS"}:\n${retained}` }],
        temperature: 0.15,
        maxTokens,
        scene: true,
        onFinish: (reason) => { repairFinish = reason; },
        onDelta: () => {},
      });
    } catch (error) {
      if (isLocalUnavailable(error)) return offlineDraft();
      throw error;
    }
    if (repairFinish === "content_filter") {
      throw new Error("The provider stopped generation before completing the scene. Previous scene kept.");
    }
    const repaired = parseFinalMotionOutput(repairedRaw, "", "");
    parsed[target] = repaired[target];
    parsed.reply = repaired.reply || "";
  } else if (retryEdit || (isCloudApi && !isEdit &&
      (!parsed.html || !validCss(parsed.css)) &&
      (finishReason === "length" || parsed.incompleteHtml || parsed.incompleteCss ||
        (!fullText.trim() && isTaggedReasoningModel(aiConfig.model))))) {
    // An output cap can leave no usable half, especially when reasoning spent
    // the budget. Retry once with the same provider/model and original brief.
    // Never send discarded reasoning or incomplete source back to the provider.
    emitPhase("render", "Retrying with a compact scene…");
    let retryFinish;
    const retryRaw = await streamCompletion({
      aiConfig,
      signal,
      systemPrompt: retryEdit ? `Apply only the requested edit to the supplied scene. Keep untouched copy, selectors, assets, timing, and structure. Use complete <html_code>...</html_code> and/or <css_code>...</css_code> for each changed part; omit unchanged parts. No imports, scripts, analysis or wrappers outside those tags. Canvas: ${config.aspectRatio}, ${config.duration}s at ${config.fps}fps.`
        : `Build one complete, compact HTML/CSS motion scene. Canvas: ${config.aspectRatio}, ${config.duration}s at ${config.fps}fps. Preserve the user's exact copy and constraints. Start directly with <html_code> and close </html_code>; then return complete <css_code> and close </css_code>. Use an animated CSS keyframe if requested. Use no scripts, imports, analysis or explanation.`,
      messages: [{ role: "user", content: userPayload, images: attachImages }],
      temperature: 0.15,
      maxTokens,
      scene: true,
      onFinish: (reason) => { retryFinish = reason; },
      onDelta: () => {},
    });
    if (retryFinish === "content_filter") {
      throw new Error("The provider stopped generation before completing the scene. Previous scene kept.");
    }
    parsed = parseFinalMotionOutput(retryRaw, retryEdit ? project.html : "", retryEdit ? project.css : "");
    if (retryEdit && (invalidEdit(parsed) || (!parsed.html && !parsed.css))) {
      throw new Error("The edit was incomplete or did not match the current scene. Previous scene kept.");
    }
  }

  if (signal?.aborted) throw signal.reason;
  if ((parsed.css && !completeStylesheet(parsed.css)) ||
      (!isEdit && (!parsed.html || !validCss(parsed.css)))) {
    throw new Error("The model did not finish a complete animated scene. Previous scene kept. Try a model with a larger output limit or simplify the brief.");
  }

  if (!isEdit && parsed.html && parsed.css && /data-motion-safe\b/.test(parsed.html)) {
    if (!/data-motion-layout\s*=/.test(parsed.html)) {
      parsed.html = parsed.html.replace(/^(<(?:main|section|article|div)\b)/i, '$1 data-motion-layout="studio"');
    }
    if (/<(?:img|video)\b/i.test(parsed.html)) {
      parsed.css += '\n[data-motion-layout="studio"] :is(img,video):not([data-motion-decoration], [data-motion-decoration] *) { max-width:100%; max-height:100%; object-fit:contain; }';
    }
  }
  const codeUpdated = Boolean(parsed.html || parsed.css);
  const nextHtml = parsed.html || project.html;
  const nextCss = parsed.css || project.css;

  if (parsed.html) onEvent({ type: "html", content: nextHtml, lines: countLines(nextHtml) });
  if (parsed.css) onEvent({ type: "css", content: nextCss, lines: countLines(nextCss) });

  if (signal?.aborted) throw signal.reason;
  const memoryAdded = parsed.memoryRule ? appendTasteRule(parsed.memoryRule) : false;

  const finalReply =
    parsed.reply ||
    (parsed.patched
      ? "Updated."
      : codeUpdated
        ? "Preview updated."
        : "Could not extract HTML/CSS from model output.");

  return {
    intent,
    reply: withLocalModelNote(finalReply),
    analysis: parsed.analysis,
    html: nextHtml,
    css: nextCss,
    voiceover: parsed.voiceover || null,
    memoryAdded,
    codeUpdated,
    patched: parsed.patched,
  };
}
