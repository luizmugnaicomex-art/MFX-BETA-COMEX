import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AtoConcessorioMeta,
  DrawbackItemGovernance,
  FupItemRow,
  KraljicOverride,
  NumerarioOverride,
  ShipmentOverrides,
  SimilarGroupDecision,
  SwotData,
} from '../types/comex';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const WORKSPACE_ID = 'mfx_default';
export const WORKSPACE_PATH = `comex_workspaces/${WORKSPACE_ID}`;
export const FUP_BATCHES_PATH = `comex_workspaces/${WORKSPACE_ID}/fup_batches`;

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

export function isFirestoreQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('Quota exceeded') ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('resource-exhausted')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errMsg = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: errMsg,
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
  if (!isFirestoreQuotaError(error)) {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

export interface ComexWorkspaceCloudState {
  workspaceId: string;
  ownerUsername: string;
  ownerEmail?: string;
  uploadedSourceLabel?: string;
  shipmentOverrides: Record<string, ShipmentOverrides>;
  qtdAcOverrides: Record<string, number>;
  acMetaMap: Record<string, AtoConcessorioMeta>;
  drawbackGovMap: Record<string, DrawbackItemGovernance>;
  customSwots: Record<string, SwotData>;
  kraljicOverrides: Record<string, KraljicOverride>;
  similarDecisions: Record<string, SimilarGroupDecision>;
  numerarioOverrides: Record<string, NumerarioOverride>;
  updatedAtIso: string;
}

function stripUndefinedDeep<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj ?? {})) as T;
}

function compactFupRowForFirestore(row: FupItemRow): Omit<FupItemRow, 'rawJsonStrings'> {
  const { rawJsonStrings: _rawJsonStrings, ...rest } = row;
  void _rawJsonStrings;
  return stripUndefinedDeep(rest);
}

export async function saveWorkspaceStateToCloud(
  payload: Omit<ComexWorkspaceCloudState, 'workspaceId' | 'updatedAtIso'>
): Promise<string> {
  const updatedAtIso = new Date().toISOString().slice(0, 30);
  const safeDoc: ComexWorkspaceCloudState = {
    workspaceId: WORKSPACE_ID,
    ownerUsername: (payload.ownerUsername || 'luiz.mugnai').slice(0, 64),
    shipmentOverrides: stripUndefinedDeep(payload.shipmentOverrides || {}),
    qtdAcOverrides: stripUndefinedDeep(payload.qtdAcOverrides || {}),
    acMetaMap: stripUndefinedDeep(payload.acMetaMap || {}),
    drawbackGovMap: stripUndefinedDeep(payload.drawbackGovMap || {}),
    customSwots: stripUndefinedDeep(payload.customSwots || {}),
    kraljicOverrides: stripUndefinedDeep(payload.kraljicOverrides || {}),
    similarDecisions: stripUndefinedDeep(payload.similarDecisions || {}),
    numerarioOverrides: stripUndefinedDeep(payload.numerarioOverrides || {}),
    updatedAtIso,
  };

  if (payload.ownerEmail) {
    safeDoc.ownerEmail = payload.ownerEmail.slice(0, 128);
  }
  if (payload.uploadedSourceLabel) {
    safeDoc.uploadedSourceLabel = payload.uploadedSourceLabel.slice(0, 200);
  }

  try {
    await setDoc(doc(db, 'comex_workspaces', WORKSPACE_ID), safeDoc);
    return updatedAtIso;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, WORKSPACE_PATH);
  }
}

export async function loadWorkspaceStateFromCloud(): Promise<ComexWorkspaceCloudState | null> {
  try {
    const snap = await getDoc(doc(db, 'comex_workspaces', WORKSPACE_ID));
    if (!snap.exists()) return null;
    return snap.data() as ComexWorkspaceCloudState;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, WORKSPACE_PATH);
  }
}

