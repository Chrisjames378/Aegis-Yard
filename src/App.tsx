import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  INITIAL_EVIDENCE_RECORDS,
  INITIAL_FLEET,
  INITIAL_VERIFICATION_MATRIX,
} from './data/fleetData';
import {
  BotAuthority,
  BotProposedPatch,
  BotTask,
  DrawingVerificationResult,
  EvidenceRecord,
  ImportedCadAsset,
  Params5D,
  SimState,
  SpacecraftSpec,
  VerificationItem,
  VerificationStatus,
  WorkspaceView,
} from './types/spacecraft';
import { DEFAULT_PARAMS_5D } from './utils/modeling4d5d';
import { SpacecraftViewport } from './components/SpacecraftViewport';
import { BlueprintsView } from './components/BlueprintsView';
import { Modeling4d5dView } from './components/Modeling4d5dView';
import { FleetView } from './components/FleetView';
import { VerificationView } from './components/VerificationView';
import { ImportCadView } from './components/ImportCadView';
import { DesignCanvasView } from './components/DesignCanvasView';
import { FlightSimView } from './components/FlightSimView';
import { UserManualView } from './components/UserManualView';
import { LandingPageView } from './components/LandingPageView';
import { AiEngineerDrawer } from './components/AiEngineerDrawer';
import { CommandPalette } from './components/CommandPalette';
import { Search } from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  auth,
  listEvidenceFromCloud,
  loadWorkspacePrefsFromCloud,
  saveEvidenceToCloud,
  saveWorkspacePrefsToCloud,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import { Analytics } from '@vercel/analytics/react';

const STORAGE_EVIDENCE = 'aegis-yard-evidence-v1';
const STORAGE_CUSTOM_FLEET = 'aegis-yard-custom-fleet-v1';
const STORAGE_PARAMS_5D = 'aegis-yard-5d-params-v1';
const STORAGE_VESSEL_OVERRIDES = 'aegis-yard-vessel-overrides-v1';

const NAV_ITEMS: Array<{ id: WorkspaceView; label: string }> = [
  { id: 'viewport', label: 'Viewport' },
  { id: 'flight', label: 'Flight' },
  { id: 'blueprints', label: 'Blueprints' },
  { id: 'planning', label: '4D / 5D' },
  { id: 'canvas', label: 'Canvas' },
  { id: 'fleet', label: 'Fleet' },
  { id: 'verification', label: 'Verification' },
  { id: 'import', label: 'Import' },
];

