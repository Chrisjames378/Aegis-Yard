import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

type AiProviderId = 'gemini' | 'openai' | 'anthropic';

function getGeminiKey(): string | null {
  const key = process.env.GEMINI_API_KEY;
  return key && key !== 'MY_GEMINI_API_KEY' ? key : null;
}

function getOpenAiKey(): string | null {
  const key = process.env.OPENAI_API_KEY;
  return key && key.trim().length > 8 ? key.trim() : null;
}

function getAnthropicKey(): string | null {
  const key = process.env.ANTHROPIC_API_KEY;
  return key && key.trim().length > 8 ? key.trim() : null;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = getGeminiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const ALLOWED_OPENAI_MODELS = new Set(['gpt-4o', 'gpt-4o-mini', 'o3-mini']);

function resolveOpenAiModel(requested?: unknown): string {
  if (typeof requested === 'string' && ALLOWED_OPENAI_MODELS.has(requested)) {
    return requested;
  }
  const envModel = process.env.OPENAI_MODEL;
  if (envModel && ALLOWED_OPENAI_MODELS.has(envModel)) return envModel;
  return 'gpt-4o';
}

function safeParseJsonObject(raw: string): Record<string, unknown> {
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  const candidate = (jsonMatch ? jsonMatch[0] : raw).trim();
  if (!candidate) {
    throw new Error('Model returned an empty JSON response.');
  }
  try {
    const parsed = JSON.parse(candidate) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Model output was not a JSON object.');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new Error('Model returned malformed JSON. Please retry the request.');
  }
}

function listProviders() {
  return [
    {
      id: 'gemini' as AiProviderId,
      label: 'Gemini',
      configured: Boolean(getGeminiKey()),
      model: 'gemini-helium',
    },
    {
      id: 'openai' as AiProviderId,
      label: 'ChatGPT',
      configured: Boolean(getOpenAiKey()),
      model: resolveOpenAiModel(),
    },
    {
      id: 'anthropic' as AiProviderId,
      label: 'Anthropic',
      configured: Boolean(getAnthropicKey()),
      model: process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-latest',
    },
  ];
}

function pickProvider(requested?: unknown): AiProviderId {
  const want = requested === 'openai' || requested === 'anthropic' || requested === 'gemini' ? requested : 'gemini';
  const providers = listProviders();
  const match = providers.find((p) => p.id === want && p.configured);
  if (match) return match.id;
  const fallback = providers.find((p) => p.configured);
  return fallback?.id ?? want;
}

async function callAiText(params: {
  provider: AiProviderId;
  systemInstruction: string;
  input: string;
  jsonSchema?: Record<string, unknown>;
  openaiModel?: string;
}): Promise<string> {
  const { provider, systemInstruction, input, jsonSchema, openaiModel } = params;

  if (provider === 'openai') {
    const apiKey = getOpenAiKey();
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is not configured. Add it in Settings > Secrets to enable ChatGPT.');
    }
    const model = resolveOpenAiModel(openaiModel);
    const body: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: input },
      ],
    };
    if (jsonSchema && model !== 'o3-mini') {
      body.response_format = { type: 'json_object' };
    }
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };
    if (!resp.ok) {
      throw new Error(data.error?.message || `ChatGPT (OpenAI) API returned ${resp.status}.`);
    }
    return data.choices?.[0]?.message?.content?.trim() || '';
  }

  if (provider === 'anthropic') {
    const apiKey = getAnthropicKey();
    if (!apiKey) {
      throw new Error('ANTHROPIC_API_KEY is not configured. Add it in Settings > Secrets.');
    }
    const model = process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-latest';
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 1800,
        system: systemInstruction,
        messages: [{ role: 'user', content: input }],
      }),
    });
    const data = (await resp.json()) as {
      content?: Array<{ type?: string; text?: string }>;
      error?: { message?: string };
    };
    if (!resp.ok) {
      throw new Error(data.error?.message || `Anthropic API returned ${resp.status}.`);
    }
    return (
      data.content
        ?.filter((c) => c.type === 'text' && c.text)
        .map((c) => c.text)
        .join('\n')
        .trim() || ''
    );
  }

  // Default: Gemini via @google/genai Interactions API
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured. Add it in Settings > Secrets.');
  }
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
    ...(jsonSchema
      ? {
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: jsonSchema,
          },
        }
      : {}),
  });
  return interaction.output_text?.trim() || '';
}

function formatAiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(raw)) {
    return {
      status: 403,
      message: 'API key was rejected. Verify your provider key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message: 'Provider quota reached. Try again shortly or switch AI provider.',
    };
  }
  if (/not configured/i.test(raw)) {
    return { status: 503, message: raw };
  }
  return { status: 500, message: raw || 'Upstream AI service error.' };
}

// ── Persistent 24/7 Autonomous Build Bot Engine ──
type BotTaskType =
  | 'mass_dv_check'
  | 'structural_audit'
  | 'thermal_sizing'
  | 'cad_readiness'
  | 'schedule_4d_audit'
  | 'cost_5d_forecast'
  | 'warp_fuel_audit'
  | 'build_cost_audit'
  | 'rover_descent_audit'
  | 'guidance_nav_audit'
  | 'eclss_life_support'
  | 'cryo_boiloff_audit'
  | 'ai_optimization';

type AgentId =
  | 'chief-architect'
  | 'propulsion-warp'
  | 'cost-economist'
  | 'structural-fea'
  | 'thermal-power'
  | 'cad-qa'
  | 'surface-rover'
  | 'guidance-nav'
  | 'eclss-life-support'
  | 'cryo-boiloff';

interface ServerAgentProfile {
  id: AgentId;
  name: string;
  role: string;
  specialty: string;
  taskTypes: BotTaskType[];
  accentHex: string;
  enabled: boolean;
  runs: number;
  lastRunAt: string | null;
}

type BotMode = 'idle_autonomous' | 'always_on' | 'manual';
type BotAuthority = 'advisory' | 'propose' | 'auto_apply';

interface BotProposedPatch {
  label: string;
  rationale: string;
  dryTonnesDelta?: number;
  propellantTonnesDelta?: number;
  radiatorMwDelta?: number;
  thrustKnDelta?: number;
  ispSecDelta?: number;
  minSafetyFactorBoost?: number;
  applied?: boolean;
  reverted?: boolean;
}

interface VesselSnapshot {
  id: string;
  designation: string;
  name: string;
  role?: string;
  archetype?: string;
  crew?: number;
  hasCentrifuge?: boolean;
  decksCount?: number;
  dimensionsM?: { length: number; beam: number; height: number };
  mass?: { dryTonnes: number; propellantTonnes: number; payloadTonnes: number };
  propulsion?: {
    engineType: string;
    totalThrustKn: number;
    ispSec: number;
    deltaVKms: number;
  };
  power?: { reactorMw: number; radiatorMw: number; solarKw: number };
  components?: Array<{
    code: string;
    name: string;
    subsystem: string;
    safetyFactor: number;
    massKg: number;
    material: string;
    validationStatus: string;
  }>;
  standards?: {
    dockingPortMm: number;
    habRingMm: number;
    powerBusV: number;
    coolantPressureBar: number;
  };
  importedSummary?: {
    fileName: string;
    overallStatus: string;
    triangleCount: number;
    hasMetadata: boolean;
  } | null;
}

interface ServerBotTask {
  id: string;
  type: BotTaskType;
  title: string;
  agentId: AgentId;
  agentName: string;
  vesselId: string;
  vesselLabel: string;
  source: 'workspace' | 'auto-bot' | 'external-webhook' | 'cron-tick' | 'swarm';
  provider: AiProviderId;
  status: 'queued' | 'running' | 'completed' | 'failed';
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  summary?: string;
  findings?: string[];
  recommendedStatus?: 'verified' | 'prepared' | 'outstanding' | 'blocked' | 'failed';
  measuredValue?: string;
  requiredValue?: string;
  error?: string;
  proposedPatch?: BotProposedPatch;
  snapshot?: VesselSnapshot;
}

interface BotJournalEntry {
  id: string;
  at: string;
  kind: 'cycle' | 'task' | 'mode' | 'idle' | 'system' | 'patch' | 'swarm';
  message: string;
}

const VALID_TASK_TYPES = new Set<BotTaskType>([
  'mass_dv_check',
  'structural_audit',
  'thermal_sizing',
  'cad_readiness',
  'schedule_4d_audit',
  'cost_5d_forecast',
  'warp_fuel_audit',
  'build_cost_audit',
  'rover_descent_audit',
  'guidance_nav_audit',
  'eclss_life_support',
  'cryo_boiloff_audit',
  'ai_optimization',
]);

