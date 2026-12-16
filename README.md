# OpenTrueScore: formeln

Det här är koden som räknar ut butiksbetygen på OpenTrueScore. Den ligger här för att vem som helst ska kunna granska den.

- [`src/lib/score.ts`](src/lib/score.ts): hela formeln, utan databas och AI
- [`src/lib/__tests__/score.test.ts`](src/lib/__tests__/score.test.ts): vad reglerna ska göra
- [`docs/formel.md`](docs/formel.md): varför reglerna ser ut som de gör, och vad vi inte klarar ännu

Grundreglerna: ett lågt betyg sänker aldrig vikten i sig, varje regel gäller åt båda håll, varje justering har en publik anledning, och betalning finns inte med som indata.

Hittar du ett sätt att lura formeln? Öppna gärna ett ärende.

```bash
npm install
npm test
```

Filerna kopieras hit från tjänstens kod. Licens: AGPL-3.0-or-later. Kör du en ändrad version som tjänst måste du göra din kod tillgänglig för dem som använder den.
