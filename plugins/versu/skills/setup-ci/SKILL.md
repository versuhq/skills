---
name: setup-ci
description: Set up Versu (versuhq/versu) to version and release a project from CI/CD on GitHub Actions - writes the release workflow, the Versu config file (versu.config.js, or .ts for TypeScript projects), and optional publish and snapshot workflows, matched to the project's build system (Node, Python, Maven, Gradle), tag style and release process. Use when the user wants to add Versu to CI, automate semantic versioning, changelogs, tags or GitHub releases with Versu, publish packages after a Versu release, migrate from semantic-release, changesets or release-please to Versu, or fix or extend an existing Versu workflow.
license: MIT
compatibility: Targets GitHub Actions. Needs bash and git, and network access to look up the current action versions.
---

# Set up Versu in CI/CD

Versu computes semantic versions from Conventional Commits, writes them to the build files, generates changelogs and release notes, then commits, tags and pushes. It runs in GitHub Actions as `versuhq/versu@vN`, which ships only the core engine: the build-system plugin is installed in the job.

You produce, in the user's repository:

- a Versu config file (`versu.config.js`, `.cjs`, `.ts` or `.mts`, matched to the project) listing the plugin(s)
- `.github/workflows/release.yml`
- optionally `.github/workflows/publish.yml` and `.github/workflows/snapshot.yml`
- a list of the manual steps only the user can do (secrets, branch rules, registry setup)

## Ground rules

- **Never commit, push, create secrets, or change repository settings.** Write the files, then tell the user what is left for them.
- **Never overwrite** an existing workflow or Versu config without showing what would change and getting a yes. If Versu is already set up, this is an update: read what exists and edit it.
- Don't remove other release tooling (semantic-release, changesets, release-please, standard-version) unless the user agrees. List what would go.
- Ask all open questions in **one batch** (use AskUserQuestion when available), and only what detection can't settle.
- When something here disagrees with the docs, the docs win: https://versuhq.github.io (index for agents: https://versuhq.github.io/llms.txt).

## 1. Detect

Run the read-only detection script, which sits in `scripts/` next to this file, against the user's repository:

```bash
bash <this skill's directory>/scripts/detect.sh <repository root>
```

Then read the result like this:

**Host.** This skill targets GitHub Actions. If `host` isn't `github`, tell the user so. You can still write the Versu config file and show how their CI would run the CLI (`npm i -g @versu/cli @versu/plugin-<x>` then `versu run`, with full git history, a git identity, and push credentials). Don't invent integrations for their CI.

**Build system → plugin** (one adapter handles the whole repository):