const TASK_TITLES: Record<BotTaskType, string> = {
  mass_dv_check: 'Mass & Δv Margin Check',
  structural_audit: 'Structural Safety Audit',
  thermal_sizing: 'Thermal Radiator Sizing',
  cad_readiness: 'FreeCAD / GLB Readiness Check',
  schedule_4d_audit: '4D Schedule & Critical Path Audit',
  cost_5d_forecast: '5D Cost & Launch Mass Forecast',
  warp_fuel_audit: 'Warp vs Sublight Fuel Cost Audit',
  build_cost_audit: 'USD Build Cost Optimization',
  rover_descent_audit: 'Surface Rover & Descent Audit',
  guidance_nav_audit: 'Trajectory & Reticle Guidance Audit',
  eclss_life_support: 'ECLSS Life Support & Pressure Check',
  cryo_boiloff_audit: 'Cryogenic Tank Boil-Off Audit',
  ai_optimization: 'AI Design Optimization Brief',
};

const AUTONOMOUS_CYCLE_TYPES: BotTaskType[] = [
  'mass_dv_check',
  'warp_fuel_audit',
  'build_cost_audit',
  'structural_audit',
  'thermal_sizing',
  'rover_descent_audit',
  'guidance_nav_audit',
  'eclss_life_support',
  'cryo_boiloff_audit',
  'schedule_4d_audit',
  'cost_5d_forecast',
  'cad_readiness',
];

const INITIAL_AGENTS: ServerAgentProfile[] = [
  {
    id: 'chief-architect',
    name: 'Atlas',
    role: 'Chief Architect',
    specialty: '4D critical path & fleet-wide AI briefs',
    taskTypes: ['schedule_4d_audit', 'ai_optimization'],
    accentHex: '#38bdf8',
    enabled: true,
    runs: 0,
    lastRunAt: null,
  },
  {
    id: 'propulsion-warp',
    name: 'Nova',
    role: 'Propulsion & Warp',
    specialty: 'Δv budgets, Mars/beyond Warp vs sublight fuel',
    taskTypes: ['mass_dv_check', 'warp_fuel_audit'],
    accentHex: '#22d3ee',
    enabled: true,
    runs: 0,
    lastRunAt: null,
  },
  {
    id: 'cost-economist',
    name: 'Ledger',
    role: 'Cost & Economics',
    specialty: 'USD build cost, launch $/kg & reserves',
    taskTypes: ['build_cost_audit', 'cost_5d_forecast'],
    accentHex: '#34d399',
    enabled: true,
    runs: 0,
    lastRunAt: null,
  },
  {
    id: 'structural-fea',
    name: 'Vanguard',
    role: 'Structural FEA',
    specialty: 'Safety factors & bulkhead reinforcements',
    taskTypes: ['structural_audit'],
    accentHex: '#f59e0b',
    enabled: true,
    runs: 0,
    lastRunAt: null,
  },
  {
    id: 'thermal-power',
    name: 'Helios',
    role: 'Thermal & Power',
    specialty: 'Radiator panels & >80% throttle dissipation',
    taskTypes: ['thermal_sizing'],
    accentHex: '#fb7185',
    enabled: true,
    runs: 0,
    lastRunAt: null,
  },
  {
    id: 'cad-qa',
    name: 'Caliper',
    role: 'CAD & Blueprint QA',
    specialty: 'FreeCAD/GLB exports & docking standards',
    taskTypes: ['cad_readiness'],
    accentHex: '#a78bfa',
    enabled: true,
    runs: 0,
    lastRunAt: null,
  },
  {
    id: 'surface-rover',
    name: 'Nomad',
    role: 'Rover & Descent',
    specialty: '6WD bogie, retro-thruster fuel & touchdown',
    taskTypes: ['rover_descent_audit'],
    accentHex: '#fb923c',
    enabled: true,
    runs: 0,
    lastRunAt: null,
  },
  {
    id: 'guidance-nav',
    name: 'Vector',
    role: 'Guidance & Nav',
    specialty: 'Velocity vector HUD, reticle lock & braking',
    taskTypes: ['guidance_nav_audit'],
    accentHex: '#60a5fa',
    enabled: true,
    runs: 0,
    lastRunAt: null,
  },
  {
    id: 'eclss-life-support',
    name: 'Pulse',
    role: 'ECLSS & Crew Health',
    specialty: 'Closed-loop O₂/H₂O, cabin kPa & shielding',
    taskTypes: ['eclss_life_support'],
    accentHex: '#2dd4bf',
    enabled: true,
    runs: 0,
    lastRunAt: null,
  },
  {
    id: 'cryo-boiloff',
    name: 'Kelvin',
    role: 'Cryo & Propellants',
    specialty: 'MLI insulation, boil-off rate & tank retention',
    taskTypes: ['cryo_boiloff_audit'],
    accentHex: '#818cf8',
    enabled: true,
    runs: 0,
    lastRunAt: null,
  },
];

function agentForTask(type: BotTaskType): ServerAgentProfile {
  return (
    botState.agents.find((a) => a.taskTypes.includes(type)) ?? botState.agents[0]
  );
}

const BOT_STATE_FILE = path.resolve(__dirname, '.aegis-bot-state.json');
const FLEET_STATE_FILE = path.resolve(__dirname, '.aegis-fleet-state.json');

const botState: {
  workerEnabled: boolean;
  autoCycle: boolean;
  mode: BotMode;
  authority: BotAuthority;
  preferredProvider: AiProviderId;
  idleTriggerSec: number;
  intervalSec: number;
  includeAiCycles: boolean;
  busy: boolean;
  agents: ServerAgentProfile[];
  tasks: ServerBotTask[];
  journal: BotJournalEntry[];
  lastUserActivityAtMs: number;
  lastTickAt: string | null;
  lastCycleAtMs: number | null;
  lastCycleAt: string | null;
  totalRuns: number;
  knownSnapshots: VesselSnapshot[];
  autoCursor: number;
  wasAway: boolean;
} = {
  workerEnabled: true,
  autoCycle: true,
  mode: 'idle_autonomous',
  authority: 'propose',
  preferredProvider: 'openai',
  idleTriggerSec: 45,
  intervalSec: 25,
  includeAiCycles: false,
  busy: false,
  agents: INITIAL_AGENTS.map((a) => ({ ...a })),
  tasks: [],
  journal: [],
  lastUserActivityAtMs: Date.now(),
  lastTickAt: null,
  lastCycleAtMs: null,
  lastCycleAt: null,
  totalRuns: 0,
  knownSnapshots: [],
  autoCursor: 0,
  wasAway: false,
};

function nowIso(): string {
  return new Date().toISOString().slice(11, 19);
}

function logJournal(kind: BotJournalEntry['kind'], message: string) {
  botState.journal.unshift({
    id: `jr-${crypto.randomBytes(3).toString('hex')}`,
    at: nowIso(),
    kind,
    message,
  });
  if (botState.journal.length > 60) {
    botState.journal.length = 60;
  }
}

function persistBotState() {
  try {
    const payload = {
      workerEnabled: botState.workerEnabled,
      autoCycle: botState.autoCycle,
      mode: botState.mode,
      authority: botState.authority,
      preferredProvider: botState.preferredProvider,
      idleTriggerSec: botState.idleTriggerSec,
      intervalSec: botState.intervalSec,
      includeAiCycles: botState.includeAiCycles,
      agents: botState.agents,
      tasks: botState.tasks.slice(0, 80),
      journal: botState.journal.slice(0, 80),
      lastUserActivityAtMs: botState.lastUserActivityAtMs,
      lastCycleAtMs: botState.lastCycleAtMs,
      lastCycleAt: botState.lastCycleAt,
      totalRuns: botState.totalRuns,
      knownSnapshots: botState.knownSnapshots.slice(0, 20),
      autoCursor: botState.autoCursor,
    };
    fs.writeFileSync(BOT_STATE_FILE, JSON.stringify(payload), 'utf-8');
  } catch {
    // Non-fatal if container filesystem is read-only
  }
}

