import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  AgentId,
  AgentProfile,
  AiAuditResponse,
  AiProviderId,
  AiProviderInfo,
  BotAuthority,
  BotJournalEntry,
  BotMode,
  BotProposedPatch,
  BotStatusPayload,
  BotTask,
  BotTaskType,
  EvidenceRecord,
  HullArchetype,
  ImportedCadAsset,
  SpacecraftSpec,
} from '../types/spacecraft';
import { saveAgentRunToCloud } from '../firebase';

interface AiEngineerDrawerProps {
  open: boolean;
  onClose: () => void;
  fleet: SpacecraftSpec[];
  vessel: SpacecraftSpec;
  selectedComponentId: string | null;
  activeDeckIndex: number | null;
  importedAsset: ImportedCadAsset | null;
  onAddConceptVessel: (spec: SpacecraftSpec) => void;
  onAddEvidence: (record: Omit<EvidenceRecord, 'id' | 'timestamp'>) => void;
  onApplyBotPatch?: (vesselId: string, patch: BotProposedPatch, taskId: string) => void;
  onRevertBotPatch?: (vesselId: string, patch: BotProposedPatch, taskId: string) => void;
  prefillConceptPrompt?: string | null;
  conceptRequestId?: number;
  requestedTab?: 'chat' | 'audit' | 'concept' | 'bot';
  tabRequestId?: number;
}

interface ChatMsg {
  role: 'user' | 'assistant';
  text: string;
}

const BOT_ACTIONS: Array<{ type: BotTaskType; label: string }> = [
  { type: 'warp_fuel_audit', label: 'Warp Fuel' },
  { type: 'build_cost_audit', label: 'USD Build' },
  { type: 'mass_dv_check', label: 'Mass & Δv' },
  { type: 'structural_audit', label: 'Structure' },
  { type: 'thermal_sizing', label: 'Thermal' },
  { type: 'rover_descent_audit', label: 'Rover' },
  { type: 'guidance_nav_audit', label: 'Guidance' },
  { type: 'eclss_life_support', label: 'ECLSS' },
  { type: 'cryo_boiloff_audit', label: 'Cryo' },
  { type: 'schedule_4d_audit', label: '4D Schedule' },
  { type: 'cost_5d_forecast', label: '5D Cost' },
  { type: 'cad_readiness', label: 'CAD Ready' },
  { type: 'ai_optimization', label: 'AI Brief' },
];