| Found                                                       | Plugin                         | Job needs                                                            |
| ----------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------- |
| `package.json` (npm/yarn/pnpm workspaces or single package) | `@versu/plugin-node`           | Node                                                                 |
| `pyproject.toml` (uv workspace or single project)           | `@versu/plugin-python`         | Node, plus uv or Poetry when `uv.lock` or `poetry.lock` exists       |
| `pom.xml`                                                   | `@versu/plugin-maven`          | Node only (reads the POMs, doesn't run Maven)                        |
| `settings.gradle(.kts)` / `build.gradle(.kts)`              | `@versu/plugin-gradle`         | Node, **a JDK and `./gradlew`** (it runs Gradle to read the project) |
| `project-information.json` and no other match               | none (built-in manual adapter) | Node                                                                 |

If more than one matches (for example a Gradle project with a `package.json` for tooling), ask which one owns the versions, and set the `adapter` input (`node`, `python`, `maven` or `gradle`) so detection can't pick the other one.

Gradle: every module's version must be in the **root** `gradle.properties` (`version=` for the root, `<module>.version=` for submodules, with `:` replaced by `-`, as in `lib-utils.version`). If the keys are missing, tell the user what to add. Without `gradlew`, the plugin can't run.

Python: the plugin writes the version where `version:` in the detection output says it lives. A `static` version, a Hatch version file and a `[tool.poetry]` version all work. With `hatch-vcs` or another dynamic version, or a `setup.py` project, Versu can't write versions: suggest a static `[project] version` or a Hatch version file. Versu never tags a version it can't write, so without that change it can't release the project: tell the user so. Members of a uv workspace each get their own version. A virtual workspace root (`version: none`) has none. Pre-release identifiers must be `alpha`, `beta`, `rc` or `dev`, because PEP 440 has no others. With `uv.lock` or `poetry.lock`, install uv (`astral-sh/setup-uv`) or Poetry (`pipx install poetry`) in the job before Versu, so the plugin can re-lock after a bump.

**Modules and tag style.** Versu names tags `<module>@<prefix><version>`, or `<prefix><version>` with `strip-module-prefix` (single-module projects only). Match the existing tags so Versu finds the last release:

| Existing tags          | Inputs                                                        |
| ---------------------- | ------------------------------------------------------------- |
| `v1.2.3`               | `strip-module-prefix: true`, `tag-version-prefix: v`          |
| `1.2.3`                | `strip-module-prefix: true`                                   |
| `name@1.2.3`           | none (the default)                                            |
| `name@v1.2.3`          | `tag-version-prefix: v`                                       |
| no tags, single module | suggest `strip-module-prefix: true` + `tag-version-prefix: v` |
| no tags, monorepo      | the default (`name@1.2.3`)                                    |

With no tags at all, the first release reads the whole history. If the user wants the next release to count only from now, suggest tagging the current commit in the chosen style (for example `git tag v1.4.0` with the version already in the build files, then push it), but don't run that yourself.

**Commits.** If few of the recent subjects are Conventional Commits (`type(scope): subject`), warn the user: Versu bumps only from conventional commits, so releases would be empty or wrong until the team adopts them.

**Other release tooling or existing workflows.** If semantic-release, changesets, release-please or similar are configured, ask whether Versu replaces them. If a workflow already publishes on tags, reuse its build and publish steps instead of writing new ones.

**Toolchain.** Reuse `.nvmrc` / `.node-version` (`node-version-file:`), `.python-version` (read by `astral-sh/setup-uv`, or `actions/setup-python` with `python-version-file:`) and `.java-version` / `.tool-versions` when present. Otherwise use Node 24 (Versu's minimum).

## 2. Resolve action versions

Don't trust the majors in the templates blindly. Find the current major of each action you use:

```bash
git ls-remote --tags --refs https://github.com/versuhq/versu 'v*' | sed 's#.*refs/tags/##' | grep -E '^v[0-9]+$' | sort -V | tail -1
```

Do the same for `actions/checkout`, `actions/setup-node`, `actions/setup-java` and `actions/setup-python` when you use them. Two actions are pinned differently:

- `astral-sh/setup-uv` has no major tags after `v7`, so the command above returns an outdated version. Pin the latest full version instead (for example `@v10.4.2`):

  ```bash
  git ls-remote --tags --refs https://github.com/astral-sh/setup-uv 'v*' | sed 's#.*refs/tags/##' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -1
  ```

- `pypa/gh-action-pypi-publish` is pinned by its `release/v1` branch.

If the network is unavailable, use the versions the repository's existing workflows already use, then the ones in the templates.

## 3. Decide with the user

Ask in one batch. Lead with the recommended option. Skip any question that detection already answered.

1. **When to release.**
   - _Manual run (recommended)_: `workflow_dispatch` with a `dry-run` input. Releases are deliberate.
   - _Every push to the default branch_: continuous releases.
2. **After the release** (several may apply). Offer only the options that fit the build system:
   - Create GitHub releases (`create-releases: true`). If the publish job attaches files to the release (installers, binaries, anything an auto-updater downloads), create them as drafts (`draft-releases: true`), so each one appears only once its files are uploaded.
   - Publish to npm, to PyPI, to Maven Central or a Maven repository, or with Gradle (`publish`).
   - Nothing beyond the tags.
3. **Check before tagging.**
   - _Two-stage (recommended when the project has a build or tests)_: `prepare` writes versions and changelogs, the job builds and tests the bumped tree (and regenerates anything that embeds the version), then `finalize` commits, pushes and tags. If the build fails, nothing is pushed.
   - _Single step_: `mode: full`, simplest.
4. **Which commits bump** (this goes into the Versu config file).
   - _Versu's defaults_: every commit type bumps at least a patch (`feat` minor, breaking changes major), including `docs`, `chore`, `ci`, `test`, `style` and `build`.
   - _Code changes only_: `docs`, `test`, `chore`, `style`, `ci` and `build` don't bump.

Optional fifth question, when the project publishes or builds artifacts: **snapshot or pre-release builds on pull requests**. These compute the next version (with `-SNAPSHOT` for Maven and Gradle, a timestamped pre-release for npm, or a timestamped `dev` release for Python, such as `1.2.0.dev202612031430`) without tagging or pushing.

Optional sixth question, when the project ships release candidates or betas to its users: **tagged pre-releases**. The release workflow can then release `1.2.0-rc.1` with a tag, a GitHub release marked as a pre-release, and a publish run, like a stable version. Each later rc run raises only the counter (`rc.2`), unless a new change needs a bigger bump.

## 4. Generate

Start from the templates in `assets/`. Every line that depends on the project carries an `# ADAPT:` comment. Resolve each one and delete the marker comments. Keep the explanatory comments that help a reader.

**Versu config file**

If the project already has one (`config:` in the detection output), edit it in its own format. Otherwise pick the file from `typescript` and `module-type` (missing when there's no `package.json`):

| Project                                       | File               | Template                                          |
| --------------------------------------------- | ------------------ | ------------------------------------------------- |
| TypeScript, `module-type` isn't `commonjs`    | `versu.config.ts`  | `assets/versu.config.ts`                          |
| TypeScript, `module-type: commonjs`           | `versu.config.mts` | `assets/versu.config.ts`                          |
| No TypeScript, `module-type` isn't `commonjs` | `versu.config.js`  | `assets/versu.config.js`                          |
| No TypeScript, `module-type: commonjs`        | `versu.config.cjs` | `assets/versu.config.js`, with `module.exports =` |

Maven, Gradle and Python projects without TypeScript get `versu.config.js`: a `.ts` file there would show an unresolved `@versu/core` import in the editor, and the `.js` template's JSDoc type does no harm when the types are missing.

- List the plugin(s) explicitly. This makes runs faster and more predictable than auto-discovery.
- Add the `versioning` block only for the "code changes only" answer.
- With the manual adapter, the `plugins` list is empty: leave the file out unless it configures something else.

**`release.yml`**

- Single step: `assets/release.yml`. Two-stage: `assets/release-two-stage.yml`.
- Fill in the toolchain setup, the plugin install, the tag inputs from step 1, and `adapter` if needed.
- Gradle: add `actions/setup-java` before the Versu step, with the distribution and version the project uses.
- Python with `uv.lock` or `poetry.lock`: uncomment the uv or Poetry install step, before the Versu step.
- Two-stage: the "build and test" step runs the project's real commands. Look for them in existing CI workflows, `package.json` scripts, `uv sync --locked && uv run pytest`, `mvn -B verify`, or `./gradlew build`. Build outputs (`dist/`, `.venv/`) must be git-ignored, or they end up in the release commit.
- Publishing: keep `actions: write` and the "Dispatch publishing" step, which starts `publish.yml` once per created tag with the default `GITHUB_TOKEN`. No secret is needed. With no publishing, drop both.
- Token: leave the checkout's `token:` line out, unless the default branch requires pull requests or status checks, or the project keeps publishing on tag pushes or releases. Check the branch's rules (`references/github-action.md`, "Tokens and triggers"). When a token is needed, add the GitHub App token step from there and use its token on the checkout.
- `create-releases: true` when chosen. Use `exclude-from-release` for modules that shouldn't get one (for example a private monorepo root). Set `release-name` when the tag makes a poor title (for example `Acme {version}`).
- Draft releases: add `draft-releases: true`, and have the publish job wait for its draft, upload its files and publish it (`references/publishing.md`).
- Tagged pre-releases: add a `prerelease-id` string input to `workflow_dispatch` (empty for a stable release) and pass `prerelease-mode: ${{ inputs.prerelease-id != '' }}`, `prerelease-id: ${{ inputs.prerelease-id }}` and `tag-prereleases: true` to the Versu step (`prepare` in two-stage). npm projects publish pre-releases under a dist-tag such as `next`. PyPI needs nothing extra, because pip and uv skip pre-releases unless asked (`references/publishing.md`).
- Push trigger: keep the `if:` guard that skips Versu's own `chore(release): …` commits. With a token on the checkout, the release commit's push would otherwise start another run.

**`publish.yml`**: `assets/publish.yml` is the npm variant. Read `references/publishing.md` for tag filters and for the PyPI, Maven and Gradle job bodies that replace it.

- Runs on `workflow_dispatch` only: the release job dispatches it once per created tag, and it checks out that tag.
- Restrict the job's `if:` to the published modules' tags: `startsWith(github.ref, 'refs/tags/v')` for a single module, or one `startsWith(github.ref_name, '@scope/pkg@')` per package in a monorepo, joined with `||`.
- Reuse the project's existing publish commands and credentials whenever they exist.

**`snapshot.yml`**: `assets/snapshot.yml`, with no tags, pushes or changelogs.

Read `references/github-action.md` for every action input and output, and for the permission and token rules.

## 5. Check

- Parse every YAML file you wrote, for example `ruby -ryaml -e 'YAML.load_file(ARGV[0])' <file>` or `python3 -c 'import sys,yaml; yaml.safe_load(open(sys.argv[1]))' <file>`, whichever is available. Use `actionlint` too if it is installed.
- Read each workflow once more against this checklist:
  - `fetch-depth: 0`
  - `permissions: contents: write` on the release job, plus `actions: write` when it dispatches `publish.yml`
  - a git identity step before Versu
  - the plugin installed before **both** Versu steps run (finalize reads the versions back through the plugin)
  - `concurrency` set so two releases can't overlap
  - the dry-run input passed as `${{ inputs.dry-run == true }}`, so a push-triggered run gets `false` instead of an empty string
  - in two-stage workflows, the build step guarded by `steps.prepare.outputs.bumped == 'true'`
- Optionally, a local dry run, but only if the user agrees to the global npm install it needs: `npm i -g @versu/cli @versu/plugin-<x>` then `versu run --dry-run`. Otherwise rely on the workflow's dry run.

## 6. Hand off

Tell the user, briefly:

1. **Files written** and the decisions behind them: tag style, mode, trigger, commit types.
2. **Manual steps** they need to do. Include only the ones that apply (details in `references/github-action.md` and `references/publishing.md`):
   - Only when the workflow uses a token: create a GitHub App with _Contents: read and write_ and install it on the repository only. Create a `release` environment whose deployment branches are limited to the default branch, and store the App's client ID there as the `RELEASE_APP_CLIENT_ID` variable and its private key as the `RELEASE_APP_PRIVATE_KEY` secret. If the default branch requires pull requests or status checks, add the App to the bypass list of those rules.
   - npm trusted publishing: on npmjs.com, add the repository and `publish.yml` as a trusted publisher for each package. The package must already exist on npm, so publish its first version by hand.
   - PyPI trusted publishing: on pypi.org, add the repository, `publish.yml` and the environment (if the job sets one) as a trusted publisher. For a project that isn't on PyPI yet, add it as a pending publisher.
   - Maven and Gradle publishing secrets (repository credentials, signing key) under the names the workflow uses.
   - For a `.ts` or `.mts` config, add `@versu/core` as a dev dependency with the project's package manager (for example `npm i -D @versu/core`), unless the detection output lists it. It provides the `VersuConfig` type, and `tsc` fails on the import without it when `tsconfig.json` includes the config file.
   - Remove the old release tooling, if they agreed to replace it.
3. **How to try it.** A `workflow_dispatch` workflow can be run only once it is on the default branch. After merging, run `gh workflow run release.yml -f dry-run=true` (or use the Actions tab) and check the planned versions and tags in the log. Then run it without dry run.

Don't commit or push the files unless the user asks you to.