export default function App() {
  const [view, setView] = useState<WorkspaceView>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('view');
      if (
        p === 'manual' ||
        p === 'viewport' ||
        p === 'flight' ||
        p === 'blueprints' ||
        p === 'planning' ||
        p === 'canvas' ||
        p === 'fleet' ||
        p === 'verification' ||
        p === 'import'
      ) {
        return p;
      }
    }
    return 'home';
  });

  const navigateView = (nextView: WorkspaceView, vesselId?: string) => {
    const targetVessel = vesselId ?? activeVesselId;
    if (vesselId) {
      setActiveVesselId(vesselId);
      setActiveDeckIndex(null);
      setSelectedComponentId(null);
      setShowImportedModel(false);
    }
    setView(nextView);
    if (typeof window !== 'undefined') {
      const qs = new URLSearchParams();
      if (nextView !== 'home') {
        qs.set('view', nextView);
        if (targetVessel) qs.set('vessel', targetVessel);
      }
      const url = qs.toString() ? `?${qs.toString()}` : window.location.pathname;
      window.history.pushState({}, '', url);
    }
  };

  useEffect(() => {
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      const p = params.get('view');
      const v = params.get('vessel');
      if (v) setActiveVesselId(v);
      setView(
        p === 'manual' ||
          p === 'viewport' ||
          p === 'flight' ||
          p === 'blueprints' ||
          p === 'planning' ||
          p === 'canvas' ||
          p === 'fleet' ||
          p === 'verification' ||
          p === 'import'
          ? p
          : 'home'
      );
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const [customVessels, setCustomVessels] = useState<SpacecraftSpec[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CUSTOM_FLEET);
      return saved ? (JSON.parse(saved) as SpacecraftSpec[]) : [];
    } catch {
      return [];
    }
  });
  const [vesselOverrides, setVesselOverrides] = useState<Record<string, Partial<SpacecraftSpec>>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_VESSEL_OVERRIDES);
      return saved ? (JSON.parse(saved) as Record<string, Partial<SpacecraftSpec>>) : {};
    } catch {
      return {};
    }
  });
  const sharedLoadedRef = useRef(false);
  const autoAppliedIdsRef = useRef<Set<string>>(new Set());

  const baselineFleet: SpacecraftSpec[] = [...INITIAL_FLEET, ...customVessels];
  const fleet: SpacecraftSpec[] = baselineFleet.map((base) => {
    const ov = vesselOverrides[base.id];
    if (!ov) return base;
    return {
      ...base,
      ...ov,
      dimensionsM: ov.dimensionsM ? { ...base.dimensionsM, ...ov.dimensionsM } : base.dimensionsM,
      mass: ov.mass ? { ...base.mass, ...ov.mass } : base.mass,
      propulsion: ov.propulsion ? { ...base.propulsion, ...ov.propulsion } : base.propulsion,
      power: ov.power ? { ...base.power, ...ov.power } : base.power,
      components: ov.components ?? base.components,
      hardpoints: ov.hardpoints ?? base.hardpoints,
    };
  });

  const [activeVesselId, setActiveVesselId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const v = new URLSearchParams(window.location.search).get('vessel');
      if (v) return v;
    }
    return 'av-07-bastion';
  });
  const activeVessel = fleet.find((v) => v.id === activeVesselId) ?? fleet[0];

  const [activeDeckIndex, setActiveDeckIndex] = useState<number | null>(null);
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [prefillConceptPrompt, setPrefillConceptPrompt] = useState<string | null>(null);
  const [conceptRequestId, setConceptRequestId] = useState(0);
  const [requestedAiTab, setRequestedAiTab] = useState<'chat' | 'audit' | 'concept' | 'bot' | undefined>(undefined);
  const [tabRequestId, setTabRequestId] = useState(0);
  const [botSummary, setBotSummary] = useState<{ mode: string; userAway: boolean; totalRuns: number; agentCount: number }>({
    mode: 'idle_autonomous',
    userAway: false,
    totalRuns: 0,
    agentCount: 10,
  });
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const lastHeartbeatRef = useRef(0);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setCloudUser(u));
    return unsub;
  }, []);

  // Global Cmd+K / Ctrl+K command palette shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [params5d, setParams5d] = useState<Params5D>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PARAMS_5D);
      return saved ? { ...DEFAULT_PARAMS_5D, ...(JSON.parse(saved) as Partial<Params5D>) } : DEFAULT_PARAMS_5D;
    } catch {
      return DEFAULT_PARAMS_5D;
    }
  });

  const [sim, setSim] = useState<SimState>({
    playing: true,
    throttle: 0.35,
    timeScale: 1,
    bayDoorsOpen: false,
    gimbalTest: false,
    explodeFactor: 0,
    xrayHull: false,
    wireframe: false,
    showAxes: false,
    walkMode: false,
    overlayMode: 'none',
    phase4dEnabled: false,
    phase4dProgress: 1.0,
    show5dCostOverlay: false,
    environmentMode: 'drydock',
    bloomEnabled: true,
  });

  const [importedObject, setImportedObject] = useState<THREE.Object3D | null>(null);
  const [importedAsset, setImportedAsset] = useState<ImportedCadAsset | null>(null);
  const [showImportedModel, setShowImportedModel] = useState(false);

  const [matrix, setMatrix] = useState<VerificationItem[]>(INITIAL_VERIFICATION_MATRIX);
  const [lastDrawingVerification, setLastDrawingVerification] =
    useState<DrawingVerificationResult | null>(null);

  const [evidence, setEvidence] = useState<EvidenceRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_EVIDENCE);
      return saved ? (JSON.parse(saved) as EvidenceRecord[]) : INITIAL_EVIDENCE_RECORDS;
    } catch {
      return INITIAL_EVIDENCE_RECORDS;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_EVIDENCE, JSON.stringify(evidence));
    } catch {
      // ignore storage quota errors
    }
  }, [evidence]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CUSTOM_FLEET, JSON.stringify(customVessels));
    } catch {
      // ignore storage quota errors
    }
  }, [customVessels]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PARAMS_5D, JSON.stringify(params5d));
    } catch {
      // ignore storage quota errors
    }
  }, [params5d]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_VESSEL_OVERRIDES, JSON.stringify(vesselOverrides));
    } catch {
      // ignore
    }
  }, [vesselOverrides]);

  // Hydrate workspace preferences and evidence from Cloud Firestore on sign-in
  useEffect(() => {
    if (!cloudUser) return;
    void loadWorkspacePrefsFromCloud()
      .then((prefs) => {
        if (!prefs) return;
        const urlVessel =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('vessel')
            : null;
        if (!urlVessel && prefs.activeVesselId) {
          setActiveVesselId(prefs.activeVesselId);
        }
        setParams5d((prev) => ({
          ...prev,
          laborRateUsdHr: prefs.laborRateUsdHr,
          launchCostUsdKg: prefs.launchCostUsdKg,
          contingencyPct: prefs.contingencyPct,
          shifts: prefs.shifts,
          automationOffsetPct: prefs.automationOffsetPct,
        }));
      })
      .catch(() => undefined);

    void listEvidenceFromCloud()
      .then((cloudRecords) => {
        if (!cloudRecords.length) return;
        setEvidence((prev) => {
          const seen = new Set(prev.map((e) => e.id));
          const merged = [...prev];
          for (const rec of cloudRecords) {
            if (!seen.has(rec.id)) {
              merged.push({
                ...rec,
                subsystem: rec.subsystem as EvidenceRecord['subsystem'],
              });
            }
          }
          return merged;
        });
      })
      .catch(() => undefined);
  }, [cloudUser]);

  // Debounced cloud sync of workspace preferences & 5D levers when signed in
  useEffect(() => {
    if (!cloudUser) return;
    const t = window.setTimeout(() => {
      void saveWorkspacePrefsToCloud({
        activeVesselId,
        laborRateUsdHr: params5d.laborRateUsdHr,
        launchCostUsdKg: params5d.launchCostUsdKg,
        contingencyPct: params5d.contingencyPct,
        shifts: params5d.shifts,
        automationOffsetPct: params5d.automationOffsetPct,
      }).catch(() => undefined);
    }, 1400);
    return () => window.clearTimeout(t);
  }, [cloudUser, activeVesselId, params5d]);

  // Load shared persistent fleet state from server disk on first mount
  useEffect(() => {
    void fetch('/api/fleet/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.exists) {
          if (d.vesselOverrides && typeof d.vesselOverrides === 'object') {
            setVesselOverrides(d.vesselOverrides as Record<string, Partial<SpacecraftSpec>>);
          }
          if (Array.isArray(d.customVessels) && d.customVessels.length > 0) {
            setCustomVessels(d.customVessels as SpacecraftSpec[]);
          }
          if (Array.isArray(d.evidence) && d.evidence.length > 0) {
            setEvidence(d.evidence as EvidenceRecord[]);
          }
          if (Array.isArray(d.matrix) && d.matrix.length > 0) {
            setMatrix(d.matrix as VerificationItem[]);
          }
        }
        sharedLoadedRef.current = true;
      })
      .catch(() => {
        sharedLoadedRef.current = true;
      });
  }, []);

  // Persist shared fleet state to server disk (.aegis-fleet-state.json) whenever changes occur
  useEffect(() => {
    if (!sharedLoadedRef.current) return;
    const t = window.setTimeout(() => {
      void fetch('/api/fleet/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vesselOverrides,
          customVessels,
          evidence,
          matrix,
        }),
      }).catch(() => undefined);
    }, 600);
    return () => window.clearTimeout(t);
  }, [vesselOverrides, customVessels, evidence, matrix]);

  // Sync fleet snapshots to the autonomous 24/7 server bot on mount & changes
  useEffect(() => {
    const snapshots = fleet.map((v) => ({
      id: v.id,
      designation: v.designation,
      name: v.name,
      role: v.role,
      archetype: v.archetype,
      crew: v.crew,
      hasCentrifuge: v.hasCentrifuge,
      decksCount: v.decks.length,
      dimensionsM: v.dimensionsM,
      mass: v.mass,
      propulsion: v.propulsion,
      power: v.power,
      components: v.components.map((c) => ({
        code: c.code,
        name: c.name,
        subsystem: c.subsystem,
        safetyFactor: c.safetyFactor,
        massKg: c.massKg,
        material: c.material,
        validationStatus: c.validationStatus,
      })),
      standards: v.standards,
    }));
    void fetch('/api/bot/sync-fleet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vessels: snapshots }),
    }).catch(() => undefined);
  }, [customVessels, vesselOverrides]);

  // Send throttled user activity heartbeats so idle-aware autonomous bot knows when you step away
  useEffect(() => {
    const sendHeartbeat = () => {
      const now = Date.now();
      if (now - lastHeartbeatRef.current < 12000) return;
      lastHeartbeatRef.current = now;
      void fetch('/api/bot/heartbeat', { method: 'POST' }).catch(() => undefined);
    };
    sendHeartbeat();
    window.addEventListener('pointerdown', sendHeartbeat, { passive: true });
    window.addEventListener('keydown', sendHeartbeat, { passive: true });
    window.addEventListener('wheel', sendHeartbeat, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', sendHeartbeat);
      window.removeEventListener('keydown', sendHeartbeat);
      window.removeEventListener('wheel', sendHeartbeat);
    };
  }, []);

  // Lightweight live poll so 4D/5D view displays autonomous bot run count & auto-apply runs safely
  useEffect(() => {
    const poll = () => {
      void fetch('/api/bot/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) {
            setBotSummary({
              mode: String(d.mode ?? 'idle_autonomous'),
              userAway: Boolean(d.userAway),
              totalRuns: Number(d.totalRuns ?? 0),
              agentCount: Array.isArray(d.agents) ? d.agents.length : 10,
            });
            const auth = d.authority as BotAuthority | undefined;
            if (auth === 'auto_apply' && Array.isArray(d.tasks)) {
              for (const t of d.tasks as BotTask[]) {
                if (
                  t.status === 'completed' &&
                  t.proposedPatch &&
                  !t.proposedPatch.applied &&
                  !t.proposedPatch.reverted &&
                  !autoAppliedIdsRef.current.has(t.id)
                ) {
                  autoAppliedIdsRef.current.add(t.id);
                  handleApplyBotPatch(t.vesselId, t.proposedPatch, t.id);
                  void fetch(`/api/bot/tasks/${encodeURIComponent(t.id)}/patch-status`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ applied: true, reverted: false }),
                  }).catch(() => undefined);
                }
              }
            }
          }
        })
        .catch(() => undefined);
    };
    poll();
    const id = window.setInterval(poll, 10000);
    return () => window.clearInterval(id);
  }, []);

  const handleSelectVessel = (vesselId: string, goTo?: 'viewport' | 'blueprints' | 'flight') => {
    setActiveVesselId(vesselId);
    setActiveDeckIndex(null);
    setSelectedComponentId(null);
    setShowImportedModel(false);
    if (goTo) navigateView(goTo, vesselId);
  };

  const handleUpdateSim = (patch: Partial<SimState>) => {
    setSim((prev) => ({ ...prev, ...patch }));
  };

  const handleModelImported = (obj: THREE.Object3D, asset: ImportedCadAsset) => {
    setImportedObject(obj);
    setImportedAsset(asset);
    setShowImportedModel(true);

    // Automatically update Verification Matrix with live imported CAD test result
    const nextStatus: VerificationStatus =
      asset.overallStatus === 'fail' ? 'failed' : 'verified';
    setMatrix((prev) =>
      prev.map((item) => {
        if (item.id === 'chk-real-import') {
          return {
            ...item,
            status: nextStatus,
            measured: `${asset.fileName} (${asset.triangleCount.toLocaleString()} tris)`,
            evidenceRef: asset.id.toUpperCase(),
            summary: `Loaded ${asset.fileType.toUpperCase()} (${asset.measuredDimensionsM.length.toFixed(2)}×${asset.measuredDimensionsM.beam.toFixed(2)}×${asset.measuredDimensionsM.height.toFixed(2)} m) with ${asset.checks.filter((c) => c.status === 'pass').length}/${asset.checks.length} checks passing.`,
            updatedAt: new Date().toISOString().slice(0, 10),
          };
        }
        return item;
      })
    );

    setEvidence((prev) => [
      {
        id: `ev-${Date.now()}`,
        vesselId: activeVessel.id,
        title: `Imported CAD test: ${asset.fileName}`,
        subsystem: 'CAD Pipeline',
        status: nextStatus,
        measuredValue: `${asset.measuredDimensionsM.length.toFixed(2)}×${asset.measuredDimensionsM.beam.toFixed(2)}×${asset.measuredDimensionsM.height.toFixed(2)} m`,
        requiredValue: `Valid ${asset.fileType.toUpperCase()} & normals`,
        author: 'CAD Validator',
        artifactRef: asset.fileName,
        notes: `${asset.meshCount} meshes, ${asset.triangleCount.toLocaleString()} triangles, overall status: ${asset.overallStatus}.`,
        timestamp: new Date().toISOString().slice(0, 10),
      },
      ...prev,
    ]);
  };

  const handleDrawingVerificationComplete = (result: DrawingVerificationResult) => {
    setLastDrawingVerification(result);
    setMatrix((prev) =>
      prev.map((item) =>
        item.id === 'chk-drawing'
          ? {
              ...item,
              status: result.overallPass ? 'verified' : 'outstanding',
              measured: `${result.checks.filter((c) => c.pass).length}/${result.checks.length} checks pass (${result.scaleLabel})`,
              evidenceRef: `BP-${activeVessel.designation}`,
              updatedAt: new Date().toISOString().slice(0, 10),
            }
          : item
      )
    );
    setEvidence((prev) => [
      {
        id: `ev-${Date.now()}`,
        vesselId: activeVessel.id,
        title: `True-scale blueprint verification (${result.scaleLabel})`,
        subsystem: 'Blueprint',
        status: result.overallPass ? 'verified' : 'outstanding',
        measuredValue: `${result.checks.filter((c) => c.pass).length}/${result.checks.length} passed`,
        requiredValue: 'Scale err < 0.1%, dims ±0.05 m',
        author: 'Blueprint Engine',
        artifactRef: `BP-${activeVessel.designation}-${Date.now().toString().slice(-4)}`,
        notes: `Verified orthographic SVG projection round-trip and deck bulkhead clearances.`,
        timestamp: new Date().toISOString().slice(0, 10),
      },
      ...prev,
    ]);
  };

  const handleAddEvidence = (record: Omit<EvidenceRecord, 'id' | 'timestamp'>) => {
    const id = `ev-${Date.now()}`;
    setEvidence((prev) => [
      {
        ...record,
        id,
        timestamp: new Date().toISOString().slice(0, 10),
      },
      ...prev,
    ]);
    if (cloudUser) {
      void saveEvidenceToCloud({ id, ...record }).catch(() => undefined);
    }
  };

  const handleUpdateItemStatus = (id: string, status: VerificationStatus) => {
    setMatrix((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status } : item))
    );
  };

  const handleAddConceptVessel = (spec: SpacecraftSpec) => {
    setCustomVessels((prev) => [...prev, spec]);
    setActiveVesselId(spec.id);
    setActiveDeckIndex(null);
    setSelectedComponentId(null);
    setShowImportedModel(false);
    navigateView('viewport', spec.id);
    setAiOpen(false);
  };

  const handleUpdateVessel = (vesselId: string, patch: Partial<SpacecraftSpec>) => {
    setVesselOverrides((prev) => {
      const existing = prev[vesselId] ?? {};
      return {
        ...prev,
        [vesselId]: {
          ...existing,
          ...patch,
          dimensionsM: patch.dimensionsM
            ? { ...(existing.dimensionsM ?? {}), ...patch.dimensionsM } as SpacecraftSpec['dimensionsM']
            : existing.dimensionsM,
          mass: patch.mass
            ? { ...(existing.mass ?? {}), ...patch.mass } as SpacecraftSpec['mass']
            : existing.mass,
          propulsion: patch.propulsion
            ? { ...(existing.propulsion ?? {}), ...patch.propulsion } as SpacecraftSpec['propulsion']
            : existing.propulsion,
          power: patch.power
            ? { ...(existing.power ?? {}), ...patch.power } as SpacecraftSpec['power']
            : existing.power,
          hardpoints: patch.hardpoints !== undefined ? patch.hardpoints : existing.hardpoints,
        },
      };
    });
  };

  const handleResetVessel = (vesselId: string) => {
    setVesselOverrides((prev) => {
      const next = { ...prev };
      delete next[vesselId];
      return next;
    });
  };

  const handleApplyBotPatch = (vesselId: string, patch: BotProposedPatch, taskId: string, sign = 1) => {
    const base = [...INITIAL_FLEET, ...customVessels].find((v) => v.id === vesselId);
    if (!base) return;
    setVesselOverrides((prev) => {
      const curOv = prev[vesselId] ?? {};
      const curMass = { ...base.mass, ...(curOv.mass ?? {}) };
      const curProp = { ...base.propulsion, ...(curOv.propulsion ?? {}) };
      const curPower = { ...base.power, ...(curOv.power ?? {}) };
      const curComps = curOv.components ?? base.components;

      const dryTonnes = Math.max(5, Number((curMass.dryTonnes + sign * (patch.dryTonnesDelta ?? 0)).toFixed(1)));
      const propellantTonnes = Math.max(5, Number((curMass.propellantTonnes + sign * (patch.propellantTonnesDelta ?? 0)).toFixed(1)));
      const radiatorMw = Math.max(0.1, Number((curPower.radiatorMw + sign * (patch.radiatorMwDelta ?? 0)).toFixed(2)));
      const totalThrustKn = Math.max(50, Math.round(curProp.totalThrustKn + sign * (patch.thrustKnDelta ?? 0)));
      const ispSec = Math.max(200, Math.round(curProp.ispSec + sign * (patch.ispSecDelta ?? 0)));
      const wet = dryTonnes + propellantTonnes + curMass.payloadTonnes;
      const dryPay = Math.max(dryTonnes + curMass.payloadTonnes, 0.1);
      const deltaVKms = Number(((ispSec * 9.80665 * Math.log(wet / dryPay)) / 1000).toFixed(2));

      const components = patch.minSafetyFactorBoost
        ? curComps.map((c) => ({
            ...c,
            safetyFactor: Number(Math.max(1.1, c.safetyFactor + sign * patch.minSafetyFactorBoost!).toFixed(2)),
            validationStatus:
              c.safetyFactor + sign * patch.minSafetyFactorBoost! >= 1.55 ? 'pass' : c.validationStatus,
          }))
        : curComps;

      return {
        ...prev,
        [vesselId]: {
          ...curOv,
          mass: { ...curMass, dryTonnes, propellantTonnes },
          power: { ...curPower, radiatorMw },
          propulsion: { ...curProp, totalThrustKn, ispSec, deltaVKms },
          components,
        },
      };
    });

    handleAddEvidence({
      vesselId,
      title: `Bot Patch ${sign > 0 ? 'Applied' : 'Reverted'}: ${patch.label}`,
      subsystem: 'Structure',
      status: sign > 0 ? 'verified' : 'outstanding',
      measuredValue: patch.label,
      requiredValue: 'Autonomous optimization',
      author: 'Aegis Build Bot',
      artifactRef: taskId.toUpperCase(),
      notes: patch.rationale,
    });
  };

  const handleRevertBotPatch = (vesselId: string, patch: BotProposedPatch, taskId: string) => {
    handleApplyBotPatch(vesselId, patch, taskId, -1);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#080C12] text-slate-100 print:block print:h-auto print:overflow-visible print:bg-white print:text-slate-900">
      {/* Top Bar Contract: Clean 3-zone header on Landing Page; streamlined studio nav inside workspace */}
      {view === 'home' ? (
        <header className="no-print flex h-[60px] shrink-0 items-center justify-between gap-8 border-b border-slate-800/80 bg-[#080C12] px-6">
          <a
            href={typeof window !== 'undefined' ? window.location.pathname : '/'}
            onClick={(e) => {
              e.preventDefault();
              navigateView('home');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
          >
            Aegis Yard
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <a href="#capabilities" className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#fleet" className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0">
              Fleet
            </a>
            <a href="#ai-crew" className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0">
              AI Crew
            </a>
            <a
              href="?view=manual"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                  e.preventDefault();
                  navigateView('manual');
                }
              }}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Manual
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              onClick={() => navigateView('viewport')}
              className="bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
            >
              Launch Studio
            </button>
          </div>
        </header>
      ) : (
        <header className="no-print flex h-[53px] shrink-0 items-center justify-between gap-8 border-b border-slate-800 bg-[#0A0F18] px-5">
          <button
            onClick={() => navigateView('home')}
            className="font-display text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0 hover:text-white"
            title="Return to Aegis Yard home"
          >
            Aegis Yard
          </button>

          <nav className="flex items-center gap-6 overflow-x-auto text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigateView(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'border-sky-400 text-slate-100'
                      : 'border-transparent text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden sm:flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              title="Open Quick Command Palette (Cmd+K / Ctrl+K)"
              aria-label="Open command palette"
            >
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-mono text-[10px] text-slate-400">⌘K</span>
            </button>
            <a
              href={`?view=manual&vessel=${encodeURIComponent(activeVessel.id)}`}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                  e.preventDefault();
                  navigateView('manual');
                }
              }}
              className={`border px-3 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                view === 'manual'
                  ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
              }`}
              title="Open real-time printable / PDF User Manual"
            >
              Manual PDF
            </a>
            <button
              onClick={() => {
                if (cloudUser) void signOutUser();
                else void signInWithGoogle().catch(() => undefined);
              }}
              className="border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              title={cloudUser ? `Signed in as ${cloudUser.email}` : 'Sign in with Google to sync to Cloud Firestore'}
            >
              {cloudUser ? 'Cloud Synced' : 'Sign In'}
            </button>
            <button
              onClick={() => setAiOpen((v) => !v)}
              className="bg-sky-500 px-3.5 py-1.5 text-xs font-medium text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
            >
              AI Crew ({botSummary.totalRuns})
            </button>
          </div>
        </header>
      )}

      {/* Shared Fleet Selector Ribbon (available in Viewport, Flight, Blueprints & 4D/5D) */}
      {(view === 'viewport' || view === 'flight' || view === 'blueprints' || view === 'planning') && (
        <div className="no-print flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-800/80 bg-[#0B111A] px-5 text-xs">
          <span className="mr-2 font-mono text-[10px] text-slate-500 whitespace-nowrap shrink-0">
            Fleet
          </span>
          {fleet.map((v) => {
            const active = v.id === activeVessel.id && !showImportedModel;
            return (
              <button
                key={v.id}
                onClick={() => handleSelectVessel(v.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                }`}
              >
                <span className="font-mono text-[10px]" style={{ color: v.accentHex }}>
                  {v.designation}
                </span>
                <span>{v.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Workspace Area */}
      <main className="relative flex-1 min-h-0 overflow-hidden print:static print:overflow-visible print:bg-white">
        {view === 'home' && (
          <LandingPageView
            fleet={fleet}
            params5d={params5d}
            totalBotRuns={botSummary.totalRuns}
            agentCount={botSummary.agentCount}
            onEnterView={navigateView}
            onOpenAiCrew={(tab) => {
              setRequestedAiTab(tab ?? 'bot');
              setTabRequestId((n) => n + 1);
              setAiOpen(true);
            }}
            onLaunchConceptPrompt={(prompt) => {
              setPrefillConceptPrompt(prompt);
              setConceptRequestId((n) => n + 1);
              setRequestedAiTab('concept');
              setTabRequestId((n) => n + 1);
              setAiOpen(true);
            }}
          />
        )}

        {view === 'viewport' && (
          <SpacecraftViewport
            vessel={activeVessel}
            activeDeckIndex={activeDeckIndex}
            onSelectDeck={setActiveDeckIndex}
            selectedComponentId={selectedComponentId}
            onSelectComponent={(id) => setSelectedComponentId(id)}
            sim={sim}
            onUpdateSim={handleUpdateSim}
            params5d={params5d}
            onOpenPlanning={() => navigateView('planning')}
            onOpenFlight={() => navigateView('flight')}
            importedObject={importedObject}
            importedAsset={importedAsset}
            showImportedModel={showImportedModel}
            onToggleShowImported={setShowImportedModel}
            onOpenImport={() => navigateView('import')}
            onUpdateVessel={handleUpdateVessel}
            onResetVessel={handleResetVessel}
            hasCustomOverride={Boolean(vesselOverrides[activeVessel.id])}
          />
        )}

        {view === 'flight' && (
          <FlightSimView
            vessel={activeVessel}
            params5d={params5d}
            userUid={cloudUser?.uid ?? null}
            onRequestSignIn={() => void signInWithGoogle().catch(() => undefined)}
            onOpenViewport={() => navigateView('viewport')}
          />
        )}

        {view === 'blueprints' && (
          <BlueprintsView
            vessel={activeVessel}
            importedAsset={importedAsset}
            lastDrawingVerification={lastDrawingVerification}
            onVerificationComplete={handleDrawingVerificationComplete}
            onSelectComponent={(id) => setSelectedComponentId(id)}
          />
        )}

        {view === 'planning' && (
          <Modeling4d5dView
            vessel={activeVessel}
            sim={sim}
            onUpdateSim={handleUpdateSim}
            params5d={params5d}
            onUpdateParams5d={(patch) => setParams5d((prev) => ({ ...prev, ...patch }))}
            onOpenInViewport={(compId) => {
              if (compId) setSelectedComponentId(compId);
              navigateView('viewport');
            }}
            onOpenBotHub={() => {
              setRequestedAiTab('bot');
              setTabRequestId((n) => n + 1);
              setAiOpen(true);
            }}
            botSummary={botSummary}
          />
        )}

        {view === 'fleet' && (
          <FleetView
            fleet={fleet}
            baselineFleet={baselineFleet}
            editedVesselIds={Object.keys(vesselOverrides)}
            params5d={params5d}
            activeVesselId={activeVessel.id}
            onSelectVessel={handleSelectVessel}
          />
        )}

        {view === 'verification' && (
          <VerificationView
            fleet={fleet}
            activeVessel={activeVessel}
            matrix={matrix}
            evidence={evidence}
            onAddEvidence={handleAddEvidence}
            onUpdateItemStatus={handleUpdateItemStatus}
            onJumpToView={(v) => navigateView(v)}
          />
        )}

        {view === 'canvas' && (
          <DesignCanvasView
            activeVessel={activeVessel}
            onSendToAiConcept={(prompt) => {
              setPrefillConceptPrompt(prompt);
              setConceptRequestId((n) => n + 1);
              setRequestedAiTab('concept');
              setTabRequestId((n) => n + 1);
              setAiOpen(true);
            }}
          />
        )}

        {view === 'import' && (
          <ImportCadView
            activeVessel={activeVessel}
            importedAsset={importedAsset}
            onModelImported={handleModelImported}
            onOpenInViewport={() => {
              setShowImportedModel(true);
              navigateView('viewport');
            }}
          />
        )}

        {view === 'manual' && (
          <UserManualView
            fleet={fleet}
            activeVessel={activeVessel}
            sim={sim}
            params5d={params5d}
            onSelectVessel={handleSelectVessel}
            onBackToWorkspace={() => navigateView('viewport')}
          />
        )}
      </main>

      {/* Global Cmd+K / Ctrl+K Command Palette */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        fleet={fleet}
        activeVessel={activeVessel}
        sim={sim}
        onNavigate={navigateView}
        onUpdateSim={handleUpdateSim}
        onOpenAiTab={(tab) => {
          setRequestedAiTab(tab);
          setTabRequestId((n) => n + 1);
          setAiOpen(true);
        }}
        onPrintManual={() => {
          navigateView('manual');
          window.setTimeout(() => window.print(), 250);
        }}
      />

      {/* Slide-Over AI Spacecraft Engineer & Build Bot Drawer */}
      <AiEngineerDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        fleet={fleet}
        vessel={activeVessel}
        selectedComponentId={selectedComponentId}
        activeDeckIndex={activeDeckIndex}
        importedAsset={importedAsset}
        onAddConceptVessel={handleAddConceptVessel}
        onAddEvidence={handleAddEvidence}
        onApplyBotPatch={(vId, p, tId) => handleApplyBotPatch(vId, p, tId, 1)}
        onRevertBotPatch={handleRevertBotPatch}
        prefillConceptPrompt={prefillConceptPrompt}
        conceptRequestId={conceptRequestId}
        requestedTab={requestedAiTab}
        tabRequestId={tabRequestId}
      />
      <Analytics />
    </div>
  );
}
