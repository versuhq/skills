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
| `github-token`           | `github.token`                       | Token for creating releases. Releases created with the default token start no `on: release` workflows.                                                                                                    |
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
- `permissions: contents: write` to push and to create releases, plus `actions: write` to dispatch `publish.yml`.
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

- Pushes, tags and releases made with the default `GITHUB_TOKEN` **start no workflows**. Dispatches are the exception (`workflow_dispatch`, `repository_dispatch`). So the release job starts `publish.yml` itself, once per created tag, at that tag, with no secret:
  ```yaml
  permissions:
    contents: write
    actions: write # gh workflow run
  # ...
  - name: Dispatch publishing
    if: ${{ !cancelled() && steps.versu.outputs.created-tags != '' && inputs.dry-run != true }}
    env:
      GH_TOKEN: ${{ github.token }}
      GH_REPO: ${{ github.repository }}
      TAGS: ${{ steps.versu.outputs.created-tags }}
    run: |
      for tag in $(echo "$TAGS" | jq -r '.[].tag'); do
        gh workflow run publish.yml --ref "$tag"
      done
  ```
  `!cancelled()` keeps publishing when a GitHub release failed, since the tags are pushed by then. A publish job in the release workflow itself (`needs: release`) also works without a secret, but trusted publishers then name `release.yml`, and a failed publish means rerunning the release.
- A token is needed only in two cases:
  - **The default branch requires pull requests or status checks** (branch protection or rulesets). The release commit is pushed to the branch that ran, and `GITHUB_TOKEN` can't be put on the bypass list. Rules that only block deletion or force pushes don't need one. Check with `gh api repos/<owner>/<repo>/rules/branches/<branch> --jq '[.[].type]'` (rulesets) and the branch protection settings, or ask. If the push fails, `finalize` fails before tagging and keeps the state.
  - **The project publishes on `on: push: tags` or `on: release`** and keeps it. Then drop the dispatch step.
- Prefer a GitHub App token: it is minted per run, scoped to the repository and `contents: write`, and expires within an hour. Keep the App's key in an environment that only the default branch can deploy to, so workflows on other branches can't read it. Put the App on the branch rules' bypass list when that's why it is there.
  ```yaml
  jobs:
    release:
      environment: release # Settings > Environments: deployment branches limited to the default branch
      steps:
        - uses: actions/create-github-app-token@v3
          id: app-token
          with:
            client-id: ${{ vars.RELEASE_APP_CLIENT_ID }}
            private-key: ${{ secrets.RELEASE_APP_PRIVATE_KEY }}
            permission-contents: write
        - uses: actions/checkout@v7
          with:
            fetch-depth: 0
            token: ${{ steps.app-token.outputs.token }}
  ```
  For `on: release` workflows, pass it as `github-token` too. A fine-grained personal access token (_Contents: read and write_ on the repository only, with an expiry) works the same way but acts as its owner, so use it only when an App isn't an option.
- Push-triggered releases: guard the job with `if: github.event_name != 'push' || !startsWith(github.event.head_commit.message, 'chore(release)')`. Versu's release commits start with `chore(release):`. With a token on the checkout, their push would otherwise start another run.

## Troubleshooting

| Symptom                                                    | Cause                                                                                                                      |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Nothing bumped                                             | No Conventional Commits since the last tag, or the tag style doesn't match the existing tags, so the baseline is wrong.    |
| Versions start from the whole history                      | No tag matches the configured tag style.                                                                                   |
| No adapter found, or the wrong one                         | Plugin not installed in the job, or several build systems match (set `adapter`).                                           |
| `finalize`: HEAD moved                                     | A step between the stages committed. Only change files between the stages.                                                 |
| `finalize`: versions don't match                           | A step between the stages rewrote a version (for example `npm version`).                                                   |
| Push rejected                                              | The branch requires pull requests or status checks. See above.                                                             |
| `publish.yml` never runs                                   | No "Dispatch publishing" step or no `actions: write`, or (with tag triggers) the checkout uses the default `GITHUB_TOKEN`. |
| `publish.yml` runs but is skipped                          | Its `if:` doesn't match the tag names.                                                                                     |
| `… would give …, a lower version`                          | `prerelease-id` sorts before the current one (for example `beta` after `rc`). Use a later id, or release a stable version. |
| `append-snapshot and add-build-metadata can't be combined` | Both are set and the adapter supports snapshots. Drop `add-build-metadata`. Snapshots are already unique per build.        |
