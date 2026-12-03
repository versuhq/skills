#!/usr/bin/env bash
# Prints the facts the setup-ci skill needs about a repository, read-only.
# Usage: detect.sh [repo-dir]   (default: current directory)
# Needs only bash, git, grep, sed and find. Never writes anything.

set -u
cd "${1:-.}" || exit 1

section() { printf '\n## %s\n' "$1"; }
has() { [ -e "$1" ]; }
yesno() { if "$@"; then echo yes; else echo no; fi; }

# --- Git ----------------------------------------------------------------------
section "git"
if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "inside-repo: no"
  exit 0
fi
root=$(git rev-parse --show-toplevel)
cd "$root" || exit 1
echo "inside-repo: yes"
echo "root: $root"
remote=$(git remote get-url origin 2>/dev/null || true)
echo "origin: ${remote:-none}"
case "$remote" in
  *github.com*) echo "host: github" ;;
  *gitlab*) echo "host: gitlab" ;;
  *bitbucket*) echo "host: bitbucket" ;;
  "") echo "host: none" ;;
  *) echo "host: other" ;;
esac
default_branch=$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null | sed 's#^origin/##')
echo "default-branch: ${default_branch:-unknown (origin/HEAD not set)}"
echo "current-branch: $(git branch --show-current 2>/dev/null)"
echo "shallow: $(git rev-parse --is-shallow-repository 2>/dev/null)"
if [ -n "$(git status --porcelain 2>/dev/null)" ]; then echo "working-tree: dirty"; else echo "working-tree: clean"; fi

# --- Build systems ------------------------------------------------------------
section "build-systems"
if has package.json; then
  echo "node: yes (package.json)"
  if grep -Eq '"workspaces"[[:space:]]*:' package.json; then echo "  workspaces: package.json"; fi
  if has pnpm-workspace.yaml; then echo "  workspaces: pnpm-workspace.yaml"; fi
  echo "  root-private: $(yesno grep -Eq '"private"[[:space:]]*:[[:space:]]*true' package.json)"
  name=$(grep -Eo '"name"[[:space:]]*:[[:space:]]*"[^"]+"' package.json | head -1 | sed -E 's/.*"([^"]+)"$/\1/')
  echo "  root-name: ${name:-none}"
  for lock in package-lock.json npm-shrinkwrap.json yarn.lock pnpm-lock.yaml bun.lockb bun.lock; do
    has "$lock" && echo "  lockfile: $lock"
  done
  pm=$(sed -nE 's/.*"packageManager"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p' package.json | head -1)
  [ -n "$pm" ] && echo "  packageManager: $pm"
  # "type" decides whether .js and .ts files are ES modules or CommonJS
  module_type=$(sed -nE 's/.*"type"[[:space:]]*:[[:space:]]*"(module|commonjs)".*/\1/p' package.json | head -1)
  echo "  module-type: ${module_type:-unset}"
  # Workspace package.json files (excluding node_modules), to count modules
  count=$(find . -name package.json -not -path '*/node_modules/*' -not -path './package.json' 2>/dev/null | wc -l | tr -d ' ')
  echo "  nested-package.json: $count"
else
  echo "node: no"
fi

# Decides whether the Versu config is written in TypeScript
if has tsconfig.json; then
  echo "typescript: yes (tsconfig.json)"
elif has package.json && grep -Eq '"typescript"[[:space:]]*:' package.json; then
  echo "typescript: yes (package.json)"
else
  echo "typescript: no"
fi

if has pom.xml; then
  echo "maven: yes (pom.xml)"
  echo "  modules: $(grep -c '<module>' pom.xml)"
  echo "  distributionManagement: $(yesno grep -q '<distributionManagement>' pom.xml)"
  has mvnw && echo "  wrapper: mvnw"
else
  echo "maven: no"
fi

gradle_settings=""
for f in settings.gradle.kts settings.gradle build.gradle.kts build.gradle; do
  has "$f" && gradle_settings="$gradle_settings $f"
