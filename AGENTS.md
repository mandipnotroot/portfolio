# Project Instructions

## Overview

This project is a cinematic, space themed personal portfolio website for a cybersecurity student. It is a static application built with TypeScript, Three.js, and Vite. A full viewport Three.js scene (experienced from a moving point of view, with an optional third person spaceship view) sits as a fixed backdrop behind a normal, scrollable content layer: About, Skills, Projects, and Contact, in addition to the CV download action. The content layer is a cinematic, editorial layout: giant bold grotesk display type in sentence case, small monospace metadata, full viewport project slabs, a spec-sheet skills table, a large atmospheric statement section, and a giant cropped name wordmark as the footer. The visual scene is the atmosphere; the content sections are what a visitor, such as a recruiter, actually reads.

## Architecture

The application has three layers:

1. A Three.js scene layer under `src/scene/` that renders a deep space environment: layered traveling stars, a field of randomly generated planets drifting past, a background galaxy, atmospheric glow, cinematic lighting, and a first person or third person camera with an optional procedural spaceship.
2. A thin UI layer under `src/ui/` that wires the CV download link and the view toggle to the scene, drives scroll reveals (masked line reveals, number counters) and parallax, passes the active content section to the scene (each project slab turns the view toward its own destination planet), and runs the hidden capture the flag (see below), marks the current section in the top bar with a scroll progress hairline (the bar tucks away while scrolling down on small screens), and hosts a small terminal (`src/ui/Terminal.ts`, opened with `/`) whose commands read their answers from the markup rather than holding copies of the content. `src/ui/AutoScroll.ts` turns each wheel gesture, Page Up/Down, or Space into a slow glide to the next or previous section (tall sections are read in steps), replacing CSS snapping, and drives the top bar tour button, which plays through the page on its own and stops at the first wheel, touch, click, or key press. Touch, arrow keys, and the scrollbar stay native; under reduced motion snapping is off and the tour jumps instead of gliding. Feedback stays subtle and purely cosmetic (pointer glow, hover and click feedback on planets).
3. A static content layer, written directly in `index.html` and styled in `src/styles.css`, using an editorial layout: a thin fixed top bar (name mark, section links, CV link), a hero with the name in massive bold display type and the scene's focal planet resting in the open space beside it (never covering the lettering), an About statement with small mono facts, a spec-sheet Skills table, one full viewport slab per project, an atmospheric statement section, and a mono Contact table above a giant cropped name wordmark. This layer works fully without JavaScript and without WebGL; the 3D scene and all motion are progressive enhancement behind it.

`src/main.ts` wires the scene and UI together, performs WebGL feature detection, and mounts the scene onto the canvas defined in `index.html`. The scene and its UI modules are loaded with a dynamic `import()` only after WebGL is confirmed, so the content layer never waits on Three.js and devices without WebGL never download it. The canvas is fixed behind the document; the content layer scrolls normally above it.

## Technology

* TypeScript (strict mode)
* Three.js
* Vite
* Native ES modules
* Modern CSS (custom properties, `100dvh`, `backdrop-filter`, fixed background with scrolling content)
* GitHub Actions for CI
* `@fontsource-variable/radio-canada-big` (display and body) and `@fontsource/jetbrains-mono` (mono): open-source fonts under the SIL Open Font License, self-hosted and bundled by Vite. These are the only dependencies added for the content layer.
* Icons from Lucide (ISC License), inlined as an SVG sprite at the top of `<body>` in `index.html`. Not an npm dependency: copy the shapes from the official `lucide-static` icon files when adding one. The license notice lives in an HTML comment above the sprite and in full in `licenses/lucide-icons.txt`.

No UI framework, animation library, component library, CSS framework, or state management library is used. Keep it that way unless there is a strong, specific reason to introduce a new dependency.

## Design System

Tokens live as custom properties on `:root` in `src/styles.css`.

