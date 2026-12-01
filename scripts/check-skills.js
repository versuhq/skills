// Checks what `claude plugin validate` leaves out, for every skill in
// plugins/*/skills/*:
// - SKILL.md frontmatter: `name` matches the folder and the Agent Skills
//   format (lowercase letters, digits and hyphens, at most 64 characters),
//   `description` is present and at most 1024 characters
// - every bundled file path SKILL.md or a reference mentions exists
// - every bundled file is mentioned somewhere (no orphans)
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

const BUNDLED_DIRS = ["references", "templates", "scripts"];
const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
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

function parseFrontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) return null;
  const fields = {};
  for (const line of match[1].split("\n")) {
    const field = line.match(/^([a-z-]+):\s*(.*)$/);
    if (field)
      fields[field[1]] = field[2].trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  return fields;
}

function checkSkill(skillDir) {
  const folder = skillDir.split("/").at(-1);
  const skillFile = join(skillDir, "SKILL.md");
  if (!existsSync(skillFile)) {
    fail(skillDir, "missing SKILL.md");
    return;
  }

  const skillText = readFileSync(skillFile, "utf8");
  const frontmatter = parseFrontmatter(skillText);
  if (!frontmatter) {
    fail(skillFile, "missing frontmatter");
  } else {
    const { name, description } = frontmatter;
    if (name !== folder)
      fail(skillFile, `name "${name}" doesn't match the folder "${folder}"`);
    if (!name || name.length > 64 || !NAME_PATTERN.test(name)) {
      fail(
        skillFile,
        `name "${name}" must be lowercase letters, digits and hyphens, at most 64 characters`,
      );
    }
    if (!description) fail(skillFile, "missing description");
    else if (description.length > 1024) {
      fail(
        skillFile,
        `description is ${description.length} characters (at most 1024)`,
      );
    }
  }

  const bundled = BUNDLED_DIRS.flatMap((dir) => listFiles(join(skillDir, dir)));
  const documents = [skillFile, ...listFiles(join(skillDir, "references"))];
  const mentioned = new Set();
  for (const document of documents) {
    const paths = new Set(
      readFileSync(document, "utf8").match(PATH_PATTERN) ?? [],
    );
    for (const path of paths) {
      mentioned.add(path);
      if (!existsSync(join(skillDir, path))) {
        fail(relative(".", document), `mentions ${path}, which doesn't exist`);
      }
    }
  }

  for (const file of bundled) {
    const path = relative(skillDir, file);
    if (!mentioned.has(path))
      fail(relative(".", file), "isn't mentioned in SKILL.md or a reference");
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
