# MH Torremolinos — Direct Booking Platform

A production booking platform for a holiday apartment in Torremolinos (Málaga, Spain). Guests book and
pay online without intermediaries, availability stays in sync with Booking.com and Airbnb, and the owners
run the whole business from their own back office.

**Live site:** [mhtorremolinos.com](https://mhtorremolinos.com)

![Angular](https://img.shields.io/badge/Angular-22%20SSR-DD0031?logo=angular&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB-11.8-003545?logo=mariadb&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-Checkout-635BFF?logo=stripe&logoColor=white)

---

## Highlights

- **Instant booking paid by card through Stripe Checkout.** The server recalculates the price and
  re-checks availability; the amount is never taken from the browser. A webhook confirms the booking,
  and a reconciliation job recovers payments whose webhook was lost.
- **Channel sync with Booking.com and Airbnb** via iCal in both directions, with collision detection
  that never overwrites a day already sold on the website.
- **No guest accounts.** Each booking gets a private link (`/booking/<token>`) to review it and, if the
  rate allows, cancel it and be refunded automatically.
- **Two rates per stay**: refundable (minus a disclosed cancellation fee) and a cheaper non-refundable one.
- **Back office** for the calendar and prices, bookings, users, texts, images, reviews and settings.
- **Server-side rendering** in four languages (Spanish, English, German, Norwegian), each at its own
  address (`/apartment`, `/en/apartment`, `/de/…`, `/no/…`) with `hreflang`, and translations read
  from disk during SSR. Page addresses are in English in every language; the Spanish ones used until
  December 2026 (`/reservar`, `/reserva/<token>`…) answer with a 301 to the new address.
- **Transactional emails** in the guest's language, sharing a single HTML template, with a plain-text
  version and every guest-typed value escaped. The booking emails are built in one place
  (`src/api/utils/correosReserva.ts`); the confirmation carries the price breakdown, the exact
  cancellation deadline, the address and the stay as a calendar file (`.ics`). The contact form sends
  the visitor an acknowledgement.
- **Two-step password recovery** for the panel: the request only emails a one-hour link, tied to the
  current password; the temporary password is generated when the mailbox owner confirms.
- **Privacy by design**: Google Analytics loads only after consent, and card details never reach the server.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Angular 22 with SSR (`@angular/ssr`), Angular Material, PrimeNG, ngx-translate |
| Backend | Node.js 24, Express 4 (same process as the SSR server) |
| Database | MariaDB 11.8 (`mysql2`) |
| Payments | Stripe Checkout + webhooks + refunds |
| Channel sync | iCal import (`node-ical`) and export |
| Email | Nodemailer over SMTP |
| Images | ImageMagick for WebP thumbnails and resized copies |
| Anti-spam | Google reCAPTCHA |

## Architecture

```mermaid
flowchart LR
  guest([Guest / Admin browser]) -->|HTTPS| edge[Cloudflare]
  stripe([Stripe]) -->|webhook| edge
  channels([Booking.com / Airbnb]) -->|poll iCal feed| edge
  edge -->|Tunnel| app

  subgraph server [Linux container]
    app[Node.js: Express API + Angular SSR] --> db[(MariaDB)]
    app --> uploads[/uploads/]
  end

  app -->|Checkout, refunds| stripe
  app -->|import iCal| channels
  app -->|SMTP| mail([Mail server])
```

A single Node process serves the API (`/api/*`), the uploaded images (`/uploads`), the static browser
bundle and the server-rendered pages. It also runs the background jobs described below.

The public pages do not show the uploaded originals (phone photos of 4–8 MB). They ask for
`/uploads/w/<width>/<file>` through `srcset`, and the server answers with a WebP copy of that width
(400, 800, 1200, 1600 or 2400 px), made with ImageMagick the first time it is requested and kept in
`uploads/variantes/`. Deleting a photo from the admin deletes its copies too. `IMAGEMAGICK_BIN` sets the
ImageMagick command (`convert` by default; `magick` for ImageMagick 7).

Each public route names its page in `data: { seo: ... }` (`web-routing.module.ts`), and `SeoService`
sets the title, description, canonical URL and social-preview tags from the `SEO` texts of the
translation files, on the server and on every navigation or language change. The login, admin and
`/booking/<token>` pages are `noindex` and have no canonical URL, and unknown addresses answer with a real
404. The server also answers `/robots.txt` and `/sitemap.xml` itself, built from `BASE_URL`; a new public
page has to be added to `PAGINAS_PUBLICAS` in `src/server.ts` to appear in the sitemap.

The language is part of the address: Spanish has no prefix and the others go under `/en`, `/de` and
`/no` (`src/app/idiomas.ts`, shared by the app and the server). A matcher in `app-routing.module.ts`
consumes the prefix and the layout applies it, so every page is rendered on the server in its language.
On a Spanish address the server sends a visitor to the same page in their language when the `idioma`
cookie (set by the language selector) or the browser's `Accept-Language` asks for English, German or
Norwegian; crawlers are never redirected. Links in e-mails and the pages Stripe returns to use the
guest's language. Absolute links inside the app go through `IdiomaService.ruta()`.

## Project structure

```
src/
  server.ts            Express app: API routes, static files, SSR handler, background jobs
  api/                 REST endpoints (bookings, Stripe, iCal, content, images, users...)
  api/utils/           Email templates and texts, calendar maintenance, image tools
  icalSync.ts          Booking.com / Airbnb calendar import
  app/                 Angular application (public site + lazy-loaded admin module)
  assets/i18n/         Translations (es, en, de, no)
db/migrations/         Ordered SQL migrations
deploy/                Server-side deploy and migration scripts
tests/                 Unit and API tests
.github/workflows/     Build and deploy pipeline
.env.example           Every environment variable the server reads
```

## Getting started

Requirements: Node.js 22 or later, MariaDB (or MySQL 8), and ImageMagick for thumbnails.

```bash
npm ci
cp .env.example .env        # fill in the database, SMTP, Stripe and reCAPTCHA settings
npm run build               # production build into dist/mhtorremolinos-booking
npm run serve:ssr           # http://localhost:4000
```

During frontend development, `npm start` runs `ng serve` on port 4200 and proxies `/api` and `/uploads`
to a server running on port 4000 (`proxy.conf.json`).

## Tests

```bash
docker run -d --rm --name mht-test-db -p 127.0.0.1:3307:3306 -e MARIADB_ROOT_PASSWORD=test mariadb:10.11
npm test                    # everything
npm run test:unit           # only the rules, no database needed
```

- [`tests/unit/`](tests/unit) checks the rules on their own: prices, VAT, discount codes, cancellation
  deadlines, calendar dates and the emails to the guest.
- [`tests/api/`](tests/api) sends requests to the real Express routes with a throwaway MariaDB behind them:
  bookings, payments, cancellations and refunds, discount codes, custom offers, and the calendar that
  Booking.com and Airbnb read. The database is created from scratch with every migration, so a broken
  migration fails here first.

Stripe, the mail and reCAPTCHA are simulated, and the test settings are fixed in `vitest.config.mts`: the
tests never use the values of `.env` nor touch any database other than `mhtorremolinos_test`. Set
`TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_USER` and `TEST_DB_PASSWORD` to use another MariaDB server.

## Booking flow

1. The guest picks dates in the calendar, which is always open on the booking page and starts on the
   first month with a free day. Unavailable days, and gaps shorter than the configured
   minimum stay, cannot be selected. The first bookable check-in is **tomorrow** (Spanish time); the
   server enforces it on every booking with `primerDiaReservable()` (`src/api/utils/fechas.ts`).
2. They choose a rate (refundable or non-refundable), fill in their details and accept the booking
   terms, all on one page next to a summary with the price. The pay button stays enabled and, if
   something is missing, lists it with a link to each field.
3. The server **recalculates the price and re-checks availability**, creates the booking as `Pendiente`
   and redirects to Stripe Checkout. Only card payments are offered, so the charge is authorised
   immediately; deferred methods such as Klarna or SEPA direct debit are deliberately not accepted.
4. Stripe notifies the webhook when the payment succeeds. The server checks the dates are *still* free,
   marks them as booked, confirms the booking and sends the emails. If another guest took the dates
   while the payment was in progress, the charge is **refunded automatically** and both parties are told.
5. Days are **not** blocked while a booking is `Pendiente`, so an abandoned checkout never locks the
   calendar. Unfinished payments are cleaned up when the Stripe session expires.

### Cancellations and the cancellation fee

Cancelling a refundable booking retains a configurable percentage of the price (`comision_cancelacion`).
It is presented to the guest as what it legally is, a **cancellation fee**, and never as a pass-through of
the card-processing cost, which could be read as a payment surcharge (prohibited for EEA consumer cards by
PSD2 art. 62(4), transposed in Spain by art. 64.3 of RDL 19/2018).

- The percentage in force is **copied onto each booking**, so changing the setting never alters bookings
  already made.
- The exact amount is shown **on the final summary, right above the pay button**, before the contract is
  concluded.
- A genuinely cheaper non-refundable rate remains available, so the guest has a real choice.
- The fee Stripe actually charged is stored too (`comision_stripe`) so the retained percentage can be
  checked against the real cost.

An administrator can cancel from the panel in two ways: **at the guest's request** (the booking's fee
is withheld, as in the terms) or **by the owner** (double booking, damage…: full refund and an apology
email, as section 5 of the terms promises).

Each booking has a short public code (`MH-7K3P9Q`, migration `018_codigo_reserva.sql`) that guests see
in the emails and on their private page; the numeric `id_reserva` stays internal, since it would reveal
how many bookings the site takes. The private page also offers "add to calendar"
(`/api/reservas/token/:token/calendario.ics`) and a "request a change" email with the code filled in:
changes are agreed by email because they may mean charging or refunding a difference.

Emails sent after something has already happened (payment confirmed, refund made) never turn a failed
send into an error for that action: the failure is logged and, for a confirmation, the administrators'
email says so, so it can be resent from the panel.

Prices in the calendar are final, VAT included. Since 1 December 2026 (Real Decreto-ley 29/2026) stays of up
to 30 nights in a dwelling that is not the owner's home pay the reduced 10 % VAT; longer stays without hotel
services stay exempt. The rate is a setting (`iva_porcentaje`), each booking copies the rate it was made with
(`reservas.iva_pct`), and the summary, the emails and the private page show the VAT it contains. Bookings made
before the rate was recorded show no VAT line.

Each booking records when the guest accepted the terms (`condiciones_aceptadas`) and the wording they read:
sections 4 and 6 of the legal page, in their language, are stored once per version in `condiciones_versiones`
(identified by their SHA-256) and the booking points to it (`id_condiciones_version`, migration 022). Editing the
terms later never changes what a past booking accepted; the panel shows it with "ver texto". Bookings made before
this change have no stored wording.

Discount codes (`/admin/codigos`, migration `020_codigos_descuento.sql`) take a percentage or a fixed amount off
the accommodation, never off the pet supplement. Every code works with the non-refundable rate, where it comes off
after that rate's discount; the flexible rate only takes the codes marked for it (`valido_cancelable`, migration
`025_codigos_tarifa_cancelable.sql`). A code can be limited by the days it can be used,
the nights the stay must fall within, a minimum stay and a number of uses (cancelled bookings give their use back).
The form checks a code with `POST /api/codigos/validar` (15 wrong codes per IP every 2 minutes); the booking checks it again inside a
transaction that locks the code, and copies the code and the euros it took off (`reservas.codigo_descuento`,
`descuento_codigo`). The panel lists the uses, the euros booked and the euros discounted per code.

