# Self-hosted fonts

These are the Latin subsets of the fonts used by the site, served locally so the
app makes no third-party requests and works offline.

| Family | Weights | Source |
| --- | --- | --- |
| Cinzel | 600, 700 | Google Fonts |
| Cinzel Decorative | 700 | Google Fonts |
| EB Garamond | 400, 600, 400 italic | Google Fonts |

All three families are licensed under the **SIL Open Font License 1.1**
(<https://openfontlicense.org>), which permits embedding and self-hosting.

`fonts.css` in this folder declares the `@font-face` rules. The site links it
before `base.css`; the theme's font stacks refer to the same family names.

To update or add a weight, download the WOFF2 from Google Fonts and add matching
`@font-face` and `SHELL` entries (in `sw.js`).
