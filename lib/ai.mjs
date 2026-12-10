import {
  buildChatSystemPrompt,
  buildFrontierMotionPrompt,
  buildLocalMotionPrompt,
} from "./prompts.mjs";
import { streamCompletion } from "./providers.mjs";

function detectIntent(message) {
  const text = message.trim();
  const wordCount = text.split(/\s+/).length;

  const pureChatPattern =
    /^(hi|hello|hey|yo|sup|namaste|hii|hlo|thanks|thank you|ok|okay|cool|nice|who are you|what can you do|how are you|help)[!?. ]*$/i;
  if (pureChatPattern.test(text)) {
    return "chat";
  }

  const codeKeywords =
    /\b(create|make|build|generate|design|animate|animation|video|intro|outro|promo|ad|scene|slide|page|change|update|edit|fix|improve|redesign|color|background|bg|text|title|headline|heading|font|faster|slower|bigger|smaller|add|remove|replace|html|css|fade|bounce|zoom|rotate|spin|glow|neon|logo|card|button|banner|reel|short|kinetic|typography|minimal|modern|glass|dark|light|black|white|purple|blue|gradient|transition|loop|frame|business|startup|product|launch|character|macbook|laptop|dashboard|bana|banao|banado|karo|kardo|badlo|hatao|daalo|bada|chota)\b/i;

  if (codeKeywords.test(text) || wordCount >= 9) {
    return "code";
  }

  return "chat";
}

