# Publishing Runsight

The package itself is ready: `npm run package` builds the `.vsix`.

## Decisions first

1. **Publisher ID.** `package.json` says `"publisher": "runsight-local"`, a placeholder. Create a publisher on the Visual Studio Marketplace (sign in with a Microsoft account at https://marketplace.visualstudio.com/manage, "Create publisher") and put its ID here. The extension's full ID becomes `<publisher>.runsight`; uninstall the local `runsight-local.runsight` first so you don't end up with two.
2. **License.** There is no LICENSE file yet, and the package script uses `--skip-license`. Recommendation: MIT, because the point of Runsight is adoption and a portfolio piece people can read. Add a LICENSE file and remove `--skip-license`.
3. **Public repo or not.** The README's screenshots are relative paths (`media/readme/*.png`). `npm run package` keeps them relative (`--no-rewrite-relative-links`), which is right for a `.vsix` you send people: VS Code shows the images from inside the package. The Marketplace web page cannot do that; it needs public image URLs. Either make `github.com/shan-qayyum/runsight` public, add a `repository` field and package for the Marketplace without `--no-rewrite-relative-links`, or host the images somewhere public and package with `--baseImagesUrl`.

## Upload (no token needed)

1. `npm run check` and the real-UI checks (see README → Develop).
2. `npm run package` → `runsight-<version>.vsix`.
3. On https://marketplace.visualstudio.com/manage → your publisher → **New extension** → **Visual Studio Code** → upload the `.vsix`. Verification takes a few minutes.
4. Check the listing page: icon, README images, categories.

Command-line publishing (`vsce publish`) needs authentication; Marketplace personal access tokens were reported in November 2026 as being retired on 2026-12-01 in favour of other sign-in methods (re-check before relying on it); the manual upload above avoids it.

## Optional: Open VSX (VSCodium, Cursor and other editors)

Needs an Eclipse Foundation account, a namespace matching the publisher ID, and the `ovsx` tool with an access token. Not set up yet.

## After publishing

- Send the listing link (instead of the `.vsix`) with `docs/try-runsight.md` to the 3–5 testers.
- Bump the version for every new upload; the Marketplace rejects a version it has seen.
