import { Params5D, SpacecraftSpec } from '../types/spacecraft';
import { compute4D5DModel } from './modeling4d5d';
import { BodyId, computeTransferPlan, ORBITAL_BODIES } from './orbitalSim';

export interface FuelPriceConfig {
  sublightUsdPerKg: number;
  warpEnergyUsdPerGj: number;
  exoticMatterUsdPerGram: number;
}

export const DEFAULT_FUEL_PRICES: FuelPriceConfig = {
  sublightUsdPerKg: 1450,
  warpEnergyUsdPerGj: 32,
  exoticMatterUsdPerGram: 45000,
};

export function inferPropellantPriceUsdPerKg(propellantType: string): number {
  const p = propellantType.toLowerCase();
  if (p.includes('deuterium') || p.includes('he-3') || p.includes('helium-3') || p.includes('fusion')) {
    return 4800;
  }
  if (p.includes('xenon') || p.includes('krypton') || p.includes('ion')) {
    return 2900;
  }
  if (p.includes('lh2') || p.includes('hydrogen')) {
    return 18;
  }
  if (p.includes('methalox') || p.includes('ch4') || p.includes('methane')) {
    return 4.5;
  }
  if (p.includes('hydrazine') || p.includes('hypergolic')) {
    return 65;
  }
  return 1200;
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  if (amount >= 1e12) return `$${(amount / 1e12).toFixed(2)}T`;
  if (amount >= 1e9) return `$${(amount / 1e9).toFixed(2)}B`;
  if (amount >= 1e6) return `$${(amount / 1e6).toFixed(1)}M`;
  if (amount >= 1e3) return `$${Math.round(amount).toLocaleString()}`;
  return `$${amount.toFixed(0)}`;
}

export function formatDurationCompact(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0 min';
  if (hours < 1 / 60) return `${Math.max(1, Math.round(hours * 3600))} sec`;
  if (hours < 1) return `${(hours * 60).toFixed(1)} min`;
  if (hours < 48) return `${hours.toFixed(1)} hr`;
  const days = hours / 24;
  if (days < 730) return `${Math.round(days).toLocaleString()} d`;
  const years = days / 365.25;
  if (years < 1000) return `${years.toFixed(1)} yr`;
  return `${Math.round(years).toLocaleString()} yr`;
}

/** Smooth warp-factor speed curve (inspired by v = w^(10/3) * c, capped smoothly above W9) */
export function warpFactorToMultipleOfC(warpFactor: number): number {
  const w = Math.max(1, Math.min(9.9, warpFactor));
  if (w <= 9) {
    return Math.pow(w, 10 / 3);
  }
  const base9 = Math.pow(9, 10 / 3);
  const extra = (w - 9) / 0.9;
  return base9 + extra * extra * 48000;
}

export interface BuildCostBreakdown {
  hullAndSystemsUsd: number;
  hardpointsUsd: number;
  launchUsd: number;
  contingencyUsd: number;
  totalBuildUsd: number;
  annualOpsUsd: number;
  durationMonths: number;
}

export function computeBuildCostBreakdown(
  vessel: SpacecraftSpec,
  params5d: Params5D
): BuildCostBreakdown {
  const summary = compute4D5DModel(vessel, params5d, 1);
  const hardpointMassT = (vessel.hardpoints ?? []).reduce((s, h) => s + h.massTonnes, 0);
  // Hardpoint specialty pricing embedded visibly for transparency
  const hardpointsUsd = (vessel.hardpoints ?? []).reduce((sum, h) => {
    const unitBase =
      h.kind === 'reactor'
        ? 95_000_000
        : h.kind === 'nacelle'
        ? 72_000_000
        : h.kind === 'turret'
        ? 38_000_000
        : 18_000_000;
    return sum + unitBase;
  }, 0);

  const rawBaseBuildUsd = summary.baseDesignBuildUsdM * 1e6;
  const hullAndSystemsUsd = Math.max(rawBaseBuildUsd - hardpointMassT * 2_200_000, rawBaseBuildUsd * 0.72);
  const launchUsd = summary.launchCostUsdM * 1e6;
  const contingencyUsd = summary.contingencyUsdM * 1e6;
  const totalBuildUsd = summary.totalCapexUsdM * 1e6 + hardpointsUsd * 0.35;

  return {
    hullAndSystemsUsd,
    hardpointsUsd,
    launchUsd,
    contingencyUsd,
    totalBuildUsd,
    annualOpsUsd: summary.annualOpsUsdM * 1e6,
    durationMonths: summary.totalDurationMonths,
  };
}

