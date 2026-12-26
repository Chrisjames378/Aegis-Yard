import { HardpointKind, HardpointModule, HardpointSlot, SpacecraftSpec } from '../types/spacecraft';

export const HARDPOINT_SLOTS: Array<{ id: HardpointSlot; label: string; short: string }> = [
  { id: 'dorsal_fwd', label: 'Dorsal Forward', short: 'D-FWD' },
  { id: 'dorsal_aft', label: 'Dorsal Aft', short: 'D-AFT' },
  { id: 'ventral_mid', label: 'Ventral Keel', short: 'V-MID' },
  { id: 'port_wing', label: 'Port Hardpoint', short: 'PORT' },
  { id: 'stbd_wing', label: 'Starboard Hardpoint', short: 'STBD' },
  { id: 'aft_aux', label: 'Aft Auxiliary', short: 'AFT' },
];

export const HARDPOINT_KINDS: Record<
  HardpointKind,
  {
    label: string;
    short: string;
    description: string;
    massTonnes: number;
    powerMwDelta: number;
    thrustKnDelta: number;
    radiatorMwDelta: number;
    accentHex: string;
  }
> = {
  turret: {
    label: 'Point-Defense Turret',
    short: 'Turret',
    description: 'Twin-barrel railgun turret with armored slew ring and targeting lidar.',
    massTonnes: 6.5,
    powerMwDelta: -1.2,
    thrustKnDelta: 0,
    radiatorMwDelta: 0,
    accentHex: '#f59e0b',
  },
  cargo_pod: {
    label: 'Armored Cargo Pod',
    short: 'Cargo Pod',
    description: 'Modular pressurized freight container with gold MLI thermal blankets.',
    massTonnes: 18.0,
    powerMwDelta: -0.2,
    thrustKnDelta: 0,
    radiatorMwDelta: 0,
    accentHex: '#d4a03a',
  },
  nacelle: {
    label: 'Aux Fusion Nacelle',
    short: 'Nacelle',
    description: 'Supplementary plasma/fusion booster nacelle adding thrust and glow ring.',
    massTonnes: 14.0,
    powerMwDelta: -3.5,
    thrustKnDelta: 480,
    radiatorMwDelta: 1.5,
    accentHex: '#22d3ee',
  },
  reactor: {
    label: 'Auxiliary Reactor Core',
    short: 'Reactor',
    description: 'Compact fission-electric booster core with cooling fins and shadow shield.',
    massTonnes: 16.5,
    powerMwDelta: 14.0,
    thrustKnDelta: 0,
    radiatorMwDelta: 6.0,
    accentHex: '#38bdf8',
  },
};

export function createHardpointModule(slot: HardpointSlot, kind: HardpointKind): HardpointModule {
  const spec = HARDPOINT_KINDS[kind];
  return {
    id: `hp-${slot}-${kind}`,
    slot,
    kind,
    label: `${spec.short} · ${HARDPOINT_SLOTS.find((s) => s.id === slot)?.short ?? slot}`,
    massTonnes: spec.massTonnes,
    powerMwDelta: spec.powerMwDelta,
    thrustKnDelta: spec.thrustKnDelta,
  };
}

export function computeHardpointDeltas(hardpoints: HardpointModule[] = []) {
  return hardpoints.reduce(
    (acc, hp) => {
      const kindSpec = HARDPOINT_KINDS[hp.kind];
      return {
        massTonnes: acc.massTonnes + hp.massTonnes,
        powerMwDelta: acc.powerMwDelta + hp.powerMwDelta,
        thrustKnDelta: acc.thrustKnDelta + hp.thrustKnDelta,
        radiatorMwDelta: acc.radiatorMwDelta + (kindSpec?.radiatorMwDelta ?? 0),
        nacelleCount: acc.nacelleCount + (hp.kind === 'nacelle' ? 1 : 0),
        cargoBonusTonnes: acc.cargoBonusTonnes + (hp.kind === 'cargo_pod' ? 12 : 0),
      };
    },
    {
      massTonnes: 0,
      powerMwDelta: 0,
      thrustKnDelta: 0,
      radiatorMwDelta: 0,
      nacelleCount: 0,
      cargoBonusTonnes: 0,
    }
  );
}

/** Recompute vessel dry mass, thrust, power, radiator, and delta-V after hardpoint changes */
export function applyHardpointsToVessel(
  prevVessel: SpacecraftSpec,
  nextHardpoints: HardpointModule[]
): Partial<SpacecraftSpec> {
  const prevD = computeHardpointDeltas(prevVessel.hardpoints ?? []);
  const nextD = computeHardpointDeltas(nextHardpoints);

  const baseDry = Math.max(5, prevVessel.mass.dryTonnes - prevD.massTonnes);
  const baseThrust = Math.max(50, prevVessel.propulsion.totalThrustKn - prevD.thrustKnDelta);
  const baseReactor = Math.max(0.2, prevVessel.power.reactorMw - prevD.powerMwDelta);
  const baseRad = Math.max(0.2, prevVessel.power.radiatorMw - prevD.radiatorMwDelta);
  const basePayload = Math.max(0, prevVessel.mass.payloadTonnes - prevD.cargoBonusTonnes);

  const dryTonnes = Number((baseDry + nextD.massTonnes).toFixed(1));
  const payloadTonnes = Number((basePayload + nextD.cargoBonusTonnes).toFixed(1));
  const totalThrustKn = Math.round(baseThrust + nextD.thrustKnDelta);
  const reactorMw = Number(Math.max(0.2, baseReactor + nextD.powerMwDelta).toFixed(1));
  const radiatorMw = Number(Math.max(0.2, baseRad + nextD.radiatorMwDelta).toFixed(1));

  const wet = dryTonnes + prevVessel.mass.propellantTonnes + payloadTonnes;
  const dryPay = Math.max(dryTonnes + payloadTonnes, 0.1);
  const deltaVKms = Number(
    ((prevVessel.propulsion.ispSec * 9.80665 * Math.log(wet / dryPay)) / 1000).toFixed(2)
  );

  return {
    hardpoints: nextHardpoints,
    mass: {
      ...prevVessel.mass,
      dryTonnes,
      payloadTonnes,
    },
    propulsion: {
      ...prevVessel.propulsion,
      totalThrustKn,
      deltaVKms,
    },
    power: {
      ...prevVessel.power,
      reactorMw,
      radiatorMw,
    },
  };
}
