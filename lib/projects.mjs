import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getTemplateById, STARTER_CSS, STARTER_HTML } from "./templates.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectsDir = path.resolve(__dirname, "..", "projects");
const indexFile = path.join(projectsDir, "index.json");

function ensureDir() {
  fs.mkdirSync(projectsDir, { recursive: true });
}

function safeId(id) {
  return String(id || "").replace(/[^a-zA-Z0-9_-]/g, "");
}

function projectPath(id) {
  return path.join(projectsDir, `${safeId(id)}.json`);
}

function writeJson(file, value) {
  const temporary = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(value, null, 2) + "\n", {
      encoding: "utf-8", flag: "wx",
    });
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function isProjectEntry(entry) {
  return entry && typeof entry.id === "string" && entry.id.length > 0
    && safeId(entry.id) === entry.id && typeof entry.name === "string"
    && typeof entry.updatedAt === "string";
}

function isSavedProject(project, id) {
  if (!isProjectEntry(project) || project.id !== id
    || typeof project.html !== "string" || typeof project.css !== "string"
    || !Array.isArray(project.versions) || !Number.isInteger(project.versionIndex)) return false;
  const snapshot = project.versions[project.versionIndex];
  return snapshot != null && typeof snapshot.html === "string" && typeof snapshot.css === "string";
}

function listUnindexedProjects(existingIds = new Set()) {
  const projects = [];
  for (const name of fs.readdirSync(projectsDir)) {
    const id = name.slice(0, -5);
    if (!name.endsWith(".json") || !id || safeId(id) !== id || name === "index.json") continue;
    if (existingIds.has(id)) continue;
    const project = readProject(id);
    if (!project) continue;
    projects.push({ id, name: project.name, updatedAt: project.updatedAt });
  }
  projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  return projects;
}

function recoverIndex() {
  const projects = listUnindexedProjects();
  const recovered = { activeId: projects[0]?.id ?? null, projects };
  if (projects.length) writeIndex(recovered);
  return recovered;
}

function readIndex() {
  ensureDir();
  try {
    const parsed = JSON.parse(fs.readFileSync(indexFile, "utf-8"));
    if (parsed && Array.isArray(parsed.projects) && parsed.projects.every(isProjectEntry)
      && (parsed.activeId === null || (typeof parsed.activeId === "string"
        && parsed.projects.some((entry) => entry.id === parsed.activeId)))) {
      // The scene and index are atomically written separately. A process stop between
      // writes can leave a complete saved scene outside an otherwise valid index.
      const recovered = listUnindexedProjects(new Set(parsed.projects.map((entry) => entry.id)));
      if (recovered.length) {
        parsed.projects.unshift(...recovered);
        parsed.activeId ??= recovered[0].id;
        writeIndex(parsed);
      }
      return parsed;
    }
  } catch (error) {
    if (!(error instanceof SyntaxError) && error.code !== "ENOENT") throw error;
  }
  return recoverIndex();
}

function writeIndex(idx) {
  ensureDir();
  writeJson(indexFile, idx);
}

function writeProject(project) {
  ensureDir();
  const idx = readIndex();
  project.updatedAt = new Date().toISOString();
  writeJson(projectPath(project.id), project);
  const existing = idx.projects.find((p) => p.id === project.id);
  if (existing) {
    existing.name = project.name;
    existing.updatedAt = project.updatedAt;
  } else {
    idx.projects.unshift({
      id: project.id,
      name: project.name,
      updatedAt: project.updatedAt,
    });
  }
  idx.activeId = project.id;
  writeIndex(idx);
}

function readProject(id) {
  const file = projectPath(id);
  if (!fs.existsSync(file)) return null;
  try {
    const project = JSON.parse(fs.readFileSync(file, "utf-8"));
    return isSavedProject(project, safeId(id)) ? project : null;
  } catch {
    return null;
  }
}

export function createProject({ name = "Untitled Motion", templateId = "motion-web-intro" } = {}) {
  const tpl = getTemplateById(templateId);
  const id = `proj_${crypto.randomBytes(4).toString("hex")}`;
  const now = new Date().toISOString();
  const project = {
    id,
    name: String(name || "Untitled Motion").trim().slice(0, 60) || "Untitled Motion",
    aspectRatio: "16:9",
    duration: tpl.duration || 12,
    html: tpl.html,
    css: tpl.css,
    voiceover: "",
    history: [],
    versions: [{ html: tpl.html, css: tpl.css, voiceover: "", aspectRatio: "16:9", duration: tpl.duration || 12 }],
    versionIndex: 0,
    createdAt: now,
    updatedAt: now,
  };
  writeProject(project);
  return project;
}

