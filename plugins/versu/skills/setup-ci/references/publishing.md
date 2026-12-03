# Publishing after a Versu release

Versu versions, tags and pushes. Publishing is a separate workflow that runs on the tags the release pushes. This keeps each package's publish tied to exactly one tag, and the tag's checkout already holds the released versions.

Rules for every variant:

- `release.yml` checks out with a token that triggers workflows (`RELEASE_TOKEN` or a GitHub App token), or `publish.yml` never runs: tags pushed with the default `GITHUB_TOKEN` trigger no workflows.
- Filter tags to the modules that are actually published, and repeat the filter in the job's `if:` so a manual `workflow_dispatch` run is accepted only at a matching tag.
- In a monorepo, each tag triggers its own run, and runs for different tags run in parallel with no guaranteed order. If package B needs package A published first, the B run must wait for A or retry.
- Reuse the project's existing build, publish and credential setup when it has one. Only the trigger changes.
- Don't create secrets. List the ones the workflow expects in the hand-off.

## Tag patterns

| Project                   | Tag                | `on.push.tags`               | Module from the tag        |
| ------------------------- | ------------------ | ---------------------------- | -------------------------- |
| Single module, `v` prefix | `v1.2.3`           | `"v*"`                       |                            |
| Monorepo                  | `@acme/core@1.2.3` | `"@acme/core@*"` per package | `${TAG%@*}` → `@acme/core` |
| Monorepo, `v` prefix      | `core@v1.2.3`      | `"core@v*"`                  | `${TAG%@*}` → `core`       |

For Gradle and Maven, the module name in the tag is the module's name (as reported in `changed-modules`), not the Gradle path. Check the dry run's planned tag names before writing filters.

## npm (trusted publishing)

The npm publish template works as is. The job needs `id-token: write` and `registry-url` on `setup-node`, and no npm token. On npmjs.com, add the repository and the workflow filename (`publish.yml`) as a trusted publisher in each package's settings. The package must already exist, so publish its first version by hand (or with a token).

Private workspaces (`"private": true`) aren't published. Leave them out of the tag filter, and out of GitHub releases with `exclude-from-release` if wanted.

If the project uses an `NPM_TOKEN` instead, keep it: add `env: NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}` to the publish step and drop `id-token: write`.

With `tag-prereleases`, pre-release tags (`v1.2.0-rc.1`) match the same filter and get publish runs too. Publish them under a dist-tag other than `latest`, so a plain install keeps getting the stable version:

```yaml
- name: Publish
  env:
    TAG: ${{ github.ref_name }}
  run: |
    version="${TAG##*@}" # @acme/core@1.2.0-rc.1 -> 1.2.0-rc.1
    case "$version" in
      *-*) npm publish --access public --tag next ;;
      *) npm publish --access public ;;
    esac
```

## PyPI (trusted publishing)

Keep the trigger and `if:` of the npm publish template, and replace its job body:

```yaml
jobs:
  publish:
    name: Publish
    runs-on: ubuntu-latest
    if: startsWith(github.ref, 'refs/tags/v') # same patterns as the trigger
    # Optional. When set, the trusted publisher on PyPI must name it too
    environment: pypi
    permissions:
      contents: read
      id-token: write # PyPI trusted publishing (OIDC)
    steps:
      - uses: actions/checkout@v7
      - uses: astral-sh/setup-uv@v7
      # The project's tests, e.g. uv run pytest
      - run: |
          uv sync --locked
          uv run pytest
      - run: uv build
      - uses: pypa/gh-action-pypi-publish@release/v1
```

`pypa/gh-action-pypi-publish` is pinned by its `release/v1` branch, not by a `vN` tag. It uploads everything in `dist/` and needs no token. On pypi.org, add the repository, the workflow filename (`publish.yml`) and the environment (if any) as a trusted publisher in the project's settings. A project that doesn't exist on PyPI yet can use a pending publisher, so its first version can come from the workflow too.

In a uv workspace, build only the package the tag names. `uv build --package` writes it to the workspace's `dist/`:

```yaml
- run: uv build --package "${TAG%@*}" # acme-core@1.2.3 -> acme-core
  env:
    TAG: ${{ github.ref_name }}
```

Poetry projects build with Poetry instead: `pipx install poetry`, then `poetry build` in the project's directory (`dist/` next to its `pyproject.toml`, which is where `packages-dir` must point).

pip and uv skip pre-releases unless asked for them, so tagged pre-releases (`1.2.0rc1`) can go to PyPI like stable versions, with no extra step. PyPI rejects local versions (`1.2.0+build.5`), so don't combine publishing with `add-build-metadata`.

