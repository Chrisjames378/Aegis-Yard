import { SpacecraftSpec } from '../types/spacecraft';

export const G0 = 9.80665;

export type BodyId =
  | 'earth'
  | 'moon'
  | 'mars'
  | 'ceres'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'pluto'
  | 'proxima';

export interface OrbitalBody {
  id: BodyId;
  name: string;
  short: string;
  orbitAu: number;
  /** Visual radius in the SVG solar system transfer map (0..202) */
  mapRadius: number;
  /** Fixed starting phase angle on the map (radians) */
  angleRad: number;
  color: string;
  radiusPx: number;
  subtitle: string;
  escapeDvKms: number;
  interstellar?: boolean;
}

export const ORBITAL_BODIES: OrbitalBody[] = [
  {
    id: 'earth',
    name: 'Earth LEO',
    short: 'Earth',
    orbitAu: 1.0,
    mapRadius: 42,
    angleRad: -0.95,
    color: '#38bdf8',
    radiusPx: 6.5,
    subtitle: '400 km Parking Orbit',
    escapeDvKms: 3.15,
  },
  {
    id: 'moon',
    name: 'Lunar Gateway',
    short: 'Moon',
    orbitAu: 1.0026,
    mapRadius: 56,
    angleRad: -0.58,
    color: '#cbd5e1',
    radiusPx: 4,
    subtitle: 'NRHO Cislunar Hub',
    escapeDvKms: 0.9,
  },
  {
    id: 'mars',
    name: 'Mars Phobos',
    short: 'Mars',
    orbitAu: 1.524,
    mapRadius: 74,
    angleRad: 0.35,
    color: '#f97316',
    radiusPx: 5.5,
    subtitle: 'Low Mars Capture',
    escapeDvKms: 1.45,
  },
  {
    id: 'ceres',
    name: 'Ceres Belt',
    short: 'Ceres',
    orbitAu: 2.77,
    mapRadius: 96,
    angleRad: 1.85,
    color: '#94a3b8',
    radiusPx: 4.5,
    subtitle: 'Main Belt Depot',
    escapeDvKms: 0.52,
  },
  {
    id: 'jupiter',
    name: 'Jupiter Europa',
    short: 'Jupiter',
    orbitAu: 5.2,
    mapRadius: 118,
    angleRad: -2.25,
    color: '#f59e0b',
    radiusPx: 8.5,
    subtitle: 'Jovian Outer Relay',
    escapeDvKms: 5.1,
  },
  {
    id: 'saturn',
    name: 'Saturn Titan',
    short: 'Saturn',
    orbitAu: 9.58,
    mapRadius: 140,
    angleRad: -1.35,
    color: '#eab308',
    radiusPx: 7.5,
    subtitle: 'Ringed Outer Frontier',
    escapeDvKms: 4.2,
  },
  {
    id: 'uranus',
    name: 'Uranus Titania',
    short: 'Uranus',
    orbitAu: 19.2,
    mapRadius: 158,
    angleRad: 2.65,
    color: '#67e8f9',
    radiusPx: 6,
    subtitle: 'Ice Giant Outpost',
    escapeDvKms: 3.1,
  },
  {
    id: 'neptune',
    name: 'Neptune Triton',
    short: 'Neptune',
    orbitAu: 30.1,
    mapRadius: 174,
    angleRad: 1.12,
    color: '#60a5fa',
    radiusPx: 6,
    subtitle: 'Deep Outer Relay',
    escapeDvKms: 3.4,
  },
  {
    id: 'pluto',
    name: 'Pluto Kuiper',
    short: 'Pluto',
    orbitAu: 39.5,
    mapRadius: 188,
    angleRad: -0.18,
    color: '#c4b5fd',
    radiusPx: 4,
    subtitle: 'Kuiper Belt Gate',
    escapeDvKms: 1.1,
  },
  {
    id: 'proxima',
    name: 'Proxima Centauri',
    short: 'Proxima',
    orbitAu: 268770,
    mapRadius: 204,
    angleRad: -2.8,
    color: '#f43f5e',
    radiusPx: 6.5,
    subtitle: '4.24 ly Interstellar',
    escapeDvKms: 18.0,
    interstellar: true,
  },
];

export interface TransferPlan {
  from: OrbitalBody;
  to: OrbitalBody;
  /** Approximate Hohmann / fast-transit Δv budget (km/s) */
  requiredDvKms: number;
  /** Departure ejection burn portion (km/s) */
  departureDvKms: number;
  /** Arrival capture burn portion (km/s) */
  captureDvKms: number;
  /** Estimated transfer coast duration (days) */
  transitDays: number;
  /** Distance across arc (AU) */
  distanceAu: number;
  /** Vessel theoretical ideal Δv (km/s) */
  vesselDvKms: number;
  /** True if vessel can finish the full transfer leg */
  feasible: boolean;
  /** Margin (positive = surplus, negative = shortfall) in km/s */
  marginKms: number;
  /** Estimated total burn duration at 100% throttle (seconds) */
  fullBurnSec: number;
}

