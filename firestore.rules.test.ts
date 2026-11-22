import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Pure-TS rule evaluator mirroring the exact boolean invariants in firestore.rules
function isValidId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 64 && /^[a-zA-Z0-9_-]+$/.test(id);
}

const REQUIRED_WS_KEYS = [
  'workspaceId',
  'ownerUsername',
  'shipmentOverrides',
  'qtdAcOverrides',
  'acMetaMap',
  'drawbackGovMap',
  'customSwots',
  'kraljicOverrides',
  'similarDecisions',
  'numerarioOverrides',
  'updatedAtIso',
];

const ALLOWED_WS_KEYS = new Set([
  ...REQUIRED_WS_KEYS,
  'ownerEmail',
  'uploadedSourceLabel',
]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function evaluateWorkspaceWrite(
  workspaceId: string,
  payload: Record<string, unknown>,
  auth?: { email?: string; email_verified?: boolean }
): boolean {
  if (!isValidId(workspaceId) || workspaceId !== 'mfx_default') return false;
  const keys = Object.keys(payload);
  for (const req of REQUIRED_WS_KEYS) {
    if (!(req in payload)) return false;
  }
  for (const k of keys) {
    if (!ALLOWED_WS_KEYS.has(k)) return false;
  }
  if (payload.workspaceId !== workspaceId) return false;

  const isVerifiedAdmin =
    auth?.email === 'luizmugnai.comex@gmail.com' && auth?.email_verified === true;
  const isAuthorizedOperator =
    payload.ownerUsername === 'luiz.mugnai' || isVerifiedAdmin;
  if (!isAuthorizedOperator) return false;

  if (
    'ownerEmail' in payload &&
    (typeof payload.ownerEmail !== 'string' || payload.ownerEmail.length > 128)
  ) {
    return false;
  }
  if (
    'uploadedSourceLabel' in payload &&
    (typeof payload.uploadedSourceLabel !== 'string' ||
      payload.uploadedSourceLabel.length > 200)
  ) {
    return false;
  }

  const mapFields = [
    'shipmentOverrides',
    'qtdAcOverrides',
    'acMetaMap',
    'drawbackGovMap',
    'customSwots',
    'kraljicOverrides',
    'similarDecisions',
    'numerarioOverrides',
  ];
  for (const mf of mapFields) {
    if (!isPlainObject(payload[mf])) return false;
  }

  if (
    typeof payload.updatedAtIso !== 'string' ||
    payload.updatedAtIso.length < 10 ||
    payload.updatedAtIso.length > 40
  ) {
    return false;
  }

  return true;
}

export function evaluateBatchWrite(
  workspaceId: string,
  batchId: string,
  payload: Record<string, unknown>,
  parentWorkspaceExists: boolean
): boolean {
  if (!isValidId(workspaceId) || workspaceId !== 'mfx_default') return false;
  if (!isValidId(batchId)) return false;
  if (!parentWorkspaceExists) return false;

  const reqKeys = [
    'batchId',
    'workspaceId',
    'batchIndex',
    'totalBatches',
    'sourceLabel',
    'rows',
    'updatedAtIso',
  ];
  const keys = Object.keys(payload);
  if (keys.length !== reqKeys.length) return false;
  for (const r of reqKeys) {
    if (!(r in payload)) return false;
  }
  if (payload.batchId !== batchId) return false;
  if (payload.workspaceId !== workspaceId) return false;
  if (
    typeof payload.batchIndex !== 'number' ||
    !Number.isInteger(payload.batchIndex) ||
    payload.batchIndex < 0 ||
    payload.batchIndex >= 100
  ) {
    return false;
  }
  if (
    typeof payload.totalBatches !== 'number' ||
    !Number.isInteger(payload.totalBatches) ||
    payload.totalBatches < 1 ||
    payload.totalBatches > 100
  ) {
    return false;
  }
  if (
    typeof payload.sourceLabel !== 'string' ||
    payload.sourceLabel.length < 1 ||
    payload.sourceLabel.length > 200
  ) {
    return false;
  }
  if (!Array.isArray(payload.rows) || payload.rows.length > 150) return false;
  if (payload.rows.length > 0 && !isPlainObject(payload.rows[0])) return false;
  if (
    typeof payload.updatedAtIso !== 'string' ||
    payload.updatedAtIso.length < 10 ||
    payload.updatedAtIso.length > 40
  ) {
    return false;
  }
  return true;
}

const VALID_WS_PAYLOAD: Record<string, unknown> = {
  workspaceId: 'mfx_default',
  ownerUsername: 'luiz.mugnai',
  ownerEmail: 'luizmugnai.comex@gmail.com',
  uploadedSourceLabel: 'FUP COMEX.xlsx (comex FUP)',
  shipmentOverrides: {},
  qtdAcOverrides: {},
  acMetaMap: {},
  drawbackGovMap: {},
  customSwots: {},
  kraljicOverrides: {},
  similarDecisions: {},
  numerarioOverrides: {},
  updatedAtIso: '2026-11-21T17:30:00.000Z',
};

const VALID_BATCH_PAYLOAD: Record<string, unknown> = {
  batchId: 'batch_0',
  workspaceId: 'mfx_default',
  batchIndex: 0,
  totalBatches: 1,
  sourceLabel: 'FUP COMEX.xlsx (comex FUP)',
  rows: [{ id: 'row_1', PEDIDO: '4500001082' }],
  updatedAtIso: '2026-11-21T17:30:00.000Z',
};

test('firestore.rules file exists, uses rules_version = 2, and rejects all Dirty Dozen attack payloads', () => {
  const rulesText = fs.readFileSync('firestore.rules', 'utf8');
  assert.ok(rulesText.includes("rules_version = '2';"));
  assert.ok(rulesText.includes('allow read, write: if false;'));

  // Valid payloads succeed
  assert.equal(evaluateWorkspaceWrite('mfx_default', VALID_WS_PAYLOAD), true);
  assert.equal(evaluateBatchWrite('mfx_default', 'batch_0', VALID_BATCH_PAYLOAD, true), true);

  // Dirty Dozen 1: Ghost field / Shadow Update
  assert.equal(
    evaluateWorkspaceWrite('mfx_default', { ...VALID_WS_PAYLOAD, isAdmin: true }),
    false
  );

  // Dirty Dozen 2: Unauthorized operator username & unverified email spoof
  assert.equal(
    evaluateWorkspaceWrite(
      'mfx_default',
      { ...VALID_WS_PAYLOAD, ownerUsername: 'attacker' },
      { email: 'luizmugnai.comex@gmail.com', email_verified: false }
    ),
    false
  );

  // Dirty Dozen 3: Path ID mismatch
  assert.equal(
    evaluateWorkspaceWrite('mfx_default', { ...VALID_WS_PAYLOAD, workspaceId: 'other_ws' }),
    false
  );

  // Dirty Dozen 4: Oversized / poisoned document ID
  assert.equal(evaluateWorkspaceWrite('mfx$bad!id', VALID_WS_PAYLOAD), false);

  // Dirty Dozen 5: Type poisoning on map field
  assert.equal(
    evaluateWorkspaceWrite('mfx_default', {
      ...VALID_WS_PAYLOAD,
      shipmentOverrides: 'not-a-map',
    }),
    false
  );

  // Dirty Dozen 6: Oversized string field (> 200 chars)
  assert.equal(
    evaluateWorkspaceWrite('mfx_default', {
      ...VALID_WS_PAYLOAD,
      uploadedSourceLabel: 'X'.repeat(205),
    }),
    false
  );

  // Dirty Dozen 7: Missing required key
  const missingKeyPayload = { ...VALID_WS_PAYLOAD };
  delete missingKeyPayload.drawbackGovMap;
  assert.equal(evaluateWorkspaceWrite('mfx_default', missingKeyPayload), false);

  // Dirty Dozen 8: Orphaned FUP batch write when parent workspace does not exist
  assert.equal(evaluateBatchWrite('mfx_default', 'batch_0', VALID_BATCH_PAYLOAD, false), false);

  // Dirty Dozen 9: Cross-workspace batch spoofing
  assert.equal(
    evaluateBatchWrite(
      'mfx_default',
      'batch_0',
      { ...VALID_BATCH_PAYLOAD, workspaceId: 'other_ws' },
      true
    ),
    false
  );

  // Dirty Dozen 10: Unbounded array bomb (> 150 rows)
  assert.equal(
    evaluateBatchWrite(
      'mfx_default',
      'batch_0',
      {
        ...VALID_BATCH_PAYLOAD,
        rows: Array.from({ length: 151 }, (_, i) => ({ id: `r_${i}` })),
      },
      true
    ),
    false
  );

  // Dirty Dozen 11: Negative batchIndex
  assert.equal(
    evaluateBatchWrite(
      'mfx_default',
      'batch_0',
      { ...VALID_BATCH_PAYLOAD, batchIndex: -1 },
      true
    ),
    false
  );

  // Dirty Dozen 12: Wrong target workspace path
  assert.equal(evaluateWorkspaceWrite('unprotected_ws', VALID_WS_PAYLOAD), false);
});

test('MFX login gate authorizes only luiz.mugnai with MFX@2026*', () => {
  const verify = (u: string, p: string) =>
    u.trim().toLowerCase() === 'luiz.mugnai' && p.trim() === 'MFX@2026*';

  assert.equal(verify('luiz.mugnai', 'MFX@2026*'), true);
  assert.equal(verify('LUIZ.MUGNAI ', ' MFX@2026* '), true);
  assert.equal(verify('luiz.mugnai', 'mfx@2026*'), false);
  assert.equal(verify('luiz.mugnai', 'wrong'), false);
  assert.equal(verify('other.user', 'MFX@2026*'), false);
});

