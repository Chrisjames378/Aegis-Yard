import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Printer,
  BookOpen,
  Truck,
  Flame,
  Crosshair,
  Bot,
} from 'lucide-react';
import { Params5D, SimState, SpacecraftSpec } from '../types/spacecraft';
import {
  computeBuildCostBreakdown,
  computeMissionCostComparison,
  DEFAULT_FUEL_PRICES,
  formatUsd,
  inferPropellantPriceUsdPerKg,
} from '../utils/costEconomics';
import { ORBITAL_BODIES } from '../utils/orbitalSim';
import { DEFAULT_PARAMS_5D } from '../utils/modeling4d5d';

interface UserManualViewProps {
  fleet: SpacecraftSpec[];
  activeVessel: SpacecraftSpec;
  sim: SimState;
  params5d?: Params5D;
  onSelectVessel: (vesselId: string) => void;
  onBackToWorkspace: () => void;
}

const CREW_AGENTS = [
  { name: 'Atlas', role: 'Chief Architect', focus: 'Overall mass, Δv margins, and autonomous optimization patches' },
  { name: 'Nova', role: 'Propulsion & Warp Lead', focus: 'Sublight burn budgets, Warp 1.0–9.9 energy & exotic matter sizing' },
  { name: 'Ledger', role: 'Cost Economist', focus: 'USD build estimates, launch $/kg sensitivity, fuel cost audits' },
  { name: 'Vanguard', role: 'Structural FEA', focus: 'Al-Li 2195 yield checks, von Mises stress tensors, safety factors' },
  { name: 'Helios', role: 'Thermal & Power', focus: 'Reactor loop sizing, >80% throttle radiator dissipation margins' },
  { name: 'Caliper', role: 'CAD QA Inspector', focus: 'True-scale GLB export verification, blueprint tolerance checks' },
  { name: 'Nomad', role: 'Rover & Descent', focus: '6WD bogie rover mass, retro-thrust Mars TWR, sky-crane tether' },
  { name: 'Vector', role: 'Guidance & Nav', focus: 'Velocity vector HUD, reticle lock bearing, and braking distance' },
  { name: 'Pulse', role: 'ECLSS & Crew Health', focus: 'Closed-loop O₂/H₂O recycling, deck kPa pressure & shielding' },
  { name: 'Kelvin', role: 'Cryo & Propellants', focus: 'MLI blanket insulation, boil-off rate & tank retention margin' },
];

