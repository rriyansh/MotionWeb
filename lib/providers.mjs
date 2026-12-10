export const PROVIDER_PRESETS = {
  openrouter: {
    name: "OpenRouter",
    baseUrl: "[https://openrouter.ai/api/v1](https://openrouter.ai/api/v1)",
    protocol: "openai",
  },
  openai: {
    name: "OpenAI",
    baseUrl: "[https://api.openai.com/v1](https://api.openai.com/v1)",
    protocol: "openai",
  },
  anthropic: {
    name: "Anthropic (Claude)",
    baseUrl: "[https://api.anthropic.com/v1](https://api.anthropic.com/v1)",
    protocol: "anthropic",
  },
  gemini: {
    name: "Google Gemini",
    baseUrl: "[https://generativelanguage.googleapis.com/v1beta/openai](https://generativelanguage.googleapis.com/v1beta/openai)",
    protocol: "openai",
  },
  groq: {
    name: "Groq",
    baseUrl: "[https://api.groq.com/openai/v1](https://api.groq.com/openai/v1)",
    protocol: "openai",
  },
  nvidia: {
    name: "NVIDIA NIM",
    baseUrl: "[https://integrate.api.nvidia.com/v1](https://integrate.api.nvidia.com/v1)",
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
  if (key.startsWith("sk-")) return "openai";
  return "openrouter";
}

export function resolveEndpoint(provider, customBaseUrl) {
  const preset = PROVIDER_PRESETS[provider] || PROVIDER_PRESETS.custom;
  const rawBase =
    provider === "custom" && customBaseUrl
      ? customBaseUrl
      : customBaseUrl || preset.baseUrl;
  const cleanBase = (rawBase || "").trim().replace(/\/+$/, "");
  return {
    provider,
    protocol: preset.protocol,
    baseUrl: cleanBase,
  };
}

export async function fetchAvailableModels({ provider, apiKey, baseUrl }) {
  const key = (apiKey || "").trim();
  const effectiveProvider =
    provider === "auto" || !provider ? detectProviderFromKey(key) : provider;

  if (!key || effectiveProvider === "ollama") {
    const ollamaBase = (baseUrl || process.env.LOCAL_OLLAMA_URL || "http://localhost:11434")
      .replace(/\/v1\/?$/, "")
      .replace(/\/+$/, "");

    const res = await fetch(`${ollamaBase}/api/tags`);
    if (!res.ok) {
      throw new Error(`Could not reach local Ollama at ${ollamaBase}. Is Ollama running?`);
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

  const endpoint = resolveEndpoint(effectiveProvider, baseUrl);
  if (!endpoint.baseUrl) {
    throw new Error("Base URL is required for custom providers.");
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
      `Failed to fetch models (${res.status}): ${errText.slice(0, 220) || res.statusText}`
    );
  }

  const data = await res.json();
  const rawList = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.models)
      ? data.models
      : [];

  const models = rawList
    .map((item) => {
      const id = item.id || item.name || "";
      const cleanId = id.replace(/^models\//, "");
      return {
        id: cleanId,
        name: item.display_name || item.name || cleanId,
      };
    })
    .filter((m) => Boolean(m.id))
    .sort((a, b) => a.id.localeCompare(b.id));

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
      throw new Error(`Anthropic API error (${res.status}): ${errText.slice(0, 260)}`);
    }

    let full = "";
    await readSseStream(res.body, (payload) => {
      try {
        const evt = JSON.parse(payload);
        if (evt.type === "content_block_delta" && evt.delta?.type === "text_delta") {
          const text = evt.delta.text || "";
          if (text) {
            full += text;
            onDelta(text);
          }
        }
      } catch {
        // Ignore malformed SSE chunks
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
    throw new Error(`Model API error (${res.status}): ${errText.slice(0, 260)}`);
  }

  let full = "";
  await readSseStream(res.body, (payload) => {
    try {
      const evt = JSON.parse(payload);
      const text = evt.choices?.[0]?.delta?.content || "";
      if (text) {
        full += text;
        onDelta(text);
      }
    } catch {
      // Ignore malformed SSE chunks
    }
  });

  return full;
}
