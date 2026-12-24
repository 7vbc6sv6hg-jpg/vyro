# Hvis data slipper ud (databrud)

Et brud er fx: nøgler eller database set af uvedkommende, en bruger ser en andens data, eller data er slettet ved en fejl.

| Frist | Hvad | Hvem |
|---|---|---|
| Straks | Stop bruddet: skift nøglerne i Vercel (Strava, Upstash, SESSION_SECRET, Anthropic, Intervals.icu). Ny SESSION_SECRET logger alle ud. Luk om nødvendigt appen. | Stifter |
| Straks | Skriv ned: hvornår opdaget, hvad er ramt, hvor mange brugere, hvad er gjort. Gem logs fra Vercel og Upstash. | Stifter |
| Inden 24 timer | Er Strava-data eller Strava-adgang berørt: skriv til legal@strava.com. | Stifter |
| Inden 72 timer | Anmeld til Datatilsynet via virk.dk, medmindre bruddet sandsynligvis ikke er en risiko for brugerne. | Stifter |
| Uden unødig forsinkelse | Er risikoen høj (helbredsdata regnes som udgangspunkt for høj): skriv til de berørte brugere, hvad der er sket, og hvad de bør gøre. | Stifter |
| Bagefter | Find årsagen, ret den, og skriv den i loggen – også brud, der ikke blev anmeldt. | Stifter |

Læg aldrig nøgler eller persondata i dette repo.

## Databehandlere
Vercel (hosting), Upstash (database), Anthropic (AI, aldrig Strava-data).