* Display font: `--font-display`, Radio Canada Big (variable, weights 400 to 700, latin subset only, declared in `src/styles.css`), falling back to `"Helvetica Neue", Arial, sans-serif`. Bold, tight negative tracking, tightly leaded (`line-height` about 0.9), sized with `clamp()`.
* Body font: `--font-body`, Radio Canada Big with the system sans stack as fallback. Used for paragraphs, navigation, buttons, and links.
* Mono font: `--font-mono`, JetBrains Mono (400 and 500), falling back to `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`. Used sparingly for small metadata only: indexes, section meta, table types, contact keys.
* Palette: `--ink` (near black background), `--ink-raised`, `--fg` (cool white), `--fg-dim`, `--fg-faint`, `--hairline`, `--focus-ring`, and the muted slab tints `--tint-navy`, `--tint-charcoal`, `--tint-teal`. Cool whites, near blacks, and muted blues only.
* Easing: `--ease-out-expo`, `cubic-bezier(0.22, 1, 0.36, 1)`, with durations from `--dur-slow` (0.8s) to `--dur-slower` (1.2s). Motion is slow, heavy, and deliberate.
* Icons: Lucide only, added as a `<symbol id="i-name">` in the sprite and used as `<svg class="icon" aria-hidden="true" focusable="false"><use href="#i-name" /></svg>`. They are `1em`, inherit `currentColor`, and are always decorative beside a visible text label, never the only label (icon only controls need an `aria-label`). Use them for functional cues (actions, links, directions, metadata keys), not as decoration, and never styled as badges or pills. Lucide no longer ships brand logos, so use neutral icons for third party services.
* Case convention: sentence case everywhere (headings, navigation, buttons, labels, metadata). Do not use all caps text, `text-transform: uppercase`, or decorative square bracket labels; they read as templated. Short metadata uses the form `01 / Profile`.

## Development Commands

```bash
npm ci
npm run dev
npm run typecheck
npm run build
npm run preview
```

## Build Requirements

* `npm run build` must complete with zero TypeScript errors.
* The build must produce a fully static `dist/` directory.
* `dist/index.html` and `dist/cv.pdf` must exist after a successful build.
* The build must not require any environment variables, API keys, or network calls at build or run time.

## Three.js Guidelines

* Keep all scene construction code under `src/scene/`, split by responsibility (`Camera.ts`, `Planets.ts`, `Galaxy.ts`, `Lighting.ts`, `Scene.ts`, `Spaceship.ts`, `Stars.ts`).
* Use `BufferGeometry` and `Points` for star fields. Do not create thousands of individual `Mesh` objects.
* The travel and warp sensation (stars and planets drifting past the point of view) must be driven by shader math or a small, fixed number of per-object position updates, never by adding more objects over time or by allocating new geometry per frame.
* Randomized attributes (planet color palette, size, position, rotation speed, ring presence) must be generated once at scene construction using `Math.random()`, not re-rolled every frame.
* Planets share a small set of unit geometries (core, atmosphere, ring) scaled per instance. Do not create a unique geometry per planet.
* The spaceship (third person view only) must stay invisible and fully skip rendering while the first person view is active, and must fade in and out rather than pop in and out of visibility when the view changes.
* Scroll warp: scroll speed stretches the star sprites into faint vertical streaks inside the star shader (no extra geometry) and briefly speeds up travel. It is disabled entirely under `prefers-reduced-motion`, and streak length is capped lower on compact and low power devices because longer sprites cost fill rate.
* Section focus: content sections can declare `data-scene-focus="<destination id>"` (the camera slowly turns toward that destination planet, framing it right of center, and drifts a little closer) or `data-scene-nudge="x y"` (a small offset). Both are slow, lerped, and scaled down by reduced motion.
* Camera transitions between first person and third person view must blend smoothly over time rather than snapping, and must respect `prefers-reduced-motion` by snapping instantly instead of animating.
* Prefer procedural geometry, materials, and shaders over imported textures or stock imagery.
* Keep the overall palette restrained: individual planets may vary in hue, but avoid neon, oversaturated, or cartoonish colors.
* Every class that allocates GPU resources (geometries, materials, render targets) must expose a `dispose()` method and must be disposed when the scene tears down.
* Do not allocate new objects (vectors, arrays, geometries) inside the animation loop. Reuse instances created at setup time.

## Performance Guidelines