Stays of up to `max_noches` (60 by default) can be booked online; longer ones are sent to the contact page,
because beyond two months in a row a stay is no longer a tourist one (Decreto 28/2016 of Andalusia) but a
seasonal let under the LAU, with its own contract and deposit. Stays longer than `max_noches_cancelable` (30 by
default) are only offered with the non-refundable rate, and the server refuses the flexible one; stays of more
than 30 nights carry no VAT.

Custom offers (`/admin/ofertas`, migration `024_ofertas.sql`) cover what the form does not: a closed price for
some dates, for one guest (a long stay, or a price agreed by email). The panel sets the dates, the total, whether a
pet can come and for how much (one price for the whole stay, `reservas.importe_mascota`), the rate, the offer's
own conditions and how many days it lasts, and emails the private link `/offer/<token>` or copies it. While an
offer is pending its days are closed with `disponibilidad.id_oferta` set, so the website and the channels (through
the iCal export) stop selling them. The guest fills in their details and pays by card through Stripe Checkout;
the payment webhook takes the held days, confirms the booking (`reservas.id_oferta`) and marks the offer as paid.
An expired or withdrawn offer reopens only the days it still holds, and a payment for one is refunded.

## Background jobs

They run inside the Node server, independently of incoming requests:

| Job | Interval | Purpose |
|---|---|---|
| `sincronizarIcal` | 15 min | Imports the Booking.com and Airbnb calendars. A channel's old blocks are only released once its new calendar has been downloaded and parsed |
| `caducarOfertas` | 15 min | Expires custom offers past their date and reopens their days, unless the guest opened a payment in the last 35 minutes |
| `reconciliarReservasPendientes` | 15 min | Asks Stripe about bookings still pending: confirms the ones actually paid (recovering lost webhooks) and cancels the ones whose checkout expired |
| `asegurarCalendario` | 6 h | Makes sure every day exists up to 12 months ahead, filling any gap left while the server was stopped |
| `mantenerCalendario` | 1 h | Marks confirmed bookings as `Finalizada` once their check-out day arrives, and closes days that can no longer be booked (it replaced the database events, dropped in `016_drop_eventos.sql`) |

