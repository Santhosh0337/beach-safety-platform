# Alai · Beach Safety Intelligence Platform

See [master roadmap audit and test instructions](docs/phase-11-master.md) before launching this revision.

An India-wide prototype web platform for beach safety information, for visitors, lifeguards, coastal
authorities and administrators. One platform. Safer beaches across India.

**Not validated for real emergency response.** Nothing in this project should be treated as
authoritative safety information.

## Status

- Phases 1-3 (foundation, authentication and database setup, deployment) are in place.
- The landing page, visitor dashboard (`/tourist`) and authority dashboard (`/dashboard`) share one
  design system (`src/styles/tokens.css`, `src/styles/shared.css`).
- Visitors choose a state or Union Territory and a beach from a central directory. The two original
  Visakhapatnam stations keep their ids; Andhra Pradesh is one supported region among many.
- The map can show a beach-wide model band. Individual sample sections are simulated.
  No surveyed safety-zone inventory is bundled.
- Authenticated requests from the frontend to the API, and the API's connection to MongoDB Atlas
  in production, have not yet been verified end to end.

## Stack

| Area | Technology |
|---|---|
| Frontend | React, TypeScript, Vite (hosted on Vercel) |
| API | Express on Node.js (hosted on Render) |
| Authentication | Clerk |
| Database | MongoDB Atlas |

- Frontend: https://beach-safety-platform.vercel.app
- API health check: https://beach-safety-platform.onrender.com/api/health

## Requirements

- Node.js 24.x, npm 11+

## Setup

```powershell
npm install
npm run dev
```

Before running the app, create a `.env` file from `.env.example` and fill in your own values (see
below), then open http://localhost:5173.

The frontend calls the API at `VITE_API_BASE_URL`. The dev server also serves the handlers in `api/`
at `/api/<name>` through a development-only bridge in `vite.config.ts`; it is not used in production.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Typecheck and build the frontend for production |
| `npm run build:render` | Bundle the Express API into `dist-server/` |
| `npm run start:render` | Run the bundled API server |
| `npm run typecheck` | TypeScript check only |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (Vitest) |

## Environment variables

Copy `.env.example` to `.env`. Never commit `.env`. The repository is public, so every committed
file must be safe for anyone to read.

- **Browser-safe (`VITE_` prefix):** `VITE_CLERK_PUBLISHABLE_KEY`, `VITE_API_BASE_URL`. These are
  bundled into the frontend. Never put secrets in a `VITE_` variable.
- **Server-only:** `CLERK_SECRET_KEY`, `MONGODB_URI`, `MONGODB_DB_NAME`, `ADMIN_CLERK_USER_IDS`.
  These belong in your local `.env` and in the Render service settings only.

## Live marine conditions

`GET /api/marine?beachId=rushikonda|rk-beach` returns modelled wave height, wave period and sea-surface
temperature from the Open-Meteo Marine API. These are **model forecasts, not sensor observations**, and
not a safety assessment. The server reuses a stored `marine_observations` record for 10 minutes, otherwise
calls the provider (10 s timeout) and stores the result. If the provider fails it returns the last stored
record flagged `fallback` (and `stale` after 3 h of model age), or HTTP 503 with no values. Missing fields
stay `null`. Optional `CORS_ALLOWED_ORIGINS` (comma separated) allows extra browser origins.

`vercel.json` rewrites non-API paths to `index.html` so `/dashboard` works on direct visits.

## India-wide beach directory, zones and map

The beach registry (`shared/geo/beaches.ts`) is the single source of truth for beach identity and
location. The visitor page, the authority dashboard, `GET /api/marine` and `/api/reports` all use it.
All 28 states and 8 Union Territories can be selected (`shared/geo/states.ts`). Regions with no
registered beach, including inland ones, show an honest empty state.

**Directory coverage is not data coverage.** A beach in the directory has a name and a reference
point, not verified hazards, advisories, facilities or safety zones. Only three reference points are
marked `verified`; the rest are `approximate` (about a kilometre) and must be checked against an
authoritative gazetteer before operational use. The directory is an initial list, not a catalogue of
every beach in India.

`GET /api/marine?beachId=<id>` serves any registered beach flagged `marineDataSupported`. Records are
cached and stored per beach id. A forecast is refused (reported as unavailable) when the provider returns
no usable value or a model grid point more than 50 km from the beach; no other beach's forecast is ever
substituted. Values are modelled forecasts, not sensor observations.

Safety zones use one shared record type (`shared/geo/zones.ts`) for both maps. Green is shown only for
a verified or authority classification with a stated reason and update time; unknown stays gray;
simulated zones are always labelled SIMULATED, are never green, and appear only in demonstration mode.
The prototype risk engine still applies one generic wave-height rule to every beach. It is not
validated for any particular beach and is not an official assessment.

No regional permissions are enforced: choosing a region in the authority dashboard filters what is shown
and does not grant or restrict access.

## Beach map and safety zones

Both dashboards share one satellite-based Leaflet map (`src/features/map/`) and one zone model
(`shared/geo/`). Demonstration mode draws four clearly labelled SIMULATED sections (A to D) along the
shoreline. Live mode draws one beach-wide indicator from the real marine forecast, because the forecast has
no detail within a beach. Zone outlines are **illustrative and not surveyed** unless they are replaced with
mapped coastline data (`npx tsx scripts/fetch-shorelines.ts`) and, for authority-confirmed boundaries, with
verified zone records. See [docs/map-geometry.md](docs/map-geometry.md) for sources, accuracy, tile-provider
terms and the optional `VITE_SATELLITE_TILE_URL` setting.
