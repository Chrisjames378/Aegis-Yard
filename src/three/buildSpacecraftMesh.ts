import * as THREE from 'three';
import { SpacecraftSpec } from '../types/spacecraft';
import { ProceduralTextureSet } from './proceduralTextures';

export interface DoorHingePair {
  port: THREE.Group;
  starboard: THREE.Group;
  maxAngle: number;
}

export interface RoverAssemblyHandle {
  group: THREE.Group;
  descentStage: THREE.Group;
  rover: THREE.Group;
  wheels: THREE.Mesh[];
  retroPlumes: THREE.Mesh[];
  tetherLines: THREE.Mesh[];
  landingLegs: THREE.Group[];
  setDeploy: (progress: number, time: number) => void;
}

export interface SpacecraftAssemblyHandle {
  root: THREE.Group;
  centrifugeGroup: THREE.Group | null;
  gimbalGroups: THREE.Group[];
  plumeMeshes: THREE.Mesh[];
  solarGroups: THREE.Group[];
  doorPairs: DoorHingePair[];
  lidarGroup: THREE.Group | null;
  hullMeshes: THREE.Mesh[];
  deckGroups: Map<number, THREE.Group>;
  explodableParts: Array<{ object: THREE.Object3D; basePos: THREE.Vector3; offset: THREE.Vector3 }>;
  selectableMeshes: THREE.Mesh[];
  roverHandle: RoverAssemblyHandle | null;
  dispose: () => void;
}

function tagSelectable(
  obj: THREE.Object3D,
  componentId: string,
  partLabel: string,
  targetList: THREE.Mesh[]
) {
  obj.traverse((child) => {
    child.userData.componentId = componentId;
    child.userData.partLabel = partLabel;
    if ((child as THREE.Mesh).isMesh) {
      targetList.push(child as THREE.Mesh);
    }
  });
}

function buildEngineBell(
  radius: number,
  length: number,
  metalMat: THREE.Material,
  nozzleInnerMat: THREE.Material,
  plumeMat: THREE.Material
): { pivot: THREE.Group; plume: THREE.Mesh } {
  const pivot = new THREE.Group();
  const points = [
    new THREE.Vector2(radius * 0.36, length * 0.5),
    new THREE.Vector2(radius * 0.3, length * 0.25),
    new THREE.Vector2(radius * 0.55, -length * 0.05),
    new THREE.Vector2(radius * 0.85, -length * 0.32),
    new THREE.Vector2(radius * 1.0, -length * 0.5),
  ];
  const bellGeo = new THREE.LatheGeometry(points, 24);
  bellGeo.rotateZ(-Math.PI / 2); // Nozzle opens toward -X
  const bell = new THREE.Mesh(bellGeo, metalMat);
  bell.castShadow = true;
  bell.receiveShadow = true;
  pivot.add(bell);

  // Cooling manifold collar ring
  const collarGeo = new THREE.TorusGeometry(radius * 0.62, radius * 0.09, 10, 24);
  collarGeo.rotateY(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, nozzleInnerMat);
  collar.position.set(length * 0.12, 0, 0);
  pivot.add(collar);

  // Glowing inner throat disc
  const throatGeo = new THREE.CylinderGeometry(radius * 0.33, radius * 0.33, 0.18, 20);
  throatGeo.rotateZ(Math.PI / 2);
  const throat = new THREE.Mesh(throatGeo, nozzleInnerMat);
  throat.position.set(length * 0.22, 0, 0);
  pivot.add(throat);

  // Exhaust plume cone (scaled by throttle in tick loop)
  const plumeLen = length * 3.8;
  const plumeGeo = new THREE.ConeGeometry(radius * 0.92, plumeLen, 20, 1, true);
  plumeGeo.rotateZ(Math.PI / 2);
  plumeGeo.translate(-plumeLen * 0.5 - length * 0.45, 0, 0);
  const plume = new THREE.Mesh(plumeGeo, plumeMat);
  plume.visible = false;
  pivot.add(plume);

  return { pivot, plume };
}

function buildSolarWing(
  span: number,
  chord: number,
  solarMat: THREE.Material,
  frameMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const boomGeo = new THREE.CylinderGeometry(0.14, 0.14, span * 2, 10);
  boomGeo.rotateX(Math.PI / 2);
  const boom = new THREE.Mesh(boomGeo, frameMat);
  g.add(boom);

  for (const side of [-1, 1]) {
    const panelGeo = new THREE.BoxGeometry(chord, 0.1, span - 1.4);
    const panel = new THREE.Mesh(panelGeo, solarMat);
    panel.position.set(0, 0, side * (span * 0.5 + 0.35));
    panel.castShadow = true;
    panel.receiveShadow = true;
    g.add(panel);

    const rimGeo = new THREE.BoxGeometry(chord + 0.18, 0.16, 0.18);
    const rim = new THREE.Mesh(rimGeo, frameMat);
    rim.position.set(0, 0, side * (span - 0.15));
    g.add(rim);
  }
  return g;
}

function buildDeckInteriors(
  vessel: SpacecraftSpec,
  textures: ProceduralTextureSet,
  deckGroups: Map<number, THREE.Group>
): THREE.Group {
  const allDecks = new THREE.Group();
  allDecks.name = 'ASM_INTERNAL_DECKS';

  const roomColors: Record<string, number> = {
    command: 0x0ea5e9,
    habitation: 0x3b82f6,
    lab: 0x14b8a6,
    engineering: 0xf59e0b,
    airlock: 0x94a3b8,
    cargo: 0xd97706,
    medical: 0xec4899,
  };

  vessel.decks.forEach((deck) => {
    const dg = new THREE.Group();
    dg.name = `DECK_${deck.index}`;
    dg.position.set(deck.centerX, deck.elevationY, 0);

    // Floor slab
    const floorMat = new THREE.MeshStandardMaterial({
      map: textures.deckFloor,
      color: 0x334155,
      metalness: 0.35,
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const floorGeo =
      deck.id.includes('helios-d2') || deck.id.includes('vesper-d2')
        ? new THREE.RingGeometry(deck.width * 0.32, deck.width * 0.49, 40)
        : new THREE.BoxGeometry(deck.length, 0.14, deck.width);

    if (floorGeo instanceof THREE.RingGeometry) {
      floorGeo.rotateX(-Math.PI / 2);
    }
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    dg.add(floorMesh);

    // Subtle deck rim line
    const accentEdgeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(vessel.accentHex),
      emissive: new THREE.Color(vessel.accentHex),
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.5,
    });

    if (!(floorGeo instanceof THREE.RingGeometry)) {
      for (const s of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(deck.length, 0.08, 0.1), accentEdgeMat);
        rail.position.set(0, 0.08, s * (deck.width * 0.5 - 0.05));
        dg.add(rail);
      }
    }

    // Room bulkheads / consoles
    deck.rooms.forEach((room) => {
      const col = roomColors[room.type] ?? 0x64748b;
      const roomMat = new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.45,
        metalness: 0.3,
        transparent: true,
        opacity: 0.72,
      });
      const rH = Math.min(deck.ceilingHeight * 0.62, 1.5);
      const rGeo = new THREE.BoxGeometry(Math.max(room.length * 0.88, 0.6), rH, Math.max(room.width * 0.88, 0.6));
      const rMesh = new THREE.Mesh(rGeo, roomMat);
      rMesh.position.set(room.x, rH * 0.5 + 0.08, room.z);
      rMesh.userData.partLabel = `${deck.name} · ${room.label}`;
      dg.add(rMesh);

      // Console strip inside command/lab/engineering rooms
      if (room.type === 'command' || room.type === 'lab') {
        const consoleMat = new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: new THREE.Color(vessel.accentHex),
          emissiveIntensity: 0.55,
          roughness: 0.25,
          metalness: 0.6,
        });
        const consoleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.9, Math.min(room.width * 0.55, 2.2)), consoleMat);
        consoleMesh.position.set(room.x + room.length * 0.2, 0.52, room.z);
        dg.add(consoleMesh);
      }
    });

    deckGroups.set(deck.index, dg);
    allDecks.add(dg);
  });

  return allDecks;
}

