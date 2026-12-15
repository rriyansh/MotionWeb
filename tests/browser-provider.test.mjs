import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright";

const enabled = process.env.MOTIONWEB_BROWSER_TEST === "1";
const root = fileURLToPath(new URL("../", import.meta.url));
const testKey = "fixture-credential-not-a-real-provider-token";

test("provider switcher is opt-in, validates free IDs and never reuses a key at another destination", {
  skip: !enabled, timeout: 60_000,
}, async () => {
  const workbench = await mkdtemp(join(tmpdir(), "motionweb-provider-test-"));
  let child;
  let browser;
  let closed;
  try {
    for (const name of ["lib", "public", "server.mjs"]) {
      await cp(resolve(root, name), join(workbench, name), { recursive: true });
    }
    await symlink(resolve(root, "node_modules"), join(workbench, "node_modules"), "junction");
    child = spawn(process.execPath, ["server.mjs"], {
      cwd: workbench, env: { PORT: "0" }, stdio: ["ignore", "pipe", "pipe"],
    });
    closed = once(child, "close");
    const address = await new Promise((ok, fail) => {
      let stdout = "";
      child.stdout.setEncoding("utf8").on("data", (chunk) => {
        stdout += chunk;
        const match = stdout.match(/Motion Web running at (http:\/\/\S+) /);
        if (match) ok(match[1]);
      });
      child.on("error", fail);
      void closed.then(([code]) => fail(new Error("Server exited early (" + code + ")")), fail);
    });
    browser = await chromium.launch({
      headless: true, executablePath: process.env.MOTIONWEB_TEST_CHROMIUM || undefined,
    });
    const page = await browser.newPage();
    const calls = [];
    const panelRequests = [];
    const cloudPaths = new Set(["/api/ai/models/cloud", "/api/ai/config", "/api/ai/test", "/api/chat/stream"]);
    const original = { mode: "local", provider: "ollama", model: "gemma3:270m", hasApiKey: false };
    let active = original;
    await page.route("**/*", async route => {
      const request = route.request();
      if (!request.url().startsWith(address) && !request.url().startsWith("blob:")) {
        await route.abort();
        return;
      }
      const url = new URL(request.url());
      if (url.pathname === "/workbench-settings.mjs") {
        panelRequests.push(url);
        // The first click fails locally; a second must not be blocked by a cached import.
        if (panelRequests.length === 1) await route.abort();
        else await route.continue();
      } else if (url.pathname === "/api/ai/models/local") {
        await route.fulfill({ json: { models: [{ id: "gemma3:270m" }] } });
      } else if (url.pathname === "/api/settings") {
        const actual = await route.fetch();
        const payload = await actual.json();
        await route.fulfill({ json: { ...payload, settings: { ...payload.settings, ai: active } } });
      } else if (cloudPaths.has(url.pathname)) {
        const data = request.postDataJSON();
        calls.push({ path: url.pathname, data });
        if (url.pathname === "/api/ai/models/cloud") {
          await route.fulfill({ json: {
            provider: data.provider,
            models: [{ id: "example/test:free", name: "Free example" }, { id: "example/paid", name: "Paid example" }],
          } });
        } else if (url.pathname === "/api/ai/config") {
          active = data.mode === "local" ? original : {
            mode: "api", provider: data.provider, model: data.model, baseUrl: data.baseUrl,
            freeOnly: data.freeOnly, hasApiKey: data.provider !== "kilo", maskedKey: data.provider === "kilo" ? "" : testKey,
          };
          await route.fulfill({ json: { settings: { ai: active } } });
        } else if (url.pathname === "/api/chat/stream") {
          await route.fulfill({ contentType: "text/event-stream", body: 'data: {"type":"done","reply":"Anonymous fixture finished","codeUpdated":false}\n\n' });
        } else if (active.provider === "kilo") {
          await route.fulfill({ json: { latencyMs: 19 } });
        } else {
          // Simulate a chat provider echoing a sensitive input in its error.
          await route.fulfill({ status: 400, json: { error: "Provider refused " + testKey } });
        }
      } else await route.continue();
    });
    await page.goto(address);
    await page.frameLocator("#previewFrame").getByRole("heading", { name: "Precision in Motion.", exact: true }).waitFor();
    assert.deepEqual(panelRequests, [], "initial editor must not request the settings module");
    assert.equal(await page.locator("#settingsModal").count(), 0);
    const settings = page.getByRole("button", { name: "Settings", exact: true });
    const firstError = page.waitForEvent("dialog").then(async dialog => {
      assert.match(dialog.message(), /could not load.*try again/i);
      await dialog.accept();
    });
    await settings.click();
    await firstError;
    await settings.click();
    await page.getByText(/1 installed model/).waitFor();
    assert.equal(panelRequests.length, 2);
    assert.equal(panelRequests[1].searchParams.get("retry"), "1");
    assert.deepEqual(calls, []);
    const provider = page.getByLabel("Hosted provider");
    const key = page.getByLabel("Your API key");
    const model = page.getByLabel("Model ID or filter");
    const fetchButton = page.getByRole("button", { name: "Fetch models", exact: true });
    const saveButton = page.getByRole("button", { name: "Save & use", exact: true });
    assert.equal(await key.isDisabled(), true);
    await provider.selectOption("openrouter");
    assert.equal(await page.getByLabel(/OpenRouter models with a :free ID only/).isChecked(), true);
    await key.fill(testKey);
    await fetchButton.click();
    await page.getByRole("button", { name: "example/test:free" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "example/paid" }).count(), 0);
    assert.equal(calls.at(-1).data.freeOnly, true);
    assert.equal(calls.at(-1).data.useSavedKey, false);
    await model.fill("example/paid");
    await saveButton.click();
    await page.getByText(/Choose an available :free ID/).waitFor();
    assert.equal(calls.filter(entry => entry.path === "/api/ai/config").length, 0);
    await model.fill("example/test:free");
    await saveButton.click();
    await page.getByText("Active: OpenRouter", { exact: true }).waitFor();
    assert.equal(await key.inputValue(), "");
    assert.equal(calls.at(-1).data.freeOnly, true);

    await page.getByRole("button", { name: "Test active model" }).click();
    await page.getByText(/active model did not return/).waitFor();
    assert.doesNotMatch(await page.locator("body").innerText(), new RegExp(testKey));

    await page.getByRole("button", { name: "Close", exact: true }).click();
    const pastCalls = calls.length;
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByText(/A key is saved for this destination/).waitFor();
    assert.equal(calls.length, pastCalls, "opening settings should not automatically contact a hosted API");
    assert.equal(panelRequests.length, 2, "reopening should reuse the mounted panel");
    await provider.selectOption("groq");
    assert.equal(await key.inputValue(), "");
    assert.equal(await model.inputValue(), "");
    await fetchButton.click();
    await page.getByText("Enter a key for this provider first.", { exact: true }).waitFor();
    assert.equal(calls.length, pastCalls);
    await provider.selectOption("custom");
    await page.getByLabel("Trusted API base URL").fill("http://example.com/v1");
    await key.fill(testKey);
    await fetchButton.click();
    await page.getByText(/Use HTTPS or a loopback HTTP URL/).waitFor();
    assert.equal(calls.length, pastCalls);

    page.once("dialog", dialog => dialog.dismiss());
    await page.getByRole("button", { name: "Use Ollama" }).click();
    assert.equal(calls.length, pastCalls);
    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "Use Ollama" }).click();
    await page.getByText("Active local model: gemma3:270m", { exact: true }).waitFor();
    assert.deepEqual(calls.at(-1).data, { clearKey: true, mode: "local", model: "gemma3:270m" });
    assert.equal(await key.inputValue(), "");

    await provider.selectOption("kilo");
    assert.equal(await key.isVisible(), false);
    await fetchButton.click();
    await page.getByRole("button", { name: "example/test:free" }).waitFor();
    assert.deepEqual(calls.at(-1).data, { provider: "kilo", freeOnly: true });
    await model.fill("example/test:free");
    page.once("dialog", dialog => dialog.accept());
    await saveButton.click();
    await page.getByText("Active: Kilo Free · no API key", { exact: true }).waitFor();
    assert.deepEqual(calls.at(-1).data, {
      mode: "api", provider: "kilo", model: "example/test:free", freeOnly: true, allowCloudText: true,
    });
    await page.getByRole("button", { name: "Test active model" }).click();
    await page.getByText("Active model responded (19 ms).", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    const prompt = page.getByPlaceholder("Message Motion Web...");
    await prompt.fill("A simple title card");
    assert.equal(await page.getByRole("button", { name: "Image", exact: true }).isDisabled(), true);
    page.once("dialog", dialog => dialog.dismiss());
    await page.getByRole("button", { name: "Send", exact: true }).click();
    assert.equal(calls.some(entry => entry.path === "/api/chat/stream"), false);
    assert.equal(await prompt.inputValue(), "A simple title card");
    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByText("Anonymous fixture finished", { exact: true }).waitFor();
    const generation = calls.find(entry => entry.path === "/api/chat/stream").data;
    assert.equal(generation.message, "A simple title card");
    assert.equal(generation.reference, null);
    assert.equal(generation.allowCloudReference, false);
    assert.equal(Object.hasOwn(generation, "studioBrief"), false);

    // Review the local draft before any request, including on a narrow viewport.
    await page.setViewportSize({ width: 393, height: 852 });
    const enhancement = page.locator("#studioEnhance");
    assert.equal(await enhancement.isChecked(), false);
    await prompt.fill("Make a launch video for my app");
    const beforeReview = calls.length;
    await enhancement.check();
    const brief = page.locator("#studioBrief");
    await brief.waitFor();
    assert.match(await brief.inputValue(), /Direction: Product Reveal/);
    const bounds = await brief.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 393);
    await prompt.fill("App kaise kaam karta hai, ek video banao");
    assert.match(await brief.inputValue(), /Direction: Workflow Explainer/);
    await prompt.fill("Explain the trend in a chart without inventing data");
    assert.match(await brief.inputValue(), /Direction: Data Story/);
    assert.match(await brief.inputValue(), /Never invent a number/);
    await prompt.fill("Make a launch video for my app");
    await page.locator("#studioStyle").selectOption("kinetic");
    assert.match(await brief.inputValue(), /Direction: Kinetic Type/);
    await brief.fill("Original request wins. Cut to the mark at 3.5 seconds.");
    assert.equal(calls.length, beforeReview);

    page.once("dialog", dialog => dialog.dismiss());
    await page.getByRole("button", { name: "Send", exact: true }).click();
    assert.equal(calls.length, beforeReview);
    assert.match(await brief.inputValue(), /3\.5 seconds/);
    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByText("Anonymous fixture finished", { exact: true }).nth(1).waitFor();
    assert.equal(calls.at(-1).data.message, "Make a launch video for my app");
    assert.equal(calls.at(-1).data.studioBrief, "Original request wins. Cut to the mark at 3.5 seconds.");

    await prompt.fill("/script One beat | Another beat");
    assert.equal(await brief.isVisible(), false);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByText("Anonymous fixture finished", { exact: true }).nth(2).waitFor();
    assert.equal(Object.hasOwn(calls.at(-1).data, "studioBrief"), false);

    // The other lazily mounted tabs still use the local workbench endpoints.
    const settingsRead = page.waitForResponse(response =>
      new URL(response.url()).pathname === "/api/settings" && response.request().method() === "GET");
    await settings.click();
    await settingsRead;
    await page.getByRole("button", { name: "Storage", exact: true }).click();
    await page.getByLabel("Default FPS", { exact: true }).selectOption("60");
    await page.locator("#saveStorageBtn").click();
    await page.getByText("Saved.", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Video frame rate").inputValue(), "60");
    await page.getByRole("button", { name: "Memory", exact: true }).click();
    const rules = page.getByLabel("Design Rules", { exact: true });
    await rules.fill("Prefer white captions.");
    await page.locator("#saveMemoryBtn").click();
    await page.waitForFunction(() => document.querySelector("#memorySavedMsg").textContent === "Saved.");
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.getByLabel("Project Name", { exact: true }).fill("Settings startup fixture");
    await page.getByRole("button", { name: "New Project", exact: true }).click();
    await page.locator("#projectList").getByText("Settings startup fixture", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    assert.equal(panelRequests.length, 2);
  } finally {
    await browser?.close();
    if (child) {
      child.kill();
      await closed;
    }
    await rm(workbench, { recursive: true, force: true });
  }
});