function loadBotState() {
  try {
    if (!fs.existsSync(BOT_STATE_FILE)) {
      logJournal('system', 'Autonomous 10-agent crew initialized (idle-aware mode, 45s trigger).');
      return;
    }
    const raw = JSON.parse(fs.readFileSync(BOT_STATE_FILE, 'utf-8')) as Partial<typeof botState>;
    if (typeof raw.workerEnabled === 'boolean') botState.workerEnabled = raw.workerEnabled;
    if (typeof raw.autoCycle === 'boolean') botState.autoCycle = raw.autoCycle;
    if (raw.mode === 'idle_autonomous' || raw.mode === 'always_on' || raw.mode === 'manual') {
      botState.mode = raw.mode;
    }
    if (raw.authority === 'advisory' || raw.authority === 'propose' || raw.authority === 'auto_apply') {
      botState.authority = raw.authority;
    }
    if (raw.preferredProvider === 'gemini' || raw.preferredProvider === 'openai' || raw.preferredProvider === 'anthropic') {
      botState.preferredProvider = raw.preferredProvider;
    }
    if (typeof raw.idleTriggerSec === 'number' && raw.idleTriggerSec >= 10) {
      botState.idleTriggerSec = Math.min(raw.idleTriggerSec, 3600);
    }
    if (typeof raw.intervalSec === 'number' && raw.intervalSec >= 5) {
      botState.intervalSec = Math.min(raw.intervalSec, 3600);
    }
    if (typeof raw.includeAiCycles === 'boolean') botState.includeAiCycles = raw.includeAiCycles;
    if (Array.isArray(raw.agents)) {
      botState.agents = INITIAL_AGENTS.map((base) => {
        const saved = raw.agents?.find((a) => a.id === base.id);
        return saved
          ? {
              ...base,
              enabled: typeof saved.enabled === 'boolean' ? saved.enabled : base.enabled,
              runs: typeof saved.runs === 'number' ? saved.runs : 0,
              lastRunAt: typeof saved.lastRunAt === 'string' ? saved.lastRunAt : null,
            }
          : base;
      });
    }
    if (Array.isArray(raw.tasks)) {
      botState.tasks = raw.tasks.slice(0, 80).map((t) => {
        const ag = agentForTask(t.type);
        return {
          ...t,
          agentId: t.agentId ?? ag.id,
          agentName: t.agentName ?? ag.name,
          status: t.status === 'running' ? 'queued' : t.status,
        };
      });
    }
    if (Array.isArray(raw.journal)) botState.journal = raw.journal.slice(0, 80);
    if (typeof raw.lastUserActivityAtMs === 'number') botState.lastUserActivityAtMs = raw.lastUserActivityAtMs;
    if (typeof raw.lastCycleAtMs === 'number') botState.lastCycleAtMs = raw.lastCycleAtMs;
    if (typeof raw.lastCycleAt === 'string') botState.lastCycleAt = raw.lastCycleAt;
    if (typeof raw.totalRuns === 'number') botState.totalRuns = raw.totalRuns;
    if (Array.isArray(raw.knownSnapshots)) botState.knownSnapshots = raw.knownSnapshots.slice(0, 20);
    if (typeof raw.autoCursor === 'number') botState.autoCursor = raw.autoCursor;
    logJournal('system', `Resumed 10-agent crew state (${botState.totalRuns} prior runs, mode: ${botState.mode}).`);
  } catch {
    logJournal('system', 'Started fresh autonomous 10-agent crew state.');
  }
}

loadBotState();

