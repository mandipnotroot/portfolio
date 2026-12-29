# Space Portfolio

A cinematic, space themed personal portfolio for a cybersecurity student. It is a static site built with TypeScript, Three.js, and Vite: a full viewport Three.js scene (first person or third person view, procedural planets, stars, and a galaxy) sits as a fixed backdrop behind a normal scrollable page with About, Skills, Projects, and Contact sections, plus a CV download action.

## Requirements

Node.js 24 or later.

## Installation

```bash
npm ci
```

## Development

```bash
npm run dev
```

This starts a local development server with hot module reloading.

## Production Build

```bash
npm run build
```

This runs a type check and produces a fully static site in the `dist/` directory.

## Preview

```bash
npm run preview
```

This serves the contents of `dist/` locally so the production build can be verified before deployment.

## CV

The CV shown to visitors is served from:

```text
public/cv.pdf
```

Replace this file with the actual CV before deploying. It is served next to `index.html` in the production build (at `/portfolio/cv.pdf` on GitHub Pages) and is linked directly from the download action on the page.

## Content

The name, tagline, about text, skills, project entries, and contact links are placeholder content in `index.html`. Before deploying, edit:

* The hero name (two lines) and the "Cybersecurity student" role near the top of `index.html`, plus the small name mark in the top bar and the footer wordmark.
* The About statement (one bold sentence, one `.line` per visual line), the intro paragraph, and the three facts (`Based in`, `Focus`, `Status`) in the `#about` section.
* The rows of the skills spec sheet in the `#skills` section (index, skill name, type).
* The project slabs in the `#projects` section: category label, title, one line description, and GitHub link for each.
* The large statement between Projects and Contact.
* The contact rows in the `#contact` section (email, GitHub, LinkedIn).

## Terminal

Press `/` or use the terminal button in the top bar to open a small command line (`help`, `ls`, `whoami`, `about`, `skills`, `projects`, `contact`, `cv`, `cd <section>`). It stores no content of its own: every answer is read from the markup in `index.html`, so editing the page keeps it in sync. It is implemented in `src/ui/Terminal.ts`.

## Hidden capture the flag

The page hides a three stage puzzle: a base64 comment in the page source, a ROT13 hint printed by `whoami()` in the browser console, and a trigger word that reveals a flag in the footer. It is implemented in `src/ui/Ctf.ts`.

To change the flag, XOR it with the trigger word and base64 encode the result, then paste it into `ENCODED_FLAG`:

```bash
python3 -c "import base64; f=b'YOUR{flag}'; k=b'orbit'; print(base64.b64encode(bytes(c ^ k[i % len(k)] for i, c in enumerate(f))).decode())"
```

The "Send the flag" link reuses the email address from the contact section, so updating the contact email is enough.

## Rendering budget

The space background uses a maximum of 1.5 million pixels on desktop and 600,000 on compact or low power devices, with adaptive downscaling under sustained load. HTML text remains at native resolution. Rendering is capped at 60 fps during interaction and 30 fps when idle or on compact devices. Hidden tabs stop rendering; reduced motion freezes ambient movement and stops the loop once interaction settles.

Planets share a generated, mipmapped noise volume (256 KiB of base texture data on desktop, 32 KiB on compact devices). Surface noise is computed once at startup, then sampled during rendering. Star sizes are bounded near the camera and during warp. Planet hit testing uses sphere intersections, and invisible beacons and the hidden spaceship skip drawing. No texture downloads or extra dependencies are needed.

## Icons

Icons come from [Lucide](https://lucide.dev) (ISC License). They are inlined as an SVG sprite at the top of `<body>` in `index.html`, so they need no JavaScript and no network request. To add one, copy the shapes from the matching file in the `lucide-static` package into a new `<symbol id="i-name">`, then reference it with `<use href="#i-name" />`. The license notice is in `licenses/lucide-icons.txt`.

## Fonts

Display and body type use Radio Canada Big and small metadata uses JetBrains Mono, both open-source fonts under the SIL Open Font License. They are installed through `@fontsource` packages and bundled by Vite, so they are served from the site itself with no runtime requests to any font service.

## Deployment

The site is deployed to GitHub Pages by the workflow at `.github/workflows/deploy.yml`, which runs on `ubuntu-latest` (GitHub hosted runners, not a self hosted runner) on every push to `main` and can also be started manually with `workflow_dispatch`. It checks out the repository, sets up Node 24, runs `npm ci` and `npm run build`, uploads `dist/` with `actions/upload-pages-artifact`, and publishes it with `actions/deploy-pages`. No secrets, tokens, or hosting provider credentials are used; the workflow only needs the `pages: write` and `id-token: write` permissions it declares.

GitHub Pages must be enabled for the repository with the workflow build type (Settings, Pages, Source: GitHub Actions). The published site is then available at `https://mandipnotroot.github.io/portfolio/`. Because a project site is served from the `/portfolio/` subpath rather than the domain root, `vite.config.ts` derives the asset base from `GITHUB_REPOSITORY` during GitHub Actions builds (local development and preview still serve from `/`).

The `dist/` directory produced by `npm run build` is fully self contained. No backend, database, API, or runtime server is required. No environment variables are required at build or run time, apart from the ones GitHub Actions provides itself.

## CI

The workflow at `.github/workflows/ci.yml` runs on `ubuntu-latest` (GitHub hosted runners) on every push and pull request. It installs dependencies, type checks the project, runs a production build, and verifies that the build output exists. It only validates the build: publishing is handled separately by `.github/workflows/deploy.yml`.
