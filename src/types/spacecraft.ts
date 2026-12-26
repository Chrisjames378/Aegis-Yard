export type WorkspaceView =
  | 'home'
  | 'viewport'
  | 'flight'
  | 'blueprints'
  | 'planning'
  | 'canvas'
  | 'fleet'
  | 'verification'
  | 'import'
  | 'manual';

export type SubsystemCategory =
  | 'Propulsion'
  | 'Structure'
  | 'Power'
  | 'Thermal'
  | 'Habitation'
  | 'Avionics'
  | 'Docking'
  | 'Cargo'
  | 'Cryogenics';

export type VerificationStatus =
  | 'verified'
  | 'prepared'
  | 'outstanding'
  | 'blocked'
  | 'failed';

export type HullArchetype =
  | 'crew_transport'
  | 'cargo_tug'
  | 'science_frigate'
  | 'lunar_lander'
  | 'cryo_tanker'
  | 'fusion_courier'
  | 'heavy_cruiser';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface DeckRoom {
  id: string;
  label: string;
  /** Offset along ship length (-L/2 .. +L/2) in meters */
  x: number;
  /** Lateral offset (-W/2 .. +W/2) in meters */
  z: number;
  width: number;
  length: number;
  type: 'command' | 'habitation' | 'lab' | 'engineering' | 'airlock' | 'cargo' | 'medical';
}

export interface DeckSpec {
  id: string;
  index: number;
  name: string;
  role: string;
  /** Elevation Y relative to vessel centerline (meters) */
  elevationY: number;
  ceilingHeight: number;
  /** Horizontal span along ship length (meters) */
  length: number;
  width: number;
  centerX: number;
  crewCapacity: number;
  pressureKpa: number;
  atmosphereMix: string;
  cameraPos: Vec3;
  cameraTarget: Vec3;
  rooms: DeckRoom[];
}

export interface ComponentSpec {
  id: string;
  code: string;
  name: string;
  subsystem: SubsystemCategory;
  material: string;
  massKg: number;
  dimensionsM: Vec3;
  positionM: Vec3;
  safetyFactor: number;
  tempRangeC: string;
  powerKw: number;
  thrustKn?: number;
  ispSec?: number;
  description: string;
  cadNodeName: string;
  validationStatus: 'pass' | 'warn' | 'pending';
  /** Optional animation group identifier */
  motionSystem?: 'centrifuge' | 'gimbal' | 'solar' | 'doors' | 'lidar' | 'wheel';
}

export interface VesselStandardsCheck {
  dockingPortMm: number;
  habRingMm: number;
  powerBusV: number;
  coolantPressureBar: number;
  avionicsProtocol: string;
  dataBackboneGbps: number;
}

export interface VerificationItem {
  id: string;
  area: string;
  status: VerificationStatus;
  summary: string;
  method: string;
  evidenceRef: string;
  measured?: string;
  target?: string;
  updatedAt: string;
  vesselId?: string;
}

export interface EvidenceRecord {
  id: string;
  vesselId: string;
  title: string;
  subsystem: SubsystemCategory | 'CAD Pipeline' | 'Blueprint' | 'Deployment';
  status: VerificationStatus;
  measuredValue: string;
  requiredValue: string;
  author: string;
  artifactRef: string;
  notes: string;
  timestamp: string;
}

export interface SpacecraftSpec {
  id: string;
  designation: string;
  name: string;
  role: string;
  archetype: HullArchetype;
  missionProfile: string;
  status: 'Active CAD' | 'Flight Spec' | 'Prototype' | 'Concept';
  dimensionsM: {
    length: number;
    beam: number;
    height: number;
  };
  mass: {
    dryTonnes: number;
    propellantTonnes: number;
    payloadTonnes: number;
  };
  propulsion: {
    engineType: string;
    engineCount: number;
    totalThrustKn: number;
    ispSec: number;
    deltaVKms: number;
    propellantType: string;
  };
  power: {
    reactorMw: number;
    radiatorMw: number;
    solarKw: number;
  };
  crew: number;
  enduranceDays: number;
  hasCentrifuge: boolean;
  hasSolarWings: boolean;
  hasCargoDoors: boolean;
  hasLidarDish: boolean;
  accentHex: string;
  hullHex: string;
  standards: VesselStandardsCheck;
  decks: DeckSpec[];
  components: ComponentSpec[];
  blueprintNotes: string[];
  isCustomAi?: boolean;
  armorScale?: number;
  hardpoints?: HardpointModule[];
}