export function buildSpacecraftMesh(
  vessel: SpacecraftSpec,
  textures: ProceduralTextureSet
): SpacecraftAssemblyHandle {
  const root = new THREE.Group();
  root.name = `${vessel.designation}_${vessel.name}`;

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const accent = new THREE.Color(vessel.accentHex);
  const hullTint = new THREE.Color(vessel.hullHex);

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: hullTint,
    map: textures.hullColor,
    roughnessMap: textures.hullRoughness,
    metalness: 0.52,
    roughness: 0.42,
    clearcoat: 0.18,
    clearcoatRoughness: 0.38,
  });

  const darkAlloyMat = new THREE.MeshStandardMaterial({
    color: 0x263142,
    metalness: 0.85,
    roughness: 0.32,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x7c8a9c,
    metalness: 0.92,
    roughness: 0.22,
  });

  const goldMliMat = new THREE.MeshStandardMaterial({
    color: 0xd4a03a,
    metalness: 0.88,
    roughness: 0.34,
  });

  const industrialArmorMat = new THREE.MeshStandardMaterial({
    color: hullTint,
    map: textures.industrialHullColor,
    bumpMap: textures.industrialHullBump,
    bumpScale: 0.16,
    metalness: 0.68,
    roughness: 0.56,
  });

  const cyanGlowMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.8,
    metalness: 0.25,
    roughness: 0.2,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: accent,
    metalness: 0.45,
    roughness: 0.32,
    emissive: accent,
    emissiveIntensity: 0.18,
  });

  const windowMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b192c,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.28,
    metalness: 0.1,
    roughness: 0.12,
    clearcoat: 1.0,
  });

  const solarMat = new THREE.MeshStandardMaterial({
    map: textures.solarColor,
    metalness: 0.65,
    roughness: 0.26,
  });

  const radiatorMat = new THREE.MeshStandardMaterial({
    map: textures.radiatorColor,
    metalness: 0.55,
    roughness: 0.52,
  });

  const nozzleInnerMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    emissive: vessel.archetype === 'fusion_courier' ? 0x38bdf8 : 0xf59e0b,
    emissiveIntensity: 0.65,
    metalness: 0.8,
    roughness: 0.25,
  });

  const plumeMat = new THREE.MeshBasicMaterial({
    color: vessel.archetype === 'fusion_courier' ? 0x67e8f9 : vessel.archetype === 'science_frigate' ? 0x38bdf8 : 0xfbbf24,
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  materialsToDispose.push(
    hullMat,
    darkAlloyMat,
    titaniumMat,
    goldMliMat,
    industrialArmorMat,
    cyanGlowMat,
    accentMat,
    windowMat,
    solarMat,
    radiatorMat,
    nozzleInnerMat,
    plumeMat
  );

  let centrifugeGroup: THREE.Group | null = null;
  let lidarGroup: THREE.Group | null = null;
  const gimbalGroups: THREE.Group[] = [];
  const plumeMeshes: THREE.Mesh[] = [];
  const solarGroups: THREE.Group[] = [];
  const doorPairs: DoorHingePair[] = [];
  const hullMeshes: THREE.Mesh[] = [];
  const deckGroups = new Map<number, THREE.Group>();
  const explodableParts: Array<{ object: THREE.Object3D; basePos: THREE.Vector3; offset: THREE.Vector3 }> = [];
  const selectableMeshes: THREE.Mesh[] = [];

  const registerExplode = (obj: THREE.Object3D, dx: number, dy: number, dz: number) => {
    explodableParts.push({
      object: obj,
      basePos: obj.position.clone(),
      offset: new THREE.Vector3(dx, dy, dz),
    });
  };

  const trackHull = (obj: THREE.Object3D) => {
    obj.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        hullMeshes.push(c as THREE.Mesh);
      }
    });
  };

  const compId = (fallbackIdx: number) => vessel.components[fallbackIdx]?.id ?? `${vessel.id}-part-${fallbackIdx}`;

  // Build archetype-specific multi-part assembly
  const L = vessel.dimensionsM.length;
  const B = vessel.dimensionsM.beam;

  // Common forward docking collar helper
  const makeDockingCollar = (x: number, y = 0, radius = 1.1) => {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.16, 1.4, 24), titaniumMat);
    ring.rotation.z = Math.PI / 2;
    ring.castShadow = true;
    g.add(ring);

    const flange = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.92, 0.14, 12, 24), accentMat);
    flange.rotation.y = Math.PI / 2;
    flange.position.x = 0.72;
    g.add(flange);

    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, 0.15, 20), darkAlloyMat);
    hatch.rotation.z = Math.PI / 2;
    hatch.position.x = 0.68;
    g.add(hatch);

    g.position.set(x, y, 0);
    return g;
  };

  // Common dorsal bay doors helper
  const makeBayDoors = (x: number, y: number, len: number, width: number): DoorHingePair => {
    const port = new THREE.Group();
    port.position.set(x, y, -width * 0.5);
    const pLeaf = new THREE.Mesh(new THREE.BoxGeometry(len, 0.22, width * 0.48), hullMat);
    pLeaf.position.set(0, 0, width * 0.24);
    pLeaf.castShadow = true;
    port.add(pLeaf);

    const starboard = new THREE.Group();
    starboard.position.set(x, y, width * 0.5);
    const sLeaf = new THREE.Mesh(new THREE.BoxGeometry(len, 0.22, width * 0.48), hullMat);
    sLeaf.position.set(0, 0, -width * 0.24);
    sLeaf.castShadow = true;
    starboard.add(sLeaf);

    root.add(port, starboard);
    trackHull(port);
    trackHull(starboard);
    return { port, starboard, maxAngle: 1.35 };
  };

  // Common lidar scanner turret
  const makeLidarTurret = (x: number, y: number, radius = 0.55) => {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.7, radius * 0.9, radius * 0.8, 16), darkAlloyMat);
    g.add(base);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), titaniumMat);
    dish.position.y = radius * 0.4;
    dish.rotation.z = -0.35;
    g.add(dish);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.28, 12, 12), windowMat);
    lens.position.set(radius * 0.45, radius * 0.75, 0);
    g.add(lens);
    g.position.set(x, y, 0);
    return g;
  };

  // ── 1. KESTREL (Crew Transport) ──
  if (vessel.archetype === 'crew_transport') {
    const crewHull = new THREE.Group();
    const nosePts = [
      new THREE.Vector2(1.15, 6.2),
      new THREE.Vector2(2.35, 3.8),
      new THREE.Vector2(2.95, 0.0),
      new THREE.Vector2(3.0, -7.2),
    ];
    const noseGeo = new THREE.LatheGeometry(nosePts, 28);
    noseGeo.rotateZ(-Math.PI / 2);
    const mainBody = new THREE.Mesh(noseGeo, hullMat);
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    crewHull.add(mainBody);

    // Side aero chines
    for (const s of [-1, 1]) {
      const chine = new THREE.Mesh(new THREE.BoxGeometry(11.0, 1.4, 1.3), darkAlloyMat);
      chine.position.set(-2.0, -0.5, s * 3.1);
      chine.rotation.x = s * 0.22;
      crewHull.add(chine);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.22, 0.16), accentMat);
      stripe.position.set(0.5, 1.0, s * 2.98);
      crewHull.add(stripe);
    }
    // Cockpit visor band
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.55, 1.4, 24, 1, true, -0.9, 1.8), windowMat);
    visor.rotation.z = Math.PI / 2;
    visor.rotation.y = Math.PI / 2;
    visor.position.set(9.4, 1.45, 0);
    crewHull.add(visor);
    crewHull.position.set(4.0, 0, 0);
    root.add(crewHull);
    trackHull(crewHull);
    registerExplode(crewHull, 0, 3.8, 0);
    tagSelectable(crewHull, compId(3), 'Pressurized Crew Cylinder', selectableMeshes);

    // Aft propulsion adapter & propellant tank core
    const aftGroup = new THREE.Group();
    const aftCyl = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 11.2, 28), darkAlloyMat);
    aftCyl.rotation.z = Math.PI / 2;
    aftCyl.castShadow = true;
    aftGroup.add(aftCyl);

    const goldRing = new THREE.Mesh(new THREE.CylinderGeometry(3.38, 3.38, 3.2, 28), goldMliMat);
    goldRing.rotation.z = Math.PI / 2;
    goldRing.position.x = -1.6;
    aftGroup.add(goldRing);
    aftGroup.position.set(-8.6, 0, 0);
    root.add(aftGroup);
    registerExplode(aftGroup, -4.5, 0, 0);

    // Forward docking ring
    const dock = makeDockingCollar(15.2, 0, 1.15);
    root.add(dock);
    registerExplode(dock, 6.2, 0, 0);
    tagSelectable(dock, compId(2), 'Forward UDC-18 Docking Ring', selectableMeshes);

    // Main tri-engine cluster
    const centerEng = buildEngineBell(1.18, 3.4, titaniumMat, nozzleInnerMat, plumeMat);
    centerEng.pivot.position.set(-15.4, 0, 0);
    root.add(centerEng.pivot);
    gimbalGroups.push(centerEng.pivot);
    plumeMeshes.push(centerEng.plume);
    registerExplode(centerEng.pivot, -7.8, 0, 0);
    tagSelectable(centerEng.pivot, compId(0), 'Center Methalox Thruster', selectableMeshes);

    for (const s of [-1, 1]) {
      const sideEng = buildEngineBell(0.84, 2.9, titaniumMat, nozzleInnerMat, plumeMat);
      sideEng.pivot.position.set(-15.1, -0.35, s * 2.25);
      root.add(sideEng.pivot);
      gimbalGroups.push(sideEng.pivot);
      plumeMeshes.push(sideEng.plume);
      registerExplode(sideEng.pivot, -7.8, -0.8, s * 2.2);
      tagSelectable(sideEng.pivot, compId(1), 'Outboard Gimballed Thrusters', selectableMeshes);
    }

    // Service bay doors
    const doors = makeBayDoors(1.5, 2.95, 5.4, 4.2);
    doorPairs.push(doors);
    tagSelectable(doors.port, compId(4), 'Service Bay Clam Doors', selectableMeshes);
    tagSelectable(doors.starboard, compId(4), 'Service Bay Clam Doors', selectableMeshes);

    // Solar wings
    const sol = buildSolarWing(9.4, 2.4, solarMat, titaniumMat);
    sol.position.set(-5.8, 0, 0);
    root.add(sol);
    solarGroups.push(sol);
    registerExplode(sol, 0, 0, 0);
    tagSelectable(sol, compId(5), 'Sun-Tracking Solar Arrays', selectableMeshes);

    // Lidar
    lidarGroup = makeLidarTurret(11.0, 2.85, 0.55);
    root.add(lidarGroup);
    tagSelectable(lidarGroup, compId(6), 'Rendezvous Lidar Dome', selectableMeshes);
  }
  // ── 2. MERIDIAN (Cislunar Cargo Tug) ──
  else if (vessel.archetype === 'cargo_tug') {
    const bridge = new THREE.Group();
    const cab = new THREE.Mesh(new THREE.BoxGeometry(8.8, 4.6, 5.8), hullMat);
    cab.castShadow = true;
    bridge.add(cab);
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.5, 2.8, 8), titaniumMat);
    nose.rotation.z = Math.PI / 2;
    nose.position.x = 5.4;
    bridge.add(nose);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.3, 4.4), windowMat);
    win.position.set(4.42, 0.85, 0);
    bridge.add(win);
    bridge.position.set(16.0, 1.2, 0);
    root.add(bridge);
    trackHull(bridge);
    registerExplode(bridge, 6.0, 2.2, 0);

    // Open hex-truss cargo spine
    const truss = new THREE.Group();
    for (const [ry, rz] of [
      [2.6, 2.8],
      [2.6, -2.8],
      [-2.6, 2.8],
      [-2.6, -2.8],
    ]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(28.0, 0.48, 0.48), titaniumMat);
      rail.position.set(-1.5, ry, rz);
      truss.add(rail);
    }
    for (let x = -13; x <= 10; x += 4.6) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5.4, 5.8), darkAlloyMat);
      frame.position.set(x, 0, 0);
      truss.add(frame);
    }
    root.add(truss);
    tagSelectable(truss, compId(0), 'Primary Cargo Hex-Truss', selectableMeshes);

    // 4 Modular Freight Pods
    const pods = new THREE.Group();
    for (const x of [-6.8, -1.8, 3.2, 8.2]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(4.1, 3.6, 4.6), x % 2 === 0 ? goldMliMat : hullMat);
      pod.position.set(x, 0.1, 0);
      pod.castShadow = true;
      pods.add(pod);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.72, 4.72), accentMat);
      band.position.set(x, 0.1, 0);
      pods.add(band);
    }
    root.add(pods);
    trackHull(pods);
    registerExplode(pods, 0, 4.5, 0);
    tagSelectable(pods, compId(2), 'Standard Freight Pods', selectableMeshes);

    // Aft engine frame & quad cluster
    const engBlock = new THREE.Mesh(new THREE.BoxGeometry(4.8, 6.2, 6.2), darkAlloyMat);
    engBlock.position.set(-17.8, 0, 0);
    root.add(engBlock);
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const eng = buildEngineBell(1.05, 3.6, titaniumMat, nozzleInnerMat, plumeMat);
        eng.pivot.position.set(-21.8, sy * 1.65, sz * 1.65);
        root.add(eng.pivot);
        gimbalGroups.push(eng.pivot);
        plumeMeshes.push(eng.plume);
        registerExplode(eng.pivot, -7.5, sy * 1.2, sz * 1.2);
        tagSelectable(eng.pivot, compId(1), 'Quad Booster Array', selectableMeshes);
      }
    }

    const sol = buildSolarWing(12.2, 2.8, solarMat, titaniumMat);
    sol.position.set(-12.8, 0, 0);
    root.add(sol);
    solarGroups.push(sol);
    tagSelectable(sol, compId(3), 'High-Power Solar Array Wings', selectableMeshes);

    const dock = makeDockingCollar(22.2, 1.2, 1.05);
    root.add(dock);
    lidarGroup = makeLidarTurret(17.8, 4.0, 0.58);
    root.add(lidarGroup);
  }
  // ── 3. HELIOS (Deep-Space Science Frigate) ──
  else if (vessel.archetype === 'science_frigate') {
    // Central spine truss
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, L - 16, 16), darkAlloyMat);
    spine.rotation.z = Math.PI / 2;
    root.add(spine);

    // Forward Observatory & Command Pod
    const fwd = new THREE.Group();
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.9, 15.0, 24), hullMat);
    pod.rotation.z = Math.PI / 2;
    pod.castShadow = true;
    fwd.add(pod);
    const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 4.4), windowMat);
    bridgeWin.position.set(6.2, 2.2, 0);
    fwd.add(bridgeWin);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3.1, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), hullMat);
    dome.rotation.z = -Math.PI / 2;
    dome.position.x = 7.5;
    fwd.add(dome);
    fwd.position.set(25.0, 0, 0);
    root.add(fwd);
    trackHull(fwd);
    registerExplode(fwd, 7.0, 3.2, 0);

    // Forward docking ring
    root.add(makeDockingCollar(36.0, 0, 1.2));

    // Rotating Centrifuge Habitation Ring
    centrifugeGroup = new THREE.Group();
    centrifugeGroup.position.set(6.5, 0, 0);
    const torusGeo = new THREE.TorusGeometry(9.6, 1.95, 18, 48);
    torusGeo.rotateY(Math.PI / 2);
    const ringMesh = new THREE.Mesh(torusGeo, hullMat);
    ringMesh.castShadow = true;
    ringMesh.receiveShadow = true;
    centrifugeGroup.add(ringMesh);
    const ringBand = new THREE.Mesh(new THREE.TorusGeometry(11.55, 0.16, 10, 48), accentMat);
    ringBand.rotation.y = Math.PI / 2;
    centrifugeGroup.add(ringBand);
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 18.8, 12), titaniumMat);
      spoke.rotation.x = (i * Math.PI) / 2;
      centrifugeGroup.add(spoke);
    }
    root.add(centrifugeGroup);
    trackHull(centrifugeGroup);
    registerExplode(centrifugeGroup, 0, 5.2, 0);
    tagSelectable(centrifugeGroup, compId(0), 'Centrifuge Habitation Ring', selectableMeshes);

    // Science Lab Module
    const lab = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 18.5, 24), hullMat);
    lab.rotation.z = Math.PI / 2;
    lab.position.set(-10.5, 0, 0);
    lab.castShadow = true;
    root.add(lab);
    trackHull(lab);
    registerExplode(lab, 0, -4.0, 0);

    // Reactor shadow shield & radiators
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.2, 2.2, 24), darkAlloyMat);
    shield.rotation.z = Math.PI / 2;
    shield.position.set(-21.2, 0, 0);
    root.add(shield);

    const radGroup = new THREE.Group();
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.24, 9.2), radiatorMat);
      wing.position.set(-27.0, 0, s * 7.8);
      radGroup.add(wing);
      const manifold = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 15.8, 10), goldMliMat);
      manifold.rotation.z = Math.PI / 2;
      manifold.position.set(-27.0, 0.22, s * 3.4);
      radGroup.add(manifold);
    }
    root.add(radGroup);
    registerExplode(radGroup, 0, 0, 0);
    tagSelectable(radGroup, compId(2), 'Droplet-Sheet Radiator Wings', selectableMeshes);

    // Aft reactor core & NTR cluster
    const core = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.4, 11.5, 20), goldMliMat);
    core.rotation.z = Math.PI / 2;
    core.position.set(-30.5, 0, 0);
    root.add(core);

    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3;
      const eng = buildEngineBell(1.45, 5.2, titaniumMat, nozzleInnerMat, plumeMat);
      eng.pivot.position.set(-38.8, Math.sin(ang) * 2.1, Math.cos(ang) * 2.1);
      root.add(eng.pivot);
      gimbalGroups.push(eng.pivot);
      plumeMeshes.push(eng.plume);
      registerExplode(eng.pivot, -8.0, Math.sin(ang) * 1.5, Math.cos(ang) * 1.5);
      tagSelectable(eng.pivot, compId(1), 'Tri-Nozzle Nuclear Thermal Cluster', selectableMeshes);
    }

    const doors = makeBayDoors(-10.5, 3.45, 6.8, 4.4);
    doorPairs.push(doors);
    lidarGroup = makeLidarTurret(24.0, 4.2, 1.35);
    root.add(lidarGroup);
    tagSelectable(lidarGroup, compId(3), 'High-Gain Ka-Band Dish & Lidar', selectableMeshes);
  }
  // ── 4. BOREAL (Lunar Surface Lander — vertical oriented, scaled to fit) ──
  else if (vessel.archetype === 'lunar_lander') {
    const cabin = new THREE.Group();
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.1, 6.4, 24), hullMat);
    upper.castShadow = true;
    cabin.add(upper);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.6, 1.8, 20), titaniumMat);
    cap.position.y = 4.0;
    cabin.add(cap);
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 3.4), windowMat);
    win.position.set(2.2, 0.8, 0);
    win.rotation.z = -0.3;
    cabin.add(win);
    cabin.position.set(0, 4.4, 0);
    root.add(cabin);
    trackHull(cabin);
    registerExplode(cabin, 0, 5.2, 0);
    tagSelectable(cabin, compId(0), 'Surface Pressurized Cabin', selectableMeshes);

    // Descent tank bay
    const descent = new THREE.Group();
    const deckBox = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 3.8, 8), goldMliMat);
    deckBox.castShadow = true;
    descent.add(deckBox);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const tank = new THREE.Mesh(new THREE.SphereGeometry(1.85, 20, 16), hullMat);
      tank.position.set(Math.cos(a) * 2.4, -0.4, Math.sin(a) * 2.4);
      descent.add(tank);
    }
    descent.position.set(0, -1.2, 0);
    root.add(descent);
    registerExplode(descent, 0, 0, 0);

    // Four wide-stance landing legs
    const gearGroup = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const leg = new THREE.Group();
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 7.6, 10), titaniumMat);
      strut.position.set(5.1, -3.6, 0);
      strut.rotation.z = 0.48;
      leg.add(strut);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 0.35, 16), darkAlloyMat);
      pad.position.set(6.75, -7.1, 0);
      leg.add(pad);
      leg.rotation.y = a;
      gearGroup.add(leg);
    }
    root.add(gearGroup);
    registerExplode(gearGroup, 0, -4.5, 0);
    tagSelectable(gearGroup, compId(2), 'Four-Leg Landing Gear', selectableMeshes);

    // Descent engines (pointing down, gimballed)
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const eng = buildEngineBell(0.75, 2.6, titaniumMat, nozzleInnerMat, plumeMat);
      eng.pivot.rotation.z = Math.PI / 2; // Open -Y
      eng.pivot.position.set(Math.cos(a) * 1.4, -4.6, Math.sin(a) * 1.4);
      root.add(eng.pivot);
      gimbalGroups.push(eng.pivot);
      plumeMeshes.push(eng.plume);
      tagSelectable(eng.pivot, compId(1), 'Throttleable Descent Engines', selectableMeshes);
    }

    const sol = buildSolarWing(7.4, 1.8, solarMat, titaniumMat);
    sol.position.set(0, 6.4, 0);
    root.add(sol);
    solarGroups.push(sol);

    lidarGroup = makeLidarTurret(0, 9.2, 0.55);
    root.add(lidarGroup);
  }
  // ── 5. VALENCE (Fuel Depot & Cryo Tanker) ──
  else if (vessel.archetype === 'cryo_tanker') {
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 56.0, 14), darkAlloyMat);
    spine.rotation.z = Math.PI / 2;
    root.add(spine);

    const tanks = new THREE.Group();
    const xs = [-14, -2, 10];
    for (const x of xs) {
      for (const s of [-1, 1]) {
        const sphere = new THREE.Mesh(new THREE.SphereGeometry(5.1, 28, 22), x === 10 ? hullMat : goldMliMat);
        sphere.position.set(x, 0, s * 5.2);
        sphere.castShadow = true;
        tanks.add(sphere);
        const strap = new THREE.Mesh(new THREE.TorusGeometry(5.14, 0.16, 8, 32), titaniumMat);
        strap.position.set(x, 0, s * 5.2);
        tanks.add(strap);
      }
    }
    root.add(tanks);
    trackHull(tanks);
    registerExplode(tanks, 0, 4.8, 0);
    tagSelectable(tanks, compId(0), 'Spherical Zero-Boiloff Tank Array', selectableMeshes);

    // Transfer control pod & dual docking booms
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 9.2, 20), hullMat);
    pod.rotation.z = Math.PI / 2;
    pod.position.set(22.5, 0, 0);
    root.add(pod);
    trackHull(pod);
    root.add(makeDockingCollar(29.8, 0, 1.2));
    root.add(makeDockingCollar(-29.8, 0, 1.2).rotateY(Math.PI));

    const sol = buildSolarWing(11.4, 2.6, solarMat, titaniumMat);
    sol.position.set(-22.0, 0, 0);
    root.add(sol);
    solarGroups.push(sol);
    tagSelectable(sol, compId(1), 'Dual Cryo-Cooler Solar Wings', selectableMeshes);

    const hallRing = new THREE.Group();
    const hTorus = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.55, 14, 32), titaniumMat);
    hTorus.rotation.y = Math.PI / 2;
    hallRing.add(hTorus);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const eng = buildEngineBell(0.65, 1.8, titaniumMat, nozzleInnerMat, plumeMat);
      eng.pivot.position.set(-0.6, Math.sin(a) * 3.2, Math.cos(a) * 3.2);
      hallRing.add(eng.pivot);
      gimbalGroups.push(eng.pivot);
      plumeMeshes.push(eng.plume);
    }
    hallRing.position.set(-27.8, 0, 0);
    root.add(hallRing);
    tagSelectable(hallRing, compId(2), 'Hall-Effect Station Keeping Ring', selectableMeshes);

    lidarGroup = makeLidarTurret(22.5, 3.0, 0.6);
    root.add(lidarGroup);
  }
  // ── 6. HEAVY CRUISER / DREADNOUGHT (AV-07 Bastion — weathered industrial greebled flagship) ──
  else if (vessel.archetype === 'heavy_cruiser') {
    const cyanPlumeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    materialsToDispose.push(cyanPlumeMat);

    // 1. Heavy Armored Forward Bulkhead & Recessed Docking Bay
    const bowGroup = new THREE.Group();
    const bowMain = new THREE.Mesh(new THREE.BoxGeometry(28.0, 14.2, 16.4), industrialArmorMat);
    bowMain.castShadow = true;
    bowMain.receiveShadow = true;
    bowGroup.add(bowMain);

    // Stepped upper/lower bow cheek armor slabs
    for (const s of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(24.0, 11.4, 2.8), industrialArmorMat);
      cheek.position.set(-1.0, 0, s * 9.0);
      cheek.castShadow = true;
      bowGroup.add(cheek);

      const cheekRib = new THREE.Mesh(new THREE.BoxGeometry(26.0, 1.4, 1.2), darkAlloyMat);
      cheekRib.position.set(0.5, 4.2, s * 10.2);
      bowGroup.add(cheekRib);
      const cheekRibLo = new THREE.Mesh(new THREE.BoxGeometry(26.0, 1.4, 1.2), darkAlloyMat);
      cheekRibLo.position.set(0.5, -4.2, s * 10.2);
      bowGroup.add(cheekRibLo);

      // Glowing cyan flank slit strip
      const slit = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.55, 0.25), cyanGlowMat);
      slit.position.set(2.0, 1.8, s * 10.45);
      bowGroup.add(slit);
      const slitLo = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.45, 0.25), cyanGlowMat);
      slitLo.position.set(-4.5, -2.0, s * 10.45);
      bowGroup.add(slitLo);
    }

    // Recessed armored forward launch/docking bay opening
    const bayRecess = new THREE.Mesh(new THREE.BoxGeometry(3.2, 6.8, 7.6), darkAlloyMat);
    bayRecess.position.set(13.2, 0, 0);
    bowGroup.add(bayRecess);
    const bayGlow = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.8, 5.4), cyanGlowMat);
    bayGlow.position.set(13.9, 0, 0);
    bowGroup.add(bayGlow);
    // Forward heavy clamp spars
    for (const s of [-1, 1]) {
      const spar = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.1, 1.0), titaniumMat);
      spar.position.set(16.6, -4.4, s * 3.8);
      bowGroup.add(spar);
      const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 8.5, 10), titaniumMat);
      gunBarrel.rotation.z = Math.PI / 2;
      gunBarrel.position.set(16.8, 2.8, s * 5.2);
      bowGroup.add(gunBarrel);
    }
    bowGroup.position.set(38.0, 0, 0);
    root.add(bowGroup);
    trackHull(bowGroup);
    registerExplode(bowGroup, 14.0, 0, 0);
    tagSelectable(bowGroup, compId(0), 'Forward Armored Bulkhead & Launch Bay', selectableMeshes);

    // 2. Central Ribbed Engineering Core & Lateral Reactor Rings
    const coreGroup = new THREE.Group();
    const coreHull = new THREE.Mesh(new THREE.BoxGeometry(44.0, 15.6, 20.6), industrialArmorMat);
    coreHull.castShadow = true;
    coreHull.receiveShadow = true;
    coreGroup.add(coreHull);

    // External vertical structural exoskeleton ribs along core hull
    for (let x = -20; x <= 20; x += 4.0) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(1.1, 17.0, 22.0), darkAlloyMat);
      rib.position.set(x, 0, 0);
      rib.castShadow = true;
      coreGroup.add(rib);
    }

    // Exposed external cooling conduit pipes & prominent glowing cyan side reactor rings
    for (const s of [-1, 1]) {
      for (const py of [-3.6, -5.0, 3.6, 5.2]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 42.0, 10), titaniumMat);
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(0, py, s * 11.2);
        coreGroup.add(pipe);
      }
      // Circular reactor conduit ring mounted on port & starboard flanks
      const ringFrame = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.72, 12, 8), darkAlloyMat);
      ringFrame.position.set(-4.0, 0, s * 10.8);
      coreGroup.add(ringFrame);
      const ringGlow = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.38, 10, 24), cyanGlowMat);
      ringGlow.position.set(-4.0, 0, s * 11.1);
      coreGroup.add(ringGlow);
      const ringHub = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 1.2, 12), titaniumMat);
      ringHub.rotation.x = Math.PI / 2;
      ringHub.position.set(-4.0, 0, s * 10.9);
      coreGroup.add(ringHub);
      const hubCore = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.4, 16), cyanGlowMat);
      hubCore.rotation.x = Math.PI / 2;
      hubCore.position.set(-4.0, 0, s * 11.1);
      coreGroup.add(hubCore);

      // Side armor keel pods beneath hull
      const keel = new THREE.Mesh(new THREE.BoxGeometry(22.0, 3.2, 4.4), darkAlloyMat);
      keel.position.set(-6.0, -8.8, s * 6.0);
      coreGroup.add(keel);
      const keelGlow = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.55, 0.3), cyanGlowMat);
      keelGlow.position.set(-6.0, -8.8, s * 8.3);
      coreGroup.add(keelGlow);
    }

    // 3. Dense Procedural Industrial Greebling via single-draw-call InstancedMesh
    const greebleCount = 240;
    const greebleGeo = new THREE.BoxGeometry(1, 1, 1);
    const greebleInst = new THREE.InstancedMesh(greebleGeo, darkAlloyMat, greebleCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < greebleCount; i++) {
      const face = i % 4;
      const sx = 1.6 + ((i * 19) % 52) * 0.08;
      const sy = 0.8 + ((i * 29) % 34) * 0.06;
      const sz = 0.9 + ((i * 13) % 30) * 0.05;
      const gx = -20.5 + ((i * 37) % 100) * 0.41;
      if (face === 0 || face === 1) {
        const s = face === 0 ? 1 : -1;
        dummy.position.set(gx, (((i * 23) % 100) / 100 - 0.5) * 12.6, s * (10.5 + sz * 0.3));
      } else {
        const s = face === 2 ? 1 : -1;
        dummy.position.set(gx, s * (7.9 + sy * 0.3), (((i * 41) % 100) / 100 - 0.5) * 17.5);
      }
      dummy.scale.set(sx, sy, sz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      greebleInst.setMatrixAt(i, dummy.matrix);
    }
    greebleInst.instanceMatrix.needsUpdate = true;
    coreGroup.add(greebleInst);

    coreGroup.position.set(2.0, 0, 0);
    root.add(coreGroup);
    trackHull(coreGroup);
    registerExplode(coreGroup, 0, 0, 0);
    tagSelectable(coreGroup, compId(1), 'Ribbed Core Hull & Lateral Reactor Conduits', selectableMeshes);

    // 4. Raised Dorsal Command Superstructure, Radar Dishes & Vertical Antenna Mast Forest
    const bridgeGroup = new THREE.Group();
    const deckA = new THREE.Mesh(new THREE.BoxGeometry(20.0, 4.4, 13.6), industrialArmorMat);
    deckA.position.set(0, 2.2, 0);
    deckA.castShadow = true;
    bridgeGroup.add(deckA);

    const deckB = new THREE.Mesh(new THREE.BoxGeometry(12.8, 3.8, 10.2), industrialArmorMat);
    deckB.position.set(-2.0, 6.2, 0);
    deckB.castShadow = true;
    bridgeGroup.add(deckB);

    const bridgeCrown = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.4, 8.8), darkAlloyMat);
    bridgeCrown.position.set(-1.5, 9.1, 0);
    bridgeGroup.add(bridgeCrown);

    // Panoramic cyan bridge visor band
    const bridgeVisor = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.72, 9.1), cyanGlowMat);
    bridgeVisor.position.set(-1.4, 9.1, 0);
    bridgeGroup.add(bridgeVisor);

    // Twin upper sensor dishes
    const dishMast = makeLidarTurret(-2.0, 10.4, 1.85);
    bridgeGroup.add(dishMast);
    lidarGroup = dishMast;

    const dish2 = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
      titaniumMat
    );
    dish2.position.set(5.2, 5.4, -3.4);
    dish2.rotation.z = -0.5;
    bridgeGroup.add(dish2);

    // Forest of 14 thin tall vertical comms/sensor masts (signature silhouette from Image 1)
    const mastGeo = new THREE.CylinderGeometry(0.08, 0.14, 1, 6);
    const masts = new THREE.InstancedMesh(mastGeo, titaniumMat, 14);
    for (let i = 0; i < 14; i++) {
      const mh = 8.0 + ((i * 17) % 14);
      const mx = -8.5 + (i % 7) * 2.8;
      const mz = (i < 7 ? -1 : 1) * (1.8 + ((i * 7) % 4) * 1.1);
      dummy.position.set(mx, 9.2 + mh * 0.5, mz);
      dummy.scale.set(1, mh, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      masts.setMatrixAt(i, dummy.matrix);
    }
    masts.instanceMatrix.needsUpdate = true;
    bridgeGroup.add(masts);

    bridgeGroup.position.set(-4.0, 7.8, 0);
    root.add(bridgeGroup);
    trackHull(bridgeGroup);
    registerExplode(bridgeGroup, -2.0, 9.5, 0);
    tagSelectable(bridgeGroup, compId(3), 'Dorsal Command Tower & Sensor Masts', selectableMeshes);

    // 5. Aft Twin Massive Recessed Cyan Toroidal Fusion Nacelles + 4 Flank Thrusters
    const aftDrive = new THREE.Group();
    const aftFrame = new THREE.Mesh(new THREE.BoxGeometry(24.0, 18.2, 24.4), industrialArmorMat);
    aftFrame.castShadow = true;
    aftFrame.receiveShadow = true;
    aftDrive.add(aftFrame);

    // Cantilevered upper & lower stern armor overhangs (Image 1 silhouette)
    const topDeck = new THREE.Mesh(new THREE.BoxGeometry(29.0, 3.4, 21.8), industrialArmorMat);
    topDeck.position.set(-3.5, 9.8, 0);
    topDeck.castShadow = true;
    aftDrive.add(topDeck);

    const botKeel = new THREE.Mesh(new THREE.BoxGeometry(24.0, 2.8, 17.6), darkAlloyMat);
    botKeel.position.set(-2.5, -9.8, 0);
    aftDrive.add(botKeel);

    // Twin massive glowing cyan toroidal plasma/fusion engine nacelles
    for (const s of [-1, 1]) {
      const nacelle = new THREE.Group();
      nacelle.position.set(-14.2, -0.4, s * 6.0);

      // Outer armored turbine shroud
      const shroud = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 4.9, 8.6, 24, 1, true), darkAlloyMat);
      shroud.rotation.z = Math.PI / 2;
      nacelle.add(shroud);

      // Layered concentric glowing cyan containment rings
      for (const rx of [-3.6, -2.1, -0.6]) {
        const ringR = rx === -3.6 ? 4.8 : rx === -2.1 ? 4.2 : 3.5;
        const cRing = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.42, 12, 32), cyanGlowMat);
        cRing.rotation.y = Math.PI / 2;
        cRing.position.x = rx;
        nacelle.add(cRing);
      }

      // Armored turbine ribs framing the glowing core
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI * 2) / 8;
        const vane = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.55, 1.35), titaniumMat);
        vane.position.set(-1.8, Math.sin(ang) * 4.7, Math.cos(ang) * 4.7);
        vane.rotation.x = ang;
        nacelle.add(vane);
      }

      // Deep glowing core disc
      const coreDisc = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.8, 24), cyanGlowMat);
      coreDisc.rotation.z = Math.PI / 2;
      coreDisc.position.x = 0.6;
      nacelle.add(coreDisc);

      // Dynamic throttle-scaled cyan plasma plume
      const plumeGeo = new THREE.ConeGeometry(4.6, 28.0, 24, 1, true);
      plumeGeo.rotateZ(Math.PI / 2);
      plumeGeo.translate(-17.8, 0, 0);
      const plume = new THREE.Mesh(plumeGeo, cyanPlumeMat);
      plume.visible = false;
      nacelle.add(plume);

      aftDrive.add(nacelle);
      gimbalGroups.push(nacelle);
      plumeMeshes.push(plume);
    }

    // 4 Flanking Auxiliary Ion Thrusters around stern cheeks (Image 2 silhouette)
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const aux = buildEngineBell(1.85, 5.2, titaniumMat, cyanGlowMat, cyanPlumeMat);
        aux.pivot.position.set(-13.8, sy * 5.8, sz * 10.6);
        aftDrive.add(aux.pivot);
        gimbalGroups.push(aux.pivot);
        plumeMeshes.push(aux.plume);
      }
    }

    aftDrive.position.set(-34.0, 0, 0);
    root.add(aftDrive);
    trackHull(aftDrive);
    registerExplode(aftDrive, -16.0, 0, 0);
    tagSelectable(aftDrive, compId(2), 'Twin Toroidal Fusion Nacelles', selectableMeshes);

    // Dorsal Cargo/Shuttle Bay Doors
    const doors = makeBayDoors(18.0, 7.2, 12.0, 8.8);
    doorPairs.push(doors);
    tagSelectable(doors.port, compId(4), 'Armored Shuttle Bay Doors', selectableMeshes);
    tagSelectable(doors.starboard, compId(4), 'Armored Shuttle Bay Doors', selectableMeshes);
  }
  // ── 7. VESPER (Long-Range Fusion Courier) ──
  else {
    // Sleek central truss spine
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.2, L - 20, 18), darkAlloyMat);
    spine.rotation.z = Math.PI / 2;
    root.add(spine);

    // Forward nose & command deck
    const fwd = new THREE.Group();
    const nose = new THREE.Mesh(new THREE.ConeGeometry(4.2, 16.0, 24), hullMat);
    nose.rotation.z = -Math.PI / 2;
    nose.position.x = 44.0;
    nose.castShadow = true;
    fwd.add(nose);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 14.0, 24), hullMat);
    body.rotation.z = Math.PI / 2;
    body.position.x = 30.0;
    fwd.add(body);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 4.8), windowMat);
    visor.position.set(36.0, 3.1, 0);
    fwd.add(visor);
    root.add(fwd);
    trackHull(fwd);
    registerExplode(fwd, 9.0, 2.8, 0);

    // Large dual-spoke centrifuge ring
    centrifugeGroup = new THREE.Group();
    centrifugeGroup.position.set(18.0, 0, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(11.4, 2.2, 18, 56), hullMat);
    ring.rotation.y = Math.PI / 2;
    ring.castShadow = true;
    centrifugeGroup.add(ring);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(13.6, 0.2, 10, 56), accentMat);
    trim.rotation.y = Math.PI / 2;
    centrifugeGroup.add(trim);
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 22.0, 10), titaniumMat);
      sp.rotation.x = (i * Math.PI) / 3;
      centrifugeGroup.add(sp);
    }
    root.add(centrifugeGroup);
    trackHull(centrifugeGroup);
    registerExplode(centrifugeGroup, 0, 5.8, 0);
    tagSelectable(centrifugeGroup, compId(1), 'Dual-Spoke Centrifuge Ring', selectableMeshes);

    // Cargo vault & cryo tanks
    const vault = new THREE.Mesh(new THREE.BoxGeometry(18.0, 6.2, 7.6), hullMat);
    vault.position.set(-2.0, 0, 0);
    vault.castShadow = true;
    root.add(vault);
    trackHull(vault);
    registerExplode(vault, 0, -4.5, 0);

    const cryo = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 18.0, 24), goldMliMat);
    cryo.rotation.z = Math.PI / 2;
    cryo.position.set(-21.0, 0, 0);
    root.add(cryo);

    // High-temp radiator wings
    const rads = new THREE.Group();
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(24.0, 0.3, 10.6), radiatorMat);
      wing.position.set(-23.0, 0, s * 9.8);
      rads.add(wing);
    }
    root.add(rads);
    tagSelectable(rads, compId(2), 'High-Temp Liquid-Metal Radiators', selectableMeshes);

    // Magnetic mirror fusion drive + HTS coils
    const drive = new THREE.Group();
    for (const cx of [-34, -38.5, -43, -47.5]) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.62, 14, 36), accentMat);
      coil.rotation.y = Math.PI / 2;
      coil.position.x = cx;
      drive.add(coil);
    }
    const chamber = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.6, 15.0, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 })
    );
    chamber.rotation.z = Math.PI / 2;
    chamber.position.x = -41.0;
    drive.add(chamber);

    const magNozzle = buildEngineBell(4.2, 8.2, titaniumMat, nozzleInnerMat, plumeMat);
    magNozzle.pivot.position.set(-51.5, 0, 0);
    drive.add(magNozzle.pivot);
    gimbalGroups.push(magNozzle.pivot);
    plumeMeshes.push(magNozzle.plume);
    root.add(drive);
    registerExplode(drive, -9.5, 0, 0);
    tagSelectable(drive, compId(0), 'D-3He Magnetic Mirror Drive', selectableMeshes);

    const doors = makeBayDoors(-2.0, 3.25, 10.5, 5.8);
    doorPairs.push(doors);
    lidarGroup = makeLidarTurret(32.0, 4.9, 1.2);
    root.add(lidarGroup);
  }

  // Add modular hardpoint attachments (turrets, cargo pods, extra fusion nacelles, auxiliary reactors)
  if (vessel.hardpoints && vessel.hardpoints.length > 0) {
    const H = vessel.dimensionsM.height;
    const scale = Math.max(0.55, Math.min(2.2, Math.max(L, B) / 48));
    const slotTransform: Record<string, { pos: [number, number, number]; rotY?: number; explode: [number, number, number] }> = {
      dorsal_fwd: { pos: [L * 0.22, H * 0.36 + 0.9 * scale, 0], explode: [2, 6, 0] },
      dorsal_aft: { pos: [-L * 0.16, H * 0.36 + 0.9 * scale, 0], explode: [-2, 6, 0] },
      ventral_mid: { pos: [0, -H * 0.4 - 0.9 * scale, 0], explode: [0, -6.5, 0] },
      port_wing: { pos: [0, 0, -B * 0.48 - 1.4 * scale], explode: [0, 0, -6.5] },
      stbd_wing: { pos: [0, 0, B * 0.48 + 1.4 * scale], explode: [0, 0, 6.5] },
      aft_aux: { pos: [-L * 0.44, 1.4 * scale, 0], explode: [-7, 2.5, 0] },
    };

    const hpHaloMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    materialsToDispose.push(hpHaloMat);

    const hpGlowMat = new THREE.MeshStandardMaterial({
      color: 0xa5f3fc,
      emissive: accent,
      emissiveIntensity: 2.2,
      roughness: 0.18,
      metalness: 0.2,
    });
    materialsToDispose.push(hpGlowMat);

    vessel.hardpoints.forEach((hp) => {
      const cfg = slotTransform[hp.slot] ?? { pos: [0, H * 0.42, 0], explode: [0, 5, 0] };
      const g = new THREE.Group();
      g.name = `HP_${hp.slot.toUpperCase()}_${hp.kind.toUpperCase()}`;

      // Mounting pylon collar
      const pylon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95 * scale, 1.25 * scale, 1.1 * scale, 10),
        darkAlloyMat
      );
      pylon.position.y = hp.slot === 'ventral_mid' ? 0.5 * scale : -0.5 * scale;
      g.add(pylon);

      if (hp.kind === 'turret') {
        const housing = new THREE.Mesh(
          new THREE.BoxGeometry(2.6 * scale, 1.25 * scale, 2.1 * scale),
          industrialArmorMat
        );
        housing.castShadow = true;
        g.add(housing);
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.75 * scale, 1.05 * scale, 0.55 * scale, 8),
          darkAlloyMat
        );
        cap.position.y = 0.8 * scale;
        g.add(cap);
        for (const s of [-0.42, 0.42]) {
          const barrel = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14 * scale, 0.18 * scale, 4.4 * scale, 8),
            titaniumMat
          );
          barrel.rotation.z = Math.PI / 2;
          barrel.position.set(2.4 * scale, 0.1 * scale, s * scale);
          g.add(barrel);
        }
        const sensor = new THREE.Mesh(
          new THREE.BoxGeometry(0.55 * scale, 0.35 * scale, 1.0 * scale),
          hpGlowMat
        );
        sensor.position.set(1.22 * scale, 0.35 * scale, 0);
        g.add(sensor);
      } else if (hp.kind === 'cargo_pod') {
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(5.6 * scale, 2.2 * scale, 2.8 * scale),
          goldMliMat
        );
        body.castShadow = true;
        g.add(body);
        for (const bx of [-2.0, 0, 2.0]) {
          const strap = new THREE.Mesh(
            new THREE.BoxGeometry(0.38 * scale, 2.38 * scale, 2.98 * scale),
            titaniumMat
          );
          strap.position.x = bx * scale;
          g.add(strap);
        }
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(4.6 * scale, 0.18 * scale, 3.02 * scale),
          hpGlowMat
        );
        strip.position.y = 0.35 * scale;
        g.add(strip);
      } else if (hp.kind === 'nacelle') {
        const shroud = new THREE.Mesh(
          new THREE.CylinderGeometry(1.45 * scale, 1.25 * scale, 5.8 * scale, 18),
          darkAlloyMat
        );
        shroud.rotation.z = Math.PI / 2;
        shroud.castShadow = true;
        g.add(shroud);
        const noseCap = new THREE.Mesh(
          new THREE.SphereGeometry(1.25 * scale, 16, 12),
          titaniumMat
        );
        noseCap.scale.set(1.3, 0.9, 0.9);
        noseCap.position.x = 2.8 * scale;
        g.add(noseCap);
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.22 * scale, 0.22 * scale, 10, 24),
          hpGlowMat
        );
        ring.rotation.y = Math.PI / 2;
        ring.position.x = -2.65 * scale;
        g.add(ring);
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(1.75 * scale, 14, 12),
          hpHaloMat
        );
        halo.position.x = -2.85 * scale;
        g.add(halo);
        const plumeGeo = new THREE.ConeGeometry(1.15 * scale, 8.2 * scale, 16, 1, true);
        plumeGeo.rotateZ(Math.PI / 2);
        plumeGeo.translate(-6.9 * scale, 0, 0);
        const plume = new THREE.Mesh(plumeGeo, plumeMat);
        plume.visible = false;
        g.add(plume);
        plumeMeshes.push(plume);
      } else {
        // Auxiliary reactor core with glowing plasma cylinder & cooling fins
        const core = new THREE.Mesh(
          new THREE.CylinderGeometry(1.2 * scale, 1.2 * scale, 3.8 * scale, 16),
          hpGlowMat
        );
        core.rotation.z = Math.PI / 2;
        g.add(core);
        const halo = new THREE.Mesh(
          new THREE.CylinderGeometry(1.65 * scale, 1.65 * scale, 4.1 * scale, 16),
          hpHaloMat
        );
        halo.rotation.z = Math.PI / 2;
        g.add(halo);
        for (const cx of [-1.2, 0, 1.2]) {
          const cage = new THREE.Mesh(
            new THREE.TorusGeometry(1.55 * scale, 0.2 * scale, 10, 16),
            darkAlloyMat
          );
          cage.rotation.y = Math.PI / 2;
          cage.position.x = cx * scale;
          g.add(cage);
        }
        for (const s of [-1, 1]) {
          const fin = new THREE.Mesh(
            new THREE.BoxGeometry(3.4 * scale, 0.16 * scale, 1.8 * scale),
            radiatorMat
          );
          fin.position.set(0, 0.9 * scale, s * 1.9 * scale);
          g.add(fin);
        }
      }

      g.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      root.add(g);
      trackHull(g);
      registerExplode(g, cfg.explode[0], cfg.explode[1], cfg.explode[2]);
      tagSelectable(g, hp.id, hp.label, selectableMeshes);
    });
  }

  // Mount Deployable Surface Rover & Descent Stage Cradle beneath ventral bay
  const roverGroup = new THREE.Group();
  roverGroup.name = 'SUBSYSTEM_SURFACE_ROVER_DESCENT_STAGE';
  const roverScale = Math.max(0.48, Math.min(1.35, B / 15));
  const mountY = vessel.archetype === 'lunar_lander' ? -4.4 : -Math.max(vessel.dimensionsM.height * 0.42, 3.0);
  const mountX = vessel.archetype === 'lunar_lander' ? 0 : Math.min(L * 0.08, 6.0);
  roverGroup.position.set(mountX, mountY, 0);

  const descentStage = new THREE.Group();
  descentStage.name = 'ROVER_DESCENT_STAGE';
  const roverBodyGrp = new THREE.Group();
  roverBodyGrp.name = 'SURFACE_ROVER_CHASSIS';

  const roverRetroMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materialsToDispose.push(roverRetroMat);

  const roverWheelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.55,
    roughness: 0.78,
  });
  materialsToDispose.push(roverWheelMat);

  const roverSolarMat = new THREE.MeshStandardMaterial({
    color: 0x0f2a52,
    metalness: 0.65,
    roughness: 0.28,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.35,
  });
  materialsToDispose.push(roverSolarMat);

  const roverLensMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.8,
    roughness: 0.15,
    metalness: 0.2,
  });
  materialsToDispose.push(roverLensMat);

  // Descent stage octagonal cradle + gold thermal blanket
  const cradleBody = new THREE.Mesh(
    new THREE.BoxGeometry(3.8 * roverScale, 0.85 * roverScale, 2.7 * roverScale),
    goldMliMat
  );
  cradleBody.castShadow = true;
  descentStage.add(cradleBody);

  const cradleRim = new THREE.Mesh(
    new THREE.BoxGeometry(4.15 * roverScale, 0.22 * roverScale, 3.0 * roverScale),
    titaniumMat
  );
  cradleRim.position.y = 0.42 * roverScale;
  descentStage.add(cradleRim);

  // 4 extendable landing legs + footpads on descent stage
  const landingLegs: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(sx * 1.75 * roverScale, -0.25 * roverScale, sz * 1.25 * roverScale);
      const strut = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08 * roverScale, 0.1 * roverScale, 2.1 * roverScale, 8),
        darkAlloyMat
      );
      strut.position.y = -0.95 * roverScale;
      strut.rotation.z = sx * 0.28;
      strut.rotation.x = -sz * 0.28;
      legPivot.add(strut);

      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38 * roverScale, 0.42 * roverScale, 0.1 * roverScale, 10),
        titaniumMat
      );
      pad.position.set(sx * 0.34 * roverScale, -1.9 * roverScale, sz * 0.34 * roverScale);
      legPivot.add(pad);

      descentStage.add(legPivot);
      landingLegs.push(legPivot);
    }
  }

  // 4 descent retro-thruster bells & glowing amber plumes
  const retroPlumes: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16 * roverScale, 0.3 * roverScale, 0.55 * roverScale, 10),
        darkAlloyMat
      );
      bell.position.set(sx * 1.35 * roverScale, -0.62 * roverScale, sz * 0.92 * roverScale);
      descentStage.add(bell);

      const plumeGeo = new THREE.ConeGeometry(0.34 * roverScale, 2.8 * roverScale, 12, 1, true);
      plumeGeo.rotateX(Math.PI);
      plumeGeo.translate(0, -1.4 * roverScale, 0);
      const plume = new THREE.Mesh(plumeGeo, roverRetroMat);
      plume.position.set(sx * 1.35 * roverScale, -0.88 * roverScale, sz * 0.92 * roverScale);
      plume.visible = false;
      descentStage.add(plume);
      retroPlumes.push(plume);
    }
  }

  // Sky-crane / descent bridle tether cables linking cradle to rover
  const tetherLines: THREE.Mesh[] = [];
  for (const sx of [-0.9, 0.9]) {
    for (const sz of [-0.6, 0.6]) {
      const cable = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025 * roverScale, 0.025 * roverScale, 1, 6),
        titaniumMat
      );
      cable.position.set(sx * roverScale, -0.8 * roverScale, sz * roverScale);
      cable.visible = false;
      descentStage.add(cable);
      tetherLines.push(cable);
    }
  }

  // Articulated 6-wheeled rocker-bogie Surface Rover
  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(2.65 * roverScale, 0.72 * roverScale, 1.55 * roverScale),
    industrialArmorMat
  );
  chassis.castShadow = true;
  roverBodyGrp.add(chassis);

  const deckPlate = new THREE.Mesh(
    new THREE.BoxGeometry(2.8 * roverScale, 0.1 * roverScale, 1.7 * roverScale),
    goldMliMat
  );
  deckPlate.position.y = 0.4 * roverScale;
  roverBodyGrp.add(deckPlate);

  // Rear MMRTG nuclear battery fin
  const rtg = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24 * roverScale, 0.28 * roverScale, 1.15 * roverScale, 8),
    radiatorMat
  );
  rtg.rotation.z = Math.PI / 2 - 0.35;
  rtg.position.set(-1.62 * roverScale, 0.25 * roverScale, 0);
  roverBodyGrp.add(rtg);

  // Mast + Stereo Navigation Camera Head
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06 * roverScale, 0.08 * roverScale, 1.15 * roverScale, 8),
    titaniumMat
  );
  mast.position.set(0.88 * roverScale, 0.95 * roverScale, 0.28 * roverScale);
  roverBodyGrp.add(mast);

  const camHead = new THREE.Mesh(
    new THREE.BoxGeometry(0.36 * roverScale, 0.26 * roverScale, 0.62 * roverScale),
    industrialArmorMat
  );
  camHead.position.set(0.9 * roverScale, 1.56 * roverScale, 0.28 * roverScale);
  roverBodyGrp.add(camHead);

  const lens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09 * roverScale, 0.09 * roverScale, 0.12 * roverScale, 10),
    roverLensMat
  );
  lens.rotation.z = Math.PI / 2;
  lens.position.set(1.1 * roverScale, 1.56 * roverScale, 0.28 * roverScale);
  roverBodyGrp.add(lens);

  // High-gain parabolic comms dish
  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42 * roverScale, 0.08 * roverScale, 0.14 * roverScale, 14),
    titaniumMat
  );
  dish.position.set(-0.62 * roverScale, 0.68 * roverScale, -0.45 * roverScale);
  dish.rotation.z = 0.32;
  roverBodyGrp.add(dish);

  // Auxiliary dorsal solar charging panel wing
  const solarPanel = new THREE.Mesh(
    new THREE.BoxGeometry(1.1 * roverScale, 0.05 * roverScale, 1.45 * roverScale),
    roverSolarMat
  );
  solarPanel.position.set(-0.08 * roverScale, 0.48 * roverScale, 0);
  roverBodyGrp.add(solarPanel);

  // 6 Rocker-Bogie Wheels with suspension struts
  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.38 * roverScale, 0.38 * roverScale, 0.28 * roverScale, 14);
  wheelGeo.rotateX(Math.PI / 2);
  const wheelX = [-0.95, 0, 0.95];
  for (const sz of [-1, 1]) {
    for (const wx of wheelX) {
      const strut = new THREE.Mesh(
        new THREE.BoxGeometry(0.08 * roverScale, 0.56 * roverScale, 0.12 * roverScale),
        darkAlloyMat
      );
      strut.position.set(wx * roverScale, -0.3 * roverScale, sz * 0.92 * roverScale);
      roverBodyGrp.add(strut);

      const wheel = new THREE.Mesh(wheelGeo, roverWheelMat);
      wheel.position.set(wx * roverScale, -0.58 * roverScale, sz * 1.04 * roverScale);
      wheel.castShadow = true;
      roverBodyGrp.add(wheel);
      wheels.push(wheel);
    }
  }

  // Subtle initial stowed placement
  roverBodyGrp.position.set(0, -0.38 * roverScale, 0);
  roverGroup.add(descentStage);
  roverGroup.add(roverBodyGrp);
  root.add(roverGroup);
  trackHull(roverGroup);
  registerExplode(roverGroup, 0, -5.5 * roverScale, 0);
  tagSelectable(roverGroup, compId(0), 'Deployable Surface Rover & Descent Stage', selectableMeshes);

  const setDeploy = (progress: number, time: number) => {
    const t = Math.max(0, Math.min(1, progress));
    // Phase 1 (0..0.25): separation drop; Phase 2 (0.25..0.82): retro-burn descent + tether lower; Phase 3 (0.82..1.0): touchdown & wheel roll
    const sepT = Math.min(1, t / 0.25);
    const descentT = t <= 0.2 ? 0 : Math.min(1, (t - 0.2) / 0.65);
    const touchT = t <= 0.85 ? 0 : Math.min(1, (t - 0.85) / 0.15);

    const dropDist = (sepT * 1.8 + descentT * 10.5) * roverScale;
    descentStage.position.y = -dropDist;

    // Legs unfold during descent
    const legFold = 1 - Math.min(1, descentT * 1.3);
    landingLegs.forEach((leg, i) => {
      const sz = i % 2 === 0 ? -1 : 1;
      leg.rotation.x = sz * legFold * 0.65;
    });

    // Retro-thrusters fire strongly between separation and touchdown
    const firing = t > 0.12 && t < 0.9;
    retroPlumes.forEach((plume, idx) => {
      plume.visible = firing;
      if (firing) {
        const power = t < 0.8 ? 0.8 + 0.35 * Math.sin(time * 24 + idx * 1.7) : (1 - touchT) * 0.6;
        plume.scale.set(0.85 + power * 0.3, Math.max(0.15, power * 1.35), 0.85 + power * 0.3);
      }
    });

    // Rover lowers beneath cradle on sky-crane tether and drives slightly forward upon touchdown
    const tetherLen = descentT > 0.15 && t < 0.95 ? (0.4 + Math.min(1, descentT * 1.4) * 3.1) * roverScale : 0;
    const roverDrop = t < 0.85 ? tetherLen : 3.2 * roverScale;
    roverBodyGrp.position.set(touchT * 3.4 * roverScale, -dropDist - 0.38 * roverScale - roverDrop, 0);

    const showTether = t > 0.25 && t < 0.92;
    tetherLines.forEach((cable) => {
      cable.visible = showTether;
      if (showTether) {
        cable.scale.set(1, Math.max(0.1, roverDrop + 0.3 * roverScale), 1);
        cable.position.y = -(roverDrop * 0.5 + 0.2 * roverScale);
      }
    });

    // Wheels spin during touchdown roll-out
    if (touchT > 0.05) {
      wheels.forEach((w) => {
        w.rotation.z = -(touchT * 8.5 + (t >= 0.99 ? Math.sin(time * 0.8) * 0.3 : 0));
      });
    } else {
      wheels.forEach((w) => {
        w.rotation.z = 0;
      });
    }
  };
  setDeploy(0, 0);

  const roverHandle: RoverAssemblyHandle = {
    group: roverGroup,
    descentStage,
    rover: roverBodyGrp,
    wheels,
    retroPlumes,
    tetherLines,
    landingLegs,
    setDeploy,
  };

  // Add internal cutaway decks for every vessel
  const decksContainer = buildDeckInteriors(vessel, textures, deckGroups);
  root.add(decksContainer);

  // Subtle floor contact shadow beneath hull
  const shadowGeo = new THREE.PlaneGeometry(L * 1.15, Math.max(B * 1.5, 16));
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.42,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = vessel.archetype === 'lunar_lander' ? -7.3 : -Math.max(vessel.dimensionsM.height * 0.62, 6.5);
  root.add(shadowPlane);
  geometriesToDispose.push(shadowGeo);
  materialsToDispose.push(shadowMat);

  // Collect all unique geometries for proper cleanup
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      geometriesToDispose.push((obj as THREE.Mesh).geometry);
    }
  });

  // Ensure every hull mesh can smoothly receive X-ray opacity updates
  hullMeshes.forEach((m) => {
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((mat) => {
      mat.side = THREE.DoubleSide;
    });
  });

  return {
    root,
    centrifugeGroup,
    gimbalGroups,
    plumeMeshes,
    solarGroups,
    doorPairs,
    lidarGroup,
    hullMeshes,
    deckGroups,
    explodableParts,
    selectableMeshes,
    roverHandle,
    dispose: () => {
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
    },
  };
}
