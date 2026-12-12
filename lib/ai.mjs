import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildChatSystemPrompt,
  buildFrontierMotionPrompt,
  buildLocalMotionPrompt,
  buildReferenceAddendum,
} from "./prompts.mjs";
import { renderKineticScript } from "./kinetic-script.mjs";
import { streamCompletion } from "./providers.mjs";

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

function detectIntent(message, hasReference) {
  if (hasReference) return "code";
  const text = message.trim();
  const wordCount = text.split(/\s+/).length;

  const pureChatPattern =
    /^(hi+|hey+|hello+|yo+|sup|namaste|hlo|thanks|thank you|ok|okay|cool|nice|who are you|what can you do|how are you|help|test)[!?. ]*$/i;
  if (pureChatPattern.test(text)) {
    return "chat";
  }

  const codeKeywords =
    /\b(create|make|build|generate|design|animate|animation|video|intro|outro|promo|ad|scene|slide|page|change|update|edit|fix|improve|redesign|color|background|bg|text|title|headline|heading|font|faster|slower|bigger|smaller|add|remove|replace|html|css|fade|bounce|zoom|rotate|spin|glow|neon|logo|card|button|banner|reel|short|kinetic|typography|minimal|modern|glass|dark|light|black|white|purple|blue|gradient|transition|loop|frame|business|startup|product|launch|character|macbook|laptop|dashboard|voiceover|narration|bana|banao|banado|karo|kardo|badlo|hatao|daalo|bada|chota)\b/i;

  return codeKeywords.test(text) || wordCount >= 9 ? "code" : "chat";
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

  for (const match of normalizedPatch.matchAll(blockRegex)) {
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

  return { applied, code: current };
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

  let html = "";
  let css = "";
  let patched = false;

  if (patchHtmlTag.found && patchHtmlTag.content && existingHtml) {
    const res = applySearchReplacePatches(existingHtml, patchHtmlTag.content);
    if (res.applied > 0) {
      html = res.code;
      patched = true;
    }
  }

  if (patchCssTag.found && patchCssTag.content && existingCss) {
    const res = applySearchReplacePatches(existingCss, patchCssTag.content);
    if (res.applied > 0) {
      css = res.code;
      patched = true;
    }
  }

  if (!html) {
    html =
      (htmlTag.found ? htmlTag.content : "") ||
      (altHtmlTag.found ? altHtmlTag.content : "") ||
      extractFence(fullText, "html");
  }

  if (!css) {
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

  if (!html && !patched) {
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
    patched,
  };
}

function countLines(str) {
  return str ? str.split("\n").length : 0;
}

function buildWorkflowAddendum({ tasteRules, allowPatching, duration, refFrameCount }) {
  const sections = [];

  if (tasteRules) {
    sections.push(`PERSISTENT USER TASTE RULES (Always respect these):\n${tasteRules}`);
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
  const hasRef = referenceFrames.length > 0;
  const intent = detectIntent(message, hasRef);
  const isCloudApi = aiConfig.mode === "api" && Boolean(aiConfig.apiKey);
  const tasteRules = loadTasteRules();

  const recentHistory = (project.history || []).slice(-8).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  if (intent === "chat") {
    onEvent({ type: "status", label: "Thinking..." });

    const fullReply = await streamCompletion({
      aiConfig,
      signal,
      systemPrompt: `${buildChatSystemPrompt(config)}\n\nUSER PREFERENCES:\n${tasteRules}`,
      messages: [...recentHistory, { role: "user", content: message }],
      temperature: 0.65,
      maxTokens: 1024,
      onDelta: (delta) => onEvent({ type: "reply_delta", delta }),
    });

    const trimmed = fullReply.trim();
    if (!trimmed) {
      throw new Error("Model returned an empty response. Check Settings > Test Key.");
    }

    return {
      intent,
      reply: trimmed,
      html: project.html,
      css: project.css,
      voiceover: null,
      memoryAdded: false,
      codeUpdated: false,
    };
  }

  const isEdit = !hasRef && isSurgicalEditRequest(message) && Boolean(project.html && project.css);
  const allowPatching = isCloudApi && isEdit;
  const attachImages = isCloudApi ? referenceFrames : [];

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
    ? buildFrontierMotionPrompt(config)
    : buildLocalMotionPrompt(config);

  const systemPrompt = `${basePrompt}\n\n${buildWorkflowAddendum({
    tasteRules,
    allowPatching,
    duration: config.duration,
    refFrameCount: attachImages.length,
  })}`;

  const includeCurrentCode = Boolean(project.html || project.css) && isEdit;
  const userPayload = includeCurrentCode
    ? `CURRENT HTML:\n${project.html}\n\nCURRENT CSS:\n${project.css}\n\nUSER REQUEST:\n${message}`
    : `USER REQUEST:\n${message}`;

  let fullText = "";
  let lastPhase = "analysis";
  let lastLabel = "";
  let lastAnalysisSent = "";
  let lastHtmlSent = "";
  let lastCssSent = "";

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
      emitPhase("render", "Updating preview...");
    } else if (patchCssSec.found) {
      emitPhase("css", "Patching CSS...");
    } else if (cssSec.found) {
      const lines = countLines(cssSec.content);
      emitPhase("css", `Writing CSS (${lines})`);
      if (cssSec.content && cssSec.content !== lastCssSent) {
        lastCssSent = cssSec.content;
        onEvent({ type: "css", content: cssSec.content, lines });
      }
    } else if (patchHtmlSec.found) {
      emitPhase("html", "Patching HTML...");
    } else if (htmlSec.found) {
      const lines = countLines(htmlSec.content);
      emitPhase("html", `Writing HTML (${lines})`);
      if (htmlSec.content && htmlSec.content !== lastHtmlSent) {
        lastHtmlSent = htmlSec.content;
        onEvent({ type: "html", content: htmlSec.content, lines });
      }
    }
  };

  await streamCompletion({
    aiConfig,
    signal,
    systemPrompt,
    messages: [
      ...(isEdit || hasRef ? recentHistory : []),
      { role: "user", content: userPayload, images: attachImages },
    ],
    temperature: isCloudApi ? (isEdit ? 0.2 : 0.35) : 0.18,
    maxTokens: isCloudApi ? 8192 : 4096,
    onDelta: (delta) => {
      fullText += delta;
      // Partial previews are cumulative, so streaming them every token adds
      // disproportionate parsing, serialization and browser repaint work.
      if (performance.now() - lastPreview >= 80) publishPreview();
    },
  });
  if (signal?.aborted) throw signal.reason;
  publishPreview();

  let parsed = parseFinalMotionOutput(fullText, project.html, project.css);

  if (!signal?.aborted && !parsed.patched && parsed.css && !parsed.html && !isEdit) {
    emitPhase("html", "Completing HTML...");
    const repairedRaw = await streamCompletion({
      aiConfig,
      signal,
      systemPrompt:
        "Output ONLY valid inner body HTML wrapped in <html_code>...</html_code> matching the exact CSS classes provided. No <script> tags.",
      messages: [{ role: "user", content: `REQUEST: ${message}\n\nCSS:\n${parsed.css}` }],
      temperature: 0.1,
      maxTokens: 1500,
      onDelta: () => {},
    });
    const repaired = parseFinalMotionOutput(repairedRaw, "", "");
    if (repaired.html) parsed.html = repaired.html;
  } else if (!signal?.aborted && !parsed.patched && parsed.html && !parsed.css && !isEdit) {
    emitPhase("css", "Completing CSS...");
    const repairedRaw = await streamCompletion({
      aiConfig,
      signal,
      systemPrompt: `Output ONLY complete polished CSS with @keyframes (duration ${config.duration}s, animation-fill-mode: both, Google Sans & DM Sans) wrapped in <css_code>...</css_code> for the given HTML.`,
      messages: [{ role: "user", content: `REQUEST: ${message}\n\nHTML:\n${parsed.html}` }],
      temperature: 0.15,
      maxTokens: 2048,
      onDelta: () => {},
    });
    const repaired = parseFinalMotionOutput(repairedRaw, "", "");
    if (repaired.css) parsed.css = repaired.css;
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
    reply: finalReply,
    analysis: parsed.analysis,
    html: nextHtml,
    css: nextCss,
    voiceover: parsed.voiceover || null,
    memoryAdded,
    codeUpdated,
    patched: parsed.patched,
  };
}
