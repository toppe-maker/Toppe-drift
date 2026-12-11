# Toppe Drift – fase 1

Driftsapp for Toppe Gartneri og Bærgen AS. Fase 1 dekker innlogging, stempling og timer, fravær, plukkeregistrering, godkjenning, månedsrapport med overtid og plukkestatistikk.

Appen er én Node.js-server med innebygd SQLite-database. Den har ingen eksterne pakker. Den kan installeres på mobilen som app fra nettleseren («Legg til på hjemskjerm»).

## Innhold i fase 1

| Del | Hva den gjør |
| --- | --- |
| Innlogging | E-post og passord. Nye brukere får et midlertidig passord og må velge eget ved første innlogging. Maks 8 feil forsøk per 15 minutter. |
| Roller | Admin (alt), leder (godkjenne og rapporter), ansatt, plukker. |
| Stempling | Inn og ut med valg av jobb: Veksthus (Toppe Gartneri), Jordbær (Bærgen AS), Annet arbeid. Jobben bestemmer selskapet. Over 16 timer stoppes automatisk. |
| Manuell føring | Glemt stempling føres manuelt og merkes «Manuell». Overlappende tider og fremtidige datoer avvises. |
| Godkjenning | Admin godkjenner per registrering eller alle for en person. Godkjente timer er låst for den ansatte. Alle endringer logges. |
| Fravær | Ferie, permisjon og avspasering. Ingen sykefravær. Admin godkjenner eller avslår. |
| Plukk | Plukkeren velger dato, anlegg og antall 400 g-kurver med store knapper. Egne registreringer kan rettes i 7 dager. |
| Månedsrapport | Per selskap og ansatt: timer, ordinære timer, overtid, søndags- og helligdagstimer. CSV-fil for PowerOffice. |
| Overtid Toppe Gartneri | Over 9 timer per dag eller 40 timer per uke. |
| Overtid Bærgen (gjennomsnitt) | Periode 1. mai–15. oktober (kan settes per ansatt). Løpende saldo mot plan (37,5 t/uke = 7,5 t per hverdag, unntatt helligdager). Varsel over 10 t/døgn og 48 t/uke. Overtid regnes ved periodens slutt. |
| Plukkestatistikk | Kg totalt, per anlegg (med gram per plante når plantetall er lagt inn), per plukker (med kurver per time fra timeføringen) og per dag. |
| Språk | Norsk og engelsk, valgt per bruker. |

## Kjøre lokalt

Krever Node.js 22.13 eller nyere.

```
npm run create-admin -- jorn@toppegartneri.no "Jørn Erik Toppe"
npm start
```

Åpne http://localhost:8080. Demo med testdata: `npm run demo` (brukere `admin@demo.no`, `kari@demo.no`, `vu@demo.no`, passord `demo1234`).

Tester: `npm test` (22 tester for overtidsberegning, tilgang, plukk og import).

## Sette i drift

Appen trenger en server som kjører Node.js med en disk som beholder databasefilen. Tre aktuelle måter:

1. **Liten skyserver (VPS)**, f.eks. hos en norsk eller europeisk leverandør. Kjør med Docker (`Dockerfile` følger med) eller direkte med Node. Legg en HTTPS-proxy foran (f.eks. Caddy, som ordner sertifikat automatisk).
2. **Plattformtjeneste med vedvarende disk** (f.eks. Fly.io eller Render med volum). Bruk `Dockerfile`.
3. **Den alltid-på virtuelle PC-en** som brukes til Hortimax, med en sikker tunnel. Billigst, men avhengig av at maskinen står på.

Miljøvariabler: `PORT` (standard 8080), `DB_FILE` (standard `data/drift.db`), `SECURE_COOKIES=1` når appen kjører bak HTTPS.

**Domene:** lag en DNS-post for f.eks. `drift.toppegartneri.no` som peker til serveren (A-post til IP-adressen, eller CNAME til plattformens adresse).

**Sikkerhetskopi:** `npm run backup` lager en kopi i `data/backup/` og beholder de siste 30. Kjør den daglig, og kopier mappen et annet sted (f.eks. Google Drive).

## Importere plukkehistorikk

```
node scripts/import-picks.js sheets2022 plukk-2022.csv --dry-run
node scripts/import-picks.js sheets2023 plukk-2023.csv
node scripts/import-picks.js daily lopende-2024.csv --year=2024
node scripts/import-picks.js connecteam strawberry-picking.csv
```

- `sheets2022` og `sheets2023`: fanene 2022 og 2023 i «Jordbærplukking Bærgen» (Fil → Last ned → CSV).
- `daily`: «Løpende 2024» har bare dagssummer. Enkeltregistreringene for 2024 ser ikke ut til å finnes i arket lenger.
- `connecteam`: eksport av skjemaet «Strawberry picking» fra Bærgen-kontoen.

Kjør med `--dry-run` først for å se antall rader og kg uten å lagre.

## Åpne punkter

- Plantetall per anlegg legges inn under Admin → Jobber og anlegg.
- Valg av server og domene.
- Om ConnecTeam-eksporten av timer skal importeres (formatet må ses først).
