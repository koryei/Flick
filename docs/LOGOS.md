# Where these logos come from

Each file in `public/logos/` is the owner's own artwork, unchanged. They show what something is or where a link goes. None of them means the owner supports or approves of Flick.

| File | Owner | Downloaded from | How Flick uses it |
| --- | --- | --- | --- |
| `github.svg` | GitHub | [brand.github.com](https://brand.github.com/foundations/logo) (GitHub_Logos.zip) | On the GitHub sign-in button and on links to GitHub, in black or white only |
| `github-white.svg` | GitHub | [brand.github.com](https://brand.github.com/foundations/logo) (GitHub_Logos.zip) | On the GitHub sign-in button and on links to GitHub, in black or white only |
| `vscode.svg` | Microsoft | [code.visualstudio.com/brand](https://code.visualstudio.com/brand) | Next to the VS Code setup steps |
| `mcp.svg` | Model Context Protocol, LF Projects | [modelcontextprotocol/modelcontextprotocol](https://github.com/modelcontextprotocol/modelcontextprotocol) (docs/favicon.svg) | Only as a link to modelcontextprotocol.io |
| `apple.svg` | Apple Inc. (trademark) | [Simple Icons 13.21.0](https://github.com/simple-icons/simple-icons) | Only as the icon of the app entry named Apple. Apple limits use of its logo; remove it if Apple asks |
| `claude-code.svg` | Anthropic (trademark) | [@lobehub/icons-static-svg 1.107.0](https://github.com/lobehub/lobe-icons) | Next to the Claude Code setup steps |
| `codex.svg` | OpenAI (trademark) | [@lobehub/icons-static-svg 1.107.0](https://github.com/lobehub/lobe-icons) | Next to the Codex setup steps |
| `antigravity.svg` | Google (trademark) | [@lobehub/icons-static-svg 1.107.0](https://github.com/lobehub/lobe-icons) | Next to the Antigravity setup steps |
| `grok.svg` | xAI (trademark) | [@lobehub/icons-static-svg 1.107.0](https://github.com/lobehub/lobe-icons) | Next to the Grok Build setup steps |

Anthropic, OpenAI, Google and xAI limit how their logos are used. We show these four only to name each tool, and remove any of them if its owner asks.

## App logos in `public/logos/apps/`

Many apps in the library have no icon in the source. These files add a logo for 245 apps in total, 40 of them added in the latest round. Each app with a logo is listed by its slug (the name used in its web address) in `public/logos/apps/manifest.json`, along with:

- `name`: the app or company name, as shown on Flick.
- `kind`: where the logo came from. It is one of three values:
  - `website`: the company's own website icon or header logo.
  - `app-store`: the icon on the App Store page of an app whose developer is that company.
  - `recording-frame`: a mark cropped from one of the library's own recording frames, used only when no official site or store has one. The crop is the company's mark, and neither the frame nor the video it came from is stored in this repository.
- `source`: the exact file the logo was downloaded from. For `recording-frame` it is the address, in the library's repository, of the still or video the crop came from.
- `page`: the company's website, the App Store page, or the library's guide for that app.

**How we find a logo, in order:**

1. The company's own website: its apple-touch icon, its web app icons, or its header logo. The sharpest official file wins.
2. The App Store icon, when the app's developer is the same company. We check the developer name, not just the app name.
3. The company's official GitHub organisation or social profile, when linked from its own site.
4. For dead or blocking sites, a copy of the company's own site from the Wayback Machine.
5. As a last resort, a mark cropped from one of the library's recording frames, if the frame clearly shows the company's own mark.

**The rules we follow:**

- **Match the recording, not the name.** Before a logo is added, the recording's own frames are compared with it by eye: the same mark, or the same website address shown on screen. A shared name is never enough.
- **Default icons are not logos.** A site that only shows its host's or framework's default icon, such as Vercel's triangle, counts as having no icon.
- **Official logos only.** We do not use logos from third-party sites, logo collections, or search results.
- **Sub-brands use the parent's mark.** A product or a sub-brand shows its parent company's logo. For example, Dropbox Brand Guidelines and Dropbox Dash show Dropbox, Stripe Press and Stripe Sessions show Stripe, and Google I/O and Gemini 3 show Google. Two exceptions: Ubisoft Anno shows the Anno mark and Autopilot shows its own face mark, not Ubisoft's or Microsoft's, because those are the only marks in their recordings.
- **"X by a studio".** When an entry is credited to a studio, it shows X's own logo. Only if X has no logo anywhere official do we use the studio's.
- **Personal portfolios.** The icon from that person's own portfolio site is used. We never use a photo of a person, and never take images from social media. Jace's site icon is a photo of a toy character owned by someone else, so Jace shows the handwritten name from the recording.
- **Same-name companies.** When several companies share a name, the library's recording shows which one it is, and we take that company's logo.
- **Never drawn or guessed.** No logo is drawn, traced, generated or guessed. A wrong logo is worse than no logo.
- **Format.** Every logo is a 128 by 128 PNG, centred on a solid background (white, or a dark tile for white marks), so it stays visible on light and dark themes.
- **Quality.** Favicons that would look blurry at 128 pixels are used only when no sharper official file exists. Some logos come from small sources and are soft at this size, for example Desktop FM, Wildy Riftian, YES, Avara, Maiella, Meadowell, Munchie Stash, Zellerfeld, Rovex, Modern Chemistry, Jace, Smithy, Fundable and Ubisoft Anno.
- **Trademarks stay with the owners.** Showing a logo says what the entry is about. It does not mean the owner supports or approves of Flick.

**Owners who ask us not to show their logo.** Anthropic, OpenAI, Google and YouTube have logos here: Anthropic and OpenAI on their own entries, Google on Google I/O and Gemini 3, and YouTube on YouTube Drive-Thru. Their brand rules ask for permission before their logos are used, and we have not yet obtained that permission. If any of them asks us to remove its logo, we remove it at once, using the steps below.

**Apps without a logo.** No app is shown as a letter. Four apps have no logo we could show to be theirs, so each wears a still from its own newest video, loaded from Open UI like every other picture:

- **Clusia:** its recording shows a different brand, Spade, from start to finish, so neither company's logo can be matched to it.
- **Melike Turgut:** the portfolio site declares no icon, and the recording shows the name only in small plain type.
- **Mia:** the portfolio site has no icon, and its only artwork of its owner is a photo, which we never use.
- **Shoe Finder:** the site's only icon is Vercel's default triangle, and the recording shows a different name, Perfect Pair, in plain type.

**Removing a logo:** if an owner asks us to remove theirs, open a pull request that deletes the file and its line in `manifest.json`, and the matching line in `public/js/catalog.js`. The test suite fails if a file and its manifest entry do not match, so the removal has to take out both.
