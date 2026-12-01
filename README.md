# Versu Skills

[Agent skills][agent-skills] for [Versu][versu], the semantic version manager for monorepos.

Install them in any agent with `npx skills`, or as a plugin in Claude Code, GitHub Copilot, Codex and other [Agent Plugins][agent-plugins] clients.

| Skill                  | What it does                                                                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| [`setup-ci`][setup-ci] | Sets up Versu releases in GitHub Actions: writes the release workflow and `versu.config.js`, plus optional publish and snapshot workflows |

## Install

### Any agent

```bash
npx skills add versuhq/skills
```

The [skills CLI][skills-cli] asks which agents to install for, then adds the skills to your project. It supports Claude Code, GitHub Copilot, Codex, Cursor and [many other agents][skills-cli-agents].

To install them for your user instead of the project:

```bash
npx skills add versuhq/skills -g
```

To choose the agents up front instead of in the prompt:

```bash
npx skills add versuhq/skills -a codex
```

Use the agent names from the [supported agents][skills-cli-agents] list. Repeat `-a` for more than one.

To update to the latest version:

```bash
npx skills update
```

> [!NOTE]
> `npx skills` sends anonymous usage data. To turn it off, set the environment variable `DISABLE_TELEMETRY=1`.

### Claude Code plugin

```text
/plugin marketplace add versuhq/skills
/plugin install versu@versuhq
```

Then, in the project you want to release with Versu, run `/versu:setup-ci`.

### Agent Plugins clients

`plugins/versu` is also an [Agent Plugins][agent-plugins] package, for clients that install plugins rather than skills. GitHub Copilot CLI and Codex install it from this repository's marketplace.

#### GitHub Copilot CLI

```bash
copilot plugin marketplace add versuhq/skills
copilot plugin install versu@versuhq
```

#### Codex

```bash
codex plugin marketplace add versuhq/skills
```

Then run `/plugins` in Codex, open the **Versu** marketplace and install **versu**.

#### Other clients

See [compatible clients][compatible-clients], where each client links to its plugin setup.

## Usage

In the project you want to release with Versu, ask your agent: _"set up Versu releases in CI"_.

## Development

You need these on your `PATH`:

- [Node.js][nodejs] 24, for Prettier and `scripts/check-skills.js`
- [shellcheck][shellcheck], for the skill's shell scripts
- [actionlint][actionlint], for the workflows and workflow templates
- [uv][uv], for the Agent Skills reference validator
- [Claude Code][claude-code], to validate the Claude Code manifest and marketplace

```bash
npm ci
npm run format   # Prettier
npm run check    # formatting, shellcheck, actionlint, plugin and spec validation, skill file checks
```

### Checks

Skills are validated against the [Agent Skills specification][agent-skills-spec] with its reference validator, `skills-ref`. `scripts/check-skills.js` checks the rest:

**Skill files**

- Every file `SKILL.md` mentions exists.
- Every bundled file is mentioned in `SKILL.md`.
- References stay one level deep: they don't point to other bundled files.
- Scripts are executable.

**Plugin manifests**

Each plugin has two manifests, with the same name, version, description and other metadata:

- `plugin.json`, for Agent Plugins clients (1.0.0 schema)
- `.claude-plugin/plugin.json`, for Claude Code

**Marketplaces**

| Client         | File                               |
| -------------- | ---------------------------------- |
| Claude Code    | `.claude-plugin/marketplace.json`  |
| GitHub Copilot | `.github/plugin/marketplace.json`  |
| Codex          | `.agents/plugins/marketplace.json` |

- All three have the same name.
- Each lists every plugin, with the name and description from its manifest.

**`skills.sh.json`**

- It lists every `plugins/*/skills` folder. The skills CLI doesn't look there on its own.

CI runs the same checks on every push and pull request.

### Trying local changes

Run these from a test project, with `/path/to/skills` pointing to your clone:

```bash
# Any agent: installs a copy, so run it again after each change
npx skills add /path/to/skills/plugins/versu/skills/setup-ci

# Claude Code: reads your files directly, for this session only
claude --plugin-dir /path/to/skills/plugins/versu

# GitHub Copilot CLI: installs a copy, so run it again after each change
copilot plugin install /path/to/skills/plugins/versu
```

## What the skill won't do

The skill only writes files in your working tree. It never:

- commits or pushes
- creates secrets
- changes repository settings

When it's done, it lists the steps left for you:

- a release token
- a bypass for a protected default branch
- npm trusted publishing or registry secrets
- a first dry run

## License

[MIT][license]

[agent-skills]: https://agentskills.io
[versu]: https://versuhq.github.io
[agent-plugins]: https://agent-plugins.org
[setup-ci]: plugins/versu/skills/setup-ci/SKILL.md
[skills-cli]: https://github.com/vercel-labs/skills
[skills-cli-agents]: https://github.com/vercel-labs/skills/blob/HEAD/docs/agents.md
[compatible-clients]: https://agent-plugins.org/compatible-clients
[nodejs]: https://nodejs.org
[shellcheck]: https://www.shellcheck.net
[actionlint]: https://github.com/rhysd/actionlint
[uv]: https://docs.astral.sh/uv/
[claude-code]: https://claude.com/claude-code
[agent-skills-spec]: https://agentskills.io/specification
[license]: LICENSE