* Cap the background renderer at 1.25 pixel ratio and 1.5 million pixels on desktop, or 1 pixel ratio and 600,000 pixels on compact and low power devices. Text stays at native resolution. Adaptive resolution can lower the background further under sustained load.
* Cap rendering at 60 fps during interaction and 30 fps when idle. Reduced motion freezes ambient animation and stops rendering after interaction settles. Hidden tabs do not render. Preserve frame cadence across high refresh displays.
* Planet surfaces share one small, mipmapped procedural noise volume generated once at startup, with no downloaded texture assets or per-frame noise baking. Dispose the volume with the scene. Cap star sprite dimensions, including during warp and near the camera.
* Use analytic sphere hits for spherical planet targets and reuse scratch objects. Skip fully transparent beacons and hidden spaceship draws. Keep profiling globals and synchronous GPU timing calls out of production.
* Reduce particle counts and geometry segment counts on narrow viewports.
* Use delta time from a single shared clock for all animation, not frame counters.
* Avoid expensive per-frame work such as re-creating geometries, re-compiling shaders, or reading layout properties in the render loop.
* Any pointer or touch driven interaction that could fire at a high event rate (hover raycasting, drag based camera orbit) must be capped to run at most once per rendered frame, not once per raw input event.
* Pause the render loop entirely when the page is hidden (`visibilitychange`), and resume it when visible again.
* Treat low power devices (Save-Data, very low `deviceMemory`, or very few cores) like compact screens: fewer particles, lower segment counts, shorter streaks, and a 30 fps cap. Reduced motion renders at most 30 fps while responding to input and stops when settled.
* Never read layout in a scroll handler or the render loop. Measure document height on resize or with a `ResizeObserver`, and only read `scrollY` on scroll.
* Do not use `backdrop-filter` on fixed elements over the live canvas; the blur is recomputed every frame. Use a solid tint instead.
* Large parallax layers drop their transform when off screen so their compositing layers can be released.

## Accessibility Guidelines

* The CV link must remain a real, semantic `<a>` element with a working `href` and `download` attribute. Do not replace it with a `<button>` plus JavaScript-only download logic.
* All interactive elements (CV link, view toggle, section navigation, project and contact links) must have a visible focus state and must be reachable and operable by keyboard alone.
* Include a skip link to the main content for keyboard and screen reader users.
* Respect `prefers-reduced-motion`. When it is set, camera movement, star motion, celestial rotation, view mode transitions, and scroll behavior must be greatly reduced or removed. The CV download action and all content sections must remain fully functional regardless of motion settings.
* If WebGL is unavailable, the page must still render the full content layer (About, Skills, Projects, Contact, CV) with a static, visually consistent dark background. Never show a blank page, and never let the 3D scene be a requirement for reading the content.
* Text in content panels must keep sufficient contrast against the space background behind it; use a solid tint or the glass panel treatment behind body text rather than placing it directly over unobscured starfield.

## Hidden Capture the Flag

A small, fully static capture the flag lives in `src/ui/Ctf.ts`, for curious visitors:

1. Page source: a base64 comment at the top of `<body>` in `index.html`.
2. Console: `whoami()` prints the next hint, ROT13 encoded.
3. Page: typing the trigger word decrypts the footer wordmark and reveals the flag in a panel above it, with a mailto link built from the contact email.

Rules: it must stay invisible to casual visitors and never interfere with the content, navigation, or keyboard access (the trigger listener ignores modifier keys and form fields). The flag is XOR obfuscated with the trigger word so a plain text search does not reveal it, but it is a puzzle, not a secret: never put real credentials, tokens, or private data in it. Keep the hints in sentence case and free of em dashes like the rest of the copy.

## UI Constraints

* The CV download action remains the primary, most prominent call to action in the hero.
* The content layer (About, Skills, Projects, Contact) may use full viewport project slabs, a single atmospheric statement section, and a spec-sheet style skills table, but the copy itself stays short, factual, and placeholder driven. It is a single page, not a full blog or multi-page site.
* Interactive planet hover and click feedback must stay purely visual (glow, scale, pulse). Do not attach text labels, tooltips, or additional information to it.
* Do not add badges of any kind (build, license, technology, deployment, or status badges), and do not style labels, skills, or metadata as pills, chips, or tags that read as badges.
* Do not add visible copyright text.
* AI attribution is strictly forbidden anywhere in this project: no references to AI tools, AI assistants, or AI generated content in the UI, metadata, documentation, code comments, commit messages, or pull request descriptions. This includes co-author trailers (for example `Co-Authored-By`) naming any AI product or assistant. Never add this attribution, even if a default tooling behavior would otherwise include it.
* Do not use the em dash character anywhere in source code, comments, commit related configuration, or documentation. Use a comma, colon, parenthesis, or period instead.