## iCal feeds

| Endpoint | Contents |
|---|---|
| `/api/ical/export` | Confirmed bookings **and** days closed manually by an administrator |
| `/api/ical/export/reservas` | Confirmed bookings only |

Both are public so Booking.com and Airbnb can poll them. Event UIDs are an irreversible hash of the
booking id and the server secret: the private access token is **never** published, since it would let
anyone read and cancel the booking.

## Configuration

All settings come from environment variables; [`.env.example`](.env.example) lists every one of them.
Secrets (database, SMTP, Stripe, reCAPTCHA, the JWT secret and the private iCal export URLs of the
channels) live only in the server's `.env`, never in the repository or in the browser bundle.

The Stripe webhook must be registered at `<BASE_URL>/api/stripe/webhook`, subscribed to
`checkout.session.completed` **and** `checkout.session.expired`.

Business settings are stored in the `configuracion` table and edited from `/admin/configuracion`: base
nightly price, minimum stay, pet surcharge, non-refundable discount, cancellation window and fee, and
check-in/check-out times. Only the keys the public site needs are readable without authentication.

### Privacy and consent

Google Analytics is **not** in `index.html`: `ConsentimientoService` injects it at runtime only after the
visitor accepts the cookie notice, and rejecting deletes any `_ga` cookies already set. Accept and Reject
have equal prominence and cost one click each, as the Spanish DPA requires, and the notice never blocks
browsing. reCAPTCHA protects the booking, contact and login forms and is treated as strictly necessary.
The "Cookie settings" link in the footer clears the stored choice so the notice appears again, which makes
withdrawing consent as easy as giving it.

