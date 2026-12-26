import React, { useState } from 'react';
import { ArrowUpRight, CheckCircle2, Download, GitCompareArrows } from 'lucide-react';
import { FleetStandardSpec, Params5D, SpacecraftSpec } from '../types/spacecraft';
import { SHARED_FLEET_STANDARDS } from '../data/fleetData';
import { compute4D5DModel, DEFAULT_PARAMS_5D } from '../utils/modeling4d5d';
import { computeThermalMetrics } from '../three/analysisOverlays';

interface FleetViewProps {
  fleet: SpacecraftSpec[];
  baselineFleet?: SpacecraftSpec[];
  editedVesselIds?: string[];
  params5d?: Params5D;
  activeVesselId: string;
  onSelectVessel: (vesselId: string, goTo?: 'viewport' | 'blueprints' | 'flight') => void;
}

export const FleetView: React.FC<FleetViewProps> = ({
  fleet,
  baselineFleet = [],
  editedVesselIds = [],
  params5d = DEFAULT_PARAMS_5D,
  activeVesselId,
  onSelectVessel,
}) => {
  const [mode, setMode] = useState<'registry' | 'compare'>('registry');
  const [leftId, setLeftId] = useState<string>(activeVesselId);
  const [rightId, setRightId] = useState<string>(() => {
    const other = fleet.find((v) => v.id !== activeVesselId);
    return other?.id ?? activeVesselId;
  });
  const [compareBaseline, setCompareBaseline] = useState(false);

  const maxLen = Math.max(...fleet.map((v) => v.dimensionsM.length), 1);

  const leftVessel = fleet.find((v) => v.id === leftId) ?? fleet[0];
  const rightVessel = compareBaseline
    ? baselineFleet.find((v) => v.id === leftVessel.id) ?? leftVessel
    : fleet.find((v) => v.id === rightId) ?? fleet[1] ?? fleet[0];

  const left5d = compute4D5DModel(leftVessel, params5d, 1);
  const right5d = compute4D5DModel(rightVessel, params5d, 1);
  const leftTherm = computeThermalMetrics(leftVessel, 0.85);
  const rightTherm = computeThermalMetrics(rightVessel, 0.85);

  const leftWet = leftVessel.mass.dryTonnes + leftVessel.mass.propellantTonnes + leftVessel.mass.payloadTonnes;
  const rightWet = rightVessel.mass.dryTonnes + rightVessel.mass.propellantTonnes + rightVessel.mass.payloadTonnes;

  const diffRows: Array<{
    group: string;
    label: string;
    leftVal: number;
    rightVal: number;
    unit: string;
    decimals?: number;
    higherIsBetter?: boolean | null;
  }> = [
    { group: 'Envelope', label: 'Hull Length', leftVal: leftVessel.dimensionsM.length, rightVal: rightVessel.dimensionsM.length, unit: 'm', decimals: 1, higherIsBetter: null },
    { group: 'Envelope', label: 'Hull Beam', leftVal: leftVessel.dimensionsM.beam, rightVal: rightVessel.dimensionsM.beam, unit: 'm', decimals: 1, higherIsBetter: null },
    { group: 'Envelope', label: 'Hull Height', leftVal: leftVessel.dimensionsM.height, rightVal: rightVessel.dimensionsM.height, unit: 'm', decimals: 1, higherIsBetter: null },
    { group: 'Mass', label: 'Dry Mass', leftVal: leftVessel.mass.dryTonnes, rightVal: rightVessel.mass.dryTonnes, unit: 't', decimals: 1, higherIsBetter: false },
    { group: 'Mass', label: 'Propellant Load', leftVal: leftVessel.mass.propellantTonnes, rightVal: rightVessel.mass.propellantTonnes, unit: 't', decimals: 1, higherIsBetter: null },
    { group: 'Mass', label: 'Payload Capacity', leftVal: leftVessel.mass.payloadTonnes, rightVal: rightVessel.mass.payloadTonnes, unit: 't', decimals: 1, higherIsBetter: true },
    { group: 'Mass', label: 'Wet Mass (Total)', leftVal: leftWet, rightVal: rightWet, unit: 't', decimals: 1, higherIsBetter: null },
    { group: 'Propulsion', label: 'Total Thrust', leftVal: leftVessel.propulsion.totalThrustKn, rightVal: rightVessel.propulsion.totalThrustKn, unit: 'kN', decimals: 0, higherIsBetter: true },
    { group: 'Propulsion', label: 'Specific Impulse (Isp)', leftVal: leftVessel.propulsion.ispSec, rightVal: rightVessel.propulsion.ispSec, unit: 's', decimals: 0, higherIsBetter: true },
    { group: 'Propulsion', label: 'Ideal Δv', leftVal: leftVessel.propulsion.deltaVKms, rightVal: rightVessel.propulsion.deltaVKms, unit: 'km/s', decimals: 2, higherIsBetter: true },
    { group: 'Power & Thermal', label: 'Reactor Output', leftVal: leftVessel.power.reactorMw, rightVal: rightVessel.power.reactorMw, unit: 'MW', decimals: 1, higherIsBetter: true },
    { group: 'Power & Thermal', label: 'Radiator Capacity', leftVal: leftVessel.power.radiatorMw, rightVal: rightVessel.power.radiatorMw, unit: 'MW', decimals: 1, higherIsBetter: true },
    { group: 'Power & Thermal', label: 'Thermal Margin (85% Burn)', leftVal: leftTherm.marginPct, rightVal: rightTherm.marginPct, unit: '%', decimals: 1, higherIsBetter: true },
    { group: 'Configuration', label: 'Attached Hardpoints', leftVal: (leftVessel.hardpoints ?? []).length, rightVal: (rightVessel.hardpoints ?? []).length, unit: 'mods', decimals: 0, higherIsBetter: null },
    { group: '4D / 5D Program', label: 'Estimated CapEx', leftVal: left5d.totalCapexUsdM, rightVal: right5d.totalCapexUsdM, unit: '$M', decimals: 0, higherIsBetter: false },
    { group: '4D / 5D Program', label: 'Build Duration', leftVal: left5d.totalDurationMonths, rightVal: right5d.totalDurationMonths, unit: 'mo', decimals: 0, higherIsBetter: false },
  ];

  const leftEdited = editedVesselIds.includes(leftVessel.id);

  const exportFleetCsv = () => {
    const header = [
      'Designation',
      'Name',
      'Role',
      'Length_m',
      'Beam_m',
      'Height_m',
      'DryMass_t',
      'Propellant_t',
      'Payload_t',
      'WetMass_t',
      'Thrust_kN',
      'Isp_s',
      'DeltaV_kms',
      'Reactor_MW',
      'Radiator_MW',
      'Decks',
      'Crew',
      'CapEx_USD_M',
      'Status',
    ];
    const esc = (val: string | number) => {
      const s = String(val);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = fleet.map((v) => {
      const wet = v.mass.dryTonnes + v.mass.propellantTonnes + v.mass.payloadTonnes;
      const capexM = compute4D5DModel(v, params5d, 1).totalCapexUsdM;
      return [
        v.designation,
        v.name,
        v.role,
        v.dimensionsM.length,
        v.dimensionsM.beam,
        v.dimensionsM.height,
        v.mass.dryTonnes,
        v.mass.propellantTonnes,
        v.mass.payloadTonnes,
        wet.toFixed(1),
        v.propulsion.totalThrustKn,
        v.propulsion.ispSec,
        v.propulsion.deltaVKms,
        v.power.reactorMw,
        v.power.radiatorMw,
        v.decks.length,
        v.crew,
        capexM.toFixed(1),
        v.status,
      ]
        .map(esc)
        .join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aegis-yard-fleet-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#080C12] px-6 py-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="font-mono text-xs text-sky-400">Shared Design Environment</p>
            <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-100">
              Connected Fleet Registry ({fleet.length} Vessels)
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Compare mass budgets, Δv, power, hardpoints, and baseline revisions across the entire fleet.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={exportFleetCsv}
              className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
              title="Download full fleet specifications and USD build cost as CSV"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <div className="flex items-center border border-slate-700 bg-slate-900 p-0.5 text-xs">
              <button
                onClick={() => setMode('registry')}
                className={`px-3 py-1.5 font-medium transition-colors whitespace-nowrap ${
                  mode === 'registry' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                Registry
              </button>
              <button
                onClick={() => setMode('compare')}
                className={`flex items-center gap-1.5 px-3 py-1.5 font-medium transition-colors whitespace-nowrap ${
                  mode === 'compare' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                Compare
              </button>
            </div>
          </div>
        </div>

        {mode === 'compare' ? (
          <section className="space-y-4">
            <div className="grid grid-cols-1 gap-4 border border-slate-800 bg-[#0D1420] p-4 sm:grid-cols-3 sm:items-end text-xs">
              <label className="space-y-1">
                <span className="font-mono text-[10px] text-sky-400">Vessel A (Subject)</span>
                <select
                  value={leftId}
                  onChange={(e) => setLeftId(e.target.value)}
                  className="w-full border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
                >
                  {fleet.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.designation} {v.name} {editedVesselIds.includes(v.id) ? '(Edited)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-mono text-[10px] text-amber-400">Vessel B (Reference)</span>
                <select
                  value={compareBaseline ? '__baseline__' : rightId}
                  onChange={(e) => {
                    if (e.target.value === '__baseline__') {
                      setCompareBaseline(true);
                    } else {
                      setCompareBaseline(false);
                      setRightId(e.target.value);
                    }
                  }}
                  className="w-full border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
                >
                  <option value="__baseline__">
                    Baseline Spec ({leftVessel.designation} Unmodified)
                  </option>
                  {fleet.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.designation} {v.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex flex-col justify-end font-mono text-[11px] text-slate-400 tabular-nums">
                <div>
                  {compareBaseline
                    ? leftEdited
                      ? `Showing live edits vs unmodified ${leftVessel.designation}`
                      : `No live edits on ${leftVessel.designation} yet`
                    : `${leftVessel.designation} vs ${rightVessel.designation}`}
                </div>
                <div className="mt-1 flex gap-2">
                  <button
                    onClick={() => onSelectVessel(leftVessel.id, 'viewport')}
                    className="border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                  >
                    Open {leftVessel.designation} 3D
                  </button>
                  {!compareBaseline && (
                    <button
                      onClick={() => onSelectVessel(rightVessel.id, 'viewport')}
                      className="border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                    >
                      Open {rightVessel.designation} 3D
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-800 bg-[#0D1420]">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs tabular-nums">
                <thead className="border-b border-slate-800 bg-slate-900/60 font-mono text-[10px] text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-3 py-3 font-medium">Metric</th>
                    <th className="px-3 py-3 font-medium text-right text-sky-300">
                      {leftVessel.designation} {leftVessel.name}
                      {compareBaseline && leftEdited ? ' (Edited)' : ''}
                    </th>
                    <th className="px-3 py-3 font-medium text-right text-slate-300">
                      {compareBaseline
                        ? `${rightVessel.designation} Baseline`
                        : `${rightVessel.designation} ${rightVessel.name}`}
                    </th>
                    <th className="px-4 py-3 font-medium text-right">Delta (A − B)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono">
                  {diffRows.map((row) => {
                    const delta = row.leftVal - row.rightVal;
                    const dec = row.decimals ?? 1;
                    const isZero = Math.abs(delta) < Math.pow(10, -dec) * 0.5;
                    let deltaColor = 'text-slate-500';
                    if (!isZero && row.higherIsBetter !== null) {
                      const improved = row.higherIsBetter ? delta > 0 : delta < 0;
                      deltaColor = improved ? 'text-emerald-400' : 'text-amber-400';
                    } else if (!isZero) {
                      deltaColor = 'text-sky-300';
                    }
                    return (
                      <tr key={row.label} className="hover:bg-slate-800/30">
                        <td className="px-4 py-2.5 text-[10px] text-slate-500">{row.group}</td>
                        <td className="px-3 py-2.5 font-sans text-slate-200">{row.label}</td>
                        <td className="px-3 py-2.5 text-right text-slate-100">
                          {row.leftVal.toFixed(dec)} <span className="text-[10px] text-slate-500">{row.unit}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-400">
                          {row.rightVal.toFixed(dec)} <span className="text-[10px] text-slate-500">{row.unit}</span>
                        </td>
                        <td className={`px-4 py-2.5 text-right ${deltaColor}`}>
                          {isZero ? '0' : `${delta > 0 ? '+' : ''}${delta.toFixed(dec)} ${row.unit}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <>
            {/* Relative Scale Silhouette Bar */}
            <section className="border border-slate-800 bg-[#0D1420] p-5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h2 className="text-sm font-semibold text-slate-100">Relative Length Scale Comparison</h2>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  Longest: {maxLen.toFixed(1)} m
                </span>
              </div>
              <div className="mt-4 space-y-3">
                {fleet.map((v) => {
                  const pct = Math.max((v.dimensionsM.length / maxLen) * 100, 6);
                  const isActive = v.id === activeVesselId;
                  return (
                    <button
                      key={v.id}
                      onClick={() => onSelectVessel(v.id, 'viewport')}
                      className="grid w-full grid-cols-12 items-center gap-3 text-left group"
                    >
                      <div className="col-span-3 sm:col-span-2">
                        <span className="font-mono text-[11px] text-sky-400">{v.designation}</span>{' '}
                        <span className={`text-xs font-medium ${isActive ? 'text-white' : 'text-slate-300 group-hover:text-white'}`}>
                          {v.name}
                        </span>
                      </div>
                      <div className="col-span-7 sm:col-span-8 h-3 bg-slate-900 overflow-hidden">
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: v.accentHex,
                            opacity: isActive ? 1 : 0.65,
                          }}
                        />
                      </div>
                      <div className="col-span-2 text-right font-mono text-[11px] text-slate-300 tabular-nums">
                        {v.dimensionsM.length.toFixed(1)} m
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Vessel Comparison Grid */}
            <section className="overflow-x-auto border border-slate-800 bg-[#0D1420]">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-900/60 font-mono text-[10px] text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Vessel</th>
                    <th className="px-3 py-3 font-medium">Role</th>
                    <th className="px-3 py-3 font-medium text-right">L × B × H (m)</th>
                    <th className="px-3 py-3 font-medium text-right">Wet Mass</th>
                    <th className="px-3 py-3 font-medium text-right">Δv</th>
                    <th className="px-3 py-3 font-medium text-right">Build (USD)</th>
                    <th className="px-3 py-3 font-medium text-right">Thrust</th>
                    <th className="px-3 py-3 font-medium text-right">Decks</th>
                    <th className="px-3 py-3 font-medium text-right">Crew</th>
                    <th className="px-3 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 tabular-nums">
                  {fleet.map((v) => {
                    const wet = v.mass.dryTonnes + v.mass.propellantTonnes + v.mass.payloadTonnes;
                    const buildM = compute4D5DModel(v, params5d, 1).totalCapexUsdM;
                    const buildLabel = buildM >= 1000 ? `$${(buildM / 1000).toFixed(2)}B` : `$${Math.round(buildM)}M`;
                    const isActive = v.id === activeVesselId;
                    const isEdited = editedVesselIds.includes(v.id);
                    return (
                      <tr
                        key={v.id}
                        className={isActive ? 'bg-sky-500/5' : 'hover:bg-slate-800/35 transition-colors'}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-sky-400">{v.designation}</span>
                            <span className="font-medium text-slate-100">{v.name}</span>
                            {isEdited && (
                              <span className="font-mono text-[10px] text-amber-400">· edited</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-slate-400">{v.role}</td>
                        <td className="px-3 py-3 text-right font-mono text-slate-200">
                          {v.dimensionsM.length.toFixed(1)} × {v.dimensionsM.beam.toFixed(1)} × {v.dimensionsM.height.toFixed(1)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-200">{wet.toFixed(1)} t</td>
                        <td className="px-3 py-3 text-right font-mono text-slate-200">
                          {v.propulsion.deltaVKms.toFixed(2)} km/s
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-emerald-300">
                          {buildLabel}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-200">
                          {v.propulsion.totalThrustKn} kN
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-200">{v.decks.length}</td>
                        <td className="px-3 py-3 text-right font-mono text-slate-200">{v.crew}</td>
                        <td className="px-3 py-3 text-slate-300">{v.status}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => onSelectVessel(v.id, 'viewport')}
                              className="inline-flex items-center gap-1 border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                            >
                              3D <ArrowUpRight className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() => onSelectVessel(v.id, 'flight')}
                              className="border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] text-cyan-200 hover:bg-cyan-500/20 whitespace-nowrap"
                            >
                              Fly
                            </button>
                            <button
                              onClick={() => onSelectVessel(v.id, 'blueprints')}
                              className="border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                            >
                              Blueprint
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>

            {/* Shared Fleet Interface Standards */}
            <section className="border border-slate-800 bg-[#0D1420] p-5">
              <h2 className="text-sm font-semibold text-slate-100 border-b border-slate-800 pb-3">
                Shared Fleet Standards & Interoperability
              </h2>
              <div className="mt-3 divide-y divide-slate-800/80 text-xs">
                {SHARED_FLEET_STANDARDS.map((std: FleetStandardSpec) => (
                  <div key={std.id} className="grid grid-cols-1 gap-2 py-3 sm:grid-cols-12 sm:items-center">
                    <div className="sm:col-span-5 flex items-center gap-2 text-slate-100 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      <span>{std.label}</span>
                    </div>
                    <div className="sm:col-span-3 font-mono text-slate-200 tabular-nums">{std.nominal}</div>
                    <div className="sm:col-span-2 font-mono text-slate-400 tabular-nums">{std.tolerance}</div>
                    <div className="sm:col-span-2 text-right text-slate-400">
                      {fleet.length}/{fleet.length} compliant
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};
