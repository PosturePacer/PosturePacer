/*
 * Egna pass: byggare, AI-import från bild/text, AI-bild och AI-skiss (SVG).
 * Kräver js/ui-shared.jsx och js/custom-passes.js före i index.html.
 */
(function () {
  const { useState, useEffect, useRef, useMemo, useCallback } = React;
  const I18N = window.I18N;
  const { BackIcon, askConfirm, tr, useLang } = window.ChopUI;

  function CustomPassBuilderView({ initialPass = null, onSave, onDelete, onClose }) {
    const CP = window.CustomPasses;
    const lang = useLang();
    const isEditing = !!initialPass;
    const [tab, setTab] = useState(isEditing ? 'edit' : 'import');
    const [passName, setPassName] = useState(initialPass ? initialPass.name : '');
    const [subtitle, setSubtitle] = useState(initialPass ? (initialPass.subtitle || '') : tr('Eget program', 'Custom program'));
    const [setRest, setSetRest] = useState(initialPass ? (initialPass.setRest || 30) : 30);
    const [exRest, setExRest] = useState(initialPass ? (initialPass.exRest || 45) : 45);
    const [items, setItems] = useState(() => (
      initialPass && Array.isArray(initialPass.exercises) && initialPass.exercises.length
        ? initialPass.exercises.map(e => ({ ...e }))
        : [CP.createEmptyExercise(0)]
    ));

    // Import-state
    const [copiedPrompt, setCopiedPrompt] = useState(false);
    const [jsonInput, setJsonInput] = useState('');
    const [importError, setImportError] = useState(null);
    const [importSuccess, setImportSuccess] = useState(null);

    // Valfri egen Gemini API-nyckel (sparas bara lokalt i användarens webbläsare)
    const [geminiKey, setGeminiKey] = useState(() => CP.getGeminiKey());
    const [keyDraft, setKeyDraft] = useState(() => CP.getGeminiKey());
    const [showKeyBox, setShowKeyBox] = useState(false);
    const [aiBusy, setAiBusy] = useState(false);
    const [photoConsent, setPhotoConsent] = useState(false);
    const [privacyAck, setPrivacyAck] = useState(() => {
      try { return localStorage.getItem('pots_ai_privacy_ack_v1') === '1'; } catch (e) { return false; }
    });
    const [showPrivacyInfo, setShowPrivacyInfo] = useState(() => {
      try { return localStorage.getItem('pots_ai_privacy_ack_v1') !== '1'; } catch (e) { return true; }
    });
    const [saveError, setSaveError] = useState(null);

    const acknowledgePrivacy = () => {
      try { localStorage.setItem('pots_ai_privacy_ack_v1', '1'); } catch (e) {}
      setPrivacyAck(true);
      setShowPrivacyInfo(false);
    };

    const estMinutes = useMemo(() => {
      try {
        const valid = items.filter(e => String(e.name || '').trim());
        if (!valid.length) return 0;
        return CP.toWorkoutSpec({ id: initialPass ? initialPass.id : 'preview', name: passName || 'Pass', setRest, exRest, exercises: valid }).estimatedMinutes;
      } catch (e) { return 0; }
    }, [items, passName, setRest, exRest, initialPass]);

    const applyParsedPass = (parsed) => {
      setPassName(parsed.name);
      setSubtitle(parsed.subtitle || tr('Eget program', 'Custom program'));
      setSetRest(parsed.setRest || 30);
      setExRest(parsed.exRest || 45);
      setItems(parsed.exercises.map(e => ({ ...e })));
      setImportError(null);
      setImportSuccess(tr(
        `Tolkade ${parsed.exercises.length} övning${parsed.exercises.length === 1 ? '' : 'ar'}! Kontrollera alltid set, reps, tider och instruktioner mot ditt originalprogram innan du sparar — AI kan tolka fel.`,
        `Parsed ${parsed.exercises.length} exercise${parsed.exercises.length === 1 ? '' : 's'}! Always check sets, reps, timings and instructions against your original program before saving — AI can make mistakes.`
      ));
      setTab('edit');
    };

    const handleCopyPrompt = async () => {
      const promptText = CP.getAiPrompt ? CP.getAiPrompt(lang) : CP.AI_PROMPT;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(promptText);
        } else {
          const ta = document.createElement('textarea');
          ta.value = promptText;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        setCopiedPrompt(true);
        setTimeout(() => setCopiedPrompt(false), 2500);
      } catch (e) {
        setImportError(tr('Kunde inte kopiera automatiskt. Markera och kopiera texten manuellt.', 'Could not copy automatically. Select and copy the text manually.'));
      }
    };

    const handleParseJson = () => {
      try {
        const parsed = CP.parseImportedPass(jsonInput);
        applyParsedPass(parsed);
      } catch (e) {
        setImportError(e.message || tr('Kunde inte tolka svaret.', 'Could not parse the response.'));
      }
    };

    const handleSaveKey = () => {
      const clean = keyDraft.trim();
      if (!clean) return;
      CP.setGeminiKey(clean);
      setGeminiKey(clean);
      setShowKeyBox(false);
      setImportError(null);
    };

    const handlePhotoWithGemini = async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!file) return;
      setAiBusy(true);
      setImportError(null);
      setImportSuccess(null);
      try {
        const compressed = await CP.compressImageFile(file, 1280, 0.8);
        const parsed = await CP.parseImageWithGemini(geminiKey, compressed.base64, compressed.mimeType);
        applyParsedPass(parsed);
      } catch (e) {
        setImportError(e.message || tr('Kunde inte tolka bilden.', 'Could not parse the image.'));
      } finally {
        setAiBusy(false);
      }
    };

    const updateItem = (idx, patch) => {
      setItems(prev => prev.map((it, i) => i === idx ? { ...it, ...patch } : it));
    };

    const moveItem = (idx, dir) => {
      setItems(prev => {
        const nextIdx = idx + dir;
        if (nextIdx < 0 || nextIdx >= prev.length) return prev;
        const copy = prev.slice();
        const tmp = copy[idx];
        copy[idx] = copy[nextIdx];
        copy[nextIdx] = tmp;
        return copy;
      });
    };

    const removeItem = (idx) => {
      setItems(prev => prev.length <= 1 ? [CP.createEmptyExercise(0)] : prev.filter((_, i) => i !== idx));
    };

    const [imgBusy, setImgBusy] = useState(null);
    const [imgError, setImgError] = useState(null);

    const handleExerciseImageFile = async (idx, ev) => {
      const file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!file) return;
      try {
        const compressed = await CP.compressImageFile(file, 480, 0.72);
        updateItem(idx, { image: compressed.dataUrl });
        setImgError(null);
      } catch (e) {
        setSaveError(e.message || tr('Kunde inte ladda bilden.', 'Could not load the image.'));
      }
    };

    const looksLikeSensitiveText = (text) => {
      const s = String(text || '');
      if (!s) return false;
      if (/\b(?:\d{6}|\d{8})[-+]\d{4}\b/.test(s)) return true; // svenskt personnummer
      if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(s)) return true; // e-post
      if (/(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{3}[\s.-]?\d{2,4}\b/.test(s) && s.replace(/\D/g, '').length >= 9) return true; // telefon
      return false;
    };

    const handleGenerateExerciseVisual = async (idx, mode) => {
      const ex = items[idx];
      if (!ex || imgBusy) return;
      if (!geminiKey) {
        setImgError({ idx, message: tr('Lägg in din Gemini API-nyckel under fliken Foto / AI-import först.', 'Add your Gemini API key under the Photo / AI import tab first.') });
        return;
      }
      if (!privacyAck) {
        const ok = await askConfirm({
          title: tr('Skicka övningstext till Google Gemini?', 'Send exercise text to Google Gemini?'),
          message: tr(
            'Övningens namn, position och instruktionstext skickas direkt från din enhet till Google Gemini via din egen API-nyckel. På Googles gratisnivå kan inskickad text loggas och användas för produktförbättring — undvik personuppgifter eller känsliga journalanteckningar.',
            'This exercise name, posture, and instruction text will be sent directly from your device to Google Gemini using your own API key. Under Google’s free tier, submitted text may be logged and used to improve Google products — avoid personal identifiers or sensitive clinical notes.'
          ),
          confirmLabel: tr('Jag förstår – fortsätt', 'I understand — continue')
        });
        if (!ok) return;
        acknowledgePrivacy();
      }
      if (looksLikeSensitiveText(`${ex.name || ''} ${ex.instruction || ''}`)) {
        const okSensitive = await askConfirm({
          title: tr('Möjliga personuppgifter upptäcktes', 'Possible personal details detected'),
          message: tr(
            'Övningstexten ser ut att innehålla något som liknar ett personnummer, e-postadress eller telefonnummer. Vill du verkligen skicka den till Google Gemini? Vi rekommenderar att du tar bort personuppgifter först.',
            'The exercise text appears to contain something resembling an ID number, email address, or phone number. Are you sure you want to send it to Google Gemini? We recommend removing personal details first.'
          ),
          confirmLabel: tr('Skicka ändå', 'Send anyway'),
          tone: 'warning'
        });
        if (!okSensitive) return;
      }
      setImgError(null);
      setImgBusy({ idx, mode });
      try {
        if (mode === 'image') {
          const rawUrl = await CP.generateExerciseImage(geminiKey, ex);
          const compactUrl = await CP.compressDataUrl(rawUrl, 480, 0.76);
          updateItem(idx, { image: compactUrl });
        } else {
          const svgUrl = await CP.generateExerciseSvg(geminiKey, ex);
          updateItem(idx, { image: svgUrl });
        }
      } catch (e) {
        setImgError({ idx, message: e.message || tr('Kunde inte generera bild.', 'Could not generate image.') });
      } finally {
        setImgBusy(null);
      }
    };

    const handleSave = () => {
      setSaveError(null);
      try {
        const cleanName = passName.trim();
        if (!cleanName) throw new Error(tr('Ange ett namn på passet.', 'Enter a workout name.'));
        const valid = items.filter(e => String(e.name || '').trim());
        if (!valid.length) throw new Error(tr('Lägg till minst en övning med namn.', 'Add at least one exercise with a name.'));
        const normalized = CP.normalizePass({
          id: initialPass ? initialPass.id : undefined,
          name: cleanName,
          subtitle: subtitle.trim() || tr('Eget program', 'Custom program'),
          setRest,
          exRest,
          exercises: valid
        }, { allowHttps: true });
        onSave(normalized);
      } catch (e) {
        setSaveError(e.message || tr('Kunde inte spara passet.', 'Could not save workout.'));
      }
    };

    const handleDelete = async () => {
      if (!initialPass || !onDelete) return;
      if (await askConfirm({
        title: tr(`Ta bort "${initialPass.name}"?`, `Delete "${initialPass.name}"?`),
        message: tr('Det egna passet tas bort från startsidan. Din tidigare träningshistorik finns kvar.', 'This custom workout will be removed from the home screen. Your past workout history is preserved.'),
        confirmLabel: tr('Ta bort', 'Delete'),
        tone: 'danger'
      })) {
        onDelete(initialPass.id);
      }
    };

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-y-auto scrollbar-hide text-left">
        <header className="flex items-center justify-between mb-4 shrink-0">
          <div className="flex items-center">
            <button type="button" aria-label={tr('Tillbaka', 'Back')} onClick={onClose} className="p-2 -ml-2 rounded-full mr-2 hover:bg-white/5"><BackIcon /></button>
            <h1 className="text-sm font-bold uppercase text-white/65 tracking-widest">
              {isEditing ? tr('Redigera eget pass', 'Edit custom workout') : tr('Skapa eget pass', 'Create custom workout')}
            </h1>
          </div>
          {estMinutes > 0 && (
            <span className="text-[10px] font-mono pt-tint-fjord px-2.5 py-1 rounded-full">
              ~{estMinutes} min
            </span>
          )}
        </header>

        {/* FLIKAR: FOTO / AI-IMPORT  vs  REDIGERA / MANUELLT */}
        <div role="tablist" aria-label={tr('Skapa pass-läge', 'Workout builder mode')} className="grid grid-cols-2 gap-1 p-1 rounded-[16px] pt-surface-soft border border-white/10 mb-4 shrink-0">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'import'}
            onClick={() => setTab('import')}
            className={`py-2 rounded-[12px] text-[11px] font-bold transition-all ${tab === 'import' ? 'pt-tint-fjord' : 'pt-ink-2 hover:pt-ink border border-transparent'}`}
          >
            {tr('📷 Foto / AI-import', '📷 Photo / AI import')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'edit'}
            onClick={() => setTab('edit')}
            className={`py-2 rounded-[12px] text-[11px] font-bold transition-all ${tab === 'edit' ? 'pt-tint-fjord' : 'pt-ink-2 hover:pt-ink border border-transparent'}`}
          >
            {tr('✏️ Övningar', '✏️ Exercises')} ({items.filter(e => String(e.name || '').trim()).length})
          </button>
        </div>

        {tab === 'import' ? (
          <div className="flex flex-col gap-3.5 pb-6">
            {/* INTEGRITET & HÄLSODATA */}
            {!privacyAck || showPrivacyInfo ? (
              <section className="rounded-[20px] pt-tint-sand p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] font-bold uppercase tracking-widest pt-eyebrow-strength">{tr('⚠ Integritet & hälsodata', '⚠ Privacy & health data')}</div>
                  {privacyAck && (
                    <button type="button" onClick={() => setShowPrivacyInfo(false)} className="text-[10px] font-bold pt-text-sand opacity-80 hover:opacity-100">
                      {tr('Dölj ▲', 'Hide ▲')}
                    </button>
                  )}
                </div>
                <p className="text-[11px] pt-text-sand opacity-90 leading-relaxed">
                  {I18N && I18N.isEn()
                    ? <>The app stores everything locally on your device and does not share data itself. If you choose to parse an image with an external AI service (e.g. Gemini or ChatGPT), the image is processed by that provider under their terms. AI can make mistakes — always check all exercises, doses and timings against your original program before exercising. Usage is completely optional and at your own responsibility. You can always enter exercises manually under the <b>Exercises</b> tab.</>
                    : <>Appen lagrar allt lokalt på din enhet och delar ingen data själv. Om du väljer att tolka en bild med en extern AI-tjänst (t.ex. Gemini eller ChatGPT) tas bilden emot av den externa leverantören enligt deras villkor. AI kan läsa fel — kontrollera alltid alla övningar, doser och tider mot ditt originalprogram innan du tränar. Användningen är helt frivillig och sker på eget ansvar. Du kan alltid skriva in övningarna manuellt under fliken <b>Övningar</b>.</>}
                </p>
                <div className="text-[10px] font-bold uppercase tracking-wider pt-eyebrow-strength pt-0.5">{tr('Viktigt innan du fotar eller laddar upp:', 'Important before photographing or uploading:')}</div>
                <ul className="text-[11px] pt-text-sand opacity-85 space-y-1 leading-snug list-disc pl-4">
                  <li>{I18N && I18N.isEn()
                    ? <><b>Always cover or crop out</b> personal and sensitive data — both your own (name, ID numbers, diagnosis, medical notes, QR codes) and <b>other people&apos;s details</b> (doctor, physiotherapist, or clinic names) — before sending an image to an external AI.</>
                    : <><b>Täck alltid över eller beskär bort</b> personuppgifter och känslig information — både dina egna (namn, personnummer, diagnos, journaltext, QR-koder) och <b>andra personers uppgifter</b> (namn på läkare, fysioterapeut eller klinik) — innan bilden skickas till en extern AI.</>}</li>
                  <li>{tr('Beskär bilden hårt så att enbart själva övningarna, set och reps syns.', 'Crop tightly so only the exercises, sets, and reps are visible.')}</li>
                  <li>{tr('Ladda inte upp skärmdumpar från patientportaler eller journalappar där person- eller vårdgivaruppgifter syns.', 'Do not upload screenshots from patient portals or medical apps where personal or clinician details appear.')}</li>
                  <li>{tr('Valda bilder komprimeras om lokalt på enheten innan uppladdning, vilket tar bort EXIF-/GPS-metadata från kameran — men synlig text i själva bilden måste ändå täckas över.', 'Selected photos are re-encoded locally on your device before upload, stripping camera EXIF/GPS metadata — however, visible text inside the image must still be covered.')}</li>
                </ul>
                {!privacyAck ? (
                  <button
                    type="button"
                    onClick={acknowledgePrivacy}
                    className="w-full mt-1 py-2.5 rounded-[12px] pt-btn-sand text-[11px] font-black uppercase tracking-widest active:scale-[0.98] transition-all"
                  >
                    {tr('Jag förstår och döljer känsliga uppgifter', 'I understand and will hide personal details')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      try { localStorage.removeItem('pots_ai_privacy_ack_v1'); } catch (e) {}
                      setPrivacyAck(false);
                      setPhotoConsent(false);
                      setShowPrivacyInfo(true);
                    }}
                    className="w-full mt-1 py-2 rounded-[12px] bg-white/[0.06] border border-white/10 text-[10px] font-bold text-white/75 hover:text-white active:scale-[0.98] transition-all"
                  >
                    {tr('Återkalla AI-samtycke', 'Revoke AI consent')}
                  </button>
                )}
              </section>
            ) : (
              <button
                type="button"
                aria-expanded={showPrivacyInfo}
                onClick={() => setShowPrivacyInfo(true)}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[14px] pt-tint-sand text-[10px] font-bold hover:opacity-90 transition-opacity"
              >
                <span>{tr('⚠ Integritet & regler vid foto', '⚠ Privacy & photo rules')}</span>
                <span className="opacity-70">{tr('Visa ▼', 'Show ▼')}</span>
              </button>
            )}

            {privacyAck && (
              <React.Fragment>
                {/* DIREKTKAMERA OM EGEN GEMINI-NYCKEL ÄR SPARAD */}
                {geminiKey && (
                  <section className="glass-card rounded-[22px] p-4 space-y-3 pt-border-sage">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-widest pt-eyebrow-rest">{tr('Direktkamera · Egen Gemini-nyckel', 'Direct photo · Own Gemini key')}</span>
                      <button type="button" onClick={() => setShowKeyBox(v => !v)} className="text-[10px] text-white/60 hover:text-white underline">
                        {tr('Ändra nyckel', 'Change key')}
                      </button>
                    </div>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={photoConsent}
                      onClick={() => setPhotoConsent(v => !v)}
                      className="w-full text-left flex items-start gap-2.5 text-[11px] text-white/75 leading-snug select-none active:scale-[0.99] transition-all"
                    >
                      <span className={`mt-0.5 w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                        photoConsent
                          ? 'pt-tint-sage'
                          : 'bg-white/[0.06] border-white/25 text-transparent'
                      }`} aria-hidden="true">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                      </span>
                      <span>{tr('Jag förstår att bilden skickas till en extern AI-tjänst (Google Gemini) på eget ansvar och har täckt över person- och journaluppgifter.', 'I understand the photo is sent to an external AI service (Google Gemini) at my own responsibility and I have covered personal/medical details.')}</span>
                    </button>
                    <label className={`glass-primary w-full py-3.5 px-4 rounded-[16px] flex items-center justify-center gap-2 text-xs font-black uppercase tracking-wider text-white transition-all focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--pt-fjord)] ${aiBusy || !photoConsent ? 'opacity-45 pointer-events-none' : 'cursor-pointer active:scale-[0.98]'}`}>
                      <span>{aiBusy ? tr('Tolkar övningar från bilden…', 'Parsing exercises from image…') : tr('🖼 Välj bild på fysiopapper', '🖼 Choose photo of exercise sheet')}</span>
                      <input type="file" accept="image/*" className="sr-only" disabled={aiBusy || !photoConsent} onChange={handlePhotoWithGemini} />
                    </label>
                    <p className="text-[10px] text-white/60 leading-relaxed">
                      {tr('Bilden skickas direkt från din enhet till Gemini med din egen nyckel (passerar aldrig någon annan server).', 'The image is sent directly from your device to Gemini using your own key (never passes through any other server).')}
                    </p>
                  </section>
                )}

                {/* GRATIS 3-STEG MED VALFRI AI-APP (INGEN NYCKEL KRÄVS) */}
                <section className="glass-card rounded-[22px] p-4 space-y-3">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest pt-eyebrow-cardio">{tr('Gratis import via valfri AI-app', 'Free import via any AI app')}</div>
                    <p className="text-[11px] text-white/65 mt-1 leading-relaxed">
                      {tr('Fungerar utan konto eller API-nyckel. Använd din vanliga Gemini-, ChatGPT- eller Claude-app på mobilen.', 'Works without an account or API key. Use your regular Gemini, ChatGPT, or Claude app on your phone.')}
                    </p>
                  </div>

                  <div className="space-y-2.5 text-[12px] text-white/80">
                    <div className="flex items-center justify-between gap-2 pt-surface-soft rounded-[14px] p-3">
                      <span><b className="pt-eyebrow-cardio">1.</b> {tr('Kopiera instruktionen', 'Copy the prompt')}</span>
                      <button
                        type="button"
                        onClick={handleCopyPrompt}
                        className={`px-3 py-1.5 rounded-[10px] text-[10px] font-bold uppercase tracking-wider transition-all ${copiedPrompt ? 'pt-tint-sage' : 'glass-btn text-white/85'}`}
                      >
                        {copiedPrompt ? tr('✓ Kopierad!', '✓ Copied!') : tr('Kopiera prompt', 'Copy prompt')}
                      </button>
                    </div>
                    <div className="pt-surface-soft rounded-[14px] p-3 text-[11px] text-white/75 leading-relaxed">
                      <b className="pt-eyebrow-cardio">2.</b> {tr('Öppna Gemini/ChatGPT, fota eller ladda upp ditt fysiopapper och klistra in prompten.', 'Open Gemini/ChatGPT, photograph or upload your exercise sheet and paste the prompt.')}
                    </div>
                    <div className="pt-surface-soft rounded-[14px] p-3 space-y-2">
                      <div className="text-[11px] text-white/75"><b className="pt-eyebrow-cardio">3.</b> {tr('Klistra in JSON-svaret här:', 'Paste the JSON response here:')}</div>
                      <textarea
                        rows={5}
                        aria-label={tr('Klistra in JSON-svar från AI-appen', 'Paste JSON response from AI app')}
                        value={jsonInput}
                        onChange={e => { setJsonInput(e.target.value); setImportError(null); }}
                        placeholder={tr('{"name": "Fysio · Knä", "exercises": [...]}', '{"name": "PT · Knee", "exercises": [...]}')}
                        className="glass-input w-full rounded-[12px] p-2.5 text-[11px] font-mono text-white/90 placeholder:text-white/35 outline-none pt-focus-fjord"
                      />
                      <button
                        type="button"
                        onClick={handleParseJson}
                        disabled={!jsonInput.trim()}
                        className="glass-primary w-full py-2.5 rounded-[12px] text-[11px] font-black uppercase tracking-widest text-white disabled:opacity-35 active:scale-[0.98] transition-all"
                      >
                        {tr('Tolka övningar ›', 'Parse exercises ›')}
                      </button>
                    </div>
                  </div>
                </section>

                {/* VALFRI EGEN GEMINI-NYCKEL */}
                <section className="glass-card rounded-[20px] p-4 space-y-2.5">
                  <button
                    type="button"
                    aria-expanded={showKeyBox}
                    onClick={() => setShowKeyBox(v => !v)}
                    className="w-full flex items-center justify-between text-left"
                  >
                    <span className="text-[11px] font-bold text-white/75">
                      {geminiKey ? tr('🔑 Egen Gemini API-nyckel (sparad lokalt)', '🔑 Own Gemini API key (saved locally)') : tr('🔑 Vill du fota direkt i appen? (egen gratis Gemini-nyckel)', '🔑 Want to scan photos directly in-app? (free Gemini key)')}
                    </span>
                    <span aria-hidden="true" className="text-white/55 text-xs">{showKeyBox ? '▲' : '▼'}</span>
                  </button>
                  {showKeyBox && (
                    <div className="space-y-2.5 pt-1">
                      <p className="text-[10px] text-white/60 leading-relaxed">
                        {tr(
                          'Skapa en gratis nyckel på Google AI Studio och klistra in den här. Nyckeln sparas bara i din egen webbläsare och följer inte med vid backup. Obs: på Google AI Studios gratisnivå kan Google logga, granska och träna på inskickade bilder och texter — fota aldrig namn, personnummer eller journaluppgifter.',
                          'Create a free key at Google AI Studio and paste it here. The key is stored only in your browser and is not included in backups. Note: under Google AI Studio’s free tier, Google may log, review, and train on submitted prompts and images — never upload names, IDs, or medical records.'
                        )}
                      </p>
                      <a
                        href="https://aistudio.google.com/apikey"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="glass-btn w-full py-2 px-3 rounded-[12px] text-[10px] font-bold uppercase tracking-wider pt-text-fjord hover:opacity-90 flex items-center justify-center gap-1.5"
                      >
                        <span>{tr('Öppna Google AI Studio', 'Open Google AI Studio')}</span>
                        <span aria-hidden="true">↗</span>
                      </a>
                      <input
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        aria-label={tr('Gemini API-nyckel', 'Gemini API key')}
                        value={keyDraft}
                        onChange={e => setKeyDraft(e.target.value)}
                        placeholder={tr('Klistra in din nyckel (AIza...)', 'Paste your key (AIza...)')}
                        className="glass-input w-full rounded-[12px] px-3 py-2 text-xs text-white placeholder:text-white/35 outline-none pt-focus-fjord"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={!keyDraft.trim()}
                          onClick={handleSaveKey}
                          className="glass-primary flex-1 py-2 rounded-[12px] text-[10px] font-black uppercase tracking-wider text-white disabled:opacity-35"
                        >
                          {tr('Spara nyckel', 'Save key')}
                        </button>
                        {geminiKey && (
                          <button type="button" onClick={() => { setKeyDraft(''); CP.setGeminiKey(''); setGeminiKey(''); setPhotoConsent(false); setShowKeyBox(false); }} className="glass-btn px-3 py-2 rounded-[12px] text-[10px] font-bold uppercase tracking-wider pt-text-coral">
                            {tr('Ta bort', 'Remove')}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </section>

                {importError && (
                  <div role="alert" className="rounded-[16px] pt-tint-coral p-3 text-xs">
                    {importError}
                  </div>
                )}
              </React.Fragment>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3.5 pb-8">
            {importSuccess && (
              <div role="status" className="rounded-[16px] pt-tint-sage p-3 text-xs">
                ✓ {importSuccess}
              </div>
            )}

            {/* PASSINFO */}
            <section className="glass-card rounded-[22px] p-4 space-y-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-white/45">{tr('Passdetaljer', 'Workout details')}</div>
              <label className="block text-[11px] text-white/65">
                {tr('Passnamn', 'Workout name')}
                <input
                  type="text"
                  value={passName}
                  onChange={e => setPassName(e.target.value)}
                  placeholder={tr('t.ex. Fysio · Knä & Höft', 'e.g. PT · Knee & Hip')}
                  className="glass-input w-full rounded-[12px] px-3 py-2 mt-1 text-sm text-white placeholder:text-white/25 outline-none pt-focus-fjord"
                />
              </label>
              <label className="block text-[11px] text-white/65">
                {tr('Undertitel', 'Subtitle')}
                <input
                  type="text"
                  value={subtitle}
                  onChange={e => setSubtitle(e.target.value)}
                  placeholder={tr('t.ex. Fysioterapeutens program', "e.g. Physiotherapist's program")}
                  className="glass-input w-full rounded-[12px] px-3 py-2 mt-1 text-xs text-white placeholder:text-white/25 outline-none pt-focus-fjord"
                />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11px] text-white/65">
                  {tr('Setvila (s)', 'Set rest (s)')}
                  <input
                    type="number" min={5} max={120} step={5}
                    value={setRest}
                    onChange={e => setSetRest(Number(e.target.value) || 30)}
                    className="glass-input w-full rounded-[12px] px-3 py-2 mt-1 text-xs font-semibold text-white tabular-nums outline-none"
                  />
                </label>
                <label className="block text-[11px] text-white/65">
                  {tr('Övningsvila (s)', 'Exercise rest (s)')}
                  <input
                    type="number" min={5} max={180} step={5}
                    value={exRest}
                    onChange={e => setExRest(Number(e.target.value) || 45)}
                    className="glass-input w-full rounded-[12px] px-3 py-2 mt-1 text-xs font-semibold text-white tabular-nums outline-none"
                  />
                </label>
              </div>
            </section>

            {/* ÖVNINGSLISTA */}
            {items.map((item, idx) => (
              <section key={item.id || idx} className="glass-card rounded-[22px] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest pt-eyebrow-cardio">{tr('Övning', 'Exercise')} {idx + 1}</span>
                  <div className="flex items-center gap-1">
                    <button type="button" disabled={idx === 0} onClick={() => moveItem(idx, -1)} aria-label={tr('Flytta upp', 'Move up')} className="w-7 h-7 rounded-lg glass-btn text-xs text-white/70 disabled:opacity-25">↑</button>
                    <button type="button" disabled={idx === items.length - 1} onClick={() => moveItem(idx, 1)} aria-label={tr('Flytta ner', 'Move down')} className="w-7 h-7 rounded-lg glass-btn text-xs text-white/70 disabled:opacity-25">↓</button>
                    <button type="button" onClick={() => removeItem(idx)} aria-label={tr('Ta bort övning', 'Remove exercise')} className="w-7 h-7 rounded-lg glass-btn text-xs pt-text-coral opacity-80 hover:opacity-100">✕</button>
                  </div>
                </div>

                <input
                  type="text"
                  aria-label={tr(`Övningsnamn ${idx + 1}`, `Exercise ${idx + 1} name`)}
                  value={item.name}
                  onChange={e => updateItem(idx, { name: e.target.value })}
                  placeholder={tr('Övningsnamn, t.ex. Höftlyft', 'Exercise name, e.g. Glute Bridge')}
                  className="glass-input w-full rounded-[12px] px-3 py-2 text-sm font-semibold text-white placeholder:text-white/35 outline-none pt-focus-fjord"
                />

                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[10px] text-white/60">
                    {tr('Set', 'Sets')}
                    <input type="number" min={1} max={10} value={item.sets} onChange={e => updateItem(idx, { sets: Number(e.target.value) || 1 })} className="glass-input w-full rounded-[10px] px-2.5 py-1.5 mt-0.5 text-xs font-bold text-white tabular-nums outline-none" />
                  </label>
                  <label className="text-[10px] text-white/60">
                    Reps
                    <input type="number" min={1} max={60} value={item.reps} onChange={e => updateItem(idx, { reps: Number(e.target.value) || 1 })} className="glass-input w-full rounded-[10px] px-2.5 py-1.5 mt-0.5 text-xs font-bold text-white tabular-nums outline-none" />
                  </label>
                  <label className="text-[10px] text-white/60">
                    {tr('Tid/rep (s)', 'Sec/rep')}
                    <input
                      type="number"
                      min={2}
                      max={180}
                      value={item.durationSec}
                      onChange={e => {
                        const nextDur = Number(e.target.value) || 5;
                        const curBrake = Number(item.brakeTime) || 0;
                        updateItem(idx, { durationSec: nextDur, brakeTime: Math.min(curBrake, Math.max(0, nextDur - 1)) });
                      }}
                      className="glass-input w-full rounded-[10px] px-2.5 py-1.5 mt-0.5 text-xs font-bold text-white tabular-nums outline-none"
                    />
                  </label>
                </div>

                {(() => {
                  const dur = Math.max(2, Number(item.durationSec) || 5);
                  const brake = Math.max(0, Math.min(dur - 1, Number(item.brakeTime) || 0));
                  const pushSec = dur - brake;
                  const pushLabel = (item.pushText || '').trim().toUpperCase() || tr('PRESSA', 'PUSH');
                  return (
                    <div className="space-y-1">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[10px] text-white/60">
                          {tr('Bromsfas (s)', 'Lowering phase (s)')}
                          <input
                            type="number"
                            min={0}
                            max={Math.max(0, dur - 1)}
                            value={brake}
                            onChange={e => {
                              const raw = e.target.value === '' ? 0 : Number(e.target.value);
                              const clamped = Number.isFinite(raw) ? Math.max(0, Math.min(dur - 1, Math.round(raw))) : 0;
                              updateItem(idx, { brakeTime: clamped });
                            }}
                            className="glass-input w-full rounded-[10px] px-2.5 py-1.5 mt-0.5 text-xs font-bold text-white tabular-nums outline-none"
                          />
                        </label>
                        <label className={`text-[10px] ${brake > 0 ? 'text-white/60' : 'text-white/45'}`}>
                          {tr('Startfas-text', 'Start phase label')}
                          <input
                            type="text"
                            maxLength={16}
                            disabled={brake === 0}
                            value={item.pushText || ''}
                            onChange={e => updateItem(idx, { pushText: e.target.value.toUpperCase() })}
                            placeholder={tr('PRESSA', 'PUSH')}
                            className="glass-input w-full rounded-[10px] px-2.5 py-1.5 mt-0.5 text-xs font-semibold uppercase text-white placeholder:text-white/35 outline-none disabled:opacity-40"
                          />
                        </label>
                      </div>
                      <div className="text-[10px] text-white/55">
                        {brake > 0
                          ? <span>{tr('Tempo', 'Tempo')}: <span className="pt-eyebrow-cardio font-semibold">{pushSec} s {pushLabel}</span> → <span className="pt-eyebrow-strength font-semibold">{brake} s {tr('BROMSA', 'LOWER')}</span> {tr('(med bromston)', '(with tone)')}</span>
                          : tr('0 s = ingen bromsfas (en sammanhängande fas)', '0 s = no lowering phase (single continuous phase)')}
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-2">
                  <div className="space-y-1">
                    <div className="text-[10px] text-white/60">{tr('Sida', 'Side')}</div>
                    <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={tr('Sida', 'Side')}>
                      {[
                        { value: 'none', label: tr('Ingen', 'None') },
                        { value: 'both', label: tr('V + H', 'L + R') },
                        { value: 'left', label: tr('Vänster', 'Left') },
                        { value: 'right', label: tr('Höger', 'Right') }
                      ].map(opt => {
                        const active = (item.side || 'none') === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => updateItem(idx, { side: opt.value })}
                            className={`py-1.5 rounded-[10px] text-[11px] font-semibold border transition-all active:scale-[0.98] ${
                              active
                                ? 'pt-tint-fjord'
                                : 'bg-white/[0.04] border-white/10 text-white/65 hover:bg-white/[0.08]'
                            }`}
                          >{opt.label}</button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10px] text-white/60">{tr('Position', 'Position')}</div>
                    <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={tr('Position', 'Position')}>
                      {[
                        { value: 'Liggande', label: tr('Liggande', 'Lying') },
                        { value: 'Sittande', label: tr('Sittande', 'Seated') },
                        { value: 'Stående', label: tr('Stående', 'Standing') },
                        { value: '', label: tr('Valfri', 'Any') }
                      ].map(opt => {
                        const active = (item.posture || '') === opt.value;
                        return (
                          <button
                            key={opt.value || 'any'}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => updateItem(idx, { posture: opt.value })}
                            className={`py-1.5 rounded-[10px] text-[11px] font-semibold border transition-all active:scale-[0.98] ${
                              active
                                ? 'pt-tint-fjord'
                                : 'bg-white/[0.04] border-white/10 text-white/65 hover:bg-white/[0.08]'
                            }`}
                          >{opt.label}</button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <textarea
                  rows={2}
                  aria-label={tr(`Instruktion för övning ${idx + 1}`, `Instruction for exercise ${idx + 1}`)}
                  value={item.instruction || ''}
                  onChange={e => updateItem(idx, { instruction: e.target.value })}
                  placeholder={tr('Kort instruktion (valfritt)', 'Short instruction (optional)')}
                  className="glass-input w-full rounded-[10px] px-2.5 py-1.5 text-xs text-white/90 placeholder:text-white/35 outline-none"
                />

                {/* VALFRI BILD / GIF / AI-GENERERING */}
                {(() => {
                  const safePreviewUrl = item.image
                    ? ((window.POTS && window.POTS.sanitizeMediaUrl)
                        ? window.POTS.sanitizeMediaUrl(item.image, { allowHttps: true })
                        : CP.sanitizeMediaUrl(item.image, { allowHttps: true }))
                    : '';
                  return (
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex items-center gap-2">
                    {safePreviewUrl ? (
                      <img src={safePreviewUrl} alt={item.name || tr('Förhandsvisning', 'Preview')} className="w-16 h-11 rounded-lg object-cover border border-white/15 shrink-0 bg-slate-950" />
                    ) : null}
                    <label className="glass-btn px-2.5 py-1.5 rounded-[10px] text-[10px] font-bold text-white/80 cursor-pointer shrink-0 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--pt-fjord)]">
                      📷 {item.image ? tr('Byt bild', 'Change image') : tr('Lägg till bild', 'Add image')}
                      <input type="file" accept="image/*" className="sr-only" onChange={ev => handleExerciseImageFile(idx, ev)} />
                    </label>
                    <input
                      type="text"
                      aria-label={tr(`Bild- eller GIF-URL för övning ${idx + 1}`, `Image or GIF URL for exercise ${idx + 1}`)}
                      value={item.image && item.image.startsWith('data:') ? '' : (item.image || '')}
                      onChange={e => updateItem(idx, { image: e.target.value })}
                      placeholder={tr('…eller klistra in bild/GIF-URL', '…or paste image/GIF URL')}
                      className="glass-input flex-1 min-w-0 rounded-[10px] px-2.5 py-1.5 text-[10px] text-white/80 placeholder:text-white/35 outline-none"
                    />
                    {item.image && (
                      <button type="button" onClick={() => updateItem(idx, { image: '' })} className="text-[10px] pt-text-coral opacity-85 hover:opacity-100 shrink-0">
                        {tr('Rensa', 'Clear')}
                      </button>
                    )}
                  </div>
                  {item.image && !item.image.startsWith('data:') && !safePreviewUrl && (
                    <div className="text-[10px] pt-text-sand leading-snug">
                      {tr('Ogiltig URL — använd en https://-länk eller lokal assets/-sökväg.', 'Invalid URL — use an https:// link or a local assets/ path.')}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={Boolean(imgBusy) || !item.name.trim()}
                      onClick={() => handleGenerateExerciseVisual(idx, 'image')}
                      className="pt-tint-fjord px-2.5 py-1.5 rounded-[10px] text-[10px] font-bold hover:opacity-90 disabled:opacity-45 transition-opacity"
                    >
                      {imgBusy && imgBusy.idx === idx && imgBusy.mode === 'image' ? tr('⏳ Genererar bild…', '⏳ Generating image…') : tr('🎨 AI-bild', '🎨 AI image')}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(imgBusy) || !item.name.trim()}
                      onClick={() => handleGenerateExerciseVisual(idx, 'svg')}
                      className="pt-tint-sage px-2.5 py-1.5 rounded-[10px] text-[10px] font-bold hover:opacity-90 disabled:opacity-45 transition-opacity"
                    >
                      {imgBusy && imgBusy.idx === idx && imgBusy.mode === 'svg' ? tr('⏳ Ritar skiss…', '⏳ Drawing sketch…') : tr('✏️ AI-skiss (SVG)', '✏️ AI sketch (SVG)')}
                    </button>
                    {!geminiKey && (
                      <span className="text-[10px] text-white/60">{tr('Kräver Gemini-nyckel', 'Requires Gemini key')}</span>
                    )}
                  </div>
                  <p className="text-[10px] text-white/60 leading-snug">
                    {tr('AI-genererade bilder och skisser är förenklade — kontrollera alltid utförandet mot ditt originalprogram.', 'AI-generated images and sketches are simplified — always verify form against your original program.')}
                  </p>
                  {imgError && imgError.idx === idx && (
                    <div role="alert" className="text-[10px] pt-text-coral leading-snug">
                      {imgError.message}
                    </div>
                  )}
                </div>
                  );
                })()}
              </section>
            ))}

            <button
              type="button"
              onClick={() => setItems(prev => [...prev, CP.createEmptyExercise(prev.length)])}
              className="glass-btn w-full py-3 rounded-[16px] text-xs font-bold uppercase tracking-wider text-white/80"
            >
              {tr('+ Lägg till övning', '+ Add exercise')}
            </button>

            {saveError && (
              <div role="alert" className="rounded-[16px] pt-tint-coral p-3 text-xs">
                {saveError}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              {isEditing && onDelete && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="pt-tint-coral px-4 py-3.5 rounded-[16px] text-[11px] font-bold uppercase tracking-wider hover:opacity-90 transition-opacity"
                >
                  {tr('Ta bort', 'Delete')}
                </button>
              )}
              <button
                type="button"
                onClick={handleSave}
                className="glass-primary flex-1 py-3.5 rounded-[16px] text-xs font-black uppercase tracking-widest text-white active:scale-[0.98] transition-all"
              >
                {isEditing ? tr('Spara ändringar', 'Save changes') : tr('Spara pass', 'Save workout')}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }


  function TimingStepper({ label, value, min = 0, max = 300, accent = false, onChange }) {
    const canDec = value > min;
    const canInc = value < max;
    return (
      <div className={`rounded-[14px] px-2.5 py-2 border flex flex-col items-center gap-1.5 ${accent ? 'pt-tint-sand' : 'bg-white/[0.03] border-white/8'}`}>
        <span className={`text-[10px] font-bold uppercase tracking-wider text-center leading-tight ${accent ? 'pt-eyebrow-strength' : 'text-white/55'}`}>{label}</span>
        <div className="flex items-center justify-between w-full gap-1">
          <button
            type="button"
            disabled={!canDec}
            aria-label={`${label} −`}
            onClick={() => onChange(Math.max(min, value - 1))}
            className="w-7 h-7 rounded-lg glass-btn flex items-center justify-center text-sm font-bold text-white/85 disabled:opacity-25 active:scale-95 transition-all shrink-0"
          >−</button>
          <span className={`text-xs sm:text-sm font-black tabular-nums ${accent ? 'pt-text-sand' : 'text-white'}`}>{value}s</span>
          <button
            type="button"
            disabled={!canInc}
            aria-label={`${label} +`}
            onClick={() => onChange(Math.min(max, value + 1))}
            className="w-7 h-7 rounded-lg glass-btn flex items-center justify-center text-sm font-bold text-white/85 disabled:opacity-25 active:scale-95 transition-all shrink-0"
          >+</button>
        </div>
      </div>
    );
  }

  function cleanPairName(name) {
    return String(name || '')
      .replace(/\s*[–-]\s*(vänster|höger|left|right)$/i, '')
      .trim();
  }

  function PassTimingEditorView({ pass, exercises, settings, onSaveOverrides, onSaveGroinPrep, onClose }) {
    useLang();
    const POTS = window.POTS;
    const GroinSettingsComp = window.ChopUI && window.ChopUI.GroinSettings;
    const overrides = (settings && settings.exerciseTimingOverrides) || {};
    const level = settings && POTS ? settings.level : (POTS ? POTS.DEFAULT_LEVEL : 4);

    const groups = useMemo(
      () => (pass && POTS ? POTS.groupPassExercisesForTiming(pass, exercises, settings) : []),
      [pass, POTS, exercises, settings]
    );

    const estimatedMin = useMemo(() => {
      if (!pass || !POTS || pass.id === 'passLJ') return null;
      const ids = POTS.passIds(pass, settings || {});
      return POTS.estimateMinutes(ids, exercises, {
        level,
        isCardio: !!pass.cardio,
        isCoolDown: pass.id === 'passC',
        ...(pass.rest || {}),
        ...(pass.rest && settings && settings.chopRest ? settings.chopRest : {}),
        timingOverrides: overrides
      });
    }, [pass, POTS, exercises, settings, level, overrides]);

    const modifiedCount = useMemo(
      () => groups.filter(g => g.ids.some(id => !!overrides[id])).length,
      [groups, overrides]
    );

    if (!pass || !POTS) return null;
    const tp = I18N ? I18N.txPass(pass) : pass;

    const handleResetAll = () => {
      const next = Object.assign({}, overrides);
      groups.forEach(g => g.ids.forEach(id => { delete next[id]; }));
      onSaveOverrides(next);
    };

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        <header className="flex items-center justify-between gap-2 mb-4 shrink-0">
          <div className="flex items-center min-w-0">
            <button
              type="button"
              aria-label={tr('Tillbaka', 'Back')}
              onClick={onClose}
              className="p-2 sm:p-3 -ml-2 sm:-ml-3 rounded-full mr-1.5 hover:bg-white/10 transition-colors shrink-0"
            >
              <BackIcon />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-white truncate">{tp.name}</h1>
              <p className="text-[10px] font-bold uppercase tracking-widest text-white/45">
                {tr('Justera tider & bromstid', 'Adjust timing & lowering')}
              </p>
            </div>
          </div>
          {estimatedMin != null && (
            <span className="text-[11px] font-bold tabular-nums px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-white/75 shrink-0">
              ~{estimatedMin} min
            </span>
          )}
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-hide space-y-3 pb-4">
          {pass.id === 'passLJ' && GroinSettingsComp ? (
            <GroinSettingsComp value={settings && settings.groinPrep} onSave={onSaveGroinPrep} />
          ) : (
            <>
              <div className="glass-card rounded-[18px] px-4 py-3 flex items-center justify-between gap-3">
                <p className="text-[11px] text-white/60 leading-snug">
                  {tr(
                    'Ökar du bromstiden förlängs varje repetition automatiskt så att den aktiva fasen behålls.',
                    'Increasing the lowering time automatically extends each rep while keeping the active phase intact.'
                  )}
                </p>
                {modifiedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetAll}
                    className="text-[11px] font-semibold pt-text-fjord hover:opacity-85 underline shrink-0"
                  >
                    {tr(`Återställ (${modifiedCount})`, `Reset (${modifiedCount})`)}
                  </button>
                )}
              </div>

              {groups.map(group => {
                const rawEx = exercises[group.primaryId];
                if (!rawEx) return null;
                const baseEx = POTS.resolveExercise(rawEx, level);
                const txEx = I18N ? I18N.txExercise(baseEx) : baseEx;
                const displayName = group.isPair ? cleanPairName(txEx.name) : txEx.name;

                const defaultDur = POTS.effDur(baseEx, level, !!pass.cardio);
                const defaultBrake = Math.min(baseEx.brakeTime || 0, Math.max(0, defaultDur - 1));
                const defaultPause = baseEx.repPause || 0;

                const ov = overrides[group.primaryId] || null;
                const curEx = ov ? POTS.applyTimingOverride(baseEx, ov) : baseEx;
                const curDur = POTS.effDur(curEx, level, !!pass.cardio);
                const curBrake = Math.min(curEx.brakeTime || 0, Math.max(0, curDur - 1));
                const curPush = Math.max(1, curDur - curBrake);
                const curPause = curEx.repPause || 0;

                const effReps = POTS.effReps(curEx, level, !!pass.cardio);
                const sets = curEx.sets || 1;
                const setSeconds = effReps * curDur + Math.max(0, effReps - 1) * curPause;
                const showRepPause = effReps > 1 || curPause > 0;
                const isModified = !!ov && (curDur !== defaultDur || curBrake !== defaultBrake || curPause !== defaultPause);

                const updateGroup = (nextPush, nextBrake, nextPause) => {
                  const p = Math.max(1, Math.min(240, Math.round(nextPush)));
                  const b = Math.max(0, Math.min(60, Math.round(nextBrake)));
                  const rp = Math.max(0, Math.min(30, Math.round(nextPause)));
                  const totalDur = Math.min(300, p + b);
                  const finalBrake = Math.min(b, Math.max(0, totalDur - 1));
                  const next = Object.assign({}, overrides);
                  if (totalDur === defaultDur && finalBrake === defaultBrake && rp === defaultPause) {
                    group.ids.forEach(id => { delete next[id]; });
                  } else {
                    const entry = { baseDuration: totalDur, brakeTime: finalBrake, repPause: rp };
                    group.ids.forEach(id => { next[id] = entry; });
                  }
                  onSaveOverrides(next);
                };

                const resetGroup = () => {
                  const next = Object.assign({}, overrides);
                  group.ids.forEach(id => { delete next[id]; });
                  onSaveOverrides(next);
                };

                const activeLabel = curBrake > 0 || effReps > 1 ? tr('Aktiv', 'Active') : tr('Tid', 'Time');

                return (
                  <section key={group.key} className={`glass-card rounded-[20px] p-4 space-y-3 border ${isModified ? 'pt-border-fjord' : 'border-white/10'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h2 className="text-xs sm:text-sm font-bold text-white leading-snug">{displayName}</h2>
                          {group.isPair && (
                            <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/65 shrink-0">
                              {tr('V + H', 'L + R')}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-white/50 mt-0.5 tabular-nums">
                          {effReps > 1 ? (
                            curBrake > 0
                              ? `${sets} × ${effReps} reps · ${curDur}s/rep (${curPush}s + ${curBrake}s ${tr('broms', 'lower')}) · ~${setSeconds}s/set`
                              : `${sets} × ${effReps} reps · ${curDur}s/rep · ~${setSeconds}s/set`
                          ) : (
                            curBrake > 0
                              ? `${sets} × ${curDur}s (${curPush}s + ${curBrake}s ${tr('broms', 'lower')})`
                              : `${sets} × ${curDur}s`
                          )}
                        </div>
                      </div>
                      {isModified && (
                        <button
                          type="button"
                          onClick={resetGroup}
                          aria-label={tr(`Återställ ${displayName}`, `Reset ${displayName}`)}
                          title={tr('Återställ till standard', 'Reset to default')}
                          className="px-2 py-1 rounded-lg pt-tint-fjord text-[10px] font-bold hover:opacity-90 transition-opacity shrink-0"
                        >
                          ↺ {tr('Standard', 'Default')}
                        </button>
                      )}
                    </div>

                    <div className={`grid gap-2 ${showRepPause ? 'grid-cols-3' : 'grid-cols-2'}`}>
                      <TimingStepper
                        label={activeLabel}
                        value={curPush}
                        min={1}
                        max={240}
                        onChange={v => updateGroup(v, curBrake, curPause)}
                      />
                      <TimingStepper
                        label={tr('Bromstid', 'Lowering')}
                        value={curBrake}
                        min={0}
                        max={60}
                        accent={curBrake > 0}
                        onChange={v => updateGroup(curPush, v, curPause)}
                      />
                      {showRepPause && (
                        <TimingStepper
                          label={tr('Rep-vila', 'Rep pause')}
                          value={curPause}
                          min={0}
                          max={30}
                          onChange={v => updateGroup(curPush, curBrake, v)}
                        />
                      )}
                    </div>
                  </section>
                );
              })}
            </>
          )}
        </div>
      </div>
    );
  }


  window.ChopUI = Object.assign(window.ChopUI || {}, {
    CustomPassBuilderView,
    PassTimingEditorView
  });
})();
