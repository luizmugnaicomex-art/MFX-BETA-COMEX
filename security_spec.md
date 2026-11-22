# Phase 0: Payload-First Security TDD Specification (`security_spec.md`)

## 1. Data Invariants
1. **Path ID Hardening:** Every `workspaceId` and `batchId` must match `^[a-zA-Z0-9_\-]+$` with length between 1 and 64 characters.
2. **Schema & Key Strictness (Anti-Update-Gap):**
   - `ComexWorkspaceState` (`/comex_workspaces/{workspaceId}`) must contain all 11 required keys (`workspaceId`, `ownerUsername`, `shipmentOverrides`, `qtdAcOverrides`, `acMetaMap`, `drawbackGovMap`, `customSwots`, `kraljicOverrides`, `similarDecisions`, `numerarioOverrides`, `updatedAtIso`) and only allowed keys (plus optional `ownerEmail`, `uploadedSourceLabel`).
   - `ComexFupBatch` (`/comex_workspaces/{workspaceId}/fup_batches/{batchId}`) must contain all 7 required keys (`batchId`, `workspaceId`, `batchIndex`, `totalBatches`, `sourceLabel`, `rows`, `updatedAtIso`) and no shadow/ghost keys.
3. **Authorized Operator Identity:** `ownerUsername` must equal `'luiz.mugnai'` (or the authenticated Google user `luizmugnai.comex@gmail.com` with `email_verified == true`).
4. **Master Gate & Relational Sync:** Any write or read on `/comex_workspaces/{workspaceId}/fup_batches/{batchId}` requires `incoming().workspaceId == workspaceId` and verifies that the parent `/comex_workspaces/{workspaceId}` document exists.
5. **Bounded Array Guard:** `ComexFupBatch.rows` must be a `list` with `rows.size() <= 150`.

## 2. The "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)
1. **Ghost Field / Shadow Update on Workspace:** Adding `"isAdmin": true` to `/comex_workspaces/mfx_default`.
2. **Unauthorized Operator Username:** Setting `ownerUsername: "attacker"` on `/comex_workspaces/mfx_default`.
3. **Path ID Mismatch:** Writing `workspaceId: "other_ws"` inside `/comex_workspaces/mfx_default`.
4. **Oversized ID Poisoning:** Target document ID exceeding 64 characters or containing special characters (`mfx$bad!id`).
5. **Type Poisoning on Map Field:** Passing `shipmentOverrides: "not-a-map"` (string instead of map).
6. **Oversized String Field:** Passing `uploadedSourceLabel` with length > 200 characters.
7. **Missing Required Key:** Omitting `drawbackGovMap` when creating `/comex_workspaces/mfx_default`.
8. **Orphaned FUP Batch Write:** Creating `/comex_workspaces/non_existent_ws/fup_batches/batch_0` when parent workspace does not exist.
9. **Cross-Workspace Batch Spoofing:** Creating `/comex_workspaces/mfx_default/fup_batches/batch_0` with `workspaceId: "other_ws"`.
10. **Unbounded Array Bomb:** Writing a `ComexFupBatch` with `rows.size() > 150`.
11. **Negative / Invalid Batch Index:** Writing `batchIndex: -1` or `totalBatches: 500`.
12. **Unprotected Root Path Write:** Writing to `/unprotected_collection/doc1` (blocked by global default-deny catch-all).
