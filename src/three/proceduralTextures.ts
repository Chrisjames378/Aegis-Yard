import * as THREE from 'three';

export interface ProceduralTextureSet {
  hullColor: THREE.CanvasTexture;
  hullRoughness: THREE.CanvasTexture;
  industrialHullColor: THREE.CanvasTexture;
  industrialHullBump: THREE.CanvasTexture;
  solarColor: THREE.CanvasTexture;
  radiatorColor: THREE.CanvasTexture;
  deckFloor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Hull plating panel texture (albedo)
  const hullCanvas = document.createElement('canvas');
  hullCanvas.width = 512;
  hullCanvas.height = 512;
  const hctx = hullCanvas.getContext('2d')!;
  hctx.fillStyle = '#c8d1dc';
  hctx.fillRect(0, 0, 512, 512);

  // Subtle tile luminance variance
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const shade = 192 + ((row * 17 + col * 31) % 24) - 12;
      hctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 9})`;
      hctx.fillRect(col * 64 + 1, row * 64 + 1, 62, 62);
    }
  }
  // Panel seam grooves
  hctx.strokeStyle = 'rgba(20, 32, 48, 0.35)';
  hctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    hctx.beginPath();
    hctx.moveTo(i, 0);
    hctx.lineTo(i, 512);
    hctx.stroke();
    hctx.beginPath();
    hctx.moveTo(0, i);
    hctx.lineTo(512, i);
    hctx.stroke();
  }
  // Subtle fastener dots along panel edges
  hctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      hctx.fillRect(col * 64 + 5, row * 64 + 5, 2, 2);
      hctx.fillRect(col * 64 + 57, row * 64 + 5, 2, 2);
      hctx.fillRect(col * 64 + 5, row * 64 + 57, 2, 2);
      hctx.fillRect(col * 64 + 57, row * 64 + 57, 2, 2);
    }
  }
  // Crisp aerospace stripe accent
  hctx.fillStyle = 'rgba(30, 58, 95, 0.14)';
  hctx.fillRect(0, 244, 512, 24);

  const hullColor = new THREE.CanvasTexture(hullCanvas);
  hullColor.colorSpace = THREE.SRGBColorSpace;
  hullColor.wrapS = THREE.RepeatWrapping;
  hullColor.wrapT = THREE.RepeatWrapping;
  hullColor.repeat.set(2, 2);
  hullColor.anisotropy = maxAnisotropy;

  // 2. Hull roughness variation map (linear)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#555555';
  rctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const v = 64 + ((row * 29 + col * 13) % 72);
      rctx.fillStyle = `rgb(${v},${v},${v})`;
      rctx.fillRect(col * 32 + 1, row * 32 + 1, 30, 30);
    }
  }
  const hullRoughness = new THREE.CanvasTexture(roughCanvas);
  hullRoughness.wrapS = THREE.RepeatWrapping;
  hullRoughness.wrapT = THREE.RepeatWrapping;
  hullRoughness.repeat.set(2, 2);
  hullRoughness.anisotropy = maxAnisotropy;

  // 3. Solar array photovoltaic grid
  const solCanvas = document.createElement('canvas');
  solCanvas.width = 256;
  solCanvas.height = 256;
  const sctx = solCanvas.getContext('2d')!;
  sctx.fillStyle = '#0c1f40';
  sctx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 16; r++) {
    for (let c = 0; c < 8; c++) {
      const b = 78 + ((r * 7 + c * 11) % 30);
      sctx.fillStyle = `rgb(14, 38, ${b})`;
      sctx.fillRect(c * 32 + 2, r * 16 + 2, 28, 12);
    }
  }
  sctx.strokeStyle = '#94a3b8';
  sctx.lineWidth = 1;
  for (let c = 0; c <= 256; c += 32) {
    sctx.beginPath();
    sctx.moveTo(c, 0);
    sctx.lineTo(c, 256);
    sctx.stroke();
  }
  const solarColor = new THREE.CanvasTexture(solCanvas);
  solarColor.colorSpace = THREE.SRGBColorSpace;
  solarColor.wrapS = THREE.RepeatWrapping;
  solarColor.wrapT = THREE.RepeatWrapping;
  solarColor.repeat.set(2, 1);
  solarColor.anisotropy = maxAnisotropy;

  // 4. Thermal radiator fin texture
  const radCanvas = document.createElement('canvas');
  radCanvas.width = 256;
  radCanvas.height = 256;
  const radCtx = radCanvas.getContext('2d')!;
  radCtx.fillStyle = '#1b2230';
  radCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    radCtx.fillStyle = y % 16 === 0 ? '#2b3446' : '#131924';
    radCtx.fillRect(0, y, 256, 5);
  }
  radCtx.strokeStyle = '#c2410c';
  radCtx.globalAlpha = 0.28;
  radCtx.lineWidth = 2;
  for (let x = 24; x < 256; x += 64) {
    radCtx.beginPath();
    radCtx.moveTo(x, 0);
    radCtx.lineTo(x, 256);
    radCtx.stroke();
  }
  const radiatorColor = new THREE.CanvasTexture(radCanvas);
  radiatorColor.colorSpace = THREE.SRGBColorSpace;
  radiatorColor.wrapS = THREE.RepeatWrapping;
  radiatorColor.wrapT = THREE.RepeatWrapping;
  radiatorColor.anisotropy = maxAnisotropy;

  // 5. Deck interior floor grid
  const deckCanvas = document.createElement('canvas');
  deckCanvas.width = 256;
  deckCanvas.height = 256;
  const dctx = deckCanvas.getContext('2d')!;
  dctx.fillStyle = '#1e293b';
  dctx.fillRect(0, 0, 256, 256);
  dctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  dctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 32) {
    dctx.beginPath();
    dctx.moveTo(i, 0);
    dctx.lineTo(i, 256);
    dctx.stroke();
    dctx.beginPath();
    dctx.moveTo(0, i);
    dctx.lineTo(256, i);
    dctx.stroke();
  }
  const deckFloor = new THREE.CanvasTexture(deckCanvas);
  deckFloor.colorSpace = THREE.SRGBColorSpace;
  deckFloor.wrapS = THREE.RepeatWrapping;
  deckFloor.wrapT = THREE.RepeatWrapping;
  deckFloor.repeat.set(4, 2);
  deckFloor.anisotropy = maxAnisotropy;

  // 6. Soft radial contact shadow
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 256;
  shCanvas.height = 256;
  const shCtx = shCanvas.getContext('2d')!;
  const grad = shCtx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(shCanvas);

  // 7. Heavy industrial weathered armor albedo (slate/steel/oxidation/grime seams)
  const indCanvas = document.createElement('canvas');
  indCanvas.width = 512;
  indCanvas.height = 512;
  const ictx = indCanvas.getContext('2d')!;
  ictx.fillStyle = '#47505c';
  ictx.fillRect(0, 0, 512, 512);

  // Layered multi-scale hull armor plates
  const plateSizes = [64, 32];
  plateSizes.forEach((sz, pass) => {
    const cols = 512 / sz;
    for (let r = 0; r < cols; r++) {
      for (let c = 0; c < cols; c++) {
        const seed = (r * 37 + c * 73 + pass * 19) % 100;
        if (pass === 1 && seed > 36) continue;
        const base = 66 + (seed % 46);
        const warm = seed % 11 === 0 ? 18 : seed % 7 === 0 ? 9 : 0;
        ictx.fillStyle = `rgb(${base + warm}, ${base + Math.round(warm * 0.45)}, ${base + 6 - Math.round(warm * 0.35)})`;
        ictx.fillRect(c * sz + 2, r * sz + 2, sz - 4, sz - 4);
      }
    }
  });

  // Subtle grime & oxidation streaks running lengthwise
  for (let i = 0; i < 95; i++) {
    const x = (i * 53) % 512;
    const y = (i * 97) % 512;
    const w = 18 + ((i * 13) % 68);
    const h = 3 + ((i * 7) % 9);
    const rust = i % 3 === 0;
    ictx.fillStyle = rust ? 'rgba(130, 74, 42, 0.24)' : 'rgba(15, 22, 32, 0.3)';
    ictx.fillRect(x, y, w, h);
  }

  // Deep recessed panel trenches
  ictx.strokeStyle = 'rgba(8, 12, 18, 0.72)';
  ictx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ictx.beginPath();
    ictx.moveTo(i, 0);
    ictx.lineTo(i, 512);
    ictx.stroke();
    ictx.beginPath();
    ictx.moveTo(0, i);
    ictx.lineTo(512, i);
    ictx.stroke();
  }
  // Occasional bright weld/edge highlights & subtle cyan lit slit vents
  for (let i = 0; i < 24; i++) {
    const cx = ((i * 89) % 480) + 12;
    const cy = ((i * 131) % 480) + 12;
    if (i % 4 === 0) {
      ictx.fillStyle = 'rgba(56, 189, 248, 0.65)';
      ictx.fillRect(cx, cy, 10, 2);
    } else {
      ictx.fillStyle = 'rgba(203, 213, 225, 0.22)';
      ictx.fillRect(cx, cy, 18, 1.5);
    }
  }

  const industrialHullColor = new THREE.CanvasTexture(indCanvas);
  industrialHullColor.colorSpace = THREE.SRGBColorSpace;
  industrialHullColor.wrapS = THREE.RepeatWrapping;
  industrialHullColor.wrapT = THREE.RepeatWrapping;
  industrialHullColor.repeat.set(3, 2);
  industrialHullColor.anisotropy = maxAnisotropy;

  // 8. Heavy industrial bump map for catching crisp directional rim light on ribs/plates
  const bmpCanvas = document.createElement('canvas');
  bmpCanvas.width = 512;
  bmpCanvas.height = 512;
  const bctx = bmpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 16; r++) {
    for (let c = 0; c < 16; c++) {
      const h = 95 + ((r * 41 + c * 23) % 120);
      bctx.fillStyle = `rgb(${h},${h},${h})`;
      bctx.fillRect(c * 32 + 2, r * 32 + 2, 28, 28);
    }
  }
  bctx.strokeStyle = '#181818';
  bctx.lineWidth = 3;
  for (let i = 0; i <= 512; i += 64) {
    bctx.beginPath();
    bctx.moveTo(i, 0);
    bctx.lineTo(i, 512);
    bctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, i);
    bctx.lineTo(512, i);
    bctx.stroke();
  }
  const industrialHullBump = new THREE.CanvasTexture(bmpCanvas);
  industrialHullBump.wrapS = THREE.RepeatWrapping;
  industrialHullBump.wrapT = THREE.RepeatWrapping;
  industrialHullBump.repeat.set(3, 2);
  industrialHullBump.anisotropy = maxAnisotropy;

  return {
    hullColor,
    hullRoughness,
    industrialHullColor,
    industrialHullBump,
    solarColor,
    radiatorColor,
    deckFloor,
    contactShadow,
    dispose: () => {
      hullColor.dispose();
      hullRoughness.dispose();
      industrialHullColor.dispose();
      industrialHullBump.dispose();
      solarColor.dispose();
      radiatorColor.dispose();
      deckFloor.dispose();
      contactShadow.dispose();
    },
  };
}