export function subscribeWorkspaceState(
  onUpdate: (data: ComexWorkspaceCloudState) => void,
  onError?: (err: unknown) => void
): () => void {
  return onSnapshot(
    doc(db, 'comex_workspaces', WORKSPACE_ID),
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as ComexWorkspaceCloudState);
      }
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, WORKSPACE_PATH);
      } catch {
        // Error already logged with structured JSON context
      }
    }
  );
}

const FUP_CHUNK_SIZE = 35;
const MAX_FUP_BATCHES = 500;
const LS_FUP_BATCH_COUNT_KEY = 'mfx_comex_fup_batch_count_v1';

export async function saveUploadedFupRowsToCloud(
  rows: FupItemRow[],
  sourceLabel: string
): Promise<void> {
  const safeLabel = (sourceLabel || 'FUP COMEX.xlsx').slice(0, 200);
  const updatedAtIso = new Date().toISOString().slice(0, 30);

  // Split into compact bounded chunks of <= 35 rows (strictly <= 150 blueprint limit and < 100KB per doc)
  const chunks: Array<Array<Omit<FupItemRow, 'rawJsonStrings'>>> = [];
  for (let i = 0; i < rows.length; i += FUP_CHUNK_SIZE) {
    chunks.push(rows.slice(i, i + FUP_CHUNK_SIZE).map(compactFupRowForFirestore));
  }
  const totalBatches = Math.min(MAX_FUP_BATCHES, Math.max(1, chunks.length));

  let prevBatchCount = 0;
  try {
    prevBatchCount = Number(localStorage.getItem(LS_FUP_BATCH_COUNT_KEY) || '0') || 0;
  } catch {
    prevBatchCount = 0;
  }

  for (let idx = 0; idx < totalBatches; idx++) {
    const batchId = `batch_${idx}`;
    const batchDoc = {
      batchId,
      workspaceId: WORKSPACE_ID,
      batchIndex: idx,
      totalBatches,
      sourceLabel: safeLabel,
      rows: chunks[idx] || [],
      updatedAtIso,
    };
    try {
      await setDoc(doc(db, FUP_BATCHES_PATH, batchId), batchDoc);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${FUP_BATCHES_PATH}/${batchId}`);
    }
  }

  // Delete any stale trailing batches directly by ID without performing a collection read query
  if (prevBatchCount > totalBatches) {
    for (let idx = totalBatches; idx < Math.min(MAX_FUP_BATCHES, prevBatchCount); idx++) {
      try {
        await deleteDoc(doc(db, FUP_BATCHES_PATH, `batch_${idx}`));
      } catch {
        // Ignore non-existent trailing batch delete failure
      }
    }
  }

  try {
    localStorage.setItem(LS_FUP_BATCH_COUNT_KEY, String(totalBatches));
  } catch {
    // Ignore storage error
  }
}

export async function loadUploadedFupRowsFromCloud(): Promise<{
  rows: FupItemRow[];
  sourceLabel: string;
} | null> {
  try {
    const q = query(
      collection(db, FUP_BATCHES_PATH),
      where('workspaceId', '==', WORKSPACE_ID)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;

    const batches = snap.docs
      .map(
        (d) =>
          d.data() as {
            batchIndex: number;
            totalBatches?: number;
            sourceLabel: string;
            rows: FupItemRow[];
          }
      )
      .sort((a, b) => a.batchIndex - b.batchIndex);

    const declaredTotal = batches[0]?.totalBatches;
    const validBatches =
      typeof declaredTotal === 'number' && declaredTotal > 0
        ? batches.filter((b) => b.batchIndex < declaredTotal)
        : batches;

    const rows = validBatches.flatMap((b) => b.rows || []);
    if (rows.length === 0) return null;
    try {
      localStorage.setItem(LS_FUP_BATCH_COUNT_KEY, String(validBatches.length));
    } catch {
      // Ignore storage error
    }
    return {
      rows,
      sourceLabel: validBatches[0].sourceLabel || 'FUP COMEX.xlsx',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, FUP_BATCHES_PATH);
  }
}
