import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Flame,
  Pause,
  RotateCcw,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Bookmark,
  Crosshair,
  Trash2,
  Zap,
} from 'lucide-react';
import { Params5D, SpacecraftSpec } from '../types/spacecraft';
import {
  advanceBurnState,
  BodyId,
  BurnSimState,
  computeTransferPlan,
  createInitialBurnState,
  ORBITAL_BODIES,
} from '../utils/orbitalSim';
import {
  computeBuildCostBreakdown,
  computeMissionCostComparison,
  DEFAULT_FUEL_PRICES,
  formatUsd,
  FuelPriceConfig,
  inferPropellantPriceUsdPerKg,
} from '../utils/costEconomics';
import { DEFAULT_PARAMS_5D } from '../utils/modeling4d5d';
import {
  deleteFlightLogFromCloud,
  listFlightLogsFromCloud,
  SavedFlightLog,
  saveFlightLogToCloud,
} from '../firebase';

interface FlightSimViewProps {
  vessel: SpacecraftSpec;
  params5d?: Params5D;
  userUid?: string | null;
  onRequestSignIn?: () => void;
  onOpenViewport: () => void;
}

const CENTER = 230;

function bodyXY(mapRadius: number, angleRad: number) {
  return {
    x: CENTER + Math.cos(angleRad) * mapRadius,
    y: CENTER + Math.sin(angleRad) * mapRadius,
  };
}

function quadPoint(
  p0: { x: number; y: number },
  pc: { x: number; y: number },
  p1: { x: number; y: number },
  t: number
) {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * pc.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * pc.y + t * t * p1.y,
  };
}

function quadTangent(
  p0: { x: number; y: number },
  pc: { x: number; y: number },
  p1: { x: number; y: number },
  t: number
) {
  const dx = 2 * (1 - t) * (pc.x - p0.x) + 2 * t * (p1.x - pc.x);
  const dy = 2 * (1 - t) * (pc.y - p0.y) + 2 * t * (p1.y - pc.y);
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

function vectorHeadingDeg(dx: number, dy: number) {
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  return ((deg % 360) + 360) % 360;
}

function angleDiffDeg(a: number, b: number) {
  let d = ((b - a + 540) % 360) - 180;
  if (d < -180) d += 360;
  return d;
}

const WARP_STREAKS = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  y: 8 + ((i * 37) % 86),
  len: 28 + ((i * 19) % 72),
  phase: (i * 0.17) % 1,
}));

