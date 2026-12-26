import * as THREE from 'three';
import { SpacecraftSpec } from '../types/spacecraft';

export interface ThermalMetrics {
  peakTempK: number;
  radiatorTempK: number;
  rcsTempK: number;
  heatRejectedMw: number;
  marginPct: number;
  minTempK: number;
}

export interface FeaMetrics {
  axialLoadKn: number;
  peakStressMpa: number;
  avgStressMpa: number;
  yieldLimitMpa: number;
  minSafetyFactor: number;
  hoopStressMpa: number;
}

export function computeThermalMetrics(vessel: SpacecraftSpec, throttle: number): ThermalMetrics {
  const basePeak =
    vessel.archetype === 'fusion_courier'
      ? 2880
      : vessel.archetype === 'heavy_cruiser'
      ? 2740
      : vessel.archetype === 'science_frigate'
      ? 2420
      : vessel.archetype === 'cargo_tug'
      ? 1820
      : 1680;
  const minTempK = 220;
  const peakTempK = Math.round(310 + throttle * (basePeak - 310));
  const rcsTempK = Math.round(285 + throttle * 640);

  const heatLoadMw =
    vessel.power.reactorMw * 0.72 +
    throttle * Math.min(vessel.propulsion.totalThrustKn * 0.0032, 22);
  const heatRejectedMw = Math.min(heatLoadMw, vessel.power.radiatorMw * 1.12);
  const radiatorTempK = Math.round(310 + Math.pow(Math.max(heatRejectedMw, 0.05) / Math.max(vessel.power.radiatorMw, 0.1), 0.25) * 320);
  const marginPct =
    vessel.power.radiatorMw > 0
      ? ((vessel.power.radiatorMw - heatRejectedMw) / vessel.power.radiatorMw) * 100
      : 0;

  return {
    peakTempK,
    radiatorTempK,
    rcsTempK,
    heatRejectedMw,
    marginPct,
    minTempK,
  };
}

export function computeFeaMetrics(vessel: SpacecraftSpec, throttle: number): FeaMetrics {
  const yieldLimitMpa = 490; // Al-Li 2195 aerospace baseline
  const wetMassT =
    vessel.mass.dryTonnes + vessel.mass.propellantTonnes + vessel.mass.payloadTonnes;
  const axialLoadKn = vessel.propulsion.totalThrustKn * Math.max(throttle, 0.08);
  const hoopStressMpa = vessel.hasCentrifuge ? Math.round(78 + vessel.dimensionsM.beam * 1.8) : 42;
  const thrustFactor = axialLoadKn / Math.max(wetMassT * 6.5, 1);
  const peakStressMpa = Math.round(
    Math.min(Math.max(92 + thrustFactor * 215 + hoopStressMpa * 0.45, 70), 465)
  );
  const avgStressMpa = Math.round(peakStressMpa * 0.42);
  const minSafetyFactor = Number((yieldLimitMpa / Math.max(peakStressMpa, 1)).toFixed(2));

  return {
    axialLoadKn: Math.round(axialLoadKn),
    peakStressMpa,
    avgStressMpa,
    yieldLimitMpa,
    minSafetyFactor,
    hoopStressMpa,
  };
}

function lerpStops(
  t: number,
  stops: Array<[number, number, number, number]>,
  out: THREE.Color
) {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (clamped >= a[0] && clamped <= b[0]) {
      const f = (clamped - a[0]) / Math.max(b[0] - a[0], 1e-6);
      out.setRGB(
        a[1] + (b[1] - a[1]) * f,
        a[2] + (b[2] - a[2]) * f,
        a[3] + (b[3] - a[3]) * f
      );
      return;
    }
  }
  const last = stops[stops.length - 1];
  out.setRGB(last[1], last[2], last[3]);
}

// FLIR / Blackbody Inferno thermal color ramp
const THERMAL_STOPS: Array<[number, number, number, number]> = [
  [0.0, 0.08, 0.05, 0.25],
  [0.22, 0.36, 0.06, 0.46],
  [0.45, 0.78, 0.16, 0.26],
  [0.7, 0.98, 0.5, 0.06],
  [0.88, 1.0, 0.85, 0.25],
  [1.0, 1.0, 0.98, 0.88],
];

