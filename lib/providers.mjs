export const PROVIDER_PRESETS = {
  anthropic: {
    name: "Anthropic (Claude)",
    baseUrl: "https://api.anthropic.com/v1",
    protocol: "anthropic",
  },
  openrouter: {
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    protocol: "openai",
  },
  openai: {
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    protocol: "openai",
  },
  gemini: {
    name: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    protocol: "openai",
  },
  groq: {
    name: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    protocol: "openai",
  },
  nvidia: {
    name: "NVIDIA NIM",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    protocol: "openai",
  },
  xai: {
    name: "xAI (Grok)",
    baseUrl: "https://api.x.ai/v1",
    protocol: "openai",
  },
  custom: {
    name: "Custom",
    baseUrl: "",
    protocol: "openai",
  },
  ollama: {
    name: "Local Ollama",
    baseUrl: "http://localhost:11434",
    protocol: "ollama",
  },
};

export function detectProviderFromKey(apiKey) {
  const key = (apiKey || "").trim();
  if (!key) return "ollama";
  if (key.startsWith("sk-ant-")) return "anthropic";
  if (key.startsWith("sk-or-")) return "openrouter";
  if (key.startsWith("gsk_")) return "groq";
  if (key.startsWith("nvapi-")) return "nvidia";
  if (key.startsWith("AIza")) return "gemini";
  if (key.startsWith("xai-")) return "xai";
  if (key.startsWith("sk-")) return "openai";
  return "openrouter";
}

function ollamaBaseUrl(value) {
  const raw = value || process.env.LOCAL_OLLAMA_URL || PROVIDER_PRESETS.ollama.baseUrl;
  try {
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol) ||
        parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new Error("Unsupported URL");
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, "").replace(/\/v1$/, "");
  } catch {
    throw new Error("LOCAL_OLLAMA_URL must be an HTTP(S) base URL without credentials, query or fragment.");
  }
}

export function resolveEndpoint(provider, customBaseUrl) {
  if (provider === "ollama") {
    return { provider, protocol: "ollama", baseUrl: ollamaBaseUrl(customBaseUrl) };
  }
  const preset = PROVIDER_PRESETS[provider] || PROVIDER_PRESETS.custom;
  const rawBase =
    provider === "custom"
      ? customBaseUrl || ""
      : preset.baseUrl || customBaseUrl || "";
  return {
    provider,
    protocol: preset.protocol,
    baseUrl: rawBase.trim().replace(/\/+$/, ""),
  };
}

function scoreModelPriority(id) {
  const s = id.toLowerCase();
  if (s.includes("claude-opus-4") || s.includes("claude-sonnet-4")) return 100;
  if (s.includes("claude-3-7") || s.includes("claude-3.5-sonnet")) return 92;
  if (s.includes("gpt-5") || s.includes("gpt-4.1") || s.includes("gpt-4o")) return 90;
  if (s.includes("gemini-2.5-pro") || s.includes("gemini-2.5-flash")) return 88;
  if (s.includes("o3") || s.includes("o4-mini")) return 85;
  if (s.includes("deepseek-r1") || s.includes("deepseek-v3") || s.includes("deepseek-chat")) return 82;
  if (s.includes("qwen2.5-coder") || s.includes("qwen3-coder")) return 80;
  if (s.includes("grok-3") || s.includes("grok-4")) return 78;
  if (s.includes("llama-3.3-70b") || s.includes("llama-4")) return 74;
  return 10;
}

function parseProviderError(status, bodyText, providerName) {
  try {
    const parsed = JSON.parse(bodyText);
    const msg = parsed.error?.message || parsed.message || parsed.detail;
    if (msg) return `${providerName} (${status}): ${String(msg).slice(0, 240)}`;
  } catch {
    // Non-JSON error body
  }
  return `${providerName} (${status}): ${bodyText.slice(0, 220) || "Request rejected."}`;
}