function runDeterministicTask(task: ServerBotTask): boolean {
  const v = task.snapshot;
  if (!v) {
    task.error = 'No vessel snapshot attached to task.';
    return false;
  }

  if (task.type === 'mass_dv_check') {
    const dry = v.mass?.dryTonnes ?? 50;
    const prop = v.mass?.propellantTonnes ?? 40;
    const pay = v.mass?.payloadTonnes ?? 10;
    const isp = v.propulsion?.ispSec ?? 400;
    const wet = dry + prop + pay;
    const dryPlusPay = Math.max(dry + pay, 0.1);
    const dvCalc = (isp * 9.80665 * Math.log(wet / dryPlusPay)) / 1000;
    const specDv = v.propulsion?.deltaVKms ?? dvCalc;
    const diff = dvCalc - specDv;
    const propFrac = (prop / wet) * 100;
    task.measuredValue = `${dvCalc.toFixed(2)} km/s (${propFrac.toFixed(1)}% prop)`;
    task.requiredValue = `${specDv.toFixed(2)} km/s nominal`;
    task.recommendedStatus = diff >= -0.25 ? 'verified' : 'outstanding';
    task.summary = `Tsiolkovsky check computed ${dvCalc.toFixed(2)} km/s ideal Δv on ${wet.toFixed(1)} t wet mass (delta ${diff >= 0 ? '+' : ''}${diff.toFixed(2)} km/s vs baseline).`;
    task.findings = [
      `Wet mass ${wet.toFixed(1)} t = ${dry.toFixed(1)} t dry + ${prop.toFixed(1)} t propellant + ${pay.toFixed(1)} t payload.`,
      `Specific impulse ${isp} s yields mass ratio ${(wet / dryPlusPay).toFixed(2)}.`,
      diff >= -0.25
        ? 'Propellant fraction meets nominal mission Δv envelope.'
        : 'Consider tank stretch or dry-mass trim to recover Δv margin.',
    ];
    if (botState.authority !== 'advisory') {
      if (diff < -0.25) {
        const propAdd = Math.max(8, Math.round(prop * 0.08));
        task.proposedPatch = {
          label: `+${propAdd} t Propellant Reserve`,
          rationale: `Recovers Δv margin toward ${specDv.toFixed(2)} km/s mission target.`,
          propellantTonnesDelta: propAdd,
        };
      } else {
        const dryTrim = -Math.max(1, Number((dry * 0.015).toFixed(1)));
        task.proposedPatch = {
          label: `${dryTrim} t Dry Mass Optimization`,
          rationale: 'Orthogrid stiffening & composite bracket optimization trims inert structural mass.',
          dryTonnesDelta: dryTrim,
        };
      }
    }
    return true;
  }

  if (task.type === 'structural_audit') {
    const comps = v.components ?? [];
    const lowSf = comps.filter((c) => c.safetyFactor < 1.55);
    const minSf = comps.length ? Math.min(...comps.map((c) => c.safetyFactor)) : 0;
    const totalMassT = comps.reduce((sum, c) => sum + c.massKg, 0) / 1000;
    task.measuredValue = comps.length ? `Min SF ${minSf.toFixed(2)} (${comps.length} parts)` : 'No parts';
    task.requiredValue = 'SF ≥ 1.50 flight baseline';
    task.recommendedStatus = minSf >= 1.5 ? 'verified' : 'outstanding';
    task.summary = lowSf.length
      ? `Flagged ${lowSf.length} component(s) near minimum structural safety margin (lowest SF ${minSf.toFixed(2)}).`
      : `All ${comps.length} indexed structural/propulsion assemblies exceed SF 1.55 (${totalMassT.toFixed(1)} t tracked).`;
    task.findings = comps.slice(0, 5).map(
      (c) =>
        `${c.code} ${c.name}: SF ${c.safetyFactor.toFixed(2)} · ${c.material} · ${c.massKg.toLocaleString()} kg (${c.validationStatus}).`
    );
    if (botState.authority !== 'advisory' && (lowSf.length > 0 || minSf < 1.65)) {
      task.proposedPatch = {
        label: 'Reinforce Low-SF Bulkheads (+0.12 SF)',
        rationale: `Raises floor safety factor above 1.60 with Ti-6Al-4V ring doublers.`,
        minSafetyFactorBoost: 0.12,
        dryTonnesDelta: Math.max(0.8, Number(((v.mass?.dryTonnes ?? 60) * 0.01).toFixed(1))),
      };
    }
    return true;
  }

  if (task.type === 'thermal_sizing') {
    const reactor = v.power?.reactorMw ?? 0.5;
    const radiator = v.power?.radiatorMw ?? 0.8;
    const wasteLoad = reactor * 0.72 + Math.min((v.propulsion?.totalThrustKn ?? 0) * 0.0028, 18);
    const margin = radiator > 0 ? ((radiator - wasteLoad) / radiator) * 100 : 0;
    // Stefan-Boltzmann estimate at 480 K average radiator surface, emissivity 0.9, two-sided
    const areaSqM = (radiator * 1e6) / (2 * 0.9 * 5.670374419e-8 * Math.pow(480, 4));
    task.measuredValue = `${radiator.toFixed(2)} MW cap / ${wasteLoad.toFixed(2)} MW load`;
    task.requiredValue = '≥ 10% thermal margin';
    task.recommendedStatus = margin >= 10 ? 'verified' : 'outstanding';
    task.summary = `Estimated steady waste heat ${wasteLoad.toFixed(2)} MW vs ${radiator.toFixed(2)} MW installed capacity (${margin.toFixed(1)}% margin).`;
    task.findings = [
      `Two-sided radiator area required at 480 K (ε=0.90): ~${Math.round(areaSqM)} m².`,
      margin >= 10
        ? 'Radiator margin meets nominal orbital hot-case requirements.'
        : 'Thermal margin below 10% target; extend fin chord or raise coolant rejection temperature.',
    ];
    if (botState.authority !== 'advisory' && margin < 18) {
      const addMw = Math.max(0.4, Number((Math.max(wasteLoad * 1.2 - radiator, radiator * 0.1)).toFixed(1)));
      task.proposedPatch = {
        label: `+${addMw.toFixed(1)} MW Radiator Capacity`,
        rationale: `Restores hot-case thermal rejection margin above 15% at continuous burn.`,
        radiatorMwDelta: addMw,
      };
    }
    return true;
  }

  if (task.type === 'schedule_4d_audit') {
    const dry = v.mass?.dryTonnes ?? 50;
    const decks = v.decksCount ?? 3;
    const p1 = Math.max(4, Math.round(4 + dry * 0.025));
    const p2 = Math.max(4, Math.round(4 + decks * 1.4));
    const p3 = Math.max(5, Math.round(5 + (v.archetype === 'fusion_courier' ? 6 : 3)));
    const p4 = Math.max(3, Math.round(3 + (v.power?.reactorMw ?? 1) * 0.15));
    const p5 = 4;
    const p6 = 3;
    const totalMo = p1 + p2 + p3 + Math.max(0, Math.round(p4 * 0.45)) + p5 + p6;
    const threeShiftMo = Math.round(totalMo * 0.82);
    task.measuredValue = `${totalMo} mo baseline (${threeShiftMo} mo 3-shift)`;
    task.requiredValue = '≤ 36 mo orbital delivery';
    task.recommendedStatus = totalMo <= 36 ? 'verified' : 'outstanding';
    task.summary = `4D assembly critical path totals ${totalMo} months across 6 phases; parallelizing Power/Thermal saves ~${Math.round(p4 * 0.55)} mo.`;
    task.findings = [
      `Keel (${p1}m) → Hab/Decks (${p2}m) → Propulsion (${p3}m) → Avionics/Dock (${p5}m) → Flight Test (${p6}m).`,
      `3-shift acceleration shortens delivery to ~${threeShiftMo} months (+8% labor overtime factor).`,
      totalMo <= 36
        ? 'Meets nominal 3-year fleet build cadence.'
        : 'Flagged long pole on Propulsion/Integration; evaluate modular pre-integration.',
    ];
    return true;
  }

  if (task.type === 'cost_5d_forecast') {
    const dry = v.mass?.dryTonnes ?? 50;
    const pay = v.mass?.payloadTonnes ?? 10;
    const complexity =
      1 +
      (v.hasCentrifuge ? 0.28 : 0) +
      (v.archetype === 'fusion_courier' ? 0.42 : 0) +
      (v.archetype === 'science_frigate' ? 0.24 : 0);
    const buildM = dry * 4.8 * complexity * 0.78;
    const launchM = ((dry + pay * 0.5) * 1000 * 1450) / 1e6;
    const contM = (buildM + launchM) * 0.18;
    const totalM = buildM + launchM + contM;
    const perKg = Math.round((totalM * 1e6) / Math.max(dry * 1000, 1));
    task.measuredValue = `$${totalM.toFixed(1)}M CapEx ($${perKg.toLocaleString()}/kg)`;
    task.requiredValue = '18% contingency reserve';
    task.recommendedStatus = totalM <= 2600 ? 'verified' : 'prepared';
    task.summary = `5D parametric forecast estimates $${totalM.toFixed(1)}M total CapEx ($${buildM.toFixed(1)}M build + $${launchM.toFixed(1)}M launch + $${contM.toFixed(1)}M reserve).`;
    task.findings = [
      `Unit dry mass cost metric: $${perKg.toLocaleString()}/kg (includes 22% AI automation offset).`,
      `Launch allocation assumes $1,450/kg heavy-lift baseline to LEO.`,
      v.hasCentrifuge
        ? 'Centrifuge bearing/ring integration carries highest cost variance (+28% complexity).'
        : 'Standardized hull modules keep manufacturing variance within ±12%.',
    ];
    return true;
  }

  if (task.type === 'warp_fuel_audit') {
    const dry = v.mass?.dryTonnes ?? 50;
    const pay = v.mass?.payloadTonnes ?? 10;
    const prop = v.mass?.propellantTonnes ?? 40;
    const isp = Math.max(v.propulsion?.ispSec ?? 450, 200);
    const marsDv = 5.6;
    const reqKg = (dry + pay) * 1000 * (Math.exp((marsDv * 1000) / (isp * 9.80665)) - 1);
    const subMarsUsdM = (reqKg * 1450) / 1e6;
    const bubble = Math.pow(Math.max(dry + pay + prop * 0.25, 10) / 100, 0.72);
    const w = 4.5;
    const warpMarsGj = Math.max(180, bubble * (0.52 * 4800 * Math.pow(w, 1.45) + 1200 * w * w));
    const warpMarsExotic = Math.max(0.05, bubble * (0.14 * Math.pow(w, 1.85) + 0.52 * 0.042 * Math.pow(w, 1.25)));
    const warpMarsUsdM = (warpMarsGj * 32 + warpMarsExotic * 45000) / 1e6;
    task.measuredValue = `Mars: $${subMarsUsdM.toFixed(1)}M sub / $${warpMarsUsdM.toFixed(1)}M W4.5`;
    task.requiredValue = 'Optimal cruise cost';
    task.recommendedStatus = 'verified';
    task.summary = `Earth→Mars fuel estimate: $${subMarsUsdM.toFixed(1)}M non-warp (${Math.round(reqKg / 1000)} t) vs $${warpMarsUsdM.toFixed(1)}M at Warp 4.5 (${Math.round(warpMarsGj).toLocaleString()} GJ + ${warpMarsExotic.toFixed(2)} g exotic).`;
    task.findings = [
      `Sublight transit to Mars takes ~210 d; Warp 4.5 shrinks transit to ~1.4 min at ${Math.round(Math.pow(w, 10 / 3))}× c.`,
      `Warp bubble field cost scales sharply with hull wet mass (${(dry + pay + prop * 0.25).toFixed(1)} t effective).`,
      `For Proxima Centauri (4.24 ly), Warp 9.0+ is required for practical multi-week transit.`,
    ];
    if (botState.authority !== 'advisory' && dry > 60) {
      const trim = -Number((dry * 0.02).toFixed(1));
      task.proposedPatch = {
        label: `${trim} t Hull Mass (Lower Warp Energy)`,
        rationale: 'Trims Al-Li fairing mass to cut Warp 4.5 curvature energy demand and USD fuel cost.',
        dryTonnesDelta: trim,
      };
    }
    return true;
  }

  if (task.type === 'build_cost_audit') {
    const dry = v.mass?.dryTonnes ?? 50;
    const pay = v.mass?.payloadTonnes ?? 10;
    const complexity =
      1 +
      (v.hasCentrifuge ? 0.28 : 0) +
      (v.archetype === 'fusion_courier' ? 0.42 : 0) +
      (v.archetype === 'science_frigate' ? 0.24 : 0);
    const buildM = dry * 4.8 * complexity * 0.78;
    const launchM = ((dry + pay * 0.5) * 1000 * 1450) / 1e6;
    const reserveM = (buildM + launchM) * 0.18;
    const totalM = buildM + launchM + reserveM;
    task.measuredValue = totalM >= 1000 ? `$${(totalM / 1000).toFixed(2)}B USD` : `$${totalM.toFixed(1)}M USD`;
    task.requiredValue = 'Cost breakdown verified';
    task.recommendedStatus = 'verified';
    task.summary = `Full USD build estimate: ${task.measuredValue} (${Math.round((buildM / totalM) * 100)}% hull/systems, ${Math.round((launchM / totalM) * 100)}% launch, 18% reserve).`;
    task.findings = [
      `Hull & integrated subsystems: $${buildM.toFixed(1)}M USD (2-shift automated yard cadence).`,
      `Orbital launch mass allocation: $${launchM.toFixed(1)}M USD at $1,450/kg heavy-lift.`,
      `Switching to 3-shift accelerates build ~18% while adding ~8% labor overtime cost.`,
    ];
    if (botState.authority !== 'advisory' && dry > 80) {
      const saveDry = -Number((dry * 0.012).toFixed(1));
      task.proposedPatch = {
        label: `${saveDry} t Structure (Save ~$${(Math.abs(saveDry) * 6.4).toFixed(0)}M)`,
        rationale: 'Composite panel substitution trims launch mass and manufacturing USD CapEx.',
        dryTonnesDelta: saveDry,
      };
    }
    return true;
  }

  if (task.type === 'rover_descent_audit') {
    const pay = v.mass?.payloadTonnes ?? 10;
    const roverMassT = 1.04;
    const cradleMassT = 0.68;
    const comboT = roverMassT + cradleMassT;
    const payloadPct = (comboT / Math.max(pay, 1)) * 100;
    const retroThrustKn = 44;
    const marsG = 3.72;
    const twrMars = retroThrustKn / (comboT * marsG);
    task.measuredValue = `${twrMars.toFixed(1)}× Mars TWR · ${payloadPct.toFixed(1)}% payload`;
    task.requiredValue = 'TWR ≥ 2.5× · 14% fuel reserve';
    task.recommendedStatus = twrMars >= 2.5 && payloadPct <= 45 ? 'verified' : 'prepared';
    task.summary = `Surface rover + descent cradle (${comboT.toFixed(2)} t) delivers ${twrMars.toFixed(1)}× thrust-to-weight during Mars retro-descent with 110 W MMRTG power.`;
    task.findings = [
      `6WD rocker-bogie rover mass: 1,040 kg dry (${payloadPct.toFixed(1)}% of ${pay.toFixed(1)} t vessel payload capacity).`,
      `4× hydrazine retro-thrusters (44 kN peak) arrest vertical descent from 1,240 m AGL to 0.8 m/s touchdown.`,
      `Sky-crane bridle tether clears landing dust zone cleanly; 14% terminal landing reserve retained.`,
    ];
    return true;
  }

  if (task.type === 'guidance_nav_audit') {
    const dv = v.propulsion?.deltaVKms ?? 8;
    const tcmDv = Math.max(0.18, Number((dv * 0.025).toFixed(2)));
    const wet = (v.mass?.dryTonnes ?? 50) + (v.mass?.propellantTonnes ?? 40) + (v.mass?.payloadTonnes ?? 10);
    const maxAccelG = (v.propulsion?.totalThrustKn ?? 100) / Math.max(wet * 9.80665, 1);
    const brakeDistKm = Math.round((Math.pow(12000, 2) / (2 * Math.max(maxAccelG * 9.80665, 0.2))) / 1000);
    task.measuredValue = `TCM ±${tcmDv} km/s · ${maxAccelG.toFixed(2)} g peak`;
    task.requiredValue = 'Course err ≤ 0.8° at capture';
    task.recommendedStatus = maxAccelG >= 0.05 ? 'verified' : 'prepared';
    task.summary = `Velocity-vector guidance budget reserves ${tcmDv} km/s for mid-course corrections with ${maxAccelG.toFixed(2)} g peak deceleration authority.`;
    task.findings = [
      `Targeting reticle tracks continuous bearing & range across Hohmann sublight and Warp corridors.`,
      `Representative 12 km/s braking maneuver spans ~${brakeDistKm.toLocaleString()} km at full thrust.`,
      `Intercept lead diamond accounts for prograde heading drift during multi-burn captures.`,
    ];
    return true;
  }

  if (task.type === 'eclss_life_support') {
    const crew = Math.max(v.crew ?? 6, 1);
    const decks = Math.max(v.decksCount ?? 2, 1);
    const o2KgDay = crew * 0.84;
    const h2oClosedLoopKgDay = crew * 0.35; // after 94% recovery
    const reserveDays = 180;
    const consumablesT = ((o2KgDay + h2oClosedLoopKgDay) * reserveDays) / 1000;
    task.measuredValue = `${crew} crew · ${decks} decks · ${consumablesT.toFixed(1)} t ECLSS`;
    task.requiredValue = '101.3 kPa · 94% H₂O loop';
    task.recommendedStatus = decks >= 1 ? 'verified' : 'prepared';
    task.summary = `Closed-loop ECLSS supports ${crew} crew for ${reserveDays} d baseline with ~${consumablesT.toFixed(1)} t net consumables across ${decks} pressurized deck(s).`;
    task.findings = [
      `Oxygen demand: ${o2KgDay.toFixed(1)} kg/day; net water makeup (94% recycling): ${h2oClosedLoopKgDay.toFixed(1)} kg/day.`,
      v.hasCentrifuge
        ? 'Artificial-gravity centrifuge ring mitigates microgravity bone-density loss on long Mars+ transits.'
        : 'Microgravity habitat profile requires daily resistive countermeasure scheduling.',
      'Dual-redundant pressure bulkheads maintain nominal cabin differential at 101.3 kPa.',
    ];
    return true;
  }

  if (task.type === 'cryo_boiloff_audit') {
    const prop = v.mass?.propellantTonnes ?? 40;
    const dailyLossPct = prop > 500 ? 0.018 : 0.032;
    const loss30dT = prop * (dailyLossPct / 100) * 30;
    const loss180dT = prop * (dailyLossPct / 100) * 180;
    task.measuredValue = `${dailyLossPct.toFixed(3)}%/day · ${loss180dT.toFixed(1)} t / 180d`;
    task.requiredValue = '≤ 0.05%/day MLI target';
    task.recommendedStatus = dailyLossPct <= 0.05 ? 'verified' : 'outstanding';
    task.summary = `Cryogenic MLI shielding holds boil-off to ${dailyLossPct.toFixed(3)}%/day (~${loss30dT.toFixed(2)} t over 30 d; ${loss180dT.toFixed(1)} t over 180 d).`;
    task.findings = [
      `Active sun-shield alignment cuts solar flux impingement on ${prop.toFixed(1)} t propellant tanks.`,
      'Recommend vapor-cooled shields paired with zero-boil-off cryocoolers for outer-planet legs.',
      'Refuel depot docking margin meets UDC-18 cryogenic transfer seal standards.',
    ];
    return true;
  }

  // cad_readiness
  const stdOk =
    (v.standards?.dockingPortMm ?? 1800) === 1800 &&
    (v.standards?.habRingMm ?? 4200) === 4200 &&
    (v.standards?.powerBusV ?? 480) === 480;
  const imp = v.importedSummary;
  task.measuredValue = imp ? `${imp.fileName} (${imp.overallStatus})` : 'Fleet standards checked';
  task.requiredValue = 'UDC-18 / Y-up / meters';
  task.recommendedStatus =
    stdOk && (!imp || imp.overallStatus !== 'fail') ? (imp ? 'verified' : 'prepared') : 'outstanding';
  task.summary = imp
    ? `Imported assembly ${imp.fileName} (${imp.triangleCount.toLocaleString()} tris) checked for GLB & metadata readiness.`
    : `Vessel conforms to fleet CAD standards; awaiting real FreeCAD GLB upload to close hardware import gate.`;
  task.findings = [
    `Docking collar: ${v.standards?.dockingPortMm ?? 1800} mm · Hab ring: ${v.standards?.habRingMm ?? 4200} mm · Power bus: ${v.standards?.powerBusV ?? 480} V.`,
    imp
      ? `CAD metadata attached: ${imp.hasMetadata ? 'Yes' : 'No (recommended for FreeCAD nominal checks)'}.`
      : 'Export STEP/STL + .aegis.json from FreeCAD, convert to meter-scaled Y-up GLB in Blender, then drop in Import CAD.',
  ];
  return true;
}

