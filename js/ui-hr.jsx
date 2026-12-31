/*
 * Puls-UI: Bluetooth-koppling, interaktiva pulsgrafer, Z1-Z5, historik och dagssammanfattning.
 * Kräver js/ui-shared.jsx före i index.html.
 */
(function () {
  const { useState, useEffect, useRef, useMemo, useCallback } = React;
  const CHOP = window.CHOP;
  const E = window.ChopEngine;
  const I18N = window.I18N;
  const { COLORS, BackIcon, askConfirm, formatShortDate, fmt, fmtDate, posLabel, downloadText, tr } = window.ChopUI;

  // ---------- PULSBAND (Web Bluetooth, se js/hr-*.js) ----------
  const HR = window.HR;
  const HR_SESSION_KEY = 'chop_hr_session_v1';
  const STATUS_UI = {
    in: { get text() { return tr('Inom zon', 'In zone'); }, cls: 'text-emerald-300', bg: 'bg-emerald-500/20' },
    near: { get text() { return tr('Nära mål', 'Near target'); }, cls: 'text-emerald-200/85', bg: 'bg-emerald-500/10' },
    above: { get text() { return tr('För hög – sänk tempot', 'Too high – ease off'); }, cls: 'text-rose-300', bg: 'bg-rose-500/25' },
    below: { get text() { return tr('Under målzon', 'Below target range'); }, cls: 'text-amber-300', bg: 'bg-amber-500/20' }
  };

  function useHrMonitor() {
    const m = HR.getMonitor();
    const [s, setS] = useState(() => m.getState());
    useEffect(() => m.subscribe(setS), []);
    return s;
  }

  function useHrStatus() {
    const m = HR.getMonitor();
    const pick = (st) => ({
      status: st.status,
      deviceName: st.deviceName,
      hasRR: !!st.hasRR,
      battery: st.battery
    });
    const [s, setS] = useState(() => pick(m.getState()));
    useEffect(() => m.subscribe((next) => {
      setS((prev) => (
        prev.status === next.status &&
        prev.deviceName === next.deviceName &&
        prev.hasRR === !!next.hasRR &&
        prev.battery === next.battery
      ) ? prev : pick(next));
    }), []);
    return s;
  }

  const STD_ZONE_STYLES = {
    slate:   { bar: 'bg-slate-400/50',   dot: 'bg-slate-400',   text: 'text-slate-300' },
    teal:    { bar: 'bg-teal-400/75',    dot: 'bg-teal-400',    text: 'text-teal-300' },
    sky:     { bar: 'bg-sky-400/75',     dot: 'bg-sky-400',     text: 'text-sky-300' },
    emerald: { bar: 'bg-emerald-400/80', dot: 'bg-emerald-400', text: 'text-emerald-300' },
    amber:   { bar: 'bg-amber-400/85',   dot: 'bg-amber-400',   text: 'text-amber-300' },
    orange:  { bar: 'bg-orange-400/85',  dot: 'bg-orange-400',  text: 'text-orange-300' },
    rose:    { bar: 'bg-rose-400/90',    dot: 'bg-rose-400',    text: 'text-rose-300' },
    indigo:  { bar: 'bg-indigo-400/80',  dot: 'bg-indigo-400',  text: 'text-indigo-300' }
  };

  const CHOP_PHASE_HEX = {
    sky: '#38bdf8',
    emerald: '#34d399',
    slate: '#94a3b8',
    amber: '#fbbf24',
    rose: '#fb7185',
    indigo: '#818cf8',
    teal: '#2dd4bf'
  };

  function buildChopHrBands(z) {
    if (!z) return [];
    const bands = [
      { key: 'recovery', label: 'Recovery', color: 'teal', fill: 'rgba(45,212,191,0.10)', line: 'rgba(45,212,191,0.35)', low: null, high: z.recMax, rangeText: `<${z.recMax}` }
    ];
    if (z.recMax < z.bpLow) {
      bands.push({ key: 'below_bp', label: tr('Under Base Pace', 'Below Base Pace'), color: 'sky', fill: 'rgba(56,189,248,0.08)', line: 'rgba(56,189,248,0.30)', low: z.recMax, high: z.bpLow, rangeText: `${z.recMax}–${z.bpLow - 1}` });
    }
    bands.push({ key: 'base', label: 'Base Pace', color: 'emerald', fill: 'rgba(52,211,153,0.16)', line: 'rgba(52,211,153,0.45)', low: z.bpLow, high: z.bpHigh, rangeText: `${z.bpLow}–${z.bpHigh}` });
    if (z.bpHigh + 1 < z.mssLow) {
      bands.push({ key: 'above_bp', label: tr('Mellan BP & MSS', 'Between BP & MSS'), color: 'amber', fill: 'rgba(251,191,36,0.08)', line: 'rgba(251,191,36,0.30)', low: z.bpHigh, high: z.mssLow, rangeText: `${z.bpHigh + 1}–${z.mssLow - 1}` });
    }
    bands.push({ key: 'mss', label: 'MSS', color: 'amber', fill: 'rgba(251,191,36,0.14)', line: 'rgba(251,191,36,0.45)', low: z.mssLow, high: z.mssHigh, rangeText: `${z.mssLow}–${z.mssHigh}` });
    const rpFloor = Math.max(z.mssHigh + 1, z.rpLow || (z.mssHigh + 1));
    bands.push({ key: 'race', label: 'Race Pace', color: 'rose', fill: 'rgba(251,113,133,0.14)', line: 'rgba(251,113,133,0.45)', low: rpFloor, high: null, rangeText: `${rpFloor}+` });
    return bands;
  }

  function classifyChopHrBand(bpm, bands) {
    if (bpm == null || !bands || !bands.length) return null;
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      if (b.low == null && bpm < b.high) return b;
      if (b.high == null && bpm >= b.low) return b;
      if (b.low != null && b.high != null) {
        if (b.key === 'base' || b.key === 'mss') {
          if (bpm >= b.low && bpm <= b.high) return b;
        } else if (bpm >= b.low && bpm < b.high) {
          return b;
        }
      }
    }
    return bands[bands.length - 1];
  }

  function fmtMinSec(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  }

  const EXERCISE_SEGMENT_COLORS = [
    { hex: '#E2AE72', fill: 'rgba(226,174,114,0.15)', dot: 'bg-[#E2AE72]' },
    { hex: '#88BC9E', fill: 'rgba(136,188,158,0.15)', dot: 'bg-[#88BC9E]' },
    { hex: '#A78BFA', fill: 'rgba(167,139,250,0.15)', dot: 'bg-violet-400' },
    { hex: '#F472B6', fill: 'rgba(244,114,182,0.15)', dot: 'bg-pink-400' },
    { hex: '#38BDF8', fill: 'rgba(56,189,248,0.15)',  dot: 'bg-sky-400' },
    { hex: '#FBBF24', fill: 'rgba(251,191,36,0.15)',  dot: 'bg-amber-400' },
    { hex: '#FB7185', fill: 'rgba(251,113,133,0.15)', dot: 'bg-rose-400' },
    { hex: '#34D399', fill: 'rgba(52,211,153,0.15)',  dot: 'bg-emerald-400' }
  ];

  // Linjegraf. Med `interactive` + `curve` ([sec, bpm, zone, status, labelIdx?]) visas full passtid, luckor utan pulsdata, axelskalor, övningssegment och pekmarkör.
  function HrLine({ values, curve, labels, band, height = 56, stroke = '#22d3ee', interactive = false, maxHr = null, chopZones = null, totalSec = null }) {
    const [activeCursor, setActiveCursor] = useState(null);
    const svgRef = useRef(null);
    const patternId = useRef('hr-gap-' + Math.random().toString(36).slice(2, 8)).current;
    const ptsData = useMemo(() => {
      if (Array.isArray(curve) && curve.length >= 2) {
        return curve.map(c => {
          const lblIdx = c.length >= 5 && c[4] != null ? c[4] : null;
          const label = lblIdx != null && Array.isArray(labels) && labels[lblIdx] ? labels[lblIdx] : null;
          const zone = c[2] || null;
          return { sec: Number(c[0]) || 0, bpm: Number(c[1]) || 0, zone, label };
        });
      }
      if (Array.isArray(values) && values.length >= 2) {
        return values.map((v, i) => ({ sec: null, bpm: Number(v) || 0, zone: null, label: null, idx: i }));
      }
      return [];
    }, [curve, values, labels]);

    const exerciseSegments = useMemo(() => {
      if (chopZones || !Array.isArray(curve) || curve.length < 2 || !Array.isArray(labels) || !labels.length) return [];
      if (!HR || !HR.summarizeCurveExercises) return [];
      return HR.summarizeCurveExercises(curve, labels);
    }, [chopZones, curve, labels]);

    const hasTimes = ptsData.length >= 2 && ptsData[0].sec != null && ptsData[ptsData.length - 1].sec != null;
    const gapAnalysis = useMemo(() => {
      if (ptsData.length < 2 || !hasTimes || !HR || !HR.analyzeCurveGaps) {
        return {
          spanSec: hasTimes ? Math.max(Number(totalSec) || 0, ptsData[ptsData.length - 1].sec) : 0,
          gaps: [],
          segments: [ptsData.map((_, i) => i)],
          missingSec: 0,
          hasSignificantGaps: false
        };
      }
      return HR.analyzeCurveGaps(ptsData, totalSec);
    }, [hasTimes, ptsData, totalSec]);

    if (ptsData.length < 2) return <div className="text-[10px] text-white/30 text-center py-3">{tr('Ingen kurva ännu', 'No curve yet')}</div>;

    const bpms = ptsData.map(p => p.bpm);
    const minBpm = Math.min(...bpms);
    const maxBpm = Math.max(...bpms);
    const all = bpms.concat(band ? [band.low, band.high].filter(v => v != null) : []);
    const lo = Math.min(...all) - 5;
    const hi = Math.max(...all) + 5;
    const span = Math.max(1, hi - lo);
    const W = 300;
    const y = (v) => height - ((v - lo) / span) * height;

    const spanSec = gapAnalysis.spanSec;
    const gaps = gapAnalysis.gaps;
    const segments = gapAnalysis.segments;
    const missingSec = gapAnalysis.missingSec;
    const hasSignificantGaps = gapAnalysis.hasSignificantGaps;

    const stepSec = (HR && HR.SAMPLE_SEC) || 5;
    const useTimeScale = hasTimes && spanSec > 0;
    const xOfSec = (sec) => (spanSec > 0 ? Math.max(0, Math.min(W, (sec / spanSec) * W)) : 0);
    const xOfIdx = (i) => (useTimeScale ? xOfSec(ptsData[i].sec) : (i / (ptsData.length - 1)) * W);
    const segSpanX = (seg) => {
      const x1 = useTimeScale ? xOfSec(seg.startSec) : xOfIdx(seg.startIdx);
      const x2 = useTimeScale ? xOfSec(Math.min(spanSec, seg.endSec + stepSec)) : xOfIdx(seg.endIdx);
      return { x1, x2: Math.max(x1 + 1.5, x2) };
    };

    const gapPatternDef = gaps.length > 0 ? (
      <defs>
        <pattern id={patternId} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" fill="rgba(148,163,184,0.08)" />
          <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(148,163,184,0.22)" strokeWidth="1.5" />
        </pattern>
      </defs>
    ) : null;

    const renderGapBands = () => gaps.map((g, i) => {
      const gx1 = xOfSec(g.startSec);
      const gx2 = xOfSec(g.endSec);
      return (
        <g key={`gap-${i}`}>
          <rect x={gx1} y="0" width={Math.max(1, gx2 - gx1)} height={height} fill={`url(#${patternId})`} />
          {g.startSec > 0 && (
            <line x1={gx1} x2={gx1} y1="0" y2={height} stroke="rgba(148,163,184,0.35)" strokeDasharray="2 2" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          )}
          {g.endSec < spanSec && (
            <line x1={gx2} x2={gx2} y1="0" y2={height} stroke="rgba(148,163,184,0.35)" strokeDasharray="2 2" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          )}
        </g>
      );
    });

    const renderCurveLines = () => segments.map((seg, si) => {
      if (seg.length === 1) {
        const idx = seg[0];
        return <circle key={`pt-s-${si}`} cx={xOfIdx(idx)} cy={y(ptsData[idx].bpm)} r="2" fill={stroke} />;
      }
      const segPts = seg.map(idx => `${xOfIdx(idx).toFixed(1)},${y(ptsData[idx].bpm).toFixed(1)}`).join(' ');
      return <polyline key={`seg-${si}`} points={segPts} fill="none" stroke={stroke} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />;
    });

    if (!interactive) {
      return (
        <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
          {gapPatternDef}
          {band && band.low != null && band.high != null && <rect x="0" width={W} y={y(band.high)} height={Math.max(1, y(band.low) - y(band.high))} fill="rgba(52,211,153,0.15)" />}
          {renderGapBands()}
          {exerciseSegments.map((seg, i) => {
            const { x1, x2 } = segSpanX(seg);
            const col = EXERCISE_SEGMENT_COLORS[seg.colorIdx % EXERCISE_SEGMENT_COLORS.length];
            return <rect key={`exs-s-${i}`} x={x1} y="0" width={x2 - x1} height="2.5" fill={col.hex} opacity="0.85" />;
          })}
          {renderCurveLines()}
        </svg>
      );
    }

    const pickAt = (clientX) => {
      const el = svgRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      if (useTimeScale) {
        const targetSec = ratio * spanSec;
        const hitGap = gaps.find(g =>
          (g.startSec === 0 && targetSec < g.endSec) ||
          (g.endSec === spanSec && targetSec > g.startSec) ||
          (targetSec > g.startSec && targetSec < g.endSec)
        );
        if (hitGap) {
          setActiveCursor({ kind: 'gap', sec: Math.round(targetSec), gap: hitGap });
          return;
        }
        let bestIdx = 0;
        let bestDiff = Infinity;
        for (let i = 0; i < ptsData.length; i++) {
          const diff = Math.abs(ptsData[i].sec - targetSec);
          if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
        }
        setActiveCursor({ kind: 'point', idx: bestIdx });
        return;
      }
      const idx = Math.round(ratio * (ptsData.length - 1));
      setActiveCursor({ kind: 'point', idx });
    };

    const onPointerDown = (e) => {
      if (e.currentTarget.setPointerCapture) {
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
      }
      pickAt(e.clientX);
    };
    const onPointerMove = (e) => {
      if (e.buttons === 0 && e.pointerType === 'mouse') return;
      pickAt(e.clientX);
    };

    const sel = activeCursor && activeCursor.kind === 'point' && ptsData[activeCursor.idx] ? ptsData[activeCursor.idx] : null;
    const selGap = activeCursor && activeCursor.kind === 'gap' ? activeCursor : null;
    const selX = sel ? xOfIdx(activeCursor.idx) : (selGap ? xOfSec(selGap.sec) : 0);
    const selY = sel ? y(sel.bpm) : 0;
    const chopBands = chopZones ? buildChopHrBands(chopZones) : null;
    const selChopBand = sel && chopBands ? classifyChopHrBand(sel.bpm, chopBands) : null;
    const rawSelZone = !chopBands && sel && maxHr && HR && HR.classifyStandardZone ? HR.classifyStandardZone(sel.bpm, maxHr) : null;
    const selZone = rawSelZone && I18N ? I18N.txStdZone(rawSelZone) : rawSelZone;
    const selContext = sel
      ? (sel.label
        ? (I18N ? I18N.txHrContext(sel.label) : sel.label)
        : (sel.zone && CHOP && CHOP.ZONES && CHOP.ZONES[sel.zone]
          ? `${tr('Mål', 'Target')}: ${I18N ? I18N.txZoneName(sel.zone, CHOP.ZONES[sel.zone].name) : CHOP.ZONES[sel.zone].name}`
          : null))
      : null;

    const activeExSegIdx = sel && exerciseSegments.length > 0
      ? exerciseSegments.findIndex(seg => activeCursor.idx >= seg.startIdx && activeCursor.idx <= seg.endIdx)
      : -1;

    // Fasbyten & fasremsa i toppen när kurvan innehåller CHOP-segmentzoner (bryts vid luckor).
    const phaseSegments = [];
    const phaseTransitions = [];
    if (chopZones && CHOP && CHOP.ZONES) {
      segments.forEach(seg => {
        if (!seg.length) return;
        let curZone = ptsData[seg[0]].zone;
        let startIdx = seg[0];
        for (let k = 1; k < seg.length; k++) {
          const idx = seg[k];
          if (ptsData[idx].zone && ptsData[idx].zone !== curZone) {
            if (curZone && CHOP.ZONES[curZone]) {
              phaseSegments.push({ zone: curZone, startIdx, endIdx: idx });
            }
            if (curZone) {
              phaseTransitions.push({ x: xOfIdx(idx), zone: ptsData[idx].zone });
            }
            curZone = ptsData[idx].zone;
            startIdx = idx;
          }
        }
        if (curZone && CHOP.ZONES[curZone]) {
          phaseSegments.push({ zone: curZone, startIdx, endIdx: seg[seg.length - 1] });
        }
      });
    }

    const midBpm = Math.round((minBpm + maxBpm) / 2);
    const startSec = 0;
    const endSec = useTimeScale ? spanSec : (hasTimes ? ptsData[ptsData.length - 1].sec : 0);
    const midSec = Math.round((startSec + endSec) / 2);

    return (
      <div className="w-full select-none">
        <div className="mb-1.5 min-h-[16px]">
          <div className="flex items-center justify-between gap-2 text-[10px]">
            {sel ? (
              <>
                <div className="flex items-center gap-1.5 tabular-nums font-bold text-white">
                  {sel.sec != null && <span className="text-white/55 font-mono">{fmtMinSec(sel.sec)}</span>}
                  <span className="text-cyan-300">{sel.bpm} bpm</span>
                  {selChopBand && (
                    <span className={`text-[9px] font-bold ${(STD_ZONE_STYLES[selChopBand.color] || STD_ZONE_STYLES.slate).text}`}>
                      · {selChopBand.label}
                    </span>
                  )}
                  {!selChopBand && selZone && (
                    <span className={`text-[9px] font-bold ${(STD_ZONE_STYLES[selZone.color] || STD_ZONE_STYLES.slate).text}`}>
                      · {selZone.label} ({selZone.pctOfMax}%)
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCursor(null)}
                  className="text-[9px] text-white/40 hover:text-white/75 shrink-0"
                >
                  {tr('Rensa', 'Clear')}
                </button>
              </>
            ) : selGap ? (
              <>
                <div className="flex items-center gap-1.5 tabular-nums font-bold text-white">
                  <span className="text-white/55 font-mono">{fmtMinSec(selGap.sec)}</span>
                  <span className="text-amber-300/90">{tr('Ingen pulsdata', 'No HR data')}</span>
                  <span className="text-[9px] font-normal text-white/45 font-mono">
                    ({fmtMinSec(selGap.gap.startSec)}–{fmtMinSec(selGap.gap.endSec)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCursor(null)}
                  className="text-[9px] text-white/40 hover:text-white/75 shrink-0"
                >
                  {tr('Rensa', 'Clear')}
                </button>
              </>
            ) : (
              <>
                <span className="text-white/40">{tr('Tryck eller dra i grafen', 'Tap or drag the chart')}</span>
                <span className="text-white/45 font-mono tabular-nums">{minBpm}–{maxBpm} bpm</span>
              </>
            )}
          </div>
          {selContext && (
            <div className="text-[11px] font-semibold text-white/90 truncate mt-0.5">
              {selContext}
            </div>
          )}
        </div>

        <div className="flex items-stretch gap-1.5">
          <div className="flex flex-col justify-between text-[9px] font-mono tabular-nums text-white/40 text-right shrink-0 w-7 py-0.5 leading-none">
            <span>{maxBpm}</span>
            <span>{midBpm}</span>
            <span>{minBpm}</span>
          </div>
          <div
            ref={svgRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            style={{ touchAction: 'none', height }}
            className="relative flex-1 cursor-crosshair rounded-[10px] bg-black/20 border border-white/[0.06] overflow-hidden"
          >
            <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="w-full h-full block">
              {gapPatternDef}
              {chopBands && chopBands.map(b => {
                const topBpm = b.high == null ? hi : Math.min(hi, b.high);
                const botBpm = b.low == null ? lo : Math.max(lo, b.low);
                if (topBpm <= lo || botBpm >= hi || topBpm <= botBpm) return null;
                const yTop = Math.max(0, y(topBpm));
                const yBot = Math.min(height, y(botBpm));
                return (
                  <g key={b.key}>
                    <rect x="0" width={W} y={yTop} height={Math.max(0, yBot - yTop)} fill={b.fill} />
                    {b.high != null && b.high > lo && b.high < hi && (
                      <line x1="0" x2={W} y1={y(b.high)} y2={y(b.high)} stroke={b.line} strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                    )}
                    {b.low != null && b.low > lo && b.low < hi && (
                      <line x1="0" x2={W} y1={y(b.low)} y2={y(b.low)} stroke={b.line} strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                    )}
                  </g>
                );
              })}
              {!chopBands && (
                <>
                  <line x1="0" x2={W} y1={y(maxBpm)} y2={y(maxBpm)} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  <line x1="0" x2={W} y1={y(midBpm)} y2={y(midBpm)} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  <line x1="0" x2={W} y1={y(minBpm)} y2={y(minBpm)} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                </>
              )}
              {band && band.low != null && band.high != null && <rect x="0" width={W} y={y(band.high)} height={Math.max(1, y(band.low) - y(band.high))} fill="rgba(52,211,153,0.15)" />}
              {renderGapBands()}
              {activeExSegIdx >= 0 && (() => {
                const seg = exerciseSegments[activeExSegIdx];
                const { x1, x2 } = segSpanX(seg);
                const col = EXERCISE_SEGMENT_COLORS[seg.colorIdx % EXERCISE_SEGMENT_COLORS.length];
                return <rect x={x1} y="0" width={x2 - x1} height={height} fill={col.fill} />;
              })()}
              {phaseSegments.map((ps, i) => {
                const x1 = xOfIdx(ps.startIdx);
                const x2 = xOfIdx(ps.endIdx);
                const hex = CHOP_PHASE_HEX[CHOP.ZONES[ps.zone].color] || '#94a3b8';
                return <rect key={`ps-${i}`} x={x1} y="0" width={Math.max(1, x2 - x1)} height="3" fill={hex} opacity="0.85" />;
              })}
              {phaseTransitions.map((pt, i) => (
                <line key={`pt-${i}`} x1={pt.x} x2={pt.x} y1="3" y2={height} stroke="rgba(255,255,255,0.22)" strokeDasharray="2 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              ))}
              {exerciseSegments.map((seg, i) => {
                const { x1, x2 } = segSpanX(seg);
                const col = EXERCISE_SEGMENT_COLORS[seg.colorIdx % EXERCISE_SEGMENT_COLORS.length];
                const dim = activeExSegIdx >= 0 && activeExSegIdx !== i;
                return (
                  <g key={`exs-${i}`}>
                    <rect x={x1} y="0" width={x2 - x1} height="3" fill={col.hex} opacity={dim ? '0.35' : '0.9'} />
                    {i > 0 && x1 > 0 && (
                      <line x1={x1} x2={x1} y1="3" y2={height} stroke="rgba(255,255,255,0.16)" strokeDasharray="2 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                    )}
                  </g>
                );
              })}
              {renderCurveLines()}
              {(sel || selGap) && (
                <line x1={selX} x2={selX} y1="0" y2={height} stroke={selGap ? 'rgba(251,191,36,0.55)' : 'rgba(255,255,255,0.45)'} strokeWidth="1" vectorEffect="non-scaling-stroke" />
              )}
            </svg>
            {sel && (
              <span
                className="pointer-events-none absolute w-2.5 h-2.5 -ml-[5px] -mt-[5px] rounded-full bg-cyan-300 ring-2 ring-slate-950 shadow"
                style={{ left: `${(selX / W) * 100}%`, top: `${(selY / height) * 100}%` }}
              />
            )}
          </div>
        </div>

        {hasTimes && (
          <div className="flex justify-between text-[9px] font-mono tabular-nums text-white/35 pl-8 mt-1">
            <span>{fmtMinSec(startSec)}</span>
            {endSec > startSec + 60 && <span>{fmtMinSec(midSec)}</span>}
            <span>{fmtMinSec(endSec)}</span>
          </div>
        )}
        {hasSignificantGaps && (
          <div className="flex items-center gap-1.5 text-[9px] text-white/45 pl-8 mt-1">
            <span
              className="inline-block w-3 h-2 rounded-[2px] border border-slate-400/35 shrink-0"
              style={{ backgroundImage: 'repeating-linear-gradient(45deg, rgba(148,163,184,0.3) 0 1.5px, rgba(148,163,184,0.06) 1.5px 4px)' }}
            />
            <span className="truncate">
              {tr('Saknar pulsdata', 'Missing HR data')}:{' '}
              {gaps.length <= 2
                ? gaps.map(g => `${fmtMinSec(g.startSec)}–${fmtMinSec(g.endSec)}`).join(', ')
                : `${fmtMinSec(missingSec)} (${gaps.length} ${tr('avbrott', 'gaps')})`}
            </span>
          </div>
        )}
        {exerciseSegments.length > 0 && (
          <div className="mt-2.5 pt-2 border-t border-white/[0.07]">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[9px] font-bold uppercase tracking-wider text-white/45">
                {tr('Övningar i passet', 'Exercises in session')}
              </span>
              <span className="text-[9px] text-white/35">
                {tr('Tryck för att markera', 'Tap to highlight')}
              </span>
            </div>
            <div className="space-y-1">
              {exerciseSegments.map((seg, i) => {
                const col = EXERCISE_SEGMENT_COLORS[seg.colorIdx % EXERCISE_SEGMENT_COLORS.length];
                const isActive = activeExSegIdx === i;
                const segEnd = endSec > 0 ? Math.min(endSec, seg.endSec + stepSec) : (seg.endSec + stepSec);
                return (
                  <button
                    key={`${seg.name}-${seg.startSec}-${i}`}
                    type="button"
                    onClick={() => setActiveCursor(isActive ? null : { kind: 'point', idx: seg.peakIdx })}
                    className={`w-full text-left flex items-center justify-between gap-2 px-2 py-1.5 rounded-[10px] border transition-colors ${isActive ? 'bg-white/10 border-white/20' : 'bg-black/15 border-white/[0.06] hover:bg-white/[0.06]'}`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 ${col.dot}`} />
                      <span className="text-[11px] font-medium text-white/90 truncate">{seg.name}</span>
                      {seg.totalOccurrences > 1 && (
                        <span className="text-[9px] font-mono text-white/45 shrink-0">#{seg.occurrence}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[10px] tabular-nums">
                      <span className="font-mono text-[9px] text-white/40">{fmtMinSec(seg.startSec)}–{fmtMinSec(segEnd)}</span>
                      <span className="text-white/60">
                        {tr('snitt', 'avg')} <b className="text-white/90">{seg.avg}</b> · max <b className="text-cyan-300/90">{seg.max}</b>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  function HrConnect({ hr, compact }) {
    const m = HR.getMonitor();
    if (hr.status === 'unsupported') {
      return <div className="text-[10px] text-[#8E8A82] leading-snug">{tr('Pulsmätare kräver Chrome/Edge på Android (Web Bluetooth). Stöds inte på iPhone.', 'Heart rate monitor requires Chrome/Edge on Android (Web Bluetooth). Not supported on iPhone.')}</div>;
    }
    if (hr.status === 'connected') {
      return (
        <div className="flex items-center gap-2 text-[11px] text-[#C8C3B9]">
          <span className="w-2 h-2 rounded-full bg-[#88BC9E]" />
          <span className="truncate">{hr.deviceName || tr('Pulsmätare', 'HR monitor')}{hr.battery != null ? ` · 🔋${hr.battery}%` : ''}</span>
          {!compact && <button onClick={m.disconnect} className="ml-auto px-3 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.13] text-[10px] font-semibold text-[#D6D2C9] hover:text-[#F4F1EA] active:scale-95 transition-all">{tr('Koppla från', 'Disconnect')}</button>}
        </div>
      );
    }
    const busy = hr.status === 'connecting' || hr.status === 'reconnecting';
    return (
      <div className={`flex flex-col gap-1 ${compact ? 'items-end' : ''}`}>
        <button
          type="button"
          disabled={busy}
          onClick={m.connect}
          className={compact
            ? 'px-3.5 py-1.5 rounded-full bg-[#E5807E]/15 hover:bg-[#E5807E]/25 text-[#F6C8C7] text-[11px] font-semibold active:scale-[0.98] transition-all disabled:opacity-60 whitespace-nowrap'
            : 'w-full py-3 rounded-[16px] bg-[#E5807E]/20 hover:bg-[#E5807E]/30 text-[#FAD6D5] text-[12px] font-bold tracking-wide active:scale-[0.98] transition-all disabled:opacity-60'}
        >
          {hr.status === 'connecting' ? tr('Ansluter…', 'Connecting…') : hr.status === 'reconnecting' ? tr('Återansluter…', 'Reconnecting…') : tr('♥ Anslut pulsmätare', '♥ Connect HR monitor')}
        </button>
        {hr.error && <div className="text-[10px] text-[#D9A773]">{hr.error}</div>}
      </div>
    );
  }

  function HrHeaderButton({ compact = false }) {
    const hr = useHrMonitor();
    const m = HR.getMonitor();
    if (hr.status === 'unsupported') return null;
    const busy = hr.status === 'connecting' || hr.status === 'reconnecting';
    const connected = hr.status === 'connected';
    const onClick = async () => {
      if (connected) {
        if (await askConfirm({
          title: tr('Koppla från pulsmätare?', 'Disconnect HR monitor?'),
          message: tr(
            `${hr.deviceName || 'Pulsmätare'}${hr.battery != null ? ` (${hr.battery}% batteri)` : ''} är ansluten.`,
            `${hr.deviceName || 'HR monitor'}${hr.battery != null ? ` (${hr.battery}% battery)` : ''} is connected.`
          ),
          confirmLabel: tr('Koppla från', 'Disconnect'),
          cancelLabel: tr('Behåll ansluten', 'Stay connected'),
          tone: 'warning'
        })) m.disconnect();
      } else if (!busy) {
        m.connect();
      }
    };
    if (compact) {
      if (connected) {
        return (
          <button
            type="button"
            onClick={onClick}
            aria-label={tr(`Puls ${hr.bpm || '–'} bpm`, `Heart rate ${hr.bpm || '–'} bpm`)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-rose-500/15 border border-rose-400/30 text-[11px] font-bold tabular-nums text-rose-100 active:scale-95 transition-all shrink-0"
          >
            <span className="text-rose-400 text-[10px]">♥</span>
            <span>{hr.bpm || '–'}</span>
          </button>
        );
      }
      return (
        <button
          type="button"
          disabled={busy}
          onClick={onClick}
          aria-label={busy ? tr('Ansluter pulsmätare', 'Connecting HR monitor') : tr('Anslut pulsmätare', 'Connect HR monitor')}
          title={busy ? tr('Ansluter pulsmätare', 'Connecting HR monitor') : tr('Anslut pulsmätare', 'Connect HR monitor')}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[10.5px] font-semibold text-white/75 hover:text-white active:scale-95 transition-all disabled:opacity-60 shrink-0 whitespace-nowrap"
        >
          <svg
            className={`w-3 h-3 shrink-0 ${busy ? 'text-rose-400 animate-pulse' : 'text-rose-300/80'}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
          </svg>
          <span>{busy ? '…' : '+'}</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        disabled={busy}
        onClick={onClick}
        aria-label={connected ? tr(`Pulsmätare ansluten (${hr.bpm || '–'} bpm)`, `HR monitor connected (${hr.bpm || '–'} bpm)`) : busy ? tr('Ansluter pulsmätare', 'Connecting HR monitor') : tr('Anslut pulsmätare', 'Connect HR monitor')}
        className={`h-9 min-w-[36px] px-2.5 rounded-full transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
          connected
            ? 'bg-[#E5807E]/20 text-[#FAD6D5] hover:bg-[#E5807E]/30'
            : 'bg-white/[0.06] text-[#C8C3B9] hover:bg-white/[0.12] hover:text-[#F4F1EA]'
        } disabled:opacity-60`}
      >
        <svg
          className={`w-4 h-4 shrink-0 ${connected ? 'text-[#E5807E]' : busy ? 'text-[#E5807E] animate-pulse' : ''}`}
          fill={connected ? 'currentColor' : 'none'}
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.85} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
        </svg>
        {connected && <span className="text-xs font-bold tabular-nums leading-none">{hr.bpm || '–'}</span>}
        {busy && <span className="text-[10px] font-bold leading-none text-[#A6A198]">…</span>}
      </button>
    );
  }

  function resolveUserMaxHr() {
    if (!HR || !HR.resolveMaxHr) return { maxHr: 190, source: 'default' };
    const prefs = HR.log ? HR.log.getPrefs() : null;
    let chopZones = null;
    try {
      const s = E && E.load ? E.load() : null;
      if (s && s.zones) chopZones = s.zones;
    } catch (e) {}
    return HR.resolveMaxHr(prefs, chopZones);
  }

  function StandardZonesBar({ curve, maxHr, maxHrSource }) {
    if (!HR || !HR.standardZoneBreakdown || !Array.isArray(curve) || !curve.length) return null;
    const data = HR.standardZoneBreakdown(curve, maxHr);
    if (!data) return null;
    const activeZones = data.zones.filter(z => z.samples > 0).map(z => (I18N ? I18N.txStdZone(z) : z));
    if (!activeZones.length) return null;
    return (
      <div className="space-y-2 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[9px] font-bold uppercase tracking-widest text-white/45">{tr(`Pulszoner (max ${data.maxHr} bpm)`, `HR zones (max ${data.maxHr} bpm)`)}</span>
          {maxHrSource !== 'custom' && (
            <span className="text-[9px] text-white/35">{tr('Uppskattad maxpuls', 'Estimated max HR')}</span>
          )}
        </div>
        <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-black/30">
          {activeZones.map(z => (
            <div
              key={z.key}
              style={{ width: `${Math.max(2, z.pct)}%` }}
              className={(STD_ZONE_STYLES[z.color] || STD_ZONE_STYLES.slate).bar}
              title={`${z.label}: ${z.pct}%`}
            />
          ))}
        </div>
        <div className="space-y-1">
          {activeZones.map(z => {
            const st = STD_ZONE_STYLES[z.color] || STD_ZONE_STYLES.slate;
            const rangeText = z.key === 'z0' ? `<${z.maxBpm}` : z.key === 'z5' ? `${z.minBpm}+` : `${z.minBpm}–${z.maxBpm}`;
            return (
              <div key={z.key} className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${st.dot}`} />
                  <span className={`font-bold ${st.text}`}>{z.label}</span>
                  <span className="text-white/35 truncate">{rangeText} bpm</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-white/45 font-mono">{fmtMinSec(z.seconds)}</span>
                  <span className="font-bold text-white/85 w-8 text-right">{z.pct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function ChopZonesBar({ curve, chopZones }) {
    if (!chopZones || !Array.isArray(curve) || !curve.length) return null;
    const bands = buildChopHrBands(chopZones);
    if (!bands.length) return null;
    const counts = {};
    let total = 0;
    for (let i = 0; i < curve.length; i++) {
      const bpm = Number(curve[i][1]);
      if (!bpm || bpm <= 0) continue;
      const b = classifyChopHrBand(bpm, bands);
      if (b) {
        counts[b.key] = (counts[b.key] || 0) + 1;
        total++;
      }
    }
    if (!total) return null;
    const stepSec = (HR && HR.SAMPLE_SEC) || 5;
    const activeBands = bands
      .filter(b => counts[b.key] > 0)
      .map(b => ({
        ...b,
        samples: counts[b.key],
        seconds: counts[b.key] * stepSec,
        pct: Math.round((counts[b.key] / total) * 100)
      }));
    if (!activeBands.length) return null;
    return (
      <div className="space-y-2 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[9px] font-bold uppercase tracking-widest text-white/45">{tr('Pulszoner', 'HR zones')}</span>
          <span className="text-[9px] text-white/35">{tr('Base Pace', 'Base Pace')} {chopZones.bpLow}–{chopZones.bpHigh} bpm</span>
        </div>
        <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-black/30">
          {activeBands.map(b => (
            <div
              key={b.key}
              style={{ width: `${Math.max(2, b.pct)}%` }}
              className={(STD_ZONE_STYLES[b.color] || STD_ZONE_STYLES.slate).bar}
              title={`${b.label}: ${b.pct}%`}
            />
          ))}
        </div>
        <div className="space-y-1">
          {activeBands.map(b => {
            const st = STD_ZONE_STYLES[b.color] || STD_ZONE_STYLES.slate;
            return (
              <div key={b.key} className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${st.dot}`} />
                  <span className={`font-bold ${st.text}`}>{b.label}</span>
                  <span className="text-white/35 truncate">{b.rangeText} bpm</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-white/45 font-mono">{fmtMinSec(b.seconds)}</span>
                  <span className="font-bold text-white/85 w-8 text-right">{b.pct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function renderCoverageNotice(coveragePct) {
    if (coveragePct == null || coveragePct >= 80) return null;
    const minAgg = (HR && HR.MIN_AGGREGATE_COVERAGE_PCT) || 60;
    if (coveragePct < minAgg) {
      return (
        <div className="text-[10px] text-amber-300/85 leading-snug">
          {tr(
            `Puls registrerades bara under ${coveragePct}% av passet — exkluderas från snitt och trender.`,
            `Heart rate was only recorded for ${coveragePct}% of the session — excluded from averages and trends.`
          )}
        </div>
      );
    }
    return (
      <div className="text-[10px] text-amber-300/75 leading-snug">
        {tr(`Pulsen registrerades bara under ${coveragePct}% av passet.`, `Heart rate was only recorded for ${coveragePct}% of the session.`)}
      </div>
    );
  }

  function HrSummary({ summary, cmp, chopZones, totalSec = null }) {
    if (!summary || !summary.samples) return null;
    const { maxHr, source: maxHrSource } = resolveUserMaxHr();
    const hasTargetZone = summary.inZonePct != null;
    const isChopCardio = hasTargetZone || (Array.isArray(summary.curve) && summary.curve.some(c => c[2] && CHOP && CHOP.ZONES && CHOP.ZONES[c[2]]));
    let activeChopZones = null;
    if (isChopCardio) {
      if (chopZones) activeChopZones = chopZones;
      else {
        try {
          const st = E && E.load ? E.load() : null;
          activeChopZones = (st && st.zones) || (CHOP && CHOP.DEFAULT_ZONES) || null;
        } catch (e) {
          activeChopZones = (CHOP && CHOP.DEFAULT_ZONES) || null;
        }
      }
    }
    const stat = (label, val, unit) => (
      <div className="bg-black/20 rounded-[12px] p-2 text-center">
        <div className="text-[9px] font-bold uppercase tracking-widest text-white/40">{label}</div>
        <div className="text-lg font-bold text-white tabular-nums">{val == null ? '–' : val}<span className="text-[9px] text-white/40 font-normal"> {unit}</span></div>
      </div>
    );
    const delta = (d, goodWhenLower, unit) => d == null ? null : (
      <span className={`ml-1 text-[10px] ${d === 0 ? 'text-white/40' : (d < 0) === goodWhenLower ? 'text-emerald-300' : 'text-amber-300'}`}>{d > 0 ? '+' : ''}{d}{unit}</span>
    );
    const resolvedTotalSec = HR && HR.resolveCurveDurationSec
      ? HR.resolveCurveDurationSec(summary.curve, totalSec != null ? totalSec : summary.durationSec, null)
      : (totalSec != null ? totalSec : summary.durationSec);
    return (
      <div className="w-full max-w-sm text-left bg-white/5 border border-white/10 rounded-[20px] p-4 flex flex-col gap-3">
        <div className="text-[10px] font-bold uppercase tracking-widest text-rose-300">{tr('♥ Pulssammanfattning', '♥ Heart rate summary')}</div>
        <div className="grid grid-cols-3 gap-2">
          {hasTargetZone ? (
            <>
              {stat(tr('Snitt', 'Avg'), summary.avg, 'bpm')}
              {stat(tr('Max', 'Max'), summary.max, 'bpm')}
              {stat(tr('I zon', 'In zone'), summary.inZonePct, '%')}
            </>
          ) : (
            <>
              {stat(tr('Min', 'Min'), summary.min, 'bpm')}
              {stat(tr('Snitt', 'Avg'), summary.avg, 'bpm')}
              {stat(tr('Max', 'Max'), summary.max, 'bpm')}
            </>
          )}
        </div>
        {summary.hrRecovery && summary.hrRecovery.drop1Min != null && (() => {
          const fmtDrop = (d) => `${d > 0 ? '−' : d < 0 ? '+' : ''}${Math.abs(d)} bpm`;
          return (
            <div className="text-[11px] text-white/65 leading-snug bg-black/15 border border-white/[0.06] rounded-[12px] px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-white/55">{tr('Pulsfall i nedvarvning', 'Cool-down HR recovery')}</span>
              <span className="font-mono tabular-nums text-white/85">
                {fmtDrop(summary.hrRecovery.drop1Min)} <span className="text-white/45">(1 min)</span>
                {summary.hrRecovery.drop2Min != null && <> · {fmtDrop(summary.hrRecovery.drop2Min)} <span className="text-white/45">(2 min)</span></>}
              </span>
            </div>
          );
        })()}
        <HrLine curve={summary.curve} labels={summary.labels} interactive maxHr={maxHr} chopZones={activeChopZones} totalSec={resolvedTotalSec} height={96} />
        {activeChopZones
          ? <ChopZonesBar curve={summary.curve} chopZones={activeChopZones} />
          : <StandardZonesBar curve={summary.curve} maxHr={maxHr} maxHrSource={maxHrSource} />
        }
        {cmp && (
          <div className="text-[11px] text-white/60 leading-snug pt-1 border-t border-white/10">
            {tr('Mot', 'Vs.')} {cmp.basis === 'code' ? tr('samma pass', 'same workout') : tr('senaste liknande pass', 'last similar workout')} ({fmtDate(cmp.prev.date)}):
            <div>
              {tr('Snittpuls', 'Avg HR')}{delta(cmp.dAvg, true, ' bpm')} · {tr('Maxpuls', 'Max HR')}{delta(cmp.dMax, true, ' bpm')}
              {cmp.dInZone != null && <> · {tr('I zon', 'In zone')}{delta(cmp.dInZone, false, ' %')}</>}
            </div>
          </div>
        )}
        {renderCoverageNotice(summary.coveragePct)}
      </div>
    );
  }

  const CATEGORY_DOT = {
    cardio: 'bg-[#7EB7CE]',
    strength: 'bg-[#E2AE72]',
    rehab: 'bg-[#88BC9E]'
  };

  function TrendBarChart({ points, unit, selectedKey, onSelect, activeColor = 'bg-sky-400', idleColor = 'bg-sky-400/35' }) {
    const scrollRef = useRef(null);
    const barRefs = useRef({});
    const didInitRef = useRef(false);
    const scrollable = points && points.length > 8;
    const seriesSig = points && points.length ? `${points[0].key}:${points[points.length - 1].key}:${points.length}:${unit}` : '';

    useEffect(() => {
      const snapToEnd = () => {
        const el = scrollRef.current;
        if (el) el.scrollLeft = el.scrollWidth;
      };
      snapToEnd();
      const raf = requestAnimationFrame(snapToEnd);
      const t = setTimeout(snapToEnd, 60);
      return () => { cancelAnimationFrame(raf); clearTimeout(t); };
    }, [seriesSig]);

    useEffect(() => {
      if (!didInitRef.current) { didInitRef.current = true; return; }
      if (!selectedKey) return;
      const target = barRefs.current[selectedKey];
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
      }
    }, [selectedKey]);

    if (!points || !points.length) return null;
    const maxVal = Math.max(1, ...points.map(p => p.value || 0));
    return (
      <div>
        {scrollable && (
          <div className="text-[9px] text-white/35 text-right mb-0.5">{tr(`← Dra för äldre (${points.length})`, `← Scroll for older (${points.length})`)}</div>
        )}
        <div
          ref={scrollRef}
          className={scrollable ? 'overflow-x-auto scrollbar-hide -mx-1 px-1 pb-0.5' : ''}
        >
          <div
            className={scrollable ? 'flex items-end gap-1.5 pt-2 w-max' : 'grid gap-1.5 items-end pt-2'}
            style={scrollable ? undefined : { gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
          >
            {points.map((p, idx) => {
              const pct = p.value > 0 ? Math.max(10, Math.round((p.value / maxVal) * 100)) : 3;
              const isSelected = selectedKey && p.key === selectedKey;
              const clickable = !!(onSelect && p.count > 0);
              const showYear = p.year && (idx === 0 || points[idx - 1].year !== p.year);
              return (
                <button
                  key={p.key}
                  ref={el => { if (el) barRefs.current[p.key] = el; }}
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && onSelect(p.key)}
                  className={`flex flex-col items-center gap-1 ${scrollable ? 'w-10 shrink-0' : 'min-w-0'} ${clickable ? 'cursor-pointer group' : 'cursor-default'}`}
                  title={`${p.label}: ${p.value} ${unit}`}
                >
                  <span className={`text-[9px] font-bold tabular-nums leading-none ${p.value > 0 ? (isSelected ? 'text-white' : 'text-white/60') : 'text-white/20'}`}>
                    {p.value > 0 ? p.value : '·'}
                  </span>
                  <div className="w-full h-16 flex items-end justify-center px-0.5">
                    <div
                      className={`w-full max-w-[26px] rounded-t-md transition-all ${p.value === 0 ? 'bg-white/10' : isSelected ? `${activeColor} shadow-[0_0_10px_rgba(56,189,248,0.4)]` : `${idleColor} group-hover:opacity-90`}`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className={`text-[9px] font-semibold truncate w-full text-center leading-tight ${isSelected ? 'text-sky-200 font-bold' : 'text-white/40'}`}>
                    {p.shortLabel}
                  </span>
                  {scrollable && (
                    <span className="text-[8px] text-white/25 leading-none h-2.5">
                      {showYear ? p.year : ''}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  function HrHomeCard({ history = [], exercises, exerciseLoads, onOpenHistory, weekSlot = null, weekCount = null }) {
    const POTS = window.POTS;
    const hr = useHrMonitor();
    const hrLogs = HR && HR.log ? HR.log.list() : [];
    const sessions = useMemo(
      () => POTS && POTS.buildTrainingHistory ? POTS.buildTrainingHistory(history, hrLogs, exercises, exerciseLoads, CHOP.DAYS) : [],
      [history, hrLogs.length, exercises, exerciseLoads]
    );
    const latest = sessions[0] || null;
    const cmp = latest && latest.hr && latest.hr.hrLog && HR && HR.log ? HR.log.compare(hrLogs, latest.hr.hrLog) : null;
    const latestCurve = latest && latest.hr && Array.isArray(latest.hr.curve) ? latest.hr.curve : null;
    const latestTotalSec = latestCurve && HR && HR.resolveCurveDurationSec
      ? HR.resolveCurveDurationSec(latestCurve, latest.hr.durationSec, latest.minutes)
      : null;
    const txTag = (tag) => (I18N && I18N.txDifficultyTag ? I18N.txDifficultyTag(tag) : tag);
    const primaryDiff = latest && latest.difficulty && latest.difficulty.length ? latest.difficulty.slice(0, 2).map(txTag).join(' · ') : null;

    return (
      <section className="nordic-card rounded-[24px] p-3.5 sm:p-4 mb-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#A6A198] truncate">
              {weekSlot ? tr('Aktivitet · 7 dagar', 'Activity · 7 days') : tr('Träningshistorik', 'Workout history')}
            </span>
            {weekSlot && typeof weekCount === 'number' && weekCount > 0 && (
              <span className="text-[10px] font-semibold text-[#F2D5AE] bg-[#E2AE72]/15 px-2.5 py-0.5 rounded-full tabular-nums shrink-0">
                {tr(`${weekCount} pass`, `${weekCount} ${weekCount === 1 ? 'session' : 'sessions'}`)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenHistory}
            className="text-[11px] font-medium text-[#A6A198] hover:text-[#F4F1EA] transition-colors shrink-0"
          >
            {sessions.length > 0
              ? tr(`Historik (${sessions.length}) ›`, `History (${sessions.length}) ›`)
              : tr('Historik ›', 'History ›')}
          </button>
        </div>

        {weekSlot ? (
          <div>{weekSlot}</div>
        ) : (
        <button
          type="button"
          onClick={onOpenHistory}
          className="w-full text-left group active:scale-[0.99] transition-all"
        >
          {latest ? (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${CATEGORY_DOT[latest.category] || 'bg-[#A6A198]'}`} />
                  <span className="text-[14px] font-semibold text-[#F4F1EA] group-hover:text-white truncate">
                    {I18N ? I18N.txPassName(latest.name) : latest.name}
                  </span>
                  {latest.minutes != null && (
                    <span className="text-[11px] font-medium text-[#8E8A82] shrink-0 tabular-nums">
                      {latest.estimated ? '~' : ''}{latest.minutes} min
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#8E8A82] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                  <span>{fmtDate(latest.date)}</span>
                  {primaryDiff && (
                    <React.Fragment>
                      <span className="text-white/15">·</span>
                      <span className="truncate">{primaryDiff}</span>
                    </React.Fragment>
                  )}
                  {latest.hr ? (
                    <React.Fragment>
                      <span className="text-white/15">·</span>
                      <span className="text-[#D4CFC6]">
                        <span className="text-[#E5807E] mr-1">♥</span>
                        <b className="text-[#F4F1EA] font-semibold">{latest.hr.avg != null ? latest.hr.avg : '–'}</b>
                        {latest.hr.max != null ? `/${latest.hr.max}` : ''} bpm
                      </span>
                      {latest.hr.inZonePct != null && (
                        <span className="text-[#99C8AD] font-semibold">{latest.hr.inZonePct}% {tr('i zon', 'in zone')}</span>
                      )}
                      {cmp && cmp.dAvg != null && (
                        <span className={`text-[10px] font-bold ${cmp.dAvg < 0 ? 'text-[#99C8AD]' : cmp.dAvg > 0 ? 'text-[#E2AE72]' : 'text-[#837F77]'}`}>
                          {cmp.dAvg > 0 ? '+' : ''}{cmp.dAvg} bpm
                        </span>
                      )}
                    </React.Fragment>
                  ) : latest.performed && latest.performed.length > 0 ? (
                    <React.Fragment>
                      <span className="text-white/15">·</span>
                      <span>
                        {tr(
                          `${latest.performed.length} övningar${latest.loads && latest.loads.length ? ` · ${latest.loads.length} vikter/band` : ''}`,
                          `${latest.performed.length} exercises${latest.loads && latest.loads.length ? ` · ${latest.loads.length} loads` : ''}`
                        )}
                      </span>
                    </React.Fragment>
                  ) : hr.status === 'connected' ? (
                    <React.Fragment>
                      <span className="text-white/15">·</span>
                      <span className="text-[#99C8AD]">{tr(`Pulsmätare ${hr.bpm ? `${hr.bpm} bpm` : 'ansluten'}`, `HR ${hr.bpm ? `${hr.bpm} bpm` : 'connected'}`)}</span>
                    </React.Fragment>
                  ) : null}
                </div>
              </div>
              {latestCurve && latestCurve.length >= 2 ? (
                <div className="w-16 shrink-0 opacity-95">
                  <HrLine curve={latestCurve} totalSec={latestTotalSec} height={28} stroke="var(--pt-coral, #E5807E)" />
                </div>
              ) : (
                <span className="text-[#78746C] group-hover:text-[#F4F1EA] text-sm shrink-0 transition-colors">›</span>
              )}
            </div>
          ) : (
            <div className="text-[12px] text-[#9E9990] leading-snug flex items-center justify-between gap-2">
              <span>
                {hr.status === 'connected' ? (
                  <span className="text-[#A2CEB4] font-medium">
                    {tr(
                      `Pulsmätare ansluten${hr.bpm ? ` · ${hr.bpm} bpm` : ''} — pass och trender sparas här.`,
                      `HR monitor connected${hr.bpm ? ` · ${hr.bpm} bpm` : ''} — workouts and trends appear here.`
                    )}
                  </span>
                ) : (
                  tr(
                    'Inga pass ännu — här samlas längd, pulsdata och trender över tid.',
                    'No workouts yet — duration, heart rate data and trends appear here.'
                  )
                )}
              </span>
              <span className="text-[#78746C] shrink-0">›</span>
            </div>
          )}
        </button>
        )}
      </section>
    );
  }

  function HrHistoryView({ history = [], exercises, exerciseLoads, onClose }) {
    const POTS = window.POTS;
    const [hrLogs, setHrLogs] = useState(() => (HR && HR.log ? HR.log.list() : []));
    const [viewMode, setViewMode] = useState('week'); // 'week' | 'month' | 'all'
    const [category, setCategory] = useState('all'); // 'all' | 'cardio' | 'strength' | 'rehab'
    const [passType, setPassType] = useState('all');
    const [trendMetric, setTrendMetric] = useState('minutes'); // 'minutes' | 'count' | 'hr' | 'level'
    const [selectedPeriodKey, setSelectedPeriodKey] = useState(null);
    const [openId, setOpenId] = useState(null);
    const [limit, setLimit] = useState(30);

    const allSessions = useMemo(
      () => POTS && POTS.buildTrainingHistory ? POTS.buildTrainingHistory(history, hrLogs, exercises, exerciseLoads, CHOP.DAYS) : [],
      [history, hrLogs, exercises, exerciseLoads]
    );

    const delHr = async (logId) => {
      if (!logId || !HR || !HR.log) return;
      if (await askConfirm({
        title: tr('Ta bort pulsdata?', 'Delete heart rate data?'),
        message: tr('Pulsdatan för det här passet tas bort permanent.', 'Heart rate data for this session will be permanently deleted.'),
        confirmLabel: tr('Ta bort', 'Delete'),
        tone: 'danger'
      })) {
        HR.log.remove(undefined, logId);
        setHrLogs(HR.log.list());
      }
    };

    const catCounts = useMemo(() => {
      const c = { all: allSessions.length, cardio: 0, strength: 0, rehab: 0 };
      allSessions.forEach(s => { if (c[s.category] != null) c[s.category]++; });
      return c;
    }, [allSessions]);

    const categoryFiltered = useMemo(
      () => category === 'all' ? allSessions : allSessions.filter(s => s.category === category),
      [allSessions, category]
    );

    const passTypeOptions = useMemo(() => {
      const map = {}, list = [];
      categoryFiltered.forEach(s => {
        if (!map[s.passType]) {
          map[s.passType] = { id: s.passType, label: I18N ? I18N.txPassName(s.passTypeLabel) : s.passTypeLabel, count: 0 };
          list.push(map[s.passType]);
        }
        map[s.passType].count++;
      });
      return list.sort((a, b) => b.count - a.count);
    }, [categoryFiltered]);

    const filtered = useMemo(
      () => passType === 'all' ? categoryFiltered : categoryFiltered.filter(s => s.passType === passType),
      [categoryFiltered, passType]
    );

    const periodMode = viewMode === 'month' ? 'month' : 'week';
    const periods = useMemo(
      () => POTS && POTS.groupTrainingPeriods ? POTS.groupTrainingPeriods(filtered, periodMode) : [],
      [filtered, periodMode]
    );

    const activePeriodIdx = useMemo(() => {
      if (!periods.length) return -1;
      if (selectedPeriodKey) {
        const idx = periods.findIndex(p => p.key === selectedPeriodKey);
        if (idx !== -1) return idx;
      }
      return 0;
    }, [periods, selectedPeriodKey]);

    const activePeriod = activePeriodIdx >= 0 ? periods[activePeriodIdx] : null;
    const shownSessions = viewMode === 'all'
      ? filtered.slice(0, limit)
      : (activePeriod ? activePeriod.sessions : []);

    const hasAnyHr = filtered.some(s => s.hr && s.hr.avg != null);
    const hasAnyLevel = filtered.some(s => s.level != null);

    const effectiveTrendMetric =
      (trendMetric === 'hr' && !hasAnyHr) || (trendMetric === 'level' && !hasAnyLevel)
        ? 'minutes'
        : trendMetric;

    const trendData = useMemo(() => {
      if (!POTS || !POTS.buildTrendSeries || !filtered.length) return { kind: 'empty', points: [] };
      const tMode = viewMode === 'month' ? 'month' : 'week';
      if (effectiveTrendMetric === 'minutes' || effectiveTrendMetric === 'count') {
        const pts = POTS.buildTrendSeries(filtered, tMode, effectiveTrendMetric, 'all');
        const activePts = pts.filter(p => p.value > 0);
        const total = pts.reduce((a, p) => a + p.value, 0);
        const avgPerPeriod = pts.length ? Math.round((total / pts.length) * 10) / 10 : 0;
        return {
          kind: 'bar', points: pts, total, avgPerPeriod, activeCount: activePts.length,
          unit: effectiveTrendMetric === 'minutes' ? 'min' : tr('pass', 'sessions'),
          periodWord: tMode === 'month' ? tr('mån', 'mo') : tr('v', 'wk')
        };
      }
      if (effectiveTrendMetric === 'hr') {
        const basePts = POTS.buildTrendSeries(filtered, tMode, 'baseHr', 'all');
        if (basePts.length >= 2) {
          const d = basePts[basePts.length - 1].value - basePts[0].value;
          return {
            kind: 'line', points: basePts,
            title: tr('Base Pace-snittpuls över tid', 'Base Pace avg HR over time'),
            stroke: '#34d399', unit: 'bpm', delta: d, goodWhenLower: true,
            note: tr('Lägre puls vid samma ansträngning tyder på bättre kondition.', 'Lower heart rate at the same effort indicates improved fitness.')
          };
        }
        const hrPts = POTS.buildTrendSeries(filtered, tMode, 'avgHr', 'all');
        if (hrPts.length >= 2) {
          const d = hrPts[hrPts.length - 1].value - hrPts[0].value;
          return {
            kind: 'line', points: hrPts,
            title: tr('Snittpuls över tid', 'Avg heart rate over time'),
            stroke: '#fb7185', unit: 'bpm', delta: d, goodWhenLower: true,
            note: tr(
              `${hrPts.length} ${tMode === 'month' ? 'månader' : 'veckor'} med pulsdata.`,
              `${hrPts.length} ${tMode === 'month' ? 'months' : 'weeks'} with heart rate data.`
            )
          };
        }
        const sessionHr = filtered.slice().reverse().filter(s => s.hr && s.hr.avg != null).map(s => ({ key: s.id, shortLabel: fmtDate(s.date), value: s.hr.avg }));
        if (sessionHr.length >= 2) {
          const d = sessionHr[sessionHr.length - 1].value - sessionHr[0].value;
          return {
            kind: 'line', points: sessionHr,
            title: tr('Snittpuls per pass', 'Avg HR per session'),
            stroke: '#fb7185', unit: 'bpm', delta: d, goodWhenLower: true,
            note: tr(`${sessionHr.length} pass med pulsdata.`, `${sessionHr.length} sessions with heart rate data.`)
          };
        }
        return { kind: 'single', message: tr('Minst 2 pass med pulsdata behövs för att rita pulstrend.', 'At least 2 sessions with HR data are needed to plot a trend.') };
      }
      if (effectiveTrendMetric === 'level') {
        const lvlPts = POTS.buildTrendSeries(filtered, tMode, 'level', 'all');
        if (lvlPts.length >= 2) {
          const d = Math.round((lvlPts[lvlPts.length - 1].value - lvlPts[0].value) * 10) / 10;
          return { kind: 'line', points: lvlPts, title: tr('Nivå styrka över tid', 'Strength level over time'), stroke: '#a78bfa', unit: '', delta: d, goodWhenLower: false, note: tr(`Skala 1–${POTS.MAX_LEVEL}.`, `Scale 1–${POTS.MAX_LEVEL}.`) };
        }
        const sessionLvl = filtered.slice().reverse().filter(s => s.level != null).map(s => ({ key: s.id, shortLabel: fmtDate(s.date), value: s.level }));
        if (sessionLvl.length >= 2) {
          const d = Math.round((sessionLvl[sessionLvl.length - 1].value - sessionLvl[0].value) * 10) / 10;
          return { kind: 'line', points: sessionLvl, title: tr('Nivå styrka per pass', 'Strength level per session'), stroke: '#a78bfa', unit: '', delta: d, goodWhenLower: false, note: tr(`Skala 1–${POTS.MAX_LEVEL}.`, `Scale 1–${POTS.MAX_LEVEL}.`) };
        }
        return { kind: 'single', message: tr('Minst 2 styrkepass behövs för att rita nivåtrend.', 'At least 2 strength sessions are needed to plot a level trend.') };
      }
      return { kind: 'empty', points: [] };
    }, [filtered, viewMode, effectiveTrendMetric]);

    const maxCurves = HR && HR.log ? (HR.log.MAX_CURVES || 60) : 60;
    const WEEKDAY_SHORT = I18N && I18N.isEn() ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['M', 'T', 'O', 'T', 'F', 'L', 'S'];

    const fmtDateTime = (iso) => {
      if (!iso) return '';
      const d = new Date(iso);
      const t = d.toLocaleTimeString(I18N ? I18N.locale() : 'sv-SE', { hour: '2-digit', minute: '2-digit' });
      return `${fmtDate(iso)} · ${t}`;
    };

    const selectCategory = (cat) => {
      setCategory(cat);
      setPassType('all');
      setSelectedPeriodKey(null);
      setLimit(30);
    };

    const selectViewMode = (mode) => {
      setViewMode(mode);
      setSelectedPeriodKey(null);
      setLimit(30);
    };

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-y-auto scrollbar-hide text-left">
        <header className="flex items-center justify-between mb-4 shrink-0">
          <div className="flex items-center">
            <button type="button" aria-label={tr('Tillbaka', 'Back')} onClick={onClose} className="p-2 -ml-2 rounded-full mr-2 hover:bg-white/5"><BackIcon /></button>
            <h1 className="text-sm font-bold uppercase text-white/60 tracking-widest">{tr('Träningshistorik', 'Workout history')}</h1>
          </div>
          {allSessions.length > 0 && (
            <span className="text-[10px] font-semibold text-white/45 tabular-nums">{tr(`${allSessions.length} pass`, `${allSessions.length} sessions`)}</span>
          )}
        </header>

        {allSessions.length === 0 ? (
          <div className="glass-card rounded-[20px] p-5 text-white/55 text-sm leading-relaxed">
            {tr(
              'Inga genomförda pass ännu. När du slutför konditions-, styrke- eller övriga pass samlas datum, längd, svårighetsgrad, pulsdata och trender här.',
              'No completed workouts yet. Once you finish cardio, strength, or other sessions, dates, duration, difficulty, heart rate data and trends will be collected here.'
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3 pb-6">
            {/* VY-VÄLJARE: VECKA / MÅNAD / ALLA */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-[16px] bg-white/[0.04] border border-white/10">
              {[['week', tr('Vecka', 'Week')], ['month', tr('Månad', 'Month')], ['all', tr('Alla pass', 'All')]].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectViewMode(id)}
                  className={`py-2 rounded-[12px] text-[11px] font-bold transition-all ${viewMode === id ? 'bg-sky-500/25 text-sky-100 border border-sky-400/40 shadow-sm' : 'text-white/55 hover:text-white/85 border border-transparent'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* FILTER PÅ KATEGORI */}
            <div className="flex flex-wrap gap-1.5">
              {[['all', tr('Alla', 'All')], ['cardio', tr('Kondition', 'Cardio')], ['strength', tr('Styrka', 'Strength')], ['rehab', tr('Övrigt', 'Other')]]
                .filter(([id]) => id === 'all' || catCounts[id] > 0)
                .map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectCategory(id)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors border flex items-center gap-1.5 ${category === id ? 'bg-blue-500/25 border-blue-400/50 text-blue-100' : 'bg-white/5 border-white/10 text-white/55 hover:bg-white/10'}`}
                  >
                    {id !== 'all' && <span className={`w-1.5 h-1.5 rounded-full ${CATEGORY_DOT[id]}`} />}
                    <span>{label}</span>
                    <span className="text-[10px] opacity-65 tabular-nums">{catCounts[id]}</span>
                  </button>
                ))}
            </div>

            {/* FILTER PÅ SPECIFIK PASSTYP */}
            {passTypeOptions.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-0.5 -mx-1 px-1">
                <button
                  type="button"
                  onClick={() => { setPassType('all'); setSelectedPeriodKey(null); setLimit(30); }}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-semibold shrink-0 border transition-colors ${passType === 'all' ? 'bg-white/15 border-white/30 text-white' : 'bg-white/[0.03] border-white/10 text-white/50 hover:text-white/80'}`}
                >
                  {tr('Alla typer', 'All types')}
                </button>
                {passTypeOptions.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => { setPassType(opt.id); setSelectedPeriodKey(null); setLimit(30); }}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-semibold shrink-0 border transition-colors ${passType === opt.id ? 'bg-white/15 border-white/30 text-white' : 'bg-white/[0.03] border-white/10 text-white/50 hover:text-white/80'}`}
                  >
                    {opt.label} ({opt.count})
                  </button>
                ))}
              </div>
            )}

            {/* TRENDER ÖVER TID */}
            {filtered.length > 0 && (
              <section className="glass-card rounded-[20px] p-4">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-white/55">{tr('Trender över tid', 'Trends over time')}</span>
                  <div className="flex gap-1">
                    {[
                      ['minutes', 'Min'],
                      ['count', tr('Pass', 'Count')],
                      ...(hasAnyHr ? [['hr', tr('Puls', 'HR')]] : []),
                      ...(hasAnyLevel ? [['level', tr('Nivå', 'Level')]] : [])
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setTrendMetric(id)}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors border ${effectiveTrendMetric === id ? 'bg-sky-500/25 border-sky-400/40 text-sky-100' : 'bg-white/5 border-white/10 text-white/50 hover:text-white/80'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {trendData.kind === 'bar' && (
                  <React.Fragment>
                    <TrendBarChart
                      points={trendData.points}
                      unit={trendData.unit}
                      selectedKey={viewMode !== 'all' && activePeriod ? activePeriod.key : null}
                      onSelect={viewMode !== 'all' ? (key) => setSelectedPeriodKey(key) : null}
                      activeColor={effectiveTrendMetric === 'minutes' ? 'bg-sky-400' : 'bg-emerald-400'}
                      idleColor={effectiveTrendMetric === 'minutes' ? 'bg-sky-400/35' : 'bg-emerald-400/35'}
                    />
                    <div className="flex items-center justify-between text-[10px] text-white/45 mt-2 pt-2 border-t border-white/5 tabular-nums">
                      <span>{tr('Snitt', 'Avg')} {trendData.avgPerPeriod} {trendData.unit}/{trendData.periodWord}</span>
                      <span>{tr('Totalt', 'Total')} {trendData.total} {trendData.unit} ({trendData.points.length} {trendData.periodWord})</span>
                    </div>
                  </React.Fragment>
                )}

                {trendData.kind === 'line' && (
                  <React.Fragment>
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <span className="text-[11px] font-semibold text-white/80">{trendData.title}</span>
                      <span className="text-[11px] font-bold tabular-nums">
                        <span className="text-white">{trendData.points[trendData.points.length - 1].value}{trendData.unit ? ` ${trendData.unit}` : ''}</span>
                        {trendData.delta !== 0 && (
                          <span className={`ml-1.5 text-[10px] ${(trendData.delta < 0) === trendData.goodWhenLower ? 'text-emerald-300' : 'text-amber-300'}`}>
                            ({trendData.delta > 0 ? '+' : ''}{trendData.delta}{trendData.unit ? ` ${trendData.unit}` : ''})
                          </span>
                        )}
                      </span>
                    </div>
                    <HrLine values={trendData.points.map(p => p.value)} stroke={trendData.stroke} height={54} />
                    <div className="flex justify-between text-[9px] text-white/35 mt-1">
                      <span>{trendData.points[0].shortLabel}</span>
                      <span>{trendData.points[trendData.points.length - 1].shortLabel}</span>
                    </div>
                    <div className="text-[10px] text-white/45 mt-1">{trendData.note}</div>
                  </React.Fragment>
                )}

                {trendData.kind === 'single' && (
                  <p className="text-[11px] text-white/45 py-2">{trendData.message}</p>
                )}
              </section>
            )}

            {/* PERIODNAVIGERING & SAMMANFATTNING (VECKA / MÅNAD) */}
            {viewMode !== 'all' && activePeriod && (
              <section className="glass-card rounded-[20px] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-label={tr('Föregående period', 'Previous period')}
                    disabled={activePeriodIdx >= periods.length - 1}
                    onClick={() => setSelectedPeriodKey(periods[activePeriodIdx + 1].key)}
                    className="w-8 h-8 rounded-full glass-btn flex items-center justify-center text-white/80 disabled:opacity-25 text-sm font-bold"
                  >‹</button>
                  <div className="text-center min-w-0">
                    <div className="text-sm font-bold text-white truncate">{activePeriod.label}</div>
                    {activePeriodIdx > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedPeriodKey(periods[0].key)}
                        className="text-[10px] text-sky-300/85 hover:text-sky-200 font-semibold"
                      >
                        {tr('Tillbaka till senaste ›', 'Back to latest ›')}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={tr('Nästa period', 'Next period')}
                    disabled={activePeriodIdx <= 0}
                    onClick={() => setSelectedPeriodKey(periods[activePeriodIdx - 1].key)}
                    className="w-8 h-8 rounded-full glass-btn flex items-center justify-center text-white/80 disabled:opacity-25 text-sm font-bold"
                  >›</button>
                </div>

                {/* 7-dagarsöversikt i Veckovy */}
                {viewMode === 'week' && activePeriod.days && (
                  <div className="grid grid-cols-7 gap-1.5">
                    {activePeriod.days.map((dk, i) => {
                      const daySessions = activePeriod.sessions.filter(s => s.dayKey === dk);
                      const hasC = daySessions.some(s => s.category === 'cardio');
                      const hasS = daySessions.some(s => s.category === 'strength');
                      const hasR = daySessions.some(s => s.category === 'rehab');
                      return (
                        <div
                          key={dk}
                          className={`rounded-[12px] py-1.5 px-1 text-center border ${daySessions.length ? 'bg-white/[0.07] border-white/15' : 'bg-black/15 border-white/5'}`}
                        >
                          <div className={`text-[9px] font-bold ${daySessions.length ? 'text-white/85' : 'text-white/30'}`}>{WEEKDAY_SHORT[i]}</div>
                          <div className="flex items-center justify-center gap-0.5 mt-1 h-2">
                            {hasC && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />}
                            {hasS && <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />}
                            {hasR && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
                            {!daySessions.length && <span className="w-1 h-1 rounded-full bg-white/10" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Period-KPI:er */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-black/20 rounded-[12px] p-2 text-center">
                    <div className="text-[9px] font-bold uppercase tracking-widest text-white/40">{tr('Pass', 'Sessions')}</div>
                    <div className="text-base font-bold text-white tabular-nums">{activePeriod.count}</div>
                    <div className="text-[9px] text-white/40 truncate">
                      {[activePeriod.cardioCount ? `${activePeriod.cardioCount} ${tr('kond', 'cardio')}` : null, activePeriod.strengthCount ? `${activePeriod.strengthCount} ${tr('styrka', 'str')}` : null, activePeriod.rehabCount ? `${activePeriod.rehabCount} ${tr('övrigt', 'other')}` : null].filter(Boolean).join(' · ') || '–'}
                    </div>
                  </div>
                  <div className="bg-black/20 rounded-[12px] p-2 text-center">
                    <div className="text-[9px] font-bold uppercase tracking-widest text-white/40">{tr('Total tid', 'Total time')}</div>
                    <div className="text-base font-bold text-white tabular-nums">
                      {activePeriod.totalMinutes > 0 ? `${activePeriod.anyEstimated ? '~' : ''}${activePeriod.totalMinutes}` : '–'}
                      {activePeriod.totalMinutes > 0 && <span className="text-[9px] text-white/40 font-normal"> min</span>}
                    </div>
                    <div className="text-[9px] text-white/40">
                      {activePeriod.count > 0 && activePeriod.totalMinutes > 0 ? `~${Math.round(activePeriod.totalMinutes / activePeriod.count)} ${tr('min/pass', 'min/sess')}` : '–'}
                    </div>
                  </div>
                  <div className="bg-black/20 rounded-[12px] p-2 text-center">
                    {activePeriod.avgHr != null ? (
                      <React.Fragment>
                        <div className="text-[9px] font-bold uppercase tracking-widest text-rose-300/80">{tr('Snittpuls', 'Avg HR')}</div>
                        <div className="text-base font-bold text-white tabular-nums">{activePeriod.avgHr}<span className="text-[9px] text-white/40 font-normal"> bpm</span></div>
                        <div className="text-[9px] text-emerald-300/80">{activePeriod.avgInZonePct != null ? `${activePeriod.avgInZonePct}% ${tr('i zon', 'in zone')}` : (activePeriod.avgLevel != null ? `${tr('Nivå', 'Level')} ${activePeriod.avgLevel}` : tr('pulslogg', 'HR log'))}</div>
                      </React.Fragment>
                    ) : (
                      <React.Fragment>
                        <div className="text-[9px] font-bold uppercase tracking-widest text-violet-300/80">{tr('Nivå styrka', 'Strength lvl')}</div>
                        <div className="text-base font-bold text-white tabular-nums">{activePeriod.avgLevel != null ? activePeriod.avgLevel : '–'}</div>
                        <div className="text-[9px] text-white/40">{activePeriod.avgLevel != null ? `${tr('av', 'of')} ${POTS.MAX_LEVEL}` : tr('ej angivet', 'not set')}</div>
                      </React.Fragment>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* PASSLISTA */}
            {shownSessions.length === 0 ? (
              <div className="glass-card rounded-[20px] p-5 text-white/50 text-xs text-center">
                {tr('Inga pass matchar det valda filtret.', 'No sessions match the selected filter.')}
              </div>
            ) : (
              shownSessions.map(s => {
                const isOpen = openId === s.id;
                const cmp = s.hr && s.hr.hrLog && HR && HR.log ? HR.log.compare(hrLogs, s.hr.hrLog) : null;
                const hasCurve = !!(s.hr && Array.isArray(s.hr.curve) && s.hr.curve.length >= 2);
                const zoneKeys = s.hr && s.hr.byZone
                  ? Object.keys(s.hr.byZone).filter(z => !(z === 'strength' && Object.keys(s.hr.byZone).length === 1))
                  : [];
                const hasDetails = !!(s.hr || (s.performed && s.performed.length) || (s.loads && s.loads.length));

                return (
                  <section key={s.id} className="glass-card rounded-[20px] p-4">
                    <button
                      type="button"
                      onClick={() => hasDetails && setOpenId(isOpen ? null : s.id)}
                      className={`w-full text-left ${hasDetails ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      <div className="flex justify-between items-baseline gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${CATEGORY_DOT[s.category] || 'bg-white/40'}`} />
                          <span className="text-sm font-semibold text-white truncate">{I18N ? I18N.txPassName(s.name) : s.name}</span>
                        </div>
                        <span className="text-[10px] text-white/45 shrink-0 tabular-nums">{fmtDateTime(s.date)}</span>
                      </div>

                      {/* LÄNGD + SVÅRIGHETSGRAD / INTENSITET */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {s.minutes != null && (
                          <span className="px-2 py-0.5 rounded-full bg-white/[0.07] border border-white/10 text-[10px] font-semibold text-white/80 tabular-nums">
                            {s.estimated ? '~' : ''}{s.minutes} min
                          </span>
                        )}
                        {s.difficulty.map((tag, i) => (
                          <span key={i} className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[10px] font-medium text-white/70">
                            {I18N && I18N.txDifficultyTag ? I18N.txDifficultyTag(tag) : tag}
                          </span>
                        ))}
                        {s.loads && s.loads.length > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/25 text-[10px] font-medium text-violet-200">
                            {tr(
                              `${s.loads.length} belastning${s.loads.length === 1 ? '' : 'ar'}`,
                              `${s.loads.length} logged load${s.loads.length === 1 ? '' : 's'}`
                            )}
                          </span>
                        )}
                      </div>

                      {/* PULSDATA (OM DEN FINNS) */}
                      {s.hr && (
                        <div className="text-[12px] text-white/75 mt-2 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="text-rose-300/90">♥</span>
                          <span>{tr('Snitt', 'Avg')} <b className="text-white">{s.hr.avg != null ? s.hr.avg : '–'}</b></span>
                          {s.hr.max != null && <span>· Max <b className="text-white">{s.hr.max}</b> bpm</span>}
                          {s.hr.inZonePct != null && <span>· <b className="text-emerald-300">{s.hr.inZonePct}%</b> {tr('i zon', 'in zone')}</span>}
                          {s.hr.coveragePct != null && s.hr.coveragePct < ((HR && HR.MIN_AGGREGATE_COVERAGE_PCT) || 60) && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/25 text-amber-200/90 font-semibold">
                              {s.hr.coveragePct}% {tr('puls', 'HR')}
                            </span>
                          )}
                          {cmp && cmp.dAvg != null && (
                            <span className={`text-[11px] ${cmp.dAvg < 0 ? 'text-emerald-300' : cmp.dAvg > 0 ? 'text-amber-300' : 'text-white/40'}`}>
                              ({cmp.dAvg > 0 ? '+' : ''}{cmp.dAvg} bpm)
                            </span>
                          )}
                        </div>
                      )}
                    </button>

                    {isOpen && (
                      <div className="mt-3 pt-3 border-t border-white/10 flex flex-col gap-2.5">
                        {s.hr && (
                          hasCurve ? (
                            (() => {
                              const { maxHr, source: maxHrSource } = resolveUserMaxHr();
                              const isChopSession = s.hr.inZonePct != null || s.hr.curve.some(c => c[2] && CHOP && CHOP.ZONES && CHOP.ZONES[c[2]]);
                              let sessionChopZones = null;
                              if (isChopSession) {
                                try {
                                  const st = E && E.load ? E.load() : null;
                                  sessionChopZones = (st && st.zones) || (CHOP && CHOP.DEFAULT_ZONES) || null;
                                } catch (e) {
                                  sessionChopZones = (CHOP && CHOP.DEFAULT_ZONES) || null;
                                }
                              }
                              const sessionTotalSec = HR && HR.resolveCurveDurationSec
                                ? HR.resolveCurveDurationSec(s.hr.curve, s.hr.durationSec, s.minutes)
                                : s.hr.durationSec;
                              return (
                                <div className="flex flex-col gap-2.5">
                                  <HrLine curve={s.hr.curve} labels={s.hr.labels} interactive maxHr={maxHr} chopZones={sessionChopZones} totalSec={sessionTotalSec} height={92} />
                                  {sessionChopZones
                                    ? <ChopZonesBar curve={s.hr.curve} chopZones={sessionChopZones} />
                                    : <StandardZonesBar curve={s.hr.curve} maxHr={maxHr} maxHrSource={maxHrSource} />
                                  }
                                  {renderCoverageNotice(s.hr.coveragePct)}
                                </div>
                              );
                            })()
                          ) : (
                            <div className="flex flex-col gap-1.5">
                              <div className="text-[10px] text-white/40 bg-black/20 rounded-[12px] px-3 py-2">
                                {tr(
                                  `Detaljkurva sparas för de ${maxCurves} senaste passen — snitt, max och zondata bevaras längre.`,
                                  `Detailed curve is kept for the last ${maxCurves} sessions — averages, max and zone data are retained longer.`
                                )}
                              </div>
                              {renderCoverageNotice(s.hr.coveragePct)}
                            </div>
                          )
                        )}
                        {zoneKeys.length > 0 && (
                          <div className="space-y-1">
                            {zoneKeys.map(z => (
                              <div key={z} className="flex justify-between text-[11px] text-white/65 tabular-nums">
                                <span>{I18N ? I18N.txZoneName(z, (CHOP.ZONES[z] || {}).name || (z === 'strength' ? 'Styrketräning' : z)) : ((CHOP.ZONES[z] || {}).name || (z === 'strength' ? 'Styrketräning' : z))}</span>
                                <span>{tr('snitt', 'avg')} {s.hr.byZone[z].avg} · max {s.hr.byZone[z].max}{s.hr.byZone[z].inZonePct != null ? ` · ${s.hr.byZone[z].inZonePct}% ${tr('i zon', 'in zone')}` : ''}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {s.performed && s.performed.length > 0 && (
                          <div className="text-[11px] text-white/60 leading-relaxed">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-white/40 block mb-0.5">{tr('Utförda övningar', 'Completed exercises')}</span>
                            {s.performed.join(' · ')}
                          </div>
                        )}
                        {s.loads && s.loads.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-white/40 block">{tr('Loggad belastning', 'Logged load')}</span>
                            {s.loads.map(l => (
                              <div key={l.key} className="flex justify-between gap-2 text-[11px] text-white/70">
                                <span className="truncate">{l.label}</span>
                                <span className="text-violet-200 font-semibold shrink-0">{POTS.formatLoad(l.entry, { includeNote: true })}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {s.hr && (
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[10px] text-white/35">{s.hr.device || ''}</span>
                            {s.hr.logId && (
                              <button onClick={() => delHr(s.hr.logId)} className="text-[10px] uppercase tracking-wider text-rose-300/75 hover:text-rose-200">
                                {tr('Ta bort pulsdata', 'Delete HR data')}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                );
              })
            )}

            {viewMode === 'all' && filtered.length > shownSessions.length && (
              <button
                type="button"
                onClick={() => setLimit(l => l + 50)}
                className="glass-btn w-full py-3 rounded-[16px] text-xs font-bold uppercase tracking-wider text-white/80"
              >
                {tr(`Visa fler (${shownSessions.length} av ${filtered.length})`, `Show more (${shownSessions.length} of ${filtered.length})`)}
              </button>
            )}

            {/* EXPORT AV PULSDATA */}
            {hrLogs.length > 0 && (
              <div className="pt-2 border-t border-white/10">
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/40 mb-2">{tr(`Exportera pulsdata (${hrLogs.length} pass)`, `Export HR data (${hrLogs.length} sessions)`)}</div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => downloadText('puls-sammanfattning.csv', '\ufeff' + HR.log.summaryCsv(hrLogs), 'text/csv')} className="glass-btn px-3 py-2 rounded-[12px] text-[10px] font-bold uppercase tracking-wider text-white/80">{tr('⬇ Sammanfattning CSV', '⬇ Summary CSV')}</button>
                  <button onClick={() => downloadText('puls-kurvor.csv', '\ufeff' + HR.log.curveCsv(hrLogs), 'text/csv')} className="glass-btn px-3 py-2 rounded-[12px] text-[10px] font-bold uppercase tracking-wider text-white/80">{tr('⬇ Kurvor CSV', '⬇ Curves CSV')}</button>
                  <button onClick={() => downloadText('puls.json', HR.log.jsonExport(hrLogs), 'application/json')} className="glass-btn px-3 py-2 rounded-[12px] text-[10px] font-bold uppercase tracking-wider text-white/80">⬇ JSON</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  function DaySummaryPanel({ day, dayIdx, heading, entries, hrLogs, exercises, exerciseLoads, onClose, onOpenHrHistory }) {
    const POTS = window.POTS;
    const items = entries.map((entry, idx) => {
      const hrLog = POTS.matchHrLog(entry, hrLogs);
      const dur = POTS.entryDurationInfo(entry, hrLog, exercises);
      const cmp = hrLog && HR && HR.log ? HR.log.compare(hrLogs, hrLog) : null;
      const summary = hrLog && hrLog.summary && hrLog.summary.samples ? hrLog.summary : null;
      const hrAvg = summary ? summary.avg : entry.avgHr;
      const hrMax = summary ? summary.max : entry.maxHr;
      const hrInZone = summary ? summary.inZonePct : null;
      const kind = entry.kind || (hrLog && hrLog.kind) || null;
      const code = entry.code || (hrLog && hrLog.code) || null;
      const kindInfo = kind && CHOP.KIND_INFO ? CHOP.KIND_INFO[kind] : null;
      const kindTitle = kindInfo ? (I18N ? I18N.txKind(kind, kindInfo.title) : kindInfo.title) : null;
      const timeStr = entry.date ? new Date(entry.date).toLocaleTimeString(I18N ? I18N.locale() : 'sv-SE', { hour: '2-digit', minute: '2-digit' }) : '';
      const posText = entry.activity === 'cycling' && entry.position ? (entry.position === 'upright' ? tr('Upprätt', 'Upright') : tr('Tillbakalutad', 'Recumbent')) : null;
      const performed = POTS.summarizePerformedExercises(entry.performedIds, exercises);
      const dayLoads = entry.date ? POTS.loadsForDate(exerciseLoads, entry.date, exercises) : [];
      const passDef = entry.name ? POTS.getPassByName(entry.name) : null;
      const entryLoadKeys = new Set(
        (entry.performedIds && entry.performedIds.length ? entry.performedIds : (passDef && Array.isArray(passDef.ids) ? passDef.ids : []))
          .map(id => POTS.loadKeyFor(exercises && exercises[id]))
          .filter(Boolean)
      );
      const relevantLoads = entryLoadKeys.size ? dayLoads.filter(l => entryLoadKeys.has(l.key)) : [];
      return { key: entry.id || idx, entry, hrLog, dur, cmp, summary, hrAvg, hrMax, hrInZone, kindTitle, code, timeStr, posText, performed, relevantLoads };
    });

    const totalMins = items.reduce((sum, it) => sum + (it.dur ? it.dur.minutes : 0), 0);
    const anyEstimated = items.some(it => it.dur && it.dur.estimated);

    const deltaBadge = (d, goodWhenLower, unit) => d == null ? null : (
      <span className={`font-bold ${d === 0 ? 'text-white/40' : (d < 0) === goodWhenLower ? 'text-emerald-300' : 'text-amber-300'}`}>
        {d > 0 ? '+' : ''}{d}{unit}
      </span>
    );

    return (
      <div
        role="region"
        aria-label={heading}
        className="relative mt-2.5 rounded-[18px] bg-[#25262A] border border-white/[0.08] shadow-xl p-3.5 text-left"
      >
        <div
          className="w-2.5 h-2.5 bg-[#25262A] border-l border-t border-white/[0.08] rotate-45 absolute -top-[6px] -translate-x-1/2 pointer-events-none"
          style={{ left: `${((dayIdx + 0.5) / 7) * 100}%` }}
        />
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-white/80 truncate">{heading}</span>
            {totalMins > 0 && items.length > 1 && (
              <span className="text-[10px] font-mono text-cyan-200/80 bg-cyan-500/10 border border-cyan-400/20 px-2 py-0.5 rounded-full shrink-0">
                {tr('Totalt', 'Total')} {anyEstimated ? '~' : ''}{totalMins} min
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label={tr('Stäng', 'Close')}
            onClick={onClose}
            className="w-6 h-6 rounded-full bg-white/5 hover:bg-white/15 text-white/50 hover:text-white flex items-center justify-center text-xs transition-colors shrink-0"
          >✕</button>
        </div>

        {items.length === 0 ? (
          <p className="text-xs text-white/45 py-1">{tr('Ingen registrerad träning den här dagen.', 'No recorded workouts on this day.')}</p>
        ) : (
          <div className="space-y-2.5">
            {items.map(it => {
              const hasHr = it.hrAvg != null;
              const baseBand = it.hrLog && it.hrLog.zones && it.hrLog.kind === 'base'
                ? { low: it.hrLog.zones.bpLow, high: it.hrLog.zones.bpHigh }
                : null;
              return (
                <div key={it.key} className="rounded-[16px] bg-white/[0.04] border border-white/10 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold text-white/95 leading-snug">{I18N ? I18N.txPassName(it.entry.name) : it.entry.name}</div>
                      {(it.kindTitle || it.code || it.posText) && (
                        <div className="text-[11px] text-white/50 leading-snug mt-0.5">
                          {[it.kindTitle, it.code, it.posText].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      {it.dur && (
                        <div className="text-[11px] font-bold text-white/90 tabular-nums">
                          {it.dur.estimated ? '~' : ''}{it.dur.minutes} min
                        </div>
                      )}
                      {it.timeStr && <div className="text-[10px] font-mono text-white/40">{it.timeStr}</div>}
                    </div>
                  </div>

                  {/* Taggar: nivå, varv, förberedelse, status */}
                  {(it.entry.level != null || it.entry.rounds != null || it.entry.prepStatus === 'done' || it.entry.status) && (
                    <div className="flex flex-wrap gap-1.5">
                      {it.entry.level != null && (
                        <span className="px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-400/25 text-[10px] font-bold text-blue-200">
                          {tr('Nivå', 'Level')} {it.entry.level}{it.entry.levelMax ? `/${it.entry.levelMax}` : ''}
                        </span>
                      )}
                      {it.entry.rounds != null && (
                        <span className="px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-400/25 text-[10px] font-bold text-blue-200">
                          {it.entry.rounds} {tr('varv', 'rounds')}
                        </span>
                      )}
                      {it.entry.prepStatus === 'done' && (
                        <span className="px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/25 text-[10px] font-bold text-violet-200">
                          {tr('Förberedelse ✓', 'Warm-up ✓')}
                        </span>
                      )}
                      {it.entry.status && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-[10px] font-bold text-emerald-200">
                          {it.entry.status === 'skipped' ? tr('Delvis', 'Partial') : tr('Klar', 'Done')}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Pulsblock med nyckeltal, kurva & jämförelse */}
                  {hasHr && (
                    <div className="rounded-[12px] bg-black/25 border border-white/5 p-2.5 space-y-2">
                      <div className={`grid gap-1.5 ${it.hrInZone != null ? 'grid-cols-3' : 'grid-cols-2'}`}>
                        <div className="bg-white/[0.04] rounded-[10px] py-1.5 px-2 text-center">
                          <div className="text-[8px] font-bold uppercase tracking-wider text-white/40">{tr('Snittpuls', 'Avg HR')}</div>
                          <div className="text-sm font-bold text-white tabular-nums">{it.hrAvg}<span className="text-[9px] text-white/40 font-normal"> bpm</span></div>
                        </div>
                        <div className="bg-white/[0.04] rounded-[10px] py-1.5 px-2 text-center">
                          <div className="text-[8px] font-bold uppercase tracking-wider text-white/40">{tr('Maxpuls', 'Max HR')}</div>
                          <div className="text-sm font-bold text-white tabular-nums">{it.hrMax != null ? it.hrMax : '–'}<span className="text-[9px] text-white/40 font-normal"> bpm</span></div>
                        </div>
                        {it.hrInZone != null && (
                          <div className="bg-white/[0.04] rounded-[10px] py-1.5 px-2 text-center">
                            <div className="text-[8px] font-bold uppercase tracking-wider text-white/40">{tr('I zon', 'In zone')}</div>
                            <div className={`text-sm font-bold tabular-nums ${it.hrInZone >= 75 ? 'text-emerald-300' : it.hrInZone >= 50 ? 'text-amber-200' : 'text-rose-300'}`}>{it.hrInZone}<span className="text-[9px] text-white/40 font-normal">%</span></div>
                          </div>
                        )}
                      </div>

                      {it.summary && it.summary.curve && it.summary.curve.length >= 2 && (
                        <HrLine
                          curve={it.summary.curve}
                          labels={it.summary.labels}
                          totalSec={HR && HR.resolveCurveDurationSec
                            ? HR.resolveCurveDurationSec(it.summary.curve, it.summary.durationSec, it.dur ? it.dur.minutes : (it.hrLog ? it.hrLog.minutes : null))
                            : it.summary.durationSec}
                          band={baseBand}
                          height={40}
                        />
                      )}

                      {it.cmp && (
                        <div className="text-[10px] text-white/55 leading-snug">
                          {tr('Mot förra', 'Vs. previous')} ({formatShortDate(it.cmp.prev.date)}):{' '}
                          {tr('Snitt', 'Avg')} {deltaBadge(it.cmp.dAvg, true, ' bpm')}
                          {it.cmp.dInZone != null && <> · {tr('I zon', 'In zone')} {deltaBadge(it.cmp.dInZone, false, ' %')}</>}
                        </div>
                      )}

                      {it.summary && renderCoverageNotice(it.summary.coveragePct)}

                      {it.hrLog && onOpenHrHistory && (
                        <button
                          type="button"
                          onClick={onOpenHrHistory}
                          className="text-[10px] font-bold uppercase tracking-wider text-cyan-300/80 hover:text-cyan-200 transition-colors"
                        >{tr('Öppna i Pulshistorik ›', 'Open in HR History ›')}</button>
                      )}
                    </div>
                  )}

                  {/* Loggade vikter / Theraband den dagen */}
                  {it.relevantLoads.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {it.relevantLoads.map(l => {
                        const bandColor = l.entry.kind === 'band' ? POTS.findBandColor(l.entry.band) : null;
                        return (
                          <span key={l.key} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] text-white/75">
                            {bandColor && <span className={`w-2 h-2 rounded-full ${bandColor.dot}`} />}
                            <span className="text-white/50">{l.label}:</span>
                            <span className="font-bold text-white/90">{POTS.formatLoad(l.entry)}</span>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Utförda övningar (hopfällbar) */}
                  {it.performed.length > 0 && (
                    <details className="group pt-0.5">
                      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-white/45 hover:text-white/80">
                        <span>{tr(`Utförda övningar (${it.performed.length})`, `Completed exercises (${it.performed.length})`)}</span>
                        <svg className="w-3 h-3 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" /></svg>
                      </summary>
                      <ul className="mt-1.5 space-y-0.5 pl-1">
                        {it.performed.map((name, i) => (
                          <li key={i} className="text-[11px] text-white/65 leading-snug">· {name}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  function HrSettingsSection({ onOpenHistory }) {
    const hr = useHrMonitor();
    const [prefs, setPrefs] = useState(() => HR.log.getPrefs());
    const set = (patch) => setPrefs(HR.log.setPrefs(undefined, patch));
    const count = HR.log.list().length;
    const resolved = resolveUserMaxHr();
    const [maxHrDraft, setMaxHrDraft] = useState(() => (prefs.maxHr != null ? String(prefs.maxHr) : ''));
    const stdBounds = HR && HR.standardZoneBounds ? HR.standardZoneBounds(resolved.maxHr).filter(z => z.key !== 'z0').map(z => (I18N ? I18N.txStdZone(z) : z)) : [];

    const onMaxHrChange = (val) => {
      setMaxHrDraft(val);
      const trimmed = val.trim();
      if (!trimmed) { set({ maxHr: null }); return; }
      const n = Number(trimmed);
      if (Number.isFinite(n) && n >= 100 && n <= 230) set({ maxHr: Math.round(n) });
    };

    return (
      <section className="glass-card p-5 sm:p-6 rounded-[22px] sm:rounded-[24px] flex flex-col gap-3">
        <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white/55">{tr('Pulsmätare (Bluetooth)', 'Heart rate monitor (Bluetooth)')}</div>
        <HrConnect hr={hr} />
        <div className="flex justify-between items-center gap-3">
          <div>
            <div className="text-xs sm:text-sm text-white/90">{tr('Ljud vid bekräftade zonskiften', 'Audio on confirmed zone changes')}</div>
            <div className="text-[10px] text-white/45">{tr('Två lugna toner. Ingen röst. Av om du hellre styr på känsla/RPE.', 'Two gentle tones. No voice. Off when pacing by feel/RPE.')}</div>
          </div>
          <button type="button" role="switch" aria-checked={!!prefs.alerts} onClick={() => set({ alerts: !prefs.alerts })} className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${prefs.alerts ? 'bg-sky-500 border-sky-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]' : 'bg-white/10 border-white/10'}`}>
            <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${prefs.alerts ? 'right-[1px]' : 'left-[1px]'}`}></span>
          </button>
        </div>
        <p className="text-[10px] text-white/45">{tr('Ingång kräver 2 s i zon. Utgång kräver 8 s minst 3 slag utanför zonkanten.', 'Entry requires 2 s in zone. Exit requires 8 s at least 3 bpm outside the boundary.')}</p>

        <div className="border-t border-white/10 pt-3 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs sm:text-sm text-white/90 font-semibold">{tr('Maxpuls för vanliga pulszoner (Z1–Z5)', 'Max HR for standard HR zones (Z1–Z5)')}</div>
              <div className="text-[10px] text-white/45 leading-snug">
                {tr(
                  `Visas efter styrke- och fria pass (utöver programmets pulszoner). ${resolved.source === 'custom' ? 'Eget värde.' : `Just nu uppskattad till ${resolved.maxHr} bpm.`}`,
                  `Shown after strength and free workouts (alongside program HR zones). ${resolved.source === 'custom' ? 'Custom value.' : `Currently estimated at ${resolved.maxHr} bpm.`}`
                )}
              </div>
            </div>
            <input
              type="number"
              inputMode="numeric"
              min={100}
              max={230}
              placeholder={String(resolved.maxHr)}
              value={maxHrDraft}
              onChange={e => onMaxHrChange(e.target.value)}
              aria-label={tr('Maxpuls (bpm)', 'Max heart rate (bpm)')}
              className="glass-input w-20 rounded-[12px] px-2.5 py-2 text-center text-xs font-bold tabular-nums text-white placeholder:text-white/30 outline-none focus:border-sky-400/50 shrink-0"
            />
          </div>
          {stdBounds.length > 0 && (
            <div className="grid grid-cols-5 gap-1 pt-0.5">
              {stdBounds.map(z => {
                const st = STD_ZONE_STYLES[z.color] || STD_ZONE_STYLES.slate;
                return (
                  <div key={z.key} className="rounded-[10px] bg-black/20 border border-white/[0.06] px-1.5 py-1.5 text-center">
                    <div className={`text-[9px] font-bold ${st.text}`}>{z.label.replace(/^Zon |^Zone /, 'Z')}</div>
                    <div className="text-[9px] font-mono tabular-nums text-white/70 mt-0.5">
                      {z.key === 'z5' ? `${z.minBpm}+` : `${z.minBpm}–${z.maxBpm}`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex gap-2 border-t border-white/10 pt-3">
          <button onClick={onOpenHistory} className="glass-btn flex-1 py-3 rounded-[14px] text-[11px] font-bold uppercase tracking-widest text-white/85 hover:text-white hover:bg-white/10 active:scale-[0.98] transition-all">{tr(`Pulshistorik (${count})`, `HR History (${count})`)}</button>
          {hr.deviceName && <button onClick={HR.getMonitor().forget} className="glass-btn px-3.5 py-3 rounded-[14px] text-[10px] font-bold uppercase tracking-wider text-white/55 hover:text-white hover:bg-white/10 active:scale-[0.98] transition-all">{tr('Glöm enhet', 'Forget device')}</button>}
        </div>
      </section>
    );
  }

  window.ChopUI = Object.assign(window.ChopUI || {}, {
    HR_SESSION_KEY, STATUS_UI, STD_ZONE_STYLES, fmtMinSec,
    resolveUserMaxHr, useHrMonitor, useHrStatus, HrLine, HrConnect, HrHeaderButton,
    StandardZonesBar, HrSummary, HrHomeCard, HrHistoryView, DaySummaryPanel, HrSettingsSection
  });
})();
