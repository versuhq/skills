// Checks the bundled files of every skill in plugins/*/skills/*, which the
// Agent Skills validator (`npm run lint:spec`) leaves out:
// - every bundled file path SKILL.md mentions exists
// - every bundled file is mentioned in SKILL.md (no orphans)
// - references stay one level deep: a reference doesn't point to other
//   bundled files
// - bundled scripts are executable
//
// It also checks every plugin in plugins/*:
// - it has a root plugin.json (its Agent Plugins manifest) next to
//   .claude-plugin/plugin.json (its Claude Code manifest)
// - the fields both formats define have the same values in both manifests
import {
  accessSync,
  constants,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { join, relative } from "node:path";
import { isDeepStrictEqual } from "node:util";

const AGENT_PLUGINS_SCHEMA =
  "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
// Manifest fields that Agent Plugins 1.0 and Claude Code both define
const SHARED_FIELDS = [
  "name",
  "version",
  "description",
  "author",
  "homepage",
  "repository",
  "license",
  "keywords",
];

const BUNDLED_DIRS = ["references", "assets", "scripts"];
const PATH_PATTERN = new RegExp(
  `\\b(?:${BUNDLED_DIRS.join("|")})/[\\w./-]+\\w`,
  "g",
);

const errors = [];
const fail = (file, message) => errors.push(`${file}: ${message}`);

function listDirs(dir) {
  return existsSync(dir)
    ? readdirSync(dir).filter((entry) =>
        statSync(join(dir, entry)).isDirectory(),
      )
    : [];
}

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true })
    .map((entry) => join(dir, entry))
    .filter((path) => statSync(path).isFile());
}

function mentionedPaths(file) {
  return new Set(readFileSync(file, "utf8").match(PATH_PATTERN) ?? []);
}

function checkSkill(skillDir) {
  const skillFile = join(skillDir, "SKILL.md");
  if (!existsSync(skillFile)) {
    fail(skillDir, "missing SKILL.md");
    return;
  }

  const mentioned = mentionedPaths(skillFile);
  for (const path of mentioned) {
    if (!existsSync(join(skillDir, path))) {
      fail(skillFile, `mentions ${path}, which doesn't exist`);
    }
  }

  for (const reference of listFiles(join(skillDir, "references"))) {
    for (const path of mentionedPaths(reference)) {
      fail(
        relative(".", reference),
        `points to ${path}; keep references one level deep and point to it from SKILL.md`,
      );
    }
  }

  for (const file of listFiles(skillDir)) {
    const path = relative(skillDir, file);
    if (!BUNDLED_DIRS.some((dir) => path.startsWith(`${dir}/`))) continue;
    if (!mentioned.has(path)) {
      fail(relative(".", file), "isn't mentioned in SKILL.md");
    }
    if (path.startsWith("scripts/")) {
      try {
        accessSync(file, constants.X_OK);
      } catch {
        fail(relative(".", file), "isn't executable");
      }
    }
  }
}

function readJson(file) {
  if (!existsSync(file)) {
    fail(file, "is missing");
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    fail(file, `isn't valid JSON (${error.message})`);
    return undefined;
  }
}

function checkManifests(pluginDir) {
  const agentFile = join(pluginDir, "plugin.json");
  const claudeFile = join(pluginDir, ".claude-plugin", "plugin.json");
  const agent = readJson(agentFile);
  const claude = readJson(claudeFile);
  if (!agent || !claude) return;

  if (agent.$schema !== AGENT_PLUGINS_SCHEMA) {
    fail(agentFile, `$schema must be ${AGENT_PLUGINS_SCHEMA}`);
  }
  for (const field of SHARED_FIELDS) {
    if (!isDeepStrictEqual(agent[field], claude[field])) {
      fail(
        agentFile,
        `${field} is ${JSON.stringify(agent[field])}, but ${claudeFile} has ${JSON.stringify(claude[field])}`,
      );
    }
  }
}

let skillCount = 0;
let pluginCount = 0;
for (const plugin of listDirs("plugins")) {
  checkManifests(join("plugins", plugin));
  pluginCount++;
  for (const skill of listDirs(join("plugins", plugin, "skills"))) {
    checkSkill(join("plugins", plugin, "skills", skill));
    skillCount++;
  }
}

if (errors.length > 0) {
  console.error(errors.map((error) => `✘ ${error}`).join("\n"));
  process.exit(1);
}
console.log(
  `✔ ${pluginCount} plugin manifest pair(s) and ${skillCount} skill(s) checked`,
);