## Static Hosting

* The application must remain fully static: content stays as static markup, and no backend, database, API route, or runtime server is introduced for hosting.
* GitHub Pages is the chosen host. Deployment uses the official GitHub Actions Pages actions (`configure-pages`, `upload-pages-artifact`, `deploy-pages`) with the workflow build type, and nothing else hosting specific (no redirect rules, no provider configuration files, no custom deploy scripts).
* The generated `dist/` directory must remain a fully self contained static site. In GitHub Actions, `vite.config.ts` derives the asset base from `GITHUB_REPOSITORY` so the project site works from the `/<repository>/` subpath; local development and preview keep serving from `/`.

## CI/CD

* `.github/workflows/ci.yml` is for build and type validation only. It runs on `ubuntu-latest` (GitHub hosted runners, never a self hosted runner), installs dependencies, type checks, builds, and verifies the output of `dist/`. Never add deployment steps, credentials, or hosting specific environment variables to this file.
* `.github/workflows/deploy.yml` deploys to GitHub Pages. It runs on `ubuntu-latest`, is triggered by pushes to `main` and by `workflow_dispatch`, stays in its own workflow file triggered independently of `ci.yml`, and declares only the permissions it needs (`contents: read`, `pages: write`, `id-token: write`). Do not add secrets, API tokens, or deployment steps for any other hosting provider (Cloudflare, Netlify, Vercel, or similar) to any workflow.
* Do not reintroduce self hosted runners or a Docker based deploy (`Dockerfile`, `docker-compose.yml`) for this site; GitHub Actions on GitHub hosted runners publishing to GitHub Pages is the deployment path.

## Asset Guidelines

* The CV file lives at `public/cv.pdf` and is served next to `index.html` in production (at `/portfolio/cv.pdf` on the GitHub Pages project site). Replace this file with the real CV when available.
* The name, tagline, about text, skills list, project entries, and contact links in `index.html` are placeholder content meant to be replaced with the site owner's real information. Do not fabricate specific biographical claims, credentials, achievements, or project details on their behalf; leave clearly marked placeholder text until the real content is supplied.
* Use only open-source fonts (SIL OFL or similar), self-hosted through @fontsource packages. Never load fonts from a CDN or Google Fonts at runtime. Always define system fallback stacks. No stock photography; use procedural visuals.
* Import only the font weights and subsets actually used (latin only) to keep the bundle small.
* Avoid adding large binary assets.

## Code Style

* Use strict TypeScript. Avoid `any` unless strictly necessary.
* Prefer small, focused classes with explicit `dispose()` lifecycle methods for anything that allocates GPU or DOM resources.
* Write comments only when the reasoning is not obvious from the code itself. Do not describe what a line does when the code already makes that clear.
* Do not use the em dash character anywhere in this project.

## Restrictions

* Do not introduce a backend, database, API route, authentication flow, or content management system. Content stays as static markup in `index.html`.
* Do not add badges of any kind.
* Do not add AI attribution or references to any AI product or AI assistant by name, anywhere including commit messages and pull request descriptions (see UI Constraints).
* Do not couple the build or the UI to a specific hosting provider.
* Do not use the em dash character anywhere in the project.
* Preserve the cinematic, restrained visual direction when making changes. The editorial style (giant sentence case display type, small mono metadata, full viewport slabs, hairline tables, lots of empty space) is intended; do not drift into generic card grid templates. Never introduce bright, saturated, or neon colors, or decorative content unrelated to the space environment or the portfolio content.
* Avoid adding dependencies unless they provide clear, specific value that native browser APIs, CSS, or Three.js cannot reasonably provide.
