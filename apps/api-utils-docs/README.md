# api-utils-docs

Documentation site for **ApiUtilsCli** (`apps/api-utils-cli`), built with
Astro + Starlight and deployed to GitHub Pages at
<https://ariscs.github.io/api-utils> (`site`/`base` in `astro.config.mjs`).

This is a Yarn 4 workspaces member (`apps/*` in the root `package.json`); there
is no lockfile in this directory — the root `yarn.lock` covers it. Do not run
npm/pnpm/bun here.

## Commands

Run from the repo root:

| Command              | Action                                                      |
| :------------------- | :---------------------------------------------------------- |
| `yarn install`       | Install all workspace dependencies (from repo root)         |
| `yarn start:docs`    | Start the Astro dev server (usually `http://localhost:4321`) |
| `yarn build:docs`    | Build the production site to `./dist/`                      |

Or from this directory (`apps/api-utils-docs`):

| Command        | Action                                            |
| :------------- | :------------------------------------------------ |
| `yarn dev`     | Start the Astro dev server                        |
| `yarn build`   | Build the production site to `./dist/`            |
| `yarn preview` | Preview the production build locally              |
| `yarn astro`   | Run Astro CLI commands (e.g. `yarn astro check`)  |

Per this app's `AGENTS.md`, background dev mode is also available:
`astro dev --background`, managed with `astro dev stop|status|logs`.

## Project structure

```text
.
├── astro.config.mjs          # site/base, Starlight title/sidebar/social
├── public/
│   └── favicon.svg
└── src/
    └── content/
        └── docs/
            ├── index.mdx                 # splash landing page
            ├── start-here/               # getting-started, configuration
            ├── guides/                   # one page per Method
            ├── reference/                # CLI flags, match mappings,
            │                             # output/errors, how it works
            └── concepts/                 # glossary, troubleshooting
```

Starlight routes each `.md`/`.mdx` file under `src/content/docs/` by path;
the sidebar in `astro.config.mjs` lists pages explicitly by slug — add new
pages there too.

## Content rules

- Document the **code's actual behavior** (`apps/api-utils-cli/src`), including
  quirks — known limitations are collected in
  `src/content/docs/concepts/troubleshooting.md`. If code and docs disagree,
  the code is the one to re-check (and then fix the docs, or file the fix).
- Use the domain language from the repo-root `GLOSSARY.md` (**Method**,
  **Environment**, **Configuration**, **Header**, **Detail**,
  **Match mapping**, **Header reference field**, **Miss report**). The
  glossary page in `concepts/` mirrors the root file; edit the root first.
- Examples use fictional placeholders only
  (`https://your-ca-base-url.example.invalid`, `KEY=your-api-key`). Never
  commit real base URLs or keys.
- Internal links are relative (no leading `/`) so they resolve correctly
  under the GitHub Pages `base: 'api-utils'` path. They are **URL-relative**
  to the rendered page (a page at `section/page/` links to a sibling section
  with `../../other-section/page/` and to a same-section page with
  `../sibling/`); Astro does not rewrite Markdown relative links. Verify
  with `yarn build:docs` and a link check over the generated `dist/` HTML.
