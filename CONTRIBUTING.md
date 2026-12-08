# Contributing

## Get started

Fork the repository, create a branch from `main`, and install Node.js 24. From the project folder, run:

```sh
npm ci
npm run check
```

The check runs ESLint, Vitest, TypeScript, and the production build. Load `dist/` as an unpacked extension to verify changes in Chrome. Rebuild after changing the code and reload the extension at `chrome://extensions`.

## Open an issue or pull request

For bugs, include the extension version, browser version, expected and actual behavior, and steps to reproduce. Use a public listing or a sanitized fixture when reporting a capture error. Remove personal data, inbox contents, application exports, and credentials from reports.

Keep pull requests focused on one change. Check existing issues first for larger features. Describe the user-visible behavior and how you verified it. Include a regression test when fixing logic that can fail again, especially matching, status changes, migrations, or backup recovery. For UI changes, include a screenshot or describe the Chrome flow you tested.

Preserve existing application records when changing the database. When a change introduces a browser permission or network request, explain what data it accesses and why. Use test fixtures instead of live accounts in automated tests.

## Merging

Use pull requests into `main`. Wait for **Verify extension** to pass and resolve review conversations before merging. Squash merges keep each change together and make a rollback easier. Never include generated `dist/`, `node_modules/`, exported application records, tokens, or private signing keys in a pull request.

## Versioning and releases

Use numeric `MAJOR.MINOR.PATCH` versions and matching Git tags such as `v0.1.0`. During initial development, use a patch for fixes and a minor version for feature changes. From `1.0.0` onward, use a major version for backwards-incompatible changes.

Bump the version with `npm version patch --no-git-tag-version` or the corresponding minor or major command. Commit the resulting `package.json` and `package-lock.json` in the release pull request. The Chrome manifest gets its version from `package.json`.

After the release pull request merges, tag its commit, wait for tag CI, and build the default extension from a clean checkout. Confirm the ZIP opens as an unpacked extension and includes the third-party notices. Attach it to the matching GitHub Release with installation instructions, changes, and known limitations. Keep release notes in [CHANGELOG.md](CHANGELOG.md).
