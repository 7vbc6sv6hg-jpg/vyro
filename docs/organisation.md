# VeloFeed – organisation (multi-agent)

VeloFeed drives som en lille virksomhed, hvor AI-agenter har faste roller. Mennesket (stifteren) træffer alle beslutninger, der koster penge, går ud til andre mennesker eller ændrer aftaler.

```
                Stifter (beslutter, godkender, betaler)
                              │
              Direktør / orkestrator (hovedsessionen)
        prioriterer · fordeler opgaver · reviewer · merger · tester
                              │
   ┌──────────────┬───────────┴──┬──────────────┬───────────────┐
 Udvikling (ca. 80 % nu)                                    Marked (ca. 20 % nu)
   │              │              │              │               │
 1 Produkt &    2 Design &     3 Kvalitet &   4 Integra-     5 Markedsføring
 træning        UI             drift          tioner         & vækst
```

## Roller

| # | Rolle | Ansvar | Leverer |
|---|---|---|---|
| – | **Stifter** | Vision, økonomi, godkendelser, konti, nøgler, alt der sendes ud | Beslutninger |
| – | **Direktør** | Prioriterer backlog, fordeler opgaver, reviewer og merger, kører alle tests, opdaterer artefaktet | Ugeplan, status |
| 1 | **Produkt & træning** | Træningslogik, dagens pas, kalender, belastning, onboarding | Kode + tests |
| 2 | **Design & UI** | Ét designsprog, grafer, mindre tekst, tilgængelighed | Kode + skærmbilleder |
| 3 | **Kvalitet & drift** | Fejl, fejlbeskeder, døde knapper, ydelse, sikkerhed, testdækning | Kode + tests |
| 4 | **Integrationer** | Strava, Intervals.icu/Garmin, Zwift-filer, vejr, kommende API-skift | Kode + tests |
| 5 | **Markedsføring & vækst** | Positionering, landingsside, opslag, beta-rekruttering, tekster | Udkast (sendes aldrig ud uden stifteren) |

## Arbejdsregler

1. Hver udviklingsagent arbejder på sin egen git-gren (worktree) og pusher **ikke** til `main`. Direktøren merger.
2. Alt skal bestå `npm test` (web + app) og artefakt-testen, før det merges.
3. Ingen hemmeligheder i kode eller chat. Nøgler sættes kun i Vercel af stifteren.
4. Ingen Strava-data gemmes på serveren. Helbredsdata kræver samtykke. Ingen scraping af DCU/Sportstiming.
5. Vercel Hobby: højst 12 funktioner i `api/`.
6. Markedsføring laver kun udkast. Opslag, mails, annoncer og ansøgninger sendes af stifteren.
7. Designsprog: INK `#0e1012`, kobber `#c27a48`, BONE `#eee8dd`, grå `#3a4045`/`#2c343b`. Barlow Condensed til tal, Inter til tekst, Playfair i logoet.

## Fokus nu (sprint 1)

- **Udvikling (størstedelen):** plan der skalerer til brugeren, korrekt belastning (TSS fra watt), "Klaret ✓" og "Kun X min", bedre onboarding, resten af designet, fejlbeskeder, Zwift-fil og vejr i fuel.
- **Integrationer:** vejrudsigt i fuel-planen, Zwift-workout som fil, forberedelse til Stravas nye API-adresse.
- **Markedsføring:** positionering mod Chapeau m.fl., landingsside-tekst, 4 uger med opslag, plan for 10–20 testryttere i danske klubber.