function stripFences(code) {
  return (code || "")
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function extractOpenOrClosed(text, tag) {
  const openRe = new RegExp(`<${tag}>`, "i");
  const openMatch = openRe.exec(text);
  if (!openMatch) {
    return { found: false, closed: false, content: "" };
  }

  const start = openMatch.index + openMatch[0].length;
  const rest = text.slice(start);
  const closeRe = new RegExp(`<\\/${tag}>`, "i");
  const closeMatch = closeRe.exec(rest);

  if (closeMatch) {
    return {
      found: true,
      closed: true,
      content: stripFences(rest.slice(0, closeMatch.index)),
    };
  }

  const cleanPartial = rest.replace(/<\/?[a-z_]*$/i, "");
  return {
    found: true,
    closed: false,
    content: stripFences(cleanPartial),
  };
}

function splitFullHtmlDocument(rawHtml) {
  if (!rawHtml) return { html: "", css: "" };
  let extractedCss = "";
  const styleMatches = [...rawHtml.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)];
  if (styleMatches.length > 0) {
    extractedCss = styleMatches.map((m) => m[1].trim()).join("\n\n");
  }

  const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let cleanHtml = bodyMatch ? bodyMatch[1].trim() : rawHtml;
  cleanHtml = cleanHtml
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

function parseFinalMotionOutput(fullText) {
  const analysisTag = extractOpenOrClosed(fullText, "analysis");
  const htmlTag = extractOpenOrClosed(fullText, "html_code");
  const cssTag = extractOpenOrClosed(fullText, "css_code");
  const altHtmlTag = extractOpenOrClosed(fullText, "html");
  const altCssTag = extractOpenOrClosed(fullText, "css");
  const replyTag = extractOpenOrClosed(fullText, "reply");

  let html =
    (htmlTag.found ? htmlTag.content : "") ||
    (altHtmlTag.found ? altHtmlTag.content : "") ||
    extractFence(fullText, "html");

  let css =
    (cssTag.found ? cssTag.content : "") ||
    (altCssTag.found ? altCssTag.content : "") ||
    extractFence(fullText, "css");

  if (html && (/<style/i.test(html) || /<body/i.test(html) || /<!DOCTYPE/i.test(html))) {
    const split = splitFullHtmlDocument(html);
    html = split.html;
    if (!css && split.css) {
      css = split.css;
    }
  }

  if (!html) {
    const divMatch = fullText.match(/(<div[\s\S]*<\/div>)/i);
    if (divMatch) html = divMatch[1].trim();
  }

  return {
    analysis: analysisTag.found ? analysisTag.content.trim() : "",
    html: html.trim(),
    css: css.trim(),
    reply: replyTag.found ? replyTag.content.trim() : "",
  };
}

function countLines(str) {
  return str ? str.split("\n").length : 0;
}

export async function streamChat({ message, state, config, aiConfig, onEvent }) {
  const intent = detectIntent(message);
  const isCloudApi = aiConfig.mode === "api" && Boolean(aiConfig.apiKey);

  const recentHistory = state.history.slice(-8).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  if (intent === "chat") {
    onEvent({ type: "status", label: "Thinking..." });

    const fullReply = await streamCompletion({
      aiConfig,
      systemPrompt: buildChatSystemPrompt(config),
      messages: [...recentHistory, { role: "user", content: message }],
      temperature: 0.65,
      maxTokens: 1024,
      onDelta: (delta) => onEvent({ type: "reply_delta", delta }),
    });

    return {
      intent,
      reply: fullReply.trim() || "Ready whenever you want to create an animation.",
      html: state.html,
      css: state.css,
      codeUpdated: false,
    };
  }

  onEvent({
    type: "phase",
    phase: "analysis",
    label: isCloudApi
      ? `Analyzing prompt with ${aiConfig.model}...`
      : `Analyzing prompt locally (${aiConfig.model})...`,
  });

  const systemPrompt = isCloudApi
    ? buildFrontierMotionPrompt(config)
    : buildLocalMotionPrompt(config);

  const isEditRequest =
    /\b(change|edit|fix|update|tweak|modify|make it|faster|slower|bigger|smaller|color|replace|remove|add to)\b/i.test(
      message
    );

  // Send existing code only for edits or frontier models to keep small local models fast and focused
  const includeCurrentCode = Boolean(state.html || state.css) && (isCloudApi || isEditRequest);

  const userPayload = includeCurrentCode
    ? `CURRENT HTML:\n${state.html}\n\nCURRENT CSS:\n${state.css}\n\nUSER REQUEST:\n${message}`
    : `USER REQUEST:\n${message}`;

  let fullText = "";
  let lastPhase = "analysis";
  let lastAnalysisSent = "";
  let lastHtmlSent = "";
  let lastCssSent = "";

  const emitPhase = (phase, label) => {
    if (phase !== lastPhase || label) {
      lastPhase = phase;
      onEvent({ type: "phase", phase, label });
    }
  };

  await streamCompletion({
    aiConfig,
    systemPrompt,
    messages: [...recentHistory, { role: "user", content: userPayload }],
    temperature: isCloudApi ? 0.35 : 0.2,
    maxTokens: isCloudApi ? 8192 : 4096,
    onDelta: (delta) => {
      fullText += delta;

      const analysisSec = extractOpenOrClosed(fullText, "analysis");
      const htmlSec = extractOpenOrClosed(fullText, "html_code");
      const cssSec = extractOpenOrClosed(fullText, "css_code");
      const replySec = extractOpenOrClosed(fullText, "reply");

      if (analysisSec.found && analysisSec.content !== lastAnalysisSent) {
        lastAnalysisSent = analysisSec.content;
        onEvent({ type: "analysis", content: analysisSec.content });
      }

      if (replySec.found) {
        emitPhase("render", "Rendering Live Preview...");
      } else if (cssSec.found) {
        const lines = countLines(cssSec.content);
        emitPhase("css", `Writing CSS (${lines} lines)...`);
        if (cssSec.content && cssSec.content !== lastCssSent) {
          lastCssSent = cssSec.content;
          onEvent({ type: "css", content: cssSec.content, lines });
        }
      } else if (htmlSec.found) {
        const lines = countLines(htmlSec.content);
        emitPhase("html", `Writing HTML (${lines} lines)...`);
        if (htmlSec.content && htmlSec.content !== lastHtmlSent) {
          lastHtmlSent = htmlSec.content;
          onEvent({ type: "html", content: htmlSec.content, lines });
        }
      }
    },
  });

  let parsed = parseFinalMotionOutput(fullText);

  // Automatic repair pass if a small model emitted only one of HTML or CSS
  if (parsed.css && !parsed.html) {
    emitPhase("html", "Auto-completing missing HTML...");
    const repairedRaw = await streamCompletion({
      aiConfig,
      systemPrompt:
        "Output ONLY valid inner body HTML wrapped in <html_code>...</html_code> that matches all CSS classes provided.",
      messages: [{ role: "user", content: `REQUEST: ${message}\n\nCSS:\n${parsed.css}` }],
      temperature: 0.1,
      maxTokens: 1500,
      onDelta: () => {},
    });
    const repaired = parseFinalMotionOutput(repairedRaw);
    if (repaired.html) parsed.html = repaired.html;
  } else if (parsed.html && !parsed.css) {
    emitPhase("css", "Auto-completing missing CSS...");
    const repairedRaw = await streamCompletion({
      aiConfig,
      systemPrompt:
        `Output ONLY complete polished CSS with @keyframes (duration ${config.duration}s, animation-fill-mode: both, Google Sans & DM Sans) wrapped in <css_code>...</css_code> for the given HTML.`,
      messages: [{ role: "user", content: `REQUEST: ${message}\n\nHTML:\n${parsed.html}` }],
      temperature: 0.15,
      maxTokens: 2048,
      onDelta: () => {},
    });
    const repaired = parseFinalMotionOutput(repairedRaw);
    if (repaired.css) parsed.css = repaired.css;
  }

  const codeUpdated = Boolean(parsed.html || parsed.css);
  const nextHtml = parsed.html || state.html;
  const nextCss = parsed.css || state.css;

  if (parsed.html) {
    onEvent({ type: "html", content: nextHtml, lines: countLines(nextHtml) });
  }
  if (parsed.css) {
    onEvent({ type: "css", content: nextCss, lines: countLines(nextCss) });
  }

  const finalReply =
    parsed.reply ||
    (codeUpdated
      ? "Animation generated and loaded into Live Preview."
      : "No valid HTML/CSS was returned by the model. Check your model selection in Settings.");

  return {
    intent,
    reply: finalReply,
    analysis: parsed.analysis,
    html: nextHtml,
    css: nextCss,
    codeUpdated,
  };
}