export interface MissionCostComparison {
  fromId: BodyId;
  toId: BodyId;
  distanceKm: number;
  distanceAu: number;
  distanceLy: number;
  warpFactor: number;
  speedMultipleC: number;
  buildCostUsd: number;
  // Sublight (Non-Warp)
  sublightFuelTonnes: number;
  sublightFuelPricePerKg: number;
  sublightFuelCostUsd: number;
  sublightTransitHours: number;
  sublightTransitLabel: string;
  sublightFeasible: boolean;
  sublightRequiredDvKms: number;
  sublightVesselDvKms: number;
  sublightTotalMissionUsd: number;
  // Warp Speed
  warpTransitHours: number;
  warpTransitLabel: string;
  warpEnergyGj: number;
  warpExoticGrams: number;
  warpFuelCostUsd: number;
  warpTotalMissionUsd: number;
  warpSpeedupFactor: number;
  warpDeltaFuelUsd: number;
}

const AU_KM = 149_597_870.7;
const C_KM_PER_SEC = 299_792.458;
const LY_IN_AU = 63_241.077;

export function computeMissionCostComparison(
  vessel: SpacecraftSpec,
  fromId: BodyId,
  toId: BodyId,
  warpFactor: number,
  params5d: Params5D,
  fuelPrices: FuelPriceConfig
): MissionCostComparison {
  const from = ORBITAL_BODIES.find((b) => b.id === fromId) ?? ORBITAL_BODIES[0];
  const to = ORBITAL_BODIES.find((b) => b.id === toId) ?? ORBITAL_BODIES[2];
  const plan = computeTransferPlan(vessel, fromId, toId);
  const build = computeBuildCostBreakdown(vessel, params5d);

  const distanceAu = plan.distanceAu;
  const distanceKm = distanceAu * AU_KM;
  const distanceLy = distanceAu / LY_IN_AU;

  // Sublight propellant mass required (ideal Tsiolkovsky, even if exceeding tank capacity for cost visibility)
  const dryPayKg = (vessel.mass.dryTonnes + vessel.mass.payloadTonnes) * 1000;
  const isp = Math.max(vessel.propulsion.ispSec, 200);
  const reqMassRatio = Math.exp(Math.min((plan.requiredDvKms * 1000) / (isp * 9.80665), 14));
  const theoreticalNeededWetKg = dryPayKg * reqMassRatio;
  const sublightFuelTonnes = Math.max(0.1, (theoreticalNeededWetKg - dryPayKg) / 1000);
  const sublightFuelPricePerKg = fuelPrices.sublightUsdPerKg;
  const sublightFuelCostUsd = sublightFuelTonnes * 1000 * sublightFuelPricePerKg;
  const sublightTransitHours = plan.transitDays * 24;

  // Warp field bubble physics estimate: scales with vessel wet/dry mass^(2/3), distance, and warp curve
  const speedMultipleC = warpFactorToMultipleOfC(warpFactor);
  const warpSpeedKmS = speedMultipleC * C_KM_PER_SEC;
  const warpTransitSec = distanceKm / Math.max(warpSpeedKmS, 1);
  const warpTransitHours = warpTransitSec / 3600;

  const wetTonnes = vessel.mass.dryTonnes + vessel.mass.payloadTonnes + vessel.mass.propellantTonnes * 0.25;
  const hullBubbleFactor = Math.pow(Math.max(wetTonnes, 10) / 100, 0.72);
  // Energy cost in GJ: field maintenance + peak curvature ramp
  const warpEnergyGj = Math.max(
    180,
    hullBubbleFactor * (distanceAu * 4800 * Math.pow(warpFactor, 1.45) + 1200 * Math.pow(warpFactor, 2))
  );
  // Exotic negative-energy plasma / antimatter catalyst (grams)
  const warpExoticGrams = Math.max(
    0.05,
    hullBubbleFactor * (0.14 * Math.pow(warpFactor, 1.85) + distanceAu * 0.042 * Math.pow(warpFactor, 1.25))
  );
  const warpFuelCostUsd =
    warpEnergyGj * fuelPrices.warpEnergyUsdPerGj +
    warpExoticGrams * fuelPrices.exoticMatterUsdPerGram;

  const warpSpeedupFactor = sublightTransitHours / Math.max(warpTransitHours, 1e-6);

  return {
    fromId: from.id,
    toId: to.id,
    distanceKm,
    distanceAu,
    distanceLy,
    warpFactor,
    speedMultipleC,
    buildCostUsd: build.totalBuildUsd,
    sublightFuelTonnes,
    sublightFuelPricePerKg,
    sublightFuelCostUsd,
    sublightTransitHours,
    sublightTransitLabel: formatDurationCompact(sublightTransitHours),
    sublightFeasible: plan.feasible,
    sublightRequiredDvKms: plan.requiredDvKms,
    sublightVesselDvKms: plan.vesselDvKms,
    sublightTotalMissionUsd: build.totalBuildUsd + sublightFuelCostUsd,
    warpTransitHours,
    warpTransitLabel: formatDurationCompact(warpTransitHours),
    warpEnergyGj,
    warpExoticGrams,
    warpFuelCostUsd,
    warpTotalMissionUsd: build.totalBuildUsd + warpFuelCostUsd,
    warpSpeedupFactor,
    warpDeltaFuelUsd: warpFuelCostUsd - sublightFuelCostUsd,
  };
}
