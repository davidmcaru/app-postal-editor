<div align="center">

<p><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/header-still-en.webp">
  <img src="docs/images/header.webp" alt="Postcard Editor: the headline writes itself in Spanish, fixing a typo, and then in Japanese, as with a Japanese keyboard, while the postcard beside it changes language" width="100%">
</picture></p>

A postcard editor for Spanish and Japanese that runs entirely in your browser: templates, two image layers with
filters, 18 typefaces, and a PDF or a JPG.<br>
No accounts and no server: what you make stays on your computer.

<br>

[![Runs in your browser](https://img.shields.io/badge/runs_in-your_browser-2570c2?style=for-the-badge&labelColor=151515)](#privacy)
[![No accounts](https://img.shields.io/badge/accounts-none-2570c2?style=for-the-badge&labelColor=151515)](#privacy)
[![Spanish and Japanese](https://img.shields.io/badge/languages-ES_%C2%B7_JA-2570c2?style=for-the-badge&labelColor=151515)](#spanish-and-japanese-side-by-side)
[![License AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-2570c2?style=for-the-badge&labelColor=151515)](LICENSE)

<br>

<a href="#what-it-does"><b>What it does</b></a> &nbsp;·&nbsp;
<a href="#try-it"><b>Try it</b></a> &nbsp;·&nbsp;
<a href="#make-it-yours"><b>Make it yours</b></a> &nbsp;·&nbsp;
<a href="#how-its-built"><b>How it's built</b></a> &nbsp;·&nbsp;
<a href="#privacy"><b>Privacy</b></a> &nbsp;·&nbsp;
<a href="README.es.md"><b>Español</b></a>

</div>

## What it does

### Write on the postcard

The postcard is an exact A5 sheet and you write straight on it: title, highlights, paragraphs and signature, each
with a small formatting bar. What you see is what prints. The interface comes in Spanish and in Japanese.

### Spanish and Japanese, side by side

Every postcard has a Spanish side and a Japanese side, set in vertical writing as it's done in Japan. Write in Spanish
and the editor translates your text into Japanese with MyMemory, once you allow it; the typefaces go along in pairs, so
a design keeps its character in both.

<p><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/languages-en-still.webp">
  <img src="docs/images/languages-en.webp" alt="Four postcards side by side, Osaka, Sakura, Ocean and Forest, switching together from Spanish to Japanese" width="100%">
</picture></p>

### Templates

A template sets the drawing, typeface, colours and text in one click. This repository comes with 23, and the 24
drawings of its sample.

<p><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/templates-en-still.webp">
  <img src="docs/images/templates-en.webp" alt="A postcard goes through the 11 landscape templates of the sample, with each template's name and a thumbnail of all of them" width="100%">
</picture></p>

### Two image layers, with filters

A pattern and an illustration, each with its own opacity, size, position, rotation and filter.

<img src="docs/images/layers.webp" alt="The Design panel open over the Osaka postcard: the two layers and the opacity, scale, position, rotation and filter of one of them" width="100%">

### All your postcards, in your browser

Save up to 25, with thumbnails, and switch between them. Share one as a short code that someone else pastes into
theirs: nothing is uploaded.

<img src="docs/images/my-postcards.webp" alt="The My Saved Postcards panel: three saved postcards with their thumbnails, and the buttons to share one or add one by code" width="100%">

### A PDF or a JPG

Download it as a PDF or a JPG, in A5 or A4, or print it straight from your browser.

## Try it

A demo runs on the author's website: **[davidmcaru.com/app/postal/editor](https://davidmcaru.com/app/postal/editor/)**.
It's that site's own version, with the author's whole gallery and the site's terms; this repository carries the editor
and a sample of 24 drawings and 23 templates. The rest of this page is about the code here.

## Make it yours

You need Node 22.13 or later, or Node 24.

```bash
git clone https://github.com/davidmcaru/app-postal-editor
cd app-postal-editor
npm ci
npm run dev
```

1. **Your link.** In a fork, put your repository in `components/core/app-config/app.config.ts`: the header and the
   footer link to it, as the license asks.
2. **Your drawings.** A drawing is a vertical WebP image in three sizes, with the same path in each (the table below).
   In each size, `Galeria-01` holds the patterns (the line layer) and `Galeria-02` the illustrations, in
   `group/subgroup/` folders. Add `{ "id": "<id>", "emoji": "…", "name": "…" }` to its subgroup in the catalogue of its
   gallery, `js/postal-config-gallery1.json` or `-gallery2.json`, and its name to `i18n/ja.json` if you want it
   translated. A drawing that is in a catalogue and not on disk shows as a broken image.
3. **Your templates.** A template is an entry in one of the `js/templates/tpl-*.js` files: the drawing of each layer
   (`gallery1` and `gallery2`, by id), typeface, colours, margins and texts, in Spanish and in Japanese. Copy one that
   is close to what you want; it can only name drawings that are in the gallery.
4. **Your typefaces.** A typeface goes in four places: its file in `public/fonts/`, its `@font-face` in `css/fonts.css`,
   its entry in `components/features/fonts/font-registry.ts`, where the export takes it from, and its `<option>` in the
   typeface menu of `index.html`. The Spanish and Japanese ones are paired in `FONT_EQUIV`, in
   `js/postal-ui-templates.ts`.
5. **Publish it.** `npm run build` leaves a static site in `dist/`. For a subfolder, as GitHub Pages serves a
   project: `VITE_BASE=/repository-name/ npm run build`, or in PowerShell
   `$env:VITE_BASE='/repository-name/'; npm run build`.

| Folder                 | Used for               | Height                                        |
| ---------------------- | ---------------------- | --------------------------------------------- |
| `public/gallery/th/`   | the gallery panel      | 500 px                                        |
| `public/gallery/web/`  | the postcard on screen | 800 px (patterns) · 1600 px (illustrations)   |
| `public/gallery/full/` | PDF and JPG export     | 800 px (patterns) · 3000 px (illustrations)   |

## How it's built

TypeScript and CSS, with no UI framework; Vite builds it. `js/` is the editor, which starts in `postal-controller.ts`,
with its templates as data in `js/templates/`; `components/` holds the shared pieces (dialogs, panels, storage, export,
fonts) and `css/` its styles, print included. The drawings are in `public/gallery/` and the typefaces in
`public/fonts/`, and the icons and the PDF library come from npm, so nothing is loaded from a CDN. The translation goes
through `components/features/translate/traducir.ts`, if you'd rather use another service.

Checks: `npm run typecheck`, `npm run lint` and `npm run format:check`. The tests are Playwright's, on Chromium and
WebKit: run `npx playwright install chromium webkit` once, then `npm test`.

## Privacy

What you write and design is saved in your browser's local storage and nowhere else: no accounts, no analytics and no
cookies. The only request to anyone else is the automatic translation, to MyMemory, and only once you allow it; the
gear at the top changes your answer.

## License

The code is under [AGPL-3.0](LICENSE), by [davidmcaru](https://github.com/davidmcaru)
([davidmcaru.com](https://davidmcaru.com)). The content, the texts of the templates and the drawings in
`public/gallery/` and `public/defaults/`, is under [CC BY-SA 4.0](LICENSE-CONTENT): you can reuse and change it if you
credit the author and share what you make under the same license. The drawings were made with an AI image generator
(Google Gemini). What you make with the app, your postcards and your PDFs, is yours. The typefaces and libraries keep
their own licenses: see [CREDITS.md](CREDITS.md).

Issues are welcome; pull requests aren't, for now.
