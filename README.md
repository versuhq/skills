# Versu Skills

Agent skills for [Versu](https://versuhq.github.io), the semantic version manager for monorepos.

| Skill                                                | What it does                                                                                                                                                                                                                                         |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`setup-ci`](plugins/versu/skills/setup-ci/SKILL.md) | Sets up Versu releases in a project's GitHub Actions: the release workflow (single-step or two-stage), `versu.config.js`, and optional publish (npm, Maven, Gradle) and snapshot workflows, matched to the project's build system and existing tags. |

## Install

### Claude Code

```text
/plugin marketplace add versuhq/skills
/plugin install versu@versuhq
```

Then, in the project you want to release with Versu:

```text
/versu:setup-ci
```

Or just ask: _"set up Versu releases in CI"_.

### Other agents

The skills follow the [Agent Skills](https://agentskills.io) format, so any agent that loads skills can use them: copy `plugins/versu/skills/setup-ci` into the agent's skills folder (for example `.claude/skills/` in a project).

## Development

Needs Node 24, plus [shellcheck](https://www.shellcheck.net), [actionlint](https://github.com/rhysd/actionlint), [uv](https://docs.astral.sh/uv/) and [Claude Code](https://claude.com/claude-code) on the `PATH` for linting.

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

CI runs the same checks on every push and pull request.

To try a skill locally without installing it:

```bash
claude --plugin-dir plugins/versu
```

## What the skill won't do

It writes files in your working tree and stops there. It never commits, pushes, creates secrets or changes repository settings. It ends with a list of the steps left for you: tokens, branch protection bypass, registry setup, and a dry run.

## License

[MIT](LICENSE)
