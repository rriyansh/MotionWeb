import { createReasoningFilter, sceneReasoningOptions } from "./reasoning-stream.mjs";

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
  kilo: {
    name: "Kilo Free",
    baseUrl: "https://ai-gateway.kilo.ai/api/v1",
    protocol: "openai",
  },
  huggingface: {
    name: "Hugging Face Inference Providers",
    baseUrl: "https://router.huggingface.co/v1",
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
  if (key.startsWith("hf_")) return "huggingface";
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
  if (!Object.hasOwn(PROVIDER_PRESETS, provider)) throw new Error("Unknown AI provider.");
  const preset = PROVIDER_PRESETS[provider];
  if (provider !== "custom") return { provider, ...preset };

  let url;
  try {
    url = new URL(typeof customBaseUrl === "string" ? customBaseUrl.trim() : "");
  } catch {
    throw new Error("Enter a valid Custom API base URL, including its API prefix.");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error("Custom API needs HTTPS (or loopback HTTP) with no URL credentials, query or fragment.");
  }
  return { provider, protocol: preset.protocol, baseUrl: url.origin + url.pathname.replace(/\/+$/, "") };
}

const acceptsFreeModel = (model) => /^[\w.-]+\/[\w.-]+:free$/.test(model);

export function validateCloudModel(provider, model, freeOnly) {
  if (typeof model !== "string" || !model.trim() || !/^[\w./:@-]{1,240}$/.test(model)) {
    throw new Error("Enter an exact model ID before connecting.");
  }
  if ((provider === "kilo" || (provider === "openrouter" && freeOnly === true)) &&
      !acceptsFreeModel(model)) {
    throw new Error("Free-only mode requires an exact model ID ending in :free.");
  }
  return model;
}

// A saved key belongs to one provider and, for Custom, one exact normalized API base.
export function prepareCloudConnection(input = {}, saved = {}) {
  const { provider: requested, baseUrl, useSavedKey, freeOnly } = input;
  const key = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
  const reuse = useSavedKey === true && saved.mode === "api";
  const provider = !requested || requested === "auto"
    ? key ? detectProviderFromKey(key) : reuse ? saved.provider : ""
    : requested;
  if (!provider || provider === "ollama") throw new Error("Paste an API key first or explicitly reuse one for the same provider and endpoint.");
  const endpoint = resolveEndpoint(provider, baseUrl ??
    (reuse && saved.provider === provider ? saved.baseUrl : undefined));
  if (provider === "kilo") {
    if (key) throw new Error("Kilo Free is anonymous. Remove the API key to continue.");
    return { ...endpoint, apiKey: "", freeOnly: true };
  }
  let apiKey = key;
  if (!apiKey && reuse && saved.provider === provider &&
      (provider !== "custom" || endpoint.baseUrl === resolveEndpoint("custom", saved.baseUrl).baseUrl)) {
    apiKey = saved.apiKey || "";
  }
  if (!apiKey) throw new Error("Enter an API key for this provider and endpoint.");
  if (!/^[\x21-\x7e]{1,4096}$/.test(apiKey)) throw new Error("The API key contains unsupported characters.");
  const only = provider === "openrouter" && (typeof freeOnly === "boolean"
    ? freeOnly : reuse && saved.provider === provider && typeof saved.freeOnly === "boolean"
      ? saved.freeOnly : true);
  return { ...endpoint, apiKey, freeOnly: only };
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

export class AiProviderError extends Error {
  constructor(status, providerName) {
    const reasons = {
      401: "API key rejected. Check the provider and credential.",
      402: "This request needs available credits or billing.",
      403: "Access denied. Check model access, account tier and region.",
      404: "Endpoint or model not found.",
      429: "Provider rate limit or quota reached. Try again later or explicitly select another provider.",
    };
    const reason = providerName === "Kilo Free" && [401, 402, 403, 404].includes(status)
      ? "This model cannot accept an anonymous request right now. Refresh the free catalog or choose a local backend."
      : reasons[status] || "Request rejected.";
    super(`${providerName} (HTTP ${status}): ${reason}`);
    this.status = [401, 402, 403, 404, 429].includes(status) ? status : 502;
  }
}

async function rejectProviderResponse(response, providerName) {
  await response.body?.cancel().catch(() => {});
  throw new AiProviderError(response.status, providerName);
}

export class OllamaUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = "OllamaUnavailableError";
  }
}

