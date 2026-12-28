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

Their setup steps use a plain terminal or window icon instead. These entries are tool names in the setup steps, not app logos, so this section is unchanged.

## App logos in `public/logos/apps/`

Many apps in the library have no icon in the source, so Flick used to show the first letter of their name. These files add a logo for 231 apps in total, 123 of them added in this round. Each app with a logo is listed by its slug (the name used in its web address) in `public/logos/apps/manifest.json`, along with:

- `name`: the app or company name, as shown on Flick.
- `kind`: where the logo came from. It is one of three values:
  - `website`: the company's own website icon or header logo.
  - `app-store`: the icon on the App Store page of an app whose developer is that company.
  - `recording-frame`: a mark cropped from one of the library's own recording frames, used only when no official site or store has one. The crop is the company's mark, and the frame itself is not stored in this repository.
- `source`: the exact file the logo was downloaded from. For `recording-frame` it is the frame's address in the library's repository.
- `page`: the company's website, the App Store page, or the library's guide for that app.

**How we find a logo, in order:**

1. The company's own website: its apple-touch icon, its web app icons, or its header logo. The sharpest official file wins.
2. The App Store icon, when the app's developer is the same company. We check the developer name, not just the app name.
3. The company's official GitHub organisation or social profile, when linked from its own site.
4. For dead or blocking sites, a copy of the company's own site from the Wayback Machine.
5. As a last resort, a mark cropped from one of the library's recording frames, if the frame clearly shows the company's own mark.

**The rules we follow:**

- **Official logos only.** We do not use logos from third-party sites, logo collections, or search results.
- **Sub-brands use the parent's mark.** A product or a sub-brand shows its parent company's logo. For example, Dropbox Brand Guidelines and Dropbox Dash show Dropbox, Stripe Press and Stripe Sessions show Stripe, and Google I/O and Gemini 3 show Google.
- **"X by a studio".** When an entry is credited to a studio, it shows X's own logo. Only if X has no logo anywhere official do we use the studio's.
- **Personal portfolios.** The icon from that person's own portfolio site is used. We never use a photo of a person, and never take images from social media.
- **Same-name companies.** When several companies share a name, the library's recording shows which one it is, and we take that company's logo.
- **Never drawn or guessed.** No logo is drawn, traced, generated or guessed. A wrong logo is worse than a letter.
- **Format.** Every logo is a 128 by 128 PNG, centred on a solid background (white, or a dark tile for white marks), so it stays visible on light and dark themes.
- **Quality.** Favicons that would look blurry at 128 pixels are used only when no sharper official file exists. Some logos come from small sources and are soft at this size, for example Desktop FM, Wildy Riftian, YES, Avara, Maiella, Meadowell, Munchie Stash, Zellerfeld, Rovex and Modern Chemistry.
- **Trademarks stay with the owners.** Showing a logo says what the entry is about. It does not mean the owner supports or approves of Flick.

**Owners who ask us not to show their logo.** Anthropic, OpenAI, Google and YouTube have logos here: Anthropic and OpenAI on their own entries, Google on Google I/O and Gemini 3, and YouTube on YouTube Drive-Thru. Their brand rules ask for permission before their logos are used, and we have not yet obtained that permission. If any of them asks us to remove its logo, we remove it at once, using the steps below.

**Apps still showing a letter.** Eighteen apps have no official logo we could find and still show their first letter: Apex, Autopilot, Brandmelder, Fundable, GOB, GrowHappy, Melike Turgut, Mia, Nothing to Watch, One Daydream, Reactor, Ryuki Place, Skyline, Sunflower, Tula Louise, Ubisoft Anno, VEDA and Visit Highlands. Autopilot's only candidate is Microsoft's mark, which belongs to a different product, so it keeps its letter. Ubisoft Anno's only icon is too soft at this size. Some are personal portfolios with no site, and some were studio or product names whose official mark could not be confirmed. A logo will be added to any of these once an official source is found.

**Removing a logo:** if an owner asks us to remove theirs, open a pull request that deletes the file and its line in `manifest.json`, and the matching line in `public/js/catalog.js`. The test suite fails if a file and its manifest entry do not match, so the removal has to take out both.