export type HardpointSlot =
  | 'dorsal_fwd'
  | 'dorsal_aft'
  | 'ventral_mid'
  | 'port_wing'
  | 'stbd_wing'
  | 'aft_aux';

export type HardpointKind = 'turret' | 'cargo_pod' | 'nacelle' | 'reactor';

export interface HardpointModule {
  id: string;
  slot: HardpointSlot;
  kind: HardpointKind;
  label: string;
  massTonnes: number;
  powerMwDelta: number;
  thrustKnDelta: number;
}

export interface CadMetadataManifest {
  schemaVersion: string;
  vesselDesignation?: string;
  vesselName?: string;
  sourceTool: string;
  exportedAt: string;
  units: 'meters' | 'millimeters' | 'centimeters' | 'unknown';
  upAxis: 'Y' | 'Z' | 'unknown';
  nominalDimensionsM?: { length: number; beam: number; height: number };
  revision?: string;
  author?: string;
  parts?: Array<{
    nodeName: string;
    material?: string;
    massKg?: number;
    subsystem?: string;
  }>;
}

export interface ValidationCheckResult {
  id: string;
  label: string;
  category: 'GLB Binary' | 'Geometry' | 'Materials' | 'CAD Metadata' | 'True Scale';
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  value?: string;
}

export interface ImportedCadAsset {
  id: string;
  fileName: string;
  fileType: 'glb' | 'gltf' | 'stl' | 'obj';
  fileSizeBytes: number;
  importedAt: string;
  meshCount: number;
  nodeNames: string[];
  triangleCount: number;
  vertexCount: number;
  materialCount: number;
  hasAnimations: boolean;
  animationNames: string[];
  measuredDimensionsM: {
    length: number;
    beam: number;
    height: number;
  };
  boundingCenter: Vec3;
  glbVersion?: number;
  generator?: string;
  metadata: CadMetadataManifest | null;
  checks: ValidationCheckResult[];
  overallStatus: 'pass' | 'warn' | 'fail';
}

export interface DrawingVerificationResult {
  vesselId: string;
  timestamp: string;
  overallPass: boolean;
  scaleLabel: string;
  checks: Array<{
    id: string;
    label: string;
    measured: string;
    expected: string;
    tolerance: string;
    delta: string;
    pass: boolean;
  }>;
}

export interface SimState {
  playing: boolean;
  throttle: number; // 0..1
  timeScale: number; // 0.5, 1, 2
  bayDoorsOpen: boolean;
  gimbalTest: boolean;
  explodeFactor: number; // 0..1
  xrayHull: boolean;
  wireframe: boolean;
  showAxes: boolean;
  walkMode: boolean;
  overlayMode: 'none' | 'thermal' | 'fea';
  phase4dEnabled: boolean;
  phase4dProgress: number; // 0..1 across build & mission timeline
  show5dCostOverlay: boolean;
  environmentMode: 'drydock' | 'studio';
  bloomEnabled: boolean;
  roverDeployed?: boolean;
}

export type BuildPhaseId =
  | 'structure'
  | 'habitation'
  | 'propulsion'
  | 'power_thermal'
  | 'avionics_dock'
  | 'flight_test';

export interface BuildPhase4D {
  id: BuildPhaseId;
  order: number;
  name: string;
  shortLabel: string;
  startMonth: number;
  durationMonths: number;
  progressStart: number; // 0..1
  progressEnd: number;   // 0..1
  costUsdM: number;
  massTonnes: number;
  riskScore: number; // 0..100
  criticalPath: boolean;
  subsystems: SubsystemCategory[];
  deliverable: string;
  colorHex: string;
}