`AnaliticaService` decides what Analytics gets. It never runs on `/booking/<token>` and `/offer/<token>`,
because gtag.js reads the address by itself and the token is all it takes to open a booking: there it is not
loaded, and if it already was, it stays off until the next page load. A booking paid from `/book` sends one
`purchase` event with the amount and a random identifier, nothing about the guest; custom offers are not
counted.

Fonts (Roboto, Material Icons and Material Symbols) are bundled
from npm packages and served by the site, so no page asks Google Fonts for anything before consent.

## Database migrations

Schema and content changes live in [`db/migrations/`](db/migrations) as SQL files with an ordered numeric
prefix (`001_tarifa.sql` … `026_texto_portada.sql`); new changes get the next number. Customer data and
database dumps are never committed.

[`deploy/migrate.sh`](deploy/migrate.sh) applies them: it records every file it runs in a
`schema_migrations` table (with its SHA-256), so each migration runs exactly once per database and a file
edited after being applied is reported. A database restored from a dump is first marked as up to date
with `migrate.sh db/migrations baseline <NNN>`.

Deploys apply migrations **before** the new code starts and never revert them, so a migration must work
with the previous release too: add columns and tables in one deploy, and remove what is no longer used
in a later one.

## Deployment

The site is self-hosted in an unprivileged Debian LXC container on a Proxmox VE homelab, where Node.js
and MariaDB run side by side. The container's firewall blocks the local network, and Cloudflare Tunnel
publishes the site without opening any port on the router.

Pull requests are built and tested by [`.github/workflows/ci.yml`](.github/workflows/ci.yml) on GitHub-hosted runners
only, which also fails if an existing migration was edited. They never reach the server.

Every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):

1. **Build** on a GitHub-hosted runner: `npm ci`, `npm run build`, and a bundle with the build, the
   migrations and the deploy scripts.
2. **Deploy** on a self-hosted runner inside the container, as an unprivileged user that may only restart
   the site's service. [`deploy/deploy.sh`](deploy/deploy.sh):
   - copies the build into `releases/<timestamp>-<commit>/`;
   - if migrations are pending, dumps the database and applies them;
   - switches the `current` symlink and restarts the systemd service;
   - waits for `/api/health` to report the **new** release with a working database connection, and for
     the home page to render;
   - otherwise switches back to the previous release and fails the workflow.

The server keeps the last five releases. `.env` and `uploads/` live outside them and survive every deploy.

## About

I built this platform end to end for my family's holiday apartment: design, frontend, backend, payments,
channel integration and hosting. It started as my final degree project, graded 10/10, and has kept growing
since as the apartment's real booking system.

**Oscar Montero** · [oscarmh02@gmail.com](mailto:oscarmh02@gmail.com)