export const AiEngineerDrawer: React.FC<AiEngineerDrawerProps> = ({
  open,
  onClose,
  fleet,
  vessel,
  selectedComponentId,
  activeDeckIndex,
  importedAsset,
  onAddConceptVessel,
  onAddEvidence,
  onApplyBotPatch,
  onRevertBotPatch,
  prefillConceptPrompt,
  conceptRequestId,
  requestedTab,
  tabRequestId,
}) => {
  const [tab, setTab] = useState<'chat' | 'audit' | 'concept' | 'bot'>('chat');
  const [botSubTab, setBotSubTab] = useState<'agents' | 'queue' | 'journal' | 'cron'>('agents');
  const [providers, setProviders] = useState<AiProviderInfo[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<AiProviderId>('gemini');
  const [openaiModel, setOpenaiModel] = useState<'gpt-4o' | 'gpt-4o-mini' | 'o3-mini'>('gpt-4o');
  const [agentFilter, setAgentFilter] = useState<AgentId | 'all'>('all');
  const [swarmRunning, setSwarmRunning] = useState(false);

  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      text: `Ready to assist with ${vessel.designation} ${vessel.name}. Ask about USD build costs, Warp vs sublight Mars fuel budgets, Δv margins, structural safety, or FreeCAD/GLB exports.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<AiAuditResponse | null>(null);
  const [conceptPrompt, setConceptPrompt] = useState(
    'Fast Mars orbit courier for 16 crew with 12 km/s delta-v, centrifuge living ring, and nuclear thermal propulsion.'
  );

  // Persistent 24/7 Autonomous Multi-Agent Crew state
  const [botWorkerEnabled, setBotWorkerEnabled] = useState(true);
  const [botMode, setBotMode] = useState<BotMode>('idle_autonomous');
  const [botAuthority, setBotAuthority] = useState<BotAuthority>('propose');
  const [botPreferredProvider, setBotPreferredProvider] = useState<AiProviderId>('openai');
  const [botIdleTriggerSec, setBotIdleTriggerSec] = useState(45);
  const [botIntervalSec, setBotIntervalSec] = useState(25);
  const [botIncludeAi, setBotIncludeAi] = useState(false);
  const [botUserIdleSec, setBotUserIdleSec] = useState(0);
  const [botUserAway, setBotUserAway] = useState(false);
  const [botNextCycleInSec, setBotNextCycleInSec] = useState<number | null>(null);
  const [botTotalRuns, setBotTotalRuns] = useState(0);
  const [botBusy, setBotBusy] = useState(false);
  const [botAgents, setBotAgents] = useState<AgentProfile[]>([]);
  const [botTasks, setBotTasks] = useState<BotTask[]>([]);
  const [botJournal, setBotJournal] = useState<BotJournalEntry[]>([]);
  const [botWebhookAuth, setBotWebhookAuth] = useState(false);
  const [savedTaskIds, setSavedTaskIds] = useState<Record<string, boolean>>({});
  const [copiedCron, setCopiedCron] = useState(false);

  const [runningAgentId, setRunningAgentId] = useState<AgentId | null>(null);

  const fetchProviders = useCallback(async () => {
    try {
      const res = await fetch('/api/providers');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.providers)) {
        const list = data.providers as AiProviderInfo[];
        setProviders(list);
        const firstReady = list.find((p) => p.configured);
        if (firstReady) {
          setSelectedProvider((curr) =>
            list.some((p) => p.id === curr && p.configured) ? curr : firstReady.id
          );
        }
      }
    } catch {
      // ignore transient network error
    }
  }, []);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].role === 'assistant') {
        return [
          {
            role: 'assistant',
            text: `Ready to assist with ${vessel.designation} ${vessel.name}. Ask about USD build costs, Warp vs sublight Mars fuel budgets, surface rover descent, radiator thermal dissipation (>80%), or FreeCAD/GLB exports.`,
          },
        ];
      }
      return prev;
    });
  }, [vessel.id, vessel.designation, vessel.name]);

  const applyBotPayload = useCallback((data: Partial<BotStatusPayload>) => {
    if (typeof data.workerEnabled === 'boolean') setBotWorkerEnabled(data.workerEnabled);
    if (data.mode === 'idle_autonomous' || data.mode === 'always_on' || data.mode === 'manual') {
      setBotMode(data.mode);
    }
    if (data.authority === 'advisory' || data.authority === 'propose' || data.authority === 'auto_apply') {
      setBotAuthority(data.authority);
    }
    if (data.preferredProvider === 'gemini' || data.preferredProvider === 'openai' || data.preferredProvider === 'anthropic') {
      setBotPreferredProvider(data.preferredProvider);
    }
    if (typeof data.idleTriggerSec === 'number') setBotIdleTriggerSec(data.idleTriggerSec);
    if (typeof data.intervalSec === 'number') setBotIntervalSec(data.intervalSec);
    if (typeof data.includeAiCycles === 'boolean') setBotIncludeAi(data.includeAiCycles);
    if (typeof data.userIdleSec === 'number') setBotUserIdleSec(data.userIdleSec);
    if (typeof data.userAway === 'boolean') setBotUserAway(data.userAway);
    setBotNextCycleInSec(typeof data.nextCycleInSec === 'number' ? data.nextCycleInSec : null);
    if (typeof data.totalRuns === 'number') setBotTotalRuns(data.totalRuns);
    setBotBusy(Boolean(data.busy));
    setBotWebhookAuth(Boolean(data.webhookAuthEnabled));
    if (Array.isArray(data.agents)) setBotAgents(data.agents);
    if (Array.isArray(data.tasks)) setBotTasks(data.tasks);
    if (Array.isArray(data.journal)) setBotJournal(data.journal);
  }, []);

  const syncFleetSnapshots = useCallback(async () => {
    try {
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
        importedSummary:
          v.id === vessel.id && importedAsset
            ? {
                fileName: importedAsset.fileName,
                overallStatus: importedAsset.overallStatus,
                triangleCount: importedAsset.triangleCount,
                hasMetadata: Boolean(importedAsset.metadata),
              }
            : null,
      }));
      await fetch('/api/bot/sync-fleet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vessels: snapshots }),
      });
    } catch {
      // ignore
    }
  }, [fleet, vessel.id, importedAsset]);

  const pollBot = useCallback(async () => {
    try {
      const res = await fetch('/api/bot/status');
      if (!res.ok) return;
      const data = (await res.json()) as BotStatusPayload;
      applyBotPayload(data);
    } catch {
      // ignore
    }
  }, [applyBotPayload]);

  useEffect(() => {
    if (!open) return;
    void fetchProviders();
    void syncFleetSnapshots();
    void pollBot();
  }, [open, fetchProviders, syncFleetSnapshots, pollBot]);

  useEffect(() => {
    if (!open || tab !== 'bot') return;
    const id = window.setInterval(() => void pollBot(), 2200);
    return () => window.clearInterval(id);
  }, [open, tab, pollBot]);

  useEffect(() => {
    if (prefillConceptPrompt && conceptRequestId) {
      setConceptPrompt(prefillConceptPrompt);
      setTab('concept');
      setError(null);
    }
  }, [prefillConceptPrompt, conceptRequestId]);

  useEffect(() => {
    if (requestedTab && tabRequestId) {
      setTab(requestedTab);
      setError(null);
    }
  }, [requestedTab, tabRequestId]);

  if (!open) return null;

  const enqueueBotTask = async (type: BotTaskType) => {
    setError(null);
    await syncFleetSnapshots();
    try {
      const res = await fetch('/api/bot/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          vesselId: vessel.id,
          provider: selectedProvider,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Could not queue task.');
      }
      await pollBot();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to queue bot task.');
    }
  };

  const updateBotConfig = async (patch: {
    mode?: BotMode;
    authority?: BotAuthority;
    preferredProvider?: AiProviderId;
    idleTriggerSec?: number;
    intervalSec?: number;
    includeAiCycles?: boolean;
    workerEnabled?: boolean;
  }) => {
    await syncFleetSnapshots();
    try {
      const res = await fetch('/api/bot/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = (await res.json()) as BotStatusPayload;
        applyBotPayload(data);
      }
    } catch {
      // ignore
    }
  };

  const toggleAgent = async (agentId: AgentId, enabled: boolean) => {
    try {
      const res = await fetch(`/api/bot/agents/${encodeURIComponent(agentId)}/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (res.ok) {
        applyBotPayload((await res.json()) as BotStatusPayload);
      }
    } catch {
      // ignore
    }
  };

  const runSingleAgent = async (agentId: AgentId) => {
    setRunningAgentId(agentId);
    setError(null);
    await syncFleetSnapshots();
    try {
      const res = await fetch(`/api/bot/agents/${encodeURIComponent(agentId)}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vesselId: vessel.id, provider: selectedProvider }),
      });
      if (res.ok) {
        applyBotPayload((await res.json()) as BotStatusPayload);
        setAgentFilter(agentId);
        setBotSubTab('queue');
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d.error || 'Could not run agent.');
      }
    } catch {
      setError('Network error running agent.');
    } finally {
      setRunningAgentId(null);
    }
  };

  const runFullSwarm = async () => {
    setSwarmRunning(true);
    setError(null);
    await syncFleetSnapshots();
    try {
      const res = await fetch('/api/bot/swarm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vesselId: vessel.id, provider: selectedProvider }),
      });
      if (res.ok) {
        const data = (await res.json()) as BotStatusPayload;
        applyBotPayload(data);
        setBotSubTab('queue');
      }
    } catch {
      setError('Unable to dispatch agent swarm.');
    } finally {
      setSwarmRunning(false);
    }
  };

  const triggerBotNow = async () => {
    await syncFleetSnapshots();
    try {
      const res = await fetch('/api/bot/tick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const data = (await res.json()) as BotStatusPayload;
        applyBotPayload(data);
      }
    } catch {
      // ignore
    }
  };

  const clearCompletedBotTasks = async () => {
    try {
      const res = await fetch('/api/bot/clear-completed', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as BotStatusPayload;
        applyBotPayload(data);
      }
    } catch {
      // ignore
    }
  };

  const deleteBotTask = async (id: string) => {
    try {
      await fetch(`/api/bot/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await pollBot();
    } catch {
      // ignore
    }
  };

  const saveTaskToEvidence = (t: BotTask) => {
    onAddEvidence({
      vesselId: t.vesselId,
      title: `${t.agentName ? `[${t.agentName}] ` : 'Bot: '}${t.title} (${t.vesselLabel})`,
      subsystem:
        t.type === 'thermal_sizing'
          ? 'Thermal'
          : t.type === 'structural_audit'
          ? 'Structure'
          : t.type === 'cad_readiness'
          ? 'CAD Pipeline'
          : t.type === 'rover_descent_audit'
          ? 'Cargo'
          : t.type === 'guidance_nav_audit'
          ? 'Avionics'
          : t.type === 'eclss_life_support'
          ? 'Habitation'
          : t.type === 'cryo_boiloff_audit'
          ? 'Cryogenics'
          : 'Propulsion',
      status: t.recommendedStatus ?? 'prepared',
      measuredValue: t.measuredValue ?? 'Completed',
      requiredValue: t.requiredValue ?? 'Baseline',
      author: t.agentName || (t.source === 'external-webhook' ? 'External Bot' : 'Aegis Build Crew'),
      artifactRef: t.id.toUpperCase(),
      notes: [t.summary, ...(t.findings ?? [])].filter(Boolean).join(' '),
    });
    void saveAgentRunToCloud({
      id: t.id,
      agentId: t.agentId ?? 'chief-architect',
      agentName: t.agentName ?? 'Atlas',
      taskType: t.type,
      vesselId: t.vesselId,
      vesselLabel: t.vesselLabel,
      measuredValue: t.measuredValue ?? 'Completed',
      summary: t.summary ?? '',
      status: t.status,
      provider: t.provider,
    }).catch(() => undefined);
    setSavedTaskIds((prev) => ({ ...prev, [t.id]: true }));
  };

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const text = input.trim();
    setInput('');
    setError(null);
    const nextHistory = [...messages, { role: 'user' as const, text }];
    setMessages(nextHistory);
    setLoading(true);
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: selectedProvider,
          openaiModel: selectedProvider === 'openai' ? openaiModel : undefined,
          message: text,
          history: messages,
          context: {
            vessel: {
              designation: vessel.designation,
              name: vessel.name,
              role: vessel.role,
              dimensionsM: vessel.dimensionsM,
              mass: vessel.mass,
              propulsion: vessel.propulsion,
              power: vessel.power,
            },
            activeDeckIndex,
            selectedComponent:
              vessel.components.find((c) => c.id === selectedComponentId) ?? null,
            importedAsset: importedAsset
              ? {
                  fileName: importedAsset.fileName,
                  measuredDimensionsM: importedAsset.measuredDimensionsM,
                  overallStatus: importedAsset.overallStatus,
                }
              : null,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI request failed.');
      setMessages([...nextHistory, { role: 'assistant', text: data.reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI engineer.');
    } finally {
      setLoading(false);
    }
  };

  const runAudit = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/ai/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: selectedProvider,
          openaiModel: selectedProvider === 'openai' ? openaiModel : undefined,
          vessel,
          importedAsset,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Audit failed.');
      setAuditResult(data as AiAuditResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run engineering audit.');
    } finally {
      setLoading(false);
    }
  };

  const generateConcept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conceptPrompt.trim() || loading) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/ai/concept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: selectedProvider,
          openaiModel: selectedProvider === 'openai' ? openaiModel : undefined,
          prompt: conceptPrompt.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Concept generation failed.');

      const id = `ai-${Date.now()}`;
      const len = Math.max(Number(data.lengthM) || 48, 12);
      const beam = Math.max(Number(data.beamM) || 14, 6);
      const height = Math.max(Number(data.heightM) || 12, 6);
      const archetype = (data.archetype as HullArchetype) || 'science_frigate';

      const newVessel: SpacecraftSpec = {
        id,
        designation: `AX-${String(Math.floor(Math.random() * 80) + 10)}`,
        name: String(data.name || 'Pioneer'),
        role: String(data.role || 'Custom Spacecraft Concept'),
        archetype,
        missionProfile: String(data.missionProfile || conceptPrompt),
        status: 'Concept',
        dimensionsM: { length: len, beam, height },
        mass: {
          dryTonnes: Number(data.dryTonnes) || 80,
          propellantTonnes: Number(data.propellantTonnes) || 120,
          payloadTonnes: Number(data.payloadTonnes) || 20,
        },
        propulsion: {
          engineType: String(data.engineType || 'Bimodal Propulsion'),
          engineCount: Math.max(Number(data.engineCount) || 2, 1),
          totalThrustKn: Number(data.totalThrustKn) || 750,
          ispSec: Number(data.ispSec) || 680,
          deltaVKms: Number(data.deltaVKms) || 8.2,
          propellantType: String(data.propellantType || 'LH2 / LOX'),
        },
        power: {
          reactorMw: Number(data.reactorMw) || 4.0,
          radiatorMw: Number(data.radiatorMw) || 5.2,
          solarKw: Number(data.solarKw) || 0,
        },
        crew: Number(data.crew) || 8,
        enduranceDays: Number(data.enduranceDays) || 365,
        hasCentrifuge: Boolean(data.hasCentrifuge),
        hasSolarWings: Boolean(data.hasSolarWings),
        hasCargoDoors: Boolean(data.hasCargoDoors),
        hasLidarDish: true,
        accentHex: /^#[0-9a-fA-F]{6}$/.test(data.accentHex) ? data.accentHex : '#38bdf8',
        hullHex: '#cbd5e1',
        standards: {
          dockingPortMm: 1800,
          habRingMm: 4200,
          powerBusV: 480,
          coolantPressureBar: 18.5,
          avionicsProtocol: 'TSN-Optical',
          dataBackboneGbps: 40,
        },
        decks: [
          {
            id: `${id}-d1`,
            index: 1,
            name: 'Deck 1 — Command & Ops',
            role: 'Helm, GNC, forward docking',
            elevationY: 2.0,
            ceilingHeight: 2.4,
            length: Math.max(len * 0.24, 8),
            width: Math.max(beam * 0.35, 4.8),
            centerX: len * 0.24,
            crewCapacity: Math.max(Math.ceil((Number(data.crew) || 8) / 2), 2),
            pressureKpa: 101.3,
            atmosphereMix: '78% N2 / 21% O2',
            cameraPos: { x: len * 0.45, y: 10, z: beam * 0.8 },
            cameraTarget: { x: len * 0.22, y: 2.0, z: 0 },
            rooms: [
              { id: `${id}-r1`, label: 'Bridge', x: 1.5, z: 0, width: 3.6, length: 3.2, type: 'command' },
              { id: `${id}-r2`, label: 'Airlock', x: -2.0, z: 0, width: 2.8, length: 2.4, type: 'airlock' },
            ],
          },
          {
            id: `${id}-d2`,
            index: 2,
            name: 'Deck 2 — Hab & Engineering',
            role: 'Crew quarters, systems spine',
            elevationY: -0.6,
            ceilingHeight: 2.6,
            length: Math.max(len * 0.38, 12),
            width: Math.max(beam * 0.45, 5.4),
            centerX: -len * 0.08,
            crewCapacity: Number(data.crew) || 8,
            pressureKpa: 101.3,
            atmosphereMix: '78% N2 / 21% O2',
            cameraPos: { x: 6, y: 11, z: beam * 0.9 },
            cameraTarget: { x: -len * 0.08, y: -0.6, z: 0 },
            rooms: [
              { id: `${id}-r3`, label: 'Crew Quarters', x: 2.8, z: 0, width: 3.8, length: 4.8, type: 'habitation' },
              { id: `${id}-r4`, label: 'Propulsion Bay', x: -3.2, z: 0, width: 4.2, length: 4.2, type: 'engineering' },
            ],
          },
        ],
        components: [
          {
            id: `${id}-eng`,
            code: 'ENG-A1',
            name: String(data.engineType || 'Primary Engine'),
            subsystem: 'Propulsion',
            material: 'Inconel 718 / C-SiC',
            massKg: Math.round((Number(data.dryTonnes) || 80) * 140),
            dimensionsM: { x: 4.5, y: 3.4, z: 3.4 },
            positionM: { x: -len * 0.44, y: 0, z: 0 },
            safetyFactor: 1.6,
            tempRangeC: '-200°C to +1450°C',
            powerKw: Math.round((Number(data.reactorMw) || 4) * 320),
            thrustKn: Number(data.totalThrustKn) || 750,
            ispSec: Number(data.ispSec) || 680,
            description: 'AI-synthesized main propulsion assembly calibrated to mission brief.',
            cadNodeName: 'ASM_AI_PROP_MAIN',
            validationStatus: 'pass',
            motionSystem: 'gimbal',
          },
        ],
        blueprintNotes: Array.isArray(data.blueprintNotes)
          ? data.blueprintNotes.map(String)
          : ['Concept generated from mission brief; validate in FreeCAD before detail design.'],
        isCustomAi: true,
      };

      onAddConceptVessel(newVessel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate concept.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside className="fixed top-[53px] right-0 bottom-0 z-40 flex w-[min(430px,96vw)] flex-col border-l border-slate-800 bg-[#0B111A] shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">AI Spacecraft Engineer</h2>
          <p className="font-mono text-[10px] text-slate-400">
            Context: {vessel.designation} {vessel.name}
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-slate-100"
          aria-label="Close AI Engineer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Multi-Provider Selector (server-side keys only via Settings > Secrets) */}
      <div className="space-y-1.5 border-b border-slate-800/80 bg-[#090E16] px-4 py-2 text-[10px]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-slate-500">AI Brain</span>
          <div className="flex items-center gap-1">
            {(providers.length
              ? providers
              : [
                  { id: 'gemini' as AiProviderId, label: 'Gemini', configured: true, model: 'gemini-helium' },
                  { id: 'openai' as AiProviderId, label: 'ChatGPT', configured: false, model: 'gpt-4o' },
                  { id: 'anthropic' as AiProviderId, label: 'Anthropic', configured: false, model: 'claude' },
                ]
            ).map((p) => (
              <button
                key={p.id}
                onClick={() => setSelectedProvider(p.id)}
                title={
                  p.configured
                    ? `${p.label} ready (${p.model})`
                    : `Add ${p.id.toUpperCase()}_API_KEY in Settings > Secrets`
                }
                className={`border px-2 py-0.5 font-mono transition-colors ${
                  selectedProvider === p.id
                    ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                    : p.configured
                    ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    : 'border-slate-800 bg-slate-950 text-slate-500'
                }`}
              >
                {p.label}
                {!p.configured ? ' (key)' : ''}
              </button>
            ))}
          </div>
        </div>
        {selectedProvider === 'openai' && (
          <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
            <span className="text-slate-400">
              {providers.find((p) => p.id === 'openai')?.configured
                ? 'ChatGPT ready'
                : 'Add OPENAI_API_KEY in Settings → Secrets'}
            </span>
            <select
              value={openaiModel}
              onChange={(e) => setOpenaiModel(e.target.value as 'gpt-4o' | 'gpt-4o-mini' | 'o3-mini')}
              className="border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-slate-200"
            >
              <option value="gpt-4o">gpt-4o</option>
              <option value="gpt-4o-mini">gpt-4o-mini</option>
              <option value="o3-mini">o3-mini</option>
            </select>
          </div>
        )}
      </div>

      <div className="flex border-b border-slate-800 bg-slate-950/60 p-1 text-xs">
        {(
          [
            ['chat', 'Chat'],
            ['audit', 'Audit'],
            ['concept', 'Concept'],
            ['bot', 'AI Crew'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => {
              setTab(id);
              setError(null);
            }}
            className={`flex-1 py-1.5 font-medium transition-colors whitespace-nowrap ${
              tab === id ? 'bg-slate-800 text-sky-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mx-4 mt-3 border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
          {error}
        </div>
      )}

      {tab === 'chat' && (
        <>
          <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'ml-6 border border-sky-500/30 bg-sky-500/10 text-slate-100'
                    : 'mr-4 border border-slate-800 bg-[#0F1622] text-slate-300'
                }`}
              >
                {m.text}
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Analyzing engineering parameters...
              </div>
            )}
          </div>
          <form onSubmit={sendChat} className="border-t border-slate-800 p-3 flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about Δv, hull alloys, radiators, GLB..."
              className="flex-1 border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="bg-sky-500 px-3 py-2 text-slate-950 hover:bg-sky-400 disabled:opacity-40"
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </>
      )}

      {tab === 'audit' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          <p className="text-slate-400 leading-relaxed">
            Runs a structured review against {vessel.name}’s mass budget, propulsion thrust/Isp, thermal rejection, deck clearances, and any imported GLB validation report.
          </p>
          <button
            onClick={runAudit}
            disabled={loading}
            className="w-full bg-sky-500 py-2 font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {loading ? 'Running Audit...' : `Run Engineering Audit on ${vessel.name}`}
          </button>

          {auditResult && (
            <div className="space-y-3 border-t border-slate-800 pt-4">
              <div>
                <div className="font-mono text-[10px] text-sky-400">
                  Readiness: {auditResult.overallReadiness}
                </div>
                <p className="mt-1 text-slate-200 leading-relaxed">{auditResult.summary}</p>
                <p className="mt-2 font-mono text-[11px] text-slate-400 tabular-nums">
                  Est. Mass Impact: {auditResult.massDeltaKg >= 0 ? '+' : ''}
                  {auditResult.massDeltaKg} kg · {auditResult.deltaVNote}
                </p>
              </div>
              <div className="divide-y divide-slate-800/80">
                {auditResult.findings.map((f, i) => (
                  <div key={i} className="py-3 space-y-1">
                    <div className="flex items-center gap-1.5 font-medium text-slate-100">
                      {f.severity === 'nominal' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertTriangle
                          className={`h-3.5 w-3.5 shrink-0 ${
                            f.severity === 'critical' ? 'text-rose-400' : 'text-amber-400'
                          }`}
                        />
                      )}
                      <span>{f.title}</span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {f.subsystem} · {f.estimatedImpact}
                    </div>
                    <p className="text-slate-400">{f.evidence}</p>
                    <p className="text-slate-200">Action: {f.recommendation}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'concept' && (
        <form onSubmit={generateConcept} className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          <p className="text-slate-400 leading-relaxed">
            Describe a near-future mission brief. The selected AI provider synthesizes a spacecraft spec aligned to Aegis Yard fleet standards and loads it into the 3D viewport and blueprint sheet.
          </p>
          <textarea
            value={conceptPrompt}
            onChange={(e) => setConceptPrompt(e.target.value)}
            rows={5}
            className="w-full border border-slate-700 bg-slate-950 p-3 text-slate-100 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !conceptPrompt.trim()}
            className="w-full bg-sky-500 py-2 font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {loading ? 'Synthesizing Concept...' : 'Generate & Load Spacecraft'}
          </button>
        </form>
      )}

      {tab === 'bot' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5 text-xs">
          {/* Autonomous 24/7 Control Header */}
          <div className="border border-slate-800 bg-[#0F1622] p-3 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-medium text-slate-100">24/7 Autonomous AI Crew</div>
                <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                  {botBusy || swarmRunning
                    ? 'Agents executing...'
                    : !botWorkerEnabled
                    ? 'Crew paused'
                    : botMode === 'always_on'
                    ? `Active 24/7 · next in ${botNextCycleInSec ?? 0}s`
                    : botMode === 'idle_autonomous'
                    ? botUserAway
                      ? `Idle autopilot active · next in ${botNextCycleInSec ?? 0}s`
                      : `Waiting for idle (${botUserIdleSec}s / ${botIdleTriggerSec}s)`
                    : 'Manual queue mode'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => void runFullSwarm()}
                  disabled={swarmRunning}
                  className="bg-sky-500 px-2 py-1 text-[10px] font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 whitespace-nowrap"
                >
                  {swarmRunning ? 'Running...' : 'Run Swarm'}
                </button>
                <button
                  onClick={() => void triggerBotNow()}
                  className="border border-sky-500/60 bg-sky-500/15 px-2 py-1 text-[10px] font-medium text-sky-200 hover:bg-sky-500/25"
                >
                  Tick
                </button>
                <button
                  onClick={() => void updateBotConfig({ workerEnabled: !botWorkerEnabled })}
                  className={`flex items-center gap-1 border px-2 py-1 text-[10px] font-medium ${
                    botWorkerEnabled
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  {botWorkerEnabled ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  {botWorkerEnabled ? 'Pause' : 'Start'}
                </button>
              </div>
            </div>

            {/* 3 Operating Modes */}
            <div className="grid grid-cols-3 gap-1 font-mono text-[10px]">
              {(
                [
                  ['idle_autonomous', 'Idle Auto'],
                  ['always_on', '24/7 Always'],
                  ['manual', 'Manual'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  onClick={() => void updateBotConfig({ mode: m })}
                  className={`border py-1 transition-colors ${
                    botMode === m
                      ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* 3 Authority Policies (Advisory | Propose + Approve | Auto-Apply) */}
            <div className="space-y-1 border-t border-slate-800 pt-2">
              <div className="font-mono text-[10px] text-slate-500">Authority Policy</div>
              <div className="grid grid-cols-3 gap-1 font-mono text-[10px]">
                {(
                  [
                    ['advisory', 'Advisory'],
                    ['propose', 'Propose'],
                    ['auto_apply', 'Auto-Apply'],
                  ] as const
                ).map(([auth, label]) => (
                  <button
                    key={auth}
                    onClick={() => void updateBotConfig({ authority: auth })}
                    className={`border py-1 transition-colors ${
                      botAuthority === auth
                        ? auth === 'auto_apply'
                          ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                          : 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Timing & AI Cycle Controls */}
            <div className="grid grid-cols-2 gap-2 border-t border-slate-800 pt-2.5 font-mono text-[10px]">
              <label className="space-y-1 text-slate-400">
                <span>Idle Trigger</span>
                <select
                  value={botIdleTriggerSec}
                  onChange={(e) => void updateBotConfig({ idleTriggerSec: Number(e.target.value) })}
                  className="w-full border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
                >
                  <option value={15}>15 sec</option>
                  <option value={45}>45 sec</option>
                  <option value={120}>2 min</option>
                  <option value={300}>5 min</option>
                  <option value={900}>15 min</option>
                </select>
              </label>
              <label className="space-y-1 text-slate-400">
                <span>Cycle Interval</span>
                <select
                  value={botIntervalSec}
                  onChange={(e) => void updateBotConfig({ intervalSec: Number(e.target.value) })}
                  className="w-full border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
                >
                  <option value={10}>10 sec</option>
                  <option value={30}>30 sec</option>
                  <option value={60}>1 min</option>
                  <option value={300}>5 min</option>
                  <option value={900}>15 min</option>
                </select>
              </label>
            </div>

            <div className="space-y-1.5 border-t border-slate-800 pt-2">
              <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                <span>Preferred Crew Brain</span>
                <select
                  value={botPreferredProvider}
                  onChange={(e) => void updateBotConfig({ preferredProvider: e.target.value as AiProviderId })}
                  className="border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-slate-200"
                >
                  <option value="openai">ChatGPT (OpenAI)</option>
                  <option value="gemini">Gemini</option>
                  <option value="anthropic">Anthropic</option>
                </select>
              </div>
              <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
                <span>Include AI brief every 6th cycle</span>
                <input
                  type="checkbox"
                  checked={botIncludeAi}
                  onChange={(e) => void updateBotConfig({ includeAiCycles: e.target.checked })}
                  className="accent-sky-400"
                />
              </label>
            </div>

            {/* Quick Queue Actions */}
            <div className="border-t border-slate-800 pt-2.5">
              <div className="mb-1.5 font-mono text-[10px] text-slate-500">
                Queue check for {vessel.designation} {vessel.name}
              </div>
              <div className="flex flex-wrap gap-1">
                {BOT_ACTIONS.map((a) => (
                  <button
                    key={a.type}
                    onClick={() => void enqueueBotTask(a.type)}
                    className="flex items-center gap-1 border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200 hover:bg-slate-800"
                  >
                    <Plus className="h-2.5 w-2.5" />
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Sub-tabs: Agents | Runs | Journal | 24/7 Cron Setup */}
          <div className="flex items-center justify-between border-b border-slate-800 text-[11px]">
            <div className="flex gap-3">
              {(
                [
                  ['agents', `Agents (${botAgents.filter((a) => a.enabled).length}/${botAgents.length || 10})`],
                  ['queue', `Runs (${botTasks.length})`],
                  ['journal', `Log (${botJournal.length})`],
                  ['cron', '24/7'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setBotSubTab(id)}
                  className={`pb-1.5 border-b-2 transition-colors whitespace-nowrap ${
                    botSubTab === id
                      ? 'border-sky-400 text-sky-300 font-medium'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="font-mono text-[10px] text-slate-500 tabular-nums">
              {botTotalRuns} runs
            </span>
          </div>

          {botSubTab === 'agents' && (
            <div className="space-y-2">
              {botAgents.map((ag) => (
                <div
                  key={ag.id}
                  className="border border-slate-800 bg-[#0F1622] p-2.5 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0"
                        style={{ backgroundColor: ag.accentHex }}
                      />
                      <span className="font-semibold text-slate-100">{ag.name}</span>
                      <span className="font-mono text-[10px] text-slate-400">{ag.role}</span>
                    </div>
                    <p className="mt-1 text-[10px] text-slate-400">{ag.specialty}</p>
                    <div className="mt-1 font-mono text-[10px] text-slate-500 tabular-nums">
                      {ag.runs} run{ag.runs === 1 ? '' : 's'}
                      {ag.lastRunAt ? ` · last ${ag.lastRunAt}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => void runSingleAgent(ag.id)}
                        disabled={runningAgentId === ag.id}
                        className="border border-sky-500/60 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                      >
                        {runningAgentId === ag.id ? '...' : 'Run'}
                      </button>
                      <button
                        onClick={() => void toggleAgent(ag.id, !ag.enabled)}
                        className={`border px-2 py-0.5 font-mono text-[10px] ${
                          ag.enabled
                            ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                            : 'border-slate-700 bg-slate-900 text-slate-500'
                        }`}
                      >
                        {ag.enabled ? 'Active' : 'Paused'}
                      </button>
                    </div>
                    <button
                      onClick={() => {
                        setAgentFilter(ag.id);
                        setBotSubTab('queue');
                      }}
                      className="font-mono text-[10px] text-sky-400 hover:text-sky-300"
                    >
                      View Runs
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {botSubTab === 'queue' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <select
                  value={agentFilter}
                  onChange={(e) => setAgentFilter(e.target.value as AgentId | 'all')}
                  className="border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-slate-200"
                >
                  <option value="all">All Agents</option>
                  {botAgents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.role})
                    </option>
                  ))}
                </select>
                {botTasks.length > 0 && (
                  <button
                    onClick={() => void clearCompletedBotTasks()}
                    className="text-[10px] text-slate-500 hover:text-slate-300"
                  >
                    Clear completed
                  </button>
                )}
              </div>

              {botTasks.filter((t) => agentFilter === 'all' || t.agentId === agentFilter).length === 0 ? (
                <p className="border border-dashed border-slate-800 p-4 text-center text-slate-500">
                  Click <span className="text-sky-300">Run Swarm</span> to dispatch all {botAgents.filter((a) => a.enabled).length || 10} AI agents on {vessel.designation}, or leave idle for {botIdleTriggerSec}s for automatic background work.
                </p>
              ) : (
                <div className="divide-y divide-slate-800 border border-slate-800 bg-[#0F1622]">
                  {botTasks
                    .filter((t) => agentFilter === 'all' || t.agentId === agentFilter)
                    .map((t) => (
                    <div key={t.id} className="p-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono text-[10px] text-sky-400">
                            {t.agentName ? `${t.agentName} · ` : ''}{t.vesselLabel} · {t.createdAt}
                          </div>
                          <div className="font-medium text-slate-100">{t.title}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono text-[10px] ${
                              t.status === 'completed'
                                ? 'text-emerald-400'
                                : t.status === 'failed'
                                ? 'text-rose-400'
                                : t.status === 'running'
                                ? 'text-amber-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {t.status}
                          </span>
                          {t.status !== 'running' && (
                            <button
                              onClick={() => void deleteBotTask(t.id)}
                              className="text-slate-500 hover:text-rose-400"
                              title="Remove task"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {t.summary && <p className="text-slate-300 leading-relaxed">{t.summary}</p>}
                      {t.error && <p className="text-rose-300">{t.error}</p>}
                      {t.findings && t.findings.length > 0 && (
                        <ul className="space-y-0.5 text-[11px] text-slate-400 list-disc pl-4">
                          {t.findings.slice(0, 3).map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      )}

                      {t.proposedPatch && (
                        <div className="border border-emerald-500/35 bg-emerald-500/5 p-2 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-medium text-emerald-300">
                              Patch: {t.proposedPatch.label}
                            </span>
                            {t.proposedPatch.applied && !t.proposedPatch.reverted ? (
                              <button
                                onClick={() => {
                                  if (onRevertBotPatch && t.proposedPatch) {
                                    onRevertBotPatch(t.vesselId, t.proposedPatch, t.id);
                                    void fetch(`/api/bot/tasks/${encodeURIComponent(t.id)}/patch-status`, {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ applied: false, reverted: true }),
                                    }).then(() => pollBot());
                                  }
                                }}
                                className="border border-amber-500/50 bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200 hover:bg-amber-500/25 shrink-0"
                              >
                                Revert
                              </button>
                            ) : (
                              <button
                                onClick={() => {
                                  if (onApplyBotPatch && t.proposedPatch) {
                                    onApplyBotPatch(t.vesselId, t.proposedPatch, t.id);
                                    void fetch(`/api/bot/tasks/${encodeURIComponent(t.id)}/patch-status`, {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ applied: true, reverted: false }),
                                    }).then(() => pollBot());
                                  }
                                }}
                                className="border border-emerald-500/60 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-200 hover:bg-emerald-500/30 shrink-0"
                              >
                                {t.proposedPatch.reverted ? 'Re-Apply' : 'Approve & Apply'}
                              </button>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400">{t.proposedPatch.rationale}</p>
                        </div>
                      )}

                      {t.status === 'completed' && (
                        <div className="flex items-center justify-between pt-1">
                          <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                            {t.measuredValue}
                          </span>
                          <button
                            onClick={() => saveTaskToEvidence(t)}
                            disabled={Boolean(savedTaskIds[t.id])}
                            className="border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-sky-300 hover:bg-slate-800 disabled:text-emerald-400"
                          >
                            {savedTaskIds[t.id] ? 'Saved to Evidence' : 'Save to Evidence'}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {botSubTab === 'journal' && (
            <div className="divide-y divide-slate-800/80 border border-slate-800 bg-[#0F1622] font-mono text-[10px]">
              {botJournal.length === 0 ? (
                <div className="p-4 text-center text-slate-500">No journal events yet.</div>
              ) : (
                botJournal.map((j) => (
                  <div key={j.id} className="px-3 py-2 space-y-0.5">
                    <div className="flex justify-between text-slate-500">
                      <span>{j.kind.toUpperCase()}</span>
                      <span>{j.at}</span>
                    </div>
                    <div className="text-slate-300 font-sans text-[11px]">{j.message}</div>
                  </div>
                ))
              )}
            </div>
          )}

          {botSubTab === 'cron' && (
            <div className="space-y-3 text-[11px] text-slate-300">
              <p className="text-slate-400 leading-relaxed">
                This server persists bot state to disk (<span className="font-mono text-slate-200">.aegis-bot-state.json</span>) and runs automatically while awake. Because hosted containers can sleep when completely idle, add a free GitHub Actions cron or uptime scheduler to ping <span className="font-mono text-sky-300">POST /api/bot/tick</span> every 5–15 minutes for true 24/7 unattended operation.
              </p>
              <div className="border border-slate-800 bg-slate-950 p-2.5 font-mono text-[10px] text-slate-300 overflow-x-auto whitespace-pre">
{`curl -X POST "${typeof window !== 'undefined' ? window.location.origin : 'https://your-app-url'}/api/bot/tick" \\
  -H "Content-Type: application/json" \\
  -H "x-aegis-cron: true"${botWebhookAuth ? ' \\\n  -H "Authorization: Bearer $BOT_WEBHOOK_TOKEN"' : ''} \\
  -d '{"source":"cron-tick"}'`}
              </div>
              <button
                onClick={() => {
                  const cmd = `curl -X POST "${window.location.origin}/api/bot/tick" -H "Content-Type: application/json" -H "x-aegis-cron: true"${botWebhookAuth ? ' -H "Authorization: Bearer $BOT_WEBHOOK_TOKEN"' : ''} -d '{"source":"cron-tick"}'`;
                  void navigator.clipboard?.writeText(cmd);
                  setCopiedCron(true);
                  window.setTimeout(() => setCopiedCron(false), 2000);
                }}
                className="w-full border border-slate-700 bg-slate-900 py-1.5 text-xs text-sky-300 hover:bg-slate-800"
              >
                {copiedCron ? 'Copied Wake-Up Command' : 'Copy 24/7 Cron Command'}
              </button>
              <p className="text-[10px] text-slate-500">
                Webhook Auth: {botWebhookAuth ? 'BOT_WEBHOOK_TOKEN active' : 'Optional — set BOT_WEBHOOK_TOKEN in Settings > Secrets to lock external cron calls.'}
              </p>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
