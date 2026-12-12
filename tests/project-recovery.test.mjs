import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

test("missing and malformed indexes recover saved projects and ignore invalid files", async () => {
  const directory = await mkdtemp(join(tmpdir(), "motionweb-projects-"));
  try {
    const lib = join(directory, "lib");
    await cp(new URL("../lib/", import.meta.url), lib, { recursive: true });
    await cp(new URL("../public/", import.meta.url), join(directory, "public"), { recursive: true });
    const store = await import(pathToFileURL(join(lib, "projects.mjs")).href);
    const older = store.createProject({ name: "Older design" });
    const newer = store.createProject({ name: "Newest design" });
    const updated = store.updateActiveProject((project) => {
      project.html = "<h1>Saved scene</h1>";
      project.aspectRatio = "9:16";
      project.duration = 8;
    }, true);
    const data = join(directory, "projects");
    // Stable timestamps make recovery order independent of clock precision.
    await writeFile(join(data, older.id + ".json"), JSON.stringify({
      ...older, updatedAt: "2024-01-01T00:00:00.000Z",
    }));
    await writeFile(join(data, newer.id + ".json"), JSON.stringify({
      ...updated, updatedAt: "2024-02-01T00:00:00.000Z",
    }));
    await writeFile(join(data, "broken.json"), "{broken");
    await writeFile(join(data, "stray.json"), JSON.stringify(updated));

    for (const corrupt of [null, "{interrupted", '{"projects":[null]}']) {
      const index = join(data, "index.json");
      if (corrupt === null) await rm(index);
      else await writeFile(index, corrupt);
      assert.deepEqual(store.listProjects().projects.map(p => p.id), [newer.id, older.id]);
      const active = store.getActiveProject();
      assert.equal(active.id, newer.id);
      assert.equal(active.html, "<h1>Saved scene</h1>");
      assert.equal(active.aspectRatio, "9:16");
      assert.equal(active.duration, 8);
      assert.equal(store.getVersionMeta(active).canUndo, true);
    }

    store.deleteProject(newer.id);
    await rm(join(data, "index.json"));
    assert.deepEqual(store.listProjects().projects.map(p => p.id), [older.id]);
    assert.equal(store.getActiveProject().id, older.id);
    assert.equal((await readdir(data)).some(name => name.endsWith(".tmp")), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
