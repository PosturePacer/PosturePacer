# CHOP – Modified Dallas POTS Exercise Program (strukturerad anpassning)

> **Oberoende verktyg:** PosturePacer är inte en medicinteknisk produkt och har **ingen koppling till eller godkännande från** Children's Hospital of Philadelphia (CHOP) eller University of Utah / Intermountain Health. Innehållet är ett praktiskt tränings- och timerstöd, inte medicinsk rådgivning.


Källa: Det offentligt publicerade CHOP Modified Dallas-schemat (Children's Hospital of Philadelphia, kalender s. 13–20, pulszoner s. 12).
Denna fil är referensen för datan i [`js/chop-program.js`](../js/chop-program.js). Ändras kalendern ska båda uppdateras,
och `node tests/chop.test.js` ska fortfarande gå igenom.

**Apptillägg, inte ändrad kalender:** val av faktisk konditionsaktivitet/cykelställning, valfri
ljumske-förberedelse före cykling och sessionsanpassad stretch efter sparad träning beskrivs i
[CHOP_RECOVERY.md](CHOP_RECOVERY.md). De ändrar inte programdatan, nedvarvningen eller progressionen.

## Notation (samma som i koden)

| Token | Betydelse |
|---|---|
| `WU10` | 10 min uppvärmning (warm up) – mycket lätt, upp mot Base Pace-zonen |
| `BP6` | 6 min Base Pace |
| `R2` | 2 min recovery/aktiv vila mellan block (sakta ner, drick, sluta inte röra dig) |
| `MSS20` | 20 min Maximal Steady State |
| `I5x2` | 5 intervaller × 2 min "all out" (Race Pace) med aktiv vila emellan |
| `CD10` | 10 min nedvarvning (cool down) |
| `REC40` | 40 min Recovery-pass (puls under recovery-gränsen) |
| `S` | Styrketräning |
| `-` | Vilodag (tom ruta i kalendern) |
| `[1 or 2]` | Rekommenderat träningsläge (Training Mode) |

Veckor börjar på **söndag** (som i PDF:en): `Sö Må Ti On To Fr Lö`.

## Träningslägen (Training Modes)

- **Mode 1** – liggande/sittande: recumbent cykel, supine cykling, rodd, simning med platta, sittande stepper
- **Mode 2** – upprätt cykel
- **Mode 3** – gång på band (plant), crosstrainer (stilla armar)
- **Mode 4** – gång på band (lutning), crosstrainer med armar, ev. jogg
- Månad 6–8: inget läge anges – fortsätt mot upprätt i den takt som tolereras

## Pulszoner (standard, utan betablockerare)

| Zon | Puls | RPE |
|---|---|---|
| Base Pace (BP) | 125–145 | 2–4 |
| Maximal Steady State (MSS) | 165–175 | 5–8 |
| Race Pace (RP) | 170–185 | 7–9 |
| Recovery | <125 | 0–2 |

RPE: 0–2 mycket lätt, 3–4 lätt, 5–6 lite hårt, 7–8 mycket hårt, 9–10 hårdast tänkbara.
Med betablockerare: använd RPE i stället för puls.

## Kalender

### Månad 1 (Mode 1)
| V | Sö | Må | Ti | On | To | Fr | Lö |
|---|---|---|---|---|---|---|---|
| 1 | - | WU10 BP3 R2 BP3 CD10 | S | WU10 BP3 R2 BP3 CD10 | S | WU10 BP3 R2 BP3 CD10 | - |
| 2 | - | WU10 BP4 R3 BP4 CD10 | S | WU10 BP4 R3 BP4 CD10 | S | WU10 BP4 R3 BP4 CD10 | - |
| 3 | - | WU10 BP5 R3 BP5 CD10 | S | WU10 BP5 R3 BP5 CD10 | S | WU10 BP5 R3 BP5 CD10 | - |
| 4 | - | WU10 BP6 R3 BP5 CD10 | S | WU10 BP7 R3 BP5 CD10 | S | WU10 BP7 R3 BP5 CD10 | - |

### Månad 2 (Mode 1)
| V | Sö | Må | Ti | On | To | Fr | Lö |
|---|---|---|---|---|---|---|---|
| 1 | - | WU10 BP6 R2 BP6 R2 BP6 CD10 | S | WU10 BP7 R2 BP7 R2 BP7 CD10 | S | WU10 BP8 R2 BP8 R2 BP8 CD10 | - |
| 2 | - | WU10 BP6 R2 BP6 R2 BP6 CD10 | S | WU10 BP5 R2 BP5 R2 BP5 CD10 | S | WU10 BP5 R2 BP5 R2 BP5 CD10 | - |
| 3 | - | WU10 BP10 R3 BP10 CD10 | S | WU10 BP11 R3 BP11 CD10 | S | WU10 BP12 R3 BP12 CD10 | - |
| 4 | - | WU10 BP13 R3 BP13 CD10 | S | WU10 BP14 R3 BP14 CD10 | S | WU10 BP15 R3 BP15 CD10 | - |
| 5 | - | WU10 BP20 CD10 | S | WU10 BP24 CD10 | S | WU10 BP28 CD10 | - |

### Månad 3 (Mode 1)
| V | Sö | Må | Ti | On | To | Fr | Lö |
|---|---|---|---|---|---|---|---|
| 1 | - | WU10 BP30 CD10 | S | WU10 BP30 CD10 | S | WU10 BP30 CD10 | - |
| 2 | - | WU10 BP30 CD10 | S | WU10 BP30 CD10 | S | WU10 MSS20 CD10 | REC40 |
| 3 | - | WU10 BP30 CD10 | S | WU10 BP30 CD10 | S | WU10 BP30 CD10 | - |
| 4 | - | WU10 BP30 CD10 | S | WU10 MSS25 CD10 | REC40 | S | WU10 BP30 CD10 |

### Månad 4
| V | Sö | Må | Ti | On | To | Fr | Lö |
|---|---|---|---|---|---|---|---|
| 1 | - | [1] WU10 BP30 CD10 | S | [2] WU10 BP20 CD10 | S | [2] WU10 BP20 CD10 | - |
| 2 | [1 or 2] WU10 BP30 CD10 | S | [2] WU10 BP30 CD10 | S | [1 or 2] WU10 MSS25 CD10 | [1] REC40 | - |
| 3 | [1 or 2] WU10 BP40 CD10 | S | - | [1 or 2] WU10 MSS30 CD10 | [1] REC40 | S | [1 or 2] WU10 BP35 CD10 |
| 4 | - | S | [1 or 2] WU10 MSS35 CD10 | [1] REC40 | [2 or 3] WU10 BP30 CD10 | S | [1-2] WU10 BP40 CD10 |

### Månad 5
| V | Sö | Må | Ti | On | To | Fr | Lö |
|---|---|---|---|---|---|---|---|
| 1 | - | [2 or 3] WU10 BP35 CD10 | S | [2 or 3] WU10 BP35 CD10 | S | [2 or 3] WU10 BP35 CD10 | - |
| 2 | - | [2 or 3] WU10 BP40 CD10 | S | [3] WU10 **MSS30** CD10 ¹ | [2 or 3] REC40 + S | [2 or 3] WU10 BP35 CD10 | - |
| 3 | - | [2-3] WU10 BP60 CD10 | S | [2 or 3] WU10 **BP30** CD10 ¹ | [3] WU10 MSS35 CD10 | [2 or 3] REC25 + S | [2 or 3] WU10 BP50 CD10 |
| 4 | - | [3] WU10 BP35 CD10 | S | [2 or 3] WU10 BP45 CD10 | [3] WU10 MSS40 CD10 | [2 or 3] REC25 + S | - |

### Månad 6 (valfritt läge)
| V | Sö | Må | Ti | On | To | Fr | Lö |
|---|---|---|---|---|---|---|---|
| 1 | WU10 BP45 CD10 | S | WU10 BP40 CD10 | WU10 BP60 CD10 | S | WU10 BP45 CD10 | - |
| 2 | S | WU10 BP30 CD10 | WU10 I3x1 CD10 REC20 | WU10 BP45 CD10 | S | WU10 MSS30 CD10 | - |
| 3 | S | WU10 BP35 CD10 | WU10 MSS35 CD10 | S | WU10 I4x1 CD10 REC20 | WU10 BP40 CD10 | REC25 |
| 4 | WU10 BP60 CD10 | S | WU10 I5x1 CD10 REC20 | WU10 BP45 CD10 | S | WU10 BP30 CD10 | WU10 MSS30 CD10 |

### Månad 7 (valfritt läge)
| V | Sö | Må | Ti | On | To | Fr | Lö |
|---|---|---|---|---|---|---|---|
| 1 | - | WU10 BP60 CD10 | S | WU10 BP45 CD10 | WU10 BP45 CD10 | S | WU10 BP60 CD10 |
| 2 | S | WU10 I5x2 CD10 REC20 | WU10 BP45 CD10 | WU10 BP40 CD10 | S | WU10 MSS40 CD10 | - |
| 3 | WU10 BP60 CD10 | S | WU10 I5x2 CD10 REC20 | WU10 BP45 CD10 | WU10 I5x2 CD10 REC20 | S | WU10 MSS40 CD10 |
| 4 | WU10 BP60 CD10 | S | WU10 MSS40 CD10 | WU10 BP45 CD10 | WU10 I5x2 CD10 REC20 | S | WU10 BP60 CD10 |

### Månad 8 (valfritt läge)
| V | Sö | Må | Ti | On | To | Fr | Lö |
|---|---|---|---|---|---|---|---|
| 1 | S | WU10 BP45 CD10 | WU10 BP45 CD10 | WU10 BP45 CD10 | S | WU10 MSS40 CD10 | - |
| 2 | WU10 BP60 CD10 | S | WU10 BP45 CD10 | WU10 MSS45 CD10 | WU10 BP45 CD10 | S | WU10 I7x2 CD10 REC20 |
| 3 | S | WU10 I5x3 CD10 REC20 | WU10 BP45 CD10 | WU10 MSS45 CD10 | WU10 BP45 CD10 | WU10 I5x3 CD10 REC20 | S |
| 4 | WU10 BP60 CD10 | S ² | WU10 I10x2 CD10 REC20 | WU10 BP45 CD10 | WU10 MSS45 CD10 | S | WU10 BP60 CD10 |
| 5 | S | WU10 MSS45 CD10 | WU10 BP45 CD10 | S | WU10 BP45 CD10 | WU10 BP45 CD10 | - |

## Tolkningar och antaganden

1. **Tryckfel i månad 5:** "3 min MSS" (v2 ons) tolkas som **30 min MSS** (följs av recovery nästa dag, precis som andra MSS-pass),
   och "3 min Base Pace" (v3 ons) tolkas som **30 min Base Pace**. Ett 3-minuterspass passar inte progressionen.
2. "Weight Training" (månad 8 v4 må) = styrketräning.
3. **"5–10 min" uppvärmning/nedvarvning i månad 1** → appen använder 10 min.
4. **Intervaller (`NxM`)**: M min "all out" mot Race Pace. PDF:en anger 1 min aktiv vila för 1-minutsintervaller. För 2- och
   3-minutersintervaller använder appen **vila = intervallens längd** (`INTERVAL_REST_FACTOR` i koden). Ingen vila efter sista
   intervallen – där går man direkt till nedvarvning. Efter nedvarvningen följer ett 20 min Recovery-pass.
5. Recovery mellan Base Pace-block (`R`) = aktiv vila: puls under Base Pace, sluta inte röra dig.
6. Dagar med både cardio och styrka (t.ex. M5 v2 to) räknas som klara först när båda delarna är gjorda.
7. Månad 3 anger "Training Mode 2 = upright bike" i fotnoten men använder bara Mode 1 i kalendern.
8. Vissa MSS-pass i månad 6–8 följs inte av recovery nästa dag i PDF:en (t.ex. M6 v2 fr följs av vila). Kalendern följs som den är.

## Regler och vägledning i appen

- Efter **MSS** ska alltid ett **Recovery**-pass göras nästa dag.
- Försök att inte ta mer än **2 vilodagar** i rad. Vid pauser eller skov erbjuder appen mjuka omstartsförslag (göra om veckan, backa 1 vecka eller börja om månaden) utan tvång.
- Hoppa **aldrig** över uppvärmning och nedvarvning. Nedvarvning: ta bort motståndet och sakta ner. I månad 1 påminner appen om att uppvärmning/nedvarvning (PDF:ens "5–10 min") kan kortas via `⚙`.
- Undvik träning i värme.
- **Övergången från liggande/tillbakalutad till sittande och upprätt (månad 4–5):** Kalendern är en riktlinje, inte en tvingande tidplan. Läge 1 klumpar ihop helt liggande och sittande, medan nyare POTS-rehab (t.ex. Utah ADaPT, Dysautonomia Clinic) skiljer tydligare på liggande → halvlutad → sittande → stående. Appen ger därför vägledning före passet och i schemat:
  - Byt först när nuvarande ställning tolereras stabilt (minst ~3 pass/vecka utan tilltagande yrsel eller krasch dagen efter).
  - Om du inte är redo: stanna i Läge 1, dela upp passet (t.ex. 5–10 min upprätt + resten tillbakalutad), styr efter **RPE/samtalstest** (eftersom vilopulsen naturligt stiger i upprätt läge), eller upprepa vecka/månad 3.
  - Samma princip gäller första **MSS**-passen (månad 3) och **intervaller** (månad 6–8): korta blocket eller kör Base Pace om hög intensitet ger skov.
  - **PEM/ME-varning:** Kraschar symtomen kraftigt 12–48 timmar efter passet ska man inte pressa igenom programmet, utan backa dos/ställning och rådgöra med läkare eller fysioterapeut.
- **Veckoflexibilitet & återställning (`ChopEngine`):** Inom aktuell 7-dagarsvecka kan man välja en annan dag utan att radera redan klarmarkerade pass (`selectDay` / `keepDone`) och bocka av veckans styrka direkt från schemat (`completePartAt`). `weekStatus()` bevakar CHOP:s 2-dagarsregel (högst 2 vilodagar i rad), 7-dagarsfönster och minst 1 dags vila mellan styrkepass, och `missedInfo()` visar verkligt antal dagar sedan senaste pass (`daysSinceLast`). Senaste passet idag kan ångras (`undoLastToday` / `undoPart`).
- **Konditionslägen, anpassning & återhämtning:** Aktiviteter omfattar cykling, rodd, simning, sittande stepper, crosstrainer, gång och jogg (med `Läge 4` dokumenterat i `MODE_INFO` och varning om upprätt läge väljs i månad 1–3). Före passet går det att tillfälligt korta huvudblock (100/75/50 %), köra MSS/intervaller som Base Pace, öka intervallvila (1×/1,5×/2×) eller göra intervallernas `REC20` separat (`buildCardioSegments`), samt spara delvis genomförda pass (≥60 s) med bevarad pulsdata. Nedvarvning och aktiv vila straffbedöms inte mot pulstak i `hr-analysis.js`; i stället beräknas pulsfall (`hrRecovery` efter 1 och 2 min). Manuell 15-sekunders pulsräknare finns när pulsband saknas. Efter CHOP-konditionspass erbjuds valfri RPE- (1–10) och symtommarkering, och månad 1–2 visar förväntansråd (`EXPECTATIONS_GUIDE`).

