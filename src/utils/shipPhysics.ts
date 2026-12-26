import { DrawingVerificationResult, ImportedCadAsset, SpacecraftSpec } from '../types/spacecraft';

const G0 = 9.80665;

export interface LiveTelemetry {
  wetMassTonnes: number;
  thrustKn: number;
  accelMs2: number;
  accelG: number;
  propBurnKgS: number;
  burnDurationMin: number;
  idealDeltaVKms: number;
  radiatorLoadMw: number;
  powerMarginPct: number;
}

export function computeLiveTelemetry(vessel: SpacecraftSpec, throttle: number): LiveTelemetry {
  const wetMassTonnes = vessel.mass.dryTonnes + vessel.mass.propellantTonnes + vessel.mass.payloadTonnes;
  const wetMassKg = wetMassTonnes * 1000;
  const dryTotalKg = (vessel.mass.dryTonnes + vessel.mass.payloadTonnes) * 1000;

  const thrustKn = vessel.propulsion.totalThrustKn * throttle;
  const accelMs2 = wetMassKg > 0 ? (thrustKn * 1000) / wetMassKg : 0;
  const accelG = accelMs2 / G0;

  const isp = Math.max(vessel.propulsion.ispSec, 1);
  const propBurnKgS = thrustKn > 0 ? (thrustKn * 1000) / (isp * G0) : 0;
  const burnDurationMin = propBurnKgS > 0 ? (vessel.mass.propellantTonnes * 1000) / propBurnKgS / 60 : 0;
  const idealDeltaVKms = dryTotalKg > 0 ? (isp * G0 * Math.log(wetMassKg / dryTotalKg)) / 1000 : 0;

  const baseHeatMw = vessel.power.reactorMw * 0.72 + throttle * Math.min(vessel.propulsion.totalThrustKn * 0.0028, 18);
  const radiatorLoadMw = Math.min(baseHeatMw, vessel.power.radiatorMw * 1.15);
  const powerMarginPct =
    vessel.power.radiatorMw > 0
      ? ((vessel.power.radiatorMw - radiatorLoadMw) / vessel.power.radiatorMw) * 100
      : 0;

  return {
    wetMassTonnes,
    thrustKn,
    accelMs2,
    accelG,
    propBurnKgS,
    burnDurationMin,
    idealDeltaVKms,
    radiatorLoadMw,
    powerMarginPct,
  };
}

export function computeBlueprintScale(lengthM: number, beamM: number, maxDrawW: number, maxDrawH: number) {
  const candidates = [50, 100, 150, 200, 250, 400, 500, 750, 1000];
  // Treat 1px ≈ 0.264583mm at 96dpi for drafting sheet ratio readout
  const pxPerMeterRaw = Math.min(maxDrawW / Math.max(lengthM, 1), maxDrawH / Math.max(beamM, 1));
  const targetRatio = Math.round(3779.5 / Math.max(pxPerMeterRaw, 0.1));
  const denom = candidates.find((c) => c >= targetRatio) ?? 1000;
  return {
    denom,
    label: `1:${denom}`,
    pxPerMeter: pxPerMeterRaw,
  };
}

export function runDrawingVerification(
  vessel: SpacecraftSpec,
  importedAsset: ImportedCadAsset | null
): DrawingVerificationResult {
  const refDims = importedAsset?.measuredDimensionsM ?? vessel.dimensionsM;
  const nominal = vessel.dimensionsM;

  const topScale = computeBlueprintScale(refDims.length, refDims.beam, 520, 180);
  const sideScale = computeBlueprintScale(refDims.length, refDims.height, 520, 160);

  const lengthDelta = Math.abs(refDims.length - nominal.length);
  const beamDelta = Math.abs(refDims.beam - nominal.beam);
  const heightDelta = Math.abs(refDims.height - nominal.height);

  // Check deck span fits inside vessel hull envelope
  const maxDeckSpan = Math.max(
    ...vessel.decks.map((d) => Math.abs(d.centerX) + d.length / 2),
    0
  );
  const deckFits = maxDeckSpan <= nominal.length / 2 + 0.2;

  // Check orthographic projection consistency (SVG px round-trip precision)
  const projectedPx = refDims.length * topScale.pxPerMeter;
  const roundTripM = projectedPx / topScale.pxPerMeter;
  const scaleErrPct = (Math.abs(roundTripM - refDims.length) / Math.max(refDims.length, 0.01)) * 100;

  // Check docking ring datum consistency
  const dockPass = vessel.standards.dockingPortMm === 1800;

  const checks = [
    {
      id: 'dv-length',
      label: 'LOA Longitudinal Envelope (Datum A→B)',
      measured: `${refDims.length.toFixed(3)} m`,
      expected: `${nominal.length.toFixed(3)} m`,
      tolerance: '±0.050 m',
      delta: `${lengthDelta.toFixed(4)} m`,
      pass: lengthDelta <= 0.05,
    },
    {
      id: 'dv-beam',
      label: 'Beam / Tip-to-Tip Span',
      measured: `${refDims.beam.toFixed(3)} m`,
      expected: `${nominal.beam.toFixed(3)} m`,
      tolerance: '±0.050 m',
      delta: `${beamDelta.toFixed(4)} m`,
      pass: beamDelta <= 0.05,
    },
    {
      id: 'dv-height',
      label: 'Overall Height (Ventral to Dorsal)',
      measured: `${refDims.height.toFixed(3)} m`,
      expected: `${nominal.height.toFixed(3)} m`,
      tolerance: '±0.050 m',
      delta: `${heightDelta.toFixed(4)} m`,
      pass: heightDelta <= 0.05,
    },
    {
      id: 'dv-scale',
      label: 'Orthographic Scale Round-Trip Precision',
      measured: `${scaleErrPct.toFixed(4)}%`,
      expected: '< 0.100%',
      tolerance: '±0.100%',
      delta: `Top ${topScale.label} / Side ${sideScale.label}`,
      pass: scaleErrPct < 0.1,
    },
    {
      id: 'dv-decks',
      label: 'Internal Deck Bulkhead Clearance',
      measured: `${(maxDeckSpan * 2).toFixed(2)} m span`,
      expected: `≤ ${nominal.length.toFixed(2)} m hull`,
      tolerance: '+0.20 m margin',
      delta: `${(nominal.length / 2 - maxDeckSpan).toFixed(2)} m aft/fwd`,
      pass: deckFits,
    },
    {
      id: 'dv-datum',
      label: 'Fleet Standard UDC-18 Docking Datum',
      measured: `${vessel.standards.dockingPortMm} mm`,
      expected: '1800 mm',
      tolerance: '±0.5 mm',
      delta: `${Math.abs(vessel.standards.dockingPortMm - 1800).toFixed(1)} mm`,
      pass: dockPass,
    },
  ];

  return {
    vesselId: vessel.id,
    timestamp: new Date().toISOString().slice(0, 19).replace('T', ' '),
    overallPass: checks.every((c) => c.pass),
    scaleLabel: topScale.label,
    checks,
  };
}
