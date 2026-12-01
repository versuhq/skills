# Versu Skills

Agent skills for [Versu](https://versuhq.github.io), the semantic version manager for monorepos. They follow the [Agent Skills](https://agentskills.io) format and install into any agent with `npx skills`. The repository also packages them as a Claude Code plugin and an [Agent Plugins](https://agent-plugins.org) plugin.

| Skill                                                | What it does                                                                                                                                                                                                                                         |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`setup-ci`](plugins/versu/skills/setup-ci/SKILL.md) | Sets up Versu releases in a project's GitHub Actions: the release workflow (single-step or two-stage), `versu.config.js`, and optional publish (npm, Maven, Gradle) and snapshot workflows, matched to the project's build system and existing tags. |

## Install

### Any agent

```bash
npx skills add versuhq/skills
```

The [skills CLI](https://github.com/vercel-labs/skills) installs `setup-ci` into your project for the agents you pick: Claude Code, GitHub Copilot, Codex, Cursor, Devin, Kiro, Antigravity, OpenHands and [many more](https://github.com/vercel-labs/skills/blob/HEAD/docs/agents.md). Add `-g` to install it for your user instead, or `-a <agent>` to choose agents without the prompt. `npx skills update` picks up new versions. The CLI sends anonymous usage data unless `DISABLE_TELEMETRY=1` is set.

### Claude Code plugin

```text
/plugin marketplace add versuhq/skills
/plugin install versu@versuhq
```

Then, in the project you want to release with Versu, run `/versu:setup-ci`.

### Agent Plugins clients

`plugins/versu` is also an [Agent Plugins](https://agent-plugins.org) package, for clients that install plugins rather than skills. For example:

- GitHub Copilot CLI: `copilot plugin marketplace add versuhq/skills`, then `copilot plugin install versu@versuhq`
- Codex: `codex plugin marketplace add versuhq/skills`, then run `/plugins` in Codex and install **versu**

For other clients, see [compatible clients](https://agent-plugins.org/compatible-clients), where each client links to its plugin setup.

## Usage

In the project you want to release with Versu, ask your agent: _"set up Versu releases in CI"_.

## Development

Needs Node 24, plus [shellcheck](https://www.shellcheck.net), [actionlint](https://github.com/rhysd/actionlint), [uv](https://docs.astral.sh/uv/) and [Claude Code](https://claude.com/claude-code) (to validate the Claude Code manifest and marketplace) on the `PATH` for linting.

```bash
npm ci
npm run format   # Prettier
npm run check    # formatting, shellcheck, actionlint, plugin and spec validation, skill file checks
```

### Checks

Skills are validated against the [Agent Skills specification](https://agentskills.io/specification) with its reference validator (`skills-ref`, pinned in `pyproject.toml` and `uv.lock`, run with `uv run`). `scripts/check-skills.js` covers the bundled files, which the validator leaves out:

- every file `SKILL.md` mentions exists
- every bundled file is mentioned in `SKILL.md`
- references stay one level deep, without pointing to other bundled files
- scripts are executable

It also checks that `skills.sh.json` lists every `plugins/*/skills` folder (the skills CLI doesn't look there on its own), that the Claude Code (`.claude-plugin/marketplace.json`), Copilot (`.github/plugin/marketplace.json`) and Codex (`.agents/plugins/marketplace.json`) marketplaces share one name and list every plugin under its manifest name and description, that every plugin has both manifests, that `plugin.json` targets the Agent Plugins 1.0.0 schema, and that the fields both formats define (`name`, `version`, `description`, `author`, `homepage`, `repository`, `license`, `keywords`) match. Change them in both files.

CI runs the same checks on every push and pull request.

### Trying local changes

Run these from a test project, with `/path/to/skills` pointing to your clone:

```bash
# Any agent: install the working copy of the skill into the test project
npx skills add /path/to/skills/plugins/versu/skills/setup-ci

# Claude Code: load the plugin for this session only, without installing it
claude --plugin-dir /path/to/skills/plugins/versu

# GitHub Copilot CLI: install the plugin from the working copy
copilot plugin install /path/to/skills/plugins/versu
```

`npx skills` and Copilot install a copy, so run them again after each change. `claude --plugin-dir` reads the files directly.

## What the skill won't do

It writes files in your working tree and stops there. It never commits, pushes, creates secrets or changes repository settings. It ends with a list of the steps left for you: tokens, branch protection bypass, registry setup, and a dry run.

## License

[MIT](LICENSE)
