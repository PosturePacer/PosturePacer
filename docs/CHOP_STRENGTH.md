# CHOP Styrka A/B

> **Oberoende verktyg:** PosturePacer är inte en medicinteknisk produkt och har **ingen koppling till eller godkännande från** Children's Hospital of Philadelphia (CHOP) eller University of Utah / Intermountain Health. Innehållet är ett praktiskt tränings- och timerstöd, inte medicinsk rådgivning.


Styrkedelen av CHOP Modified Dallas-programmet (PDF s. 2–6), anpassad för hemmabruk och POTS. Koden finns i
[`js/exercises-chop-strength.js`](../js/exercises-chop-strength.js) (övningar + doser) och [`js/passes.js`](../js/passes.js) (passen).
Det gamla **Pass 2: Styrka** och övriga pass är oförändrade, med undantag för den separat korrigerade ljumske-rutinen.

Efter A/B erbjuds nu valfri stretch utifrån övningar som faktiskt fått arbetstid. Bortvalda eller helt
överhoppade övningar lägger inte till riktade stretchar. Sparad träning och A/B-växling påverkas inte av
om stretchen utförs; **Inte nu** behåller en påminnelse på startsidan till nästa pass eller lokal midnatt.
Se [valfri återhämtning](CHOP_RECOVERY.md) för evidens, begränsningar och den separat korrigerade ljumske-rutinen.

## Två spår + mix-läge (`settings.chopStrengthMode`)
Appen erbjuder två fullständiga CHOP-styrkespår som speglar varandras muskelgrupper (**A ↔ A** och **B ↔ B**) samt ett mix-läge. Profilen väljs vid första start (onboarding) och kan ändras när som helst under **Inställningar → CHOP**:
- **`protocol` (CHOP Original · Kroppsvikt):** `CHOP Original A` ↔ `CHOP Original B`. Följer original-PDF:ens golv- och sittande övningar (s. 3–6) utan hantlar eller gummiband – bara matta, kudde och vanlig stol.
- **`equipment` (Band & hantlar · Hemma):** `CHOP Styrka A` ↔ `CHOP Styrka B`. Översätter PDF:ens gymmaskiner + hemmaövningar till långt Theraband, loopband och hantlar.
- **`mix` (Mixa båda · Variation):** Roterar strikt **A → B → A → B** genom `Original A → Original B → Styrka A → Styrka B`. På startsidan kan man även snabbbyta A mot A eller B mot B utan att bryta A/B-ordningen.
- Schemat har aldrig styrka två dagar i rad (testas), så A/B hinner alltid vila.
- Appen föreslår nästa pass utifrån historiken och vald profil (`POTS.nextChopStrengthId(history, mode)`), och alla fyra CHOP-passen samt Pass 2 räknas som dagens CHOP-styrka.

## Ordning (varför)
1. **Liggande först** (rygg → sidoläge/mage), **sittande sist**, aldrig stående: undviker blodtrycksfall vid ställningsbyten.
2. Stora benmuskler först, sedan bål/höftstabilisering, och sittande övningar/vadpress som avslutning.
3. Sista övningen är sittande och har en påminnelse om att resa sig långsamt.

## CHOP Original A (kroppsvikt, nivå 4 ≈ 28,0 min)
| # | Övning | Utrustning | Dos nivå 4 |
|---|---|---|---|
| 1 | Höftlyft (brygga) med 10 s håll | – | 3 × 5 |
| 2 | Knäpress med kudde | Kudde / mjuk boll | 3 × 8 (5 s press, nivå 5+: 8–10 s) |
| 3 | Pilates-håll (bål) | – | 2 × 6 (10 s håll) |
| 4 | Sidolyft i sidoläge (vänster, höger) | – | 2 × 8 per sida |
| 5 | Plankan (på knä → tå) | – | 2 × 20 s |
| 6 | Sittande benspark med håll | Stol | 2 × 10 (3 s håll, växelvis) |
| 7 | Sittande vadpress (kroppsvikt) | Stol | 3 × 10 (2 s upp, 3 s broms) |

