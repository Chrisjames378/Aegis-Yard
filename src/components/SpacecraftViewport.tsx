import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  Eye,
  Flame,
  Footprints,
  Grid,
  Move3d,
  Orbit,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import {
  ComponentSpec,
  HardpointKind,
  HardpointSlot,
  ImportedCadAsset,
  Params5D,
  SimState,
  SpacecraftSpec,
} from '../types/spacecraft';
import { createProceduralTextures, ProceduralTextureSet } from '../three/proceduralTextures';
import { buildSpacecraftMesh, SpacecraftAssemblyHandle } from '../three/buildSpacecraftMesh';
import { buildDrydockEnvironment, DrydockEnvironmentHandle } from '../three/buildDrydockEnvironment';
import {
  applyAnalysisHeatMap,
  computeFeaMetrics,
  computeThermalMetrics,
  createRadiatorPulseGroup,
  createStressTensorGroup,
  createThermalOverlayGroup,
  RadiatorPulseHandle,
  ThermalOverlayHandle,
} from '../three/analysisOverlays';
import {
  compute4D5DModel,
  DEFAULT_PARAMS_5D,
  getVessel4DProgressVisibility,
} from '../utils/modeling4d5d';
import { computeLiveTelemetry } from '../utils/shipPhysics';
import { exportCadManifestJson, exportVesselGlb } from '../utils/exportGlb';
import {
  applyHardpointsToVessel,
  createHardpointModule,
  HARDPOINT_KINDS,
  HARDPOINT_SLOTS,
} from '../utils/hardpoints';
import { generateFreeCadScript, triggerTextDownload } from '../utils/cadScriptGenerator';

interface SpacecraftViewportProps {
  vessel: SpacecraftSpec;
  activeDeckIndex: number | null;
  onSelectDeck: (deckIndex: number | null) => void;
  selectedComponentId: string | null;
  onSelectComponent: (componentId: string | null, nodeLabel?: string) => void;
  sim: SimState;
  onUpdateSim: (patch: Partial<SimState>) => void;
  params5d?: Params5D;
  onOpenPlanning?: () => void;
  onOpenFlight?: () => void;
  importedObject: THREE.Object3D | null;
  importedAsset: ImportedCadAsset | null;
  showImportedModel: boolean;
  onToggleShowImported: (show: boolean) => void;
  onOpenImport: () => void;
  onUpdateVessel?: (vesselId: string, patch: Partial<SpacecraftSpec>) => void;
  onResetVessel?: (vesselId: string) => void;
  hasCustomOverride?: boolean;
}

// Reusable scratch math objects (zero GC in render loop)
const _camGoal = new THREE.Vector3();
const _targetGoal = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _move = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _tmpVec = new THREE.Vector3();
const _pointer = new THREE.Vector2();

