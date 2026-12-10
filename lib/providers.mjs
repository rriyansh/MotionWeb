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
    name: "Custom OpenAI-Compatible",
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

export function resolveEndpoint(provider, customBaseUrl) {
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

export async function fetchLocalOllamaModels(baseUrl) {
  const ollamaBase = (baseUrl || process.env.LOCAL_OLLAMA_URL || "http://localhost:11434")
    .replace(/\/v1\/?$/, "")
    .replace(/\/+$/, "");

  const res = await fetch(`${ollamaBase}/api/tags`);
  if (!res.ok) {
    throw new Error(`Cannot reach local Ollama at ${ollamaBase}. Make sure Ollama is running.`);
  }
  const data = await res.json();
  const models = (data.models || []).map((m) => ({
    id: m.name,
    name: m.name,
  }));

  return {
    provider: "ollama",
    baseUrl: ollamaBase,
    models,
  };
}

export async function fetchCloudModels({ provider, apiKey, baseUrl }) {
  const key = (apiKey || "").trim();
  if (!key) {
    throw new Error("Please paste an API key first.");
  }

  // Never route a real API key to Ollama
  const effectiveProvider =
    !provider || provider === "auto" || provider === "ollama"
      ? detectProviderFromKey(key)
      : provider;

  const endpoint = resolveEndpoint(effectiveProvider, baseUrl);
  if (!endpoint.baseUrl) {
    throw new Error("Base URL is required for Custom OpenAI-Compatible providers.");
  }

  if (effectiveProvider === "gemini") {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini API rejected the key (${res.status}): ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    const models = (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => ({
        id: (m.name || "").replace(/^models\//, ""),
        name: m.displayName || (m.name || "").replace(/^models\//, ""),
      }))
      .filter((m) => Boolean(m.id))
      .sort((a, b) => a.id.localeCompare(b.id));

    return {
      provider: "gemini",
      baseUrl: endpoint.baseUrl,
      models,
    };
  }

  const headers =
    endpoint.protocol === "anthropic"
      ? {
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        }
      : {
          Authorization: `Bearer ${key}`,
        };

  const res = await fetch(`${endpoint.baseUrl}/models`, { headers });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `${PROVIDER_PRESETS[effectiveProvider]?.name || effectiveProvider} rejected the request (${res.status}): ${errText.slice(0, 220) || res.statusText}`
    );
  }

  const data = await res.json();
  const rawList = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.models)
      ? data.models
      : [];

  const excludeNonChat = /(embedding|whisper|tts-|dall-e|moderation|babbage|davinci|omni-moderation|realtime|transcribe)/i;

  const models = rawList
    .map((item) => {
      const id = String(item.id || item.name || "").replace(/^models\//, "");
      return {
        id,
        name: item.display_name || item.name || id,
      };
    })
    .filter((m) => Boolean(m.id) && (effectiveProvider !== "openai" || !excludeNonChat.test(m.id)))
    .sort((a, b) => a.id.localeCompare(b.id));

  if (models.length === 0) {
    throw new Error("API key connected, but no chat models were returned by this provider.");
  }

  return {
    provider: effectiveProvider,
    baseUrl: endpoint.baseUrl,
    models,
  };
}

async function readSseStream(body, onDataLine) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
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
}

export async function streamCompletion({
  aiConfig,
  systemPrompt,
  messages,
  temperature = 0.25,
  maxTokens = 4096,
  onDelta,
}) {
  const isApi = aiConfig.mode === "api" && Boolean(aiConfig.apiKey);
  const provider = isApi ? aiConfig.provider : "ollama";
  const endpoint = resolveEndpoint(provider, aiConfig.baseUrl);
  const model = aiConfig.model || process.env.LOCAL_DEFAULT_MODEL || "qwen2.5-coder:3b";

  console.log(
    `[Motion Web] Request -> mode=${isApi ? "api" : "local"} provider=${provider} model=${model} endpoint=${endpoint.baseUrl}`
  );

  if (endpoint.protocol === "anthropic") {
    const res = await fetch(`${endpoint.baseUrl}/messages`, {
      method: "POST",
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
        messages,
      }),
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Anthropic API error (${res.status}): ${errText.slice(0, 280)}`);
    }

    let full = "";
    await readSseStream(res.body, (payload) => {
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
    });
    return full;
  }

  const baseForChat =
    endpoint.protocol === "ollama"
      ? `${endpoint.baseUrl.replace(/\/v1\/?$/, "")}/v1`
      : endpoint.baseUrl;

  const headers = {
    "Content-Type": "application/json",
  };
  if (isApi) {
    headers.Authorization = `Bearer ${aiConfig.apiKey}`;
    if (provider === "openrouter") {
      headers["HTTP-Referer"] = "http://localhost:3000";
      headers["X-Title"] = "Motion Web";
    }
  }

  const res = await fetch(`${baseForChat}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: maxTokens,
      stream: true,
      messages: [{ role: "system", content: systemPrompt }, ...messages],
    }),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `${PROVIDER_PRESETS[provider]?.name || provider} error (${res.status}): ${errText.slice(0, 280)}`
    );
  }

  let full = "";
  await readSseStream(res.body, (payload) => {
    try {
      const evt = JSON.parse(payload);
      if (evt.error) {
        throw new Error(evt.error.message || "Provider stream error.");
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
