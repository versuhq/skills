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

## GitHub releases instead of tags

To publish on `on: release` (types: `published`) instead of on tag pushes: set `create-releases: true` on the release step, and pass a triggering token as `github-token`. The publish job then reads the tag from `github.event.release.tag_name`. Tag pushes are simpler and work without releases, so prefer them unless the project already publishes on releases.
