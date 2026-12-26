import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGoogle() {
  const cred = await signInWithPopup(auth, googleProvider);
  const u = cred.user;
  if (u && u.emailVerified) {
    const profilePath = `users/${u.uid}`;
    try {
      await setDoc(
        doc(db, 'users', u.uid),
        {
          ownerId: u.uid,
          displayName: (u.displayName || u.email || 'Aegis Engineer').slice(0, 120),
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, profilePath);
    }
  }
  return cred.user;
}

export async function signOutUser() {
  await signOut(auth);
}

export interface SavedFlightLog {
  id: string;
  vesselId: string;
  vesselLabel: string;
  fromId: string;
  toId: string;
  propulsionMode: 'sublight' | 'warp';
  warpFactor: number;
  transitLabel: string;
  fuelCostUsd: number;
  buildCostUsd: number;
  totalMissionUsd: number;
  feasible: boolean;
  notes?: string;
}

export async function saveFlightLogToCloud(
  log: Omit<SavedFlightLog, 'id'>
): Promise<SavedFlightLog | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const logId = `fl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const path = `users/${uid}/flightLogs/${logId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'flightLogs', logId), {
      ownerId: uid,
      vesselId: log.vesselId.slice(0, 80),
      vesselLabel: log.vesselLabel.slice(0, 120),
      fromId: log.fromId.slice(0, 32),
      toId: log.toId.slice(0, 32),
      propulsionMode: log.propulsionMode,
      warpFactor: Math.max(0, Math.min(9.99, Number(log.warpFactor) || 0)),
      transitLabel: log.transitLabel.slice(0, 64),
      fuelCostUsd: Math.max(0, Math.min(1e15, Number(log.fuelCostUsd) || 0)),
      buildCostUsd: Math.max(0, Math.min(1e15, Number(log.buildCostUsd) || 0)),
      totalMissionUsd: Math.max(0, Math.min(1e15, Number(log.totalMissionUsd) || 0)),
      feasible: Boolean(log.feasible),
      notes: (log.notes || '').slice(0, 240),
      createdAt: serverTimestamp(),
    });
    return { ...log, id: logId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listFlightLogsFromCloud(): Promise<SavedFlightLog[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = `users/${uid}/flightLogs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'flightLogs'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        vesselId: String(data.vesselId ?? ''),
        vesselLabel: String(data.vesselLabel ?? ''),
        fromId: String(data.fromId ?? 'earth'),
        toId: String(data.toId ?? 'mars'),
        propulsionMode: data.propulsionMode === 'warp' ? 'warp' : 'sublight',
        warpFactor: Number(data.warpFactor ?? 0),
        transitLabel: String(data.transitLabel ?? ''),
        fuelCostUsd: Number(data.fuelCostUsd ?? 0),
        buildCostUsd: Number(data.buildCostUsd ?? 0),
        totalMissionUsd: Number(data.totalMissionUsd ?? 0),
        feasible: Boolean(data.feasible),
        notes: data.notes ? String(data.notes) : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteFlightLogFromCloud(logId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `users/${uid}/flightLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'flightLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveWorkspacePrefsToCloud(prefs: {
  activeVesselId: string;
  laborRateUsdHr: number;
  launchCostUsdKg: number;
  contingencyPct: number;
  shifts: 1 | 2 | 3;
  automationOffsetPct: number;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `users/${uid}/workspaces/main`;
  try {
    await setDoc(doc(db, 'users', uid, 'workspaces', 'main'), {
      ownerId: uid,
      activeVesselId: prefs.activeVesselId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'av-07-bastion',
      laborRateUsdHr: Math.max(10, Math.min(2000, Number(prefs.laborRateUsdHr) || 185)),
      launchCostUsdKg: Math.max(50, Math.min(50000, Number(prefs.launchCostUsdKg) || 1450)),
      contingencyPct: Math.max(0, Math.min(100, Number(prefs.contingencyPct) || 18)),
      shifts: prefs.shifts,
      automationOffsetPct: Math.max(0, Math.min(80, Number(prefs.automationOffsetPct) || 22)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveEvidenceToCloud(record: {
  id: string;
  vesselId: string;
  title: string;
  subsystem: string;
  status: 'verified' | 'prepared' | 'outstanding' | 'blocked' | 'failed';
  measuredValue: string;
  requiredValue: string;
  author: string;
  artifactRef: string;
  notes: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = record.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || `ev-${Date.now()}`;
  const path = `users/${uid}/evidence/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'evidence', safeId), {
      ownerId: uid,
      vesselId: record.vesselId.slice(0, 80),
      title: record.title.slice(0, 160),
      subsystem: record.subsystem.slice(0, 48),
      status: record.status,
      measuredValue: record.measuredValue.slice(0, 120),
      requiredValue: record.requiredValue.slice(0, 120),
      author: record.author.slice(0, 80),
      artifactRef: record.artifactRef.slice(0, 80),
      notes: record.notes.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface CloudWorkspacePrefs {
  activeVesselId: string;
  laborRateUsdHr: number;
  launchCostUsdKg: number;
  contingencyPct: number;
  shifts: 1 | 2 | 3;
  automationOffsetPct: number;
}

export async function loadWorkspacePrefsFromCloud(): Promise<CloudWorkspacePrefs | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const path = `users/${uid}/workspaces/main`;
  try {
    const snap = await getDocFromServer(doc(db, 'users', uid, 'workspaces', 'main'));
    if (!snap.exists()) return null;
    const d = snap.data();
    const s = Number(d.shifts);
    return {
      activeVesselId: String(d.activeVesselId ?? 'av-07-bastion'),
      laborRateUsdHr: Number(d.laborRateUsdHr ?? 185),
      launchCostUsdKg: Number(d.launchCostUsdKg ?? 1450),
      contingencyPct: Number(d.contingencyPct ?? 18),
      shifts: s === 1 || s === 2 || s === 3 ? s : 2,
      automationOffsetPct: Number(d.automationOffsetPct ?? 22),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface CloudEvidenceRecord {
  id: string;
  vesselId: string;
  title: string;
  subsystem: string;
  status: 'verified' | 'prepared' | 'outstanding' | 'blocked' | 'failed';
  measuredValue: string;
  requiredValue: string;
  author: string;
  artifactRef: string;
  notes: string;
  timestamp: string;
}

export async function listEvidenceFromCloud(): Promise<CloudEvidenceRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = `users/${uid}/evidence`;
  try {
    const q = query(
      collection(db, 'users', uid, 'evidence'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const rawStatus = String(data.status ?? 'verified');
      const status: CloudEvidenceRecord['status'] =
        rawStatus === 'prepared' ||
        rawStatus === 'outstanding' ||
        rawStatus === 'blocked' ||
        rawStatus === 'failed'
          ? rawStatus
          : 'verified';
      const ts = data.createdAt?.toDate ? data.createdAt.toDate().toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
      return {
        id: d.id,
        vesselId: String(data.vesselId ?? ''),
        title: String(data.title ?? ''),
        subsystem: String(data.subsystem ?? 'Structure'),
        status,
        measuredValue: String(data.measuredValue ?? ''),
        requiredValue: String(data.requiredValue ?? ''),
        author: String(data.author ?? 'Cloud Sync'),
        artifactRef: String(data.artifactRef ?? ''),
        notes: String(data.notes ?? ''),
        timestamp: ts,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveAgentRunToCloud(run: {
  id: string;
  agentId: string;
  agentName: string;
  taskType: string;
  vesselId: string;
  vesselLabel: string;
  measuredValue: string;
  summary: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  provider: 'gemini' | 'openai' | 'anthropic';
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = run.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || `run-${Date.now()}`;
  const path = `users/${uid}/agentRuns/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'agentRuns', safeId), {
      ownerId: uid,
      agentId: run.agentId.slice(0, 48),
      agentName: run.agentName.slice(0, 80),
      taskType: run.taskType.slice(0, 48),
      vesselId: run.vesselId.slice(0, 80),
      vesselLabel: run.vesselLabel.slice(0, 120),
      measuredValue: run.measuredValue.slice(0, 120),
      summary: run.summary.slice(0, 400),
      status: run.status,
      provider: run.provider,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
