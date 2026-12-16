# Yarn workspaces monorepo with ApiUtilsCli as its only app

Convert the single package into a minimal Yarn 4 workspaces monorepo whose only application for now is `apps/api-utils-cli` (`ApiUtilsCli`), because a documentation site app is planned for later and restructuring a flat repo then would be disruptive; native Yarn workspaces are enough for one app. Rejected: staying a single renamed package (same future disruption), migrating to pnpm (lockfile churn for no present benefit), and adding Turborepo/Nx (no second app to orchestrate or cache yet).

Consequences:

- The root is a private workspace root delegating its scripts to `api-utils-cli`; the app owns its dependencies, `tsconfig`s, Vitest config, `src/`, and `test/`, and the `tsc` → `dist/` build from ADR 0001 is unchanged. No `packages/` are created until a second consumer exists.
- The app folder is the canonical working directory: `.env` and relative `--body-file`/`--report-file` paths resolve under `apps/api-utils-cli/`, so a direct `node apps/api-utils-cli/dist/index.js` invocation from the repo root no longer finds the root-relative `.env`.
- Root commands are invoked without the `--` separator (e.g. `yarn run cli --env US …`): Yarn 4.18 double-forwards arguments placed after `--` into the nested `yarn workspace … run`, which the CLI then rejects as duplicated positional arguments.
- The root-base tsconfig / root Vite anticipated in ADR 0001 is deferred: a future documentation app will bring its own configuration, and shared-root tooling can be revisited when it exists.
