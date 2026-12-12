# Optional AI in MotionWeb

Templates, manual HTML/CSS editing and export do not require an AI model or a key. The AI options do not download a model, sign in, or send prompts to a provider just because you open the editor.

## Local Ollama

1. Install [Ollama](https://ollama.com/download), start it, and choose a model your machine can run. For example, `ollama pull gemma3:1b` downloads a local model.
2. Start MotionWeb with the default Ollama address, or set `LOCAL_OLLAMA_URL` in your local `.env` if you're running a trusted Ollama instance at a different address. Both discovery and generation use that same address. This variable is a server startup setting, not a client-supplied URL.
3. In the editor, open **Settings → AI Models**, load the local model list, select the downloaded model and save local mode. Run the connection test before a long generation.
4. Enter a brief. The prompt, selected context and generated tokens stay between your editor and the configured Ollama instance. A manually configured remote Ollama instance is not local to your device.

Ollama is not bundled or installed automatically. The workbench uses Ollama's [list-models API](https://docs.ollama.com/api/tags) and [native streaming Chat API](https://docs.ollama.com/api/chat). It does not require an Ollama cloud account for a locally downloaded model.

## Browser Gemma (experimental)

The optional browser module uses WebGPU and [Transformers.js](https://huggingface.co/docs/transformers.js/v3.8.1/en/installation). When explicitly invoked, it loads the pinned runtime from jsDelivr and downloads [Gemma 3 270M ONNX](https://huggingface.co/onnx-community/gemma-3-270m-it-ONNX) model files from Hugging Face. It needs localhost or HTTPS, a compatible WebGPU adapter, sufficient memory, and a connection to obtain the assets. The prompt and generated text stay in the browser worker; it does not accept reference files, upload frames, or call a hosted AI endpoint. Assets and model weights are not bundled. Read the [Gemma Terms of Use](https://gemma.ai/resources/terms/) before enabling it.

The browser model produces a short brief or one title-card design. Its structured design is validated before MotionWeb builds editable HTML and CSS. Model text is escaped and rendered using a limited list of animation styles. A bad or incomplete model output is handled as an error, not executed. This is not an automatic film recreation or a drop-in replacement for a full creative reasoning model.

## Hosted NVIDIA NIM

NVIDIA's [API Catalog quickstart](https://docs.api.nvidia.com/nim/docs/api-quickstart) requires a developer API key. Availability, credits, model access and usage limits depend on your NVIDIA account. MotionWeb never tries to register or retrieve a key for you. Select NVIDIA in **Settings → AI Models**, enter a key you obtained from NVIDIA, fetch/select a model and test the connection. No key is needed to use manual mode or a locally downloaded Ollama model. Cloud mode sends the generation prompt and relevant project context to the selected provider. Reference media is kept local unless a cloud request explicitly opts in.

The developer server is a personal loopback workbench, not an authenticated hosted service. Keep it private. Provider settings are stored on the workbench machine; use a separate scoped credential you can rotate and never commit settings files or keys.
