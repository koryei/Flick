# Where these logos come from

Each file in `public/logos/` is the owner's own artwork, unchanged. They show what something is or where a link goes. None of them means the owner supports or approves of Flick.

| File | Owner | Downloaded from | How Flick uses it |
| --- | --- | --- | --- |
| `github.svg` | GitHub | [brand.github.com](https://brand.github.com/foundations/logo) (GitHub_Logos.zip) | On the GitHub sign-in button and on links to GitHub, in black or white only |
| `github-white.svg` | GitHub | [brand.github.com](https://brand.github.com/foundations/logo) (GitHub_Logos.zip) | On the GitHub sign-in button and on links to GitHub, in black or white only |
| `vscode.svg` | Microsoft | [code.visualstudio.com/brand](https://code.visualstudio.com/brand) | Next to the VS Code setup steps |
| `mcp.svg` | Model Context Protocol, LF Projects | [modelcontextprotocol/modelcontextprotocol](https://github.com/modelcontextprotocol/modelcontextprotocol) (docs/favicon.svg) | Only as a link to modelcontextprotocol.io |
| `apple.svg` | Apple Inc. (trademark) | [Simple Icons 13.21.0](https://github.com/simple-icons/simple-icons) | Only as the icon of the app entry named Apple. Apple limits use of its logo; remove it if Apple asks |

## Shown by name only

- **Claude Code:** Anthropic's [trademark guidelines](https://www.anthropic.com/legal/trademark-guidelines) ask for approval before its logos are used.
- **Codex:** OpenAI's [brand guidelines](https://openai.com/brand/) ask for permission.
- **Gemini CLI:** Google's [trademark rules](https://partnermarketinghub.withgoogle.com/brands/google/trademarks-and-terms/trademark-guidelines-for-proper-usage/) only cover approved uses.
- **Grok Build:** this used to be Cursor, so the Cursor logo is out of date.

Their setup steps use a plain terminal or window icon instead. To add a tool logo here, get the owner's permission first, then add a row above.

## App logos in `public/logos/apps/`

Some apps in the library have no icon in the source. No app is shown as a letter: without a logo, it wears a still from its own newest video, loaded from Open UI like every other picture. These files add an official logo for 108 of them. Each app with a logo is listed by its slug (the name used in its web address) in `public/logos/apps/manifest.json`, along with:

- `name`: the app or company name, as shown on Flick.
- `kind`: `website` when the logo is the company's own website icon, or `app-store` when it is the icon on the App Store page of an app whose developer is the same company.
- `source`: the exact file the logo was downloaded from.
- `page`: the company's website, or the App Store page the logo came from.

**The rules we follow:**

- **Official logos only.** We use the company's own website icon, or the App Store icon for an app whose developer is that company. We did not use logos from third-party sites or collections.
- **Same company, or leave the letter.** If we could not confirm that the logo belongs to the company in the entry, the app keeps its letter.
- **Product and imprint entries keep the letter.** Stripe Press, Stripe Sessions and X Money show their parent company's corporate mark, not their own, so they were left as letters.
- **Format.** Every logo is a 128 by 128 PNG, centred on a solid background, so a dark or light mark stays visible on light and dark tiles.
- **Trademarks stay with the owners.** Showing a logo says what the entry is about. It does not mean the owner supports or approves of Flick.

**Not added, on purpose:**

- **Anthropic, OpenAI, Google (including Gemini and Google I/O) and YouTube.** The rules in this file say these owners ask for permission before their logos are used, so their entries keep the letter. Add them only after getting permission.
- **Entries we could not confirm.** Apps whose company could not be matched with certainty, parked domains, and personal portfolios of individuals keep the letter. The other 141 apps that had a letter still show it for these reasons.

**Removing a logo:** if an owner asks us to remove theirs, open a pull request that deletes the file and its line in `manifest.json`, and the matching line in `public/js/catalog.js`. The test suite fails if a file and its manifest entry do not match, so the removal has to take out both.