done
if [ -n "$gradle_settings" ]; then
  echo "gradle: yes (${gradle_settings# })"
  echo "  wrapper-gradlew: $(yesno has gradlew)"
  if has gradle.properties; then
    echo "  gradle.properties version keys:"
    grep -E '^[[:space:]]*([A-Za-z0-9_.-]+\.)?version[[:space:]]*=' gradle.properties | sed 's/^/    /'
  else
    echo "  gradle.properties: missing (versu needs versions in the root gradle.properties)"
  fi
  if grep -REq 'maven-publish|com\.vanniktech\.maven\.publish|io\.github\.gradle-nexus' --include='*.gradle' --include='*.gradle.kts' . 2>/dev/null; then
    echo "  publishing-plugin: yes"
  fi
else
  echo "gradle: no"
fi

# Prints a string key of [tool.hatch.version] in pyproject.toml
hatch_version_key() {
  awk -v key="$1" '
    /^[[:space:]]*\[/ { in_table = ($0 ~ /^[[:space:]]*\[tool\.hatch\.version\][[:space:]]*(#.*)?$/) }
    in_table && $0 ~ "^[[:space:]]*" key "[[:space:]]*=" {
      sub(/^[^=]*=[[:space:]]*["\047]/, ""); sub(/["\047].*$/, ""); print; exit
    }' pyproject.toml
}

if has pyproject.toml; then
  echo "python: yes (pyproject.toml)"
  grep -Eq '^[[:space:]]*\[tool\.uv\.workspace\]' pyproject.toml && echo "  workspaces: [tool.uv.workspace]"
  backend=$(sed -nE 's/^[[:space:]]*build-backend[[:space:]]*=[[:space:]]*["'"'"']([^"'"'"']+)["'"'"'].*/\1/p' pyproject.toml | head -1)
  echo "  build-backend: ${backend:-none}"
  # Where the version lives decides whether the plugin can write it
  if grep -Eq '^[[:space:]]*dynamic[[:space:]]*=.*["'"'"']version["'"'"']' pyproject.toml; then
    if grep -Eq '^[[:space:]]*\[tool\.hatch\.version\]' pyproject.toml; then
      if hatch_version_key source | grep -q '^vcs$'; then
        echo "  version: dynamic (hatch-vcs, from git tags)"
      else
        echo "  version: dynamic (hatch file: $(hatch_version_key path))"
      fi
    elif grep -Eq '^[[:space:]]*\[tool\.poetry\]' pyproject.toml; then
      echo "  version: dynamic ([tool.poetry] version)"
    else
      echo "  version: dynamic (other backend)"
    fi
  elif grep -Eq '^[[:space:]]*version[[:space:]]*=' pyproject.toml; then
    echo "  version: static"
  else
    echo "  version: none (virtual workspace root or undeclared)"
  fi
  for lock in uv.lock poetry.lock pdm.lock; do
    has "$lock" && echo "  lockfile: $lock"
  done
  count=$(find . -name pyproject.toml -not -path '*/.venv/*' -not -path '*/node_modules/*' -not -path './pyproject.toml' 2>/dev/null | wc -l | tr -d ' ')
  echo "  nested-pyproject.toml: $count"
else
  echo "python: no"
fi
has setup.py && echo "setup.py: present (not supported by the Python plugin)"

has project-information.json && echo "manual-adapter: project-information.json present"

section "toolchain-files"
for f in .nvmrc .node-version .python-version .java-version .tool-versions .sdkmanrc; do
  has "$f" && echo "$f: $(head -1 "$f")"
done
true

# --- Versu --------------------------------------------------------------------
section "versu"
found=no
for f in versu.config.js versu.config.cjs versu.config.mjs versu.config.ts versu.config.mts versu.config.cts \
  .versurc .versurc.json .versurc.yaml .versurc.yml .versurc.js .versurc.cjs .versurc.mjs .versurc.ts \
  .config/versurc .config/versurc.json .config/versurc.yaml .config/versurc.yml; do
  if has "$f"; then echo "config: $f"; found=yes; fi
done
if has package.json && grep -q '"versu"[[:space:]]*:' package.json; then echo "config: package.json#versu"; found=yes; fi
[ "$found" = no ] && echo "config: none"
if has package.json; then
  grep -Eo '"(@versu/[a-z-]+|versu-plugin-[a-z0-9-]+|@[a-z0-9-]+/versu-plugin-[a-z0-9-]+)"[[:space:]]*:' package.json \
    | sed -E 's/"([^"]+)".*/dependency: \1/' | sort -u
fi

# --- CI and other release tooling ---------------------------------------------
section "workflows"
if [ -d .github/workflows ]; then
  for wf in .github/workflows/*.yml .github/workflows/*.yaml; do
    [ -e "$wf" ] || continue
    notes=""
    grep -q 'versuhq/versu' "$wf" && notes="$notes versu"
    grep -Eq 'semantic-release' "$wf" && notes="$notes semantic-release"
    grep -Eq 'changesets/action|changeset (version|publish)' "$wf" && notes="$notes changesets"
    grep -Eq 'release-please' "$wf" && notes="$notes release-please"
    grep -Eq 'npm publish|yarn (npm )?publish|pnpm publish' "$wf" && notes="$notes publishes-npm"
    grep -Eq 'mvn .*deploy|gradlew? .*publish' "$wf" && notes="$notes publishes-jvm"
    grep -Eq 'tags:' "$wf" && notes="$notes tag-trigger"
    echo "$wf:${notes:- -}"
  done
else
  echo "none"
fi
for f in .gitlab-ci.yml bitbucket-pipelines.yml .circleci/config.yml Jenkinsfile azure-pipelines.yml; do
  has "$f" && echo "other-ci: $f"
done
true

section "other-release-tooling"
any=no
for f in .releaserc .releaserc.json .releaserc.yaml .releaserc.yml .releaserc.js .releaserc.cjs release.config.js release.config.cjs \
  .changeset release-please-config.json .release-please-manifest.json lerna.json .versionrc .versionrc.json; do
  if has "$f"; then echo "$f"; any=yes; fi
done
if has package.json && grep -Eq '"(semantic-release|standard-version|release-it|@changesets/cli|lerna)"' package.json; then
  grep -Eo '"(semantic-release|standard-version|release-it|@changesets/cli|lerna)"' package.json | sort -u | sed 's/^/package.json: /'
  any=yes
fi
[ "$any" = no ] && echo "none"

# --- Tags ---------------------------------------------------------------------
section "tags"
total=$(git tag | wc -l | tr -d ' ')
echo "total: $total"
if [ "$total" -gt 0 ]; then
  echo "v-prefixed (v1.2.3): $(git tag | grep -Ec '^v[0-9]+\.[0-9]+\.[0-9]+')"
  echo "bare (1.2.3): $(git tag | grep -Ec '^[0-9]+\.[0-9]+\.[0-9]+')"
  echo "module (name@1.2.3): $(git tag | grep -Ec '^.+@[0-9]+\.[0-9]+\.[0-9]+')"
  echo "module+v (name@v1.2.3): $(git tag | grep -Ec '^.+@v[0-9]+\.[0-9]+\.[0-9]+')"
  echo "newest:"
  git tag --sort=-creatordate | head -10 | sed 's/^/  /'
fi

# --- Commits ------------------------------------------------------------------
section "commits"
last_tag=$(git describe --tags --abbrev=0 2>/dev/null || true)
if [ -n "$last_tag" ]; then
  echo "nearest-tag: $last_tag ($(git rev-list --count "$last_tag..HEAD") commits since)"
else
  echo "nearest-tag: none ($(git rev-list --count HEAD 2>/dev/null || echo 0) commits in total)"
fi
# Convention check over the latest 50 commits, released or not
subjects=$(git log --no-merges --format=%s -n 50 2>/dev/null)
n=$(printf '%s\n' "$subjects" | grep -c . || true)
cc=$(printf '%s\n' "$subjects" | grep -Ec '^[a-z]+(\([^)]*\))?!?: .+' || true)
echo "conventional: $cc of last $n non-merge subjects"
if [ "$n" -gt 0 ]; then
  echo "sample:"
  printf '%s\n' "$subjects" | head -8 | sed 's/^/  /'
fi
