// Checks the bundled files of every skill in plugins/*/skills/*, which the
// Agent Skills validator (`npm run lint:spec`) leaves out:
// - every bundled file path SKILL.md mentions exists
// - every bundled file is mentioned in SKILL.md (no orphans)
// - references stay one level deep: a reference doesn't point to other
//   bundled files
// - bundled scripts are executable
import {
  accessSync,
  constants,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { join, relative } from "node:path";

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

let count = 0;
for (const plugin of listDirs("plugins")) {
  for (const skill of listDirs(join("plugins", plugin, "skills"))) {
    checkSkill(join("plugins", plugin, "skills", skill));
    count++;
  }
}

if (errors.length > 0) {
  console.error(errors.map((error) => `✘ ${error}`).join("\n"));
  process.exit(1);
}
console.log(`✔ ${count} skill(s) checked`);
