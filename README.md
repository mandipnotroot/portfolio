# Space Portfolio

A cinematic, space themed personal portfolio for a cybersecurity student. It is a static site built with TypeScript, Three.js, and Vite: a full viewport Three.js scene (first person or third person view, procedural planets, stars, and a galaxy) sits as a fixed backdrop behind a normal scrollable page with About, Skills, Projects, and Contact sections, plus a CV download action.

## Requirements

Node.js 20.19 or later.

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

Replace this file with the actual CV before deploying. It is served at `/cv.pdf` in the production build and is linked directly from the download action on the page.

## Content

The name, tagline, about text, skills, project entries, and contact links are placeholder content in `index.html`. Before deploying, edit:

* The hero name and tagline near the top of `index.html`.
* The About paragraph in the `#about` section.
* The skills list in the `#skills` section.
* The project cards in the `#projects` section (title, description, and link for each).
* The contact links in the `#contact` section (email, GitHub, LinkedIn).

## Deployment

The `dist/` directory produced by `npm run build` is fully self contained and can be deployed to any static hosting provider, including but not limited to Cloudflare Pages, Netlify, Vercel, GitHub Pages, or a generic static web server. No backend, database, API, or runtime server is required. No environment variables are required at build or run time.

### Docker

A `Dockerfile` and `docker-compose.yml` are included for self hosting on any machine with Docker. They build the site and serve the static `dist/` output with nginx; nothing in the image is tied to a specific hosting provider.

```bash
docker compose up -d --build
```

The site is then available at `http://localhost:8000`. Stop it with:

```bash
docker compose down
```

## CI

The workflow at `.github/workflows/ci.yml` installs dependencies, type checks the project, runs a production build, and verifies that the build output exists. This validation is independent of any hosting provider: deployment is handled separately by whichever static host is used.
