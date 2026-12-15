// Settings is deliberately off the cold workbench path. Keep the modal and its
// controller together so they load once, only when the user opens Settings.
const markup = `  <div class="modal-backdrop" id="settingsModal">
  <div class="modal glass-panel" id="settingsModalCard">
    <div class="modal-header">
      <h2>Settings</h2>
      <button class="btn" id="closeSettingsBtn">Close</button>
    </div>

    <div class="settings-tabs">
      <div class="tabs">
        <button class="tab-btn active" data-stab="ai">AI Models</button>
        <button class="tab-btn" data-stab="storage">Storage</button>
        <button class="tab-btn" data-stab="projects">Projects</button>
        <button class="tab-btn" data-stab="memory">Memory</button>
      </div>
    </div>

    <div class="modal-body">
      <div class="settings-section active" id="sectionAi">
        <div class="section-card">
          <div class="section-title">
            <span>Local first</span>
            <button class="btn compact" id="loadLocalModelsBtn" type="button">Check Ollama</button>
          </div>
          <p class="provider-note">Templates, the split editor and reference analysis work immediately without a key. Local Ollama needs a downloaded model. Browser Gemma is an optional WebGPU download in the workbench.</p>
          <div class="inline-row">
            <select id="localModelSelect" aria-label="Installed Ollama model" style="flex: 1; background: rgba(255,255,255,0.06); border: 1px solid var(--border); color: #fff; border-radius: 12px; padding: 8px 12px; font-family: var(--font); font-size: 12.5px;" disabled>
              <option value="">Check for installed models</option>
            </select>
            <button class="btn" id="useLocalBtn" type="button" disabled>Use Ollama</button>
          </div>
          <div class="hint" id="localStatusMsg" role="status"></div>
        </div>

        <div class="section-card">
          <div class="section-title">
            <span>Hosted provider switcher</span>
            <span class="hint" id="savedKeyBadge">Local active</span>
          </div>
          <p class="provider-note" id="providerTerms">Kilo Free needs no key; other hosted providers use your key. Model availability, credits and rate limits are set by the provider.</p>

          <div class="field-row">
            <div class="field">
              <label for="providerSelect">Hosted provider</label>
              <select id="providerSelect" aria-describedby="providerTerms providerHint">
                <option value="">Choose a provider</option>
                <optgroup label="Anonymous hosted (rate-limited)">
                  <option value="kilo">Kilo Free · no API key</option>
                </optgroup>
                <optgroup label="Bring your own key">
                  <option value="openrouter">OpenRouter</option>
                  <option value="groq">Groq</option>
                  <option value="gemini">Google Gemini API</option>
                  <option value="huggingface">Hugging Face Inference Providers</option>
                  <option value="nvidia">NVIDIA NIM</option>
                </optgroup>
                <optgroup label="Other endpoints">
                  <option value="anthropic">Anthropic (Claude)</option>
                  <option value="openai">OpenAI</option>
                  <option value="xai">xAI (Grok)</option>
                  <option value="custom">Custom OpenAI-compatible endpoint</option>
                </optgroup>
              </select>
            </div>
            <div class="field" id="customBaseWrap" hidden>
              <label for="customBaseInput">Trusted API base URL</label>
              <input type="url" id="customBaseInput" placeholder="https://api.example.com/v1" spellcheck="false" autocomplete="off" />
            </div>
          </div>
          <p class="provider-note" id="providerHint">Choose the exact destination before entering a key.</p>
          <label class="provider-filter" id="freeModelWrap" hidden>
            <input type="checkbox" id="freeModelOnly" checked />
            OpenRouter models with a :free ID only
          </label>

          <div class="field" id="providerKeyField">
            <label for="apiKeyInput">Your API key</label>
            <div class="inline-row">
              <input type="password" id="apiKeyInput" placeholder="Paste your provider key" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="2048" />
            </div>
            <span class="hint" id="providerKeyHelp">The key is sent only when you fetch models or save this provider.</span>
          </div>
          <div class="inline-row"><button class="btn" id="fetchCloudModelsBtn" type="button">Fetch models</button></div>

          <div class="field">
            <label for="modelSearchInput">Model ID or filter</label>
            <input type="text" id="modelSearchInput" placeholder="Search or enter an exact model ID" spellcheck="false" maxlength="256" />
            <div class="model-list" id="cloudModelList" aria-label="Provider models"></div>
          </div>

          <div class="inline-row" style="justify-content: space-between; flex-wrap: wrap;">
            <div class="inline-row">
              <button class="btn primary" id="saveCloudApiBtn" type="button">Save &amp; use</button>
              <button class="btn" id="testApiBtn" type="button">Test active model</button>
            </div>
            <span class="hint" id="cloudStatusMsg" role="status"></span>
          </div>
        </div>
      </div>

      <div class="settings-section" id="sectionStorage">
        <div class="field">
          <label for="storageDirInput">Folder Path</label>
          <input type="text" id="storageDirInput" placeholder="~/Downloads/MotionWeb" />
        </div>

        <div class="field-row">
          <div class="field">
            <label for="resolutionSelect">Resolution</label>
            <select id="resolutionSelect">
              <option value="720p">720p</option>
              <option value="1080p">1080p</option>
            </select>
          </div>
          <div class="field">
            <label for="defaultFpsSelect">Default FPS</label>
            <select id="defaultFpsSelect">
              <option value="30">30 FPS · Fast preview</option>
              <option value="60">60 FPS</option>
              <option value="120">120 FPS</option>
            </select>
          </div>
        </div>

        <div>
          <button class="btn primary" id="saveStorageBtn">Save</button>
          <span class="hint" id="storageSavedMsg" style="margin-left: 10px;"></span>
        </div>

        <div class="field">
          <label>Saved Videos</label>
          <div class="storage-list" id="storageList"></div>
        </div>
      </div>

      <div class="settings-section" id="sectionProjects">
        <div class="section-card">
          <div class="field-row">
            <div class="field">
              <label for="newProjectName">Project Name</label>
              <input type="text" id="newProjectName" placeholder="Launch Promo" />
            </div>
            <div class="field">
              <label for="newProjectTemplate">Template</label>
              <select id="newProjectTemplate"></select>
            </div>
          </div>
          <div><button class="btn primary" id="createProjectBtn">New Project</button></div>
        </div>
        <div class="storage-list" id="projectList"></div>
      </div>

      <div class="settings-section" id="sectionMemory">
        <div class="field">
          <label for="memoryRulesInput">Design Rules</label>
          <textarea id="memoryRulesInput"></textarea>
        </div>
        <div>
          <button class="btn primary" id="saveMemoryBtn">Save</button>
          <span class="hint" id="memorySavedMsg" style="margin-left: 10px;"></span>
        </div>
      </div>
    </div>
  </div>
  </div>
`;
const styles = `
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: rgba(0, 0, 0, 0.7);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transition: opacity 0.34s ease, visibility 0.34s ease;
  }

  .modal-backdrop.open { opacity: 1; visibility: visible; pointer-events: auto; }

  .modal {
    width: 100%;
    max-width: 600px;
    max-height: 86vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: rgba(16, 16, 18, 0.88);
    transform-origin: center center;
    transform: translate3d(var(--tx, 0px), var(--ty, 0px), 0) scale(0.14, 0.08);
    opacity: 0;
    filter: blur(10px);
    transition:
      transform 0.44s cubic-bezier(0.55, 0.06, 0.68, 0.19),
      opacity 0.28s ease,
      filter 0.3s ease;
  }

  .modal-backdrop.open .modal {
    transform: translate3d(0, 0, 0) scale(1, 1);
    opacity: 1;
    filter: blur(0px);
    transition:
      transform 0.48s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.28s ease,
      filter 0.32s ease;
  }

  .modal-header {
    padding: 16px 22px;
    border-bottom: 1px solid var(--border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .modal-header h2 { margin: 0; font-size: 16px; font-weight: 600; letter-spacing: -0.02em; }
  .settings-tabs { padding: 12px 22px 0; display: flex; gap: 8px; flex-wrap: wrap; }

  .modal-body {
    padding: 18px 22px 22px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .settings-section { display: none; flex-direction: column; gap: 14px; }
  .settings-section.active { display: flex; }

  .section-card {
    padding: 15px 16px;
    border-radius: var(--radius-lg);
    background: rgba(255, 255, 255, 0.035);
    border: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 11px;
  }

  .section-title {
    font-size: 13px;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .field { display: flex; flex-direction: column; gap: 6px; }
  .field label { font-size: 12px; font-weight: 500; color: var(--muted); }

  .field input,
  .field select,
  .field textarea {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid var(--border);
    color: var(--text);
    border-radius: var(--radius-md);
    padding: 9px 12px;
    font-family: var(--font);
    font-size: 13px;
    outline: none;
  }

  .field textarea { min-height: 160px; resize: vertical; line-height: 1.55; }
  .field input:focus, .field select:focus, .field textarea:focus { border-color: var(--border-strong); }
  .field select option { background: #0d0d0f; color: #ffffff; }

  .field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .model-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 160px;
    overflow-y: auto;
    padding: 4px;
    border-radius: var(--radius-md);
    background: rgba(0, 0, 0, 0.4);
    border: 1px solid var(--border);
  }

  .model-option {
    display: flex;
    align-items: center;
    padding: 8px 11px;
    border-radius: 10px;
    background: transparent;
    border: 1px solid transparent;
    color: var(--text);
    font-family: var(--font);
    font-size: 12.5px;
    text-align: left;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .model-option:hover { background: rgba(255, 255, 255, 0.08); }
  .model-option.selected { background: #ffffff; color: #000000; font-weight: 600; }

  .storage-list { display: flex; flex-direction: column; gap: 8px; max-height: 200px; overflow-y: auto; }

  .storage-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 12px;
    border-radius: var(--radius-md);
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid var(--border);
    font-size: 12.5px;
  }

  .storage-item.active-row { border-color: var(--border-strong); background: rgba(255, 255, 255, 0.09); }
  .storage-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .storage-name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .storage-sub { font-size: 11px; color: var(--dim); }
  .storage-actions { display: flex; gap: 6px; flex-shrink: 0; }
  .provider-filter { display: flex; align-items: center; gap: 7px; font-size: 12px; }
  .provider-filter[hidden], #customBaseWrap[hidden], #providerKeyField[hidden] { display: none; }
`;

