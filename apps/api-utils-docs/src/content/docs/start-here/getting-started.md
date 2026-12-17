---
title: Getting started
description: Install ApiUtilsCli, configure .env, build, and make your first authenticated call.
---

ApiUtilsCli lives in the monorepo at `apps/api-utils-cli`. This page takes you
from a fresh clone to a successful first call.

## Prerequisites

- **Node.js 24** — see `.nvmrc` at the repo root. (Effect v4 requires Node ≥ 22.19.)
- **Yarn 4.18.0** — the repo pins it via `"packageManager": "yarn@4.18.0"` in
  the root `package.json`, with a single root `yarn.lock` covering the
  `apps/*` workspaces. Do not use npm/pnpm/bun in this repo.

## Install

From the repo root:

```bash
yarn install
```

## Configure

ApiUtilsCli reads a `.env` file from the **current working directory** (see
[Configuration](../configuration/)). Copy the placeholder example and fill in
your real values:

```bash
cp apps/api-utils-cli/.env.example apps/api-utils-cli/.env
```

At minimum you need the base URL for the **Environment** you will run against
(`CA`, `US`, or `EU`) and `KEY`. The real `.env` is gitignored — never commit it.

## Build and run

The root `package.json` delegates to the `api-utils-cli` workspace:

| Command (repo root) | What it does |
| :-- | :-- |
| `yarn build:cli` | Type-checks and compiles `apps/api-utils-cli/src` to `apps/api-utils-cli/dist` (`tsc -p tsconfig.json`) |
| `yarn start:cli` | Runs the already-built CLI: `node dist/index.js` |
| `yarn cli` | Builds, then runs (`yarn run build && yarn run start`) |
| `yarn wizard` | Builds, then runs with `--wizard` (interactive wizard mode) |
| `yarn test` | Runs the Vitest suite |
| `yarn typecheck` | Type-checks sources and tests without emitting |

The same scripts exist inside `apps/api-utils-cli` (`yarn build`, `yarn start`,
`yarn cli`, `yarn wizard`, `yarn test`, `yarn typecheck`). Note that the root
has **no** plain `yarn build` / `yarn start` — use the `:cli` suffixed names
from the root.

:::caution[Working directory matters]
`.env` is resolved relative to the current working directory. Running via
`yarn cli` / `yarn wizard` executes inside `apps/api-utils-cli`, so it finds
`apps/api-utils-cli/.env`. Running `node apps/api-utils-cli/dist/index.js`
from the repo root looks for `.env` in the repo root instead.
:::

## Your first call

With flags, everything is supplied up front:

```bash
yarn cli -- --env CA --method GET --endpoint your-endpoint
```

`--endpoint` is the sub-endpoint appended after the API path, so the request
goes to `{CA base URL}/api/your-endpoint` (with the default `API=api`). You
should see authentication succeed, then a report like:

```text
🔐  Authenticating against https://your-ca-base-url.example.invalid...
✅ Auth successful.

📥 Fetching https://your-ca-base-url.example.invalid/api/your-endpoint...

📥 GET https://your-ca-base-url.example.invalid/api/your-endpoint
Status: 200
[ ...response body... ]
```

Omit any flag and ApiUtilsCli prompts for it instead — `--env` and `--method`
become selection lists, `--endpoint` a typed prompt. Every flag is optional;
see the [CLI flags reference](../../reference/cli/) for the full list.

## Wizard mode

```bash
yarn wizard
```

`--wizard` is a built-in of the underlying Effect CLI framework, not an
ApiUtilsCli flag. It walks you through the same options interactively. Either
way you end up running the same single command with the same six **Methods**;
the [guides](../../guides/get/) describe what each one does after the prompts.

## Next steps

- [Configuration](../configuration/) — `.env` keys, defaults, and precedence
- [GET — Retrieve data](../../guides/get/) — the Method you just ran, in detail
- [CLI flags](../../reference/cli/) — every flag and built-in