function isLocalChatModel(model, name) {
  const lower = name.toLowerCase();
  return !model?.remote_model && !model?.remote_host &&
    !/(?:^|[-:/])cloud(?:$|[-:/])/.test(lower) &&
    !/(?:^|[-:/])(?:embed(?:ding|dings)?|rerank(?:er)?)(?:$|[-:/])/.test(lower) &&
    !/^(?:bge[-:]|mxbai[-:])/.test(lower) &&
    !/(?:^|-)bert$/.test(String(model?.details?.family || "").toLowerCase());
}

function localModelPriority(id) {
  if (/coder|coding|codellama/i.test(id)) return 2;
  if (/(?:^|[-:/])(?:instruct|chat)(?:$|[-:/])/i.test(id)) return 1;
  return 0;
}

export async function fetchLocalOllamaModels(baseUrl, { signal, timeoutMs = 8000 } = {}) {
  const ollamaBase = ollamaBaseUrl(baseUrl);
  const deadline = AbortSignal.timeout(timeoutMs);
  let res;
  try {
    res = await fetch(`${ollamaBase}/api/tags`, {
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
  } catch {
    signal?.throwIfAborted();
    throw new OllamaUnavailableError("Could not connect to Ollama. Start Ollama and verify LOCAL_OLLAMA_URL.");
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    signal?.throwIfAborted();
    if (res.status >= 500) throw new OllamaUnavailableError(`Ollama model list failed (HTTP ${res.status}).`);
    throw new Error(`Ollama model list failed (HTTP ${res.status}).`);
  }
  let data;
  try {
    data = await res.json();
  } catch {
    signal?.throwIfAborted();
    if (deadline.aborted) throw new OllamaUnavailableError("Ollama model discovery timed out.");
    throw new Error("Ollama returned an unreadable model list.");
  }
  signal?.throwIfAborted();
  if (!Array.isArray(data?.models)) throw new Error("Ollama returned an invalid model list.");
  const models = [...new Set(data.models
    .flatMap((model) => {
      const name = model?.name || model?.model;
      if (typeof name !== "string" || !name.trim() || !isLocalChatModel(model, name.trim())) return [];
      return [name.trim()];
    }))]
    .map((name) => ({ id: name, name }))
    .sort((a, b) => localModelPriority(b.id) - localModelPriority(a.id) ||
      scoreModelPriority(b.id) - scoreModelPriority(a.id) || a.id.localeCompare(b.id));

  return { provider: "ollama", baseUrl: ollamaBase, models };
}

export async function fetchCloudModels(input, saved, signalOverride) {
  const endpoint = prepareCloudConnection(input, saved);
  const { provider, apiKey, baseUrl, freeOnly } = endpoint;
  const providerName = PROVIDER_PRESETS[provider].name;
  let rawList = [];
  if (provider === "gemini") {
    const signal = AbortSignal.timeout(15_000);
    let token;
    for (let page = 0; page < 5; page++) {
      const url = new URL("https://generativelanguage.googleapis.com/v1beta/models");
      url.searchParams.set("pageSize", "500");
      if (token) url.searchParams.set("pageToken", token);
      const res = await fetch(url, {
        headers: { "x-goog-api-key": apiKey },
        redirect: "error",
        signal,
      });
      if (!res.ok) await rejectProviderResponse(res, providerName);
      const data = await res.json();
      if (!Array.isArray(data?.models)) throw new Error("Gemini returned an invalid model catalog.");
      rawList.push(...data.models.filter((model) => Array.isArray(model?.supportedGenerationMethods) &&
        model.supportedGenerationMethods.includes("generateContent")));
      if (typeof data.nextPageToken !== "string" || !data.nextPageToken || data.nextPageToken === token) break;
      token = data.nextPageToken;
    }
  } else {
    const headers = provider === "kilo" ? {} : endpoint.protocol === "anthropic"
      ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }
      : { Authorization: `Bearer ${apiKey}` };
    const deadline = AbortSignal.timeout(15_000);
    const res = await fetch(`${baseUrl}/models`, {
      headers,
      redirect: "error",
      signal: signalOverride ? AbortSignal.any([signalOverride, deadline]) : deadline,
    });
    if (!res.ok) await rejectProviderResponse(res, providerName);
    const data = await res.json();
    if (Array.isArray(data?.data)) rawList = data.data;
    else if (Array.isArray(data?.models)) rawList = data.models;
    else throw new Error(`${providerName} returned an invalid model catalog.`);
  }

  const excludeNonChat =
    /(embedding|whisper|tts-|dall-e|moderation|babbage|davinci|omni-moderation|realtime|transcribe|sora)/i;
  const indexed = new Map();
  for (const row of rawList) {
    const rawId = row?.id || row?.name;
    if (typeof rawId !== "string") continue;
    const id = rawId.replace(/^models\//, "");
    if (!id || excludeNonChat.test(id) || (freeOnly && !acceptsFreeModel(id))) continue;
    if (["kilo", "openrouter"].includes(provider) && Array.isArray(row?.architecture?.output_modalities) &&
        !row.architecture.output_modalities.includes("text")) continue;
    if (provider === "kilo" && ![row.pricing?.prompt, row.pricing?.completion].every((price) =>
        (typeof price === "number" || (typeof price === "string" && price.trim())) &&
        Number(price) === 0)) continue;
    if (!indexed.has(id)) {
      const label = row.displayName || row.display_name || (provider !== "gemini" ? row.name : null);
      indexed.set(id, { id, name: typeof label === "string" ? label : id });
    }
  }
  const models = [...indexed.values()].sort((a, b) =>
    scoreModelPriority(b.id) - scoreModelPriority(a.id) || a.id.localeCompare(b.id));
  return { provider, baseUrl, freeOnly, models };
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
    throw new OllamaUnavailableError("Could not connect to Ollama. Start Ollama and verify LOCAL_OLLAMA_URL.");
  }

  if (res.status === 404) {
    await res.body?.cancel();
    throw new OllamaUnavailableError(`Ollama could not find "${model}". Install it with ollama pull or select another local model.`);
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
  scene = false,
  signal,
  onDelta,
  onLocalModel,
  onFinish,
}) {
  const anonymous = aiConfig.mode === "api" && aiConfig.provider === "kilo";
  if (anonymous && aiConfig.apiKey) throw new Error("Kilo Free never accepts an API key.");
  const isApi = aiConfig.mode === "api" && (anonymous || Boolean(aiConfig.apiKey));
  const provider = isApi
    ? aiConfig.provider && aiConfig.provider !== "auto" && aiConfig.provider !== "ollama"
      ? aiConfig.provider
      : detectProviderFromKey(aiConfig.apiKey)
    : "ollama";

  const endpoint = resolveEndpoint(provider, aiConfig.baseUrl);
  const providerName = PROVIDER_PRESETS[provider]?.name || provider;
  const requestedModel = aiConfig.model || process.env.LOCAL_DEFAULT_MODEL || "";
  let model;

  if (!endpoint.baseUrl) {
    throw new Error(`Missing endpoint URL for provider "${provider}".`);
  }
  if (endpoint.protocol === "ollama") {
    const { models } = await fetchLocalOllamaModels(aiConfig.baseUrl, { signal, timeoutMs: 2500 });
    const defaultTag = requestedModel && !requestedModel.split("/").at(-1).includes(":")
      ? `${requestedModel}:latest` : requestedModel;
    const exact = models.find(({ id }) => id === requestedModel) || models.find(({ id }) => id === defaultTag);
    model = exact?.id || models[0]?.id;
    if (!model) throw new OllamaUnavailableError("Ollama has no installed local chat model.");
    if (!exact || model !== requestedModel) onLocalModel?.({ requested: requestedModel, model, substituted: !exact });
  } else {
    model = validateCloudModel(provider, aiConfig.model, aiConfig.freeOnly);
  }

  console.log(
    `[Motion Web] -> mode=${isApi ? "api" : "local"} provider=${provider} model=${model}`
  );

  if (anonymous) {
    if (messages.some((message) => message.images?.length)) {
      throw new Error("Kilo Free handles text only. Reference media stays local.");
    }
    const catalog = await fetchCloudModels({ provider: "kilo" }, undefined, signal);
    if (!catalog.models.some(({ id }) => id === model)) {
      throw new Error("Kilo Free does not currently list this free text model. Refresh the catalog.");
    }
  }
  const formattedMessages = formatMessagesForProtocol(messages, endpoint.protocol);

  if (endpoint.protocol === "ollama") {
    return streamOllama({
      endpoint, model, temperature, maxTokens, signal, onDelta,
      messages: [{ role: "system", content: systemPrompt }, ...normalizeConversation(messages)
        .map(({ role, content }) => ({ role, content }))],
    });
  }

  const deadline = AbortSignal.timeout(180_000);
  const cloudSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  if (endpoint.protocol === "anthropic") {
    const res = await fetch(`${endpoint.baseUrl}/messages`, {
      method: "POST",
      redirect: "error",
      signal: cloudSignal,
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
      await rejectProviderResponse(res, "Anthropic");
    }

    let full = "";
    await readSseStream(res.body, signal, (payload) => {
      try {
        const evt = JSON.parse(payload);
        if (evt.type === "error") {
          throw new Error("Anthropic reported a stream error.");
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
  if (isApi && !anonymous) {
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
    bodyPayload[provider === "groq" ? "max_completion_tokens" : "max_tokens"] = maxTokens;
    bodyPayload.temperature = temperature;
  }
  if (scene) Object.assign(bodyPayload, sceneReasoningOptions(provider, model, maxTokens));

  const res = await fetch(`${endpoint.baseUrl}/chat/completions`, {
    method: "POST",
    redirect: "error",
    signal: cloudSignal,
    headers,
    body: JSON.stringify(bodyPayload),
  });

  if (!res.ok || !res.body) {
    await rejectProviderResponse(res, providerName);
  }

  let full = "";
  let finishReason;
  let hitTokenLimit = false;
  const visible = createReasoningFilter((text) => {
    if (scene && full.length + text.length > 1024 * 1024) {
      throw new Error("Generated scene exceeded the 1 MiB output limit. Previous scene kept.");
    }
    full += text;
    onDelta(text);
  });
  await readSseStream(res.body, cloudSignal, (payload) => {
    try {
      const evt = JSON.parse(payload);
      if (evt.error) {
        throw new Error(`${providerName} reported a stream error.`);
      }
      const choice = evt.choices?.[0];
      if (typeof evt.usage?.completion_tokens === "number") hitTokenLimit ||= evt.usage.completion_tokens >= maxTokens;
      if (typeof choice?.finish_reason === "string") finishReason = choice.finish_reason;
      // Separate reasoning/reasoning_content fields are never visible text.
      const text = choice?.delta?.content;
      if (typeof text === "string" && text) visible.push(text);
    } catch (err) {
      if (err instanceof SyntaxError) return;
      throw err;
    }
  });
  visible.finish();
  onFinish?.(finishReason ?? (hitTokenLimit ? "length" : undefined));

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