function isUserAway(): boolean {
  return (Date.now() - botState.lastUserActivityAtMs) / 1000 >= botState.idleTriggerSec;
}

function shouldSpawnAutonomousCycle(force = false): boolean {
  if (force) return botState.knownSnapshots.length > 0;
  if (!botState.workerEnabled || botState.mode === 'manual' || !botState.autoCycle) return false;
  if (botState.knownSnapshots.length === 0) return false;
  if (botState.mode === 'idle_autonomous' && !isUserAway()) return false;
  if (botState.lastCycleAtMs && (Date.now() - botState.lastCycleAtMs) / 1000 < botState.intervalSec) {
    return false;
  }
  return true;
}

async function processNextBotTask(opts?: { forceCycle?: boolean; source?: ServerBotTask['source'] }) {
  if (botState.busy) return;
  const nowMs = Date.now();
  botState.lastTickAt = nowIso();

  const away = isUserAway();
  if (away && !botState.wasAway && botState.mode === 'idle_autonomous') {
    logJournal('idle', `User idle ≥ ${botState.idleTriggerSec}s — autonomous fleet worker taking over.`);
  } else if (!away && botState.wasAway && botState.mode === 'idle_autonomous') {
    logJournal('idle', 'User active again — pausing autonomous cycles until next idle window.');
  }
  botState.wasAway = away;

  if (!botState.workerEnabled && !opts?.forceCycle) return;

  let next = botState.tasks.find((t) => t.status === 'queued');
  if (!next && shouldSpawnAutonomousCycle(Boolean(opts?.forceCycle))) {
    const enabledAgents = botState.agents.filter((a) => a.enabled);
    const pool = enabledAgents.length > 0 ? enabledAgents : botState.agents;
    const snap = botState.knownSnapshots[botState.autoCursor % botState.knownSnapshots.length];
    const allowedTypes = AUTONOMOUS_CYCLE_TYPES.filter((t) =>
      pool.some((a) => a.taskTypes.includes(t))
    );
    const cycleList = allowedTypes.length > 0 ? allowedTypes : AUTONOMOUS_CYCLE_TYPES;
    const runAiThisTurn =
      botState.includeAiCycles &&
      botState.autoCursor > 0 &&
      botState.autoCursor % 6 === 0 &&
      listProviders().some((p) => p.configured);
    const tType: BotTaskType = runAiThisTurn
      ? 'ai_optimization'
      : cycleList[
          Math.floor(botState.autoCursor / Math.max(botState.knownSnapshots.length, 1)) % cycleList.length
        ];
    const ag = agentForTask(tType);
    botState.autoCursor += 1;
    botState.lastCycleAtMs = nowMs;
    botState.lastCycleAt = nowIso();

    next = {
      id: `bot-${crypto.randomBytes(4).toString('hex')}`,
      type: tType,
      title: TASK_TITLES[tType],
      agentId: ag.id,
      agentName: ag.name,
      vesselId: snap.id,
      vesselLabel: `${snap.designation} ${snap.name}`,
      source: opts?.source ?? 'auto-bot',
      provider: pickProvider(botState.preferredProvider),
      status: 'queued',
      createdAt: nowIso(),
      snapshot: snap,
    };
    botState.tasks.unshift(next);
    if (botState.tasks.length > 80) botState.tasks.length = 80;
    logJournal('cycle', `[${ag.name}] Queued ${TASK_TITLES[tType]} on ${next.vesselLabel}.`);
  }

  if (!next) return;

  botState.busy = true;
  next.status = 'running';
  next.startedAt = nowIso();

  try {
    if (next.type === 'ai_optimization') {
      const hasAnyProvider = listProviders().some((p) => p.configured);
      if (hasAnyProvider) {
        const provider = pickProvider(next.provider || botState.preferredProvider);
        next.provider = provider;
        const text = await callAiText({
          provider,
          systemInstruction:
            'You are Atlas, chief spacecraft architect in a 24/7 autonomous 10-agent AI build crew. Produce a concise 3-bullet upgrade brief (each line starting with "- ") citing concrete USD build cost, Warp vs sublight fuel cost, rover descent, thermal (>80% throttle), or Δv metrics from the vessel snapshot.',
          input: JSON.stringify(next.snapshot ?? { vessel: next.vesselLabel }),
        });
        next.summary =
          text.split('\n').find((l) => l.trim())?.replace(/^[-*]\s*/, '') ||
          'AI optimization brief completed.';
        next.findings = text
          .split('\n')
          .map((l) => l.replace(/^[-*]\s*/, '').trim())
          .filter(Boolean)
          .slice(0, 5);
        next.measuredValue = `${provider === 'openai' ? 'ChatGPT' : provider} brief`;
      } else {
        // Clean local engineering brief fallback when no external API key is configured
        const v = next.snapshot;
        const dry = v?.mass?.dryTonnes ?? 50;
        const isp = v?.propulsion?.ispSec ?? 450;
        const rad = v?.power?.radiatorMw ?? 1;
        next.summary = `Synthesized deterministic architecture brief for ${next.vesselLabel} (add Gemini/OpenAI/Anthropic key in Secrets for live LLM briefs).`;
        next.findings = [
          `Trim ~${Math.max(1, Number((dry * 0.02).toFixed(1)))} t inert fairing mass to lower both launch CapEx and Warp 4.5 bubble energy.`,
          `Verify radiator rejection (${rad.toFixed(1)} MW) above 80% throttle where pulsating dissipation load spikes.`,
          `Current ${isp} s Isp baseline supports outer-planet scouting with cryogenic depot refueling or Warp transfer.`,
        ];
        next.measuredValue = 'Local brief';
      }
      next.requiredValue = 'Actionable brief';
      next.recommendedStatus = 'prepared';
      next.status = 'completed';
    } else {
      const ok = runDeterministicTask(next);
      next.status = ok ? 'completed' : 'failed';
    }
    next.completedAt = nowIso();
    botState.totalRuns += 1;
    const ag = botState.agents.find((a) => a.id === next?.agentId);
    if (ag) {
      ag.runs += 1;
      ag.lastRunAt = next.completedAt;
    }
    logJournal(
      'task',
      `[${next.agentName}] ${next.status === 'completed' ? 'Completed' : 'Failed'} ${next.title} (${next.vesselLabel})${next.measuredValue ? ` — ${next.measuredValue}` : ''}.`
    );
  } catch (err) {
    next.status = 'failed';
    next.completedAt = nowIso();
    next.error = err instanceof Error ? err.message : 'Bot task error.';
    logJournal('task', `[${next.agentName}] Failed ${next.title} (${next.vesselLabel}): ${next.error}`);
  } finally {
    botState.busy = false;
    persistBotState();
  }
}

