import React, { useEffect, useMemo } from 'react';
import {
  Bot,
  Box,
  Download,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  BuildPhaseId,
  Params5D,
  SimState,
  SpacecraftSpec,
} from '../types/spacecraft';
import {
  compute4D5DModel,
  DEFAULT_PARAMS_5D,
  export4D5DCsv,
} from '../utils/modeling4d5d';

interface Modeling4d5dViewProps {
  vessel: SpacecraftSpec;
  sim: SimState;
  onUpdateSim: (patch: Partial<SimState>) => void;
  params5d: Params5D;
  onUpdateParams5d: (patch: Partial<Params5D>) => void;
  onOpenInViewport: (componentId?: string) => void;
  onOpenBotHub: () => void;
  botSummary: {
    mode: string;
    userAway: boolean;
    totalRuns: number;
  };
}

export const Modeling4d5dView: React.FC<Modeling4d5dViewProps> = ({
  vessel,
  sim,
  onUpdateSim,
  params5d,
  onUpdateParams5d,
  onOpenInViewport,
  onOpenBotHub,
  botSummary,
}) => {
  const model = useMemo(
    () => compute4D5DModel(vessel, params5d, sim.phase4dProgress),
    [vessel, params5d, sim.phase4dProgress]
  );

  // Auto-advance 4D playhead smoothly when playing
  useEffect(() => {
    if (!sim.phase4dEnabled || !sim.playing) return;
    const id = window.setInterval(() => {
      onUpdateSim({
        phase4dProgress: sim.phase4dProgress >= 1 ? 0 : Math.min(1, sim.phase4dProgress + 0.008),
      });
    }, 120);
    return () => window.clearInterval(id);
  }, [sim.phase4dEnabled, sim.playing, sim.phase4dProgress, onUpdateSim]);

  const adjustPhaseDuration = (phaseId: BuildPhaseId, current: number, delta: number) => {
    const next = Math.max(1, Math.min(36, current + delta));
    onUpdateParams5d({
      customDurations: {
        ...(params5d.customDurations ?? {}),
        [phaseId]: next,
      },
    });
  };

  const handleExportCsv = () => {
    const csv = export4D5DCsv(vessel, model);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${vessel.designation.toLowerCase()}-4d-5d-schedule-cost.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const currentMonth = model.totalDurationMonths * sim.phase4dProgress;

  // S-Curve SVG geometry
  const svgW = 640;
  const svgH = 220;
  const padL = 54;
  const padR = 50;
  const padT = 18;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const maxCost = Math.max(model.totalCapexUsdM, 1);
  const maxMass = Math.max(model.dryMassTonnes, 1);

  const costPoints = model.sCurve
    .map((pt) => {
      const x = padL + pt.progress * plotW;
      const y = padT + plotH - (pt.cumCostUsdM / maxCost) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const massPoints = model.sCurve
    .map((pt) => {
      const x = padL + pt.progress * plotW;
      const y = padT + plotH - (pt.cumMassTonnes / maxMass) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const playX = padL + sim.phase4dProgress * plotW;

  return (
    <div className="h-full overflow-y-auto bg-[#080C12] text-slate-200">
      <div className="mx-auto max-w-[1440px] space-y-6 px-6 py-5">
        {/* Header & Playhead Bar */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="font-mono text-[10px] text-sky-400">
              {vessel.designation} · 4D TIME & 5D COST / RISK MODEL
            </div>
            <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-slate-100">
              {vessel.name} Build Sequence & Economics
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Active 4D Phase:{' '}
              <span className="font-medium text-slate-200">{model.activePhase.name}</span> · T+
              {currentMonth.toFixed(1)} / {model.totalDurationMonths} mo
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              onClick={() =>
                onUpdateSim({
                  phase4dEnabled: true,
                  playing: !sim.playing,
                })
              }
              className={`flex items-center gap-1.5 border px-3 py-1.5 font-medium whitespace-nowrap ${
                sim.phase4dEnabled && sim.playing
                  ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {sim.phase4dEnabled && sim.playing ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              {sim.phase4dEnabled && sim.playing ? 'Pause 4D' : 'Play 4D'}
            </button>

            <button
              onClick={() => {
                onUpdateSim({ phase4dEnabled: true, show5dCostOverlay: true });
                onOpenInViewport();
              }}
              className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Box className="h-3.5 w-3.5 text-sky-400" />
              Sync in 3D Viewport
            </button>

            <button
              onClick={onOpenBotHub}
              className="flex items-center gap-1.5 border border-emerald-500/50 bg-emerald-500/10 px-3 py-1.5 font-medium text-emerald-300 hover:bg-emerald-500/20 whitespace-nowrap"
            >
              <Bot className="h-3.5 w-3.5" />
              24/7 AI Crew ({botSummary.totalRuns} runs)
            </button>

            <button
              onClick={handleExportCsv}
              className="flex items-center gap-1.5 bg-sky-500 px-3 py-1.5 font-medium text-slate-950 hover:bg-sky-400 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Unboxed Tabular KPI Strip */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-b border-slate-800 pb-5 sm:grid-cols-3 lg:grid-cols-6 font-mono tabular-nums">
          <div>
            <div className="text-[10px] text-slate-500">4D Schedule</div>
            <div className="mt-0.5 text-lg font-semibold text-slate-100">
              {model.totalDurationMonths} <span className="text-xs font-normal text-slate-400">mo</span>
            </div>
            <div className="text-[10px] text-slate-400">{params5d.shifts}-shift cadence</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">5D Total CapEx</div>
            <div className="mt-0.5 text-lg font-semibold text-sky-300">
              ${model.totalCapexUsdM.toFixed(1)}<span className="text-xs font-normal text-slate-400">M</span>
            </div>
            <div className="text-[10px] text-slate-400">+{params5d.contingencyPct}% reserve</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Unit Dry Mass</div>
            <div className="mt-0.5 text-lg font-semibold text-slate-100">
              ${model.costPerKgDryUsd.toLocaleString()}<span className="text-xs font-normal text-slate-400">/kg</span>
            </div>
            <div className="text-[10px] text-slate-400">{model.dryMassTonnes.toFixed(1)} t dry</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Peak Burn Rate</div>
            <div className="mt-0.5 text-lg font-semibold text-amber-300">
              ${model.peakMonthlyBurnUsdM.toFixed(1)}<span className="text-xs font-normal text-slate-400">M/mo</span>
            </div>
            <div className="text-[10px] text-slate-400">Ops ${model.annualOpsUsdM.toFixed(1)}M/yr</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Earned Value</div>
            <div className="mt-0.5 text-lg font-semibold text-slate-100">
              <span className={model.spi >= 0.98 ? 'text-emerald-400' : 'text-amber-400'}>
                {model.spi.toFixed(2)}
              </span>
              <span className="mx-1 text-slate-600">/</span>
              <span className={model.cpi >= 0.98 ? 'text-emerald-400' : 'text-amber-400'}>
                {model.cpi.toFixed(2)}
              </span>
            </div>
            <div className="text-[10px] text-slate-400">SPI / CPI index</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Risk Exposure</div>
            <div
              className={`mt-0.5 text-lg font-semibold ${
                model.overallRiskScore >= 45
                  ? 'text-rose-400'
                  : model.overallRiskScore >= 32
                  ? 'text-amber-400'
                  : 'text-emerald-400'
              }`}
            >
              {model.overallRiskScore} <span className="text-xs font-normal text-slate-400">/ 100</span>
            </div>
            <div className="text-[10px] text-slate-400">
              Bot: {botSummary.mode === 'idle_autonomous' ? (botSummary.userAway ? 'active' : 'standby') : botSummary.mode}
            </div>
          </div>
        </div>

        {/* 4D Interactive Gantt Assembly Sequence */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                4D Assembly Schedule & Critical Path
              </h2>
              <p className="text-[11px] text-slate-400">
                Scrub timeline or adjust phase durations to recalculate orbital delivery and 5D burn rate.
              </p>
            </div>
            <label className="flex items-center gap-3 font-mono text-[11px] text-slate-300 tabular-nums">
              <span>T+{currentMonth.toFixed(1)} mo ({Math.round(sim.phase4dProgress * 100)}%)</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={sim.phase4dProgress}
                onChange={(e) =>
                  onUpdateSim({
                    phase4dEnabled: true,
                    playing: false,
                    phase4dProgress: Number(e.target.value),
                  })
                }
                className="w-48 accent-sky-400"
              />
            </label>
          </div>

          <div className="border border-slate-800 bg-[#0B111A] divide-y divide-slate-800/80">
            {model.phases.map((p) => {
              const leftPct = (p.startMonth / model.totalDurationMonths) * 100;
              const widthPct = Math.max(4, (p.durationMonths / model.totalDurationMonths) * 100);
              const isActive = p.id === model.activePhase.id;
              return (
                <div
                  key={p.id}
                  className={`grid grid-cols-1 gap-3 px-4 py-3 md:grid-cols-[270px_1fr_140px] md:items-center ${
                    isActive ? 'bg-slate-900/70' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0"
                        style={{ backgroundColor: p.colorHex }}
                      />
                      <span className="truncate text-xs font-medium text-slate-100">
                        {p.name}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                      {p.deliverable}
                    </div>
                  </div>

                  {/* Gantt Bar Track */}
                  <button
                    onClick={() =>
                      onUpdateSim({
                        phase4dEnabled: true,
                        playing: false,
                        phase4dProgress: Math.min(0.99, (p.progressStart + p.progressEnd) / 2),
                      })
                    }
                    className="relative h-8 w-full bg-[#080C12] border border-slate-800/90 text-left"
                    title={`Jump 4D playhead to ${p.name}`}
                  >
                    <div
                      className="absolute top-1 bottom-1 flex items-center overflow-hidden px-2 font-mono text-[10px] text-slate-950 font-medium transition-all"
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        backgroundColor: p.colorHex,
                        opacity: sim.phase4dProgress >= p.progressStart ? 0.92 : 0.42,
                      }}
                    >
                      <span className="truncate">
                        {p.durationMonths}m · ${p.costUsdM.toFixed(0)}M
                      </span>
                    </div>
                    {/* Playhead indicator */}
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/90"
                      style={{ left: `${sim.phase4dProgress * 100}%` }}
                    />
                  </button>

                  {/* Inline Duration Control & Critical Path label */}
                  <div className="flex items-center justify-end gap-2 font-mono text-[10px] tabular-nums">
                    {p.criticalPath && (
                      <span className="text-amber-400">Crit</span>
                    )}
                    <div className="flex items-center border border-slate-700 bg-slate-950">
                      <button
                        onClick={() => adjustPhaseDuration(p.id, p.durationMonths, -1)}
                        className="px-2 py-1 text-slate-300 hover:bg-slate-800"
                        aria-label={`Shorten ${p.shortLabel}`}
                      >
                        −
                      </button>
                      <span className="w-8 text-center text-slate-100">{p.durationMonths}m</span>
                      <button
                        onClick={() => adjustPhaseDuration(p.id, p.durationMonths, 1)}
                        className="px-2 py-1 text-slate-300 hover:bg-slate-800"
                        aria-label={`Extend ${p.shortLabel}`}
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 5D Economics Split: S-Curve Chart + Parametric Levers */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
          <div className="border border-slate-800 bg-[#0B111A] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  5D Cumulative Cost & Mass S-Curve
                </h2>
                <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                  PV ${model.pvUsdM.toFixed(1)}M · EV ${model.evUsdM.toFixed(1)}M · AC ${model.acUsdM.toFixed(1)}M
                </p>
              </div>
              <div className="flex items-center gap-4 font-mono text-[10px]">
                <span className="text-sky-400">— Cost ($M)</span>
                <span className="text-amber-400">-- Mass (t)</span>
              </div>
            </div>

            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="mt-3 w-full h-auto font-mono">
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = padT + plotH - t * plotH;
                return (
                  <g key={t}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={svgW - padR}
                      y2={y}
                      stroke="#1e293b"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      textAnchor="end"
                      fill="#64748b"
                      fontSize="9"
                    >
                      ${Math.round(maxCost * t)}M
                    </text>
                    <text
                      x={svgW - padR + 8}
                      y={y + 3}
                      textAnchor="start"
                      fill="#94a3b8"
                      fontSize="9"
                    >
                      {Math.round(maxMass * t)}t
                    </text>
                  </g>
                );
              })}

              {/* X-axis ticks */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => (
                <text
                  key={t}
                  x={padL + t * plotW}
                  y={svgH - 8}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="9"
                >
                  T+{Math.round(model.totalDurationMonths * t)}m
                </text>
              ))}

              {/* Cost Curve */}
              <polyline
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.4"
                points={costPoints}
              />
              {/* Mass Curve */}
              <polyline
                fill="none"
                stroke="#f59e0b"
                strokeWidth="1.8"
                strokeDasharray="5 4"
                points={massPoints}
              />
              {/* Playhead */}
              <line
                x1={playX}
                y1={padT}
                x2={playX}
                y2={padT + plotH}
                stroke="#e2e8f0"
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />
            </svg>

            <div className="mt-3 grid grid-cols-3 gap-3 border-t border-slate-800 pt-3 font-mono text-[11px] tabular-nums">
              <div>
                <div className="text-[10px] text-slate-500">Design & Build</div>
                <div className="text-slate-100">${model.baseDesignBuildUsdM.toFixed(1)}M</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Launch Mass Cost</div>
                <div className="text-slate-100">${model.launchCostUsdM.toFixed(1)}M</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Contingency Reserve</div>
                <div className="text-slate-100">${model.contingencyUsdM.toFixed(1)}M</div>
              </div>
            </div>
          </div>

          {/* 5D Parametric Controls */}
          <div className="border border-slate-800 bg-[#0B111A] p-4 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h2 className="font-semibold text-slate-100">5D Cost & Schedule Levers</h2>
              <button
                onClick={() => onUpdateParams5d({ ...DEFAULT_PARAMS_5D, customDurations: {} })}
                className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-slate-100"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between font-mono text-[11px] tabular-nums">
                <span className="text-slate-400">Aerospace Labor Rate</span>
                <span className="text-slate-100">${params5d.laborRateUsdHr}/hr</span>
              </div>
              <input
                type="range"
                min={90}
                max={340}
                step={5}
                value={params5d.laborRateUsdHr}
                onChange={(e) => onUpdateParams5d({ laborRateUsdHr: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between font-mono text-[11px] tabular-nums">
                <span className="text-slate-400">Heavy-Lift Launch Cost</span>
                <span className="text-slate-100">${params5d.launchCostUsdKg.toLocaleString()}/kg</span>
              </div>
              <input
                type="range"
                min={250}
                max={4500}
                step={50}
                value={params5d.launchCostUsdKg}
                onChange={(e) => onUpdateParams5d({ launchCostUsdKg: Number(e.target.value) })}
                className="w-full accent-amber-400"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between font-mono text-[11px] tabular-nums">
                <span className="text-slate-400">Contingency Reserve</span>
                <span className="text-slate-100">{params5d.contingencyPct}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={40}
                step={1}
                value={params5d.contingencyPct}
                onChange={(e) => onUpdateParams5d({ contingencyPct: Number(e.target.value) })}
                className="w-full accent-emerald-400"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between font-mono text-[11px] tabular-nums">
                <span className="text-slate-400">AI / Robotic Build Offset</span>
                <span className="text-slate-100">{params5d.automationOffsetPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                step={1}
                value={params5d.automationOffsetPct}
                onChange={(e) => onUpdateParams5d({ automationOffsetPct: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="font-mono text-[10px] text-slate-400">Parallel Build Shifts</div>
              <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                {([1, 2, 3] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => onUpdateParams5d({ shifts: s })}
                    className={`border py-1.5 transition-colors ${
                      params5d.shifts === s
                        ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {s} shift{s > 1 ? 's' : ''}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Component 5D Cost / Mass / Risk Breakdown Table */}
        <section className="space-y-2.5 pb-6">
          <h2 className="text-sm font-semibold text-slate-100">
            Component 5D Cost, Mass & Risk Matrix
          </h2>
          <div className="overflow-x-auto border border-slate-800 bg-[#0B111A]">
            <table className="w-full border-collapse text-left text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0A0F18] text-[10px] text-slate-400">
                  <th className="px-4 py-2.5 font-medium">Code / Assembly</th>
                  <th className="px-3 py-2.5 font-medium">Subsystem</th>
                  <th className="px-3 py-2.5 font-medium">4D Phase</th>
                  <th className="px-3 py-2.5 font-medium text-right">Mass (kg)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Mat ($M)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Labor ($M)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Launch ($M)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Total ($M)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Risk</th>
                  <th className="px-4 py-2.5 font-medium text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {model.componentRows.map((row) => (
                  <tr key={row.componentId} className="hover:bg-slate-900/60">
                    <td className="px-4 py-2.5 font-sans">
                      <div className="font-mono text-[10px] text-sky-400">{row.code}</div>
                      <div className="text-slate-100">{row.name}</div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-300">{row.subsystem}</td>
                    <td className="px-3 py-2.5 text-slate-400">{row.phaseId.replace('_', ' ')}</td>
                    <td className="px-3 py-2.5 text-right text-slate-200">{row.massKg.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right text-slate-300">{row.materialCostUsdM.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right text-slate-300">{row.mfgLaborUsdM.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right text-slate-300">{row.launchCostUsdM.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-sky-300">{row.totalUsdM.toFixed(2)}</td>
                    <td
                      className={`px-3 py-2.5 text-right ${
                        row.riskScore >= 55
                          ? 'text-rose-400'
                          : row.riskScore >= 35
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {row.riskScore}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => onOpenInViewport(row.componentId)}
                        className="border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200 hover:bg-slate-800"
                      >
                        3D
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