// Engineering FEA von Mises stress ramp
const FEA_STOPS: Array<[number, number, number, number]> = [
  [0.0, 0.09, 0.24, 0.62],
  [0.28, 0.02, 0.66, 0.84],
  [0.52, 0.14, 0.76, 0.42],
  [0.76, 0.96, 0.78, 0.1],
  [1.0, 0.92, 0.2, 0.16],
];

const _colorScratch = new THREE.Color();
const _vWorld = new THREE.Vector3();
const _matCache = new WeakMap<THREE.Mesh, THREE.Material | THREE.Material[]>();
const _heatmapMatCache = new WeakMap<THREE.Mesh, THREE.MeshStandardMaterial>();

export function applyAnalysisHeatMap(
  root: THREE.Object3D,
  vessel: SpacecraftSpec,
  throttle: number,
  mode: 'none' | 'thermal' | 'fea'
) {
  const L = vessel.dimensionsM.length;
  const B = vessel.dimensionsM.beam;
  const H = vessel.dimensionsM.height;
  const isVertical = vessel.archetype === 'lunar_lander';

  root.updateMatrixWorld(true);

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;

    // Skip contact shadow plane, plumes, and helper meshes
    if (mesh.geometry instanceof THREE.PlaneGeometry) return;
    if (mesh.material instanceof THREE.MeshBasicMaterial && mesh.material.blending === THREE.AdditiveBlending) {
      return;
    }

    if (mode === 'none') {
      const orig = _matCache.get(mesh);
      if (orig) {
        mesh.material = orig;
      }
      return;
    }

    if (!_matCache.has(mesh)) {
      _matCache.set(mesh, mesh.material);
    }

    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    if (!pos) return;

    let colAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (!colAttr || colAttr.count !== pos.count) {
      colAttr = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
      geo.setAttribute('color', colAttr);
    }

    const activeLoad = Math.max(throttle, 0.12);
    const matWorld = mesh.matrixWorld;

    for (let i = 0; i < pos.count; i++) {
      _vWorld.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(matWorld);

      let value = 0;
      if (mode === 'thermal') {
        if (isVertical) {
          // Bottom engines hot, upper cabin cool
          const aftDist = Math.max(0, 1 - (_vWorld.y + H * 0.4) / Math.max(H, 1));
          const radHeat = Math.min(Math.hypot(_vWorld.x, _vWorld.z) / Math.max(B, 1), 1) * 0.18;
          value = Math.pow(aftDist, 1.55) * (0.35 + activeLoad * 0.65) + radHeat * 0.25;
        } else {
          // Aft engine bell hot, radiator wings warm, RCS bands warm, nose cool
          const aftNorm = Math.max(0, (L * 0.42 - _vWorld.x) / Math.max(L * 0.92, 1));
          const engineHot = Math.pow(aftNorm, 2.2) * (0.35 + activeLoad * 0.72);
          const wingRadiator =
            Math.abs(_vWorld.z) > B * 0.24 && _vWorld.x < L * 0.05
              ? (0.32 + activeLoad * 0.25) * Math.min(Math.abs(_vWorld.z) / (B * 0.48), 1)
              : 0;
          const rcsBand =
            Math.abs(_vWorld.x - L * 0.34) < 2.4 && Math.abs(_vWorld.z) > 1.2
              ? 0.28 + activeLoad * 0.24
              : 0;
          value = Math.max(engineHot, wingRadiator, rcsBand) + 0.04;
        }
        lerpStops(value, THERMAL_STOPS, _colorScratch);
      } else {
        // FEA von Mises stress distribution:
        // Peak at engine mounts/thrust frame, secondary spikes at bulkhead rings, hub bearings & docking collar
        const axialNorm = isVertical
          ? Math.max(0, 1 - (_vWorld.y + H * 0.4) / Math.max(H, 1))
          : Math.max(0, (L * 0.5 - _vWorld.x) / Math.max(L, 1));
        const thrustBase = Math.pow(axialNorm, 1.6) * (0.28 + activeLoad * 0.62);

        // Periodic frame/bulkhead stress ribbing
        const frameWave =
          Math.pow(Math.abs(Math.sin((isVertical ? _vWorld.y : _vWorld.x) * 0.72)), 8) * 0.22;

        // Docking ring stress concentration at forward flange
        const dockPeak =
          !isVertical && Math.abs(_vWorld.x - L * 0.46) < 2.8 ? 0.38 : 0;

        // Centrifuge spoke hub stress concentration
        const hubPeak =
          vessel.hasCentrifuge && Math.hypot(_vWorld.y, _vWorld.z) < 4.5 && Math.abs(_vWorld.x - (vessel.archetype === 'fusion_courier' ? 18 : 6.5)) < 4.0
            ? 0.52
            : 0;

        // Landing leg joint concentration
        const legPeak =
          isVertical && Math.abs(_vWorld.y + 3.2) < 2.4 && Math.hypot(_vWorld.x, _vWorld.z) > 2.2
            ? 0.46
            : 0;

        value = Math.min(1, thrustBase + frameWave + Math.max(dockPeak, hubPeak, legPeak));
        lerpStops(value, FEA_STOPS, _colorScratch);
      }

      colAttr.setXYZ(i, _colorScratch.r, _colorScratch.g, _colorScratch.b);
    }
    colAttr.needsUpdate = true;

    let heatMat = _heatmapMatCache.get(mesh);
    if (!heatMat) {
      heatMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        metalness: mode === 'thermal' ? 0.22 : 0.35,
        roughness: mode === 'thermal' ? 0.42 : 0.5,
        side: THREE.DoubleSide,
      });
      _heatmapMatCache.set(mesh, heatMat);
    }
    heatMat.emissive.setHex(mode === 'thermal' ? 0x2a0900 : 0x000000);
    heatMat.emissiveIntensity = mode === 'thermal' ? 0.25 + activeLoad * 0.55 : 0;
    heatMat.needsUpdate = true;
    mesh.material = heatMat;
  });
}