export const UserManualView: React.FC<UserManualViewProps> = ({
  fleet,
  activeVessel,
  sim,
  params5d = DEFAULT_PARAMS_5D,
  onSelectVessel,
  onBackToWorkspace,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [warpFactor, setWarpFactor] = useState<number>(4.5);

  const buildCost = useMemo(
    () => computeBuildCostBreakdown(activeVessel, params5d),
    [activeVessel, params5d]
  );

  const fuelPrices = useMemo(
    () => ({
      ...DEFAULT_FUEL_PRICES,
      sublightUsdPerKg: inferPropellantPriceUsdPerKg(activeVessel.propulsion.propellantType),
    }),
    [activeVessel.propulsion.propellantType]
  );

  const routeRows = useMemo(
    () =>
      ORBITAL_BODIES.filter((b) => b.id !== 'earth').map((body) => ({
        body,
        comp: computeMissionCostComparison(
          activeVessel,
          'earth',
          body.id,
          warpFactor,
          params5d,
          fuelPrices
        ),
      })),
    [activeVessel, warpFactor, params5d, fuelPrices]
  );

  const wetMassT =
    activeVessel.mass.dryTonnes +
    activeVessel.mass.propellantTonnes +
    activeVessel.mass.payloadTonnes;
  const manualTimestamp = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const directManualUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?view=manual&vessel=${encodeURIComponent(activeVessel.id)}`
      : `?view=manual&vessel=${encodeURIComponent(activeVessel.id)}`;

  const handleCopyLink = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(directManualUrl).then(() => {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2400);
      });
    }
  };

  const handleDownloadSpecJson = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      vessel: activeVessel,
      buildCostBreakdown: buildCost,
      fuelPrices,
      routesFromEarth: routeRows.map((r) => ({
        destination: r.body.name,
        ...r.comp,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeVessel.designation.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-manual-spec.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <div className="print-manual-root h-full overflow-y-auto bg-[#080C12] text-slate-100 print:h-auto print:overflow-visible print:bg-white print:text-slate-900">
      {/* Sticky Action Toolbar (hidden when printing to PDF) */}
      <div className="no-print sticky top-0 z-30 border-b border-slate-800 bg-[#0A0F18]/95 px-6 py-3">
        <div className="mx-auto flex max-w-[1040px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onBackToWorkspace}
              className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Workspace
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <BookOpen className="h-4 w-4 text-sky-400" />
              <span className="font-mono text-[11px] text-slate-200">
                Real-Time Operations Manual
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeVessel.id}
              onChange={(e) => onSelectVessel(e.target.value)}
              className="border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              aria-label="Select vessel for manual"
            >
              {fleet.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.designation} {v.name}
                </option>
              ))}
            </select>

            <button
              onClick={handleCopyLink}
              className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              {copiedLink ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedLink ? 'Link Copied' : 'Copy Link'}
            </button>

            <button
              onClick={handleDownloadSpecJson}
              className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
              title="Download full technical spec and route economics JSON"
            >
              <Download className="h-3.5 w-3.5" />
              Spec JSON
            </button>

            <button
              onClick={handlePrintPdf}
              className="flex items-center gap-1.5 bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
          </div>
        </div>
      </div>

      {/* Printable Document Container */}
      <article className="print-full mx-auto max-w-[1040px] px-6 py-8 space-y-8 print:max-w-none print:px-2 print:py-2">
        {/* Title / Cover Header */}
        <header className="print-break-avoid border-b-2 border-slate-700 pb-6 print:border-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs uppercase tracking-widest text-sky-400 print:text-slate-600">
                Aegis Yard · Technical Reference &amp; Flight Manual
              </p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-50 print:text-slate-950">
                {activeVessel.designation} {activeVessel.name} Operations Manual
              </h1>
              <p className="mt-1 text-sm text-slate-400 print:text-slate-700">
                {activeVessel.role} · {activeVessel.missionProfile}
              </p>
            </div>
            <div className="border border-slate-700 bg-[#0D1420] px-4 py-3 font-mono text-[11px] tabular-nums print:border-slate-400 print:bg-slate-50">
              <div className="text-slate-400 print:text-slate-600">DOC ID</div>
              <div className="font-semibold text-slate-100 print:text-slate-950">
                AY-MAN-{activeVessel.designation.replace(/[^A-Z0-9]/g, '')}
              </div>
              <div className="mt-1.5 text-slate-400 print:text-slate-600">LIVE SYNC</div>
              <div className="text-slate-200 print:text-slate-800">{manualTimestamp}</div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-px bg-slate-800 border border-slate-800 sm:grid-cols-4 font-mono tabular-nums print:bg-slate-300 print:border-slate-300">
            <div className="bg-[#0D1420] p-3 print:bg-white">
              <div className="text-[10px] text-slate-400 print:text-slate-600">Build Cost (USD)</div>
              <div className="mt-0.5 text-lg font-semibold text-slate-100 print:text-slate-950">
                {formatUsd(buildCost.totalBuildUsd)}
              </div>
            </div>
            <div className="bg-[#0D1420] p-3 print:bg-white">
              <div className="text-[10px] text-slate-400 print:text-slate-600">Dimensions (L×B×H)</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-100 print:text-slate-950">
                {activeVessel.dimensionsM.length} × {activeVessel.dimensionsM.beam} × {activeVessel.dimensionsM.height} m
              </div>
            </div>
            <div className="bg-[#0D1420] p-3 print:bg-white">
              <div className="text-[10px] text-slate-400 print:text-slate-600">Wet Mass / Crew</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-100 print:text-slate-950">
                {wetMassT.toLocaleString()} t · {activeVessel.crew} crew
              </div>
            </div>
            <div className="bg-[#0D1420] p-3 print:bg-white">
              <div className="text-[10px] text-slate-400 print:text-slate-600">Propulsion / Δv</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-100 print:text-slate-950">
                {activeVessel.propulsion.ispSec} s · {activeVessel.propulsion.deltaVKms} km/s
              </div>
            </div>
          </div>
          <p className="mt-3 font-mono text-[10px] text-slate-500 print:text-slate-600">
            Standalone Printable Link: {directManualUrl}
          </p>
        </header>

        {/* Section 1: Quick-Start & Live Telemetry */}
        <section className="print-break-avoid space-y-3">
          <h2 className="border-b border-slate-800 pb-1.5 text-lg font-semibold text-slate-100 print:border-slate-300 print:text-slate-900">
            1. Quick Start &amp; 3D Viewport Controls
          </h2>
          <p className="text-sm leading-relaxed text-slate-300 print:text-slate-800">
            Aegis Yard operates as a real-time parametric spacecraft CAD and flight simulation workspace.
            Every specification, cost figure, and mission fuel estimate in this manual reflects your live
            active configuration (currently <strong className="text-white print:text-black">{Math.round(sim.throttle * 100)}%</strong> engine throttle,{' '}
            <strong className="text-white print:text-black">{sim.environmentMode}</strong> lighting environment,{' '}
            <strong className="text-white print:text-black">{sim.overlayMode === 'none' ? 'standard PBR' : sim.overlayMode.toUpperCase()}</strong> analysis mode).
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
            <div className="border border-slate-800 bg-[#0D1420] p-3.5 print:border-slate-300 print:bg-slate-50">
              <div className="flex items-center gap-1.5 font-semibold text-sky-300 print:text-slate-900">
                <Flame className="h-3.5 w-3.5" /> Radiator Thermal Dissipation (&gt;80% Throttle)
              </div>
              <p className="mt-1.5 leading-relaxed text-slate-300 print:text-slate-700">
                Whenever main engine throttle exceeds <strong>80%</strong>, Aegis Yard automatically activates
                pulsating blackbody heat-dissipation particles across port and starboard radiator panels
                (independent of the FLIR Thermal overlay). Intensity, particle drift speed, and pulse
                frequency scale continuously from 80% to 100% throttle.
              </p>
            </div>
            <div className="border border-slate-800 bg-[#0D1420] p-3.5 print:border-slate-300 print:bg-slate-50">
              <div className="flex items-center gap-1.5 font-semibold text-amber-300 print:text-slate-900">
                <Truck className="h-3.5 w-3.5" /> Deployable Surface Rover &amp; Descent Stage
              </div>
              <p className="mt-1.5 leading-relaxed text-slate-300 print:text-slate-700">
                Click <strong>Rover</strong> in the 3D viewport bottom dock to deploy the ventral 6-wheeled
                rocker-bogie surface rover and retro-descent cradle. Telemetry tracks four flight phases:
                <em> Stowed → Separating → Retro-Descent → Touchdown</em> with live altitude AGL, vertical
                rate, horizontal drift, retro-thrust (kN), descent fuel %, and wheel drive velocity.
              </p>
            </div>
          </div>
          <table className="w-full border-collapse border border-slate-800 text-xs print:border-slate-300">
            <thead className="bg-slate-900/70 font-mono text-[10px] text-slate-400 print:bg-slate-100">
              <tr>
                <th className="border border-slate-800 px-3 py-2 text-left">Control / Mode</th>
                <th className="border border-slate-800 px-3 py-2 text-left">Action</th>
                <th className="border border-slate-800 px-3 py-2 text-left">Notes</th>
              </tr>
            </thead>
            <tbody className="text-slate-300 print:text-slate-800">
              <tr>
                <td className="border border-slate-800 px-3 py-1.5 font-mono">Orbit / Zoom / Pan</td>
                <td className="border border-slate-800 px-3 py-1.5">Left-drag / Scroll / Right-drag</td>
                <td className="border border-slate-800 px-3 py-1.5">Damped CAD camera around active vessel</td>
              </tr>
              <tr>
                <td className="border border-slate-800 px-3 py-1.5 font-mono">Deck Cutaway + Walk</td>
                <td className="border border-slate-800 px-3 py-1.5">Deck 1–N + WASD / Arrow Keys</td>
                <td className="border border-slate-800 px-3 py-1.5">Live room labels and interior walkthrough</td>
              </tr>
              <tr>
                <td className="border border-slate-800 px-3 py-1.5 font-mono">Thermal / FEA</td>
                <td className="border border-slate-800 px-3 py-1.5">Viewport bottom dock toggles</td>
                <td className="border border-slate-800 px-3 py-1.5">FLIR Kelvin map &amp; Al-Li 2195 von Mises tensors</td>
              </tr>
              <tr>
                <td className="border border-slate-800 px-3 py-1.5 font-mono">Export GLB / FreeCAD</td>
                <td className="border border-slate-800 px-3 py-1.5">Export GLB button / Tune drawer</td>
                <td className="border border-slate-800 px-3 py-1.5">Exports binary mesh, metadata JSON, &amp; .FCMacro</td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* Section 2: Surface Rover Specs */}
        <section className="print-break-avoid space-y-3">
          <h2 className="border-b border-slate-800 pb-1.5 text-lg font-semibold text-slate-100 print:border-slate-300 print:text-slate-900">
            2. Surface Rover &amp; Descent Stage Subsystem
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs tabular-nums">
            <div className="border border-slate-800 bg-[#0D1420] p-3 print:border-slate-300 print:bg-white">
              <div className="text-[10px] text-slate-400 print:text-slate-600">Rover Dry Mass</div>
              <div className="mt-0.5 font-semibold">1,040 kg</div>
            </div>
            <div className="border border-slate-800 bg-[#0D1420] p-3 print:border-slate-300 print:bg-white">
              <div className="text-[10px] text-slate-400 print:text-slate-600">Power Source</div>
              <div className="mt-0.5 font-semibold">MMRTG · 110 W</div>
            </div>
            <div className="border border-slate-800 bg-[#0D1420] p-3 print:border-slate-300 print:bg-white">
              <div className="text-[10px] text-slate-400 print:text-slate-600">Mobility</div>
              <div className="mt-0.5 font-semibold">6WD Rocker-Bogie</div>
            </div>
            <div className="border border-slate-800 bg-[#0D1420] p-3 print:border-slate-300 print:bg-white">
              <div className="text-[10px] text-slate-400 print:text-slate-600">Descent Retro-Thrusters</div>
              <div className="mt-0.5 font-semibold">4× Hydrazine (44 kN)</div>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-slate-400 print:text-slate-700">
            Stowed cleanly beneath the ventral midship bay (or descent deck on vertical landers). On deployment,
            four landing legs unfold, four retro-thruster cones ignite through <em>Separating</em> and
            <em> Retro-Descent</em> (1,240 m → 0 m AGL), sky-crane tethers lower the chassis, and the 6-wheel
            drive transitions to surface roll-out upon <em>Touchdown</em>.
          </p>
        </section>

        {/* Section 3: Flight Simulator & Mission Economics */}
        <section className="print-page-break print-break-avoid space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-1.5 print:border-slate-300">
            <h2 className="text-lg font-semibold text-slate-100 print:text-slate-900">
              3. Flight Simulator, Targeting Reticle &amp; Fuel Cost Comparison
            </h2>
            <label className="no-print flex items-center gap-2 font-mono text-[11px] text-slate-400">
              <span>Warp {warpFactor.toFixed(1)}</span>
              <input
                type="range"
                min={1}
                max={9.9}
                step={0.1}
                value={warpFactor}
                onChange={(e) => setWarpFactor(Number(e.target.value))}
                className="w-24 accent-cyan-400"
              />
            </label>
          </div>
          <div className="flex items-start gap-2 text-xs text-slate-300 print:text-slate-800">
            <Crosshair className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400 print:text-slate-700" />
            <p className="leading-relaxed">
              The Flight Simulator transfer map includes an interactive <strong>HUD Guidance</strong> overlay.
              Move your pointer over the map to aim the free targeting reticle with live bearing (°) and range
              (AU/ly) readouts. Click any planet to lock the reticle, display the prograde velocity vector arrow
              tangent to the trajectory, inspect course error (°), and compare closing rate across Non-Warp and Warp runs.
            </p>
          </div>

          <table className="w-full border-collapse border border-slate-800 text-xs font-mono tabular-nums print:border-slate-300">
            <thead className="bg-slate-900/70 text-[10px] text-slate-400 print:bg-slate-100">
              <tr>
                <th className="border border-slate-800 px-3 py-2 text-left font-sans">Destination (from Earth)</th>
                <th className="border border-slate-800 px-2.5 py-2 text-right">Distance</th>
                <th className="border border-slate-800 px-2.5 py-2 text-right">Non-Warp Time</th>
                <th className="border border-slate-800 px-2.5 py-2 text-right">Non-Warp Fuel ($)</th>
                <th className="border border-slate-800 px-2.5 py-2 text-right">Warp {warpFactor.toFixed(1)} Time</th>
                <th className="border border-slate-800 px-2.5 py-2 text-right">Warp Fuel ($)</th>
              </tr>
            </thead>
            <tbody>
              {routeRows.map(({ body, comp }) => (
                <tr key={body.id} className="hover:bg-slate-900/40 print:hover:bg-transparent">
                  <td className="border border-slate-800 px-3 py-1.5 font-sans text-slate-100 print:text-slate-900">
                    {body.name}
                  </td>
                  <td className="border border-slate-800 px-2.5 py-1.5 text-right text-slate-300 print:text-slate-700">
                    {body.interstellar ? `${comp.distanceLy.toFixed(2)} ly` : `${comp.distanceAu.toFixed(2)} AU`}
                  </td>
                  <td className="border border-slate-800 px-2.5 py-1.5 text-right text-slate-300 print:text-slate-700">
                    {comp.sublightTransitLabel}
                  </td>
                  <td className="border border-slate-800 px-2.5 py-1.5 text-right text-amber-300 print:text-slate-900">
                    {formatUsd(comp.sublightFuelCostUsd)}
                  </td>
                  <td className="border border-slate-800 px-2.5 py-1.5 text-right text-cyan-300 print:text-slate-800">
                    {comp.warpTransitLabel}
                  </td>
                  <td className="border border-slate-800 px-2.5 py-1.5 text-right text-cyan-300 print:text-slate-900">
                    {formatUsd(comp.warpFuelCostUsd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="font-mono text-[10px] text-slate-500 print:text-slate-600">
            Pricing baseline: {activeVessel.propulsion.propellantType} @ ${fuelPrices.sublightUsdPerKg.toLocaleString()}/kg ·
            Warp energy @ ${fuelPrices.warpEnergyUsdPerGj}/GJ · Exotic matter @ ${fuelPrices.exoticMatterUsdPerGram.toLocaleString()}/g.
          </p>
        </section>

        {/* Section 4: Active Vessel Component & Deck Manifest */}
        <section className="print-break-avoid space-y-3">
          <h2 className="border-b border-slate-800 pb-1.5 text-lg font-semibold text-slate-100 print:border-slate-300 print:text-slate-900">
            4. {activeVessel.designation} Subsystem &amp; Deck Manifest
          </h2>
          <table className="w-full border-collapse border border-slate-800 text-xs print:border-slate-300">
            <thead className="bg-slate-900/70 font-mono text-[10px] text-slate-400 print:bg-slate-100">
              <tr>
                <th className="border border-slate-800 px-2.5 py-2 text-left">Code</th>
                <th className="border border-slate-800 px-2.5 py-2 text-left">Component</th>
                <th className="border border-slate-800 px-2.5 py-2 text-left">Subsystem</th>
                <th className="border border-slate-800 px-2.5 py-2 text-left">Material</th>
                <th className="border border-slate-800 px-2.5 py-2 text-right">Mass (kg)</th>
                <th className="border border-slate-800 px-2.5 py-2 text-right">SF</th>
              </tr>
            </thead>
            <tbody className="font-mono text-[11px] tabular-nums">
              {activeVessel.components.map((c) => (
                <tr key={c.id}>
                  <td className="border border-slate-800 px-2.5 py-1.5 text-sky-400 print:text-slate-900">{c.code}</td>
                  <td className="border border-slate-800 px-2.5 py-1.5 font-sans text-slate-100 print:text-slate-900">{c.name}</td>
                  <td className="border border-slate-800 px-2.5 py-1.5 font-sans text-slate-300 print:text-slate-700">{c.subsystem}</td>
                  <td className="border border-slate-800 px-2.5 py-1.5 font-sans text-slate-400 print:text-slate-700">{c.material}</td>
                  <td className="border border-slate-800 px-2.5 py-1.5 text-right text-slate-200 print:text-slate-900">
                    {c.massKg.toLocaleString()}
                  </td>
                  <td className="border border-slate-800 px-2.5 py-1.5 text-right text-emerald-400 print:text-slate-900">
                    {c.safetyFactor.toFixed(2)}×
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {activeVessel.decks.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
              {activeVessel.decks.map((dk) => (
                <div
                  key={dk.id}
                  className="border border-slate-800 bg-[#0D1420] p-3 print:border-slate-300 print:bg-slate-50"
                >
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="font-semibold text-slate-100 print:text-slate-900">
                      Deck {dk.index}: {dk.name}
                    </span>
                    <span className="text-slate-400 print:text-slate-600">{dk.pressureKpa} kPa</span>
                  </div>
                  <p className="mt-1 text-slate-400 print:text-slate-700">
                    {dk.role} · {dk.rooms.map((r) => r.label).join(', ')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 5: 24/7 AI Engineering Crew & Cloud Persistence */}
        <section className="print-break-avoid space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-1.5 print:border-slate-300">
            <Bot className="h-4 w-4 text-sky-400 print:text-slate-800" />
            <h2 className="text-lg font-semibold text-slate-100 print:text-slate-900">
              5. 24/7 Autonomous AI Crew &amp; Database Integration
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-300 print:text-slate-800">
            Ten specialized agents run continuously in the background (with selectable Gemini / ChatGPT / Claude
            providers) and log audits, verification evidence, saved flight plans, and preferences to Cloud Firestore
            when signed in.
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {CREW_AGENTS.map((a) => (
              <div
                key={a.name}
                className="border border-slate-800 bg-[#0D1420] p-3 print:border-slate-300 print:bg-white"
              >
                <div className="font-semibold text-slate-100 print:text-slate-900">
                  {a.name} <span className="font-normal text-slate-400 print:text-slate-600">· {a.role}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400 print:text-slate-700">{a.focus}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 6: Fleet Summary Table */}
        <section className="print-break-avoid space-y-3">
          <h2 className="border-b border-slate-800 pb-1.5 text-lg font-semibold text-slate-100 print:border-slate-300 print:text-slate-900">
            6. Complete Fleet Specification Matrix
          </h2>
          <table className="w-full border-collapse border border-slate-800 text-xs font-mono tabular-nums print:border-slate-300">
            <thead className="bg-slate-900/70 text-[10px] text-slate-400 print:bg-slate-100">
              <tr>
                <th className="border border-slate-800 px-3 py-2 text-left font-sans">Vessel</th>
                <th className="border border-slate-800 px-2.5 py-2 text-right">Length</th>
                <th className="border border-slate-800 px-2.5 py-2 text-right">Dry Mass</th>
                <th className="border border-slate-800 px-2.5 py-2 text-right">Thrust</th>
                <th className="border border-slate-800 px-2.5 py-2 text-right">Δv</th>
                <th className="border border-slate-800 px-3 py-2 text-right">Build Cost (USD)</th>
              </tr>
            </thead>
            <tbody>
              {fleet.map((v) => {
                const vc = computeBuildCostBreakdown(v, params5d);
                return (
                  <tr key={v.id}>
                    <td className="border border-slate-800 px-3 py-1.5 font-sans text-slate-100 print:text-slate-900">
                      {v.designation} {v.name}
                    </td>
                    <td className="border border-slate-800 px-2.5 py-1.5 text-right">{v.dimensionsM.length} m</td>
                    <td className="border border-slate-800 px-2.5 py-1.5 text-right">{v.mass.dryTonnes.toLocaleString()} t</td>
                    <td className="border border-slate-800 px-2.5 py-1.5 text-right">{v.propulsion.totalThrustKn.toLocaleString()} kN</td>
                    <td className="border border-slate-800 px-2.5 py-1.5 text-right">{v.propulsion.deltaVKms} km/s</td>
                    <td className="border border-slate-800 px-3 py-1.5 text-right text-emerald-300 print:text-slate-900">
                      {formatUsd(vc.totalBuildUsd)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <footer className="border-t border-slate-800 pt-4 text-center font-mono text-[10px] text-slate-500 print:border-slate-300 print:text-slate-600">
          Generated live by Aegis Yard · Print via browser dialog (&quot;Save as PDF&quot;) for archive copy · {manualTimestamp}
        </footer>
      </article>
    </div>
  );
};
