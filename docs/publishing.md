# Publishing Runsight

Publisher: `shanqayyum` (extension ID `shanqayyum.runsight`). License: MIT. Source: https://github.com/shan-qayyum/runsight (public, so the README images on the listing load from it).

## Before every release

1. `npm run check`, `npm run test:integration`, and the real-UI checks in README → Develop (user flow, stress, sweep, Restricted Mode).
2. Bump `version` in `package.json` (edit with node or the editor, never PowerShell `Set-Content`, which adds a BOM) and add a `CHANGELOG.md` entry. The Marketplace rejects a version it has seen.
3. `npm run package` → `runsight-<version>.vsix`. Packaging rewrites the README's relative image links to the GitHub repository, so the repo must stay public for them to load.

## Upload (no token needed)

1. Sign in at https://marketplace.visualstudio.com/manage with the Microsoft account that owns the `shanqayyum` publisher.
2. First release: **New extension** → **Visual Studio Code** → upload the `.vsix`. Later releases: the extension's **…** menu → **Update** → upload the new `.vsix`.
3. Verification takes a few minutes; then check the listing page: icon, README images, categories, license.

Command-line publishing (`vsce publish`) needs authentication; Marketplace personal access tokens were reported in November 2026 as being retired on 2026-12-01 in favour of other sign-in methods (re-check before relying on it). The manual upload above avoids it.

## Optional: Open VSX (VSCodium, Cursor and other editors)

Needs an Eclipse Foundation account, a namespace `shanqayyum`, and the `ovsx` tool with an access token. Not set up yet.
