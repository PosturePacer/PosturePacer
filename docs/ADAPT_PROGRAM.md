# ADaPT – Stegbaserat POTS-program (inspirerat av Utah ADaPT)

Dokumentation för det alternativa, stegbaserade träningsprogrammet i PosturePacer (`js/adapt-engine.js`, `js/ui-adapt.jsx`).

> **Oberoende verktyg:** PosturePacer är inte en medicinteknisk produkt och har **ingen koppling till eller godkännande från** University of Utah, Intermountain Health (Utah ADaPT) eller Children's Hospital of Philadelphia (CHOP). Innehållet är ett praktiskt tränings- och timerstöd, inte medicinsk rådgivning.

## Bakgrund & syfte
CHOP/Modified Dallas är ett kalenderbaserat 8-månadersschema där övergången från tillbakalutad till upprätt ställning sker vid fasta tidpunkter (månad 4–5) och pulszoner utgår från en enda liggande vilopuls. För personer som fastnar i övergången, har kraftig ortostatisk pulsökning, lätt triggar symtomskov/PEM eller vill träna utan kalenderstress erbjuder appen **ADaPT** som ett fritt valbart alternativ.

Användaren kan när som helst växla mellan **CHOP** (`chop_v1`) och **ADaPT** (`adapt_v1`) på startsidans kort, i **Inställningar → Program & styrka** eller i onboarding. Båda programmen sparar sitt eget läge helt oberoende av varandra och inkluderas i backup (`js/backup.js`). Befintliga användare behåller `activeProgram: 'chop'` som standard.

## De fem kroppsställningarna (Steg 0–4)
| Steg | Namn | Startmål (över vilopuls i vald ställning) | Delsteg (+5 bpm / +1 RPE) | Mål för tid i sträck | Exempel på aktivitet |
|---:|---|---|---|---|---|
| 0 | Förfas (*Preconditioning*) | `+10–15 bpm` (RPE 1) | 2 nivåer (`+10–15`, `+15–20`) | 10 min | Pedaltränare i säng, lugn benrörelse liggande |
| 1 | Liggande (*Supine*) | `+15–20 bpm` (RPE 2) | 4 nivåer (`+15–20` … `+30–35`) | 20 min | Liggande cykel, horisontell pedaltränare, simning |
| 2 | Halvlutad (*Recumbent*) | `+15–20 bpm` (RPE 2) | 4 nivåer (`+15–20` … `+30–35`) | 20 min | Recumbent cykel, ryggstödd sittande stepper, rodd |
| 3 | Sittande (*Seated*) | `+15–20 bpm` (RPE 2) | 4 nivåer (`+15–20` … `+30–35`) | 20 min | Upprätt motionscykel, rodd, sittande crosstrainer |
| 4 | Stående (*Standing*) | `+15–20 bpm` (RPE 2) | 4 nivåer (`+15–20` … `+30–35`) | 20 min | Börja lugnt (gång/crosstrainer), trappa upp mot rask gång/lutning/jogg/intervaller; cykel kan alltid behållas vid sidan av |

## Vilopuls per kroppsställning
- I ADaPT mäts vilopulsen **i den kroppsställning du ska träna i**, efter **5 minuters lugn vila** (i appen finns även en 1-minuts snabbkoll).
- `RestingHrMeasurer` ansluter till aktiv Bluetooth-pulsmätare (`useHrMonitor`) och beräknar automatiskt **medianen** under de sista 60 s (vid 5 min) eller 30 s (vid 1 min), med manuell inmatning som alternativ.
- Tillåtet intervall är **35–150 bpm** (`BOUNDS.rhrMin` / `rhrMax`) eftersom stående vilopuls vid POTS kan överstiga 120 bpm.
- **Ortostatisk sammanfattning & vilopulshistorik (`orthostaticSummary`, `restingHrTrend`):** visar skillnad (Δ bpm) mellan liggande (eller halvlutad) baslinje och sittande/stående vilopuls, sparar mäthistorik över tid (`restingHrHistory`) och visar förändring per ställning (t.ex. `114→96 (−18)`).
- **Säkerhetskoll vid byte uppåt (`checkTransitionSafety`):** varnar om vilopulsen i nästa mer upprätta ställning redan ligger **≥ övre målzonen** i föregående steg (`high`), eller inom 5 bpm (`borderline`).
- **RPE-läge (`useRpe`):** kan aktiveras explicit (t.ex. vid betablockerare/ivabradin) och används automatiskt som fallback om vilopuls ännu inte mätts i valt steg.