export function getActiveProject() {
  const idx = readIndex();
  if (idx.activeId) {
    const active = readProject(idx.activeId);
    if (active) return active;
  }
  for (const meta of idx.projects) {
    const found = readProject(meta.id);
    if (found) {
      idx.activeId = found.id;
      writeIndex(idx);
      return found;
    }
  }
  return createProject({ name: "Motion Web Intro", templateId: "motion-web-intro" });
}

export function listProjects() {
  const idx = readIndex();
  const valid = idx.projects.filter((p) => fs.existsSync(projectPath(p.id)));
  // An interrupted deletion can leave the index pointing to a missing scene.
  // Return a usable selection without writing files or creating a default scene.
  const activeId = idx.activeId === null || valid.some((entry) => entry.id === idx.activeId)
    ? idx.activeId
    : valid.find((entry) => readProject(entry.id))?.id ?? null;
  return { activeId, projects: valid };
}

export function switchProject(id) {
  const found = readProject(id);
  if (!found) throw new Error("Project not found.");
  const idx = readIndex();
  idx.activeId = found.id;
  writeIndex(idx);
  return found;
}

export function deleteProject(id) {
  const clean = safeId(id);
  const file = projectPath(clean);
  if (fs.existsSync(file)) fs.unlinkSync(file);

  const idx = readIndex();
  idx.projects = idx.projects.filter((p) => p.id !== clean);
  if (idx.activeId === clean) {
    idx.activeId = idx.projects[0]?.id || null;
  }
  writeIndex(idx);
  return getActiveProject();
}

export function getVersionMeta(project) {
  return {
    canUndo: project.versionIndex > 0,
    canRedo: project.versionIndex < project.versions.length - 1,
    versionIndex: project.versionIndex,
    versionCount: project.versions.length,
  };
}

export function updateActiveProject(updater, pushSnapshot = false) {
  const project = getActiveProject();
  // Historic snapshots predate timing and layout. Save the previous project
  // geometry before applying the first new update, without changing old files on read.
  if (pushSnapshot) {
    for (const version of project.versions) {
      version.aspectRatio ??= project.aspectRatio;
      version.duration ??= project.duration;
    }
  }
  updater(project);

  if (pushSnapshot) {
    const curr = project.versions[project.versionIndex];
    const changed =
      !curr ||
      curr.html !== project.html ||
      curr.css !== project.css ||
      curr.voiceover !== project.voiceover ||
      curr.aspectRatio !== project.aspectRatio ||
      curr.duration !== project.duration;

    if (changed) {
      project.versions = project.versions.slice(0, project.versionIndex + 1);
      project.versions.push({
        html: project.html,
        css: project.css,
        voiceover: project.voiceover || "",
        aspectRatio: project.aspectRatio,
        duration: project.duration,
      });
      if (project.versions.length > 25) project.versions.shift();
      project.versionIndex = project.versions.length - 1;
    }
  }

  writeProject(project);
  return project;
}

export function undoActiveProject() {
  return updateActiveProject((project) => {
    if (project.versionIndex > 0) {
      project.versionIndex -= 1;
      const snap = project.versions[project.versionIndex];
      project.html = snap.html;
      project.css = snap.css;
      project.voiceover = snap.voiceover || "";
      project.aspectRatio = snap.aspectRatio ?? project.aspectRatio;
      project.duration = snap.duration ?? project.duration;
    }
  }, false);
}

export function redoActiveProject() {
  return updateActiveProject((project) => {
    if (project.versionIndex < project.versions.length - 1) {
      project.versionIndex += 1;
      const snap = project.versions[project.versionIndex];
      project.html = snap.html;
      project.css = snap.css;
      project.voiceover = snap.voiceover || "";
      project.aspectRatio = snap.aspectRatio ?? project.aspectRatio;
      project.duration = snap.duration ?? project.duration;
    }
  }, false);
}

export function resetActiveProject(templateId = "motion-web-intro") {
  const tpl = templateId ? getTemplateById(templateId) : { html: STARTER_HTML, css: STARTER_CSS, duration: 12 };
  return updateActiveProject((project) => {
    project.html = tpl.html;
    project.css = tpl.css;
    project.duration = tpl.duration || 12;
    project.voiceover = "";
    project.history = [];
    project.versions = [{ html: tpl.html, css: tpl.css, voiceover: "", aspectRatio: project.aspectRatio, duration: project.duration }];
    project.versionIndex = 0;
  }, false);
}
