import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';
import type {
  OutboxAction,
  OutboxEntityTable,
  OutboxMutation,
} from '../types/models';
import { generateId } from './id';

export interface EnqueueOutboxInput {
  entityTable: OutboxEntityTable;
  entityId: string;
  action: OutboxAction;
  payload: Record<string, unknown>;
  queuedAt?: string;
}

/**
 * Records a local mutation into `outbox_mutations` inside an active SQLite
 * transaction so future cloud sync receives the exact same atomic state
 * transitions that were committed locally.
 */
export async function enqueueOutboxMutation(
  txn: DatabaseExecutor,
  input: EnqueueOutboxInput
): Promise<OutboxMutation> {
  const mutation: OutboxMutation = {
    id: generateId('outbox'),
    entity_table: input.entityTable,
    entity_id: input.entityId,
    action: input.action,
    payload: JSON.stringify(input.payload),
    queued_at: input.queuedAt ?? new Date().toISOString(),
  };

  await txn.runAsync(
    `INSERT INTO outbox_mutations (
      id, entity_table, entity_id, action, payload, queued_at
    ) VALUES (?, ?, ?, ?, ?, ?)`,
    mutation.id,
    mutation.entity_table,
    mutation.entity_id,
    mutation.action,
    mutation.payload,
    mutation.queued_at
  );

  return mutation;
}

/**
 * Lists queued mutations oldest-first (FIFO) for eventual cloud backup/sync.
 */
export async function listPendingOutboxMutations(
  db: DatabaseExecutor,
  limit = 100
): Promise<OutboxMutation[]> {
  return db.getAllAsync<OutboxMutation>(
    `SELECT id, entity_table, entity_id, action, payload, queued_at
     FROM outbox_mutations
     ORDER BY queued_at ASC, id ASC
     LIMIT ?`,
    limit
  );
}

interface CountRow {
  count: number;
}

export async function getPendingOutboxCount(
  db: DatabaseExecutor
): Promise<number> {
  const row = await db.getFirstAsync<CountRow>(
    'SELECT COUNT(*) AS count FROM outbox_mutations'
  );
  return row?.count ?? 0;
}

/**
 * Removes outbox entries once a future cloud sync worker confirms delivery.
 */
export async function acknowledgeOutboxMutations(
  db: TransactionalDatabase,
  mutationIds: readonly string[]
): Promise<number> {
  if (mutationIds.length === 0) {
    return 0;
  }

  return runWriteTransaction(db, async (txn) => {
    let deleted = 0;
    for (const id of mutationIds) {
      const res = await txn.runAsync(
        'DELETE FROM outbox_mutations WHERE id = ?',
        id
      );
      deleted += res.changes;
    }
    return deleted;
  });
}