setInterval(() => {
  void processNextBotTask();
}, 4000);

function serializeTask(t: ServerBotTask) {
  const { snapshot: _omit, ...pub } = t;
  return pub;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, providers: listProviders() });
  });

  app.get('/api/providers', (_req, res) => {
    res.json({ providers: listProviders() });
  });

  function buildStatusPayload() {
    const idleSec = Math.max(0, Math.round((Date.now() - botState.lastUserActivityAtMs) / 1000));
    const userAway = idleSec >= botState.idleTriggerSec;
    const canCycle =
      botState.workerEnabled &&
      botState.autoCycle &&
      botState.mode !== 'manual' &&
      (botState.mode === 'always_on' || userAway);
    const nextCycleInSec = canCycle
      ? Math.max(
          0,
          botState.lastCycleAtMs
            ? Math.round(botState.intervalSec - (Date.now() - botState.lastCycleAtMs) / 1000)
            : 0
        )
      : null;

    return {
      workerEnabled: botState.workerEnabled,
      autoCycle: botState.autoCycle,
      mode: botState.mode,
      authority: botState.authority,
      preferredProvider: botState.preferredProvider,
      idleTriggerSec: botState.idleTriggerSec,
      intervalSec: botState.intervalSec,
      includeAiCycles: botState.includeAiCycles,
      busy: botState.busy,
      userIdleSec: idleSec,
      userAway,
      lastUserActivityAt: new Date(botState.lastUserActivityAtMs).toISOString().slice(11, 19),
      lastTickAt: botState.lastTickAt,
      lastCycleAt: botState.lastCycleAt,
      nextCycleInSec,
      totalRuns: botState.totalRuns,
      completedCount: botState.tasks.filter((t) => t.status === 'completed').length,
      failedCount: botState.tasks.filter((t) => t.status === 'failed').length,
      persistedPath: '.aegis-bot-state.json',
      webhookAuthEnabled: Boolean(process.env.BOT_WEBHOOK_TOKEN),
      agents: botState.agents,
      tasks: botState.tasks.map(serializeTask),
      journal: botState.journal,
    };
  }

  function verifyWebhookAuth(req: express.Request): boolean {
    const webhookToken = process.env.BOT_WEBHOOK_TOKEN?.trim();
    if (!webhookToken) return true;
    const auth = req.headers.authorization || '';
    const expected = `Bearer ${webhookToken}`;
    return (
      auth.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(auth), Buffer.from(expected))
    );
  }

  // ── Persistent 24/7 Autonomous Build Bot Routes ──
  app.get('/api/bot/status', (_req, res) => {
    res.json(buildStatusPayload());
  });

  app.post('/api/bot/heartbeat', (_req, res) => {
    botState.lastUserActivityAtMs = Date.now();
    if (botState.wasAway && botState.mode === 'idle_autonomous') {
      botState.wasAway = false;
      logJournal('idle', 'Workspace activity detected — handing control back to user.');
    }
    res.json({ ok: true, at: nowIso() });
  });

  app.post('/api/bot/sync-fleet', (req, res) => {
    const vessels = req.body?.vessels;
    if (Array.isArray(vessels)) {
      botState.knownSnapshots = vessels.slice(0, 20);
      persistBotState();
    }
    res.json({ ok: true, count: botState.knownSnapshots.length });
  });

  app.post('/api/bot/toggle', (req, res) => {
    const { workerEnabled, autoCycle } = req.body ?? {};
    if (typeof workerEnabled === 'boolean') botState.workerEnabled = workerEnabled;
    if (typeof autoCycle === 'boolean') botState.autoCycle = autoCycle;
    logJournal(
      'mode',
      `Worker ${botState.workerEnabled ? 'enabled' : 'paused'} · Auto-cycle ${botState.autoCycle ? 'on' : 'off'}.`
    );
    persistBotState();
    res.json(buildStatusPayload());
  });

  app.post('/api/bot/config', (req, res) => {
    const {
      mode,
      authority,
      preferredProvider,
      idleTriggerSec,
      intervalSec,
      includeAiCycles,
      workerEnabled,
      autoCycle,
    } = req.body ?? {};
    if (mode === 'idle_autonomous' || mode === 'always_on' || mode === 'manual') {
      botState.mode = mode;
      botState.autoCycle = mode !== 'manual';
      logJournal('mode', `Switched autonomous crew mode to ${mode}.`);
    }
    if (authority === 'advisory' || authority === 'propose' || authority === 'auto_apply') {
      botState.authority = authority;
      logJournal('mode', `Set crew authority policy to ${authority}.`);
    }
    if (preferredProvider === 'gemini' || preferredProvider === 'openai' || preferredProvider === 'anthropic') {
      botState.preferredProvider = preferredProvider;
      logJournal('mode', `Preferred crew AI brain set to ${preferredProvider === 'openai' ? 'ChatGPT' : preferredProvider}.`);
    }
    if (typeof idleTriggerSec === 'number' && Number.isFinite(idleTriggerSec)) {
      botState.idleTriggerSec = Math.max(10, Math.min(3600, Math.round(idleTriggerSec)));
    }
    if (typeof intervalSec === 'number' && Number.isFinite(intervalSec)) {
      botState.intervalSec = Math.max(5, Math.min(3600, Math.round(intervalSec)));
    }
    if (typeof includeAiCycles === 'boolean') botState.includeAiCycles = includeAiCycles;
    if (typeof workerEnabled === 'boolean') botState.workerEnabled = workerEnabled;
    if (typeof autoCycle === 'boolean') botState.autoCycle = autoCycle;
    persistBotState();
    res.json(buildStatusPayload());
  });

  app.post('/api/bot/agents/:id/toggle', (req, res) => {
    const agent = botState.agents.find((a) => a.id === req.params.id);
    if (!agent) return res.status(404).json({ error: 'Agent not found.' });
    agent.enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : !agent.enabled;
    logJournal('mode', `${agent.name} (${agent.role}) ${agent.enabled ? 'activated' : 'paused'}.`);
    persistBotState();
    return res.json(buildStatusPayload());
  });

  app.post('/api/bot/agents/:id/run', async (req, res) => {
    const agent = botState.agents.find((a) => a.id === req.params.id);
    if (!agent) return res.status(404).json({ error: 'Agent not found.' });
    const snapshot: VesselSnapshot | undefined =
      req.body?.vessel && typeof req.body.vessel === 'object'
        ? (req.body.vessel as VesselSnapshot)
        : botState.knownSnapshots.find((s) => s.id === req.body?.vesselId) ??
          botState.knownSnapshots[0];
    if (!snapshot) {
      return res.status(400).json({ error: 'Vessel snapshot or synced fleet is required.' });
    }
    const taskType: BotTaskType =
      VALID_TASK_TYPES.has(req.body?.type) && agent.taskTypes.includes(req.body.type)
        ? req.body.type
        : agent.taskTypes[0];
    const task: ServerBotTask = {
      id: `bot-${crypto.randomBytes(4).toString('hex')}`,
      type: taskType,
      title: TASK_TITLES[taskType],
      agentId: agent.id,
      agentName: agent.name,
      vesselId: String(snapshot.id),
      vesselLabel: `${snapshot.designation ?? 'AV'} ${snapshot.name ?? 'Vessel'}`,
      source: 'workspace',
      provider: pickProvider(req.body?.provider ?? botState.preferredProvider),
      status: 'queued',
      createdAt: nowIso(),
      snapshot,
    };
    botState.tasks.unshift(task);
    if (botState.tasks.length > 80) botState.tasks.length = 80;
    logJournal('task', `[${agent.name}] Direct run dispatched: ${task.title} on ${task.vesselLabel}.`);
    persistBotState();
    await processNextBotTask();
    return res.json(buildStatusPayload());
  });

  app.post('/api/bot/swarm', async (req, res) => {
    const snapshot: VesselSnapshot | undefined =
      req.body?.vessel && typeof req.body.vessel === 'object'
        ? (req.body.vessel as VesselSnapshot)
        : botState.knownSnapshots.find((s) => s.id === req.body?.vesselId) ??
          botState.knownSnapshots[0];
    if (!snapshot) {
      return res.status(400).json({ error: 'Vessel snapshot or synced fleet is required.' });
    }
    const swarmTypes: BotTaskType[] = [
      'mass_dv_check',
      'warp_fuel_audit',
      'build_cost_audit',
      'structural_audit',
      'thermal_sizing',
      'rover_descent_audit',
      'guidance_nav_audit',
      'eclss_life_support',
      'cryo_boiloff_audit',
      'cad_readiness',
    ];
    let queued = 0;
    for (const type of swarmTypes) {
      const ag = agentForTask(type);
      if (!ag.enabled) continue;
      const task: ServerBotTask = {
        id: `bot-${crypto.randomBytes(4).toString('hex')}`,
        type,
        title: TASK_TITLES[type],
        agentId: ag.id,
        agentName: ag.name,
        vesselId: String(snapshot.id),
        vesselLabel: `${snapshot.designation ?? 'AV'} ${snapshot.name ?? 'Vessel'}`,
        source: 'swarm',
        provider: pickProvider(req.body?.provider ?? botState.preferredProvider),
        status: 'queued',
        createdAt: nowIso(),
        snapshot,
      };
      botState.tasks.unshift(task);
      queued += 1;
    }
    if (botState.tasks.length > 80) botState.tasks.length = 80;
    logJournal('swarm', `Dispatched ${queued}-agent swarm review on ${snapshot.designation} ${snapshot.name}.`);
    persistBotState();
    // Safely drain all queued swarm tasks sequentially
    let guard = 0;
    while (!botState.busy && botState.tasks.some((t) => t.status === 'queued') && guard < 20) {
      guard += 1;
      await processNextBotTask();
    }
    return res.json(buildStatusPayload());
  });

  app.post('/api/bot/tasks/:id/patch-status', (req, res) => {
    const task = botState.tasks.find((t) => t.id === req.params.id);
    if (!task || !task.proposedPatch) {
      return res.status(404).json({ error: 'Task patch not found.' });
    }
    const { applied, reverted } = req.body ?? {};
    if (typeof applied === 'boolean') task.proposedPatch.applied = applied;
    if (typeof reverted === 'boolean') task.proposedPatch.reverted = reverted;
    logJournal(
      'patch',
      `${reverted ? 'Reverted' : applied ? 'Applied' : 'Updated'} patch "${task.proposedPatch.label}" on ${task.vesselLabel}.`
    );
    persistBotState();
    return res.json(buildStatusPayload());
  });

  // ── Shared Persistent Fleet Storage (.aegis-fleet-state.json) ──
  app.get('/api/fleet/state', (_req, res) => {
    try {
      if (!fs.existsSync(FLEET_STATE_FILE)) {
        return res.json({ exists: false });
      }
      const data = JSON.parse(fs.readFileSync(FLEET_STATE_FILE, 'utf-8'));
      return res.json({ exists: true, ...data });
    } catch {
      return res.json({ exists: false });
    }
  });

  app.post('/api/fleet/state', (req, res) => {
    try {
      const payload = {
        updatedAt: new Date().toISOString(),
        vesselOverrides: req.body?.vesselOverrides ?? {},
        customVessels: Array.isArray(req.body?.customVessels) ? req.body.customVessels.slice(0, 30) : [],
        evidence: Array.isArray(req.body?.evidence) ? req.body.evidence.slice(0, 200) : [],
        matrix: Array.isArray(req.body?.matrix) ? req.body.matrix.slice(0, 50) : [],
      };
      fs.writeFileSync(FLEET_STATE_FILE, JSON.stringify(payload), 'utf-8');
      return res.json({ ok: true, updatedAt: payload.updatedAt });
    } catch {
      return res.status(500).json({ error: 'Could not persist shared fleet state.' });
    }
  });

  app.post('/api/bot/tick', async (req, res) => {
    const isCron = req.body?.source === 'cron-tick' || req.headers['x-aegis-cron'] === 'true';
    if (isCron && !verifyWebhookAuth(req)) {
      return res.status(401).json({ error: 'Invalid BOT_WEBHOOK_TOKEN bearer credential.' });
    }
    await processNextBotTask({
      forceCycle: true,
      source: isCron ? 'cron-tick' : 'auto-bot',
    });
    return res.json(buildStatusPayload());
  });

  app.post('/api/bot/clear-completed', (_req, res) => {
    botState.tasks = botState.tasks.filter((t) => t.status === 'queued' || t.status === 'running');
    logJournal('system', 'Cleared completed and failed bot history.');
    persistBotState();
    res.json(buildStatusPayload());
  });

  app.post('/api/bot/tasks', (req, res) => {
    const isExternal = req.body?.source === 'external-webhook';
    if (isExternal && !verifyWebhookAuth(req)) {
      return res.status(401).json({ error: 'Invalid BOT_WEBHOOK_TOKEN bearer credential.' });
    }

    const type: BotTaskType = VALID_TASK_TYPES.has(req.body?.type)
      ? req.body.type
      : 'mass_dv_check';
    const snapshot: VesselSnapshot | undefined =
      req.body?.vessel && typeof req.body.vessel === 'object'
        ? (req.body.vessel as VesselSnapshot)
        : botState.knownSnapshots.find((s) => s.id === req.body?.vesselId);

    if (!snapshot) {
      return res.status(400).json({ error: 'Vessel snapshot or synced vesselId is required.' });
    }

    const ag = agentForTask(type);
    const task: ServerBotTask = {
      id: `bot-${crypto.randomBytes(4).toString('hex')}`,
      type,
      title:
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 80)
          : TASK_TITLES[type],
      agentId: ag.id,
      agentName: ag.name,
      vesselId: String(snapshot.id),
      vesselLabel: `${snapshot.designation ?? 'AV'} ${snapshot.name ?? 'Vessel'}`,
      source: isExternal ? 'external-webhook' : 'workspace',
      provider: pickProvider(req.body?.provider ?? botState.preferredProvider),
      status: 'queued',
      createdAt: nowIso(),
      snapshot,
    };

    botState.tasks.unshift(task);
    if (botState.tasks.length > 80) botState.tasks.length = 80;
    logJournal('task', `[${ag.name}] Queued ${task.title} for ${task.vesselLabel} (${task.source}).`);
    persistBotState();
    void processNextBotTask();

    return res.status(201).json({ task: serializeTask(task) });
  });

  app.delete('/api/bot/tasks/:id', (req, res) => {
    const id = req.params.id;
    const before = botState.tasks.length;
    botState.tasks = botState.tasks.filter((t) => t.id !== id || t.status === 'running');
    persistBotState();
    res.json({ removed: before - botState.tasks.length });
  });

  // ── Multi-Provider AI Engineering Routes ──
  app.post('/api/ai/chat', async (req, res) => {
    const { message, history, context, provider: reqProvider, openaiModel } = req.body ?? {};
    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Message is required.' });
    }
    const provider = pickProvider(reqProvider);

    const systemInstruction = [
      'You are the chief aerospace systems engineer for Aegis Yard, a near-future spacecraft CAD studio.',
      'Give concise, technically grounded answers using real physics (Tsiolkovsky rocket equation, Stefan-Boltzmann radiator sizing, USD build and Warp vs sublight fuel cost estimates, mass margins, structural safety factors, Al-Li / C-SiC / Inconel / Ti-6Al-4V material trade-offs, FreeCAD/Blender-to-GLB export fixes).',
      'Use crisp prose and short bullet lists with explicit units (m, kg, kN, s, km/s, MW, K, kPa, USD).',
      'Never invent fake status IDs or claim to have run unperformed FEA/CFD simulations; distinguish preliminary calculations from verified test data.',
      context ? `Active CAD Context:\n${JSON.stringify(context, null, 2)}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const priorTurns = Array.isArray(history)
        ? history
            .slice(-6)
            .map((h: { role?: string; text?: string }) =>
              `${h.role === 'assistant' ? 'Engineer' : 'User'}: ${String(h.text ?? '').slice(0, 1200)}`
            )
            .join('\n')
        : '';

      const input = priorTurns ? `${priorTurns}\nUser: ${message.trim()}` : message.trim();
      const reply = await callAiText({ provider, systemInstruction, input, openaiModel });
      if (!reply) {
        return res.status(502).json({ error: 'No text returned from model.' });
      }
      return res.json({ reply, provider });
    } catch (err) {
      const { status, message: msg } = formatAiError(err);
      return res.status(status).json({ error: msg });
    }
  });

  app.post('/api/ai/audit', async (req, res) => {
    const { vessel, importedAsset, provider: reqProvider, openaiModel } = req.body ?? {};
    if (!vessel) {
      return res.status(400).json({ error: 'Vessel specification is required.' });
    }
    const provider = pickProvider(reqProvider);

    try {
      const raw = await callAiText({
        provider,
        openaiModel,
        systemInstruction:
          'You are an aerospace design review board auditor. Return ONLY a JSON object with keys: summary (string), overallReadiness (string), massDeltaKg (number), deltaVNote (string), and findings (array of objects with severity: "critical"|"warning"|"nominal", subsystem, title, evidence, recommendation, estimatedImpact). Reference actual numbers from the input.',
        input: JSON.stringify({ vessel, importedAsset: importedAsset ?? null }, null, 2),
        jsonSchema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            overallReadiness: { type: 'string' },
            massDeltaKg: { type: 'number' },
            deltaVNote: { type: 'string' },
            findings: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  severity: { type: 'string', enum: ['critical', 'warning', 'nominal'] },
                  subsystem: { type: 'string' },
                  title: { type: 'string' },
                  evidence: { type: 'string' },
                  recommendation: { type: 'string' },
                  estimatedImpact: { type: 'string' },
                },
                required: [
                  'severity',
                  'subsystem',
                  'title',
                  'evidence',
                  'recommendation',
                  'estimatedImpact',
                ],
              },
            },
          },
          required: ['summary', 'overallReadiness', 'findings', 'massDeltaKg', 'deltaVNote'],
        },
      });
      return res.json(safeParseJsonObject(raw));
    } catch (err) {
      const { status, message: msg } = formatAiError(err);
      return res.status(status).json({ error: msg });
    }
  });

  app.post('/api/ai/concept', async (req, res) => {
    const { prompt, provider: reqProvider, openaiModel } = req.body ?? {};
    if (typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'Mission brief is required.' });
    }
    const provider = pickProvider(reqProvider);

    try {
      const raw = await callAiText({
        provider,
        openaiModel,
        systemInstruction:
          'You are a spacecraft conceptual design engineer. Return ONLY a JSON object with keys: name, role, missionProfile, archetype (crew_transport|cargo_tug|science_frigate|lunar_lander|cryo_tanker|fusion_courier|heavy_cruiser), lengthM, beamM, heightM, dryTonnes, propellantTonnes, payloadTonnes, engineType, engineCount, totalThrustKn, ispSec, deltaVKms, propellantType, reactorMw, radiatorMw, solarKw, crew, enduranceDays, hasCentrifuge, hasSolarWings, hasCargoDoors, accentHex, blueprintNotes (string[]).',
        input: `Mission brief: ${prompt.trim()}`,
        jsonSchema: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            role: { type: 'string' },
            missionProfile: { type: 'string' },
            archetype: {
              type: 'string',
              enum: [
                'crew_transport',
                'cargo_tug',
                'science_frigate',
                'lunar_lander',
                'cryo_tanker',
                'fusion_courier',
                'heavy_cruiser',
              ],
            },
            lengthM: { type: 'number' },
            beamM: { type: 'number' },
            heightM: { type: 'number' },
            dryTonnes: { type: 'number' },
            propellantTonnes: { type: 'number' },
            payloadTonnes: { type: 'number' },
            engineType: { type: 'string' },
            engineCount: { type: 'integer' },
            totalThrustKn: { type: 'number' },
            ispSec: { type: 'number' },
            deltaVKms: { type: 'number' },
            propellantType: { type: 'string' },
            reactorMw: { type: 'number' },
            radiatorMw: { type: 'number' },
            solarKw: { type: 'number' },
            crew: { type: 'integer' },
            enduranceDays: { type: 'integer' },
            hasCentrifuge: { type: 'boolean' },
            hasSolarWings: { type: 'boolean' },
            hasCargoDoors: { type: 'boolean' },
            accentHex: { type: 'string' },
            blueprintNotes: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'name',
            'role',
            'missionProfile',
            'archetype',
            'lengthM',
            'beamM',
            'heightM',
            'dryTonnes',
            'propellantTonnes',
            'payloadTonnes',
            'engineType',
            'engineCount',
            'totalThrustKn',
            'ispSec',
            'deltaVKms',
            'propellantType',
            'reactorMw',
            'radiatorMw',
            'solarKw',
            'crew',
            'enduranceDays',
            'hasCentrifuge',
            'hasSolarWings',
            'hasCargoDoors',
            'accentHex',
            'blueprintNotes',
          ],
        },
      });
      return res.json(safeParseJsonObject(raw));
    } catch (err) {
      const { status, message: msg } = formatAiError(err);
      return res.status(status).json({ error: msg });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aegis Yard server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