export async function fetchLocalOllamaModels(baseUrl) {
  const ollamaBase = ollamaBaseUrl(baseUrl);
  let res;
  try {
    res = await fetch(`${ollamaBase}/api/tags`, {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error("Could not connect to Ollama. Start Ollama and verify LOCAL_OLLAMA_URL.");
  }
  if (!res.ok) throw new Error(`Ollama model list failed (HTTP ${res.status}).`);
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error("Ollama returned an unreadable model list.");
  }
  if (!Array.isArray(data?.models)) throw new Error("Ollama returned an invalid model list.");
  const models = [...new Set(data.models
    .map((model) => model?.name || model?.model)
    .filter((name) => typeof name === "string" && name.trim())
    .map((name) => name.trim()))]
    .map((name) => ({ id: name, name }))
    .sort((a, b) => scoreModelPriority(b.id) - scoreModelPriority(a.id) || a.id.localeCompare(b.id));

  return { provider: "ollama", baseUrl: ollamaBase, models };
}

export async function fetchCloudModels({ provider, apiKey, baseUrl }) {
  const key = (apiKey || "").trim();
  if (!key) {
    throw new Error("Paste an API key first.");
  }

  const effectiveProvider =
    !provider || provider === "auto" || provider === "ollama"
      ? detectProviderFromKey(key)
      : provider;

  const endpoint = resolveEndpoint(effectiveProvider, baseUrl);
  const providerName = PROVIDER_PRESETS[effectiveProvider]?.name || effectiveProvider;

  if (!endpoint.baseUrl) {
    throw new Error("Base URL is required.");
  }

  if (effectiveProvider === "gemini") {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`,
      { signal: AbortSignal.timeout(15000) }
    );
    if (!res.ok) {
      throw new Error(parseProviderError(res.status, await res.text().catch(() => ""), "Gemini"));
    }
    const data = await res.json();
    const models = (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => ({
        id: String(m.name || "").replace(/^models\//, ""),
        name: m.displayName || String(m.name || "").replace(/^models\//, ""),
      }))
      .filter((m) => Boolean(m.id))
      .sort((a, b) => scoreModelPriority(b.id) - scoreModelPriority(a.id) || a.id.localeCompare(b.id));

    return { provider: "gemini", baseUrl: endpoint.baseUrl, models };
  }

  const headers =
    endpoint.protocol === "anthropic"
      ? { "x-api-key": key, "anthropic-version": "2023-06-01" }
      : { Authorization: `Bearer ${key}` };

  const res = await fetch(`${endpoint.baseUrl}/models`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(parseProviderError(res.status, await res.text().catch(() => ""), providerName));
  }

  const data = await res.json();
  const rawList = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.models)
      ? data.models
      : [];

  const excludeNonChat =
    /(embedding|whisper|tts-|dall-e|moderation|babbage|davinci|omni-moderation|realtime|transcribe|sora)/i;

  const models = rawList
    .map((item) => {
      const id = String(item.id || item.name || "").replace(/^models\//, "");
      return { id, name: item.display_name || item.name || id };
    })
    .filter((m) => Boolean(m.id) && (effectiveProvider !== "openai" || !excludeNonChat.test(m.id)))
    .sort((a, b) => scoreModelPriority(b.id) - scoreModelPriority(a.id) || a.id.localeCompare(b.id));

  if (models.length === 0) {
    throw new Error(`No chat models returned by ${providerName}.`);
  }

  return {
    provider: effectiveProvider,
    baseUrl: endpoint.baseUrl,
    models,
  };
}

function normalizeConversation(messages) {
  const cleaned = [];
  for (const msg of messages) {
    const text = typeof msg.content === "string" ? msg.content.trim() : "";
    const hasImages = Array.isArray(msg.images) && msg.images.length > 0;
    if (!text && !hasImages) continue;

    const role = msg.role === "assistant" ? "assistant" : "user";
    if (cleaned.length === 0 && role === "assistant") continue;

    const prev = cleaned[cleaned.length - 1];
    if (prev && prev.role === role && !prev.images?.length && !hasImages) {
      prev.content = `${prev.content}\n\n${text}`;
    } else {
      cleaned.push({ role, content: text || "Analyze the attached visual.", images: msg.images });
    }
  }
  return cleaned;
}

function formatMessagesForProtocol(messages, protocol) {
  const normalized = normalizeConversation(messages);

  return normalized.map((msg) => {
    if (!Array.isArray(msg.images) || msg.images.length === 0) {
      return { role: msg.role, content: msg.content };
    }

    if (protocol === "anthropic") {
      return {
        role: msg.role,
        content: [
          ...msg.images.map((img) => ({
            type: "image",
            source: {
              type: "base64",
              media_type: img.mimeType || "image/jpeg",
              data: img.base64,
            },
          })),
          { type: "text", text: msg.content },
        ],
      };
    }

    return {
      role: msg.role,
      content: [
        { type: "text", text: msg.content },
        ...msg.images.map((img) => ({
          type: "image_url",
          image_url: {
            url: `data:${img.mimeType || "image/jpeg"};base64,${img.base64}`,
          },
        })),
      ],
    };
  });
}

async function readSseStream(body, signal, onDataLine) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel();
        throw new Error("Generation stopped.");
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        onDataLine(payload);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

async function streamOllama({ endpoint, model, messages, temperature, maxTokens, signal, onDelta }) {
  let res;
  try {
    res = await fetch(`${endpoint.baseUrl}/api/chat`, {
      method: "POST",
      redirect: "error",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(180_000)])
        : AbortSignal.timeout(180_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        options: { temperature, num_predict: maxTokens },
      }),
    });
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (error?.name === "TimeoutError") throw new Error("Ollama timed out.");
    throw new Error("Could not connect to Ollama. Start Ollama and verify LOCAL_OLLAMA_URL.");
  }

  if (res.status === 404) {
    await res.body?.cancel();
    throw new Error(`Ollama could not find "${model}". Install it with ollama pull or select another local model.`);
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new Error(`Ollama chat failed (HTTP ${res.status}).`);
  }

  let full = "";
  let complete = false;
  let buffer = "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const consume = (line) => {
    if (!line.trim()) return;
    if (line.length > 1024 * 1024) throw new Error("Ollama response record exceeded 1 MiB.");
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      throw new Error("Ollama returned invalid streaming JSON.");
    }
    if (!event || typeof event !== "object" || Array.isArray(event)) {
      throw new Error("Ollama returned an invalid streaming record.");
    }
    if (event.error) throw new Error("Ollama reported a generation error. Check its server logs.");
    const content = event.message?.content;
    if (typeof content === "string" && content) {
      if (full.length + content.length > 1024 * 1024) {
        throw new Error("Ollama response exceeded the workbench limit.");
      }
      full += content;
      onDelta(content);
    }
    complete ||= event.done === true;
  };
  try {
    while (!complete) {
      const { value, done } = await reader.read();
      if (done) {
        consume(buffer + decoder.decode());
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        consume(line);
        if (complete) break;
      }
      if (!complete && buffer.length > 1024 * 1024) {
        throw new Error("Ollama response record exceeded 1 MiB.");
      }
    }
    if (!complete) throw new Error("Ollama disconnected before generation completed.");
    if (!full.trim()) throw new Error("Ollama returned no text. Try a different local model.");
    return full;
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (error?.name === "TimeoutError") throw new Error("Ollama timed out.");
    throw error;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function streamCompletion({
  aiConfig,
  systemPrompt,
  messages,
  temperature = 0.25,
  maxTokens = 4096,
  signal,
  onDelta,
}) {
  const isApi = aiConfig.mode === "api" && Boolean(aiConfig.apiKey);
  const provider = isApi
    ? aiConfig.provider && aiConfig.provider !== "auto" && aiConfig.provider !== "ollama"
      ? aiConfig.provider
      : detectProviderFromKey(aiConfig.apiKey)
    : "ollama";

  const endpoint = resolveEndpoint(provider, aiConfig.baseUrl);
  const providerName = PROVIDER_PRESETS[provider]?.name || provider;
  const model = aiConfig.model || process.env.LOCAL_DEFAULT_MODEL || "qwen2.5-coder:3b";

  if (!endpoint.baseUrl) {
    throw new Error(`Missing endpoint URL for provider "${provider}".`);
  }

  console.log(
    `[Motion Web] -> mode=${isApi ? "api" : "local"} provider=${provider} model=${model}`
  );

  const formattedMessages = formatMessagesForProtocol(messages, endpoint.protocol);

  if (endpoint.protocol === "ollama") {
    return streamOllama({
      endpoint, model, temperature, maxTokens, signal, onDelta,
      messages: [{ role: "system", content: systemPrompt }, ...normalizeConversation(messages)
        .map(({ role, content }) => ({ role, content }))],
    });
  }

  if (endpoint.protocol === "anthropic") {
    const res = await fetch(`${endpoint.baseUrl}/messages`, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": aiConfig.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature,
        stream: true,
        system: systemPrompt,
        messages: formattedMessages,
      }),
    });

    if (!res.ok || !res.body) {
      throw new Error(parseProviderError(res.status, await res.text().catch(() => ""), "Anthropic"));
    }

    let full = "";
    await readSseStream(res.body, signal, (payload) => {
      try {
        const evt = JSON.parse(payload);
        if (evt.type === "error") {
          throw new Error(evt.error?.message || "Anthropic stream error.");
        }
        if (evt.type === "content_block_delta" && evt.delta?.type === "text_delta") {
          const text = evt.delta.text || "";
          if (text) {
            full += text;
            onDelta(text);
          }
        }
      } catch (err) {
        if (err instanceof SyntaxError) return;
        throw err;
      }
    });
    return full;
  }

  const headers = { "Content-Type": "application/json" };
  if (isApi) {
    headers.Authorization = `Bearer ${aiConfig.apiKey}`;
    if (provider === "openrouter") {
      headers["HTTP-Referer"] = "http://localhost:3000";
      headers["X-Title"] = "Motion Web";
    }
  }

  const isOpenAiReasoning =
    provider === "openai" && /^(o1|o3|o4|gpt-5)/i.test(model);

  const bodyPayload = {
    model,
    stream: true,
    messages: [{ role: "system", content: systemPrompt }, ...formattedMessages],
  };

  if (isOpenAiReasoning) {
    bodyPayload.max_completion_tokens = maxTokens;
  } else {
    bodyPayload.max_tokens = maxTokens;
    bodyPayload.temperature = temperature;
  }

  const res = await fetch(`${endpoint.baseUrl}/chat/completions`, {
    method: "POST",
    signal,
    headers,
    body: JSON.stringify(bodyPayload),
  });

  if (!res.ok || !res.body) {
    throw new Error(parseProviderError(res.status, await res.text().catch(() => ""), providerName));
  }

  let full = "";
  await readSseStream(res.body, signal, (payload) => {
    try {
      const evt = JSON.parse(payload);
      if (evt.error) {
        throw new Error(evt.error.message || `${providerName} stream error.`);
      }
      const text = evt.choices?.[0]?.delta?.content || "";
      if (text) {
        full += text;
        onDelta(text);
      }
    } catch (err) {
      if (err instanceof SyntaxError) return;
      throw err;
    }
  });

  return full;
}

export async function testAiConnection(aiConfig) {
  const start = Date.now();
  let reply = "";
  await streamCompletion({
    aiConfig,
    systemPrompt: "Reply with the single word OK.",
    messages: [{ role: "user", content: "ping" }],
    temperature: 0,
    maxTokens: 16,
    signal: AbortSignal.timeout(20000),
    onDelta: (d) => {
      reply += d;
    },
  });
  if (!reply.trim()) throw new Error("The model replied without text. Check its model ID and try again.");
  return {
    ok: true,
    latencyMs: Date.now() - start,
    reply: reply.trim(),
  };
}
