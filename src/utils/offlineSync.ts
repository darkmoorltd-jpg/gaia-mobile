import { syncQueue } from './offlineQueue';
import { syncPendingFarms } from './farmSync';
import { getMarketplaceOfflineIntentStatus } from './marketplaceOfflineIntents';

export type OfflineQueueName = 'field_operations' | 'farm_registrations' | 'marketplace_order_intents';

export interface OfflineQueueSyncResult {
  queue: OfflineQueueName;
  ok: boolean;
  processed?: number;
  pending?: number;
  requiresUserAction?: boolean;
  error?: string;
}

/**
 * Central orchestration for domain-specific offline queues.
 * Field writes and farm registrations may sync automatically. Marketplace order
 * intents are deliberately surfaced only: they require live stock validation,
 * delivery details and a fresh wallet PIN, so this scheduler never submits or
 * charges an order in the background.
 */
export async function syncAllOfflineQueues(): Promise<OfflineQueueSyncResult[]> {
  const [fieldResult, farmResult, intentResult] = await Promise.allSettled([
    syncQueue(),
    syncPendingFarms(),
    getMarketplaceOfflineIntentStatus(),
  ]);

  const results: OfflineQueueSyncResult[] = [
    { queue: 'field_operations', ok: fieldResult.status === 'fulfilled',
      ...(fieldResult.status === 'fulfilled' && typeof fieldResult.value === 'number' ? { processed: fieldResult.value } : {}),
      ...(fieldResult.status === 'rejected' ? { error: String((fieldResult.reason as any)?.message || fieldResult.reason).slice(0, 500) } : {}) },
    { queue: 'farm_registrations', ok: farmResult.status === 'fulfilled',
      ...(farmResult.status === 'fulfilled' && typeof farmResult.value === 'number' ? { processed: farmResult.value } : {}),
      ...(farmResult.status === 'rejected' ? { error: String((farmResult.reason as any)?.message || farmResult.reason).slice(0, 500) } : {}) },
    { queue: 'marketplace_order_intents', ok: intentResult.status === 'fulfilled',
      ...(intentResult.status === 'fulfilled' ? { pending: intentResult.value.pending, requiresUserAction: intentResult.value.pending > 0 } : {}),
      ...(intentResult.status === 'rejected' ? { error: String((intentResult.reason as any)?.message || intentResult.reason).slice(0, 500) } : {}) },
  ];

  for (const result of results) {
    if (!result.ok) console.warn(`[offline] ${result.queue} deferred:`, result.error);
  }
  return results;
}
