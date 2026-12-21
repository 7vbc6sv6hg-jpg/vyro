# VeloFeed – webversion

Dagens træningspas og fuelplan ud fra dine Strava-ture.

## Struktur
- `src/` – appen (HTML, CSS og JavaScript) og `web.js`, der forbinder appen med serveren
- `api/strava/` – Strava-login (`login`, `callback`, `logout`) og data (`data?kind=athlete|zones|activities|power`)
- `api/ai/` – coach (`coach`), løbssøgning med websøgning (`race`) og scanning af etiketter (`scan`). Prompterne ligger på serveren; kræver Strava-login; dagligt loft pr. bruger
- `api/_power.js` – bedste watt over 5 s–60 min ud fra wattdata; browseren analyserer 40 ture pr. besøg og husker resultatet
- `api/social.js` – venner: venneprofil med kode, følg/stop med at følge. Gemmer kun det, brugeren deler fra VeloFeed (løb, sæsonfase, dagens pas) – aldrig Strava-data
- `api/account.js` – samtykke ved første login (GDPR art. 9 for helbredsoplysninger, særskilt AI-samtykke), log ud og slet konto. Data- og AI-endpoints afviser uden samtykke
- `api/sync.js` – gemmer brugerens egne VeloFeed-data (løb, produkter, noter, indstillinger) under kontoen i Upstash, så de følger med til en ny telefon. Strava-data gemmes ikke
- `api/icu.js` – Intervals.icu: "Forbind Garmin, Wahoo, COROS m.fl." med ét tryk (OAuth; kræver `ICU_CLIENT_ID` og `ICU_CLIENT_SECRET` i Vercel). Uden dem kan brugeren som reserve indsætte sin egen API-nøgle. Adgangen ligger krypteret i login-cookien. Giver ture, watt pr. måned, zoner, søvn, HRV og hvilepuls – også for Garmin, Wahoo, COROS, Polar og Suunto. Man kan logge ind med Intervals.icu uden Strava
- `src/vendor/fitimport.js` – import af .fit-filer og Strava-arkivet direkte på telefonen (Garmin FIT SDK + fflate; byg med `scripts/vendor/build.mjs`). Intet sendes til serveren
- `api/food.js` – stregkode → produkt via Open Food Facts (ingen AI). Gemmer opslag i Upstash i 30 dage. `src/vendor/` er stregkodelæseren til iPhone (barcode-detector + zxing-wasm, MIT-licens)
- `api/_store.js` – lille klient til Upstash Redis (REST)
- `api/_lib.js` – krypteret session-cookie og automatisk fornyelse af Strava-tokens
- `scripts/build.js` – samler appen til `public/`
- `test/` – testpakker

## Kør lokalt
1. Kopiér `.env.example` til `.env` og udfyld `STRAVA_CLIENT_SECRET` og `SESSION_SECRET` (mindst 32 tilfældige tegn).
2. Sæt Strava-appens *Authorization Callback Domain* til `localhost`.
3. `npm run dev` og åbn http://localhost:3000

## Test
`npm test` – kører Strava-login, kraftkurve, AI og venner mod falske Strava-, Claude- og Redis-servere (ingen rigtige kald, ingen udgifter) og app-testene (kræver Playwright).

## Udgiv på Vercel
1. Importér GitHub-repoet på vercel.com (Framework: Other).
2. Tilføj miljøvariabler: `STRAVA_CLIENT_ID=308443`, `STRAVA_CLIENT_SECRET`, `SESSION_SECRET` og `ANTHROPIC_API_KEY` (fra platform.claude.com → API Keys).
3. Database til venner: i Vercel-projektet → **Storage** → **Upstash for Redis** (Marketplace, gratis plan) → forbind til projektet. Det sætter selv `UPSTASH_REDIS_REST_URL` og `UPSTASH_REDIS_REST_TOKEN` (eller `KV_REST_API_URL`/`KV_REST_API_TOKEN`). Uden databasen virker alt andet; venner viser blot en besked.
4. Deploy. Ret derefter Strava-appens *Authorization Callback Domain* til Vercel-domænet (fx `vyro.vercel.app`, uden https://).

Client Secret, Session Secret og API-nøglen må aldrig ligge i koden eller i Git.
