# Formeln, version 1.1

Koden i `src/lib/score.ts` gäller. Här står varför.

## Omdömets vikt

Börjar på 1. Avdrag multipliceras, lägst 0,2.

| Regel | Faktor | Varför |
|---|---|---|
| Avviker åt samma håll från andra kunder i samma företag: minst 5 företag, minst 80 % av omdömena, minst 1 stjärna i snitt | 0,3–1 | Jämförelsen med andra kunder skyddar den som haft otur med dåliga företag |
| Som ovan, men texten är konkret | halva avdraget | Även en sträng person kan ha rätt |
| Bara påhopp, inget om vad som hände | 0,6 | Ilska med innehåll räknas fullt |
| Kopierad text | 0,5 | Bara kopian, aldrig originalet |
| Bara sådant som någon annan orsakat: fraktbolaget, betaltjänsten, ett annat företag | 0,4 | Eller delbetyg, se nedan |
| Bara leveransen, oklart ansvar | 0,7 | |

## När felet låg hos någon annan

Gäller bara när omdömet inte också handlar om varan eller servicen. Kundens eget svar går före textanalysen.

Ansvaret för en leverans avgörs i ordning: skickades sent enligt fraktdata (företaget), texten pekar på företaget (företaget), skickades i tid men kom fram sent (fraktbolaget), texten pekar på fraktbolaget (fraktbolaget), annars oklart.

Har kunden betygsatt vara eller service och någon annan brast: företagets betyg för köpet = 0,6 × snittet av delbetygen + 0,4 × helhetsbetyget, med full vikt.

## Företagets betyg

Viktat snitt, halveringstid 540 dagar, plus fem tänkta omdömen på 3,5. Visas från fem omdömen.

## Kända svagheter

- Att felet låg utanför företaget, till exempel hos betaltjänsten, bygger på kundens ord. Det går inte att kontrollera mot data.
- Fraktdata kommer från företaget och kontrolleras inte mot fraktbolaget.
- Ett företag kan låta bli att skicka ordrar från missnöjda kunder, eller hitta på ordrar.
- Trösklarna är satta på resonemang, inte på riktiga data. De ska prövas i piloten.