export interface ThermalOverlayHandle {
  group: THREE.Group;
  rcsCones: THREE.Mesh[];
  fluxParticles: THREE.Points;
  fluxBasePositions: Float32Array;
  fluxSpeeds: Float32Array;
  update: (simTime: number, throttle: number, visible: boolean) => void;
  dispose: () => void;
}

export function createThermalOverlayGroup(vessel: SpacecraftSpec): ThermalOverlayHandle {
  const group = new THREE.Group();
  group.name = 'OVERLAY_THERMAL_DISSIPATION';

  const L = vessel.dimensionsM.length;
  const B = vessel.dimensionsM.beam;
  const isVertical = vessel.archetype === 'lunar_lander';

  const rcsCones: THREE.Mesh[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const rcsGeo = new THREE.ConeGeometry(0.32, 2.4, 12, 1, true);
  rcsGeo.translate(0, 1.2, 0);
  geos.push(rcsGeo);

  const rcsMat = new THREE.MeshBasicMaterial({
    color: 0xff8a3d,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mats.push(rcsMat);

  // Place 8 RCS thruster plumes around forward/aft stations
  const rcsPositions: Array<{ pos: [number, number, number]; dir: [number, number, number] }> = isVertical
    ? [
        { pos: [2.8, 4.4, 0], dir: [1, 0, 0] },
        { pos: [-2.8, 4.4, 0], dir: [-1, 0, 0] },
        { pos: [0, 4.4, 2.8], dir: [0, 0, 1] },
        { pos: [0, 4.4, -2.8], dir: [0, 0, -1] },
      ]
    : [
        { pos: [L * 0.32, 0.8, 3.0], dir: [0, 0, 1] },
        { pos: [L * 0.32, 0.8, -3.0], dir: [0, 0, -1] },
        { pos: [L * 0.32, 2.4, 0], dir: [0, 1, 0] },
        { pos: [L * 0.32, -2.4, 0], dir: [0, -1, 0] },
        { pos: [-L * 0.34, 0.5, Math.min(B * 0.3, 4.2)], dir: [0, 0, 1] },
        { pos: [-L * 0.34, 0.5, -Math.min(B * 0.3, 4.2)], dir: [0, 0, -1] },
      ];

  const upAxis = new THREE.Vector3(0, 1, 0);
  rcsPositions.forEach((p) => {
    const m = new THREE.Mesh(rcsGeo, rcsMat);
    m.position.set(...p.pos);
    const dv = new THREE.Vector3(...p.dir).normalize();
    m.quaternion.setFromUnitVectors(upAxis, dv);
    group.add(m);
    rcsCones.push(m);
  });

  // Infrared thermal dissipation particles rising/drifting from engines & radiators
  const pCount = 260;
  const positions = new Float32Array(pCount * 3);
  const fluxBasePositions = new Float32Array(pCount * 3);
  const fluxSpeeds = new Float32Array(pCount);
  const colors = new Float32Array(pCount * 3);

  for (let i = 0; i < pCount; i++) {
    const fromEngine = i < pCount * 0.65;
    let x = 0;
    let y = 0;
    let z = 0;
    if (isVertical) {
      x = (((i * 37) % 100) / 100 - 0.5) * 6.5;
      z = (((i * 53) % 100) / 100 - 0.5) * 6.5;
      y = -4.5 - ((i * 19) % 100) / 20;
    } else if (fromEngine) {
      x = -L * 0.44 - ((i * 13) % 100) / 14;
      y = (((i * 29) % 100) / 100 - 0.5) * 4.4;
      z = (((i * 41) % 100) / 100 - 0.5) * 4.4;
    } else {
      x = -L * 0.25 + (((i * 17) % 100) / 100 - 0.5) * L * 0.35;
      y = (((i * 31) % 100) / 100 - 0.5) * 2.5;
      z = (i % 2 === 0 ? 1 : -1) * (B * 0.28 + (((i * 23) % 100) / 100) * B * 0.22);
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    fluxBasePositions[i * 3] = x;
    fluxBasePositions[i * 3 + 1] = y;
    fluxBasePositions[i * 3 + 2] = z;
    fluxSpeeds[i] = 1.6 + ((i * 11) % 10) * 0.22;

    if (fromEngine) {
      colors[i * 3] = 1.0;
      colors[i * 3 + 1] = 0.62;
      colors[i * 3 + 2] = 0.18;
    } else {
      colors[i * 3] = 0.96;
      colors[i * 3 + 1] = 0.28;
      colors[i * 3 + 2] = 0.36;
    }
  }

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geos.push(pGeo);

  const pMat = new THREE.PointsMaterial({
    size: 0.72,
    vertexColors: true,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  mats.push(pMat);

  const fluxParticles = new THREE.Points(pGeo, pMat);
  group.add(fluxParticles);
  group.visible = false;

  const update = (simTime: number, throttle: number, visible: boolean) => {
    group.visible = visible;
    if (!visible) return;

    const pulse = 0.65 + throttle * 0.95;
    rcsCones.forEach((cone, idx) => {
      const burst = Math.max(0.15, Math.sin(simTime * 3.8 + idx * 1.45));
      cone.scale.set(0.65 + throttle * 0.45, (0.4 + burst * 1.2) * pulse, 0.65 + throttle * 0.45);
    });

    const attr = pGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < pCount; i++) {
      const fromEngine = i < pCount * 0.65;
      const cycle = ((simTime * fluxSpeeds[i] * (0.5 + throttle * 1.4) + i * 0.13) % 1);
      const bx = fluxBasePositions[i * 3];
      const by = fluxBasePositions[i * 3 + 1];
      const bz = fluxBasePositions[i * 3 + 2];
      if (isVertical) {
        arr[i * 3] = bx * (1 + cycle * 0.35);
        arr[i * 3 + 1] = by - cycle * (6 + throttle * 10);
        arr[i * 3 + 2] = bz * (1 + cycle * 0.35);
      } else if (fromEngine) {
        arr[i * 3] = bx - cycle * (8 + throttle * 14);
        arr[i * 3 + 1] = by * (1 + cycle * 0.65);
        arr[i * 3 + 2] = bz * (1 + cycle * 0.65);
      } else {
        arr[i * 3] = bx;
        arr[i * 3 + 1] = by + (i % 2 === 0 ? 1 : -1) * cycle * 4.2;
        arr[i * 3 + 2] = bz * (1 + cycle * 0.18);
      }
    }
    attr.needsUpdate = true;
    pMat.opacity = 0.42 + throttle * 0.45;
  };

  return {
    group,
    rcsCones,
    fluxParticles,
    fluxBasePositions,
    fluxSpeeds,
    update,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export function createStressTensorGroup(vessel: SpacecraftSpec, throttle: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'OVERLAY_FEA_TENSORS';

  const L = vessel.dimensionsM.length;
  const B = vessel.dimensionsM.beam;
  const isVertical = vessel.archetype === 'lunar_lander';
  const arrowLen = Math.max(2.2, 2.2 + throttle * 3.0);

  if (isVertical) {
    // Compression vectors pushing upward from descent legs/engines
    const dir = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const origin = new THREE.Vector3(Math.cos(a) * 4.2, -5.2, Math.sin(a) * 4.2);
      const arrow = new THREE.ArrowHelper(dir, origin, arrowLen, 0xef4444, 0.9, 0.55);
      group.add(arrow);
    }
    return group;
  }

  // Primary axial compression tensor arrows (-sigma1, cyan) pushing forward from thrust bulkhead
  const fwdDir = new THREE.Vector3(1, 0, 0);
  const aftStations = [-L * 0.36, -L * 0.18, 0, L * 0.18];
  aftStations.forEach((x, idx) => {
    const scale = 1 - idx * 0.15;
    for (const s of [-1, 1]) {
      const origin = new THREE.Vector3(x, 0, s * Math.min(B * 0.24, 3.8));
      const col = idx === 0 ? 0xef4444 : idx === 1 ? 0xfacc15 : 0x06b6d4;
      const arrow = new THREE.ArrowHelper(fwdDir, origin, arrowLen * scale, col, 1.0, 0.6);
      group.add(arrow);
    }
  });

  // Radial hoop tension arrows (+sigma3, amber) on centrifuge or pressurized hab frames
  const ringX = vessel.hasCentrifuge
    ? vessel.archetype === 'fusion_courier'
      ? 18
      : 6.5
    : L * 0.08;
  const ringR = vessel.hasCentrifuge ? Math.min(B * 0.42, 11.2) : 3.2;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    const radDir = new THREE.Vector3(0, Math.sin(a), Math.cos(a)).normalize();
    const origin = new THREE.Vector3(ringX, radDir.y * ringR, radDir.z * ringR);
    const arrow = new THREE.ArrowHelper(radDir, origin, 2.2 + throttle * 1.4, 0xf97316, 0.75, 0.45);
    group.add(arrow);
  }

  return group;
}

export interface RadiatorPulseHandle {
  group: THREE.Group;
  particles: THREE.Points;
  update: (simTime: number, throttle: number) => void;
  dispose: () => void;
}

/**
 * Dedicated pulsating heat-dissipation particle field emitted from port & starboard
 * radiator panels whenever engine throttle exceeds 80%, independent of FLIR overlay mode.
 */
export function createRadiatorPulseGroup(vessel: SpacecraftSpec): RadiatorPulseHandle {
  const group = new THREE.Group();
  group.name = 'RADIATOR_OVERLOAD_PULSE_PARTICLES';

  const L = vessel.dimensionsM.length;
  const B = vessel.dimensionsM.beam;
  const H = vessel.dimensionsM.height;
  const isVertical = vessel.archetype === 'lunar_lander';

  const pCount = 220;
  const positions = new Float32Array(pCount * 3);
  const basePos = new Float32Array(pCount * 3);
  const baseColors = new Float32Array(pCount * 3);
  const colors = new Float32Array(pCount * 3);
  const seeds = new Float32Array(pCount);
  const sides = new Float32Array(pCount);

  for (let i = 0; i < pCount; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    sides[i] = side;
    seeds[i] = ((i * 29 + 7) % 100) / 100;

    let x = 0;
    let y = 0;
    let z = 0;

    if (isVertical) {
      const ang = (i / pCount) * Math.PI * 2;
      const rad = 2.6 + seeds[i] * 1.6;
      x = Math.cos(ang) * rad;
      z = Math.sin(ang) * rad;
      y = -1.6 + (((i * 17) % 100) / 100) * 3.4;
    } else {
      // Cluster tightly across port & starboard radiator wings / aft cooling fins
      const spanFrac = 0.26 + (((i * 31) % 100) / 100) * 0.28;
      x = -L * 0.26 + (((i * 19) % 100) / 100 - 0.5) * L * 0.34;
      y = (((i * 23) % 100) / 100 - 0.5) * Math.min(H * 0.26, 2.2);
      z = side * (B * spanFrac);
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    basePos[i * 3] = x;
    basePos[i * 3 + 1] = y;
    basePos[i * 3 + 2] = z;

    // Hot white-amber core transitioning to crimson IR dissipation edge
    const hotMix = ((i * 13) % 100) / 100;
    const r = 1.0;
    const g = 0.22 + hotMix * 0.62;
    const b = 0.08 + hotMix * 0.28;
    baseColors[i * 3] = r;
    baseColors[i * 3 + 1] = g;
    baseColors[i * 3 + 2] = b;
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const pMat = new THREE.PointsMaterial({
    size: 0.9,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  // Soft glowing radial sprite canvas texture so particles look like thermal plasma plumes
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  let spriteTex: THREE.CanvasTexture | null = null;
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,240,1)');
    grad.addColorStop(0.35, 'rgba(255,140,40,0.85)');
    grad.addColorStop(0.7, 'rgba(239,68,68,0.35)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
    spriteTex = new THREE.CanvasTexture(canvas);
    pMat.map = spriteTex;
  }

  const particles = new THREE.Points(pGeo, pMat);
  group.add(particles);
  group.visible = false;

  const update = (simTime: number, throttle: number) => {
    if (throttle <= 0.8) {
      if (group.visible) group.visible = false;
      return;
    }

    group.visible = true;
    const overload = Math.min(1, (throttle - 0.8) / 0.2);
    // Rhythmic dual-harmonic thermal pulse
    const pulseWave = 0.55 + 0.45 * Math.sin(simTime * (6.2 + overload * 4.5));
    const shimmerWave = 0.85 + 0.15 * Math.sin(simTime * 17.3);

    pMat.size = (0.75 + overload * 0.95) * (0.82 + pulseWave * 0.48);
    pMat.opacity = Math.min(1, (0.38 + overload * 0.55) * pulseWave * shimmerWave);

    const posAttr = pGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = pGeo.getAttribute('color') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;

    const driftScale = 1.8 + overload * 4.6;
    const speed = 1.1 + overload * 1.45;

    for (let i = 0; i < pCount; i++) {
      const cycle = (simTime * speed * (0.65 + seeds[i] * 0.7) + seeds[i]) % 1;
      const bx = basePos[i * 3];
      const by = basePos[i * 3 + 1];
      const bz = basePos[i * 3 + 2];
      const s = sides[i];

      if (isVertical) {
        const radialBoost = 1 + cycle * (0.35 + overload * 0.45);
        posArr[i * 3] = bx * radialBoost;
        posArr[i * 3 + 1] = by + (cycle - 0.3) * driftScale * 0.75;
        posArr[i * 3 + 2] = bz * radialBoost;
      } else {
        // Fan symmetrically outward and perpendicular off radiator panel surfaces
        posArr[i * 3] = bx - cycle * (0.8 + overload * 1.8);
        posArr[i * 3 + 1] = by + (i % 4 < 2 ? 1 : -1) * cycle * driftScale * 0.75;
        posArr[i * 3 + 2] = bz + s * cycle * (driftScale * 0.85);
      }

      // Cool down slightly as particle drifts away from radiator surface
      const heatFade = (1 - cycle * 0.55) * (0.75 + pulseWave * 0.45);
      colArr[i * 3] = Math.min(1, baseColors[i * 3] * (0.9 + pulseWave * 0.25));
      colArr[i * 3 + 1] = Math.min(1, baseColors[i * 3 + 1] * heatFade);
      colArr[i * 3 + 2] = Math.min(1, baseColors[i * 3 + 2] * heatFade * (0.8 + overload * 0.5));
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  };

  return {
    group,
    particles,
    update,
    dispose: () => {
      pGeo.dispose();
      pMat.dispose();
      if (spriteTex) spriteTex.dispose();
    },
  };
}

