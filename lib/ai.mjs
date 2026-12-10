]import OpenAI from "openai";

function getTierConfig(tier) {
  if (tier === "coder") {
    return {
      baseURL: process.env.CODER_BASE_URL || "http://localhost:11434/v1",
      apiKey: process.env.CODER_API_KEY || "ollama",
      model: process.env.CODER_MODEL || "qwen2.5-coder:3b",
    };
  }
  return {
    baseURL: process.env.FAST_BASE_URL || "http://localhost:11434/v1",
    apiKey: process.env.FAST_API_KEY || "ollama",
    model: process.env.FAST_MODEL || "qwen2.5-coder:3b",
  };
}

function getClient(tier) {
  const cfg = getTierConfig(tier);
  return {
    client: new OpenAI({ baseURL: cfg.baseURL, apiKey: cfg.apiKey }),
    model: cfg.model,
  };
}

function detectIntent(message) {
  const text = message.trim();
  const wordCount = text.split(/\s+/).length;

  const pureChatPattern =
    /^(hi|hello|hey|yo|sup|namaste|thanks|thank you|ok|okay|cool|nice|who are you|what can you do|how are you)[!?. ]*$/i;
  if (pureChatPattern.test(text)) {
    return "chat";
  }

  const codeKeywords =
    /\b(create|make|build|generate|animate|animation|video|intro|outro|scene|change|update|edit|fix|color|background|bg|text|title|heading|font|faster|slower|bigger|smaller|add|remove|replace|html|css|slide|fade|bounce|zoom|rotate|spin|glow|neon|logo|card|button|banner|reel|short|kinetic|typography|minimal|modern|glass|dark|light|black|white|gradient|transition|loop|frame|bana|banao|banado|karo|kardo|badlo|hatao|daalo|bada|chota)\b/i;

  if (codeKeywords.test(text) || wordCount >= 14) {
    return "code";
  }

  return "chat";
}

function stripFences(code) {
  return code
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

  // Avoid leaking an incomplete closing tag prefix during live streaming
  const cleanPartial = rest.replace(/<\/?[a-z_]*$/i, "");
  return {
    found: true,
    closed: false,
    content: stripFences(cleanPartial),
  };
}

function extractFallbackFence(text, lang) {
  const match = text.match(new RegExp("```" + lang + "\\s*([\\s\\S]*?)```", "i"));
  return match ? match[1].trim() : null;
}

function countLines(str) {
  if (!str) return 0;
  return str.split("\n").length;
}

