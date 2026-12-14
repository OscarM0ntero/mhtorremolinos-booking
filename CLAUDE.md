# CLAUDE.md

Guidance for Claude Code and other coding agents working in this repository. The
[README](README.md) explains the product, the booking flow and the architecture; this file covers the
rules that are easy to miss.

## This repository is production

- **Merging into `main` deploys to the live site** (`www.mhtorremolinos.com`), which takes real bookings
  and real card payments. There is no staging environment.
- Work on a branch and open a pull request. Never push straight to `main` unless the owner asks for it.
- Every pull request is built and tested by [`.github/workflows/ci.yml`](.github/workflows/ci.yml). Wait for it to
  pass before proposing a merge.
- After a merge, [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) builds on GitHub and a
  self-hosted runner deploys on the server. If `/api/health` does not report the new release, the deploy
  rolls back to the previous one and the workflow fails. Check the run with
  `gh run list --workflow deploy.yml --limit 3` and, once it is green, `https://www.mhtorremolinos.com/api/health`
  should return `{"status":"ok","release":"<timestamp>-<sha7>"}` with the merged commit.

## Secrets and data

- Never read, print or commit a real `.env`. [`.env.example`](.env.example) lists every variable the server
  reads; add any new one there, with a placeholder value and a comment.
- Never use live Stripe keys, the real SMTP account or the channels' private iCal URLs from a development
  machine. Use Stripe test keys locally.
- Never commit database dumps, customer data or uploaded files (`*.sql` outside `db/`, `/uploads` and
  `.env*` are ignored on purpose).
- This repository is public. Do not add server addresses, hostnames of the homelab, tokens or personal data
  of guests to code, comments, commits or pull requests.

## Database migrations

- Changes to the schema or to stored content go in a new file in [`db/migrations/`](db/migrations), with the
  next number: `017_short_name.sql`, and so on.
- **Never edit, rename or delete a migration that is already on `main`.** The server records the SHA-256 of
  every applied file and reports edited ones. To change something, write a new migration. The pull request
  build fails if an existing migration changes.
- Migrations run **before** the new code starts and are never reverted, so each one must also work with
  the release that is currently live. Add columns and tables in one deploy; drop what is no longer used in
  a later one.
- The deploy takes a database dump before applying pending migrations.

## Working on the code

- `npm ci`, then `npm run build` (the same build CI runs). `npm start` serves the Angular app on port 4200
  and proxies `/api` to a local server on port 4000 (`npm run serve:ssr` after a build).
- `npm test` runs the automated tests (see "Tests" in the README; they need the MariaDB container started
  there). A change to bookings, prices, payments, cancellations, offers, codes or the calendar comes with
  its tests. They do not cover the pages themselves: for a change in the booking form, also run the site
  locally with Stripe test keys and walk through the flow before proposing a merge.
- Tests never use real data, real keys or the values of `.env`.
- Identifiers, Angular component names and database names are in Spanish (`reservas`, `configuracion`,
  `fechas.ts`); keep that. Public page addresses are the exception: they are in English in every language
  (`/book`, `/faq`, `/de/apartment`), and the old Spanish ones redirect (`RUTAS_ANTIGUAS` in `src/server.ts`).
  Code comments, log messages, commit messages and documentation are in English.
- The public site is translated into Spanish, English, German and Norwegian
  ([`src/assets/i18n/`](src/assets/i18n)). Any new visible text needs all four.
- The site is server-side rendered: do not touch `window`, `document` or `localStorage` while rendering
  on the server.
- Background jobs (iCal sync, pending payment reconciliation, calendar upkeep) run inside the Node server;
  see the README before changing their timing.

## Commits and pull requests

- Conventional commits in English, as in the history: `feat(calendar): ...`, `fix(mail): ...`,
  `docs: ...`, `ci: ...`, `chore(deps): ...`.
- Keep the README up to date when behaviour, configuration or migrations change (it lists the latest
  migration).