export const FlightSimView: React.FC<FlightSimViewProps> = ({
  vessel,
  params5d = DEFAULT_PARAMS_5D,
  userUid = null,
  onRequestSignIn,
  onOpenViewport,
}) => {
  const [fromId, setFromId] = useState<BodyId>('earth');
  const [toId, setToId] = useState<BodyId>('mars');
  const [propMode, setPropMode] = useState<'sublight' | 'warp' | 'compare'>('compare');
  const [warpFactor, setWarpFactor] = useState<number>(4.5);
  const [throttle, setThrottle] = useState<number>(0.85);
  const [timeWarp, setTimeWarp] = useState<1 | 10 | 100>(10);

  const [fuelPrices, setFuelPrices] = useState<FuelPriceConfig>(() => ({
    ...DEFAULT_FUEL_PRICES,
    sublightUsdPerKg: inferPropellantPriceUsdPerKg(vessel.propulsion.propellantType),
  }));

  const [burn, setBurn] = useState<BurnSimState>(() => createInitialBurnState(vessel));
  const [warpProgress, setWarpProgress] = useState(0); // 0..1
  const [warpRunning, setWarpRunning] = useState(false);
  const [warpTick, setWarpTick] = useState(0);

  const [savedLogs, setSavedLogs] = useState<SavedFlightLog[]>([]);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [hudGuidance, setHudGuidance] = useState(true);
  const [reticlePos, setReticlePos] = useState<{ x: number; y: number } | null>(null);
  const mapSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    setFuelPrices((prev) => ({
      ...prev,
      sublightUsdPerKg: inferPropellantPriceUsdPerKg(vessel.propulsion.propellantType),
    }));
  }, [vessel.id, vessel.propulsion.propellantType]);

  useEffect(() => {
    if (!userUid) {
      setSavedLogs([]);
      return;
    }
    void listFlightLogsFromCloud()
      .then(setSavedLogs)
      .catch(() => setSavedLogs([]));
  }, [userUid]);

  const plan = useMemo(() => computeTransferPlan(vessel, fromId, toId), [vessel, fromId, toId]);
  const buildCost = useMemo(() => computeBuildCostBreakdown(vessel, params5d), [vessel, params5d]);
  const costComp = useMemo(
    () => computeMissionCostComparison(vessel, fromId, toId, warpFactor, params5d, fuelPrices),
    [vessel, fromId, toId, warpFactor, params5d, fuelPrices]
  );

  const throttleRef = useRef(throttle);
  const timeWarpRef = useRef(timeWarp);
  const planRef = useRef(plan);
  const vesselRef = useRef(vessel);
  throttleRef.current = throttle;
  timeWarpRef.current = timeWarp;
  planRef.current = plan;
  vesselRef.current = vessel;

  // Reset simulations when vessel or route changes
  useEffect(() => {
    setBurn(createInitialBurnState(vessel));
    setWarpProgress(0);
    setWarpRunning(false);
  }, [
    vessel.id,
    fromId,
    toId,
    vessel.mass.propellantTonnes,
    vessel.mass.dryTonnes,
    vessel.propulsion.ispSec,
    vessel.propulsion.totalThrustKn,
  ]);

  // Sublight live integration loop
  useEffect(() => {
    if (burn.phase !== 'burning' && burn.phase !== 'coasting') return;
    let last = performance.now();
    let raf = 0;
    const step = () => {
      const now = performance.now();
      const rawDt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const dtSim = rawDt * timeWarpRef.current;
      setBurn((prev) =>
        advanceBurnState(prev, vesselRef.current, planRef.current, throttleRef.current, dtSim)
      );
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [burn.phase]);

  // Warp transit live simulation loop
  useEffect(() => {
    if (!warpRunning) return;
    let last = performance.now();
    let raf = 0;
    const speedFactor = 0.08 + (warpFactor / 9.9) * 0.22;
    const step = () => {
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      setWarpTick((t) => t + dt * (1.2 + warpFactor * 0.45));
      setWarpProgress((prev) => {
        const next = prev + dt * speedFactor;
        if (next >= 1) {
          setWarpRunning(false);
          return 1;
        }
        return next;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [warpRunning, warpFactor]);

  const activeIsWarp = propMode === 'warp';
  const showWarpVisual = propMode === 'warp' || (propMode === 'compare' && warpRunning);

  const handlePrimaryStart = () => {
    if (activeIsWarp || propMode === 'compare') {
      if (activeIsWarp) {
        if (warpProgress >= 1) setWarpProgress(0);
        setWarpRunning(true);
        return;
      }
      // Compare mode triggers both so user watches side-by-side progress live
      if (warpProgress >= 1) setWarpProgress(0);
      setWarpRunning(true);
      setBurn((prev) =>
        prev.phase === 'arrived' || prev.phase === 'depleted'
          ? { ...createInitialBurnState(vessel), phase: 'burning' }
          : { ...prev, phase: 'burning' }
      );
      return;
    }
    setBurn((prev) =>
      prev.phase === 'arrived' || prev.phase === 'depleted'
        ? { ...createInitialBurnState(vessel), phase: 'burning' }
        : { ...prev, phase: 'burning' }
    );
  };

  const handleStop = () => {
    setWarpRunning(false);
    setBurn((prev) =>
      prev.phase === 'burning' ? { ...prev, phase: 'coasting', accelG: 0, thrustKn: 0 } : prev
    );
  };

  const handleReset = () => {
    setWarpRunning(false);
    setWarpProgress(0);
    setBurn(createInitialBurnState(vessel));
  };

  const handleSaveRun = async () => {
    setSaveMessage(null);
    if (!userUid) {
      if (onRequestSignIn) onRequestSignIn();
      else setSaveMessage('Sign in to save flight logs to cloud database.');
      return;
    }
    const modeToSave: 'sublight' | 'warp' = propMode === 'sublight' ? 'sublight' : 'warp';
    const fuelUsd = modeToSave === 'warp' ? costComp.warpFuelCostUsd : costComp.sublightFuelCostUsd;
    const transitLbl = modeToSave === 'warp' ? costComp.warpTransitLabel : costComp.sublightTransitLabel;
    const created = await saveFlightLogToCloud({
      vesselId: vessel.id,
      vesselLabel: `${vessel.designation} ${vessel.name}`,
      fromId,
      toId,
      propulsionMode: modeToSave,
      warpFactor: modeToSave === 'warp' ? warpFactor : 0,
      transitLabel: transitLbl,
      fuelCostUsd: fuelUsd,
      buildCostUsd: costComp.buildCostUsd,
      totalMissionUsd: costComp.buildCostUsd + fuelUsd,
      feasible: modeToSave === 'warp' ? true : costComp.sublightFeasible,
      notes:
        modeToSave === 'warp'
          ? `Warp ${warpFactor.toFixed(1)} (${Math.round(costComp.speedMultipleC).toLocaleString()}c)`
          : `Sublight Δv ${costComp.sublightRequiredDvKms.toFixed(1)} km/s`,
    });
    if (created) {
      setSavedLogs((prev) => [created, ...prev].slice(0, 25));
      setSaveMessage('Saved to cloud database.');
      window.setTimeout(() => setSaveMessage(null), 2600);
    }
  };

  const handleDeleteLog = async (id: string) => {
    await deleteFlightLogFromCloud(id);
    setSavedLogs((prev) => prev.filter((l) => l.id !== id));
  };

  const p0 = bodyXY(plan.from.mapRadius, plan.from.angleRad);
  const p1 = bodyXY(plan.to.mapRadius, plan.to.angleRad);
  const midX = (p0.x + p1.x) * 0.5;
  const midY = (p0.y + p1.y) * 0.5;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dist = Math.hypot(dx, dy) || 1;
  const arcOffset = Math.min(78, dist * 0.36);
  const pc = {
    x: midX - (dy / dist) * arcOffset,
    y: midY + (dx / dist) * arcOffset,
  };

  const sublightShipPos = quadPoint(p0, pc, p1, burn.routeProgress);
  const warpShipPos = {
    x: p0.x + (p1.x - p0.x) * warpProgress,
    y: p0.y + (p1.y - p0.y) * warpProgress,
  };

  // Live Velocity Vector Guidance & Interactive Targeting Reticle Math
  const activeShipPos = propMode === 'warp' ? warpShipPos : sublightShipPos;
  const sublightTan = quadTangent(p0, pc, p1, Math.min(0.995, burn.routeProgress));
  const warpLen = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
  const warpTan = { x: (p1.x - p0.x) / warpLen, y: (p1.y - p0.y) / warpLen };
  const activeVelVec = propMode === 'warp' ? warpTan : sublightTan;

  const targetAim = reticlePos ?? p1;
  const aimDx = targetAim.x - activeShipPos.x;
  const aimDy = targetAim.y - activeShipPos.y;
  const aimPxDist = Math.hypot(aimDx, aimDy) || 1;
  const targetBearingDeg = vectorHeadingDeg(p1.x - activeShipPos.x, p1.y - activeShipPos.y);
  const headingDeg = vectorHeadingDeg(activeVelVec.x, activeVelVec.y);
  const courseErrorDeg = angleDiffDeg(headingDeg, targetBearingDeg);
  const aimBearingDeg = vectorHeadingDeg(aimDx, aimDy);
  const aimScaleRatio = aimPxDist / Math.max(warpLen, 1);
  const aimDistAu = costComp.distanceAu * aimScaleRatio;
  const aimDistLabel =
    costComp.distanceAu >= 1000
      ? `${(costComp.distanceLy * aimScaleRatio).toFixed(2)} ly`
      : `${aimDistAu.toFixed(2)} AU`;
  const closingRateKms =
    propMode === 'warp'
      ? Math.round(costComp.speedMultipleC * 299792)
      : Math.max(0, Math.round(burn.velocityKms * Math.cos((courseErrorDeg * Math.PI) / 180)));

  const handleMapPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!hudGuidance || !mapSvgRef.current) return;
    const rect = mapSvgRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(12, Math.min(448, ((e.clientX - rect.left) / rect.width) * 460));
    const y = Math.max(12, Math.min(448, ((e.clientY - rect.top) / rect.height) * 460));
    setReticlePos({ x, y });
  };

  const handleMapPointerLeave = () => {
    setReticlePos(null);
  };

  const fuelPct =
    vessel.mass.propellantTonnes > 0
      ? Math.max(0, Math.min(100, (burn.remainingPropTonnes / vessel.mass.propellantTonnes) * 100))
      : 0;
  const liveSublightFuelSpentUsd = burn.burnedPropTonnes * 1000 * fuelPrices.sublightUsdPerKg;
  const liveWarpFuelSpentUsd = warpProgress * costComp.warpFuelCostUsd;
  const isBurning = burn.phase === 'burning' && throttle > 0.01;
  const isRunningAny = burn.phase === 'burning' || warpRunning;

  return (
    <div className="h-full overflow-y-auto bg-[#080C12] px-6 py-5">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Header Bar */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="font-mono text-xs text-sky-400">
              Orbital &amp; Warp Flight Simulator · USD Mission Economics
            </p>
            <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-100">
              {vessel.designation} {vessel.name} — {plan.from.short} to {plan.to.short}
            </h1>
            <p className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
              Build {formatUsd(buildCost.totalBuildUsd)} · Isp {vessel.propulsion.ispSec} s · Thrust{' '}
              {vessel.propulsion.totalThrustKn.toLocaleString()} kN · {vessel.propulsion.propellantType}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex border border-slate-700 bg-slate-900 p-0.5 text-xs">
              {(
                [
                  { id: 'sublight', label: 'Non-Warp' },
                  { id: 'warp', label: 'Warp Speed' },
                  { id: 'compare', label: 'Compare Both' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => setPropMode(m.id)}
                  className={`px-3 py-1 font-medium whitespace-nowrap transition-colors ${
                    propMode === m.id
                      ? m.id === 'warp'
                        ? 'bg-cyan-400 text-slate-950'
                        : 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              onClick={handleSaveRun}
              className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Bookmark className="h-3.5 w-3.5 text-sky-400" />
              Save Run
            </button>
            <button
              onClick={onOpenViewport}
              className="border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              Inspect 3D
            </button>
          </div>
        </div>

        {saveMessage && (
          <div className="border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 font-mono text-xs text-emerald-300">
            {saveMessage}
          </div>
        )}

        {/* Headline USD Build + Fuel Cost Strip */}
        <section className="grid grid-cols-2 gap-px bg-slate-800 border border-slate-800 sm:grid-cols-3 lg:grid-cols-5 font-mono tabular-nums">
          <div className="bg-[#0D1420] p-4">
            <div className="text-[10px] text-slate-400">Ship Build Cost (USD)</div>
            <div className="mt-1 text-xl font-semibold text-slate-100">
              {formatUsd(buildCost.totalBuildUsd)}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              Hull {formatUsd(buildCost.hullAndSystemsUsd)} · Launch {formatUsd(buildCost.launchUsd)}
            </div>
          </div>

          <div className="bg-[#0D1420] p-4">
            <div className="text-[10px] text-slate-400">Non-Warp Fuel Cost</div>
            <div className="mt-1 text-xl font-semibold text-amber-300">
              {formatUsd(costComp.sublightFuelCostUsd)}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              {costComp.sublightFuelTonnes >= 1000
                ? `${Math.round(costComp.sublightFuelTonnes).toLocaleString()} t`
                : `${costComp.sublightFuelTonnes.toFixed(1)} t`}{' '}
              @ ${fuelPrices.sublightUsdPerKg.toLocaleString()}/kg
            </div>
          </div>

          <div className="bg-[#0D1420] p-4">
            <div className="text-[10px] text-cyan-400">
              Warp {warpFactor.toFixed(1)} Fuel Cost
            </div>
            <div className="mt-1 text-xl font-semibold text-cyan-300">
              {formatUsd(costComp.warpFuelCostUsd)}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              {Math.round(costComp.warpEnergyGj).toLocaleString()} GJ · {costComp.warpExoticGrams.toFixed(2)} g exotic
            </div>
          </div>

          <div className="bg-[#0D1420] p-4">
            <div className="text-[10px] text-slate-400">Transit (Non-Warp vs Warp)</div>
            <div className="mt-1 text-lg font-semibold text-slate-100">
              {costComp.sublightTransitLabel}
              <span className="mx-1.5 text-slate-600">→</span>
              <span className="text-cyan-300">{costComp.warpTransitLabel}</span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              Warp {warpFactor.toFixed(1)} = {Math.round(costComp.speedMultipleC).toLocaleString()}× c
            </div>
          </div>

          <div className="bg-[#0D1420] p-4">
            <div className="text-[10px] text-slate-400">Total Mission (Build + Fuel)</div>
            <div className="mt-1 text-xl font-semibold text-emerald-300">
              {formatUsd(
                propMode === 'sublight'
                  ? costComp.sublightTotalMissionUsd
                  : costComp.warpTotalMissionUsd
              )}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              {propMode === 'sublight' ? 'Sublight mission total' : 'Warp mission total'}
            </div>
          </div>
        </section>

        {/* Main Split Console */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
          {/* Left Column: Route, Schematic, Controls & Fuel Price Knobs */}
          <section className="lg:col-span-5 flex flex-col gap-4">
            {/* Route Selector */}
            <div className="border border-slate-800 bg-[#0D1420] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h2 className="font-semibold text-slate-100">Flight Leg &amp; Warp Target</h2>
                <span
                  className={`font-mono text-[11px] flex items-center gap-1 ${
                    propMode === 'warp' || plan.feasible ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {propMode === 'warp' || plan.feasible ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  )}
                  {propMode === 'warp'
                    ? 'Warp bubble ready'
                    : plan.feasible
                    ? `Sublight +${plan.marginKms.toFixed(1)} km/s`
                    : `Needs Warp / refueling`}
                </span>
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <label className="space-y-1">
                  <span className="font-mono text-[10px] text-slate-400">Origin</span>
                  <select
                    value={fromId}
                    onChange={(e) => setFromId(e.target.value as BodyId)}
                    className="w-full border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
                  >
                    {ORBITAL_BODIES.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>
                <ArrowRight className="mb-2 h-4 w-4 text-slate-500" />
                <label className="space-y-1">
                  <span className="font-mono text-[10px] text-slate-400">Destination</span>
                  <select
                    value={toId}
                    onChange={(e) => setToId(e.target.value as BodyId)}
                    className="w-full border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
                  >
                    {ORBITAL_BODIES.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} {b.interstellar ? '(4.24 ly)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Warp Factor Slider */}
              <div className="space-y-1 pt-1">
                <div className="flex justify-between font-mono text-[11px]">
                  <span className="text-cyan-400 flex items-center gap-1">
                    <Zap className="h-3 w-3" /> Warp Factor
                  </span>
                  <span className="tabular-nums text-cyan-300">
                    Warp {warpFactor.toFixed(1)} · {Math.round(costComp.speedMultipleC).toLocaleString()}× c
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={9.9}
                  step={0.1}
                  value={warpFactor}
                  onChange={(e) => setWarpFactor(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </div>
            </div>

            {/* Live Reactive Propulsion / Warp Bubble Schematic */}
            <div className="border border-slate-800 bg-[#070B12] p-4">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-2">
                <span>
                  {showWarpVisual ? 'Live Warp Bubble Field' : 'Live Sublight Propulsion Plume'}
                </span>
                <span className="tabular-nums text-cyan-300">
                  {warpRunning
                    ? `WARP ${warpFactor.toFixed(1)} · ${(warpProgress * 100).toFixed(0)}%`
                    : isBurning
                    ? `${Math.round(throttle * 100)}% SUBLIGHT`
                    : 'Standby'}
                </span>
              </div>
              <svg viewBox="0 0 380 96" className="w-full h-24 overflow-hidden">
                <defs>
                  <linearGradient id="plumeGrad" x1="100%" y1="0%" x2="0%" y2="0%">
                    <stop offset="0%" stopColor={vessel.accentHex || '#22d3ee'} stopOpacity="0.95" />
                    <stop offset="55%" stopColor="#38bdf8" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0" />
                  </linearGradient>
                  <radialGradient id="warpShell" cx="50%" cy="50%" r="50%">
                    <stop offset="40%" stopColor="#22d3ee" stopOpacity="0.04" />
                    <stop offset="82%" stopColor="#22d3ee" stopOpacity="0.32" />
                    <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.55" />
                  </radialGradient>
                </defs>

                {/* Animated star-streaks in Warp mode */}
                {showWarpVisual &&
                  WARP_STREAKS.map((s) => {
                    const x = 380 - (((warpTick * 180 + s.phase * 460) % 460) - 40);
                    return (
                      <line
                        key={s.id}
                        x1={x}
                        y1={s.y}
                        x2={x + s.len * (0.6 + warpFactor * 0.14)}
                        y2={s.y}
                        stroke={s.id % 3 === 0 ? '#a78bfa' : '#67e8f9'}
                        strokeWidth={s.id % 4 === 0 ? 1.6 : 1}
                        opacity={0.45}
                      />
                    );
                  })}

                <line x1="10" y1="48" x2="370" y2="48" stroke="#1e293b" strokeDasharray="3 5" strokeWidth="1" />

                {/* Sublight plasma exhaust plume */}
                {isBurning && (
                  <g>
                    <polygon
                      points={`148,36 ${148 - (38 + throttle * 112)},48 148,60`}
                      fill="url(#plumeGrad)"
                    />
                    <polygon
                      points={`148,42 ${148 - (22 + throttle * 64)},48 148,54`}
                      fill="#e0f2fe"
                      opacity={0.7 + throttle * 0.25}
                    />
                  </g>
                )}

                {/* Alcubierre Warp Bubble Rings */}
                {showWarpVisual && (
                  <g>
                    <ellipse
                      cx="218"
                      cy="48"
                      rx="112"
                      ry="34"
                      fill="url(#warpShell)"
                      stroke="#22d3ee"
                      strokeWidth="1.2"
                      opacity={warpRunning ? 0.95 : 0.55}
                    />
                    <ellipse
                      cx="218"
                      cy="48"
                      rx="126"
                      ry="39"
                      fill="none"
                      stroke="#8b5cf6"
                      strokeWidth="1"
                      strokeDasharray="6 5"
                      opacity={warpRunning ? 0.85 : 0.35}
                    />
                  </g>
                )}

                {/* Vessel Hull Silhouette */}
                <g transform="translate(148, 48)">
                  <polygon points="0,-12 16,-9 16,9 0,12" fill="#334155" stroke="#64748b" strokeWidth="1" />
                  <rect x="0" y="-13" width="4" height="26" fill={isBurning || warpRunning ? '#67e8f9' : '#475569'} />
                  <polygon
                    points="16,-14 112,-14 140,-9 152,-3 152,3 140,9 112,14 16,14"
                    fill="#1e293b"
                    stroke="#94a3b8"
                    strokeWidth="1.2"
                  />
                  <line x1="40" y1="-14" x2="40" y2="14" stroke="#475569" strokeWidth="2" />
                  <line x1="70" y1="-14" x2="70" y2="14" stroke="#475569" strokeWidth="2" />
                  <line x1="100" y1="-14" x2="100" y2="14" stroke="#475569" strokeWidth="2" />
                  <rect
                    x="44"
                    y="-3"
                    width="50"
                    height="6"
                    fill={vessel.accentHex || '#22d3ee'}
                    opacity={isBurning || warpRunning ? 0.95 : 0.45}
                  />
                  <rect x="124" y="-5" width="10" height="4" fill="#38bdf8" />
                </g>
              </svg>
            </div>

            {/* Burn & Fuel Cost Live Deck */}
            <div className="border border-slate-800 bg-[#0D1420] p-4 space-y-3.5 text-xs flex-1 flex flex-col justify-between">
              <div className="space-y-3">
                {propMode !== 'warp' && (
                  <label className="block space-y-1 font-mono text-[11px]">
                    <div className="flex justify-between text-slate-300">
                      <span>Sublight Engine Throttle</span>
                      <span className="tabular-nums text-sky-300">{Math.round(throttle * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={throttle}
                      onChange={(e) => setThrottle(Number(e.target.value))}
                      className="w-full accent-sky-400"
                    />
                  </label>
                )}

                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-slate-400">Sim Speed</span>
                  <div className="flex border border-slate-700 bg-slate-950">
                    {([1, 10, 100] as const).map((w) => (
                      <button
                        key={w}
                        onClick={() => setTimeWarp(w)}
                        className={`px-2.5 py-1 transition-colors ${
                          timeWarp === w ? 'bg-sky-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {w}×
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Sublight Fuel Meter */}
                {propMode !== 'warp' && (
                  <div className="space-y-1">
                    <div className="flex justify-between font-mono text-[10px] tabular-nums">
                      <span className="text-slate-400">Sublight Fuel Remaining</span>
                      <span className={fuelPct < 15 ? 'text-rose-400' : 'text-emerald-300'}>
                        {burn.remainingPropTonnes.toFixed(1)} t · Spent {formatUsd(liveSublightFuelSpentUsd)}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-900 border border-slate-800 overflow-hidden">
                      <div
                        className="h-full transition-all duration-100"
                        style={{
                          width: `${fuelPct}%`,
                          backgroundColor: fuelPct < 15 ? '#f43f5e' : fuelPct < 35 ? '#f59e0b' : '#10b981',
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Live Warp Progress & Cost Meter */}
                {propMode !== 'sublight' && (
                  <div className="space-y-1">
                    <div className="flex justify-between font-mono text-[10px] tabular-nums">
                      <span className="text-cyan-400">Warp Transit Progress</span>
                      <span className="text-cyan-300">
                        {Math.round(warpProgress * 100)}% · Spent {formatUsd(liveWarpFuelSpentUsd)}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-900 border border-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-cyan-400 transition-all duration-100"
                        style={{ width: `${warpProgress * 100}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Editable Fuel Unit Prices */}
                <div className="grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-3 font-mono text-[10px]">
                  <label className="space-y-1">
                    <span className="text-slate-500">Fuel $/kg</span>
                    <input
                      type="number"
                      min={1}
                      max={50000}
                      value={fuelPrices.sublightUsdPerKg}
                      onChange={(e) =>
                        setFuelPrices((p) => ({
                          ...p,
                          sublightUsdPerKg: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-full border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100 tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500">Warp $/GJ</span>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={fuelPrices.warpEnergyUsdPerGj}
                      onChange={(e) =>
                        setFuelPrices((p) => ({
                          ...p,
                          warpEnergyUsdPerGj: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-full border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100 tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500">Exotic $/g</span>
                    <input
                      type="number"
                      min={100}
                      max={10000000}
                      value={fuelPrices.exoticMatterUsdPerGram}
                      onChange={(e) =>
                        setFuelPrices((p) => ({
                          ...p,
                          exoticMatterUsdPerGram: Math.max(100, Number(e.target.value) || 100),
                        }))
                      }
                      className="w-full border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100 tabular-nums"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2">
                {!isRunningAny ? (
                  <button
                    onClick={handlePrimaryStart}
                    className={`col-span-2 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-950 whitespace-nowrap ${
                      activeIsWarp ? 'bg-cyan-400 hover:bg-cyan-300' : 'bg-sky-500 hover:bg-sky-400'
                    }`}
                  >
                    {activeIsWarp ? <Zap className="h-3.5 w-3.5" /> : <Flame className="h-3.5 w-3.5" />}
                    {activeIsWarp
                      ? warpProgress >= 1
                        ? 'Re-Run Warp'
                        : 'Engage Warp Jump'
                      : propMode === 'compare'
                      ? 'Run Dual Sim'
                      : 'Fire Main Burn'}
                  </button>
                ) : (
                  <button
                    onClick={handleStop}
                    className="col-span-2 flex items-center justify-center gap-1.5 bg-amber-500 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    Hold / Coast
                  </button>
                )}
                <button
                  onClick={handleReset}
                  className="flex items-center justify-center gap-1 border border-slate-700 bg-slate-900 py-2 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            </div>
          </section>

          {/* Right Column: Interactive Solar System + Interstellar Transfer Map */}
          <section className="lg:col-span-7 border border-slate-800 bg-[#070B12] p-5 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Solar System &amp; Interstellar Transfer Map
                </h2>
                <p className="text-[11px] text-slate-400">
                  Dashed arc = Sublight Hohmann path · Direct line = Warp geodesic corridor.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => setHudGuidance((v) => !v)}
                  className={`flex items-center gap-1 border px-2 py-1 font-mono text-[10px] transition-colors whitespace-nowrap ${
                    hudGuidance
                      ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                  title="Toggle interactive targeting reticle and velocity vector HUD"
                >
                  <Crosshair className="h-3 w-3" />
                  HUD Guidance
                </button>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {costComp.distanceAu >= 1000
                    ? `${costComp.distanceLy.toFixed(2)} ly`
                    : `${costComp.distanceAu.toFixed(2)} AU`}
                </span>
              </div>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center min-h-[410px] gap-2">
              <svg
                ref={mapSvgRef}
                viewBox="0 0 460 460"
                onPointerMove={handleMapPointerMove}
                onPointerLeave={handleMapPointerLeave}
                className={`w-full max-w-[490px] h-auto select-none ${hudGuidance ? 'cursor-crosshair' : ''}`}
              >
                <defs>
                  <marker
                    id="vel-arrow-cyan"
                    viewBox="0 0 10 10"
                    refX="7"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#22d3ee" />
                  </marker>
                  <marker
                    id="vel-arrow-amber"
                    viewBox="0 0 10 10"
                    refX="7"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#fbbf24" />
                  </marker>
                </defs>
                <line x1="16" y1={CENTER} x2="444" y2={CENTER} stroke="#111a28" strokeWidth="1" />
                <line x1={CENTER} y1="16" x2={CENTER} y2="444" stroke="#111a28" strokeWidth="1" />

                <circle cx={CENTER} cy={CENTER} r="20" fill="#f59e0b" opacity="0.18" />
                <circle cx={CENTER} cy={CENTER} r="10" fill="#fbbf24" />
                <text x={CENTER} y={CENTER + 22} textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontFamily="monospace">
                  SOL
                </text>

                {ORBITAL_BODIES.map((b) => (
                  <circle
                    key={`ring-${b.id}`}
                    cx={CENTER}
                    cy={CENTER}
                    r={b.mapRadius}
                    fill="none"
                    stroke={
                      b.interstellar
                        ? '#4c1d3d'
                        : b.id === fromId || b.id === toId
                        ? '#334155'
                        : '#131d2c'
                    }
                    strokeWidth={b.id === fromId || b.id === toId ? 1.2 : 0.8}
                    strokeDasharray={b.interstellar ? '4 6' : b.id === 'ceres' ? '2 4' : undefined}
                  />
                ))}

                {/* Sublight Hohmann Arc */}
                {propMode !== 'warp' && (
                  <>
                    <path
                      d={`M ${p0.x} ${p0.y} Q ${pc.x} ${pc.y} ${p1.x} ${p1.y}`}
                      fill="none"
                      stroke={plan.feasible ? '#38bdf8' : '#f59e0b'}
                      strokeWidth="1.6"
                      strokeDasharray="5 4"
                      opacity="0.65"
                    />
                    {burn.routeProgress > 0.01 && (
                      <path
                        d={`M ${p0.x} ${p0.y} Q ${pc.x} ${pc.y} ${p1.x} ${p1.y}`}
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth="2.4"
                        pathLength={100}
                        strokeDasharray={`${burn.routeProgress * 100} 100`}
                      />
                    )}
                  </>
                )}

                {/* Direct Warp Corridor Line */}
                {propMode !== 'sublight' && (
                  <>
                    <line
                      x1={p0.x}
                      y1={p0.y}
                      x2={p1.x}
                      y2={p1.y}
                      stroke="#22d3ee"
                      strokeWidth="1.4"
                      strokeDasharray="2 3"
                      opacity="0.65"
                    />
                    {warpProgress > 0.01 && (
                      <line
                        x1={p0.x}
                        y1={p0.y}
                        x2={warpShipPos.x}
                        y2={warpShipPos.y}
                        stroke="#67e8f9"
                        strokeWidth="2.8"
                      />
                    )}
                  </>
                )}

                {ORBITAL_BODIES.map((b) => {
                  const pt = bodyXY(b.mapRadius, b.angleRad);
                  const isFrom = b.id === fromId;
                  const isTo = b.id === toId;
                  return (
                    <g
                      key={b.id}
                      onClick={() => {
                        if (b.id !== fromId) setToId(b.id);
                      }}
                      className="cursor-pointer"
                    >
                      {(isFrom || isTo) && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={b.radiusPx + 5.5}
                          fill="none"
                          stroke={isFrom ? '#10b981' : '#22d3ee'}
                          strokeWidth="1.4"
                        />
                      )}
                      {b.id === 'saturn' && (
                        <ellipse
                          cx={pt.x}
                          cy={pt.y}
                          rx="12"
                          ry="3.5"
                          transform={`rotate(-18 ${pt.x} ${pt.y})`}
                          fill="none"
                          stroke="#ca8a04"
                          strokeWidth="1.2"
                        />
                      )}
                      <circle cx={pt.x} cy={pt.y} r={b.radiusPx} fill={b.color} />
                      <text
                        x={pt.x}
                        y={pt.y - b.radiusPx - 5}
                        textAnchor="middle"
                        fill={isFrom || isTo ? '#f8fafc' : '#94a3b8'}
                        fontSize="9"
                        fontFamily="monospace"
                        fontWeight={isFrom || isTo ? 600 : 400}
                      >
                        {b.short}
                      </text>
                    </g>
                  );
                })}

                {/* Sublight Ship Marker */}
                {propMode !== 'warp' && (
                  <g transform={`translate(${sublightShipPos.x}, ${sublightShipPos.y})`}>
                    <circle r="4" fill="#fbbf24" stroke="#080C12" strokeWidth="1.2" />
                  </g>
                )}

                {/* Warp Ship Marker */}
                {propMode !== 'sublight' && (
                  <g transform={`translate(${warpShipPos.x}, ${warpShipPos.y})`}>
                    <circle r={warpRunning ? 9 : 5.5} fill="#22d3ee" opacity="0.22" />
                    <circle r="3.6" fill="#ecfeff" stroke="#22d3ee" strokeWidth="1.6" />
                  </g>
                )}

                {/* Interactive Targeting Reticle & Velocity Vector Guidance Overlay */}
                {hudGuidance && (
                  <g className="pointer-events-none">
                    {/* Dashed intercept guidance line from ship to locked destination */}
                    <line
                      x1={activeShipPos.x}
                      y1={activeShipPos.y}
                      x2={p1.x}
                      y2={p1.y}
                      stroke="#38bdf8"
                      strokeWidth="0.9"
                      strokeDasharray="3 4"
                      opacity="0.45"
                    />

                    {/* Prograde Velocity Vector Arrow */}
                    <line
                      x1={activeShipPos.x}
                      y1={activeShipPos.y}
                      x2={activeShipPos.x + activeVelVec.x * 46}
                      y2={activeShipPos.y + activeVelVec.y * 46}
                      stroke={propMode === 'warp' ? '#22d3ee' : '#fbbf24'}
                      strokeWidth="2"
                      markerEnd={propMode === 'warp' ? 'url(#vel-arrow-cyan)' : 'url(#vel-arrow-amber)'}
                    />
                    <text
                      x={activeShipPos.x + activeVelVec.x * 52}
                      y={activeShipPos.y + activeVelVec.y * 52}
                      textAnchor="middle"
                      fill={propMode === 'warp' ? '#67e8f9' : '#fde68a'}
                      fontSize="8"
                      fontFamily="monospace"
                    >
                      V {Math.round(headingDeg)}°
                    </text>

                    {/* Locked Target Reticle Brackets around destination planet */}
                    <g transform={`translate(${p1.x}, ${p1.y})`}>
                      <circle r="15" fill="none" stroke="#22d3ee" strokeWidth="0.8" strokeDasharray="4 4" opacity="0.7" />
                      <path d="M -19 -8 L -19 -19 L -8 -19" fill="none" stroke="#22d3ee" strokeWidth="1.3" />
                      <path d="M 8 -19 L 19 -19 L 19 -8" fill="none" stroke="#22d3ee" strokeWidth="1.3" />
                      <path d="M -19 8 L -19 19 L -8 19" fill="none" stroke="#22d3ee" strokeWidth="1.3" />
                      <path d="M 8 19 L 19 19 L 19 8" fill="none" stroke="#22d3ee" strokeWidth="1.3" />
                      <text x="22" y="-12" fill="#67e8f9" fontSize="7.5" fontFamily="monospace">
                        TGT LOCK
                      </text>
                      <text x="22" y="-3" fill="#94a3b8" fontSize="7" fontFamily="monospace">
                        {Math.round(targetBearingDeg)}°
                      </text>
                    </g>

                    {/* Intercept Lead Diamond halfway along guidance corridor */}
                    <polygon
                      points={`${(activeShipPos.x + p1.x) * 0.5},${(activeShipPos.y + p1.y) * 0.5 - 4.5} ${(activeShipPos.x + p1.x) * 0.5 + 4.5},${(activeShipPos.y + p1.y) * 0.5} ${(activeShipPos.x + p1.x) * 0.5},${(activeShipPos.y + p1.y) * 0.5 + 4.5} ${(activeShipPos.x + p1.x) * 0.5 - 4.5},${(activeShipPos.y + p1.y) * 0.5}`}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="1"
                      opacity="0.75"
                    />

                    {/* Free Pointer Interactive Aiming Reticle */}
                    {reticlePos && (
                      <g>
                        <line
                          x1={activeShipPos.x}
                          y1={activeShipPos.y}
                          x2={reticlePos.x}
                          y2={reticlePos.y}
                          stroke="#f8fafc"
                          strokeWidth="0.75"
                          strokeDasharray="2 3"
                          opacity="0.45"
                        />
                        <g transform={`translate(${reticlePos.x}, ${reticlePos.y})`}>
                          <circle r="11" fill="none" stroke="#e2e8f0" strokeWidth="0.9" opacity="0.85" />
                          <line x1="-18" y1="0" x2="-6" y2="0" stroke="#e2e8f0" strokeWidth="0.9" />
                          <line x1="6" y1="0" x2="18" y2="0" stroke="#e2e8f0" strokeWidth="0.9" />
                          <line x1="0" y1="-18" x2="0" y2="-6" stroke="#e2e8f0" strokeWidth="0.9" />
                          <line x1="0" y1="6" x2="0" y2="18" stroke="#e2e8f0" strokeWidth="0.9" />
                          <circle r="1.5" fill="#22d3ee" />
                          <text x="14" y="14" fill="#e2e8f0" fontSize="7.5" fontFamily="monospace">
                            {Math.round(aimBearingDeg)}° · {aimDistLabel}
                          </text>
                        </g>
                      </g>
                    )}
                  </g>
                )}
              </svg>

              {/* Compact Guidance Telemetry Strip */}
              {hudGuidance && (
                <div className="w-full max-w-[490px] grid grid-cols-4 gap-2 border border-slate-800 bg-[#0A1019] px-3 py-2 font-mono text-[10px] tabular-nums">
                  <div>
                    <div className="text-[9px] text-slate-500">Heading</div>
                    <div className="text-slate-100">{headingDeg.toFixed(1)}°</div>
                  </div>
                  <div>
                    <div className="text-[9px] text-slate-500">Target Brg</div>
                    <div className="text-cyan-300">{targetBearingDeg.toFixed(1)}°</div>
                  </div>
                  <div>
                    <div className="text-[9px] text-slate-500">Course Err</div>
                    <div className={Math.abs(courseErrorDeg) < 8 ? 'text-emerald-400' : 'text-amber-300'}>
                      {courseErrorDeg >= 0 ? `+${courseErrorDeg.toFixed(1)}°` : `${courseErrorDeg.toFixed(1)}°`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[9px] text-slate-500">Closing Rate</div>
                    <div className="text-slate-100">
                      {closingRateKms >= 100000
                        ? `${(closingRateKms / 299792).toFixed(0)}× c`
                        : `${closingRateKms.toLocaleString()} km/s`}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Full Comparison Table: Mars & Beyond — Non-Warp vs Warp Fuel Costs */}
        <section className="overflow-x-auto border border-slate-800 bg-[#0D1420]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Mars &amp; Beyond Cost Comparison (from {plan.from.name})
              </h2>
              <p className="text-[11px] text-slate-400">
                Build cost ({formatUsd(buildCost.totalBuildUsd)}) is fixed across legs; click any row to plot.
              </p>
            </div>
            <span className="font-mono text-[11px] text-cyan-300 tabular-nums">
              Warp {warpFactor.toFixed(1)} ({Math.round(costComp.speedMultipleC).toLocaleString()}× c)
            </span>
          </div>
          <table className="w-full min-w-[820px] border-collapse text-left text-xs tabular-nums">
            <thead className="border-b border-slate-800 bg-slate-900/60 font-mono text-[10px] text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Destination</th>
                <th className="px-3 py-2.5 font-medium text-right">Distance</th>
                <th className="px-3 py-2.5 font-medium text-right">Non-Warp Time</th>
                <th className="px-3 py-2.5 font-medium text-right text-amber-300">Non-Warp Fuel ($)</th>
                <th className="px-3 py-2.5 font-medium text-right text-cyan-300">Warp Time</th>
                <th className="px-3 py-2.5 font-medium text-right text-cyan-300">Warp Fuel ($)</th>
                <th className="px-4 py-2.5 font-medium text-right">Sublight Tank</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 font-mono">
              {ORBITAL_BODIES.filter((b) => b.id !== fromId).map((b) => {
                const row = computeMissionCostComparison(
                  vessel,
                  fromId,
                  b.id,
                  warpFactor,
                  params5d,
                  fuelPrices
                );
                const selected = b.id === toId;
                return (
                  <tr
                    key={b.id}
                    onClick={() => setToId(b.id)}
                    className={`cursor-pointer transition-colors ${
                      selected ? 'bg-sky-500/10' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-sans text-slate-100">
                      {b.name}{' '}
                      <span className="ml-1.5 text-[11px] text-slate-500">{b.subtitle}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-300">
                      {b.interstellar ? `${row.distanceLy.toFixed(2)} ly` : `${row.distanceAu.toFixed(2)} AU`}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-300">{row.sublightTransitLabel}</td>
                    <td className="px-3 py-2.5 text-right text-amber-300">
                      {formatUsd(row.sublightFuelCostUsd)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-cyan-300">{row.warpTransitLabel}</td>
                    <td className="px-3 py-2.5 text-right text-cyan-300">
                      {formatUsd(row.warpFuelCostUsd)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right ${
                        row.sublightFeasible ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {row.sublightFeasible ? 'Feasible' : 'Needs Refuel / Warp'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* Cloud Saved Flight Logs */}
        <section className="border border-slate-800 bg-[#0D1420] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Saved Mission Simulations (Cloud Database)
              </h2>
              <p className="text-[11px] text-slate-400">
                {userUid
                  ? `${savedLogs.length} saved run(s) synced to your Firestore workspace.`
                  : 'Sign in with Google to archive flight runs and cost estimates to Cloud Firestore.'}
              </p>
            </div>
            {!userUid && onRequestSignIn && (
              <button
                onClick={onRequestSignIn}
                className="border border-sky-500/50 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-300 hover:bg-sky-500/20 whitespace-nowrap"
              >
                Sign in to sync
              </button>
            )}
          </div>
          {savedLogs.length === 0 ? (
            <p className="font-mono text-xs text-slate-500 py-2">
              {userUid ? 'No flight runs saved yet. Click "Save Run" above to archive this leg.' : 'Cloud archive ready after sign-in.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs font-mono tabular-nums">
                <thead className="border-b border-slate-800 text-[10px] text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Vessel</th>
                    <th className="py-2 px-3 font-medium">Leg</th>
                    <th className="py-2 px-3 font-medium">Mode</th>
                    <th className="py-2 px-3 font-medium text-right">Transit</th>
                    <th className="py-2 px-3 font-medium text-right">Fuel Cost</th>
                    <th className="py-2 px-3 font-medium text-right">Total Mission</th>
                    <th className="py-2 pl-3 font-medium text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {savedLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-800/30">
                      <td className="py-2 pr-3 font-sans text-slate-100">{log.vesselLabel}</td>
                      <td className="py-2 px-3 text-slate-300">
                        {log.fromId} → {log.toId}
                      </td>
                      <td className={`py-2 px-3 ${log.propulsionMode === 'warp' ? 'text-cyan-300' : 'text-amber-300'}`}>
                        {log.propulsionMode === 'warp' ? `Warp ${log.warpFactor.toFixed(1)}` : 'Non-Warp'}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-300">{log.transitLabel}</td>
                      <td className="py-2 px-3 text-right text-slate-200">{formatUsd(log.fuelCostUsd)}</td>
                      <td className="py-2 px-3 text-right text-emerald-300">{formatUsd(log.totalMissionUsd)}</td>
                      <td className="py-2 pl-3 text-right">
                        <button
                          onClick={() => void handleDeleteLog(log.id)}
                          className="text-slate-500 hover:text-rose-400"
                          title="Delete saved run"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