## Dos, uppdelade block, intervaller, tung dag & styrka
- **Uppvärmning & nedvarvning:** standard 4 min vardera (ADaPT rekommenderar 3–5 min; justerbart 1–20 min).
- **Uppdelade block (`splitBlocks` 1–3):** delar upp målzonstiden i 2 eller 3 block med 2 min aktiv vila (RPE 1) emellan, för att stegvis bygga upp till 20 min (10 min i Steg 0) i sträck.
- **Skonsamma intervaller (`sessionMode: 'interval'`):** 2–6 × (2 min arbete i övre ADaPT-zon `+30–35 bpm` + 2 min lugn aktiv vila).
- **Tung dag / skonsamt pass (`buildGentleOverride`):** 1-trycksknapp på startsidan som skapar ett tillfälligt lättare pass (halverad tid och ett steg lägre ställning) utan att ändra ordinarie steg eller måltid.
- **Styrketräning:** återanvänder befintliga Styrka A/B och Pass 2 (`countsAsChopStrength`). Valfri auto-matchning av styrkepositioner (`autoMatchStrengthPostures` / `effectiveStrengthPostures`: bara liggande i Steg 0–2, liggande+sittande i Steg 3, alla i Steg 4 — påverkar inte CHOP). När ADaPT är aktivt och inte i RPE-läge visas **pulstak under styrka (`< target.low`, under konditionszonen; eller `≤ vilopuls + 15` i Pacing-läge)** på startsidan och i `WorkoutView` (inkl. valfri diskret ljudsignal `strengthHrAlert`), samt direkt symtomskattning på klarskärmen.

## Veckomål, dagens rekommendation & progressionslogik (`recommendToday`, `evaluateReadiness`)
- Rullande 7-dagarsfönster (`weekStats`): ställbart veckomål (`weeklyCardioGoal`, `weeklyStrengthGoal`, standard **3 konditionsdagar + 2 styrkedagar = 5 aktiva dagar**, valbart 4–6 dagar t.ex. 2+2, 3+2, 4+2 eller 3+3, alltid max 6 dagar så minst 1 vilodag finns).
- **Lättare och övriga pass (`light`):** övriga genomförda pass från historiken skickas in som `type: 'light'` till `recommendToday` och räknas in i både `consecutiveDays` och det totala dagstaket (`activeGoal`), så totalmängden inte smyger upp över veckomålet — utan att räknas som kvalificerande för nivåhöjning.
- **Smart rekommendation idag (`recommendToday`):** lyfter fram ett tydligt primärt pass på startsidan (`Kondition`, `Styrka`, `Vilodag` eller `Klart idag` med förslag för imorgon), samtidigt som övriga pass alltid finns ett tryck bort. Tar hänsyn till:
  - naturlig växling (`Kondition → Styrka → Kondition → Vila → Styrka → Kondition → Vila`),
  - minst **48 timmars vila** mellan styrkepass (inkl. styrka/kondition från CHOP vid programbyte),
  - **vilodag** efter 3 träningsdagar i rad (inkl. lätta pass), efter nyliga skov (`worse` senaste 1–2 d), efter lätt symtomökning vid ≥2 dagar i rad, i Förfas eller Försiktigt tempo (varannan dag), eller när 7-dagarsmålet / aktiva dagstaket är uppfyllt.
- **Mjuk återkomst efter uppehåll (`reentrySuggested`):** om det gått ≥10 dagar sedan senaste passet (`daysSinceLast >= 10`) visas en lugn välkomstnotis på startsidan med snabbval för ett skonsamt pass och/eller ny vilopulsmätning.
- **Blodtryckshöjande läkemedel (Steg 0–1):** en kort faktanotis i startvalet och vilopulsmätaren påminner om läkarens råd att inte ligga helt plant direkt efter dos (t.ex. midodrin).
- **Symtomskattning (`ok` / `mild` / `worse`):** 1-trycksval på klarskärmen efter både konditions- och styrkepass, **redigerbart i efterhand** (senaste **72 timmarna** direkt på startsidan och senaste 10 passen i `AdaptProgramView`) för att fånga fördröjd ansträngningsutlöst försämring (**PEM, 12–72 h**).
- **Kvalificerande pass:** konditionspass på aktuellt steg/delsteg som når minst `goalMin` (10 min i Steg 0, 20 min i Steg 1–4), är **sammanhängande** (`continuous: true`, steady-state i 1 block) och skattat som `ok`.
- **Råd (i prioritetsordning):**
  1. `backoff` — senaste konditionspasset (≤7 d) skattat som `worse`, eller ≥2 `worse`-pass under senaste 14 dagarna (rekommenderar vila/backa ett steg). Vid ≥3 `worse`-pass under senaste 21 dagarna erbjuds lugnt att slå på **Försiktigt tempo (Pacing)** och stämma av med vårdgivare.
  2. `needs_rhr` — varken RPE-läge eller uppmätt vilopuls för aktivt steg.
  3. `pacing` — när **Försiktigt tempo (Pacing)** (`state.pacingMode`) är aktivt pausas all upptrappning av tid, intensitet och ställning, intervaller stängs av, vilodag rekommenderas mellan pass, och pulsen behandlas som ett övre **pulstak** (`vilopuls + 15 bpm`) utan lägre gräns att nå.
  4. `advance_step` / `advance_stage` / `maintenance` — ≥3 kvalificerande dagar på olika datum under senaste 7 dagarna (utan `worse`).
  5. `build_duration` — kortare än `goalMin` och ≥2 `ok`-dagar (utan `mild`/`worse`) på aktuell tid.
  6. `reduce_splits` — måltid uppnådd med ≥2 `ok`-dagar (utan `worse`), men passet är uppdelat i 2–3 block.
  7. `keep_building` — fortsätt samla stabila pass (visar `X/3`).