export function mountSettings({ settingsBtn, appState, hostedActive, updateAiHeaderBadge,
  hydrateProject, updateStageScale, exportResolution, fpsSelect }) {
  const template = document.createElement("template");
  template.innerHTML = markup;
  const style = document.createElement("style");
  style.textContent = styles;
  document.head.append(style);
  document.body.append(template.content);
  const settingsModal = document.getElementById("settingsModal");
  const settingsModalCard = document.getElementById("settingsModalCard");
  const closeSettingsBtn = document.getElementById("closeSettingsBtn");

  const providerSelect = document.getElementById("providerSelect");
  const customBaseWrap = document.getElementById("customBaseWrap");
  const customBaseInput = document.getElementById("customBaseInput");
  const apiKeyInput = document.getElementById("apiKeyInput");
  const providerHint = document.getElementById("providerHint");
  const providerKeyHelp = document.getElementById("providerKeyHelp");
  const providerKeyField = document.getElementById("providerKeyField");
  const freeModelOnly = document.getElementById("freeModelOnly");
  const freeModelWrap = document.getElementById("freeModelWrap");
  let cloudCatalogRequest = null;
  let settingsRequest = null;
  let savingProvider = false;
  let cloudTestRequest = null;
  const savedKeyBadge = document.getElementById("savedKeyBadge");
  const fetchCloudModelsBtn = document.getElementById("fetchCloudModelsBtn");
  const modelSearchInput = document.getElementById("modelSearchInput");
  const cloudModelList = document.getElementById("cloudModelList");
  const saveCloudApiBtn = document.getElementById("saveCloudApiBtn");
  const testApiBtn = document.getElementById("testApiBtn");
  const cloudStatusMsg = document.getElementById("cloudStatusMsg");

  const loadLocalModelsBtn = document.getElementById("loadLocalModelsBtn");
  const localModelSelect = document.getElementById("localModelSelect");
  const useLocalBtn = document.getElementById("useLocalBtn");
  const localStatusMsg = document.getElementById("localStatusMsg");

  const storageDirInput = document.getElementById("storageDirInput");
  const resolutionSelect = document.getElementById("resolutionSelect");
  const defaultFpsSelect = document.getElementById("defaultFpsSelect");
  const saveStorageBtn = document.getElementById("saveStorageBtn");
  const storageSavedMsg = document.getElementById("storageSavedMsg");
  const storageList = document.getElementById("storageList");

  const newProjectName = document.getElementById("newProjectName");
  const newProjectTemplate = document.getElementById("newProjectTemplate");
  const createProjectBtn = document.getElementById("createProjectBtn");
  const projectList = document.getElementById("projectList");

  const memoryRulesInput = document.getElementById("memoryRulesInput");
  const saveMemoryBtn = document.getElementById("saveMemoryBtn");
  const memorySavedMsg = document.getElementById("memorySavedMsg");

  function computeModalOrigin() {
    const rect = settingsBtn.getBoundingClientRect();
    const tx = rect.left + rect.width / 2 - window.innerWidth / 2;
    const ty = rect.top + rect.height / 2 - window.innerHeight / 2;
    settingsModalCard.style.setProperty("--tx", `${Math.round(tx)}px`);
    settingsModalCard.style.setProperty("--ty", `${Math.round(ty)}px`);
  }

  function setCloudStatus(text, type = "") {
    cloudStatusMsg.textContent = text;
    cloudStatusMsg.classList.toggle("error", type === "error");
    cloudStatusMsg.classList.toggle("ok", type === "ok");
  }

  const providerNotes = {
    kilo: "Anonymous Kilo Gateway text generation. No API key is sent. Requests are rate-limited; prompts and project text leave this machine. No image upload.",
    openrouter: "Use your OpenRouter key. :free IDs may have lower limits or be temporarily unavailable. No paid fallback is selected.",
    groq: "Use your Groq key. Rate limits and eligible model access depend on your account.",
    gemini: "Use a Google AI Studio key. Free-tier eligibility depends on the model, region and project.",
    huggingface: "Use a Hugging Face token with Inference Providers permission. Credits are limited and model availability varies.",
    nvidia: "Use an NVIDIA API Catalog key. Access and credits depend on your NVIDIA account.",
    anthropic: "Use your Anthropic key. Review your account's billing and limits before testing.",
    openai: "Use your OpenAI API key. Review your account's billing and limits before testing.",
    xai: "Use your xAI key. Review your account's billing and limits before testing.",
    custom: "Send a key only to a trusted OpenAI-compatible base URL. Check that endpoint's billing, privacy and rate limits.",
  };

  function normalizeCustomBase(value) {
    try {
      const url = new URL(value.trim());
      const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
      if ((url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
          url.username || url.password || url.search || url.hash) return "";
      return url.href.replace(/\/+$/, "");
    } catch {
      return "";
    }
  }

  function matchesSavedDestination(provider, baseUrl) {
    return appState.ai.mode === "api" && appState.ai.hasApiKey &&
      appState.ai.provider === provider &&
      (provider !== "custom" || Boolean(baseUrl) && baseUrl === normalizeCustomBase(appState.ai.baseUrl || ""));
  }

  function refreshProviderForm() {
    const provider = providerSelect.value;
    const apiActive = hostedActive(appState.ai);
    const canReuse = matchesSavedDestination(provider, provider === "custom" ? normalizeCustomBase(customBaseInput.value) : "");
    const activeProviderName = Array.from(providerSelect.options).find(o => o.value === appState.ai.provider)?.textContent;
    customBaseWrap.hidden = provider !== "custom";
    freeModelWrap.hidden = provider !== "openrouter";
    providerKeyField.hidden = provider === "kilo";
    providerHint.textContent = providerNotes[provider] || "Choose the exact destination before entering a key.";
    providerKeyHelp.textContent = canReuse ?
      "A key is saved for this destination. Leave blank to reuse it." :
      "Enter a key for this destination. A saved key from another provider is never reused.";
    const formLocked = savingProvider || Boolean(settingsRequest);
    apiKeyInput.disabled = !provider || provider === "kilo" || formLocked;
    providerSelect.disabled = formLocked;
    customBaseInput.disabled = formLocked;
    freeModelOnly.disabled = formLocked;
    modelSearchInput.disabled = !provider || formLocked;
    fetchCloudModelsBtn.disabled = !provider || formLocked || Boolean(cloudCatalogRequest);
    saveCloudApiBtn.disabled = !provider || formLocked || Boolean(cloudCatalogRequest) || Boolean(cloudTestRequest) || appState.busy;
    testApiBtn.disabled = !apiActive || formLocked || Boolean(cloudTestRequest) || appState.busy;
    savedKeyBadge.textContent = apiActive ? `Active: ${activeProviderName || appState.ai.provider}` : "Local active";
  }

  function resetCloudCatalog({ clearModel = true, clearKey = false } = {}) {
    cloudCatalogRequest?.abort();
    cloudCatalogRequest = null;
    appState.cloudModels = [];
    appState.catalogChecked = false;
    if (clearKey) apiKeyInput.value = "";
    if (clearModel) {
      appState.selectedCloudModel = "";
      modelSearchInput.value = "";
    }
    renderCloudModels();
    refreshProviderForm();
  }

  const freeId = (id) => id.toLowerCase().endsWith(":free");
  const selectedFreeOnly = () => providerSelect.value === "kilo" ||
    providerSelect.value === "openrouter" && freeModelOnly.checked;
  const validModelId = (id) => typeof id === "string" && /^[a-zA-Z0-9@][a-zA-Z0-9._:/@+\-]{0,255}$/.test(id);

  function renderCloudModels() {
    const query = modelSearchInput.value.trim();
    const filtered = appState.cloudModels
      .filter(m => !query || m.id.toLowerCase().includes(query.toLowerCase()) || m.name.toLowerCase().includes(query.toLowerCase()));
    const onlyFree = selectedFreeOnly();
    cloudModelList.replaceChildren();
    for (const item of filtered.slice(0, 100)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "model-option" + (appState.selectedCloudModel === item.id ? " selected" : "");
      button.textContent = item.id;
      button.setAttribute("aria-pressed", String(appState.selectedCloudModel === item.id));
      button.onclick = () => {
        appState.selectedCloudModel = item.id;
        modelSearchInput.value = item.id;
        renderCloudModels();
      };
      cloudModelList.appendChild(button);
    }
    if (onlyFree && appState.catalogChecked && !appState.cloudModels.length) {
      const note = document.createElement("p");
      note.className = "provider-note";
      note.textContent = "No :free models were returned. Try again later or switch to Ollama or a template.";
      cloudModelList.appendChild(note);
    }
  }

  function destinationFields() {
    const provider = providerSelect.value;
    if (!provider) {
      setCloudStatus("Choose a hosted provider first.", "error");
      return null;
    }
    if (provider === "kilo") return { provider, freeOnly: true };
    const baseUrl = provider === "custom" ? normalizeCustomBase(customBaseInput.value) : "";
    if (provider === "custom" && !baseUrl) {
      setCloudStatus("Use HTTPS or a loopback HTTP URL, with no embedded credentials, query or fragment.", "error");
      return null;
    }
    const apiKey = apiKeyInput.value.trim();
    const useSavedKey = !apiKey && matchesSavedDestination(provider, baseUrl);
    if (!apiKey && !useSavedKey) {
      setCloudStatus("Enter a key for this provider first.", "error");
      return null;
    }
    return { provider, baseUrl, apiKey, useSavedKey, freeOnly: selectedFreeOnly() };
  }

  async function fetchCloudModels() {
    const payload = destinationFields();
    if (!payload || cloudCatalogRequest || savingProvider) return;
    const controller = new AbortController();
    cloudCatalogRequest = controller;
    refreshProviderForm();
    setCloudStatus("Fetching catalog…");
    try {
      const res = await fetch("/api/ai/models/cloud", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (cloudCatalogRequest !== controller) return;
      if (!res.ok || data.provider !== payload.provider || !Array.isArray(data.models)) {
        setCloudStatus("Could not load this catalog. Check the provider key, permissions and quota.", "error");
        return;
      }
      appState.cloudModels = data.models
        .filter(m => m && validModelId(m.id) && (!payload.freeOnly || freeId(m.id)))
        .map(m => ({ id: m.id, name: typeof m.name === "string" ? m.name : m.id }));
      appState.catalogChecked = true;
      if (payload.freeOnly && !appState.cloudModels.length) {
        appState.selectedCloudModel = "";
        modelSearchInput.value = "";
      }
      renderCloudModels();
      setCloudStatus(appState.cloudModels.length ?
        `${appState.cloudModels.length} model IDs loaded. Generation has not been tested.` : "No eligible model IDs found.",
        appState.cloudModels.length ? "ok" : "");
    } catch (error) {
      if (error.name !== "AbortError" && cloudCatalogRequest === controller) {
        setCloudStatus("Could not load this catalog. Check your workbench connection.", "error");
      }
    } finally {
      if (cloudCatalogRequest === controller) cloudCatalogRequest = null;
      refreshProviderForm();
    }
  }

  async function saveCloudApiConfig() {
    const payload = destinationFields();
    if (!payload || savingProvider || cloudCatalogRequest || cloudTestRequest || appState.busy) return;
    const model = modelSearchInput.value.trim() || appState.selectedCloudModel;
    if (!validModelId(model)) {
      setCloudStatus("Select a model or enter an exact model ID.", "error");
      return;
    }
    if (payload.freeOnly && (!freeId(model) ||
        appState.catalogChecked && !appState.cloudModels.some(item => item.id === model))) {
      const hint = payload.provider === "kilo" ? "Choose an available :free ID from Kilo." :
        "Choose an available :free ID, or turn off the free-only filter and review billing.";
      setCloudStatus(hint, "error");
      return;
    }
    if (payload.provider === "kilo" &&
        !confirm("Use an anonymous hosted Kilo model? Typed prompts and project text leave this machine. Limits apply and no reference files are sent.")) return;
    if (payload.provider === "openrouter" && !freeId(model) &&
        !confirm("This model is not identified as free. Your OpenRouter account may be charged. Save and use it?")) return;

    savingProvider = true;
    refreshProviderForm();
    setCloudStatus("Saving provider…");
    try {
      const res = await fetch("/api/ai/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload, apiKey: payload.apiKey || undefined, mode: "api", model,
          allowCloudText: payload.provider === "kilo" ? true : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.settings?.ai) {
        setCloudStatus("Could not save provider. Check the model, key and endpoint.", "error");
        return;
      }
      updateAiHeaderBadge(data.settings.ai);
      apiKeyInput.value = "";
      setCloudStatus("Saved. Use Test active model to verify generation.", "ok");
    } catch {
      setCloudStatus("The local workbench could not save the provider.", "error");
    } finally {
      savingProvider = false;
      refreshProviderForm();
    }
  }

  async function testSavedAi() {
    if (cloudTestRequest || savingProvider || appState.busy || !hostedActive(appState.ai)) return;
    const controller = new AbortController();
    cloudTestRequest = controller;
    refreshProviderForm();
    setCloudStatus(appState.ai.provider === "kilo" ? "Testing the anonymous hosted model…" : "Testing the active model. This uses provider quota…");
    try {
      const res = await fetch("/api/ai/test", { method: "POST", signal: controller.signal });
      const data = await res.json();
      if (cloudTestRequest !== controller) return;
      if (!res.ok || !Number.isFinite(data.latencyMs)) {
        setCloudStatus("The active model did not return a response. Check provider access, quota and credentials.", "error");
        return;
      }
      setCloudStatus(`Active model responded (${Math.round(data.latencyMs)} ms).`, "ok");
    } catch (error) {
      if (error.name !== "AbortError") setCloudStatus("Could not reach the local workbench.", "error");
    } finally {
      if (cloudTestRequest === controller) cloudTestRequest = null;
      refreshProviderForm();
    }
  }

  async function loadLocalModels() {
    if (loadLocalModelsBtn.disabled) return;
    loadLocalModelsBtn.disabled = true;
    useLocalBtn.disabled = true;
    localModelSelect.disabled = true;
    const previous = localModelSelect.value;
    localStatusMsg.textContent = "Checking the configured Ollama address…";
    try {
      const res = await fetch("/api/ai/models/local");
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.models)) {
        localModelSelect.replaceChildren(new Option("Ollama not available", ""));
        localStatusMsg.textContent = "Ollama is unreachable. Start it and check your local address, or use a template.";
        return;
      }
      const models = data.models.filter(m => m && validModelId(m.id));
      localModelSelect.replaceChildren(...models.map(m => new Option(m.id, m.id)));
      if (!models.length) {
        localModelSelect.append(new Option("No installed models", ""));
        localStatusMsg.textContent = "No local models found. Download a model with Ollama, then check again.";
        return;
      }
      const chosen = appState.ai.mode === "local" ? appState.ai.model : previous;
      if (models.some(m => m.id === chosen)) localModelSelect.value = chosen;
      localModelSelect.disabled = false;
      useLocalBtn.disabled = false;
      localStatusMsg.textContent = `${models.length} installed model(s). No hosted API key needed.`;
    } catch {
      localModelSelect.replaceChildren(new Option("Ollama not available", ""));
      localStatusMsg.textContent = "Could not reach the workbench. Templates and manual editing remain available.";
    } finally {
      loadLocalModelsBtn.disabled = false;
    }
  }

  async function switchToLocalMode() {
    if (!localModelSelect.value || savingProvider || cloudTestRequest || appState.busy) return;
    if (appState.ai.hasApiKey && !confirm("Switching to Ollama clears the saved hosted key from this workbench. Continue?")) return;
    useLocalBtn.disabled = true;
    savingProvider = true;
    refreshProviderForm();
    try {
      const res = await fetch("/api/ai/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearKey: true, mode: "local", model: localModelSelect.value }),
      });
      const data = await res.json();
      if (!res.ok || !data.settings?.ai) {
        localStatusMsg.textContent = "Could not activate Ollama.";
        return;
      }
      updateAiHeaderBadge(data.settings.ai);
      providerSelect.value = "";
      customBaseInput.value = "";
      resetCloudCatalog({ clearKey: true });
      setCloudStatus("");
      localStatusMsg.textContent = `Active local model: ${data.settings.ai.model}`;
    } catch {
      localStatusMsg.textContent = "Could not reach the local workbench to save Ollama settings.";
    } finally {
      savingProvider = false;
      useLocalBtn.disabled = !localModelSelect.value;
      refreshProviderForm();
    }
  }

  function formatBytes(bytes) {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function renderStorageList(videos) {
    storageList.innerHTML = "";
    if (!videos || videos.length === 0) {
      storageList.innerHTML = `<div class="hint">Empty</div>`;
      return;
    }
    for (const vid of videos) {
      const row = document.createElement("div");
      row.className = "storage-item";
      row.innerHTML = `<div class="storage-meta"><div class="storage-name">${vid.name}</div><div class="storage-sub">${formatBytes(vid.sizeBytes)}</div></div>`;

      const actions = document.createElement("div");
      actions.className = "storage-actions";

      const dlBtn = document.createElement("button");
      dlBtn.className = "btn compact";
      dlBtn.textContent = "Download";
      dlBtn.onclick = () => {
        window.location.href = `/api/storage/${encodeURIComponent(vid.name)}`;
      };

      const delBtn = document.createElement("button");
      delBtn.className = "btn compact";
      delBtn.textContent = "Delete";
      delBtn.onclick = async () => {
        const res = await fetch(`/api/storage/${encodeURIComponent(vid.name)}`, { method: "DELETE" });
        const data = await res.json();
        if (res.ok) renderStorageList(data.videos);
      };

      actions.appendChild(dlBtn);
      actions.appendChild(delBtn);
      row.appendChild(actions);
      storageList.appendChild(row);
    }
  }

  function renderProjectList(projectsPayload) {
    projectList.innerHTML = "";
    const list = projectsPayload?.projects || [];
    for (const p of list) {
      const isCurrent = p.id === projectsPayload.activeId;
      const row = document.createElement("div");
      row.className = `storage-item${isCurrent ? " active-row" : ""}`;
      row.innerHTML = `<div class="storage-meta"><div class="storage-name">${p.name}</div></div>`;

      const actions = document.createElement("div");
      actions.className = "storage-actions";

      if (!isCurrent) {
        const openBtn = document.createElement("button");
        openBtn.className = "btn compact primary";
        openBtn.textContent = "Open";
        openBtn.onclick = async () => {
          const res = await fetch(`/api/projects/${encodeURIComponent(p.id)}/select`, { method: "POST" });
          const data = await res.json();
          if (res.ok) {
            hydrateProject(data.project);
            renderProjectList(data.projects);
          }
        };
        actions.appendChild(openBtn);
      }

      const delBtn = document.createElement("button");
      delBtn.className = "btn compact";
      delBtn.textContent = "Delete";
      delBtn.onclick = async () => {
        const res = await fetch(`/api/projects/${encodeURIComponent(p.id)}`, { method: "DELETE" });
        const data = await res.json();
        if (res.ok) {
          hydrateProject(data.project);
          renderProjectList(data.projects);
        }
      };

      actions.appendChild(delBtn);
      row.appendChild(actions);
      projectList.appendChild(row);
    }
  }

  async function openSettingsModal() {
    setCloudStatus("");
    storageSavedMsg.textContent = "";
    memorySavedMsg.textContent = "";
    computeModalOrigin();
    requestAnimationFrame(() => settingsModal.classList.add("open"));

    settingsRequest?.abort();
    const controller = new AbortController();
    settingsRequest = controller;
    refreshProviderForm();
    try {
      const res = await fetch("/api/settings", { signal: controller.signal });
      const data = await res.json();
      if (settingsRequest !== controller) return;
      if (!res.ok || !data.settings?.ai) throw new Error("Invalid settings response.");
      const s = data.settings;

      storageDirInput.value = s.storageDir;
      resolutionSelect.value = s.resolution;
      defaultFpsSelect.value = String(s.defaultFps);
      memoryRulesInput.value = data.tasteRules || "";
      renderStorageList(data.videos);
      renderProjectList(data.projects);

      newProjectTemplate.innerHTML = "";
      for (const t of data.templates || []) {
        const opt = document.createElement("option");
        opt.value = t.id;
        opt.textContent = t.name;
        newProjectTemplate.appendChild(opt);
      }

      updateAiHeaderBadge(s.ai);
      resetCloudCatalog({ clearKey: true });
      if (hostedActive(s.ai)) {
        providerSelect.value = s.ai.provider;
        customBaseInput.value = s.ai.provider === "custom" ? s.ai.baseUrl || "" : "";
        appState.selectedCloudModel = s.ai.model || "";
        modelSearchInput.value = appState.selectedCloudModel;
        freeModelOnly.checked = s.ai.provider !== "openrouter" ||
          (typeof s.ai.freeOnly === "boolean" ? s.ai.freeOnly : freeId(s.ai.model || ""));
      } else {
        providerSelect.value = "";
        customBaseInput.value = "";
        freeModelOnly.checked = true;
      }
      refreshProviderForm();
      if (!loadLocalModelsBtn.disabled) void loadLocalModels();
    } catch (error) {
      if (error.name !== "AbortError" && settingsRequest === controller) {
        setCloudStatus("Could not read settings from the local workbench.", "error");
      }
    } finally {
      if (settingsRequest === controller) settingsRequest = null;
      refreshProviderForm();
    }
  }

  async function saveStorageSettings() {
    saveStorageBtn.disabled = true;
    storageSavedMsg.textContent = "Saving...";
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storageDir: storageDirInput.value,
          resolution: resolutionSelect.value,
          defaultFps: Number(defaultFpsSelect.value),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        storageSavedMsg.textContent = data.error || "Failed.";
        return;
      }
      appState.resolution = data.settings.resolution;
      exportResolution.value = appState.resolution;
      if (!exportResolution.value) exportResolution.value = "720p";
      fpsSelect.value = String(data.settings.defaultFps);
      storageDirInput.value = data.settings.storageDir;
      renderStorageList(data.videos);
      updateStageScale();
      storageSavedMsg.textContent = "Saved.";
    } finally {
      saveStorageBtn.disabled = false;
    }
  }

  document.querySelectorAll("[data-stab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-stab]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.dataset.stab;
      document.getElementById("sectionAi").classList.toggle("active", tab === "ai");
      document.getElementById("sectionStorage").classList.toggle("active", tab === "storage");
      document.getElementById("sectionProjects").classList.toggle("active", tab === "projects");
      document.getElementById("sectionMemory").classList.toggle("active", tab === "memory");
    });
  });

  // Settings modal closes strictly via its Close button
  closeSettingsBtn.addEventListener("click", () => {
    settingsRequest?.abort();
    settingsRequest = null;
    resetCloudCatalog({ clearKey: true, clearModel: false });
    cloudTestRequest?.abort();
    cloudTestRequest = null;
    computeModalOrigin();
    settingsModal.classList.remove("open");
  });

  providerSelect.addEventListener("change", () => {
    customBaseInput.value = "";
    freeModelOnly.checked = true;
    resetCloudCatalog({ clearKey: true });
    setCloudStatus("");
  });
  customBaseInput.addEventListener("input", () => {
    resetCloudCatalog({ clearKey: true });
    setCloudStatus("");
  });
  freeModelOnly.addEventListener("change", () => resetCloudCatalog());
  apiKeyInput.addEventListener("input", () => resetCloudCatalog({ clearModel: false }));
  fetchCloudModelsBtn.addEventListener("click", fetchCloudModels);
  modelSearchInput.addEventListener("input", () => {
    appState.selectedCloudModel = "";
    renderCloudModels();
  });
  saveCloudApiBtn.addEventListener("click", saveCloudApiConfig);
  testApiBtn.addEventListener("click", testSavedAi);
  loadLocalModelsBtn.addEventListener("click", loadLocalModels);
  useLocalBtn.addEventListener("click", switchToLocalMode);
  saveStorageBtn.addEventListener("click", saveStorageSettings);

  createProjectBtn.addEventListener("click", async () => {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newProjectName.value.trim() || "Untitled",
        templateId: newProjectTemplate.value,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      newProjectName.value = "";
      hydrateProject(data.project);
      renderProjectList(data.projects);
    }
  });

  saveMemoryBtn.addEventListener("click", async () => {
    saveMemoryBtn.disabled = true;
    memorySavedMsg.textContent = "Saving...";
    try {
      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: memoryRulesInput.value }),
      });
      if (res.ok) memorySavedMsg.textContent = "Saved.";
    } finally {
      saveMemoryBtn.disabled = false;
    }
  });

  return { open: openSettingsModal, refresh: refreshProviderForm };
}
