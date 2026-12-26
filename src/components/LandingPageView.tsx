import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bot,
  Box,
  Crosshair,
  Orbit,
  Truck,
} from 'lucide-react';
import { Params5D, SpacecraftSpec, WorkspaceView } from '../types/spacecraft';
import { computeBuildCostBreakdown, formatUsd } from '../utils/costEconomics';
import { DEFAULT_PARAMS_5D } from '../utils/modeling4d5d';

import heroDrydockImg from '../assets/images/hero_aegis_drydock_1798283940048.jpg';
import roverDescentImg from '../assets/images/card_rover_descent_1798283940766.jpg';
import warpCorridorImg from '../assets/images/card_warp_corridor_1798283941217.jpg';
import aiCrewDeckImg from '../assets/images/card_ai_crew_deck_1798283940221.jpg';

interface LandingPageViewProps {
  fleet: SpacecraftSpec[];
  params5d?: Params5D;
  totalBotRuns: number;
  agentCount: number;
  onEnterView: (view: WorkspaceView, vesselId?: string) => void;
  onOpenAiCrew: (tab?: 'chat' | 'audit' | 'concept' | 'bot') => void;
  onLaunchConceptPrompt: (prompt: string) => void;
}

const SPECIALIST_ROSTER = [
  { name: 'Atlas', role: 'Chief Architect', focus: '4D critical path and fleet-wide briefs' },
  { name: 'Nova', role: 'Propulsion & Warp', focus: 'Sublight Δv and Warp 1.0–9.9 fuel budgets' },
  { name: 'Ledger', role: 'Cost & Economics', focus: 'USD build cost, launch $/kg, and reserves' },
  { name: 'Vanguard', role: 'Structural FEA', focus: 'Al-Li 2195 safety factors and bulkheads' },
  { name: 'Helios', role: 'Thermal & Power', focus: 'Radiator panels and >80% throttle cooling' },
  { name: 'Caliper', role: 'CAD & Blueprint QA', focus: 'FreeCAD, GLB scale, and docking collars' },
  { name: 'Nomad', role: 'Rover & Descent', focus: '6WD bogie, retro-thrust, and touchdown' },
  { name: 'Vector', role: 'Guidance & Nav', focus: 'Reticle lock, heading vector, and braking' },
  { name: 'Pulse', role: 'ECLSS & Crew', focus: 'Cabin pressure, closed-loop H₂O/O₂, shielding' },
  { name: 'Kelvin', role: 'Cryo & Tanks', focus: 'MLI insulation and propellant boil-off rates' },
];

