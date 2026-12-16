# Vyro – webversion

Dagens træningspas og fuelplan ud fra dine Strava-ture.

## Struktur
- `src/` – appen (HTML, CSS og JavaScript) og `web.js`, der forbinder appen med serveren
- `api/strava/` – Strava-login (`login`, `callback`, `logout`) og data (`data?kind=athlete|zones|activities|power`)
- `api/ai/` – coach (`coach`), løbssøgning med websøgning (`race`) og scanning af etiketter (`scan`). Prompterne ligger på serveren; kræver Strava-login; dagligt loft pr. bruger
- `api/_power.js` – bedste watt over 5 s–60 min ud fra wattdata; browseren analyserer 40 ture pr. besøg og husker resultatet
- `api/_lib.js` – krypteret session-cookie og automatisk fornyelse af Strava-tokens
- `scripts/build.js` – samler appen til `public/`
- `test/` – testpakker

## Kør lokalt
1. Kopiér `.env.example` til `.env` og udfyld `STRAVA_CLIENT_SECRET` og `SESSION_SECRET` (mindst 32 tilfældige tegn).
2. Sæt Strava-appens *Authorization Callback Domain* til `localhost`.
3. `npm run dev` og åbn http://localhost:3000

## Test
`npm test` – kører Strava-login, kraftkurve og AI mod falske Strava- og Claude-servere (ingen rigtige kald, ingen udgifter) og app-testene (kræver Playwright).

## Udgiv på Vercel
1. Importér GitHub-repoet på vercel.com (Framework: Other).
2. Tilføj miljøvariabler: `STRAVA_CLIENT_ID=308443`, `STRAVA_CLIENT_SECRET`, `SESSION_SECRET` og `ANTHROPIC_API_KEY` (fra platform.claude.com → API Keys).
3. Deploy. Ret derefter Strava-appens *Authorization Callback Domain* til Vercel-domænet (fx `vyro.vercel.app`, uden https://).

Client Secret, Session Secret og API-nøglen må aldrig ligge i koden eller i Git.