const LEG_DV_OVERRIDES: Record<string, { dv: number; days: number }> = {
  'earth->moon': { dv: 3.9, days: 3.5 },
  'moon->earth': { dv: 1.6, days: 3.5 },
  'earth->mars': { dv: 5.6, days: 210 },
  'mars->earth': { dv: 5.1, days: 220 },
  'moon->mars': { dv: 4.3, days: 195 },
  'earth->ceres': { dv: 9.4, days: 460 },
  'mars->ceres': { dv: 4.8, days: 280 },
  'earth->jupiter': { dv: 14.2, days: 980 },
  'mars->jupiter': { dv: 10.6, days: 760 },
  'ceres->jupiter': { dv: 6.4, days: 490 },
  'earth->saturn': { dv: 17.5, days: 2100 },
  'jupiter->saturn': { dv: 5.9, days: 890 },
  'earth->uranus': { dv: 21.8, days: 5840 },
  'earth->neptune': { dv: 24.6, days: 10950 },
  'earth->pluto': { dv: 27.4, days: 16425 },
  'earth->proxima': { dv: 185.0, days: 28470000 },
  'mars->proxima': { dv: 182.0, days: 28470000 },
};

export function computeTransferPlan(
  vessel: SpacecraftSpec,
  fromId: BodyId,
  toId: BodyId
): TransferPlan {
  const from = ORBITAL_BODIES.find((b) => b.id === fromId) ?? ORBITAL_BODIES[0];
  const to = ORBITAL_BODIES.find((b) => b.id === toId) ?? ORBITAL_BODIES[2];
  const key = `${from.id}->${to.id}`;
  const revKey = `${to.id}->${from.id}`;

  const dAu = Math.max(Math.abs(to.orbitAu - from.orbitAu), from.id === to.id ? 0 : 0.05);
  let requiredDvKms = 0;
  let transitDays = 0;

  if (from.id === to.id) {
    requiredDvKms = 0.25;
    transitDays = 0.5;
  } else if (LEG_DV_OVERRIDES[key]) {
    requiredDvKms = LEG_DV_OVERRIDES[key].dv;
    transitDays = LEG_DV_OVERRIDES[key].days;
  } else if (LEG_DV_OVERRIDES[revKey]) {
    requiredDvKms = LEG_DV_OVERRIDES[revKey].dv * 0.96;
    transitDays = LEG_DV_OVERRIDES[revKey].days;
  } else {
    // Generalized vis-viva Hohmann approximation in AU
    const r1 = from.orbitAu;
    const r2 = to.orbitAu;
    const vEarthKms = 29.78;
    const v1 = vEarthKms / Math.sqrt(r1);
    const v2 = vEarthKms / Math.sqrt(r2);
    const a = (r1 + r2) / 2;
    const vt1 = vEarthKms * Math.sqrt(2 / r1 - 1 / a);
    const vt2 = vEarthKms * Math.sqrt(2 / r2 - 1 / a);
    requiredDvKms = Math.abs(vt1 - v1) + Math.abs(v2 - vt2) + 0.8;
    transitDays = Math.round(182.6 * Math.pow(a, 1.5));
  }

  const departureDvKms = Number((requiredDvKms * 0.64).toFixed(2));
  const captureDvKms = Number((requiredDvKms * 0.36).toFixed(2));

  const dryPayKg = (vessel.mass.dryTonnes + vessel.mass.payloadTonnes) * 1000;
  const wetKg = dryPayKg + vessel.mass.propellantTonnes * 1000;
  const isp = Math.max(vessel.propulsion.ispSec, 1);
  const vesselDvKms = dryPayKg > 0 ? (isp * G0 * Math.log(wetKg / dryPayKg)) / 1000 : 0;

  const thrustN = Math.max(vessel.propulsion.totalThrustKn * 1000, 1);
  const mDotKgS = thrustN / (isp * G0);
  const targetDvMs = Math.min(requiredDvKms, vesselDvKms) * 1000;
  const neededMassRatio = Math.exp(targetDvMs / (isp * G0));
  const finalMassKg = Math.max(dryPayKg, wetKg / neededMassRatio);
  const propNeededKg = Math.max(0, wetKg - finalMassKg);
  const fullBurnSec = mDotKgS > 0 ? propNeededKg / mDotKgS : 0;

  return {
    from,
    to,
    requiredDvKms: Number(requiredDvKms.toFixed(2)),
    departureDvKms,
    captureDvKms,
    transitDays: Math.round(transitDays),
    distanceAu: Number(dAu.toFixed(2)),
    vesselDvKms: Number(vesselDvKms.toFixed(2)),
    feasible: vesselDvKms >= requiredDvKms,
    marginKms: Number((vesselDvKms - requiredDvKms).toFixed(2)),
    fullBurnSec,
  };
}