## CHOP Original B (kroppsvikt, nivå 4 ≈ 31,3 min)
| # | Övning | Utrustning | Dos nivå 4 |
|---|---|---|---|
| 1 | Raka benlyft (vänster, höger) | – | 2 × 8 per sida (nivå 5+: på armbågar) |
| 2 | Liggande hälglidning (baksida lår) | Strumpor / handduk | 3 × 8 (3 s ut, 3 s in) |
| 3 | Situps (crunch) | – | 2 × 10 (2 s lyft, 3 s broms) |
| 4 | Musslan (kroppsvikt, vänster, höger) | – | 2 × 8 per sida |
| 5 | Ryggextension | – | 2 × 10 |
| 6 | Sidoplankan (vänster, höger) | – | 2 × 20 s per sida (knä → raka ben) |
| 7 | Sittande skulderdrag (kroppsvikt) | Stol | 2 × 10 (3 s bak, 2 s fram) |
| 8 | Sittande vadpress (kroppsvikt) | Stol | 3 × 10 (2 s upp, 3 s broms) |

## Pass A (nivå 4 Standard ≈ 30,1 min)
| # | Övning | Utrustning | Dos nivå 4 |
|---|---|---|---|
| 1 | Höftlyft (brygga) med 10 s håll | – | 3 × 5 |
| 2 | Liggande benpress med band (vänster, höger) | Långt Theraband | 2 × 8 per ben |
| 3 | Bröstpress med hantlar | Hantlar | 3 × 8 |
| 4 | Omvänd crunch (ersatte Dead bug; GIF saknas ännu) | – | 2 × 8 (2 s upp, 3 s broms) |
| 5 | Sidolyft i sidoläge (vänster, höger) | – | 2 × 8 per sida |
| 6 | Plankan (på knä) | – | 2 × 20 s |
| 7 | Sittande vadpress med hantlar | Hantlar | 3 × 10 (2 s upp, 3 s broms) |

## Pass B (nivå 4 Standard ≈ 30,7 min)
| # | Övning | Utrustning | Dos nivå 4 |
|---|---|---|---|
| 1 | Raka benlyft (vänster, höger) | – | 2 × 8 per sida |
| 2 | Situps (crunch) | – | 2 × 10 (2 s lyft, 3 s broms) |
| 3 | Musslan (vänster, höger) | Loopband | 2 × 8 per sida |
| 4 | Liggande hamstringcurl med band (vänster, höger) | Långt Theraband | 2 × 8 per ben |
| 5 | Ryggextension | – | 2 × 10 |
| 6 | Sittande rodd | Långt Theraband | 3 × 8 |
| 7 | Sittande vadpress med band | Långt Theraband | 3 × 10 (2 s press, 3 s broms) |

**Liggande ersättare (`onlyWhenNoSeated` / ADaPT Steg 0–2):** När *Sittande* är avstängt infogas liggande ersättare automatiskt i rätt block (`supineInserts`) så att man slipper vända tillbaka från magläge:
- `CHOP Original A`: `Liggande knästräck över kudde` + `Liggande vadpress i brygga` i ryggblocket (efter knäpress).
- `CHOP Original B`: `Liggande vadpress i brygga` efter crunch och `Liggande W-drag (övre rygg)` efter ryggextension (magläge).
- `Pass A`: `Liggande vadpress med band` efter omvänd crunch (ryggläge).
- `Pass B`: `Liggande banddrag (övre rygg)` + `Liggande vadpress med band` efter crunch (ryggläge).

**Vänster/höger:** alla övningar där sidorna kan skilja sig (benpress, hamstringcurl, sidolyft, raka benlyft, musslan) körs ett ben i taget, vänster först och sedan höger med 30 s sidbyte, så att svagare sida inte kompenseras av den starka. Enbensövningarna har 2 set per sida (4 set totalt) för att hålla passen runt 30 min. Övriga övningar använder båda sidor samtidigt (symmetriska).

## Tempo, vila och tid
- Lyft/pressa 3 s, bromsa 3 s (visas som PRESSA/LYFT → BROMSA med ljud, som i övriga pass). Brygga: håll 10 s.
- Vadpress (både A och B), Dead bug och Situps har 2 s aktiv fas och 3 s långsam bromsfas; alla tider kan även justeras per övning via `⏱`-knappen i Inställningar → Startsida.
- Dead bug, Situps och Ryggextension körs **utan vila mellan reps** (`repPause: 0`) – kontrollerade bålrörelser där en paus i bottenläget inte behövs. Motorn spelar då bara en startton per rep.
- Standardvila **30 s mellan set, 45 s mellan övningar, 30 s vid sidbyte** (vänster → höger). Alla tre kan ändras i Inställningar → *CHOP* → *CHOP Styrka A/B*
  och gäller bara dessa pass.
- Tid = 5 s förberedelse + arbete + vilor. `POTS.estimateSeconds` räknar samma sak som träningsmotorn; startsidan visar `~N MIN`.
  Testerna kräver 20–33 min på Standard (nivå 4) och att tiden aldrig minskar med högre nivå. Estimat på nivå 4: 28,0 (OA), 31,3 (OB), 30,1 (A) och 30,7 (B) min, nivå 8 (Max) ca 43,7–45,9 min.