export async function streamChat({ message, state, config, onEvent }) {
  const intent = detectIntent(message);
  const tier = intent === "code" ? "coder" : "fast";
  const { client, model } = getClient(tier);

  const recentHistory = state.history.slice(-8).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  if (intent === "chat") {
    onEvent({ type: "status", label: "Thinking..." });

    const systemPrompt = `You are Motion Web, a refined AI motion-graphics studio assistant.
Current canvas: ${config.aspectRatio} (${config.width}x${config.height}), ${config.duration}s @ ${config.fps}fps.
Reply naturally and concisely. Never output raw HTML or CSS in general chat.`;

    const stream = await client.chat.completions.create({
      model,
      temperature: 0.6,
      stream: true,
      messages: [
        { role: "system", content: systemPrompt },
        ...recentHistory,
        { role: "user", content: message },
      ],
    });

    let fullReply = "";
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content || "";
      if (delta) {
        fullReply += delta;
        onEvent({ type: "reply_delta", delta });
      }
    }

    const finalReply = fullReply.trim() || "Ready whenever you want to create an animation.";
    return {
      intent,
      tier,
      reply: finalReply,
      html: state.html,
      css: state.css,
      codeUpdated: false,
    };
  }

  onEvent({ type: "status", label: "Analyzing prompt..." });

  const coderPrompt = `You are Motion Web, an expert HTML & CSS motion-graphics engineer.
Canvas: ${config.width}x${config.height} (${config.aspectRatio}), total duration: ${config.duration}s.

RULES:
1. Pure HTML + CSS @keyframes ONLY. No <script> tags, no external JS.
2. Root fills 100vw x 100vh with overflow: hidden. Use vmin/vw/vh units so it scales cleanly at any aspect ratio.
3. All animations must fit cleanly within ${config.duration}s with animation-fill-mode: both or forwards.
4. Start writing code quickly. Keep <plan> under 20 words.
5. If current HTML/CSS is provided and the user asks for an edit, preserve working code and modify only what is requested.

OUTPUT FORMAT (use these exact XML tags, no markdown fences):
<plan>One short line of motion direction.</plan>
<html_code>Inner body HTML only.</html_code>
<css_code>Complete CSS styles and @keyframes.</css_code>
<reply>One short sentence describing what was built or updated (NO code here).</reply>`;

  const userPayload =
    state.html || state.css
      ? `CURRENT HTML:\n${state.html}\n\nCURRENT CSS:\n${state.css}\n\nREQUEST:\n${message}`
      : `REQUEST:\n${message}`;

  const stream = await client.chat.completions.create({
    model,
    temperature: 0.2,
    stream: true,
    messages: [
      { role: "system", content: coderPrompt },
      ...recentHistory,
      { role: "user", content: userPayload },
    ],
  });

  let fullText = "";
  let lastStatus = "Analyzing prompt...";
  let lastHtmlSent = "";
  let lastCssSent = "";

  const emitStatus = (label) => {
    if (label !== lastStatus) {
      lastStatus = label;
      onEvent({ type: "status", label });
    }
  };

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content || "";
    if (!delta) continue;
    fullText += delta;

    const planSec = extractOpenOrClosed(fullText, "plan");
    const htmlSec = extractOpenOrClosed(fullText, "html_code");
    const cssSec = extractOpenOrClosed(fullText, "css_code");
    const replySec = extractOpenOrClosed(fullText, "reply");

    if (replySec.found) {
      emitStatus("Finalizing preview...");
    } else if (cssSec.found) {
      emitStatus(`Writing CSS (${countLines(cssSec.content)} lines)...`);
      if (cssSec.content && cssSec.content !== lastCssSent) {
        lastCssSent = cssSec.content;
        onEvent({ type: "css", content: cssSec.content });
      }
    } else if (htmlSec.found) {
      emitStatus(`Writing HTML (${countLines(htmlSec.content)} lines)...`);
      if (htmlSec.content && htmlSec.content !== lastHtmlSent) {
        lastHtmlSent = htmlSec.content;
        onEvent({ type: "html", content: htmlSec.content });
      }
    } else if (planSec.found) {
      emitStatus("Planning layout & keyframes...");
    }
  }

  const finalHtmlSec = extractOpenOrClosed(fullText, "html_code");
  const finalCssSec = extractOpenOrClosed(fullText, "css_code");
  const finalReplySec = extractOpenOrClosed(fullText, "reply");

  const extractedHtml =
    (finalHtmlSec.found && finalHtmlSec.content) ||
    extractOpenOrClosed(fullText, "html").content ||
    extractFallbackFence(fullText, "html") ||
    "";

  const extractedCss =
    (finalCssSec.found && finalCssSec.content) ||
    extractOpenOrClosed(fullText, "css").content ||
    extractFallbackFence(fullText, "css") ||
    "";

  const codeUpdated = Boolean(extractedHtml || extractedCss);
  const nextHtml = extractedHtml || state.html;
  const nextCss = extractedCss || state.css;

  if (nextHtml !== lastHtmlSent && extractedHtml) {
    onEvent({ type: "html", content: nextHtml });
  }
  if (nextCss !== lastCssSent && extractedCss) {
    onEvent({ type: "css", content: nextCss });
  }

  let finalReply = finalReplySec.found ? finalReplySec.content : "";
  if (!finalReply) {
    finalReply = codeUpdated
      ? "Animation updated and rendered in Live Preview."
      : fullText.replace(/<[^>]+>/g, "").trim() || "Done.";
  }

  return {
    intent,
    tier,
    reply: finalReply,
    html: nextHtml,
    css: nextCss,
    codeUpdated,
  };
}