export interface BurnSimState {
  phase: 'standby' | 'burning' | 'coasting' | 'arrived' | 'depleted';
  elapsedSec: number;
  burnedPropTonnes: number;
  remainingPropTonnes: number;
  achievedDvKms: number;
  velocityKms: number;
  altitudeKm: number;
  accelG: number;
  thrustKn: number;
  burnProgress: number; // 0..1 of required leg Δv
  routeProgress: number; // 0..1 along orbital transfer arc
  remainingDvKms: number;
}

export function createInitialBurnState(vessel: SpacecraftSpec): BurnSimState {
  const dryPayKg = (vessel.mass.dryTonnes + vessel.mass.payloadTonnes) * 1000;
  const wetKg = dryPayKg + vessel.mass.propellantTonnes * 1000;
  const dv = dryPayKg > 0 ? (vessel.propulsion.ispSec * G0 * Math.log(wetKg / dryPayKg)) / 1000 : 0;
  return {
    phase: 'standby',
    elapsedSec: 0,
    burnedPropTonnes: 0,
    remainingPropTonnes: vessel.mass.propellantTonnes,
    achievedDvKms: 0,
    velocityKms: 7.67, // Nominal LEO orbital velocity
    altitudeKm: 400,
    accelG: 0,
    thrustKn: 0,
    burnProgress: 0,
    routeProgress: 0,
    remainingDvKms: Number(dv.toFixed(2)),
  };
}

export function advanceBurnState(
  prev: BurnSimState,
  vessel: SpacecraftSpec,
  plan: TransferPlan,
  throttle: number,
  dtSimSec: number
): BurnSimState {
  if (prev.phase === 'arrived' || prev.phase === 'standby') {
    return prev;
  }

  const isp = Math.max(vessel.propulsion.ispSec, 1);
  const dryPayKg = (vessel.mass.dryTonnes + vessel.mass.payloadTonnes) * 1000;
  const prevPropKg = Math.max(0, prev.remainingPropTonnes * 1000);
  const prevTotalKg = dryPayKg + prevPropKg;

  if (prev.phase === 'coasting') {
    const nextRoute = Math.min(1, prev.routeProgress + dtSimSec / Math.max(plan.fullBurnSec * 2.5, 40));
    const arrived = nextRoute >= 1 && prev.achievedDvKms >= plan.requiredDvKms * 0.99;
    return {
      ...prev,
      elapsedSec: prev.elapsedSec + dtSimSec,
      accelG: 0,
      thrustKn: 0,
      altitudeKm: prev.altitudeKm + prev.velocityKms * dtSimSec * 0.35,
      routeProgress: arrived ? 1 : nextRoute,
      phase: arrived ? 'arrived' : 'coasting',
    };
  }

  // Active burn integration
  if (prevPropKg <= 0.1 || throttle <= 0.01) {
    return {
      ...prev,
      accelG: 0,
      thrustKn: 0,
      phase: prevPropKg <= 0.1 ? 'depleted' : 'coasting',
    };
  }

  const thrustKn = vessel.propulsion.totalThrustKn * throttle;
  const mDotKgS = (thrustKn * 1000) / (isp * G0);
  const burnedKg = Math.min(prevPropKg, mDotKgS * dtSimSec);
  const nextPropKg = Math.max(0, prevPropKg - burnedKg);
  const nextTotalKg = dryPayKg + nextPropKg;

  const dvStepMs = isp * G0 * Math.log(prevTotalKg / Math.max(nextTotalKg, dryPayKg));
  const dvStepKms = dvStepMs / 1000;
  const nextAchievedDv = prev.achievedDvKms + dvStepKms;
  const nextAccelG = nextTotalKg > 0 ? (thrustKn * 1000) / nextTotalKg / G0 : 0;
  const nextRemDv = dryPayKg > 0 ? (isp * G0 * Math.log(nextTotalKg / dryPayKg)) / 1000 : 0;

  const burnProgress = Math.min(1, nextAchievedDv / Math.max(plan.requiredDvKms, 0.05));
  const routeProgress = Math.min(1, burnProgress);
  const nextVel = prev.velocityKms + dvStepKms;
  const nextAlt = prev.altitudeKm + nextVel * dtSimSec * 0.48;

  let nextPhase: BurnSimState['phase'] = 'burning';
  if (burnProgress >= 1) {
    nextPhase = 'arrived';
  } else if (nextPropKg <= 0.1) {
    nextPhase = 'depleted';
  }

  return {
    phase: nextPhase,
    elapsedSec: prev.elapsedSec + dtSimSec,
    burnedPropTonnes: prev.burnedPropTonnes + burnedKg / 1000,
    remainingPropTonnes: nextPropKg / 1000,
    achievedDvKms: nextAchievedDv,
    velocityKms: nextVel,
    altitudeKm: nextAlt,
    accelG: nextPhase === 'burning' ? nextAccelG : 0,
    thrustKn: nextPhase === 'burning' ? thrustKn : 0,
    burnProgress,
    routeProgress,
    remainingDvKms: nextRemDv,
  };
}
