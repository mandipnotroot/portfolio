# Project Instructions

## Overview

This project is a cinematic, space themed personal portfolio website for a cybersecurity student. It is a static application built with TypeScript, Three.js, and Vite. A full viewport Three.js scene (experienced from a moving point of view, with an optional third person spaceship view) sits as a fixed backdrop behind a normal, scrollable content layer: About, Skills, Projects, and Contact, in addition to the CV download action. The visual scene is the atmosphere; the content sections are what a visitor, such as a recruiter, actually reads.

## Architecture

The application has three layers:

1. A Three.js scene layer under `src/scene/` that renders a deep space environment: layered traveling stars, a field of randomly generated planets drifting past, a background galaxy, atmospheric glow, cinematic lighting, and a first person or third person camera with an optional procedural spaceship.
2. A thin UI layer under `src/ui/` that wires the CV download link and the first person and third person view toggle to the scene, with subtle, purely cosmetic feedback (pointer glow, hover and click feedback on planets).
3. A static content layer, written directly in `index.html` and styled in `src/styles.css`: a hero (name, tagline, CV action), an in-page section navigation bar, and About, Skills, Projects, and Contact sections. This layer works fully without JavaScript and without WebGL; the 3D scene is progressive enhancement behind it.

`src/main.ts` wires the scene and UI together, performs WebGL feature detection, and mounts the scene onto the canvas defined in `index.html`. The canvas is fixed behind the document; the content layer scrolls normally above it.

## Technology

* TypeScript (strict mode)
* Three.js
* Vite
* Native ES modules
* Modern CSS (custom properties, `100dvh`, `backdrop-filter`, fixed background with scrolling content)
* GitHub Actions for CI

No UI framework, animation library, component library, CSS framework, or state management library is used. Keep it that way unless there is a strong, specific reason to introduce a new dependency.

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
* Camera transitions between first person and third person view must blend smoothly over time rather than snapping, and must respect `prefers-reduced-motion` by snapping instantly instead of animating.
* Prefer procedural geometry, materials, and shaders over imported textures or stock imagery.
* Keep the overall palette restrained: individual planets may vary in hue, but avoid neon, oversaturated, or cartoonish colors.
* Every class that allocates GPU resources (geometries, materials, render targets) must expose a `dispose()` method and must be disposed when the scene tears down.
* Do not allocate new objects (vectors, arrays, geometries) inside the animation loop. Reuse instances created at setup time.

## Performance Guidelines

* Cap the renderer pixel ratio, for example `Math.min(window.devicePixelRatio, 2)`, with a lower cap on small screens.
* Reduce particle counts and geometry segment counts on narrow viewports.
* Use delta time from a single shared clock for all animation, not frame counters.
* Avoid expensive per-frame work such as re-creating geometries, re-compiling shaders, or reading layout properties in the render loop.
* Any pointer or touch driven interaction that could fire at a high event rate (hover raycasting, drag based camera orbit) must be capped to run at most once per rendered frame, not once per raw input event.
* Pause the render loop entirely when the page is hidden (`visibilitychange`), and resume it when visible again.

## Accessibility Guidelines

* The CV link must remain a real, semantic `<a>` element with a working `href` and `download` attribute. Do not replace it with a `<button>` plus JavaScript-only download logic.
* All interactive elements (CV link, view toggle, section navigation, project and contact links) must have a visible focus state and must be reachable and operable by keyboard alone.
* Include a skip link to the main content for keyboard and screen reader users.
* Respect `prefers-reduced-motion`. When it is set, camera movement, star motion, celestial rotation, view mode transitions, and scroll behavior must be greatly reduced or removed. The CV download action and all content sections must remain fully functional regardless of motion settings.
* If WebGL is unavailable, the page must still render the full content layer (About, Skills, Projects, Contact, CV) with a static, visually consistent dark background. Never show a blank page, and never let the 3D scene be a requirement for reading the content.
* Text in content panels must keep sufficient contrast against the space background behind it; use the existing glass panel treatment rather than placing text directly over unobscured starfield.

## UI Constraints

* The CV download action remains the primary, most prominent call to action in the hero.
* The content layer (About, Skills, Projects, Contact) is intentionally minimal: short, factual sections, not a full blog or multi-page site.
* Interactive planet hover and click feedback must stay purely visual (glow, scale, pulse). Do not attach text labels, tooltips, or additional information to it.
* Do not add badges of any kind (build, license, technology, deployment, or status badges).
* Do not add visible copyright text.
* AI attribution is strictly forbidden anywhere in this project: no references to AI tools, AI assistants, or AI generated content in the UI, metadata, documentation, code comments, commit messages, or pull request descriptions. This includes co-author trailers (for example `Co-Authored-By`) naming any AI product or assistant. Never add this attribution, even if a default tooling behavior would otherwise include it.
* Do not use the em dash character anywhere in source code, comments, commit related configuration, or documentation. Use a comma, colon, parenthesis, or period instead.

## Static Hosting

* The application must remain fully static and must not depend on any particular hosting provider.
* Do not add configuration files, redirect rules, or deployment scripts specific to a single host (for example Cloudflare, Netlify, Vercel, or GitHub Pages).
* The generated `dist/` directory must be deployable as is to any static file host.

## CI/CD

* `.github/workflows/ci.yml` is for build and type validation only. It installs dependencies, type checks, builds, and verifies the output of `dist/`. Never add deployment steps, third party hosting provider credentials, or hosting specific environment variables to this file.
* `.github/workflows/deploy.yml` may run continuous deployment to infrastructure the project owner directly controls (a self-hosted GitHub Actions runner building and running the Docker Compose stack in place). This is self-hosting, not coupling to a third party hosting provider, and must stay in its own workflow file, triggered independently of `ci.yml`.
* Do not add credentials, API tokens, or deployment steps for any third party SaaS hosting provider (Cloudflare, Netlify, Vercel, GitHub Pages, or similar) to any workflow.

## Asset Guidelines

* The CV file lives at `public/cv.pdf` and is served at `/cv.pdf` in production. Replace this file with the real CV when available.
* The name, tagline, about text, skills list, project entries, and contact links in `index.html` are placeholder content meant to be replaced with the site owner's real information. Do not fabricate specific biographical claims, credentials, achievements, or project details on their behalf; leave clearly marked placeholder text until the real content is supplied.
* Avoid adding large binary assets, stock photography, or external fonts. Prefer system fonts and procedural visuals.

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
* Preserve the cinematic, minimal, restrained visual direction of the scene when making changes. Do not introduce bright, saturated colors, generic template layouts, or decorative content unrelated to the space environment or the portfolio content.
* Avoid adding dependencies unless they provide clear, specific value that native browser APIs, CSS, or Three.js cannot reasonably provide.
