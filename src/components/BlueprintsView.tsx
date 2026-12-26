import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, Printer, ShieldCheck, XCircle } from 'lucide-react';
import {
  DrawingVerificationResult,
  ImportedCadAsset,
  SpacecraftSpec,
} from '../types/spacecraft';
import { computeBlueprintScale, runDrawingVerification } from '../utils/shipPhysics';
import { ArchetypeHeroSvg, DynamicExplodedSvg } from './BlueprintVesselSvg';

interface BlueprintsViewProps {
  vessel: SpacecraftSpec;
  importedAsset: ImportedCadAsset | null;
  lastDrawingVerification: DrawingVerificationResult | null;
  onVerificationComplete: (result: DrawingVerificationResult) => void;
  onSelectComponent: (componentId: string) => void;
}

export const BlueprintsView: React.FC<BlueprintsViewProps> = ({
  vessel,
  importedAsset,
  lastDrawingVerification,
  onVerificationComplete,
  onSelectComponent,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selectedDeckIdx, setSelectedDeckIdx] = useState<number>(vessel.decks[0]?.index ?? 1);
  const [theme, setTheme] = useState<'cad' | 'paper'>('cad');
  const [sheetMode, setSheetMode] = useState<'orthographic' | 'four_panel'>('four_panel');
  const [highlightedPart, setHighlightedPart] = useState<string | null>(null);
  const [useImportedDims, setUseImportedDims] = useState(false);

  const dims =
    useImportedDims && importedAsset ? importedAsset.measuredDimensionsM : vessel.dimensionsM;

  const activeDeck =
    vessel.decks.find((d) => d.index === selectedDeckIdx) ?? vessel.decks[0];

  const isCad = theme === 'cad';
  const bg = isCad ? '#09111d' : '#f8fafc';
  const stroke = isCad ? '#cbd5e1' : '#0f172a';
  const gridCol = isCad ? 'rgba(56, 189, 248, 0.08)' : 'rgba(15, 23, 42, 0.08)';
  const dimCol = isCad ? '#38bdf8' : '#0369a1';
  const muted = isCad ? '#64748b' : '#475569';
  const accent = vessel.accentHex;

  // Compute real pixel-per-meter scale factors for orthographic views
  const sideScale = useMemo(
    () => computeBlueprintScale(dims.length, dims.height, 560, 175),
    [dims.length, dims.height]
  );
  const topScale = useMemo(
    () => computeBlueprintScale(dims.length, dims.beam, 560, 175),
    [dims.length, dims.beam]
  );
  const frontScale = useMemo(
    () => computeBlueprintScale(dims.beam, dims.height, 220, 175),
    [dims.beam, dims.height]
  );
  const ppm = Math.min(sideScale.pxPerMeter, topScale.pxPerMeter);

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const xml = new XMLSerializer().serializeToString(svgRef.current);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${vessel.designation}_${vessel.name.toLowerCase()}_blueprint.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunVerify = () => {
    const result = runDrawingVerification(
      vessel,
      useImportedDims ? importedAsset : null
    );
    onVerificationComplete(result);
  };

  // Helper: map ship coords (meters) into SVG view origin
  const sideOrigin = { x: 380, y: 170 };
  const topOrigin = { x: 380, y: 425 };
  const frontOrigin = { x: 890, y: 170 };
  const deckOrigin = { x: 890, y: 425 };

  const halfL = (dims.length * ppm) / 2;
  const halfH = (dims.height * ppm) / 2;
  const halfB = (dims.beam * ppm) / 2;

  const frontPpm = Math.min(frontScale.pxPerMeter, ppm * 1.6);
  const fHalfB = (dims.beam * frontPpm) / 2;
  const fHalfH = (dims.height * frontPpm) / 2;

  const deckPpm = activeDeck
    ? Math.min(260 / Math.max(activeDeck.length, 4), 160 / Math.max(activeDeck.width, 4))
    : 10;

  return (
    <div className="h-full overflow-y-auto bg-[#080C12] px-6 py-6">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Toolbar */}
        <div className="no-print flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="font-mono text-xs text-sky-400">
              {vessel.designation} · True-Scale Orthographic Projection ({sideScale.label})
            </p>
            <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-100">
              {vessel.name} Engineering Blueprint
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {importedAsset && (
              <button
                onClick={() => setUseImportedDims((v) => !v)}
                className={`border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  useImportedDims
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {useImportedDims ? 'Source: Imported GLB' : 'Source: Nominal Spec'}
              </button>
            )}

            <div className="flex items-center bg-slate-900 p-0.5 border border-slate-800">
              <button
                onClick={() => setSheetMode('four_panel')}
                className={`px-2.5 py-1 text-xs whitespace-nowrap ${
                  sheetMode === 'four_panel' ? 'bg-sky-500 text-slate-950 font-medium' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                4-Panel Sheet
              </button>
              <button
                onClick={() => setSheetMode('orthographic')}
                className={`px-2.5 py-1 text-xs whitespace-nowrap ${
                  sheetMode === 'orthographic' ? 'bg-sky-500 text-slate-950 font-medium' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Orthographic
              </button>
            </div>

            <div className="flex items-center bg-slate-900 p-0.5 border border-slate-800">
              <button
                onClick={() => setTheme('cad')}
                className={`px-2.5 py-1 text-xs whitespace-nowrap ${
                  theme === 'cad' ? 'bg-slate-700 text-white' : 'text-slate-400'
                }`}
              >
                CAD Dark
              </button>
              <button
                onClick={() => setTheme('paper')}
                className={`px-2.5 py-1 text-xs whitespace-nowrap ${
                  theme === 'paper' ? 'bg-white text-slate-900' : 'text-slate-400'
                }`}
              >
                Print White
              </button>
            </div>

            <button
              onClick={handleRunVerify}
              className="flex items-center gap-1.5 bg-sky-500 px-3.5 py-1.5 text-xs font-medium text-slate-950 hover:bg-sky-400 whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Verify True-Scale
            </button>
            <button
              onClick={handleExportSvg}
              className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export SVG
            </button>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>

        {/* Deck Selector for Section Plan */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[11px] text-slate-500 mr-1">Deck Plan Slice:</span>
            {vessel.decks.map((dk) => (
              <button
                key={dk.id}
                onClick={() => setSelectedDeckIdx(dk.index)}
                className={`border px-2.5 py-1 text-xs whitespace-nowrap ${
                  selectedDeckIdx === dk.index
                    ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                    : 'border-slate-800 bg-[#0D1420] text-slate-400 hover:text-slate-200'
                }`}
              >
                Deck {dk.index}: {dk.name.split('—')[1]?.trim() ?? dk.name}
              </button>
            ))}
          </div>
          {highlightedPart && (
            <span className="font-mono text-xs text-sky-400">Selected: {highlightedPart}</span>
          )}
        </div>

        {/* True-Scale SVG Drafting Sheet */}
        {sheetMode === 'four_panel' ? (
          <div className="print-full border border-slate-700 overflow-x-auto bg-[#080C12]">
            <svg
              ref={svgRef}
              viewBox="0 0 1120 680"
              className="w-full min-w-[820px] block"
              style={{ background: isCad ? '#060a10' : '#f8fafc' }}
            >
              <defs>
                <pattern id="fpGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                  <path d="M 20 0 L 0 0 0 20" fill="none" stroke={gridCol} strokeWidth="0.9" />
                </pattern>
                <linearGradient id="hullShade" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={isCad ? '#334155' : '#94a3b8'} />
                  <stop offset="50%" stopColor={isCad ? '#1e293b' : '#cbd5e1'} />
                  <stop offset="100%" stopColor={isCad ? '#0f172a' : '#64748b'} />
                </linearGradient>
                <radialGradient id="cyanAura" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.95" />
                  <stop offset="45%" stopColor="#22d3ee" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#0891b2" stopOpacity="0" />
                </radialGradient>
                <filter id="glowSoft" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="3.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Sheet Background & Grid */}
              <rect x="0" y="0" width="1120" height="680" fill="url(#fpGrid)" />
              <rect x="16" y="16" width="1088" height="648" fill="none" stroke={stroke} strokeWidth="1.2" opacity="0.55" />
              <line x1="560" y1="16" x2="560" y2="604" stroke={stroke} strokeWidth="0.9" opacity="0.4" />
              <line x1="16" y1="310" x2="1104" y2="310" stroke={stroke} strokeWidth="0.9" opacity="0.4" />
              <line x1="16" y1="604" x2="1104" y2="604" stroke={stroke} strokeWidth="1" opacity="0.55" />

              {/* ── PANEL 1 (TOP-LEFT): HERO PROFILE SCHEMATIC ── */}
              <text x="34" y="42" fill={dimCol} fontSize="11" fontFamily="JetBrains Mono, monospace">
                01. HERO PROFILE SCHEMATIC — {vessel.designation} {vessel.name.toUpperCase()}
              </text>
              <g transform="translate(290, 178)">
                <ArchetypeHeroSvg vessel={vessel} stroke={stroke} dimCol={dimCol} isCad={isCad} />
                {/* Ground/drydock deck datum line */}
                <line x1="-220" y1="74" x2="205" y2="74" stroke={dimCol} strokeWidth="0.7" strokeDasharray="6 4" opacity="0.55" />
              </g>
              <text x="34" y="294" fill={muted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                LOA {dims.length.toFixed(1)} m · BEAM {dims.beam.toFixed(1)} m · HEIGHT {dims.height.toFixed(1)} m · {vessel.propulsion.totalThrustKn.toLocaleString()} kN
              </text>

              {/* ── PANEL 2 (TOP-RIGHT): X-RAY INTERNAL CUTAWAY ── */}
              <text x="578" y="42" fill={dimCol} fontSize="11" fontFamily="JetBrains Mono, monospace">
                02. X-RAY INTERNAL DECK & STRUCTURAL CUTAWAY
              </text>
              <g transform="translate(830, 178)">
                {/* Translucent outer hull shell */}
                <polygon
                  points="-198,-42 -120,-38 -92,-38 -92,-56 -78,-74 -30,-74 -16,-56 -16,-36 48,-32 146,-26 168,-18 168,18 146,26 48,32 -120,38 -198,42"
                  fill={isCad ? 'rgba(56, 189, 248, 0.06)' : 'rgba(2, 132, 199, 0.06)'}
                  stroke={dimCol}
                  strokeWidth="1.3"
                  strokeDasharray="6 3"
                />
                {/* Structural bulkhead rib grid */}
                {[-165, -135, -105, -75, -45, -15, 15, 45, 75, 105, 135].map((bx) => (
                  <line key={`xrib-${bx}`} x1={bx} y1="-34" x2={bx} y2="34" stroke={dimCol} strokeWidth="0.65" opacity="0.35" />
                ))}
                {/* Internal decks mapped dynamically from vessel.decks */}
                {vessel.decks.map((dk, i) => {
                  const sx = (dk.centerX / Math.max(dims.length * 0.5, 1)) * 170;
                  const sw = Math.max((dk.length / Math.max(dims.length, 1)) * 340, 38);
                  const sy = -Math.max(-36, Math.min(62, (dk.elevationY / Math.max(dims.height * 0.5, 1)) * 46));
                  const sh = Math.max(11, Math.min(20, (dk.ceilingHeight / Math.max(dims.height, 1)) * 84));
                  const active = selectedDeckIdx === dk.index;
                  return (
                    <g
                      key={`xray-dk-${dk.id}`}
                      className="cursor-pointer"
                      onClick={() => setSelectedDeckIdx(dk.index)}
                    >
                      <rect
                        x={sx - sw / 2}
                        y={sy - sh / 2}
                        width={sw}
                        height={sh}
                        fill={active ? 'rgba(34, 211, 238, 0.25)' : 'rgba(56, 189, 248, 0.12)'}
                        stroke={active ? '#22d3ee' : dimCol}
                        strokeWidth={active ? 1.6 : 0.9}
                      />
                      {/* Room dividers */}
                      {dk.rooms.map((rm) => {
                        const rx = sx + (rm.x / Math.max(dk.length, 1)) * sw;
                        return (
                          <line
                            key={`xrm-${rm.id}`}
                            x1={rx}
                            y1={sy - sh / 2}
                            x2={rx}
                            y2={sy + sh / 2}
                            stroke="#67e8f9"
                            strokeWidth="0.6"
                            opacity="0.55"
                          />
                        );
                      })}
                      <text
                        x={sx}
                        y={sy + 3}
                        fill={isCad ? '#e0f2fe' : '#0f172a'}
                        fontSize="7.5"
                        textAnchor="middle"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        D{i + 1}
                      </text>
                    </g>
                  );
                })}
                {/* Internal plasma feed spine */}
                <line x1="-186" y1="0" x2="122" y2="0" stroke="#22d3ee" strokeWidth="1.8" strokeDasharray="10 3" opacity="0.8" />
                {/* Reactor core ring callout */}
                <circle cx="-44" cy="0" r="14" fill="rgba(34,211,238,0.16)" stroke="#22d3ee" strokeWidth="1.4" />
                <circle cx="-44" cy="0" r="6" fill="#22d3ee" opacity="0.8" />
              </g>
              <text x="578" y="294" fill={muted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                {vessel.decks.length} DECKS · {vessel.crew} CREW · {vessel.power.reactorMw} MW REACTOR · {vessel.power.radiatorMw} MW REJECTION
              </text>

              {/* ── PANEL 3 (BOTTOM-LEFT): AXIAL EXPLODED ASSEMBLY ── */}
              <text x="34" y="336" fill={dimCol} fontSize="11" fontFamily="JetBrains Mono, monospace">
                03. AXIAL EXPLODED ASSEMBLY DIAGRAM (CLICK SUB-ASSEMBLY)
              </text>
              <g transform="translate(290, 476)">
                <DynamicExplodedSvg
                  vessel={vessel}
                  stroke={stroke}
                  dimCol={dimCol}
                  accent={accent}
                  isCad={isCad}
                  muted={muted}
                  highlightedPart={highlightedPart}
                  onSelectComp={(idx) => {
                    const comp = vessel.components[idx];
                    if (comp) {
                      setHighlightedPart(comp.code);
                      onSelectComponent(comp.id);
                    }
                  }}
                />
              </g>

              {/* ── PANEL 4 (BOTTOM-RIGHT): ORTHOGRAPHIC + METRIC SCALE BAR ── */}
              <text x="578" y="336" fill={dimCol} fontSize="11" fontFamily="JetBrains Mono, monospace">
                04. ORTHOGRAPHIC PROJECTIONS — SCALE {sideScale.label}
              </text>
              {/* Side Projection (Mini) */}
              <g transform="translate(736, 405)">
                <line x1="-140" y1="0" x2="140" y2="0" stroke={dimCol} strokeWidth="0.6" strokeDasharray="6 3" opacity="0.6" />
                {vessel.components.map((c) => {
                  const sx = (c.positionM.x / Math.max(dims.length, 1)) * 250;
                  const sy = -(c.positionM.y / Math.max(dims.height, 1)) * 68;
                  const sw = Math.max((c.dimensionsM.x / Math.max(dims.length, 1)) * 250, 8);
                  const sh = Math.max((c.dimensionsM.y / Math.max(dims.height, 1)) * 68, 6);
                  return (
                    <rect
                      key={`mini-s-${c.id}`}
                      x={sx - sw / 2}
                      y={sy - sh / 2}
                      width={sw}
                      height={sh}
                      fill="rgba(56, 189, 248, 0.1)"
                      stroke={stroke}
                      strokeWidth="0.95"
                    />
                  );
                })}
                <text x="-138" y="-44" fill={muted} fontSize="8" fontFamily="JetBrains Mono, monospace">SIDE ELEV.</text>
              </g>
              {/* Top Projection (Mini) */}
              <g transform="translate(736, 502)">
                <line x1="-140" y1="0" x2="140" y2="0" stroke={dimCol} strokeWidth="0.6" strokeDasharray="6 3" opacity="0.6" />
                {vessel.components.map((c) => {
                  const sx = (c.positionM.x / Math.max(dims.length, 1)) * 250;
                  const sz = (c.positionM.z / Math.max(dims.beam, 1)) * 68;
                  const sw = Math.max((c.dimensionsM.x / Math.max(dims.length, 1)) * 250, 8);
                  const sd = Math.max((c.dimensionsM.z / Math.max(dims.beam, 1)) * 68, 6);
                  return (
                    <rect
                      key={`mini-t-${c.id}`}
                      x={sx - sw / 2}
                      y={sz - sd / 2}
                      width={sw}
                      height={sd}
                      fill="rgba(56, 189, 248, 0.1)"
                      stroke={stroke}
                      strokeWidth="0.95"
                    />
                  );
                })}
                <text x="-138" y="-42" fill={muted} fontSize="8" fontFamily="JetBrains Mono, monospace">TOP PLAN</text>
              </g>
              {/* End-on Stern / Nacelle Cross-Section */}
              <g transform="translate(996, 444)">
                <line x1="-66" y1="0" x2="66" y2="0" stroke={dimCol} strokeWidth="0.6" strokeDasharray="6 3" opacity="0.6" />
                <line x1="0" y1="-66" x2="0" y2="66" stroke={dimCol} strokeWidth="0.6" strokeDasharray="6 3" opacity="0.6" />
                <rect x="-48" y="-36" width="96" height="72" fill="none" stroke={stroke} strokeWidth="1.2" />
                <circle cx="0" cy="0" r="36" fill="rgba(56,189,248,0.08)" stroke={dimCol} strokeWidth="1" />
                <circle cx="-18" cy="0" r="14" fill="none" stroke="#22d3ee" strokeWidth="1.8" />
                <circle cx="18" cy="0" r="14" fill="none" stroke="#22d3ee" strokeWidth="1.8" />
                <circle cx="0" cy="0" r="6" fill="none" stroke={stroke} strokeWidth="1" />
                <text x="0" y="54" fill={muted} fontSize="8" textAnchor="middle" fontFamily="JetBrains Mono, monospace">
                  AFT SECTION ({dims.beam.toFixed(1)}×{dims.height.toFixed(1)}m)
                </text>
              </g>
              {/* Segmented Graphic Metric Scale Bar */}
              <g transform="translate(596, 566)">
                {[0, 1, 2, 3, 4].map((seg) => (
                  <rect
                    key={`sb-${seg}`}
                    x={seg * 52}
                    y="0"
                    width="52"
                    height="8"
                    fill={seg % 2 === 0 ? '#22d3ee' : 'none'}
                    stroke="#22d3ee"
                    strokeWidth="0.9"
                  />
                ))}
                {[0, 0.2, 0.4, 0.6, 0.8, 1].map((t, i) => (
                  <text
                    key={`sbt-${i}`}
                    x={i * 52}
                    y="22"
                    fill={dimCol}
                    fontSize="8.5"
                    textAnchor={i === 0 ? 'start' : i === 5 ? 'end' : 'middle'}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {(t * dims.length).toFixed(0)}m
                  </text>
                ))}
              </g>

              {/* ── TITLE BLOCK (Bottom Strip) ── */}
              <text x="34" y="630" fill={stroke} fontSize="14" fontWeight="600" fontFamily="IBM Plex Sans, sans-serif">
                AEGIS YARD — {vessel.designation} {vessel.name.toUpperCase()} · 4-PANEL ENGINEERING SHEET
              </text>
              <text x="34" y="649" fill={muted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                {vessel.role} · Dry {vessel.mass.dryTonnes} t / Wet{' '}
                {(vessel.mass.dryTonnes + vessel.mass.propellantTonnes + vessel.mass.payloadTonnes).toFixed(1)} t · {vessel.propulsion.engineType}
              </text>
              <text x="720" y="630" fill={stroke} fontSize="10" fontFamily="JetBrains Mono, monospace">
                SCALE: {sideScale.label} · UNITS: METERS
              </text>
              <text x="720" y="649" fill={muted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                SOURCE: {useImportedDims && importedAsset ? importedAsset.fileName : 'NOMINAL FLEET CAD SPEC'}
              </text>
            </svg>
          </div>
        ) : (
        <div className="print-full border border-slate-700 overflow-x-auto bg-[#09111d]">
          <svg
            ref={svgRef}
            viewBox="0 0 1120 640"
            className="w-full min-w-[820px] block"
            style={{ background: bg }}
          >
            <defs>
              <pattern id="bpGrid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path d="M 24 0 L 0 0 0 24" fill="none" stroke={gridCol} strokeWidth="1" />
              </pattern>
              <marker id="arrow" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
                <path d="M0,0 L6,3 L0,6 z" fill={dimCol} />
              </marker>
              <marker id="arrowRev" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto-start-reverse">
                <path d="M0,0 L6,3 L0,6 z" fill={dimCol} />
              </marker>
            </defs>

            {/* Background grid */}
            <rect x="0" y="0" width="1120" height="640" fill="url(#bpGrid)" />

            {/* Outer Sheet Border & Frame */}
            <rect x="16" y="16" width="1088" height="608" fill="none" stroke={stroke} strokeWidth="1.5" opacity="0.65" />
            <line x1="700" y1="16" x2="700" y2="544" stroke={stroke} strokeWidth="0.7" opacity="0.35" />
            <line x1="16" y1="295" x2="1104" y2="295" stroke={stroke} strokeWidth="0.7" opacity="0.35" />
            <line x1="16" y1="544" x2="1104" y2="544" stroke={stroke} strokeWidth="1" opacity="0.55" />

            {/* ── VIEW 1: SIDE ELEVATION (X-Y) ── */}
            <text x="36" y="42" fill={dimCol} fontSize="11" fontFamily="JetBrains Mono, monospace">
              A. SIDE ELEVATION (PORT PROFILE) — SCALE {sideScale.label}
            </text>
            {/* Centerline */}
            <line
              x1={sideOrigin.x - halfL - 36}
              y1={sideOrigin.y}
              x2={sideOrigin.x + halfL + 36}
              y2={sideOrigin.y}
              stroke={dimCol}
              strokeDasharray="10 4 2 4"
              strokeWidth="0.8"
              opacity="0.7"
            />
            {/* Overall envelope dashed box */}
            <rect
              x={sideOrigin.x - halfL}
              y={sideOrigin.y - halfH}
              width={dims.length * ppm}
              height={dims.height * ppm}
              fill="none"
              stroke={muted}
              strokeDasharray="4 4"
              strokeWidth="0.8"
            />
            {/* Component outlines from real 3D coordinates */}
            {vessel.components.map((c) => {
              const cx = sideOrigin.x + c.positionM.x * ppm;
              const cy = sideOrigin.y - c.positionM.y * ppm;
              const cw = Math.max(c.dimensionsM.x * ppm, 6);
              const ch = Math.max(c.dimensionsM.y * ppm, 6);
              const active = highlightedPart === c.code;
              return (
                <g
                  key={`side-${c.id}`}
                  className="cursor-pointer"
                  onClick={() => {
                    setHighlightedPart(c.code);
                    onSelectComponent(c.id);
                  }}
                >
                  <rect
                    x={cx - cw / 2}
                    y={cy - ch / 2}
                    width={cw}
                    height={ch}
                    fill={active ? `${accent}33` : `${stroke}14`}
                    stroke={active ? accent : stroke}
                    strokeWidth={active ? 1.8 : 1.1}
                  />
                  <text
                    x={cx}
                    y={cy - ch / 2 - 4}
                    fill={active ? accent : muted}
                    fontSize="8.5"
                    textAnchor="middle"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {c.code}
                  </text>
                </g>
              );
            })}
            {/* Side Hull Silhouette Spine */}
            <line
              x1={sideOrigin.x - halfL * 0.92}
              y1={sideOrigin.y}
              x2={sideOrigin.x + halfL * 0.92}
              y2={sideOrigin.y}
              stroke={stroke}
              strokeWidth="1.2"
              opacity="0.4"
            />
            {/* LOA Dimension Line */}
            <line
              x1={sideOrigin.x - halfL}
              y1={sideOrigin.y + halfH + 22}
              x2={sideOrigin.x + halfL}
              y2={sideOrigin.y + halfH + 22}
              stroke={dimCol}
              strokeWidth="1"
              markerStart="url(#arrowRev)"
              markerEnd="url(#arrow)"
            />
            <line x1={sideOrigin.x - halfL} y1={sideOrigin.y + halfH} x2={sideOrigin.x - halfL} y2={sideOrigin.y + halfH + 30} stroke={dimCol} strokeWidth="0.7" />
            <line x1={sideOrigin.x + halfL} y1={sideOrigin.y + halfH} x2={sideOrigin.x + halfL} y2={sideOrigin.y + halfH + 30} stroke={dimCol} strokeWidth="0.7" />
            <text
              x={sideOrigin.x}
              y={sideOrigin.y + halfH + 37}
              fill={dimCol}
              fontSize="10.5"
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
            >
              LOA {dims.length.toFixed(2)} m ±0.05 m (DAT-B → DAT-A)
            </text>
            {/* Height Dimension Line */}
            <line
              x1={sideOrigin.x - halfL - 22}
              y1={sideOrigin.y - halfH}
              x2={sideOrigin.x - halfL - 22}
              y2={sideOrigin.y + halfH}
              stroke={dimCol}
              strokeWidth="1"
              markerStart="url(#arrowRev)"
              markerEnd="url(#arrow)"
            />
            <text
              x={sideOrigin.x - halfL - 29}
              y={sideOrigin.y}
              fill={dimCol}
              fontSize="10"
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
              transform={`rotate(-90 ${sideOrigin.x - halfL - 29} ${sideOrigin.y})`}
            >
              H {dims.height.toFixed(2)} m
            </text>
            {/* Datum Markers */}
            <text x={sideOrigin.x + halfL + 6} y={sideOrigin.y - halfH + 10} fill={accent} fontSize="9" fontFamily="JetBrains Mono, monospace">
              DAT-A
            </text>
            <text x={sideOrigin.x - halfL - 36} y={sideOrigin.y - halfH + 10} fill={accent} fontSize="9" fontFamily="JetBrains Mono, monospace">
              DAT-B
            </text>

            {/* ── VIEW 2: TOP PLAN (X-Z) ── */}
            <text x="36" y="318" fill={dimCol} fontSize="11" fontFamily="JetBrains Mono, monospace">
              B. TOP PLAN VIEW — SCALE {topScale.label}
            </text>
            <line
              x1={topOrigin.x - halfL - 36}
              y1={topOrigin.y}
              x2={topOrigin.x + halfL + 36}
              y2={topOrigin.y}
              stroke={dimCol}
              strokeDasharray="10 4 2 4"
              strokeWidth="0.8"
              opacity="0.7"
            />
            <rect
              x={topOrigin.x - halfL}
              y={topOrigin.y - halfB}
              width={dims.length * ppm}
              height={dims.beam * ppm}
              fill="none"
              stroke={muted}
              strokeDasharray="4 4"
              strokeWidth="0.8"
            />
            {vessel.components.map((c) => {
              const cx = topOrigin.x + c.positionM.x * ppm;
              const cz = topOrigin.y + c.positionM.z * ppm;
              const cw = Math.max(c.dimensionsM.x * ppm, 6);
              const cd = Math.max(c.dimensionsM.z * ppm, 6);
              const active = highlightedPart === c.code;
              return (
                <rect
                  key={`top-${c.id}`}
                  x={cx - cw / 2}
                  y={cz - cd / 2}
                  width={cw}
                  height={cd}
                  fill={active ? `${accent}33` : `${stroke}14`}
                  stroke={active ? accent : stroke}
                  strokeWidth={active ? 1.8 : 1.1}
                  className="cursor-pointer"
                  onClick={() => {
                    setHighlightedPart(c.code);
                    onSelectComponent(c.id);
                  }}
                />
              );
            })}
            {/* Beam Dimension */}
            <line
              x1={topOrigin.x - halfL - 22}
              y1={topOrigin.y - halfB}
              x2={topOrigin.x - halfL - 22}
              y2={topOrigin.y + halfB}
              stroke={dimCol}
              strokeWidth="1"
              markerStart="url(#arrowRev)"
              markerEnd="url(#arrow)"
            />
            <text
              x={topOrigin.x - halfL - 29}
              y={topOrigin.y}
              fill={dimCol}
              fontSize="10"
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
              transform={`rotate(-90 ${topOrigin.x - halfL - 29} ${topOrigin.y})`}
            >
              BEAM {dims.beam.toFixed(2)} m
            </text>
            {/* Station Rulers along bottom of top view */}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const x = topOrigin.x - halfL + t * dims.length * ppm;
              const meters = (t * dims.length).toFixed(1);
              return (
                <g key={t}>
                  <line x1={x} y1={topOrigin.y + halfB + 6} x2={x} y2={topOrigin.y + halfB + 14} stroke={muted} strokeWidth="0.9" />
                  <text
                    x={x}
                    y={topOrigin.y + halfB + 26}
                    fill={muted}
                    fontSize="8.5"
                    textAnchor="middle"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    STA {meters}m
                  </text>
                </g>
              );
            })}

            {/* ── VIEW 3: FRONT CROSS-SECTION (Z-Y) ── */}
            <text x="720" y="42" fill={dimCol} fontSize="11" fontFamily="JetBrains Mono, monospace">
              C. FRONT CROSS-SECTION — SCALE {frontScale.label}
            </text>
            <rect
              x={frontOrigin.x - fHalfB}
              y={frontOrigin.y - fHalfH}
              width={dims.beam * frontPpm}
              height={dims.height * frontPpm}
              fill="none"
              stroke={muted}
              strokeDasharray="4 4"
              strokeWidth="0.8"
            />
            <circle
              cx={frontOrigin.x}
              cy={frontOrigin.y}
              r={Math.min(fHalfB, fHalfH) * 0.82}
              fill={`${accent}12`}
              stroke={stroke}
              strokeWidth="1.4"
            />
            {/* Standard UDC-18 docking ring callout */}
            <circle
              cx={frontOrigin.x}
              cy={frontOrigin.y}
              r={Math.max(0.9 * frontPpm, 8)}
              fill="none"
              stroke={accent}
              strokeWidth="1.3"
            />
            <text
              x={frontOrigin.x}
              y={frontOrigin.y + fHalfH + 24}
              fill={dimCol}
              fontSize="10"
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
            >
              UDC-18 Bore Ø{vessel.standards.dockingPortMm} mm · Ring Ø{vessel.standards.habRingMm} mm
            </text>

            {/* ── VIEW 4: DECK FLOOR PLAN SLICE ── */}
            <text x="720" y="318" fill={dimCol} fontSize="11" fontFamily="JetBrains Mono, monospace">
              D. {activeDeck?.name.toUpperCase() ?? 'DECK PLAN'}
            </text>
            {activeDeck && (
              <g>
                <rect
                  x={deckOrigin.x - (activeDeck.length * deckPpm) / 2}
                  y={deckOrigin.y - (activeDeck.width * deckPpm) / 2}
                  width={activeDeck.length * deckPpm}
                  height={activeDeck.width * deckPpm}
                  fill="none"
                  stroke={stroke}
                  strokeWidth="1.4"
                />
                {activeDeck.rooms.map((rm) => {
                  const rx = deckOrigin.x + rm.x * deckPpm;
                  const rz = deckOrigin.y + rm.z * deckPpm;
                  const rl = rm.length * deckPpm;
                  const rw = rm.width * deckPpm;
                  return (
                    <g key={rm.id}>
                      <rect
                        x={rx - rl / 2}
                        y={rz - rw / 2}
                        width={rl}
                        height={rw}
                        fill={`${accent}1a`}
                        stroke={accent}
                        strokeWidth="0.9"
                      />
                      <text
                        x={rx}
                        y={rz + 3}
                        fill={stroke}
                        fontSize="8.5"
                        textAnchor="middle"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {rm.label}
                      </text>
                    </g>
                  );
                })}
                <text
                  x={deckOrigin.x}
                  y={deckOrigin.y + (activeDeck.width * deckPpm) / 2 + 20}
                  fill={muted}
                  fontSize="9.5"
                  textAnchor="middle"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {activeDeck.length.toFixed(1)}×{activeDeck.width.toFixed(1)} m · {activeDeck.pressureKpa} kPa · Crew {activeDeck.crewCapacity}
                </text>
              </g>
            )}

            {/* ── TITLE BLOCK (Bottom Strip) ── */}
            <text x="36" y="572" fill={stroke} fontSize="14" fontWeight="600" fontFamily="IBM Plex Sans, sans-serif">
              AEGIS YARD — {vessel.designation} {vessel.name.toUpperCase()}
            </text>
            <text x="36" y="592" fill={muted} fontSize="10" fontFamily="JetBrains Mono, monospace">
              {vessel.role} · Dry {vessel.mass.dryTonnes} t / Wet{' '}
              {(vessel.mass.dryTonnes + vessel.mass.propellantTonnes + vessel.mass.payloadTonnes).toFixed(1)} t · {vessel.propulsion.engineType}
            </text>
            <text x="36" y="610" fill={muted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {vessel.blueprintNotes[0] ?? 'All dimensions in meters unless otherwise noted.'}
            </text>

            <text x="720" y="572" fill={muted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              PROJECTION: THIRD-ANGLE ORTHOGRAPHIC
            </text>
            <text x="720" y="590" fill={stroke} fontSize="10.5" fontFamily="JetBrains Mono, monospace">
              SCALE: {sideScale.label} · UNITS: METERS
            </text>
            <text x="720" y="608" fill={muted} fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              SOURCE: {useImportedDims && importedAsset ? importedAsset.fileName : 'NOMINAL FLEET SPEC'}
            </text>
          </svg>
        </div>
        )}

        {/* True-Scale Drawing Verification Results */}
        <section className="no-print border border-slate-800 bg-[#0D1420] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                True-Scale Drawing Verification
              </h2>
              <p className="text-xs text-slate-400">
                Checks orthographic projection scale round-trip precision, deck bulkhead envelope clearance, and UDC-18 docking datums.
              </p>
            </div>
            {lastDrawingVerification && lastDrawingVerification.vesselId === vessel.id ? (
              <span
                className={`font-mono text-xs font-medium ${
                  lastDrawingVerification.overallPass ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {lastDrawingVerification.overallPass ? 'Verified Pass' : 'Tolerance Warning'} ·{' '}
                {lastDrawingVerification.timestamp}
              </span>
            ) : (
              <button
                onClick={handleRunVerify}
                className="border border-sky-500/60 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25"
              >
                Run Check
              </button>
            )}
          </div>

          {lastDrawingVerification && lastDrawingVerification.vesselId === vessel.id ? (
            <div className="mt-3 divide-y divide-slate-800/80 text-xs">
              {lastDrawingVerification.checks.map((c) => (
                <div key={c.id} className="grid grid-cols-1 gap-2 py-2.5 sm:grid-cols-12 sm:items-center">
                  <div className="sm:col-span-5 flex items-center gap-2 text-slate-200">
                    {c.pass ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    )}
                    <span>{c.label}</span>
                  </div>
                  <div className="sm:col-span-2 font-mono text-slate-200 tabular-nums">{c.measured}</div>
                  <div className="sm:col-span-2 font-mono text-slate-400 tabular-nums">{c.expected}</div>
                  <div className="sm:col-span-3 font-mono text-right text-slate-400 tabular-nums">
                    {c.delta} ({c.tolerance})
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-400">
              Click <span className="text-slate-200">Verify True-Scale</span> above to run dimensional checks against the active SVG blueprint and record evidence in Verification.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