## Lagring & tester
- `localStorage`-nyckel: `adapt_v1` (ingår i `js/backup.js`).
- Aktivt program: `settings.activeProgram` (`'chop'` | `'adapt'`) i `pots_v109`.
- Tester: `node tests/adapt.test.js` (samt `tests/backup.test.js`, `tests/i18n.test.js`, `tests/recovery.test.js`).


## Progressionsläge & inkörningsvecka

`state.progressionMode` (`'auto'` | `'manual'`, standard `'manual'` för både befintliga och nya användare) kan väljas under Inställningar → Program.

- **Inkörningsvecka (`state.calibration`, `evaluateCalibration`):** Nya ADaPT-starter börjar i **manuellt läge** under en lugn inkörningsvecka så användaren hinner hitta rätt kroppsställning, vilopuls och starttid (gärna i samråd med läkare eller fysioterapeut).
  - **Tidig avstämning (`early_checkin`):** Visas på startsidan efter första loggade konditionspasset (*För tufft* / *Lagom* / *Kändes lätt*), med direkta 1-trycksjusteringar vid *För tufft* (korta tid, dela i 2 block, sänk steg eller slå på Pacing).
  - **Veckoavstämning (`week_checkin`):** Visas efter ≥7 dagar och ≥2 loggade pass (eller ≥10 dagar) och erbjuder att slå på **Autoläge** om vilopuls/RPE finns på plats och inga färska `worse`-skov loggats. Under inkörningsveckan markeras Autoläge i Inställningar som *rekommenderas efter vecka 1* (mjuk vägledning, ingen hård spärr). Befintliga användare som redan startat före uppdateringen får automatiskt `calibration.status = 'done'` vid laddning.
- **Originalprotokoll & källor (`ProtocolReferencesCard`):** Länkar till University of Utah ADaPT-projektsidan och CHOP Modified Dallas PDF (via Dysautonomia International) finns i *Info / Om appen*, *Inställningar → Program*, *Onboarding*, *ADaPT-startvalet* samt programöversikterna, med tydlig information om att appen är en oberoende digital anpassning och inte en exakt kopia.
- **Båda lägena anpassar sig efter användaren** – samma `evaluateReadiness` läser symtomskattningar och loggade pass. Skillnaden är bara vem som trycker.
- **Manuell:** appen föreslår (bannrar på startsidan) och användaren godkänner. Alla reglage finns.
- **Automatisk:** `autoProgress(state, today)` körs efter `recordSession`, `updateSessionSymptom`, när läget slås på och vid ny dag. Nedtrappning vid `worse` sker direkt, medan **höjningar väntar till minst dagen efter passet (≥1 kalenderdag)** så fördröjd trötthet hinner märkas. I `pacingMode` pausas alla höjningar. Den kräver att senaste konditionspasset har en symtomskattning och körs högst en gång per `pass-id:symtom` (`lastAutoKey`). Åtgärder: `build_duration` → ny tid, `advance_step` → nästa intensitetsnivå, `reduce_splits` → färre block, `worse` → `stepBack`. Kroppsställning (`advance_stage`) och saknad vilopuls kräver alltid användarens bekräftelse. Senaste ändring sparas i `lastAutoChange` och visas på startsidan. Reglagen för tid, intensitet, block och passtyp döljs; uppvärmning/nedvarvning går fortfarande att ändra.