## Nivåer (Träningsnivå-reglaget på startsidan, 1–8)
| Nivå | Etikett | Bas-set | Par-set (ben) | Core-set | Reps vikt/band | Reps kroppsvikt | Plankan | Variant |
|---|---|---|---|---|---|---|---|---|
| 1 | Lätt | 2 | 1 | 1 | 6 | 6 | 15 s | grundvariant (~15 min) |
| 2 | Skonsam | 2 | 2 | 2 | 7 | 7 | 15 s | grundvariant (~20 min) |
| 3 | Måttlig | 2 | 2 | 2 | 8 | 8 | 20 s | grundvariant (~22 min) |
| 4 | **Standard** | **3** | **2** | **2** | **8** | **8** | **20 s** | grundvariant (~29 min) |
| 5 | Utmanande | 3 | 2 | 2 | 9 | 9 | 30 s | **svårare variant** (~31 min) |
| 6 | Tung | 3 | 2 | 3 | 10 | 10 | 40 s | svårare variant (~36 min) |
| 7 | Mycket tung | 3 | 2 | 3 | 10 | 11 | 50 s | svårare variant (~37 min) |
| 8 | Max | 3 | 3 | 3 | 10 | 12 | 60 s | svårare variant (~42 min) |

Svårare variant (nivå 5–8, från PDF:en): fötterna på kudde (brygga), kraftigare band/tyngre hantlar, loopband eller ankelvikter (sidolyft),
2 s håll i toppläget, plankan på tå och 30–60 s, händer bakom huvudet eller vikt mot bröstet (crunch). Texten läggs automatiskt på instruktionen och utrustningen byts.
Dosen löses av `POTS.resolveExercise(ex, level)` när passet startas (alltså inte mitt i ett pass). Befintlig nivå migreras automatiskt till motsvarande svårighet (`1–5` → `1, 2, 4, 5, 7`, och tidigare `v2` skiftas `-1` så gamla Standard 5 blir Standard 4).

### Vikt- och Theraband-loggning per övning
För övningar med hantlar, ankelvikter eller gummiband (t.ex. bröstpress, vadpress, raka benlyft, situps, höftlyft, sidolyft, benpress, musslan, hamstringcurl, sittande rodd samt viktade övningar i Pass 2/BR) kan man logga **kg** (med snabbval för ankelvikter `0,5–2 kg` på benövningar) eller **Theraband-färg** direkt i träningsvyn. Senast använda värde visas vid övningen och vänster/höger-par delar samma nyckel. Sparas i `pots_v109.settings.exerciseLoads` och ingår automatiskt i backup.

## Anpassa
- **Passkort på startsidan** väljs i Inställningar → *Startsida*. Pass 2: Styrka, POTS-Cirkel, Ljumske och CHOP Styrka A/B är dolda som standard, även för befintliga användare utan egna synlighetsval. CHOP-programmets startknappar och historiken påverkas inte. Valen sparas per pass-id i `pots_v109.settings.homePassVisibility` och ingår i backup.
- Inställningarna är uppdelade i *Startsida*, *Träning*, *CHOP*, *Puls*, *Ljud*, *Data* (backup och friskrivning) samt *Media*.
- **Stäng av enskilda övningar** i Inställningar → *CHOP* → *CHOP Styrka A/B* (vänster/höger-par slås av tillsammans). Passet startar då med resten.
- Posturfiltret (*Tillåtna Positioner*) gäller även här; en övning i en bortvald position hoppas över.
- Media-länkar (gif) kan läggas in per övning under Inställningar → *Media*.

## Tolkningar och antaganden
- Hemmautrustning: långt Theraband, loopband, hantlar. Maskinövningar (legpress) ersatta med bandvariant. "Leg press inward" ingår som `Knäpress med kudde` (`st_p_knapress`) i Kroppsvikt A; "Wall sit" är utelämnad (stående övning).
- **Fria vikter & överrörlighet (CHOP s. 2):** Börja gärna med kroppsvikt, gummiband eller sittande maskiner innan tyngre fria vikter. Vid ledhypermobilitet (t.ex. EDS/HSD) rekommenderar CHOP avstämning med fysioterapeut innan start.
- "Plankan" startar på knä och går till tå först på nivå 4–5, för att passa POTS/uthållighet.
- Doserna för nivå 3 är valda för att passa 20–30 min tillsammans med vilor, inte kopierade ordagrant från PDF:ens set/reps.