export interface Params5D {
  laborRateUsdHr: number;
  launchCostUsdKg: number;
  contingencyPct: number;
  shifts: 1 | 2 | 3;
  automationOffsetPct: number;
  customDurations?: Partial<Record<BuildPhaseId, number>>;
}

export interface ComponentCostRow {
  componentId: string;
  code: string;
  name: string;
  subsystem: SubsystemCategory;
  phaseId: BuildPhaseId;
  massKg: number;
  materialCostUsdM: number;
  mfgLaborUsdM: number;
  launchCostUsdM: number;
  totalUsdM: number;
  riskScore: number;
  safetyFactor: number;
}

export interface Model4D5DSummary {
  phases: BuildPhase4D[];
  totalDurationMonths: number;
  totalCapexUsdM: number;
  baseDesignBuildUsdM: number;
  launchCostUsdM: number;
  contingencyUsdM: number;
  annualOpsUsdM: number;
  peakMonthlyBurnUsdM: number;
  dryMassTonnes: number;
  wetMassTonnes: number;
  costPerKgDryUsd: number;
  overallRiskScore: number;
  spi: number; // Schedule Performance Index
  cpi: number; // Cost Performance Index
  evUsdM: number;
  pvUsdM: number;
  acUsdM: number;
  activePhase: BuildPhase4D;
  componentRows: ComponentCostRow[];
  sCurve: Array<{
    month: number;
    progress: number;
    cumCostUsdM: number;
    cumMassTonnes: number;
    burnUsdM: number;
  }>;
}

export interface AiAuditFinding {
  severity: 'critical' | 'warning' | 'nominal';
  subsystem: string;
  title: string;
  evidence: string;
  recommendation: string;
  estimatedImpact: string;
}

export interface AiAuditResponse {
  summary: string;
  overallReadiness: string;
  findings: AiAuditFinding[];
  massDeltaKg: number;
  deltaVNote: string;
}

export interface FleetStandardSpec {
  id: string;
  label: string;
  nominal: string;
  tolerance: string;
  appliesTo: string;
}

export type AiProviderId = 'gemini' | 'openai' | 'anthropic';

export interface AiProviderInfo {
  id: AiProviderId;
  label: string;
  configured: boolean;
  model: string;
}

export type AgentId =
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

export interface AgentProfile {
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

export type BotTaskType =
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

export type BotMode = 'idle_autonomous' | 'always_on' | 'manual';

export type BotAuthority = 'advisory' | 'propose' | 'auto_apply';

export interface BotProposedPatch {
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

export type BotTaskStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface BotTask {
  id: string;
  type: BotTaskType;
  title: string;
  agentId?: AgentId;
  agentName?: string;
  vesselId: string;
  vesselLabel: string;
  source: 'workspace' | 'auto-bot' | 'external-webhook' | 'cron-tick' | 'swarm';
  provider: AiProviderId;
  status: BotTaskStatus;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  summary?: string;
  findings?: string[];
  recommendedStatus?: VerificationStatus;
  measuredValue?: string;
  requiredValue?: string;
  error?: string;
  proposedPatch?: BotProposedPatch;
}

export interface BotJournalEntry {
  id: string;
  at: string;
  kind: 'cycle' | 'task' | 'mode' | 'idle' | 'system' | 'patch' | 'swarm';
  message: string;
}

export interface BotStatusPayload {
  workerEnabled: boolean;
  autoCycle: boolean;
  mode: BotMode;
  authority: BotAuthority;
  preferredProvider?: AiProviderId;
  idleTriggerSec: number;
  intervalSec: number;
  includeAiCycles: boolean;
  busy: boolean;
  userIdleSec: number;
  userAway: boolean;
  lastUserActivityAt: string;
  lastTickAt: string | null;
  lastCycleAt: string | null;
  nextCycleInSec: number | null;
  totalRuns: number;
  completedCount: number;
  failedCount: number;
  persistedPath: string;
  webhookAuthEnabled: boolean;
  agents: AgentProfile[];
  tasks: BotTask[];
  journal: BotJournalEntry[];
}

export interface ImportedTransformOptions {
  scaleFactor: 1 | 0.001 | 0.01;
  convertZUpToYUp: boolean;
}