## Maven

Keep the trigger and `if:` of the npm publish template, and replace its job body:

```yaml
jobs:
  publish:
    name: Publish
    runs-on: ubuntu-latest
    if: startsWith(github.ref, 'refs/tags/v') # same patterns as the trigger
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-java@v6
        with:
          distribution: temurin
          java-version: 21 # the project's version
          cache: maven
          # The <id> in distributionManagement or the publishing plugin
          server-id: central
          server-username: MAVEN_USERNAME
          server-password: MAVEN_PASSWORD
          # When artifacts are signed
          gpg-private-key: ${{ secrets.GPG_PRIVATE_KEY }}
          gpg-passphrase: MAVEN_GPG_PASSPHRASE
      # The project's own command or profile, e.g. -P release
      - run: mvn -B deploy
        env:
          MAVEN_USERNAME: ${{ secrets.MAVEN_USERNAME }}
          MAVEN_PASSWORD: ${{ secrets.MAVEN_PASSWORD }}
          MAVEN_GPG_PASSPHRASE: ${{ secrets.GPG_PASSPHRASE }}
```

In a multi-module build, publish only the tagged module and what it needs: `mvn -B deploy -pl <module path> -am`. Find the module's path in the dry run's `changed-modules` (`path`).

## Gradle

Keep the trigger and `if:` of the npm publish template, and replace its job body:

```yaml
jobs:
  publish:
    name: Publish
    runs-on: ubuntu-latest
    if: startsWith(github.ref, 'refs/tags/v') # same patterns as the trigger
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-java@v6
        with:
          distribution: temurin
          java-version: 21 # the project's version
      - uses: gradle/actions/setup-gradle@v6
      # The project's task, e.g. publishToMavenCentral
      - run: ./gradlew publish
        # Whatever the build reads
        env:
          ORG_GRADLE_PROJECT_mavenCentralUsername: ${{ secrets.MAVEN_USERNAME }}
          ORG_GRADLE_PROJECT_mavenCentralPassword: ${{ secrets.MAVEN_PASSWORD }}
          ORG_GRADLE_PROJECT_signingInMemoryKey: ${{ secrets.GPG_PRIVATE_KEY }}
          ORG_GRADLE_PROJECT_signingInMemoryKeyPassword: ${{ secrets.GPG_PASSPHRASE }}
```

In a multi-module build, publish only the tagged module: `./gradlew :<module path>:publish`. Look for the `maven-publish` / `com.vanniktech.maven.publish` setup in the build files to see which task and properties the project uses.

## Files attached to GitHub releases (draft releases)

When the publish job uploads files to the release (installers, binaries), set `create-releases: true` and `draft-releases: true` on the release step, plus `release-name` if the tag isn't a good title. The publish job uploads its files, then publishes the draft. Until then the release stays hidden from anything that reads the repository's releases, such as an auto-updater.

Versu pushes all the tags before it creates the drafts, so the publish job waits for its draft first:

```yaml
jobs:
  publish:
    name: Publish
    runs-on: ubuntu-latest
    if: startsWith(github.ref, 'refs/tags/v') # same patterns as the trigger
    permissions:
      contents: write # Upload files and publish the release
    steps:
      - uses: actions/checkout@v7
      - name: Wait for the draft release
        env:
          GH_TOKEN: ${{ github.token }}
          TAG: ${{ github.ref_name }}
        run: |
          for i in $(seq 30); do
            gh release view "$TAG" > /dev/null 2>&1 && exit 0
            sleep 10
          done
          echo "No release for $TAG after 5 minutes" >&2
          exit 1
      # The project's build, e.g. npm ci && npm run dist
      - run: npm ci && npm run dist
      - name: Upload the files and publish the release
        env:
          GH_TOKEN: ${{ github.token }}
          TAG: ${{ github.ref_name }}
        run: |
          gh release upload "$TAG" dist/* --clobber
          gh release edit "$TAG" --draft=false
```

Files built on macOS or Windows need their own jobs on those runners. Each uploads its files, and one last job that needs them all publishes the release.

## GitHub releases instead of tags

To publish on `on: release` (types: `published`) instead of on tag pushes: set `create-releases: true` on the release step, and pass a triggering token as `github-token`. The publish job then reads the tag from `github.event.release.tag_name`. Tag pushes are simpler and work without releases, so prefer them unless the project already publishes on releases.

With `draft-releases`, the `published` event fires when the draft is published, not when Versu creates it. Whoever publishes it must use a triggering token too, since a draft published with `GITHUB_TOKEN` starts no workflow.
