import OpenAI from "openai";

function getTierConfig(tier) {
  if (tier === "coder") {
    return {
      baseURL: process.env.CODER_BASE_URL || "http://localhost:11434/v1",
      apiKey: process.env.CODER_API_KEY || "ollama",
      model: process.env.CODER_MODEL || "qwen2.5-coder:7b",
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

function extractTag(text, tag) {
  const match = text.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? match[1].trim() : null;
}

function extractCodeFence(text, lang) {
  const match = text.match(new RegExp("```" + lang + "\\s*([\\s\\S]*?)```", "i"));
  return match ? match[1].trim() : null;
}

async function classifyIntent(message, hasExistingCode) {
  const { client, model } = getClient("fast");
  const routerPrompt = `Classify the user message for an HTML/CSS motion-graphics AI studio.
Has existing animation code: ${hasExistingCode ? "yes" : "no"}.
Reply with ONLY one word:
- "chat" if the user is greeting, asking a general question, or discussing ideas without asking to build/modify the animation.
- "code" if the user wants to create a new animation or modify/fix the existing HTML/CSS animation.`;

  try {
    const res = await client.chat.completions.create({
      model,
      temperature: 0,
      max_tokens: 10,
      messages: [
        { role: "system", content: routerPrompt },
        { role: "user", content: message },
      ],
    });
    const out = (res.choices[0]?.message?.content || "").toLowerCase();
    if (out.includes("code")) return "code";
    if (out.includes("chat")) return "chat";
  } catch {
    // Fallback to keyword check if fast router fails
  }

  const codePattern =
    /\b(create|make|build|generate|animate|animation|video|intro|scene|change|update|edit|fix|color|background|text|font|faster|slower|bigger|smaller|add|remove|replace|html|css|slide|fade|bounce|logo|title)\b/i;
  return codePattern.test(message) ? "code" : "chat";
}

export async function handleChat({ message, state, config }) {
  const intent = await classifyIntent(message, Boolean(state.html));
  const tier = intent === "code" ? "coder" : "fast";
  const { client, model } = getClient(tier);

  const recentHistory = state.history.slice(-10).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  if (intent === "chat") {
    const systemPrompt = `You are MotionWeb AI, a helpful motion-graphics assistant.
Current video settings: ${config.aspectRatio} (${config.width}x${config.height}), ${config.duration}s @ ${config.fps}fps.
Keep replies natural, concise, and helpful. You have full context of the conversation.`;

    const res = await client.chat.completions.create({
      model,
      temperature: 0.6,
      messages: [
        { role: "system", content: systemPrompt },
        ...recentHistory,
        { role: "user", content: message },
      ],
    });

    const reply = res.choices[0]?.message?.content?.trim() || "I am ready whenever you want to generate an animation.";
    return { intent, tier, reply, analysis: null, html: state.html, css: state.css };
  }

  const coderSystemPrompt = `You are an expert motion-graphics engineer who writes crisp, studio-grade HTML and CSS animations.

STRICT CONSTRAINTS:
1. Target canvas: ${config.width}px x ${config.height}px (${config.aspectRatio}), total duration: ${config.duration}s.
2. Use PURE HTML and CSS @keyframes ONLY. Do NOT include <script> tags or external JS libraries.
3. Every animation must complete cleanly within ${config.duration}s using animation-fill-mode: both or forwards so deterministic frame-by-frame video export works accurately.
4. Keep root layout responsive to 100vw x 100vh with overflow: hidden. Use system-ui or clean web-safe sans-serif fonts.
5. If existing HTML/CSS is provided and the user asks for an edit, preserve working structure and modify ONLY what is needed.

RESPONSE FORMAT (use these exact tags, no markdown fences inside tags):
<analysis>
2-4 concise bullet points covering pacing, visual hierarchy, color palette, and keyframe timing across ${config.duration}s.
</analysis>
<reply>
Short conversational summary of what you built or changed.
</reply>
<html>
Body inner HTML only (no <html>, <head>, or <body> wrapper tags).
</html>
<css>
Complete CSS styles and @keyframes.
</css>`;

  const currentCodeBlock =
    state.html || state.css
      ? `CURRENT HTML:\n${state.html}\n\nCURRENT CSS:\n${state.css}\n\nUSER REQUEST:\n${message}`
      : `USER REQUEST:\n${message}`;

  const res = await client.chat.completions.create({
    model,
    temperature: 0.25,
    messages: [
      { role: "system", content: coderSystemPrompt },
      ...recentHistory,
      { role: "user", content: currentCodeBlock },
    ],
  });

  const raw = res.choices[0]?.message?.content || "";
  const analysis = extractTag(raw, "analysis");
  const html = extractTag(raw, "html") || extractCodeFence(raw, "html") || state.html;
  const css = extractTag(raw, "css") || extractCodeFence(raw, "css") || state.css;
  const reply =
    extractTag(raw, "reply") ||
    (html !== state.html || css !== state.css
      ? "Animation updated in the live preview."
      : raw.trim());

  return { intent, tier, reply, analysis, html, css };
}