export const SpacecraftViewport: React.FC<SpacecraftViewportProps> = ({
  vessel,
  activeDeckIndex,
  onSelectDeck,
  selectedComponentId,
  onSelectComponent,
  sim,
  onUpdateSim,
  params5d = DEFAULT_PARAMS_5D,
  onOpenPlanning,
  onOpenFlight,
  importedObject,
  importedAsset,
  showImportedModel,
  onToggleShowImported,
  onOpenImport,
  onUpdateVessel,
  onResetVessel,
  hasCustomOverride = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hoveredPart, setHoveredPart] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'parts' | 'design'>('parts');
  const [isolateSelected, setIsolateSelected] = useState(false);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [selectedNodeName, setSelectedNodeName] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportingGlb, setExportingGlb] = useState(false);
  const [newHpSlot, setNewHpSlot] = useState<HardpointSlot>('dorsal_fwd');
  const [newHpKind, setNewHpKind] = useState<HardpointKind>('turret');
  const [roomLabels, setRoomLabels] = useState<Array<{ id: string; label: string; type: string; x: number; y: number }>>([]);
  const [roverPanelOpen, setRoverPanelOpen] = useState(false);
  const [roverTargetDeployed, setRoverTargetDeployed] = useState(Boolean(sim.roverDeployed));
  const [roverProgressUi, setRoverProgressUi] = useState(sim.roverDeployed ? 1 : 0);
  const lastLoadedIdRef = useRef<string>(vessel.id);

  // Refs synced with latest React props so WebGL canvas never remounts
  const simRef = useRef(sim);
  const vesselRef = useRef(vessel);
  const activeDeckRef = useRef(activeDeckIndex);
  const selectedIdRef = useRef(selectedComponentId);
  const isolateRef = useRef(isolateSelected);
  const showImportedRef = useRef(showImportedModel);
  const onSelectComponentRef = useRef(onSelectComponent);
  const roverTargetRef = useRef(roverTargetDeployed);
  const roverProgressRef = useRef(roverTargetDeployed ? 1 : 0);
  const lastRoverUiSyncRef = useRef(0);

  simRef.current = sim;
  vesselRef.current = vessel;
  activeDeckRef.current = activeDeckIndex;
  selectedIdRef.current = selectedComponentId;
  isolateRef.current = isolateSelected;
  showImportedRef.current = showImportedModel;
  onSelectComponentRef.current = onSelectComponent;
  roverTargetRef.current = roverTargetDeployed;

  const sceneApiRef = useRef<{
    loadVessel: (v: SpacecraftSpec, keepCamera?: boolean) => void;
    syncImported: (obj: THREE.Object3D | null, show: boolean) => void;
    flyTo: (pos: THREE.Vector3, target: THREE.Vector3) => void;
    nudgeCamera: (dx: number, dy: number, dz: number) => void;
    focusImportedNode: (nodeName: string) => void;
    resetCamera: () => void;
    applyVisualFlags: () => void;
    syncOverlay: () => void;
    getExportObject: () => THREE.Object3D | null;
  } | null>(null);

  const selectedComp: ComponentSpec | undefined = vessel.components.find(
    (c) => c.id === selectedComponentId
  );

  // Open inspector automatically when a component is picked
  useEffect(() => {
    if (selectedComponentId) {
      setInspectorOpen(true);
    }
  }, [selectedComponentId]);

  // Mount Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser environment.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;

    const rect = container.getBoundingClientRect();
    renderer.setSize(Math.max(rect.width, 320), Math.max(rect.height, 240));
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost. Reload or reset viewport.');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#080C12');
    scene.fog = new THREE.Fog('#080C12', 140, 420);

    // Mandatory studio environment map for crisp metallic PBR reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(rect.width, 320) / Math.max(rect.height, 240),
      0.2,
      900
    );
    camera.position.set(34, 18, 36);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.0;
    controls.maxDistance = 260;
    controls.target.set(0, 0, 0);

    // Selective neon bloom composer (GPU-only; software WebGL uses crisp additive halo fallback)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.setSize(Math.max(rect.width, 320), Math.max(rect.height, 240));
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(rect.width, 320) * 0.5, Math.max(rect.height, 240) * 0.5),
        0.46, // modest selective strength so armor stays razor sharp
        0.38,
        0.92 // high threshold: only emissive cyan plasma drives & reactor rings bloom
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    // Balanced warm/cool 3-point aerospace studio rig
    const hemiLight = new THREE.HemisphereLight(0xb9d6f2, 0x1e293b, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.1);
    keyLight.position.set(45, 55, 42);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    const d = 65;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rimLight.position.set(-55, 18, -45);
    scene.add(rimLight);

    // Clean calibrated meter grid floor
    const grid = new THREE.GridHelper(240, 48, 0x1e3a5f, 0x121d2b);
    grid.position.y = -11;
    scene.add(grid);

    const axesHelper = new THREE.AxesHelper(22);
    axesHelper.visible = simRef.current.showAxes;
    scene.add(axesHelper);

    // Subtle deep starfield using InstancedMesh/Points
    const starCount = 450;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 210 + ((i * 73) % 180);
      const theta = ((i * 2.39996) % (Math.PI * 2));
      const phi = Math.acos(1 - 2 * (((i * 0.618033) % 1 + 1) % 1));
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({ color: 0x94a3b8, size: 1.0, sizeAttenuation: true });
    scene.add(new THREE.Points(starGeo, starMat));

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures: ProceduralTextureSet = createProceduralTextures(maxAniso);

    const drydock: DrydockEnvironmentHandle = buildDrydockEnvironment();
    scene.add(drydock.group);

    let currentAssembly: SpacecraftAssemblyHandle | null = null;
    let thermalOverlay: ThermalOverlayHandle | null = null;
    let radiatorPulse: RadiatorPulseHandle | null = null;
    let stressGroup: THREE.Group | null = null;
    const importedWrapper = new THREE.Group();
    importedWrapper.visible = false;
    scene.add(importedWrapper);

    const disposeGroupObjects = (grp: THREE.Group) => {
      grp.traverse((child) => {
        const meshOrLine = child as THREE.Mesh | THREE.Line;
        if (meshOrLine.geometry) {
          meshOrLine.geometry.dispose();
        }
        if (meshOrLine.material) {
          const mats = Array.isArray(meshOrLine.material)
            ? meshOrLine.material
            : [meshOrLine.material];
          mats.forEach((m) => m.dispose());
        }
      });
    };

    // Horizontal clipping plane for deck cutaway
    const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 100);

    let cameraTransitionActive = false;
    _camGoal.copy(camera.position);
    _targetGoal.copy(controls.target);

    controls.addEventListener('start', () => {
      cameraTransitionActive = false;
    });

    const flyTo = (pos: THREE.Vector3, target: THREE.Vector3) => {
      _camGoal.copy(pos);
      _targetGoal.copy(target);
      cameraTransitionActive = true;
    };

    const getDefaultCam = (v: SpacecraftSpec) => {
      const span = Math.max(v.dimensionsM.length, v.dimensionsM.beam, v.dimensionsM.height);
      const dist = span * 1.15;
      return {
        pos: new THREE.Vector3(dist * 0.72, dist * 0.42, dist * 0.78),
        target: new THREE.Vector3(0, v.archetype === 'lunar_lander' ? 0.8 : 0, 0),
      };
    };

    const syncOverlay = () => {
      const s = simRef.current;
      const showingImport = showImportedRef.current && importedWrapper.children.length > 0;
      const mode = showingImport ? 'none' : s.overlayMode;

      if (stressGroup) {
        scene.remove(stressGroup);
        disposeGroupObjects(stressGroup);
        stressGroup = null;
      }

      if (currentAssembly) {
        applyAnalysisHeatMap(currentAssembly.root, vesselRef.current, s.throttle, mode);
        if (mode === 'fea') {
          stressGroup = createStressTensorGroup(vesselRef.current, s.throttle);
          scene.add(stressGroup);
        }
      }
      applyVisualFlags();
    };

    const applyVisualFlags = () => {
      const s = simRef.current;
      const deckIdx = activeDeckRef.current;
      const activeDeck = vesselRef.current.decks.find((dk) => dk.index === deckIdx) ?? null;

      axesHelper.visible = s.showAxes;
      const useDrydock = s.environmentMode === 'drydock' && activeDeck === null;
      drydock.setVisible(useDrydock);
      grid.visible = !useDrydock;
      hemiLight.intensity = useDrydock ? 0.72 : 0.9;
      keyLight.intensity = useDrydock ? 2.45 : 2.1;
      rimLight.intensity = useDrydock ? 1.65 : 1.1;
      if (scene.background instanceof THREE.Color) {
        scene.background.set(useDrydock ? '#070c14' : '#080C12');
      }
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.set(useDrydock ? '#070c14' : '#080C12');
        scene.fog.near = useDrydock ? 115 : 140;
        scene.fog.far = useDrydock ? 360 : 420;
      }

      if (activeDeck) {
        clipPlane.constant = activeDeck.elevationY + activeDeck.ceilingHeight * 0.78;
      } else {
        clipPlane.constant = 200;
      }

      if (currentAssembly) {
        currentAssembly.root.visible = !(showImportedRef.current && importedWrapper.children.length > 0);
        grid.position.y =
          vesselRef.current.archetype === 'lunar_lander'
            ? -7.6
            : -Math.max(vesselRef.current.dimensionsM.height * 0.65, 8.5);

        currentAssembly.hullMeshes.forEach((mesh) => {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const compId = mesh.userData.componentId as string | undefined;
          const comp = compId
            ? vesselRef.current.components.find((c) => c.id === compId)
            : undefined;
          const isBuilt4d =
            !s.phase4dEnabled ||
            s.phase4dProgress >= 0.99 ||
            getVessel4DProgressVisibility(comp?.subsystem, s.phase4dProgress);
          const isSelected = Boolean(selectedIdRef.current && compId === selectedIdRef.current);
          mats.forEach((mat) => {
            const std = mat as THREE.MeshStandardMaterial;
            std.wireframe = s.wireframe;
            if (!isBuilt4d) {
              std.clippingPlanes = activeDeck ? [clipPlane] : [];
              std.transparent = true;
              std.opacity = 0.12;
            } else if (activeDeck) {
              std.clippingPlanes = [clipPlane];
              std.transparent = true;
              std.opacity = 0.78;
            } else if (s.xrayHull) {
              std.clippingPlanes = [];
              std.transparent = true;
              std.opacity = 0.24;
            } else if (isolateRef.current && selectedIdRef.current && !isSelected) {
              std.clippingPlanes = [];
              std.transparent = true;
              std.opacity = 0.14;
            } else {
              std.clippingPlanes = [];
              std.transparent = false;
              std.opacity = 1.0;
            }
            if ('emissive' in std && s.overlayMode === 'none') {
              std.emissiveIntensity = isSelected ? 0.55 : std.userData?.baseEmissive ?? 0.18;
            }
            std.needsUpdate = true;
          });
        });

        currentAssembly.deckGroups.forEach((dg, idx) => {
          if (activeDeck) {
            dg.visible = idx === activeDeck.index;
          } else {
            dg.visible = s.xrayHull || s.explodeFactor > 0.2;
          }
        });
      }

      importedWrapper.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const mesh = c as THREE.Mesh;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((mat) => {
            const std = mat as THREE.MeshStandardMaterial;
            std.wireframe = s.wireframe;
            std.clippingPlanes = activeDeck ? [clipPlane] : [];
            if (s.xrayHull) {
              std.transparent = true;
              std.opacity = 0.35;
            } else if (!std.userData?.wasTransparent) {
              std.transparent = false;
              std.opacity = 1.0;
            }
          });
        }
      });
    };

    const loadVessel = (v: SpacecraftSpec, keepCamera = false) => {
      if (thermalOverlay) {
        scene.remove(thermalOverlay.group);
        thermalOverlay.dispose();
        thermalOverlay = null;
      }
      if (radiatorPulse) {
        scene.remove(radiatorPulse.group);
        radiatorPulse.dispose();
        radiatorPulse = null;
      }
      if (stressGroup) {
        scene.remove(stressGroup);
        disposeGroupObjects(stressGroup);
        stressGroup = null;
      }
      if (currentAssembly) {
        scene.remove(currentAssembly.root);
        currentAssembly.dispose();
      }
      currentAssembly = buildSpacecraftMesh(v, textures);
      currentAssembly.hullMeshes.forEach((m) => {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          const std = mat as THREE.MeshStandardMaterial;
          if (!mat.userData) mat.userData = {};
          mat.userData.baseEmissive = 'emissiveIntensity' in std ? std.emissiveIntensity : 0;
        });
      });
      scene.add(currentAssembly.root);
      drydock.updateForVessel(v);
      thermalOverlay = createThermalOverlayGroup(v);
      scene.add(thermalOverlay.group);
      radiatorPulse = createRadiatorPulseGroup(v);
      scene.add(radiatorPulse.group);
      if (!keepCamera) {
        const def = getDefaultCam(v);
        flyTo(def.pos, def.target);
      }
      syncOverlay();
    };

    const syncImported = (obj: THREE.Object3D | null, show: boolean) => {
      while (importedWrapper.children.length > 0) {
        importedWrapper.remove(importedWrapper.children[0]);
      }
      if (obj) {
        importedWrapper.add(obj);
        importedWrapper.visible = show;
        if (show) {
          _tmpBox.setFromObject(obj);
          if (!_tmpBox.isEmpty()) {
            _tmpBox.getSize(_tmpVec);
            const maxDim = Math.max(_tmpVec.x, _tmpVec.y, _tmpVec.z, 4);
            const center = new THREE.Vector3();
            _tmpBox.getCenter(center);
            flyTo(
              new THREE.Vector3(center.x + maxDim * 0.9, center.y + maxDim * 0.5, center.z + maxDim * 0.95),
              center
            );
          }
        }
      } else {
        importedWrapper.visible = false;
      }
      applyVisualFlags();
    };

    const nudgeCamera = (forwardDelta: number, upDelta: number, rightDelta: number) => {
      cameraTransitionActive = false;
      camera.getWorldDirection(_forward);
      _forward.y = 0;
      if (_forward.lengthSq() > 1e-6) _forward.normalize();
      _right.crossVectors(_forward, _up).normalize();
      _move.set(0, upDelta, 0);
      _move.addScaledVector(_forward, forwardDelta);
      _move.addScaledVector(_right, rightDelta);
      camera.position.add(_move);
      controls.target.add(_move);
    };

    const focusImportedNode = (nodeName: string) => {
      const target = importedWrapper.getObjectByName(nodeName);
      if (!target) return;
      _tmpBox.setFromObject(target);
      if (_tmpBox.isEmpty()) return;
      const center = new THREE.Vector3();
      _tmpBox.getSize(_tmpVec);
      _tmpBox.getCenter(center);
      const span = Math.max(_tmpVec.x, _tmpVec.y, _tmpVec.z, 2.5);
      flyTo(
        new THREE.Vector3(center.x + span * 1.15, center.y + span * 0.7, center.z + span * 1.3),
        center
      );
    };

    sceneApiRef.current = {
      loadVessel,
      syncImported,
      flyTo,
      nudgeCamera,
      focusImportedNode,
      resetCamera: () => {
        const def = getDefaultCam(vesselRef.current);
        flyTo(def.pos, def.target);
      },
      applyVisualFlags,
      syncOverlay,
      getExportObject: () =>
        showImportedRef.current && importedWrapper.children.length > 0
          ? importedWrapper
          : currentAssembly?.root ?? null,
    };

    // Initial vessel load
    loadVessel(vesselRef.current);

    // Keyboard walk controls inside decks
    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      keys[e.code] = true;
      if (e.key.toLowerCase() === 'h') {
        setDockOpen((prev) => !prev);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Raycasting for component inspection
    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };
    let lastHoverCheck = 0;

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 75) return;
      lastHoverCheck = now;

      const b = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - b.left) / b.width) * 2 - 1;
      _pointer.y = -((e.clientY - b.top) / b.height) * 2 + 1;
      raycaster.setFromCamera(_pointer, camera);

      const targets: THREE.Object3D[] =
        showImportedRef.current && importedWrapper.children.length > 0
          ? importedWrapper.children
          : currentAssembly?.selectableMeshes ?? [];

      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        const label = (hitObj.userData?.partLabel as string) || hitObj.name || null;
        setHoveredPart(label);
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoveredPart(null);
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) > 6) return; // Ignore orbit drags

      const b = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - b.left) / b.width) * 2 - 1;
      _pointer.y = -((e.clientY - b.top) / b.height) * 2 + 1;
      raycaster.setFromCamera(_pointer, camera);

      const targets: THREE.Object3D[] =
        showImportedRef.current && importedWrapper.children.length > 0
          ? importedWrapper.children
          : currentAssembly?.selectableMeshes ?? [];

      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        const compId = hitObj.userData?.componentId as string | undefined;
        const label = (hitObj.userData?.partLabel as string) || hitObj.name || 'Imported Node';
        if (compId) {
          onSelectComponentRef.current(compId, label);
          const comp = vesselRef.current.components.find((c) => c.id === compId);
          if (comp) {
            const p = comp.positionM;
            const span = Math.max(comp.dimensionsM.x, comp.dimensionsM.y, comp.dimensionsM.z, 3);
            flyTo(
              new THREE.Vector3(p.x + span * 1.15, p.y + span * 0.72, p.z + span * 1.35),
              new THREE.Vector3(p.x, p.y, p.z)
            );
          }
        } else {
          onSelectComponentRef.current(null, label);
          hits[0].object.getWorldPosition(_tmpVec);
          flyTo(
            new THREE.Vector3(_tmpVec.x + 8, _tmpVec.y + 5, _tmpVec.z + 8),
            _tmpVec.clone()
          );
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const onResize = () => {
      const r = container.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      camera.aspect = r.width / r.height;
      camera.updateProjectionMatrix();
      renderer.setSize(r.width, r.height);
      if (composer) {
        composer.setSize(r.width, r.height);
      }
      if (bloomPass) {
        bloomPass.resolution.set(r.width * 0.5, r.height * 0.5);
      }
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    // Animation loop with software WebGL pacing
    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let simTime = 0;
    let doorAngle = 0;
    let explodeCurrent = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const rawDt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;

      const s = simRef.current;
      if (s.playing) {
        simTime += rawDt * s.timeScale;
      }

      // Smoothly glide camera on presets/deck changes
      if (cameraTransitionActive) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, 4.5, rawDt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y, 4.5, rawDt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, 4.5, rawDt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetGoal.x, 4.5, rawDt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetGoal.y, 4.5, rawDt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetGoal.z, 4.5, rawDt);
        if (
          camera.position.distanceTo(_camGoal) < 0.08 &&
          controls.target.distanceTo(_targetGoal) < 0.08
        ) {
          cameraTransitionActive = false;
        }
      }

      // Interior deck walk-through movement (WASD / Arrow keys)
      if (s.walkMode || activeDeckRef.current !== null) {
        camera.getWorldDirection(_forward);
        _forward.y = 0;
        if (_forward.lengthSq() > 1e-6) _forward.normalize();
        _right.crossVectors(_forward, _up).normalize();
        _move.set(0, 0, 0);
        const speed = 11 * rawDt;
        if (keys['KeyW'] || keys['ArrowUp']) _move.add(_forward);
        if (keys['KeyS'] || keys['ArrowDown']) _move.sub(_forward);
        if (keys['KeyD'] || keys['ArrowRight']) _move.add(_right);
        if (keys['KeyA'] || keys['ArrowLeft']) _move.sub(_right);
        if (_move.lengthSq() > 0) {
          cameraTransitionActive = false;
          _move.normalize().multiplyScalar(speed);
          camera.position.add(_move);
          controls.target.add(_move);
        }
      }

      // Animate spacecraft moving systems
      if (currentAssembly) {
        if (currentAssembly.centrifugeGroup) {
          currentAssembly.centrifugeGroup.rotation.x = simTime * 0.42;
        }
        if (currentAssembly.lidarGroup) {
          currentAssembly.lidarGroup.rotation.y = simTime * 1.1;
        }
        currentAssembly.solarGroups.forEach((sg, idx) => {
          sg.rotation.z = Math.sin(simTime * 0.25 + idx) * 0.28;
        });

        const targetDoor = s.bayDoorsOpen ? 1 : 0;
        doorAngle = THREE.MathUtils.damp(doorAngle, targetDoor, 4.0, rawDt);
        currentAssembly.doorPairs.forEach((dp) => {
          dp.port.rotation.x = -doorAngle * dp.maxAngle;
          dp.starboard.rotation.x = doorAngle * dp.maxAngle;
        });

        currentAssembly.gimbalGroups.forEach((gg, idx) => {
          const isVertical = vesselRef.current.archetype === 'lunar_lander';
          const swing = s.gimbalTest ? Math.sin(simTime * 2.2 + idx * 0.8) * 0.16 : 0;
          const yaw = s.gimbalTest ? Math.cos(simTime * 1.7 + idx) * 0.14 : 0;
          if (isVertical) {
            gg.rotation.x = swing;
            gg.rotation.z = Math.PI / 2 + yaw;
          } else {
            gg.rotation.y = swing;
            gg.rotation.z = yaw;
          }
        });

        currentAssembly.plumeMeshes.forEach((pm) => {
          const active = s.throttle > 0.02;
          pm.visible = active;
          if (active) {
            const flicker = 0.92 + Math.sin(simTime * 26) * 0.08;
            pm.scale.set(0.35 + s.throttle * 1.35 * flicker, 0.75 + s.throttle * 0.35, 0.75 + s.throttle * 0.35);
            const bm = pm.material as THREE.MeshBasicMaterial;
            bm.opacity = 0.22 + s.throttle * 0.52;
          }
        });

        explodeCurrent = THREE.MathUtils.damp(explodeCurrent, s.explodeFactor, 5.0, rawDt);
        currentAssembly.explodableParts.forEach((ep) => {
          ep.object.position.copy(ep.basePos).addScaledVector(ep.offset, explodeCurrent);
        });

        // Animate deployable surface rover & descent stage
        const targetRover = roverTargetRef.current ? 1 : 0;
        const stepSpeed = targetRover > roverProgressRef.current ? 0.22 : 0.42;
        if (Math.abs(targetRover - roverProgressRef.current) > 0.001) {
          const dir = targetRover > roverProgressRef.current ? 1 : -1;
          roverProgressRef.current = Math.max(
            0,
            Math.min(1, roverProgressRef.current + dir * rawDt * stepSpeed * (s.playing ? s.timeScale : 1))
          );
        }
        if (currentAssembly.roverHandle) {
          currentAssembly.roverHandle.setDeploy(roverProgressRef.current, simTime);
        }
        if (now - lastRoverUiSyncRef.current > 100) {
          lastRoverUiSyncRef.current = now;
          setRoverProgressUi(roverProgressRef.current);
        }
      }

      if (thermalOverlay) {
        const showThermal =
          s.overlayMode === 'thermal' &&
          !(showImportedRef.current && importedWrapper.children.length > 0);
        thermalOverlay.update(simTime, s.throttle, showThermal);
      }

      // Dedicated radiator pulsating heat-dissipation particles when throttle exceeds 80%
      if (radiatorPulse) {
        const hideForImport = showImportedRef.current && importedWrapper.children.length > 0;
        radiatorPulse.update(simTime, hideForImport ? 0 : s.throttle);
      }

      controls.update();
      if (composer && bloomPass && s.bloomEnabled && s.overlayMode === 'none') {
        bloomPass.enabled = true;
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      // Throttled projection of interior deck room labels during deck cutaway/walkthrough
      if (activeDeckRef.current !== null && Math.floor(now / 120) !== Math.floor((now - rawDt * 1000) / 120)) {
        const dk = vesselRef.current.decks.find((d) => d.index === activeDeckRef.current);
        if (dk && container) {
          const w = container.clientWidth;
          const h = container.clientHeight;
          const projected: Array<{ id: string; label: string; type: string; x: number; y: number }> = [];
          for (const rm of dk.rooms) {
            _tmpVec.set(dk.centerX + rm.x, dk.elevationY + 1.35, rm.z);
            _tmpVec.project(camera);
            if (_tmpVec.z > -1 && _tmpVec.z < 1) {
              const px = (_tmpVec.x * 0.5 + 0.5) * w;
              const py = (-_tmpVec.y * 0.5 + 0.5) * h;
              if (px > 24 && px < w - 24 && py > 56 && py < h - 140) {
                projected.push({ id: rm.id, label: rm.label, type: rm.type, x: px, y: py });
              }
            }
          }
          setRoomLabels(projected);
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      if (thermalOverlay) {
        thermalOverlay.dispose();
        thermalOverlay = null;
      }
      if (radiatorPulse) {
        radiatorPulse.dispose();
        radiatorPulse = null;
      }
      if (stressGroup) {
        disposeGroupObjects(stressGroup);
        stressGroup = null;
      }
      if (currentAssembly) currentAssembly.dispose();
      drydock.dispose();
      textures.dispose();
      envTex.dispose();
      starGeo.dispose();
      starMat.dispose();
      if (composer) {
        composer.dispose();
        composer = null;
      }
      if (bloomPass) {
        bloomPass.dispose();
        bloomPass = null;
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneApiRef.current = null;
    };
  }, []);

  // Reload vessel mesh when vessel or parametric attributes change (preserve camera when tuning same vessel)
  useEffect(() => {
    const keepCamera = lastLoadedIdRef.current === vessel.id;
    lastLoadedIdRef.current = vessel.id;
    sceneApiRef.current?.loadVessel(vessel, keepCamera);
    if (!keepCamera) {
      setIsolateSelected(false);
      setRoomLabels([]);
    }
  }, [
    vessel.id,
    vessel.archetype,
    vessel.dimensionsM.length,
    vessel.dimensionsM.beam,
    vessel.dimensionsM.height,
    vessel.hullHex,
    vessel.accentHex,
    vessel.armorScale,
    vessel.hasCentrifuge,
    vessel.hasSolarWings,
    vessel.hasCargoDoors,
    vessel.hasLidarDish,
    vessel.propulsion.engineCount,
    JSON.stringify(vessel.hardpoints ?? []),
  ]);

  // Clear room labels when returning to exterior view
  useEffect(() => {
    if (activeDeckIndex === null) {
      setRoomLabels([]);
    }
  }, [activeDeckIndex]);

  // Sync imported GLB/STL/OBJ object
  useEffect(() => {
    sceneApiRef.current?.syncImported(importedObject, showImportedModel);
  }, [importedObject, showImportedModel]);

  // Update visual flags (x-ray, wireframe, deck clipping, highlight, environment, 4D assembly phase)
  useEffect(() => {
    sceneApiRef.current?.applyVisualFlags();
  }, [
    activeDeckIndex,
    selectedComponentId,
    isolateSelected,
    sim.xrayHull,
    sim.wireframe,
    sim.showAxes,
    sim.explodeFactor,
    sim.phase4dEnabled,
    sim.phase4dProgress,
    sim.environmentMode,
    showImportedModel,
  ]);

  // Recompute Thermal Dissipation & FEA Stress Tensor overlays when mode, throttle, or vessel changes
  useEffect(() => {
    sceneApiRef.current?.syncOverlay();
  }, [sim.overlayMode, sim.throttle, vessel.id, showImportedModel]);

  // Fly smoothly into selected deck
  useEffect(() => {
    if (!sceneApiRef.current) return;
    if (activeDeckIndex === null) {
      sceneApiRef.current.resetCamera();
      return;
    }
    const deck = vessel.decks.find((d) => d.index === activeDeckIndex);
    if (deck) {
      sceneApiRef.current.flyTo(
        new THREE.Vector3(deck.cameraPos.x, deck.cameraPos.y, deck.cameraPos.z),
        new THREE.Vector3(deck.cameraTarget.x, deck.cameraTarget.y, deck.cameraTarget.z)
      );
    }
  }, [activeDeckIndex, vessel.id]);

  const handleExportGlb = async () => {
    const target = sceneApiRef.current?.getExportObject();
    if (!target || exportingGlb) return;
    setExportingGlb(true);
    try {
      const { fileName, byteLength } = await exportVesselGlb(target, vessel);
      exportCadManifestJson(vessel);
      setExportNotice(`Exported ${fileName} (${Math.round(byteLength / 1024)} KB) + CAD manifest`);
      window.setTimeout(() => setExportNotice(null), 4000);
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'GLB export failed');
      window.setTimeout(() => setExportNotice(null), 4000);
    } finally {
      setExportingGlb(false);
    }
  };

  const telemetry = computeLiveTelemetry(vessel, sim.throttle);
  const thermalMetrics = computeThermalMetrics(vessel, sim.throttle);
  const feaMetrics = computeFeaMetrics(vessel, sim.throttle);
  const model4d5d = compute4D5DModel(vessel, params5d, sim.phase4dProgress);
  const activeDeck = vessel.decks.find((d) => d.index === activeDeckIndex) ?? null;

  return (
    <div className="relative flex-1 w-full h-full overflow-hidden bg-[#080C12]">
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Projected Interior Deck Room Labels during Cutaway / Walkthrough */}
      {activeDeck && roomLabels.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {roomLabels.map((lbl) => {
            const isSel = activeRoomId === lbl.id;
            return (
              <button
                key={lbl.id}
                style={{ left: lbl.x, top: lbl.y }}
                onClick={() => {
                  const rm = activeDeck.rooms.find((r) => r.id === lbl.id);
                  if (!rm) return;
                  setActiveRoomId(rm.id);
                  const wx = activeDeck.centerX + rm.x;
                  const wy = activeDeck.elevationY + 1.5;
                  sceneApiRef.current?.flyTo(
                    new THREE.Vector3(wx + Math.max(rm.length, 3) * 0.9, wy + 2.8, rm.z + Math.max(rm.width, 3) * 1.1),
                    new THREE.Vector3(wx, activeDeck.elevationY + 0.5, rm.z)
                  );
                }}
                className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 border px-2 py-0.5 font-mono text-[10px] whitespace-nowrap transition-colors ${
                  isSel
                    ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                    : 'border-sky-400/50 bg-[#0A0F18]/90 text-sky-200 hover:border-sky-300'
                }`}
              >
                {lbl.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Non-blocking inline GLB export notice */}
      {exportNotice && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-30 -translate-x-1/2 border border-emerald-500/50 bg-[#0B111A]/95 px-3.5 py-1.5 font-mono text-[11px] text-emerald-300">
          {exportNotice}
        </div>
      )}

      {webglError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#080C12] p-6">
          <div className="max-w-md border border-rose-500/40 bg-[#0F1622] p-6 text-sm text-slate-200">
            <p className="font-semibold text-rose-400">Viewport Unavailable</p>
            <p className="mt-2 text-slate-400">{webglError}</p>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Spec Identity (Clean unboxed typography, zero pills) */}
      <div className="pointer-events-none absolute top-4 left-5 z-10 flex flex-col gap-1">
        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-xs font-medium text-sky-400 tabular-nums">
            {showImportedModel && importedAsset ? 'IMPORTED CAD' : vessel.designation}
          </span>
          <h1 className="text-lg font-semibold tracking-tight text-slate-100">
            {showImportedModel && importedAsset ? importedAsset.fileName : vessel.name}
          </h1>
        </div>
        <p className="font-mono text-[11px] text-slate-400 tabular-nums">
          {showImportedModel && importedAsset
            ? `${importedAsset.measuredDimensionsM.length.toFixed(2)} m × ${importedAsset.measuredDimensionsM.beam.toFixed(2)} m × ${importedAsset.measuredDimensionsM.height.toFixed(2)} m · ${importedAsset.triangleCount.toLocaleString()} tris`
            : `${vessel.role} · ${vessel.dimensionsM.length.toFixed(1)} × ${vessel.dimensionsM.beam.toFixed(1)} × ${vessel.dimensionsM.height.toFixed(1)} m · Δv ${vessel.propulsion.deltaVKms.toFixed(2)} km/s · Est. ${model4d5d.totalCapexUsdM >= 1000 ? `$${(model4d5d.totalCapexUsdM / 1000).toFixed(2)}B` : `$${Math.round(model4d5d.totalCapexUsdM)}M`} USD`}
        </p>
        {activeDeck && (
          <p className="mt-0.5 font-mono text-[11px] text-amber-400 tabular-nums">
            Section Cutaway: {activeDeck.name} · {activeDeck.pressureKpa} kPa · WASD to walk
          </p>
        )}
        {hoveredPart && (
          <p className="mt-0.5 font-mono text-[11px] text-slate-200">
            Inspect: {hoveredPart}
          </p>
        )}
        {!showImportedModel && sim.throttle > 0.8 && (
          <p className="mt-1 inline-flex items-center gap-1.5 border border-amber-500/50 bg-[#1a0f08]/95 px-2 py-0.5 font-mono text-[10px] text-amber-300 tabular-nums">
            <Flame className="h-3 w-3 text-orange-400" />
            Radiator Dissipation Active · Throttle {Math.round(sim.throttle * 100)}% (&gt;80%)
          </p>
        )}
      </div>

      {/* Deployable Surface Rover & Landing Descent Stage Telemetry Card */}
      {!showImportedModel && roverPanelOpen && (() => {
        const t = roverProgressUi;
        const phase =
          t <= 0.02
            ? 'Stowed'
            : t < 0.22
            ? 'Separating'
            : t < 0.86
            ? 'Retro-Descent'
            : 'Touchdown';
        const altitudeM = Math.max(0, Math.round((1 - Math.min(1, t / 0.86)) * 1240));
        const vertVelMs =
          phase === 'Stowed' || phase === 'Touchdown'
            ? 0
            : phase === 'Separating'
            ? 6.4 + t * 28
            : Math.max(0.8, 18.2 * (1 - (t - 0.2) / 0.72));
        const horizDriftMs =
          phase === 'Retro-Descent'
            ? Math.max(0.1, 4.2 * (1 - (t - 0.2) / 0.7))
            : phase === 'Separating'
            ? 3.8
            : 0;
        const retroThrustKn =
          phase === 'Retro-Descent'
            ? Math.round(28 + Math.sin(t * 14) * 4 + (1 - Math.min(1, t)) * 16)
            : phase === 'Separating'
            ? 8
            : 0;
        const descentFuelPct = Math.max(8, Math.round(100 - Math.min(1, t / 0.9) * 86));
        const roverSpeedMs = phase === 'Touchdown' ? 0.42 : 0;

        return (
          <aside className="absolute top-16 left-5 z-20 w-72 border border-amber-500/40 bg-[#0B111A]/95 p-3 font-mono text-[10px] text-slate-300 tabular-nums">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-1.5 text-amber-300">
                <Truck className="h-3.5 w-3.5" />
                <span className="font-semibold">SURFACE ROVER &amp; DESCENT</span>
              </div>
              <button
                onClick={() => setRoverPanelOpen(false)}
                className="text-slate-500 hover:text-slate-200"
                title="Close rover telemetry"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-2 flex items-center justify-between">
              <span className="text-slate-400">Landing Phase</span>
              <span
                className={
                  phase === 'Touchdown'
                    ? 'text-emerald-400 font-semibold'
                    : phase === 'Retro-Descent'
                    ? 'text-amber-300 font-semibold'
                    : phase === 'Separating'
                    ? 'text-sky-300 font-semibold'
                    : 'text-slate-300'
                }
              >
                {phase}
              </span>
            </div>

            <div className="mt-1.5 h-1.5 w-full bg-slate-900 border border-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-100 ${
                  phase === 'Touchdown' ? 'bg-emerald-400' : phase === 'Retro-Descent' ? 'bg-amber-400' : 'bg-sky-400'
                }`}
                style={{ width: `${Math.round(t * 100)}%` }}
              />
            </div>

            <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-800 pt-2">
              <div>
                <dt className="text-[9px] text-slate-500">Altitude AGL</dt>
                <dd className="text-xs text-slate-100">{altitudeM.toLocaleString()} m</dd>
              </div>
              <div>
                <dt className="text-[9px] text-slate-500">Vertical Rate</dt>
                <dd className="text-xs text-slate-100">-{vertVelMs.toFixed(1)} m/s</dd>
              </div>
              <div>
                <dt className="text-[9px] text-slate-500">Horiz. Drift</dt>
                <dd className="text-xs text-slate-100">{horizDriftMs.toFixed(1)} m/s</dd>
              </div>
              <div>
                <dt className="text-[9px] text-slate-500">Retro-Thrust</dt>
                <dd className={retroThrustKn > 0 ? 'text-xs text-amber-300' : 'text-xs text-slate-100'}>
                  {retroThrustKn} kN
                </dd>
              </div>
              <div>
                <dt className="text-[9px] text-slate-500">Descent Fuel</dt>
                <dd className={descentFuelPct < 20 ? 'text-xs text-rose-400' : 'text-xs text-emerald-300'}>
                  {descentFuelPct}%
                </dd>
              </div>
              <div>
                <dt className="text-[9px] text-slate-500">Wheel Drive</dt>
                <dd className="text-xs text-slate-100">
                  {phase === 'Touchdown' ? `${roverSpeedMs.toFixed(2)} m/s` : 'Locked'}
                </dd>
              </div>
            </dl>

            <div className="mt-2 flex items-center justify-between border-t border-slate-800/80 pt-2 text-[9px] text-slate-400">
              <span>Mass 1,040 kg</span>
              <span>MMRTG 110 W</span>
              <span>6WD Bogie</span>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
              <button
                onClick={() => {
                  const next = !roverTargetDeployed;
                  setRoverTargetDeployed(next);
                  onUpdateSim({ roverDeployed: next });
                }}
                className={`py-1.5 text-[10px] font-semibold transition-colors ${
                  roverTargetDeployed
                    ? 'border border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                {roverTargetDeployed ? 'Stow Cradle' : 'Deploy Rover'}
              </button>
              <button
                onClick={() => {
                  roverProgressRef.current = 0;
                  setRoverProgressUi(0);
                  setRoverTargetDeployed(false);
                  onUpdateSim({ roverDeployed: false });
                }}
                className="border border-slate-700 bg-slate-900 py-1.5 text-[10px] text-slate-300 hover:bg-slate-800"
              >
                Reset Drop
              </button>
            </div>
          </aside>
        );
      })()}

      {/* Thermal Dissipation / FEA Stress Tensor Scale Legend (solid dark surface, zero backdrop-filter over WebGL) */}
      {!showImportedModel && sim.overlayMode === 'thermal' && (
        <div className="pointer-events-none absolute top-[112px] left-5 z-10 w-64 border border-amber-500/40 bg-[#0B111A]/95 p-3 font-mono text-[10px] text-slate-300 tabular-nums">
          <div className="flex items-center justify-between text-amber-400">
            <span className="font-semibold">THERMAL DISSIPATION</span>
            <span>FLIR IR</span>
          </div>
          <div
            className="mt-2 h-2 w-full"
            style={{
              background:
                'linear-gradient(90deg, #140d40 0%, #5c0f75 22%, #c72942 45%, #fa800f 70%, #ffd940 88%, #fffce0 100%)',
            }}
          />
          <div className="mt-1 flex justify-between text-[9px] text-slate-400">
            <span>{thermalMetrics.minTempK} K</span>
            <span>{Math.round((thermalMetrics.minTempK + thermalMetrics.peakTempK) / 2)} K</span>
            <span>{thermalMetrics.peakTempK} K</span>
          </div>
          <dl className="mt-2.5 grid grid-cols-2 gap-x-2 gap-y-1.5 border-t border-slate-800 pt-2">
            <div>
              <dt className="text-[9px] text-slate-500">Main Engines</dt>
              <dd className="text-amber-300">{thermalMetrics.peakTempK} K</dd>
            </div>
            <div>
              <dt className="text-[9px] text-slate-500">RCS Thrusters</dt>
              <dd className="text-slate-100">{thermalMetrics.rcsTempK} K</dd>
            </div>
            <div>
              <dt className="text-[9px] text-slate-500">Radiator Loop</dt>
              <dd className="text-slate-100">{thermalMetrics.radiatorTempK} K</dd>
            </div>
            <div>
              <dt className="text-[9px] text-slate-500">Rejected</dt>
              <dd className="text-slate-100">{thermalMetrics.heatRejectedMw.toFixed(2)} MW</dd>
            </div>
            <div className="col-span-2 flex items-center justify-between border-t border-slate-800/80 pt-1">
              <span className="text-[9px] text-slate-500">Radiator Margin</span>
              <span
                className={
                  thermalMetrics.marginPct >= 10
                    ? 'text-emerald-400'
                    : thermalMetrics.marginPct >= 0
                    ? 'text-amber-400'
                    : 'text-rose-400'
                }
              >
                {thermalMetrics.marginPct.toFixed(1)}%
              </span>
            </div>
          </dl>
        </div>
      )}

      {!showImportedModel && sim.overlayMode === 'fea' && (
        <div className="pointer-events-none absolute top-[112px] left-5 z-10 w-64 border border-cyan-500/40 bg-[#0B111A]/95 p-3 font-mono text-[10px] text-slate-300 tabular-nums">
          <div className="flex items-center justify-between text-cyan-300">
            <span className="font-semibold">FEA VON MISES STRESS</span>
            <span>Al-Li 2195</span>
          </div>
          <div
            className="mt-2 h-2 w-full"
            style={{
              background:
                'linear-gradient(90deg, #173d9e 0%, #05a8d6 28%, #24c26b 52%, #f5c71a 76%, #eb3329 100%)',
            }}
          />
          <div className="mt-1 flex justify-between text-[9px] text-slate-400">
            <span>0 MPa</span>
            <span>{Math.round(feaMetrics.yieldLimitMpa * 0.5)} MPa</span>
            <span>{feaMetrics.yieldLimitMpa} MPa</span>
          </div>
          <dl className="mt-2.5 grid grid-cols-2 gap-x-2 gap-y-1.5 border-t border-slate-800 pt-2">
            <div>
              <dt className="text-[9px] text-slate-500">Peak Stress</dt>
              <dd className={feaMetrics.peakStressMpa > 380 ? 'text-rose-400' : 'text-amber-300'}>
                {feaMetrics.peakStressMpa} MPa
              </dd>
            </div>
            <div>
              <dt className="text-[9px] text-slate-500">Min SF</dt>
              <dd className={feaMetrics.minSafetyFactor >= 1.35 ? 'text-emerald-400' : 'text-amber-400'}>
                {feaMetrics.minSafetyFactor.toFixed(2)}×
              </dd>
            </div>
            <div>
              <dt className="text-[9px] text-slate-500">Axial Load</dt>
              <dd className="text-slate-100">{feaMetrics.axialLoadKn.toLocaleString()} kN</dd>
            </div>
            <div>
              <dt className="text-[9px] text-slate-500">Hoop Stress</dt>
              <dd className="text-slate-100">{feaMetrics.hoopStressMpa} MPa</dd>
            </div>
            <div className="col-span-2 flex items-center justify-between border-t border-slate-800/80 pt-1 text-[9px] text-slate-400">
              <span className="text-cyan-400">→ Compression (−σ₁)</span>
              <span className="text-orange-400">↗ Hoop (+σ₃)</span>
            </div>
          </dl>
        </div>
      )}

      {/* Live Compact Physics Readout (Top-Right, clean unboxed numbers) */}
      <div className="pointer-events-none absolute top-4 right-5 z-10 hidden sm:flex items-start gap-5 text-right font-mono tabular-nums">
        <div>
          <div className="text-[10px] text-slate-500">Thrust</div>
          <div className="text-sm font-medium text-slate-100">
            {telemetry.thrustKn.toFixed(0)} <span className="text-[10px] text-slate-400">kN</span>
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">Accel</div>
          <div className="text-sm font-medium text-slate-100">
            {telemetry.accelG.toFixed(2)} <span className="text-[10px] text-slate-400">g</span>
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">Burn</div>
          <div className="text-sm font-medium text-slate-100">
            {telemetry.propBurnKgS.toFixed(1)} <span className="text-[10px] text-slate-400">kg/s</span>
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">Radiator</div>
          <div className="text-sm font-medium text-slate-100">
            {telemetry.radiatorLoadMw.toFixed(1)} <span className="text-[10px] text-slate-400">MW</span>
          </div>
        </div>
      </div>

      {/* Toggleable Part Inspector Drawer (slides cleanly on right only when opened) */}
      {inspectorOpen && (
        <aside className="absolute top-16 right-4 z-20 w-80 max-h-[calc(100vh-200px)] overflow-y-auto border border-slate-800 bg-[#0D1420]/95 p-4 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div>
              <p className="font-mono text-[10px] text-sky-400">
                {showImportedModel && importedAsset
                  ? 'Imported CAD Nodes'
                  : selectedComp
                  ? selectedComp.code
                  : 'Assembly Parts'}
              </p>
              <h2 className="text-sm font-semibold text-slate-100">
                {showImportedModel && importedAsset
                  ? importedAsset.fileName
                  : selectedComp
                  ? selectedComp.name
                  : `${vessel.name} Systems`}
              </h2>
            </div>
            <button
              onClick={() => setInspectorOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-100 focus-visible:outline focus-visible:outline-sky-500"
              aria-label="Close inspector"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!showImportedModel && onUpdateVessel && (
            <div className="mt-2.5 flex border-b border-slate-800 text-[11px]">
              <button
                onClick={() => setInspectorTab('parts')}
                className={`flex-1 pb-1.5 border-b-2 transition-colors ${
                  inspectorTab === 'parts'
                    ? 'border-sky-400 text-sky-300 font-medium'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                Parts ({vessel.components.length})
              </button>
              <button
                onClick={() => setInspectorTab('design')}
                className={`flex-1 pb-1.5 border-b-2 transition-colors ${
                  inspectorTab === 'design'
                    ? 'border-sky-400 text-sky-300 font-medium'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                Tune / Edit
              </button>
            </div>
          )}

          {inspectorTab === 'design' && !showImportedModel && onUpdateVessel ? (
            <div className="mt-3 space-y-3 font-mono text-[10px]">
              <p className="font-sans text-[11px] text-slate-400">
                Live parametric sliders rebuild the 3D assembly, Δv, thermal, and 4D/5D metrics instantly.
              </p>

              <label className="block space-y-1">
                <div className="flex justify-between text-slate-300">
                  <span>Hull Length</span>
                  <span className="tabular-nums text-sky-300">{vessel.dimensionsM.length.toFixed(1)} m</span>
                </div>
                <input
                  type="range"
                  min={14}
                  max={180}
                  step={1}
                  value={vessel.dimensionsM.length}
                  onChange={(e) =>
                    onUpdateVessel(vessel.id, {
                      dimensionsM: { ...vessel.dimensionsM, length: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-sky-400"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-slate-300">
                  <span>Beam (Width)</span>
                  <span className="tabular-nums text-sky-300">{vessel.dimensionsM.beam.toFixed(1)} m</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={48}
                  step={0.5}
                  value={vessel.dimensionsM.beam}
                  onChange={(e) =>
                    onUpdateVessel(vessel.id, {
                      dimensionsM: { ...vessel.dimensionsM, beam: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-sky-400"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-slate-300">
                  <span>Hull Height</span>
                  <span className="tabular-nums text-sky-300">{vessel.dimensionsM.height.toFixed(1)} m</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={42}
                  step={0.5}
                  value={vessel.dimensionsM.height}
                  onChange={(e) =>
                    onUpdateVessel(vessel.id, {
                      dimensionsM: { ...vessel.dimensionsM, height: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-sky-400"
                />
              </label>

              <label className="block space-y-1 border-t border-slate-800 pt-2">
                <div className="flex justify-between text-slate-300">
                  <span>Total Thrust</span>
                  <span className="tabular-nums text-amber-300">{vessel.propulsion.totalThrustKn.toLocaleString()} kN</span>
                </div>
                <input
                  type="range"
                  min={100}
                  max={12000}
                  step={50}
                  value={vessel.propulsion.totalThrustKn}
                  onChange={(e) =>
                    onUpdateVessel(vessel.id, {
                      propulsion: { ...vessel.propulsion, totalThrustKn: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-400"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-slate-300">
                  <span>Specific Impulse (Isp)</span>
                  <span className="tabular-nums text-amber-300">{vessel.propulsion.ispSec} s</span>
                </div>
                <input
                  type="range"
                  min={300}
                  max={6000}
                  step={20}
                  value={vessel.propulsion.ispSec}
                  onChange={(e) => {
                    const isp = Number(e.target.value);
                    const wet = vessel.mass.dryTonnes + vessel.mass.propellantTonnes + vessel.mass.payloadTonnes;
                    const dryPay = Math.max(vessel.mass.dryTonnes + vessel.mass.payloadTonnes, 0.1);
                    const dv = (isp * 9.80665 * Math.log(wet / dryPay)) / 1000;
                    onUpdateVessel(vessel.id, {
                      propulsion: { ...vessel.propulsion, ispSec: isp, deltaVKms: Number(dv.toFixed(2)) },
                    });
                  }}
                  className="w-full accent-amber-400"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-slate-300">
                  <span>Propellant Load</span>
                  <span className="tabular-nums text-emerald-300">{vessel.mass.propellantTonnes.toFixed(0)} t</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={1200}
                  step={5}
                  value={vessel.mass.propellantTonnes}
                  onChange={(e) => {
                    const prop = Number(e.target.value);
                    const wet = vessel.mass.dryTonnes + prop + vessel.mass.payloadTonnes;
                    const dryPay = Math.max(vessel.mass.dryTonnes + vessel.mass.payloadTonnes, 0.1);
                    const dv = (vessel.propulsion.ispSec * 9.80665 * Math.log(wet / dryPay)) / 1000;
                    onUpdateVessel(vessel.id, {
                      mass: { ...vessel.mass, propellantTonnes: prop },
                      propulsion: { ...vessel.propulsion, deltaVKms: Number(dv.toFixed(2)) },
                    });
                  }}
                  className="w-full accent-emerald-400"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 border-t border-slate-800 pt-2">
                <label className="space-y-1 text-slate-300">
                  <span>Hull Armor Tint</span>
                  <input
                    type="color"
                    value={vessel.hullHex}
                    onChange={(e) => onUpdateVessel(vessel.id, { hullHex: e.target.value })}
                    className="h-7 w-full cursor-pointer border border-slate-700 bg-slate-950 p-0.5"
                  />
                </label>
                <label className="space-y-1 text-slate-300">
                  <span>Plasma Accent</span>
                  <input
                    type="color"
                    value={vessel.accentHex}
                    onChange={(e) => onUpdateVessel(vessel.id, { accentHex: e.target.value })}
                    className="h-7 w-full cursor-pointer border border-slate-700 bg-slate-950 p-0.5"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-1.5 border-t border-slate-800 pt-2 font-sans text-[11px]">
                <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vessel.hasCargoDoors}
                    onChange={(e) => onUpdateVessel(vessel.id, { hasCargoDoors: e.target.checked })}
                    className="accent-sky-400"
                  />
                  <span>Bay Doors</span>
                </label>
                <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vessel.hasLidarDish}
                    onChange={(e) => onUpdateVessel(vessel.id, { hasLidarDish: e.target.checked })}
                    className="accent-sky-400"
                  />
                  <span>Lidar Dish</span>
                </label>
              </div>

              {/* Modular 3D Hardpoint Builder */}
              <div className="space-y-2 border-t border-slate-800 pt-2.5">
                <div className="flex items-center justify-between text-slate-200 font-semibold">
                  <span>Modular Hardpoints</span>
                  <span className="font-mono text-[10px] text-sky-400 tabular-nums">
                    {(vessel.hardpoints ?? []).length} mounted
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={newHpSlot}
                    onChange={(e) => setNewHpSlot(e.target.value as HardpointSlot)}
                    className="border border-slate-700 bg-slate-950 px-1.5 py-1 text-[10px] text-slate-200"
                  >
                    {HARDPOINT_SLOTS.map((sl) => (
                      <option key={sl.id} value={sl.id}>
                        {sl.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newHpKind}
                    onChange={(e) => setNewHpKind(e.target.value as HardpointKind)}
                    className="border border-slate-700 bg-slate-950 px-1.5 py-1 text-[10px] text-slate-200"
                  >
                    {(Object.keys(HARDPOINT_KINDS) as HardpointKind[]).map((k) => (
                      <option key={k} value={k}>
                        {HARDPOINT_KINDS[k].short}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  onClick={() => {
                    const current = vessel.hardpoints ?? [];
                    const filtered = current.filter((h) => h.slot !== newHpSlot);
                    const next = [...filtered, createHardpointModule(newHpSlot, newHpKind)];
                    onUpdateVessel(vessel.id, applyHardpointsToVessel(vessel, next));
                  }}
                  className="flex w-full items-center justify-center gap-1 border border-sky-500/60 bg-sky-500/15 py-1.5 font-sans text-[11px] font-medium text-sky-200 hover:bg-sky-500/25"
                >
                  <Plus className="h-3 w-3" />
                  {(vessel.hardpoints ?? []).some((h) => h.slot === newHpSlot)
                    ? 'Swap Module at Slot'
                    : 'Attach Module in 3D'}
                </button>

                {(vessel.hardpoints ?? []).length > 0 && (
                  <div className="space-y-1 pt-1">
                    {(vessel.hardpoints ?? []).map((hp) => {
                      const spec = HARDPOINT_KINDS[hp.kind];
                      return (
                        <div
                          key={hp.id}
                          className="flex items-center justify-between gap-2 border border-slate-800 bg-slate-900/70 px-2 py-1 text-[10px]"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-slate-100">{hp.label}</div>
                            <div className="font-mono text-[9px] text-slate-400 tabular-nums">
                              +{hp.massTonnes}t
                              {hp.thrustKnDelta ? ` · +${hp.thrustKnDelta}kN` : ''}
                              {hp.powerMwDelta ? ` · ${hp.powerMwDelta > 0 ? '+' : ''}${hp.powerMwDelta}MW` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <select
                              value={hp.kind}
                              onChange={(e) => {
                                const nextKind = e.target.value as HardpointKind;
                                const next = (vessel.hardpoints ?? []).map((item) =>
                                  item.slot === hp.slot ? createHardpointModule(hp.slot, nextKind) : item
                                );
                                onUpdateVessel(vessel.id, applyHardpointsToVessel(vessel, next));
                              }}
                              className="border border-slate-700 bg-slate-950 px-1 py-0.5 text-[9px] text-slate-300"
                              title="Swap module kind"
                              style={{ borderColor: spec.accentHex }}
                            >
                              {(Object.keys(HARDPOINT_KINDS) as HardpointKind[]).map((k) => (
                                <option key={k} value={k}>
                                  {HARDPOINT_KINDS[k].short}
                                </option>
                              ))}
                            </select>
                            <button
                              onClick={() => {
                                const next = (vessel.hardpoints ?? []).filter((item) => item.slot !== hp.slot);
                                onUpdateVessel(vessel.id, applyHardpointsToVessel(vessel, next));
                              }}
                              className="p-0.5 text-slate-500 hover:text-rose-400"
                              title="Remove module"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                onClick={() => {
                  const macro = generateFreeCadScript(vessel);
                  const slug = `${vessel.designation}_${vessel.name.replace(/\s+/g, '_')}.py`;
                  triggerTextDownload(slug, macro);
                  setExportNotice(`Downloaded live FreeCAD macro ${slug}`);
                  window.setTimeout(() => setExportNotice(null), 3500);
                }}
                className="flex w-full items-center justify-center gap-1.5 border border-slate-700 bg-slate-900 py-1.5 font-sans text-[11px] text-slate-200 hover:bg-slate-800"
              >
                <Download className="h-3 w-3" />
                Download Live FreeCAD Macro (.py)
              </button>

              {onResetVessel && hasCustomOverride && (
                <button
                  onClick={() => onResetVessel(vessel.id)}
                  className="w-full border border-slate-700 bg-slate-900 py-1.5 font-sans text-[11px] text-amber-300 hover:bg-slate-800"
                >
                  Reset Parametric Edits
                </button>
              )}
            </div>
          ) : selectedComp ? (
            <div className="mt-3 space-y-3">
              <p className="text-[11px] leading-relaxed text-slate-300">{selectedComp.description}</p>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-800 pt-3 font-mono tabular-nums">
                <div>
                  <dt className="text-[10px] text-slate-500">Subsystem</dt>
                  <dd className="text-slate-200">{selectedComp.subsystem}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-500">Validation</dt>
                  <dd
                    className={
                      selectedComp.validationStatus === 'pass'
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }
                  >
                    {selectedComp.validationStatus.toUpperCase()}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-500">Material</dt>
                  <dd className="text-slate-200">{selectedComp.material}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-500">Mass</dt>
                  <dd className="text-slate-200">{selectedComp.massKg.toLocaleString()} kg</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-500">Envelope</dt>
                  <dd className="text-slate-200">
                    {selectedComp.dimensionsM.x}×{selectedComp.dimensionsM.z}×{selectedComp.dimensionsM.y} m
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-500">Safety Factor</dt>
                  <dd className="text-slate-200">{selectedComp.safetyFactor.toFixed(2)}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-500">Thermal Range</dt>
                  <dd className="text-slate-200">{selectedComp.tempRangeC}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-500">Power</dt>
                  <dd className="text-slate-200">{selectedComp.powerKw} kW</dd>
                </div>
                {selectedComp.thrustKn !== undefined && (
                  <div>
                    <dt className="text-[10px] text-slate-500">Thrust</dt>
                    <dd className="text-sky-300">{selectedComp.thrustKn} kN</dd>
                  </div>
                )}
                {selectedComp.ispSec !== undefined && (
                  <div>
                    <dt className="text-[10px] text-slate-500">Specific Impulse</dt>
                    <dd className="text-sky-300">{selectedComp.ispSec} s</dd>
                  </div>
                )}
              </dl>

              <div className="border-t border-slate-800 pt-2.5">
                <div className="font-mono text-[10px] text-slate-500">
                  CAD Node: <span className="text-slate-300">{selectedComp.cadNodeName}</span>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => setIsolateSelected((v) => !v)}
                  className={`flex-1 border px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                    isolateSelected
                      ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 bg-slate-800/70 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {isolateSelected ? 'Show All Hull' : 'Isolate Part'}
                </button>
                <button
                  onClick={() => {
                    onSelectComponent(null);
                    setIsolateSelected(false);
                    sceneApiRef.current?.resetCamera();
                  }}
                  className="border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                >
                  All Parts
                </button>
              </div>
            </div>
          ) : showImportedModel && importedAsset ? (
            <div className="mt-2.5 space-y-2">
              <div className="font-mono text-[10px] text-slate-400 tabular-nums border-b border-slate-800 pb-2">
                {importedAsset.meshCount} meshes · {importedAsset.triangleCount.toLocaleString()} tris ·{' '}
                {importedAsset.measuredDimensionsM.length.toFixed(2)}×{importedAsset.measuredDimensionsM.beam.toFixed(2)}×{importedAsset.measuredDimensionsM.height.toFixed(2)} m
              </div>
              <div className="divide-y divide-slate-800/80 max-h-72 overflow-y-auto">
                {importedAsset.nodeNames.length === 0 ? (
                  <p className="py-3 text-slate-400">No named nodes found in this file.</p>
                ) : (
                  importedAsset.nodeNames.map((n, i) => (
                    <button
                      key={`${n}-${i}`}
                      onClick={() => {
                        setSelectedNodeName(n);
                        sceneApiRef.current?.focusImportedNode(n);
                      }}
                      className={`flex w-full items-center justify-between px-1.5 py-2 text-left transition-colors ${
                        selectedNodeName === n
                          ? 'bg-sky-500/15 text-sky-200'
                          : 'text-slate-300 hover:bg-slate-800/50'
                      }`}
                    >
                      <span className="truncate font-mono text-[11px]">{n}</span>
                      <span className="ml-2 text-[10px] text-slate-500 shrink-0">Focus</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="mt-2.5 divide-y divide-slate-800/80">
              {vessel.components.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    onSelectComponent(c.id, c.name);
                    const span = Math.max(c.dimensionsM.x, c.dimensionsM.y, c.dimensionsM.z, 3);
                    sceneApiRef.current?.flyTo(
                      new THREE.Vector3(
                        c.positionM.x + span * 1.15,
                        c.positionM.y + span * 0.72,
                        c.positionM.z + span * 1.35
                      ),
                      new THREE.Vector3(c.positionM.x, c.positionM.y, c.positionM.z)
                    );
                  }}
                  className="flex w-full items-center justify-between py-2 text-left hover:bg-slate-800/50 px-1.5 transition-colors"
                >
                  <div>
                    <div className="font-medium text-slate-200">{c.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {c.code} · {c.subsystem} · {c.massKg.toLocaleString()} kg
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[10px] ${
                      c.validationStatus === 'pass' ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {c.validationStatus === 'pass' ? 'Pass' : 'Warn'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </aside>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div
        className={`absolute bottom-4 left-1/2 z-20 w-[min(980px,95vw)] -translate-x-1/2 transition-transform duration-200 ${
          dockOpen ? 'translate-y-0' : 'translate-y-[calc(100%-30px)]'
        }`}
      >
        <div className="flex justify-center">
          <button
            onClick={() => setDockOpen((v) => !v)}
            className="flex items-center gap-1.5 border border-b-0 border-slate-700/80 bg-[#0D1420]/95 px-3 py-1 font-mono text-[11px] text-slate-300 hover:text-white whitespace-nowrap shrink-0"
          >
            {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            {dockOpen ? 'Hide Controls' : 'Show Controls'}
          </button>
        </div>

        <div className="border border-slate-700/80 bg-[#0D1420]/95 px-4 py-2.5 text-xs">
          {/* Row 1: Deck Navigator + Source Toggle + Inspector */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-1 overflow-x-auto">
              <span className="mr-1.5 font-mono text-[10px] text-slate-500 whitespace-nowrap">
                Deck
              </span>
              <button
                onClick={() => {
                  const cur = activeDeckIndex ?? 0;
                  const prev = cur <= 1 ? null : cur - 1;
                  setActiveRoomId(null);
                  onSelectDeck(prev);
                }}
                disabled={activeDeckIndex === null}
                className="border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-35 shrink-0"
                title="Previous deck"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => {
                  setActiveRoomId(null);
                  onSelectDeck(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeDeckIndex === null
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                }`}
              >
                Exterior
              </button>
              {vessel.decks.map((dk) => (
                <button
                  key={dk.id}
                  onClick={() => {
                    setActiveRoomId(null);
                    onSelectDeck(dk.index);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activeDeckIndex === dk.index
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  Deck {dk.index}
                </button>
              ))}
              <button
                onClick={() => {
                  const next =
                    activeDeckIndex === null
                      ? vessel.decks[0]?.index ?? null
                      : Math.min(activeDeckIndex + 1, vessel.decks.length);
                  setActiveRoomId(null);
                  onSelectDeck(next);
                }}
                disabled={activeDeckIndex === vessel.decks.length}
                className="border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-35 shrink-0"
                title="Next deck"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {importedAsset && (
                <button
                  onClick={() => onToggleShowImported(!showImportedModel)}
                  className={`border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                    showImportedModel
                      ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {showImportedModel ? 'Showing Import' : 'View Import'}
                </button>
              )}
              <button
                onClick={() =>
                  onUpdateSim({
                    environmentMode: sim.environmentMode === 'drydock' ? 'studio' : 'drydock',
                  })
                }
                className={`flex items-center gap-1 border px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  sim.environmentMode === 'drydock'
                    ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
                title="Switch between Orbital Drydock Hangar and CAD Studio"
              >
                <Warehouse className="h-3 w-3" />
                {sim.environmentMode === 'drydock' ? 'Drydock' : 'Studio'}
              </button>
              {onOpenFlight && (
                <button
                  onClick={onOpenFlight}
                  className="flex items-center gap-1 border border-sky-500/70 bg-sky-500/15 px-2 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 whitespace-nowrap shrink-0"
                  title="Launch Live Orbital Flight & Burn Simulator"
                >
                  <Orbit className="h-3 w-3" />
                  Fly
                </button>
              )}
              <button
                onClick={() => void handleExportGlb()}
                disabled={exportingGlb}
                className="flex items-center gap-1 border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                title="Export binary .GLB + CAD metadata JSON"
              >
                <Download className="h-3 w-3" />
                {exportingGlb ? 'Exporting...' : 'Export GLB'}
              </button>
              <button
                onClick={onOpenImport}
                className="border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Import
              </button>
              <button
                onClick={() => {
                  setInspectorTab('design');
                  setInspectorOpen(true);
                }}
                className={`flex items-center gap-1 border px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  inspectorOpen && inspectorTab === 'design'
                    ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                Tune
              </button>
              <button
                onClick={() => {
                  onSelectDeck(null);
                  setActiveRoomId(null);
                  sceneApiRef.current?.resetCamera();
                }}
                className="flex items-center gap-1 border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
                title="Reset camera"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>
          </div>

          {activeDeck && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-1 overflow-x-auto">
                <span className="mr-1 font-mono text-[10px] text-amber-400 whitespace-nowrap">
                  Rooms
                </span>
                {activeDeck.rooms.map((rm) => (
                  <button
                    key={rm.id}
                    onClick={() => {
                      setActiveRoomId(rm.id);
                      const wx = activeDeck.centerX + rm.x;
                      const wy = activeDeck.elevationY + 1.5;
                      const wz = rm.z;
                      sceneApiRef.current?.flyTo(
                        new THREE.Vector3(
                          wx + Math.max(rm.length, 3) * 0.9,
                          wy + 2.8,
                          wz + Math.max(rm.width, 3) * 1.1
                        ),
                        new THREE.Vector3(wx, activeDeck.elevationY + 0.5, wz)
                      );
                    }}
                    className={`border px-2 py-0.5 text-[11px] whitespace-nowrap shrink-0 ${
                      activeRoomId === rm.id
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {rm.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => onUpdateSim({ bayDoorsOpen: !sim.bayDoorsOpen })}
                  className={`border px-2 py-0.5 text-[11px] whitespace-nowrap ${
                    sim.bayDoorsOpen
                      ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  {sim.bayDoorsOpen ? 'Doors Open' : 'Doors'}
                </button>
                <button
                  onClick={() => onUpdateSim({ walkMode: !sim.walkMode })}
                  className={`flex items-center gap-1 border px-2 py-0.5 text-[11px] whitespace-nowrap ${
                    sim.walkMode
                      ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  <Footprints className="h-3 w-3" />
                  Walk
                </button>
                <button
                  onClick={() => sceneApiRef.current?.nudgeCamera(2.5, 0, 0)}
                  className="border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800"
                  title="Step forward (W)"
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  onClick={() => sceneApiRef.current?.nudgeCamera(-2.5, 0, 0)}
                  className="border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800"
                  title="Step back (S)"
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
                <button
                  onClick={() => sceneApiRef.current?.nudgeCamera(0, 0, -2.5)}
                  className="border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800"
                  title="Step left (A)"
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
                <button
                  onClick={() => sceneApiRef.current?.nudgeCamera(0, 0, 2.5)}
                  className="border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800"
                  title="Step right (D)"
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {sim.phase4dEnabled && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-2 font-mono text-[10px] tabular-nums">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-sky-400 font-semibold whitespace-nowrap">4D / 5D</span>
                <span className="truncate text-slate-200">{model4d5d.activePhase.shortLabel}</span>
                <span className="text-slate-400 whitespace-nowrap">
                  T+{(model4d5d.totalDurationMonths * sim.phase4dProgress).toFixed(1)}/{model4d5d.totalDurationMonths}m
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={sim.phase4dProgress}
                  onChange={(e) => onUpdateSim({ phase4dProgress: Number(e.target.value) })}
                  className="w-28 sm:w-40 accent-sky-400"
                />
              </div>
              <div className="flex items-center gap-3 text-slate-300">
                <span>
                  EV <strong className="text-sky-300">${model4d5d.evUsdM.toFixed(0)}M</strong> / ${model4d5d.totalCapexUsdM.toFixed(0)}M
                </span>
                <span>Risk {model4d5d.overallRiskScore}</span>
                {onOpenPlanning && (
                  <button
                    onClick={onOpenPlanning}
                    className="border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-sky-300 hover:bg-slate-800 whitespace-nowrap"
                  >
                    Full 4D/5D
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Row 2: Simulation, Explode, Throttle & Display Flags */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                onClick={() => onUpdateSim({ playing: !sim.playing })}
                className={`flex items-center gap-1.5 border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  sim.playing
                    ? 'border-sky-500/70 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-800 text-slate-200'
                }`}
              >
                {sim.playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                {sim.playing ? 'Pause' : 'Simulate'}
              </button>

              <label className="flex items-center gap-2 font-mono text-[10px] text-slate-400">
                <span className="whitespace-nowrap">Throttle {Math.round(sim.throttle * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={sim.throttle}
                  onChange={(e) => onUpdateSim({ throttle: Number(e.target.value) })}
                  className="w-20 accent-sky-400"
                />
              </label>

              <label className="flex items-center gap-2 font-mono text-[10px] text-slate-400">
                <span className="whitespace-nowrap">Explode {Math.round(sim.explodeFactor * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={sim.explodeFactor}
                  onChange={(e) => onUpdateSim({ explodeFactor: Number(e.target.value) })}
                  className="w-20 accent-amber-400"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => onUpdateSim({ phase4dEnabled: !sim.phase4dEnabled })}
                className={`flex items-center gap-1 border px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  sim.phase4dEnabled
                    ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
                title="Toggle 4D assembly phase sequencing & 5D cost HUD"
              >
                <Clock className="h-3 w-3" />
                4D/5D
              </button>
              <button
                onClick={() =>
                  onUpdateSim({
                    overlayMode: sim.overlayMode === 'thermal' ? 'none' : 'thermal',
                  })
                }
                className={`flex items-center gap-1 border px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  sim.overlayMode === 'thermal'
                    ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
                title="Toggle FLIR thermal dissipation overlay"
              >
                <Flame className="h-3 w-3" />
                Thermal
              </button>
              <button
                onClick={() =>
                  onUpdateSim({
                    overlayMode: sim.overlayMode === 'fea' ? 'none' : 'fea',
                  })
                }
                className={`flex items-center gap-1 border px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  sim.overlayMode === 'fea'
                    ? 'border-cyan-500 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
                title="Toggle structural FEA stress tensor heat map"
              >
                <Activity className="h-3 w-3" />
                FEA
              </button>
              <button
                onClick={() => onUpdateSim({ bayDoorsOpen: !sim.bayDoorsOpen })}
                className={`border px-2 py-1 text-[11px] whitespace-nowrap shrink-0 ${
                  sim.bayDoorsOpen
                    ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                Bay Doors
              </button>
              <button
                onClick={() => {
                  const nextOpen = !roverPanelOpen;
                  setRoverPanelOpen(nextOpen);
                  if (nextOpen && !roverTargetDeployed) {
                    setRoverTargetDeployed(true);
                    onUpdateSim({ roverDeployed: true });
                  }
                }}
                className={`flex items-center gap-1 border px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  roverPanelOpen || roverTargetDeployed
                    ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
                title="Deploy surface rover subsystem & view landing descent stage telemetry"
              >
                <Truck className="h-3 w-3" />
                Rover
              </button>
              <button
                onClick={() => onUpdateSim({ gimbalTest: !sim.gimbalTest })}
                className={`border px-2 py-1 text-[11px] whitespace-nowrap shrink-0 ${
                  sim.gimbalTest
                    ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                Gimbal Test
              </button>
              <button
                onClick={() => onUpdateSim({ xrayHull: !sim.xrayHull })}
                className={`flex items-center gap-1 border px-2 py-1 text-[11px] whitespace-nowrap shrink-0 ${
                  sim.xrayHull
                    ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Eye className="h-3 w-3" />
                X-Ray
              </button>
              <button
                onClick={() => onUpdateSim({ wireframe: !sim.wireframe })}
                className={`flex items-center gap-1 border px-2 py-1 text-[11px] whitespace-nowrap shrink-0 ${
                  sim.wireframe
                    ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Grid className="h-3 w-3" />
                Mesh
              </button>
              <button
                onClick={() => onUpdateSim({ showAxes: !sim.showAxes })}
                className={`flex items-center gap-1 border px-2 py-1 text-[11px] whitespace-nowrap shrink-0 ${
                  sim.showAxes
                    ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Move3d className="h-3 w-3" />
                Axes
              </button>
              <button
                onClick={() => onUpdateSim({ bloomEnabled: !sim.bloomEnabled })}
                className={`flex items-center gap-1 border px-2 py-1 text-[11px] whitespace-nowrap shrink-0 ${
                  sim.bloomEnabled
                    ? 'border-cyan-500 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
                title="Toggle selective neon bloom on plasma drives and reactor rings"
              >
                <Sparkles className="h-3 w-3" />
                Bloom
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
