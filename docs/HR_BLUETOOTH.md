# Bluetooth-pulsmätare och pulslogg

## Vad som stöds
- Web Bluetooth, standardtjänsten Heart Rate (`0x180D`, karakteristik `0x2A37`) + batteri (`0x180F`). Inget Polar-SDK.
- Kompatibla pulsband och klockor som sänder standardtjänsten kan användas, inte bara Polar H10. Klockan måste aktivt sända puls; enbart parkoppling med telefonen räcker inte.
- Fungerar i Chrome/Edge/Samsung Internet på **Android** över HTTPS (Vercel) eller `localhost`. Safari/iOS och Firefox saknar Web Bluetooth – knappen ersätts då av en förklarande text.
- RR-intervall tolkas av parsern (ms) men sparas inte i loggen.

## Flöde
1. Användaren trycker **Anslut pulsmätare** (krav: användargest). Webbläsaren visar väljaren; enheten behålls i minnet tills sidan laddas om.
2. Tappas förbindelsen försöker appen återansluta automatiskt (1, 2, 4 … max 15 s mellanrum, 8 försök) utan ny väljare.
3. I cykeltimern visas live-puls, zonstatus och en minikurva. Pulsen spelas bara in medan timern går.
4. **Zonljud** spelas bara vid bekräftade övergångar. Ingång kräver 2 s inom målzonen och ger en mjuk högre ton. Utgång ger en distinkt lägre ton först efter 8 s minst 3 bpm utanför zongränsen. Exempelvis tystar 123 bpm vid en nedre gräns på 125 tills pulsen stabilt når 122 eller lägre. Om rätt zon aldrig nåtts spelas inget utgångsljud. Övergångarna nollställs per segment och vid betablockerare (RPE styr).
5. Vid "Spara som genomfört" sparas passet i `hr_log_v1` och `avgHr`/`maxHr` läggs i `workoutHistory`.

I konditionstimern kan **Röst** och **Ljud** stängas av var för sig för det pågående passet.
Valen sparas vid återupptagning efter omladdning och återställs för nästa pass; de ändrar inte de
allmänna ljudinställningarna. Dessa inställningar gäller fortfarande som övergräns. Röstknappen
tystar även pågående tal; zonljuden använder ljudkanalen och inga röstmeddelanden. Puls och
zonstatus visas fortfarande.

**Systemavisering** i konditionstimern är ett frivilligt val per pass. När den aktiveras
begär webbläsaren tillstånd och visar en tyst systemavisering med aktivitet, segment,
passets gångna tid, återstående segmenttid, puls (eller att den inte är tillgänglig) och
senaste uppdateringstid. Pulsen kan därmed synas på låsskärmen. Samma avisering ersätts
ungefär varje sekund och vid segmentbyte eller ändrad pulstillgänglighet, medan appen körs.
Om en uppdatering tar längre tid används den senaste väntande informationen. Vid paus,
avslut eller avstängning tas den bort. Tillståndet kan återkallas i webbläsarens inställningar.
När appen är i bakgrunden och ett segmentbyte upptäcks ersätts samma avisering med
aktuellt segment, återstående tid och puls-/RPE-mål. Den kan ge systemljud om **Ljud** är på
och den allmänna timer- och mastervolymen inte är noll. Volymen styrs av Androids
aviseringsinställningar, inte av appens volymreglage. Röstinställningen styr tal separat.

Aviseringen använder en service worker utan cache och kräver HTTPS (eller localhost) samt
stöd och tillstånd för aviseringar. På Android kan Chrome och operativsystemet begränsa
bakgrundskörning, Bluetooth eller visning på låsskärmen: både tid och puls kan bli inaktuella
eller aviseringen försvinna när appen pausas av systemet. Den är inte en tillförlitlig
bakgrundstimer eller säkerhetsvarning. Webbläsaren kan inte garantera en kontinuerligt
räknande systemtimer eller hur den expanderade aviseringen visas. Inte heller segmentaviseringen
kan garanteras om sidan pausats eller stängts; den är inte ett väckarlarm. Uppdateringstiden
visar när informationen senast hämtades. Håll appen aktiv för tillförlitligast uppdatering.

## Logg (`hr_log_v1`)
Max 60 pass. Per pass: `date, code, kind, label, minutes, device, zones` + `summary`:
`avg, max, min, inZonePct, coveragePct, byZone{zone:{avg,max,inZonePct}}, curve[[sek, bpm, zon, status]]` (1 prov / 5 s).

**Jämförelse:** mot senaste pass med samma programkod (`code`), annars senaste av samma typ (`kind`), inom samma aktivitet och cykelställning. Nya poster har `activity` och `position`; äldre utan aktivitet tolkas som cykling med okänd ställning och jämförs inte med en uttryckligt vald ställning. Visas i slutskärmen och i **Inställningar → Puls → Pulshistorik**, där finns även trendgraf för snittpuls i Base Pace och export (sammanfattning CSV, kurvor CSV, JSON). Lägre puls behöver inte bero på bättre kondition; jämför även belastning, läkemedel och andra omständigheter.

En pågående inspelning sparas var 20:e s i `chop_hr_session_v1` så att den överlever en omladdning.

## Begränsningar
- Skärm av/appen i bakgrunden kan få Android att pausa Bluetooth. Wake lock hålls medan timern går; luckor syns som låg `coveragePct`.
- Bara en app i taget kan ofta vara ansluten till bandet – stäng Polar Beat m.fl.
- Ej testat mot ett riktigt band i utvecklingsmiljön (mockad enhet i tester).
