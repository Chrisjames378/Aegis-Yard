import * as THREE from 'three';
import { SpacecraftSpec } from '../types/spacecraft';

export interface DrydockEnvironmentHandle {
  group: THREE.Group;
  updateForVessel: (vessel: SpacecraftSpec) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

/**
 * Generates an orbital industrial drydock hangar bay with steel deck plates,
 * lit runway lane markings, overhead structural truss ribs, perimeter gantry
 * catwalks, cool-cyan service strips, and dynamic cradle stanchions sized to
 * the active spacecraft.
 */
export function buildDrydockEnvironment(): DrydockEnvironmentHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Floor texture with subtle steel deck plate grid & wet hangar lane lines
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const ctx = floorCanvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f1620';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      for (let x = 0; x < 512; x += 64) {
        const shade = ((x * 7 + y * 13) % 18) - 9;
        ctx.fillStyle = `rgb(${18 + shade}, ${26 + shade}, ${37 + shade})`;
        ctx.fillRect(x + 2, y + 2, 60, 60);
      }
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  }
  const floorTex = new THREE.CanvasTexture(floorCanvas);
  floorTex.colorSpace = THREE.SRGBColorSpace;
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(16, 12);

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      metalness: 0.72,
      roughness: 0.34,
    })
  );
  const darkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161f2c,
      metalness: 0.8,
      roughness: 0.48,
    })
  );
  const trussMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x263447,
      metalness: 0.78,
      roughness: 0.42,
    })
  );
  const warmLightMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfde68a })
  );
  const cyanStripMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x22d3ee })
  );
  const hazardMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.75 })
  );
  const cradleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.75,
      roughness: 0.38,
    })
  );

  const shellGroup = new THREE.Group();
  const cradleGroup = new THREE.Group();
  group.add(shellGroup, cradleGroup);

  const rebuildForBounds = (length: number, beam: number, height: number, isLander: boolean) => {
    // Clear previous geometry cleanly
    [shellGroup, cradleGroup].forEach((g) => {
      while (g.children.length > 0) {
        const child = g.children[0];
        g.remove(child);
      }
    });

    const bayL = Math.max(length * 1.65, 92);
    const bayW = Math.max(beam * 2.5, 56);
    const bayH = Math.max(height * 2.15, 36);
    const floorY = isLander ? -7.4 : -Math.max(height * 0.65, 9.2);

    // Hangar Deck Plate Floor
    const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(bayL, bayW)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = floorY;
    floor.receiveShadow = true;
    shellGroup.add(floor);

    // Illuminated cyan runway alignment strips along vessel X axis
    for (const s of [-1, 1]) {
      const lane = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(bayL * 0.88, 0.32)),
        cyanStripMat
      );
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(0, floorY + 0.04, s * Math.max(beam * 0.58, 7.5));
      shellGroup.add(lane);

      const hazard = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(bayL * 0.9, 0.16)),
        hazardMat
      );
      hazard.rotation.x = -Math.PI / 2;
      hazard.position.set(0, floorY + 0.035, s * (bayW * 0.42));
      shellGroup.add(hazard);
    }

    // Centerline deck alignment markers
    for (let x = -bayL * 0.4; x <= bayL * 0.4; x += Math.max(bayL / 10, 8)) {
      const mark = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(2.4, 0.28)),
        warmLightMat
      );
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(x, floorY + 0.038, 0);
      shellGroup.add(mark);
    }

    // Structural Arched Gantry Ribs & Side Columns along hangar length
    const ribCount = 6;
    const ribSpacing = (bayL * 0.84) / (ribCount - 1);
    const colH = bayH;
    const beamH = 1.6;
    const colGeo = trackGeo(new THREE.BoxGeometry(2.2, colH, 2.2));
    const topGeo = trackGeo(new THREE.BoxGeometry(2.4, beamH, bayW));
    const lightStripGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.24, bayW * 0.56));

    for (let i = 0; i < ribCount; i++) {
      const rx = -bayL * 0.42 + i * ribSpacing;
      for (const s of [-1, 1]) {
        const col = new THREE.Mesh(colGeo, darkSteelMat);
        col.position.set(rx, floorY + colH * 0.5, s * (bayW * 0.48));
        shellGroup.add(col);

        // Glowing vertical work light on inner column face
        const vLight = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.32, colH * 0.28, 0.22)),
          i % 2 === 0 ? cyanStripMat : warmLightMat
        );
        vLight.position.set(rx, floorY + colH * 0.45, s * (bayW * 0.48 - 1.2));
        shellGroup.add(vLight);
      }

      const roofBeam = new THREE.Mesh(topGeo, trussMat);
      roofBeam.position.set(rx, floorY + colH, 0);
      shellGroup.add(roofBeam);

      const strip = new THREE.Mesh(lightStripGeo, i % 2 === 0 ? warmLightMat : cyanStripMat);
      strip.position.set(rx, floorY + colH - beamH * 0.55, 0);
      shellGroup.add(strip);
    }

    // Side Gantry Catwalks (Port & Starboard)
    const walkGeo = trackGeo(new THREE.BoxGeometry(bayL * 0.92, 0.65, 3.6));
    const railGeo = trackGeo(new THREE.BoxGeometry(bayL * 0.92, 0.14, 0.14));
    for (const s of [-1, 1]) {
      for (const level of [0.24, 0.58]) {
        const wy = floorY + colH * level;
        const wz = s * (bayW * 0.44);
        const cat = new THREE.Mesh(walkGeo, darkSteelMat);
        cat.position.set(0, wy, wz);
        shellGroup.add(cat);

        const rail = new THREE.Mesh(railGeo, cyanStripMat);
        rail.position.set(0, wy + 1.05, wz - s * 1.7);
        shellGroup.add(rail);
      }
    }

    // Rear Bulkhead Hangar Back Wall with Deep Framing
    const wall = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(bayW, colH)),
      darkSteelMat
    );
    wall.position.set(-bayL * 0.5, floorY + colH * 0.5, 0);
    wall.rotation.y = Math.PI / 2;
    shellGroup.add(wall);

    const doorFrame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.2, colH * 0.68, bayW * 0.55)),
      trussMat
    );
    doorFrame.position.set(-bayL * 0.495, floorY + colH * 0.34, 0);
    shellGroup.add(doorFrame);

    // Subtle Distant Drydock Work Vehicles / Scale Beacons on Deck
    for (const vx of [-length * 0.32, length * 0.28]) {
      const pod = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.2, 1.35, 1.9)),
        cradleMat
      );
      pod.position.set(vx, floorY + 0.68, Math.max(beam * 0.66, 9.2));
      shellGroup.add(pod);
      const beacon = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.45, 0.28, 0.45)),
        warmLightMat
      );
      beacon.position.set(vx, floorY + 1.5, Math.max(beam * 0.66, 9.2));
      shellGroup.add(beacon);
    }

    // Support Cradle Stanchions under the vessel keel (skip tall pads for lunar lander legs)
    if (!isLander) {
      const padH = Math.max(Math.abs(floorY) - height * 0.38, 1.2);
      const xPositions = [-length * 0.24, length * 0.18];
      for (const px of xPositions) {
        for (const s of [-1, 1]) {
          const pz = s * Math.min(beam * 0.24, 5.8);
          const leg = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(2.4, padH, 2.0)),
            cradleMat
          );
          leg.position.set(px, floorY + padH * 0.5, pz);
          cradleGroup.add(leg);

          const foot = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(4.2, 0.5, 3.8)),
            darkSteelMat
          );
          foot.position.set(px, floorY + 0.25, pz);
          cradleGroup.add(foot);

          const glow = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(2.5, 0.22, 2.1)),
            cyanStripMat
          );
          glow.position.set(px, floorY + padH - 0.18, pz);
          cradleGroup.add(glow);
        }
      }
    }
  };

  return {
    group,
    updateForVessel: (vessel: SpacecraftSpec) => {
      rebuildForBounds(
        vessel.dimensionsM.length,
        vessel.dimensionsM.beam,
        vessel.dimensionsM.height,
        vessel.archetype === 'lunar_lander'
      );
    },
    setVisible: (visible: boolean) => {
      group.visible = visible;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      floorTex.dispose();
    },
  };
}
