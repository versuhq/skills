# Versu Skills

Agent skills for [Versu](https://versuhq.github.io), the semantic version manager for monorepos.

| Skill                                                | What it does                                                                                                                                                                                                                                         |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`setup-ci`](plugins/versu/skills/setup-ci/SKILL.md) | Sets up Versu releases in a project's GitHub Actions: the release workflow (single-step or two-stage), `versu.config.js`, and optional publish (npm, Maven, Gradle) and snapshot workflows, matched to the project's build system and existing tags. |

## Install

`plugins/versu` is a plugin in two formats: an [Agent Plugins](https://agent-plugins.org) package (`plugin.json`) and a Claude Code plugin (`.claude-plugin/plugin.json`). Its skills follow the [Agent Skills](https://agentskills.io) format.

### Agent Plugins clients

Cursor, VS Code, GitHub Copilot, Codex, Kiro and the other [compatible clients](https://agent-plugins.org/compatible-clients) load `plugins/versu` as a plugin. Clone this repository and add that folder with your client's plugin setup (each client on that page links to its instructions).

### Claude Code

```text
/plugin marketplace add versuhq/skills
/plugin install versu@versuhq
```

Then, in the project you want to release with Versu, run `/versu:setup-ci`.

### Skills only

Any agent that loads Agent Skills can use the skill on its own: copy `plugins/versu/skills/setup-ci` into the agent's skills folder.

### Using the skill

In the project you want to release with Versu, ask your agent: _"set up Versu releases in CI"_.

## Development

Needs Node 24, plus [shellcheck](https://www.shellcheck.net), [actionlint](https://github.com/rhysd/actionlint), [uv](https://docs.astral.sh/uv/) and [Claude Code](https://claude.com/claude-code) (to validate the Claude Code manifest and marketplace) on the `PATH` for linting.

```bash
npm ci
npm run format   # Prettier
npm run check    # formatting, shellcheck, actionlint, plugin and spec validation, skill file checks
```

Skills are validated against the [Agent Skills specification](https://agentskills.io/specification) with its reference validator (`skills-ref`, pinned in `pyproject.toml` and `uv.lock`, run with `uv run`). `scripts/check-skills.js` covers the bundled files, which the validator leaves out:

- every file `SKILL.md` mentions exists
- every bundled file is mentioned in `SKILL.md`
- references stay one level deep, without pointing to other bundled files
- scripts are executable

It also checks that every plugin has both manifests, that `plugin.json` targets the Agent Plugins 1.0.0 schema, and that the fields both formats define (`name`, `version`, `description`, `author`, `homepage`, `repository`, `license`, `keywords`) match. Change them in both files.

CI runs the same checks on every push and pull request.

To try the plugin locally in Claude Code without installing it:

```bash
claude --plugin-dir plugins/versu
```

## What the skill won't do

It writes files in your working tree and stops there. It never commits, pushes, creates secrets or changes repository settings. It ends with a list of the steps left for you: tokens, branch protection bypass, registry setup, and a dry run.

## License

[MIT](LICENSE)
