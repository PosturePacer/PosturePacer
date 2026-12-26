# AGENTS.md – PosturePacer

Guide för AI-assistenter och utvecklare som arbetar i detta repo.

## Översikt
Statisk webbapp (PWA-liknande) för strukturerad träning och andning. **Inget byggsteg**: React 18, Babel standalone och Tailwind är självhostade under `js/vendor/`.
Deployas som statisk sajt på **Vercel** (rotkatalogen = output). All data sparas i `localStorage`.

## Filer
| Fil | Innehåll |
|---|---|
| `index.html` | Huvudappen: `WorkoutView`/träningsmotorn (`useWorkoutEngine`), inställningar, `App` (vyer via `view`-state). Övningar och pass ligger i `js/` (se nedan). Ljud: `playTone`, `speakText`. Lagring: `pots_v109`. |
| `js/pots-registry.js` | `window.POTS`: `registerExercises`, `registerPass`, `getPassByName`/`getPassById`, `resolveExercise` (nivåprogression), `estimateSeconds/Minutes`. Kastar vid dubblett-id. Körbar i Node. |
| `js/exercises-legacy.js` | Äldre övningsbank (Pass 2, 3, W, C, BR), flyttad ordagrant. De missförstådda LJ-doserna är ersatta i en egen fil. Sätter `fixedDose` från id-prefixet c/w/br/lj. |
| `js/exercises-groin.js` | Korrigerad konfigurerbar ljumske-rutin, delad mellan Pass LJ och valfri förberedelse före cykling. `window.GroinPrep`. |
| `js/chop-stretch.js` | Rena funktioner för stretchurval efter utförda övningar/aktivitet, tider och väntande sessionsrutiner. `window.ChopStretch`. Se `docs/CHOP_RECOVERY.md`, test: `node tests/recovery.test.js`. |
| `js/exercises-chop-strength.js` | Övningarna för CHOP Styrka A/B (`st_`-prefix, `progression`). |
| `js/passes.js` | Id-listor för äldre pass + registrering av **alla** pass (visas på startsidan i registreringsordning). Här läggs nya pass till. |
| `js/chop-program.js` | CHOP-kalendern (8 månader) som kompakt data + parser → segment. Zoner, RPE, lägen. Exponerar `window.CHOP`. Ren JS, körbar i Node. |
| `js/chop-engine.js` | Progressionslogik (rena funktioner): auto-framflyttning av vilodagar, klarmarkering, fram/bak, missade pass. Lagring: `chop_v1`. Exponerar `window.ChopEngine`. |
| `js/adapt-engine.js` | Stegbaserat alternativ (inspirerat av Utah ADaPT): 5 kroppsställningar (0–4), vilopuls per ställning (+15–20 bpm, +5 bpm per delsteg), ortostatisk Δ, övergångskoll, 7-dagars statistik, fördröjd PEM-symtomskattning. Lagring: `adapt_v1`. Exponerar `window.AdaptEngine`. Ren JS, körbar i Node. |
| `js/ui-shared.jsx`, `js/ui-hr.jsx`, `js/ui-routines.jsx`, `js/ui-adapt.jsx`, `js/ui-chop.jsx`, `js/ui-custom-passes.jsx`, `js/ui-breathing.jsx` | React-komponenter (`type="text/babel"`), uppdelade per ansvarsområde (delade primitiver/backup, puls/historik, rutinspelare/uppvärmning, ADaPT/programväxlare/vilopulsmätare, CHOP/onboarding/konditionstimer, egna pass/AI, andning/HRV-biofeedback). Alla exporterar till `window.ChopUI` i laddningsordning. Timerläge sparas i `chop_timer_v1`. |
| `js/breathing-dsp.js`, `js/breathing-protocols.js` | Signalbehandling för andnings-HRV/resonansfrekvenstest (adaptiv dRR-artefaktfiltrering, 4 Hz PCHIP, Hann-FFT, koherens, PLV, 3-nivåers sensordetektering, Hasuo-uppskattning) + protokoll, mekanikträning, snabba andningspass och lagring (`breathing_v1`). Ren JS (`window.BreathingDSP`, `window.BreathingProtocols`), körbar i Node. Test: `node tests/breathing.test.js`. |
| `docs/CHOP_PROGRAM.md` | Transkriberad kalender från PDF:en + alla tolkningar/antaganden. **Källan för sanning** för programdatan. |
| `docs/ADAPT_PROGRAM.md` | Upplägg, 5 steg, vilopulsformel per ställning, säkerhetskoll, symtomskattning och lagring (`adapt_v1`) för ADaPT-programmet. |
| `docs/CHOP_STRENGTH.md` | Upplägg, ordning, doser och nivåer för CHOP Styrka A/B. |
| `tests/chop.test.js` | Beroendefria tester för CHOP-data + motor: `node tests/chop.test.js`. |
| `tests/adapt.test.js` | Beroendefria tester för ADaPT-motorn (steg, vilopuls, övergångskoll, block/intervaller, readiness, PEM-uppdatering): `node tests/adapt.test.js`. |
| `tests/pots.test.js` | Register, äldre pass oförändrade (mot `tests/fixtures/legacy-snapshot.json`), CHOP Styrka A/B (tid, nivåer, ordning): `node tests/pots.test.js`. |
| `js/hr-bluetooth.js`, `js/hr-analysis.js`, `js/hr-log.js` | Bluetooth-pulsmätare (standardtjänsten Heart Rate, t.ex. Polar H10 eller kompatibel klocka): anslutning + parser, zonstatus/varningar/inspelning, logg (`hr_log_v1`) + jämförelse + export (CSV-celler neutraliseras mot formler). Ren JS (`window.HR`), körbar i Node. Se `docs/HR_BLUETOOTH.md`. |
| `tests/hr.test.js` | Parser, mockad anslutning, analys och logg: `node tests/hr.test.js`. |
| `js/cardio-notifications.js`, `cardio-notification-worker.js` | Valfri systemavisering i konditionstimern (`window.CardioNotifications`) och service worker utan cache/fetch som bara hanterar klick. Workern ligger i roten för scope. Test: `node tests/cardio-notifications.test.js`. |
| `js/i18n.js` | Språkstöd (`sv`/`en`): autodetektering av webbläsarspråk, lagring i `pots_lang_v1`, `window.I18N` (`t`, `setLang`, icke-destruktiva översättare för CHOP, styrka A/B, stretch, ljumske). Körbar i Node. Test: `node tests/i18n.test.js`. |
| `js/day-boundary.js` | Dygnsgräns (standard kl. 03:00, Inställningar → Program, lagring `pots_dayhour_v1`): `DayBoundary.now()/shift()` används för all "idag"-logik (CHOP/ADaPT/Base-motorerna, historikens dagsnycklar, vilodagar) så att pass efter midnatt räknas till föregående dag. Laddas först i `index.html`. Test: `node tests/day-boundary.test.js`. |
| `js/backup.js` | Export/import av all permanent data (`pots_v109`, `chop_v1`, `adapt_v1`, `base_v1`, `hr_log_v1`, `hr_prefs_v1`, `hr_last_device_v1`, `bike_prefs_v1`, `pots_lang_v1`, `pots_theme_v1`, `breathing_v1`) till en JSON-fil, `navigator.storage.persist()`, 14-dagarspåminnelse, `pruneRoutineSnapshots` samt `EXTRA_CLEAR_KEYS` (inkl. `bike_exp_ack_v1`). `window.POTSBackup`. UI: `BackupSettingsSection`/`BackupReminder` i `js/ui-shared.jsx`. Ny lagringsnyckel som ska bevaras vid backup läggs i `KEYS`. Test: `node tests/backup.test.js`. |
| `js/jsx-loader.js` | Latladdar Babel standalone endast vid cachemiss (används vid lokal utveckling utan byggsteg), kompilerar `text/babel`-skript med React-only preset och cachar kompilerad JS i IndexedDB (`pots_jsx_cache_v1`). `?nocache=1` hoppar över cachen (`?cache=1` aktiverar extern cache på localhost). Test: `node tests/jsx-loader.test.js`. |
| `scripts/build-vercel.js` | Beroendefritt byggskript för Vercel (`buildCommand` → `dist/`): förkompilerar alla `text/babel`-skript (externa `ui-*.jsx` + inline-appen) med vendored Babel till vanliga `defer`-skript och utelämnar `babel-standalone` (2.8 MB) från deployen. Källfiler rörs inte, så lokal `npx serve .` fungerar fortsatt utan byggsteg. Test: `node tests/build-vercel.test.js`. |
| `js/vendor/tailwindcss-3.4.17.js` | Låst, oförändrad Tailwind Play-build (MIT, se `tailwindcss-LICENSE.txt`). Hostas själv eftersom Tailwinds CDN saknar CORS och därmed inte kan SRI-kontrolleras. |
| `vercel.json` | Vercel-bygge (`scripts/build-vercel.js` → `dist/`), cache-headers, Permissions-Policy för Bluetooth och säkerhetsheaders (`nosniff`, `no-referrer`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'`). |
| `.vercelignore` | Håller källdokument, docs och tester utanför deployen. |

## Konventioner
- Skriptordning i `index.html`: `i18n.js` → `pots-registry.js` → `exercises-legacy.js` → `exercises-groin.js` → `exercises-chop-strength.js` → `passes.js` → `chop-stretch.js` → `cardio-notifications.js` → `chop-program.js` → `hr-bluetooth.js` → `hr-analysis.js` → `hr-log.js` → `backup.js` → `breathing-dsp.js` → `breathing-protocols.js` → `chop-engine.js` → `adapt-engine.js` → `custom-passes.js` → `jsx-loader.js` → `ui-shared.jsx` → `ui-hr.jsx` → `ui-routines.jsx` → `ui-adapt.jsx` → `ui-chop.jsx` → `ui-custom-passes.jsx` → `ui-breathing.jsx` → huvudskriptet. Varje `ui-*.jsx` är inslagen i en IIFE för att undvika krockande globala `const` och lägger sina exporter på `window.ChopUI`.
- React, ReactDOM och Babel laddas från cdnjs med låst version och `integrity` (SRI). Byts version måste hashen beräknas om (sha384 av exakt fil), annars blockerar webbläsaren skriptet. Lägg inte till olåsta tredjepartsskript.
- Externa `text/babel`-filer hämtas via `fetch` av `js/jsx-loader.js` → appen måste köras över http (`npx serve .`), inte `file://`.
- Höj `?v=N` på script-taggarna vid ändringar för att slå sönder cache i installerade PWA:er och IndexedDB-cachen.
- `exercises-groin.js` laddas före `passes.js`; `chop-stretch.js` före `chop-ui.jsx`. Gemensam `RoutinePlayer` driver förberedelse/stretch, separat från styrkemotorn. Inställningar och väntande stretch ligger i `pots_v109`; behåll vid backup och historikbeskärning.
- UI-text är på **svenska**. Tailwind-klasser ska skrivas som hela strängar (se `COLORS` i `chop-ui.jsx`).
- Startsidan är indelad i fyra tydliga zoner: (1) samlad Aktivitet & Historik (7-dagars dagspiller + senaste pass/puls), (2) CHOP eller ADaPT / dagens plan (med programväxlaren `ProgramSwitchPill` och nivåreglaget `StrengthLevelSlider`) och ev. väntande stretch, (3) Andning & HRV (daglig resonans + 1-trycks lugna andningspass), och (4) Övriga & egna pass, följt av sidfot. Nivå styrka och programval finns även i Inställningar → Program. 
- Ändras programdatan: uppdatera både `docs/CHOP_PROGRAM.md` och `js/chop-program.js`, kör testerna.
- Datum i CHOP-motorn är lokala `YYYY-MM-DD`-strängar; alla motorfunktioner tar valfritt `today` för testbarhet.

## Lägga till ett pass eller en övning
1. Övningar: ny fil i `js/` (eller i en befintlig) som anropar `POTS.registerExercises({...})`; lägg till `<script>` före `passes.js`. Nya id ska inte börja på `c`, `w`, `br` eller `lj` (gamla regeln) – använd eget prefix och `fixedDose: true`.
2. Pass: `POTS.registerPass({ id, name, aliases, ids, subtitle, duration|estimate, tag, tagClass, ... })` i `js/passes.js`. Startsidan, "senast gjord" och mediabiblioteket i Inställningar byggs från registret. `name` är det som sparas i historiken – byt aldrig namn utan att lägga det gamla i `aliases`.
   `showOnHome: false` döljer passkortet som standard. Användaren kan ändra varje pass under Inställningar → Startsida (`settings.homePassVisibility`, per pass-id); använd `POTS.isPassVisibleOnHome` för startsidans urval. CHOP-startknappar och mediebibliotek använder fortfarande hela registret. Övriga inställningar finns under Träning, CHOP, Puls, Ljud, Data och Media.
3. Dosen styrs av `type`/`baseReps`/`baseDuration` (skalas av Träningsnivå) eller, med `fixedDose: true`, av `progression` (`sets/reps/dur` per nivå + `hard`-variant från nivå 4). Passflaggor: `levelScaled` (löser `progression` vid start), `rest` (egna vilotider), `chopStrength` (visas i CHOP-inställningar, `skipKey` per övning), `countsAsChopStrength` (klarmarkerar dagens CHOP-styrka).
4. Kör `node tests/pots.test.js`. Ändras äldre övningsdata medvetet ska `tests/fixtures/legacy-snapshot.json` uppdateras.

## CHOP-flödet i korthet
- `state.idx` = aktuell programdag (0..237), `state.activeFrom` = datum då den blir "dagens".
- Klar träningsdag (alla `parts`: `cardio`/`strength`) → `idx+1`, `activeFrom = imorgon`.
- Vilodagar passeras automatiskt när deras datum passerat (`sync`). Träningsdagar väntar.
- Manuell navigering (`goTo`/`step`/`shiftWeek`/`restartMonth`) nollställer klarmarkeringar från måldagen och framåt.
- När ett pass med `countsAsChopStrength` (CHOP Styrka A/B eller Pass 2) slutförs markeras dagens CHOP-styrka som klar (om den väntar). Nästa A/B väljs av `POTS.nextChopStrengthId(historik)`.