export const LandingPageView: React.FC<LandingPageViewProps> = ({
  fleet,
  params5d = DEFAULT_PARAMS_5D,
  totalBotRuns,
  agentCount,
  onEnterView,
  onOpenAiCrew,
  onLaunchConceptPrompt,
}) => {
  const [brief, setBrief] = useState('');
  const [briefError, setBriefError] = useState<string | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const fleetStats = useMemo(() => {
    const costs = fleet.map((v) => computeBuildCostBreakdown(v, params5d).totalBuildUsd);
    const minCost = costs.length ? Math.min(...costs) : 0;
    const maxCost = costs.length ? Math.max(...costs) : 0;
    return {
      count: fleet.length,
      minCost,
      maxCost,
    };
  }, [fleet, params5d]);

  const handleBriefSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = brief.trim();
    if (cleaned.length < 10) {
      setBriefError('Enter a short mission brief (at least 10 characters).');
      return;
    }
    setBriefError(null);
    onLaunchConceptPrompt(cleaned);
  };

  const renderVisual = (
    key: string,
    src: string,
    alt: string,
    className: string,
    fallbackLabel: string
  ) => {
    if (imgErrors[key]) {
      return (
        <div
          className={`${className} flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-[#0d1624] to-slate-950 text-slate-400`}
        >
          <Orbit className="h-8 w-8 text-sky-400/70" />
          <span className="mt-2 font-mono text-xs">{fallbackLabel}</span>
        </div>
      );
    }
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setImgErrors((prev) => ({ ...prev, [key]: true }))}
        className={className}
      />
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-[#080C12] text-slate-100">
      {/* Hero Section — Full-width 16:9 focal anchor with measured contrast scrim */}
      <section className="relative min-h-[540px] lg:min-h-[610px] w-full overflow-hidden border-b border-slate-800/80 flex items-end">
        {renderVisual(
          'hero',
          heroDrydockImg,
          'Aegis Yard orbital spacecraft drydock hangar with titanium cruiser hull',
          'absolute inset-0 h-full w-full object-cover object-center',
          'Aegis Yard Orbital Drydock'
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#080C12] via-[#080C12]/65 to-[#080C12]/25"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#080C12]/90 via-[#080C12]/45 to-transparent"
          aria-hidden="true"
        />

        <div className="relative z-10 mx-auto w-full max-w-[1280px] px-6 pb-12 pt-28 lg:pb-16">
          <p className="text-xs font-mono text-sky-300 tracking-wide">
            Spacecraft CAD Studio · Flight Simulation · 10-Agent AI Crew
          </p>
          <h1
            className="mt-3 max-w-2xl font-display font-bold tracking-tight text-slate-50 leading-[1.06]"
            style={{ fontSize: 'clamp(2.25rem, 4.4vw, 3.85rem)', textWrap: 'balance' }}
          >
            Design, simulate, and cost deep-space vessels in one yard.
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-slate-300">
            Inspect full-scale 3D hulls with cutaway decks and deployable surface rovers, compare
            Mars and interstellar Warp vs. non-Warp fuel costs in USD, and run a 10-agent engineering
            crew around the clock.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <button
              onClick={() => onEnterView('viewport')}
              className="inline-flex items-center gap-2 bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors duration-150 hover:bg-sky-400 whitespace-nowrap"
            >
              Launch 3D Studio
              <ArrowRight className="h-4 w-4" />
            </button>
            <a
              href="?view=manual"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                  e.preventDefault();
                  onEnterView('manual');
                }
              }}
              className="inline-flex items-center gap-1.5 border border-slate-600/80 bg-[#0B111A]/80 px-4 py-2.5 text-sm font-medium text-slate-100 transition-colors duration-150 hover:border-slate-400 hover:text-white whitespace-nowrap"
            >
              <BookOpen className="h-4 w-4 text-sky-300" />
              Read Printable Manual
            </a>
          </div>
        </div>
      </section>

      {/* Full-Width Key Metrics Strip */}
      <section className="border-b border-slate-800 bg-[#0A1019]">
        <div className="mx-auto grid max-w-[1280px] grid-cols-2 divide-x divide-slate-800 sm:grid-cols-4 font-mono tabular-nums">
          <div className="px-6 py-5">
            <div className="text-[11px] text-slate-400">Active Fleet Vessels</div>
            <div className="mt-1 text-2xl font-semibold text-slate-50">{fleetStats.count}</div>
          </div>
          <div className="px-6 py-5">
            <div className="text-[11px] text-slate-400">Autonomous AI Agents</div>
            <div className="mt-1 text-2xl font-semibold text-sky-300">{agentCount}</div>
          </div>
          <div className="px-6 py-5">
            <div className="text-[11px] text-slate-400">Background Audit Runs</div>
            <div className="mt-1 text-2xl font-semibold text-slate-50">
              {totalBotRuns.toLocaleString()}
            </div>
          </div>
          <div className="px-6 py-5">
            <div className="text-[11px] text-slate-400">Vessel Build Range (USD)</div>
            <div className="mt-1 text-lg sm:text-xl font-semibold text-emerald-300 truncate">
              {formatUsd(fleetStats.minCost)} – {formatUsd(fleetStats.maxCost)}
            </div>
          </div>
        </div>
      </section>

      {/* Asymmetric Capabilities Bento Showcase */}
      <section id="capabilities" className="mx-auto max-w-[1280px] px-6 py-16 space-y-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <p className="font-mono text-xs text-sky-400">01. Integrated Engineering Stack</p>
            <h2
              className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-50"
              style={{ textWrap: 'balance' }}
            >
              Built for real physics, cost modeling, and rapid iteration.
            </h2>
          </div>
          <button
            onClick={() => onEnterView('blueprints')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap"
          >
            Inspect Blueprints
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
          {/* Primary Wide Card: Warp & Flight Simulator */}
          <article className="lg:col-span-7 flex flex-col overflow-hidden border border-slate-800 bg-[#0D1420] transition-colors duration-150 hover:border-slate-700">
            <div className="relative h-64 sm:h-72 w-full overflow-hidden">
              {renderVisual(
                'warp',
                warpCorridorImg,
                'Fusion cruiser inside gravitational warp bubble aligned with Mars and Jupiter',
                'h-full w-full object-cover object-center transition-transform duration-300 hover:scale-[1.02]',
                'Warp & Sublight Flight Simulator'
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0D1420] via-transparent to-transparent" />
            </div>
            <div className="flex flex-1 flex-col justify-between p-6">
              <div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-cyan-300">
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>01. Orbital Flight &amp; Warp Fuel Economics</span>
                </div>
                <h3 className="mt-2 text-xl font-semibold text-slate-50">
                  Plot Mars to Proxima Centauri with live targeting guidance.
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  Switch between non-Warp Hohmann burns and Warp 1.0–9.9 corridors, aim with the
                  interactive targeting reticle and prograde velocity vector HUD, and edit fuel $/kg,
                  $/GJ, and exotic matter prices live.
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-center justify-between">
                <span className="font-mono text-xs text-slate-500">10 celestial targets</span>
                <button
                  onClick={() => onEnterView('flight')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
                >
                  Open Flight Simulator
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </article>

          {/* Secondary Card: Deployable Surface Rover & Thermal Dissipation */}
          <article className="lg:col-span-5 flex flex-col overflow-hidden border border-slate-800 bg-[#0D1420] transition-colors duration-150 hover:border-slate-700">
            <div className="relative h-64 sm:h-72 w-full overflow-hidden">
              {renderVisual(
                'rover',
                roverDescentImg,
                'Six-wheeled surface rover descending beneath gold MLI retro-thruster sky-crane',
                'h-full w-full object-cover object-center transition-transform duration-300 hover:scale-[1.02]',
                'Deployable Surface Rover & Descent'
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0D1420] via-transparent to-transparent" />
            </div>
            <div className="flex flex-1 flex-col justify-between p-6">
              <div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-amber-300">
                  <Truck className="h-3.5 w-3.5" />
                  <span>02. Rover Deployment &amp; Thermal FX</span>
                </div>
                <h3 className="mt-2 text-xl font-semibold text-slate-50">
                  Animated descent stage telemetry and radiator overload pulses.
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  Deploy the ventral 6-wheeled rover with retro-thruster plumes, tether lines, and
                  touchdown readouts. Push throttle past 80% to trigger pulsating heat-dissipation
                  particles across the radiator panels.
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-center justify-between">
                <span className="font-mono text-xs text-slate-500">1,040 kg · 110 W MMRTG</span>
                <button
                  onClick={() => onEnterView('viewport')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:text-amber-200 whitespace-nowrap"
                >
                  Inspect in 3D
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </article>

          {/* Wide Lower Feature: 10-Agent Autonomous AI Crew */}
          <article className="lg:col-span-12 grid grid-cols-1 lg:grid-cols-12 overflow-hidden border border-slate-800 bg-[#0D1420]">
            <div className="lg:col-span-5 relative min-h-[260px] overflow-hidden">
              {renderVisual(
                'ai',
                aiCrewDeckImg,
                'Modern dark aerospace engineering mission control bay with spacecraft blueprints',
                'h-full w-full object-cover object-center',
                '24/7 Autonomous Engineering Crew'
              )}
            </div>
            <div className="lg:col-span-7 p-6 lg:p-8 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-emerald-300">
                  <Bot className="h-3.5 w-3.5" />
                  <span>03. Multi-Provider 24/7 AI Crew</span>
                </div>
                <h3 className="mt-2 font-display text-2xl font-bold text-slate-50">
                  Ten specialist AI agents auditing mass, warp fuel, rovers, and life support.
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  Switch seamlessly between Gemini, ChatGPT (GPT-4o / o3-mini), and Claude. Dispatch
                  a single specialist or run a full 10-agent swarm review with one-click patch
                  approval and automatic idle takeover when you step away.
                </p>

                <div
                  id="ai-crew"
                  className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-5 border-t border-slate-800/80 pt-4 text-xs"
                >
                  {SPECIALIST_ROSTER.map((ag) => (
                    <div key={ag.name}>
                      <div className="font-semibold text-slate-100">{ag.name}</div>
                      <div className="text-[11px] text-slate-500">{ag.role}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  onClick={() => onOpenAiCrew('bot')}
                  className="inline-flex items-center gap-2 bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-white whitespace-nowrap"
                >
                  Open 10-Agent Crew
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => onEnterView('planning')}
                  className="inline-flex items-center gap-1.5 border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                >
                  View 4D / 5D Cost Schedule
                </button>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* Fleet Lineup Table / Gallery */}
      <section id="fleet" className="border-t border-slate-800 bg-[#0A1019]">
        <div className="mx-auto max-w-[1280px] px-6 py-16 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-xs text-sky-400">02. Active Fleet Roster</p>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
                Select a vessel to inspect or fly.
              </h2>
            </div>
            <button
              onClick={() => onEnterView('fleet')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap"
            >
              Compare Full Matrix
              <ArrowUpRight className="h-4 w-4" />
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-800 bg-[#0D1420]">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs tabular-nums">
              <thead className="border-b border-slate-800 bg-slate-900/60 font-mono text-[10px] text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Vessel</th>
                  <th className="px-3 py-3 font-medium">Role</th>
                  <th className="px-3 py-3 font-medium text-right">Length</th>
                  <th className="px-3 py-3 font-medium text-right">Wet Mass</th>
                  <th className="px-3 py-3 font-medium text-right">Δv</th>
                  <th className="px-3 py-3 font-medium text-right">Build Cost (USD)</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 font-mono">
                {fleet.slice(0, 8).map((v) => {
                  const cost = computeBuildCostBreakdown(v, params5d).totalBuildUsd;
                  const wet = v.mass.dryTonnes + v.mass.propellantTonnes + v.mass.payloadTonnes;
                  return (
                    <tr key={v.id} className="transition-colors hover:bg-slate-800/35">
                      <td className="px-4 py-3 font-sans text-slate-100 whitespace-nowrap">
                        <span className="font-mono text-[11px] mr-2" style={{ color: v.accentHex }}>
                          {v.designation}
                        </span>
                        <span className="font-semibold">{v.name}</span>
                      </td>
                      <td className="px-3 py-3 font-sans text-slate-400 whitespace-nowrap">{v.role}</td>
                      <td className="px-3 py-3 text-right text-slate-300">{v.dimensionsM.length} m</td>
                      <td className="px-3 py-3 text-right text-slate-300">{Math.round(wet).toLocaleString()} t</td>
                      <td className="px-3 py-3 text-right text-sky-300">{v.propulsion.deltaVKms} km/s</td>
                      <td className="px-3 py-3 text-right text-emerald-300">{formatUsd(cost)}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => onEnterView('viewport', v.id)}
                          className="mr-2 font-sans text-xs font-medium text-sky-400 hover:text-sky-300"
                        >
                          3D View
                        </button>
                        <button
                          onClick={() => onEnterView('flight', v.id)}
                          className="font-sans text-xs font-medium text-slate-300 hover:text-white"
                        >
                          Simulate
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Interactive Mission Brief Quick-Launch */}
      <section className="mx-auto max-w-[1280px] px-6 py-16">
        <div className="grid grid-cols-1 gap-8 border border-slate-800 bg-[#0D1420] p-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6 space-y-2">
            <p className="font-mono text-xs text-sky-400">03. Custom Concept Generator</p>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-50">
              Start a new spacecraft from a mission brief.
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Describe your target orbit, crew size, propulsion, and endurance. Aegis Yard hands the
              brief directly to the AI Concept Architect to generate a full 3D-ready specification.
            </p>
          </div>
          <form onSubmit={handleBriefSubmit} className="lg:col-span-6 space-y-2.5">
            <textarea
              value={brief}
              onChange={(e) => {
                setBrief(e.target.value);
                if (briefError) setBriefError(null);
              }}
              rows={3}
              placeholder="Example: Heavy Europa science frigate for 18 crew with centrifuge ring, fusion drive, 28 km/s delta-v, and rover hangar."
              className="w-full resize-none border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
            />
            {briefError && <p className="text-xs text-rose-400">{briefError}</p>}
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-[11px] text-slate-500">
                Supports Gemini · ChatGPT · Claude
              </span>
              <button
                type="submit"
                className="inline-flex items-center gap-2 bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
              >
                <Box className="h-3.5 w-3.5" />
                Generate Vessel Concept
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Quiet Minimal Footer */}
      <footer className="border-t border-slate-800 bg-[#070A10]">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-6 py-8 text-xs text-slate-400">
          <div className="font-display font-semibold text-slate-200">Aegis Yard</div>
          <div className="flex flex-wrap items-center gap-5">
            <button onClick={() => onEnterView('viewport')} className="hover:text-white whitespace-nowrap">
              3D Viewport
            </button>
            <button onClick={() => onEnterView('flight')} className="hover:text-white whitespace-nowrap">
              Flight Simulator
            </button>
            <button onClick={() => onEnterView('blueprints')} className="hover:text-white whitespace-nowrap">
              Blueprints
            </button>
            <button onClick={() => onEnterView('planning')} className="hover:text-white whitespace-nowrap">
              4D / 5D Planning
            </button>
            <a
              href="?view=manual"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                  e.preventDefault();
                  onEnterView('manual');
                }
              }}
              className="hover:text-white whitespace-nowrap"
            >
              Manual PDF
            </a>
          </div>
          <div className="font-mono text-[11px] text-slate-500">
            Spacecraft CAD &amp; Simulation Studio
          </div>
        </div>
      </footer>
    </div>
  );
};
