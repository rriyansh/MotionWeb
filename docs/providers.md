# AI provider choices

MotionWeb is a personal loopback workbench. Open **Settings → AI Models** to switch an optional AI backend. Templates, the reference analyzer, the code/timeline editor and exports do not depend on a hosted model.

| Backend | Credential | Cost and limits |
|---|---|---|
| Manual templates and editing | None | No model request. |
| [Ollama running locally](https://docs.ollama.com/api/introduction) | None for the local server | You install Ollama and pull a model. Speed and capacity depend on your machine. A remote Ollama address is not local inference. |
| [Gemma in the browser](https://huggingface.co/onnx-community/gemma-3-270m-it-ONNX) | None for local inference | Opt-in WebGPU; roughly 310 MiB or more on first use, plus runtime and memory. Subject to [Gemma Terms](https://gemma.ai/resources/terms/). |
| [Kilo Free](https://kilo.ai/docs/gateway/authentication#anonymous-access) | None | Optional hosted anonymous chat. Published limit: 200 requests/hour/IP. Only currently listed, zero-priced `:free` text IDs are accepted. Never send sensitive prompts. |
| [OpenRouter free models](https://openrouter.ai/collections/free-models) | OpenRouter API key | Exact `:free` chat IDs in free-only mode. Availability and account quotas change. No automatic fallback to paid IDs. |
| [Groq](https://console.groq.com/docs/rate-limits) | GroqCloud API key | Some models are available on the Free plan with published, model-specific limits. Check your account before use. |
| [Google Gemini / AI Studio](https://ai.google.dev/gemini-api/docs/pricing) | Gemini API key | Limited eligible models, project and region dependent. Read Google’s limits and data use terms before sending anything sensitive. |
| [Hugging Face Inference Providers](https://huggingface.co/docs/inference-providers/main/pricing) | Hugging Face token with Inference Providers permission | Hosted billing is separate from open model weights. Current pricing lists no included credits for Free users. |
| [NVIDIA NIM](https://docs.api.nvidia.com/nim/docs/api-quickstart) | NVIDIA developer key | Model access, available credits and limits depend on the account. NVIDIA does not supply a no-key public inference endpoint. |
| Custom OpenAI-compatible | Your endpoint’s key | You set the trusted endpoint and handle its terms and costs. The URL must use HTTPS or loopback HTTP. |

Kilo is the anonymous hosted option. Choosing it requires confirmation that your brief and project chat context leave your device. It never accepts a key or media attachment. Its [provider documentation](https://kilo.ai/docs/gateway/models-and-providers#free-models) cautions against sending personal or confidential data to free endpoints. No hosted option is unlimited. The adapter checks model listing and chat under the chosen credentials; a visible catalog entry does not guarantee permission or quota to generate. Settings do not ping a hosted model or create an account automatically. To try a cloud backend:

1. Select the exact provider and supply its own key if it needs one. Do not paste keys into chat, commit them, or reuse a provider key on a different custom endpoint.
2. Fetch models and select a model you can use. For OpenRouter, leave **Free-only** enabled to enforce an exact `:free` model ID in both the picker and the server-side generation path.
3. Save the choice and click **Test Key**. This sends one real short request to the selected endpoint; it consumes quota and may be billed depending on your plan. A rate-limit or billing error is not retried on another provider.
4. Return to chat and send a brief when ready. A cloud call sends the brief and relevant project text to the selected provider. An attached reference is not uploaded to a cloud provider unless you explicitly allow that request.

The selected key is persisted in the local, ignored settings file. New settings writes use owner-only POSIX permissions and atomic replacement; this is **not encrypted** storage. The browser gets a masked indicator, not the key. A saved key can be reused only for the same provider and, for Custom, the exact normalized endpoint including its path.

Live account eligibility is separate from integration tests. Automated tests exercise official request and response shapes with fixtures and real loopback endpoints. They do not assert that an unconfigured hosted account can generate, that its quota is unlimited, or that every Gemma/WebGPU browser works. See [local setup and model caveats](local-ai.md).

### Offline script drafts

Type `/script Hook | Caption | Call to action` in the composer. MotionWeb turns one to six written beats into editable HTML and CSS with evenly spaced animation and a voiceover text draft. This is deterministic and works without a key, model download, or provider request, even if a cloud provider is selected. A model-written draft is a separate workflow: select Ollama or a configured cloud provider and send a regular prompt (for example, “Create a three-scene 9:16 demo intro with a hook, a feature caption, a call to action and matching narration”). Ollama must be installed locally; hosted access, quotas and latency vary.

NVIDIA NIM discovery lists compatible model IDs returned to your account by the API; this is not an entitlement to every model NVIDIA publishes. The studio uses an OpenAI-compatible streaming chat request. It does not use NIM's distinct embedding, image-generation or speech APIs. Only attach reference images to a model you know supports images, and confirm the hosted transfer in the workbench.
