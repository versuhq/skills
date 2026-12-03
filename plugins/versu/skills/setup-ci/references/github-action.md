# Versu GitHub Action reference

`uses: versuhq/versu@vN` (resolve N as in SKILL.md step 2). Full docs: https://versuhq.github.io/tools/github-action and https://versuhq.github.io/guide/advanced/two-stage-release

## Inputs

All inputs are strings. Pass booleans from expressions as `${{ expr == true }}` so the value is always `true` or `false`, never empty.

| Input                    | Default                              | Notes                                                                                                                                                                                                     |
| ------------------------ | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mode`                   | `full`                               | `full`: everything in one step. `prepare`: writes files and saves the release state, with no git operations. `finalize`: commits, pushes and tags what `prepare` wrote, plus anything changed in between. |
| `state-file`             | `<git dir>/versu/release-state.json` | Shared by `prepare` and `finalize`. The default keeps it out of the tree.                                                                                                                                 |
| `dry-run`                | `false`                              | `prepare` with dry-run saves no state, so skip `finalize` on dry runs.                                                                                                                                    |
| `adapter`                | auto                                 | `node`, `maven`, `gradle`, `python`. Set it when several build systems match.                                                                                                                             |
| `tag-version-prefix`     | empty                                | For example `v`.                                                                                                                                                                                          |
| `strip-module-prefix`    | `false`                              | Tags become `<prefix><version>`. For single-module projects.                                                                                                                                              |
| `create-tags`            | `true`                               |                                                                                                                                                                                                           |
| `push-changes`           | `true`                               | Commits and pushes versions and changelogs.                                                                                                                                                               |
| `generate-changelog`     | `true`                               | `CHANGELOG.md` per module, plus a root changelog in monorepos.                                                                                                                                            |
| `changelog-filename`     | `CHANGELOG.md`                       |                                                                                                                                                                                                           |
| `generate-release-notes` | `true`                               | Used as GitHub release bodies.                                                                                                                                                                            |
| `release-notes-filename` | `RELEASE.md`                         |                                                                                                                                                                                                           |
| `commit-release-notes`   | `false`                              |                                                                                                                                                                                                           |
| `create-releases`        | `false`                              | One GitHub release per created tag (`full`/`finalize`). Needs `contents: write`.                                                                                                                          |
| `exclude-from-release`   | empty                                | Module names (comma or newline separated) that get no GitHub release. They still get tags.                                                                                                                |
| `draft-releases`         | `false`                              | Create the GitHub releases as drafts, for the publish job to publish once it has uploaded its files. See `publishing.md`.                                                                                 |
| `release-name`           | `{tag}`                              | Release title template with `{tag}`, `{version}` and `{module}`, for example `Acme {version}`. An unknown placeholder fails the run.                                                                      |
| `github-token`           | `github.token`                       | Token for creating releases. Releases created with the default token trigger no `on: release` workflows.                                                                                                  |
| `prerelease-mode`        | `false`                              | Pre-release versions.                                                                                                                                                                                     |
| `prerelease-id`          | `alpha`                              | Python: `alpha`, `beta`, `rc` or `dev` only (PEP 440).                                                                                                                                                    |
| `bump-unchanged`         | `false`                              | In prerelease mode, bump modules even when nothing changed.                                                                                                                                               |
| `timestamp-versions`     | `false`                              | Timestamp pre-release identifiers. Needs `prerelease-mode`.                                                                                                                                               |
| `tag-prereleases`        | `false`                              | Tag pre-release versions too (`1.2.0-rc.1`), so they get GitHub releases (marked as pre-releases) and publish runs. `-SNAPSHOT` versions are never tagged.                                                |
| `add-build-metadata`     | `false`                              | `+<short sha>` on the versions that change. Can't be combined with `append-snapshot` when the adapter supports snapshots.                                                                                 |
| `append-snapshot`        | `false`                              | `-SNAPSHOT` (Maven, Gradle).                                                                                                                                                                              |

In two-stage releases, set everything that shapes the files or tag names (tag inputs, `tag-prereleases`, filenames, prerelease, adapter, changelog and notes switches) on **prepare** only. `finalize` reuses the values saved in the state. Git-related inputs (`push-changes`, `create-tags`, `commit-release-notes`, `create-releases`, `exclude-from-release`, `draft-releases`, `release-name`, `github-token`) go on **finalize**.

## Outputs

`bumped` (`true`/`false`), `changed-modules` (JSON: `id`, `name`, `path`, `from`, `to`, `bumpType`, `tagName`), `discovered-modules`, `created-tags` (`moduleId`, `tag`), `changelog-paths`, `release-notes-paths`, `created-releases` (`moduleId`, `tag`, `id`, `url`, `draft`), `state-file` (prepare only). A draft's `url` only works until the draft is published. Its `id` and `tag` stay the same.

In `prepare`, `changed-modules` is already the plan: use it to drive version-dependent steps between the stages.

## Job requirements

- `actions/checkout` with `fetch-depth: 0`. Commit analysis needs the full history and tags.
- `permissions: contents: write` to push and to create releases.
- A git identity. The action doesn't set one:
  ```yaml
  - run: |
      git config user.name "github-actions[bot]"
      git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  ```
- The plugin installed in the job before Versu runs (`npm i -g @versu/plugin-x`, or as a project dependency installed with `npm ci`). Both local and global `node_modules` are searched. In two-stage releases, `finalize` needs it too: it reads the written versions back through the plugin.
- Gradle: a JDK and the `gradlew` wrapper. The plugin runs Gradle with an init script to read modules and versions.
- `prepare` refuses a dirty working tree. Steps before it must not leave tracked or untracked files, except git-ignored ones.

## Tokens and triggers

- Pushes and releases made with the default `GITHUB_TOKEN` **don't trigger workflows**. To run `publish.yml` on the release's tags, check out with a token that does: a fine-grained PAT (Contents: read and write) stored as `RELEASE_TOKEN`, or a GitHub App token, for example:
  ```yaml
  - uses: actions/create-github-app-token@v3
    id: app-token
    with:
      client-id: ${{ vars.RELEASE_APP_CLIENT_ID }}
      private-key: ${{ secrets.RELEASE_APP_PRIVATE_KEY }}
  - uses: actions/checkout@v7
    with:
      fetch-depth: 0
      token: ${{ steps.app-token.outputs.token }}
  ```
  The action pushes with the checkout's credentials, one tag at a time and dependencies first, so each tag gets its own push event.
- For `on: release` workflows, pass the token as `github-token` too.
- **Protected default branch**: the release commit is pushed to the branch that ran. Branch protection or rulesets with required reviews or status checks reject a `GITHUB_TOKEN` push. Put the PAT user or App on the bypass list. If the push fails, `finalize` fails before tagging and keeps the state.
- Push-triggered releases with a triggering token: guard the job with `if: github.event_name != 'push' || !startsWith(github.event.head_commit.message, 'chore(release)')`. Versu's release commits start with `chore(release):`.

## Troubleshooting

| Symptom                                                    | Cause                                                                                                                      |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Nothing bumped                                             | No Conventional Commits since the last tag, or the tag style doesn't match the existing tags, so the baseline is wrong.    |
| Versions start from the whole history                      | No tag matches the configured tag style.                                                                                   |
| No adapter found, or the wrong one                         | Plugin not installed in the job, or several build systems match (set `adapter`).                                           |
| `finalize`: HEAD moved                                     | A step between the stages committed. Only change files between the stages.                                                 |
| `finalize`: versions don't match                           | A step between the stages rewrote a version (for example `npm version`).                                                   |
| Push rejected                                              | Protected branch. See above.                                                                                               |
| `publish.yml` never runs                                   | The release checkout uses the default `GITHUB_TOKEN`, or the tag filter doesn't match the tag names.                       |
| `… would give …, a lower version`                          | `prerelease-id` sorts before the current one (for example `beta` after `rc`). Use a later id, or release a stable version. |
| `append-snapshot and add-build-metadata can't be combined` | Both are set and the adapter supports snapshots. Drop `add-build-metadata`. Snapshots are already unique per build.        |
