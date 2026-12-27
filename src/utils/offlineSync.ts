import { syncQueue, getOfflineQueueStatus } from './offlineQueue';
import { syncPendingFarms, getQueue as getQueuedFarms } from './farmSync';
import { getMarketplaceOfflineIntentStatus } from './marketplaceOfflineIntents';

export type OfflineQueueName = 'field_operations' | 'farm_registrations' | 'marketplace_order_intents';

export interface OfflineQueueSyncResult {
  queue: OfflineQueueName;
  ok: boolean;
  processed?: number;
  pending?: number;
  requiresUserAction?: boolean;
  deferred?: boolean;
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
  const fieldTask = async () => {
    await syncQueue();
    return getOfflineQueueStatus();
  };
  const farmTask = async () => {
    const processed = await syncPendingFarms();
    const queue = await getQueuedFarms();
    return {
      processed,
      pending: queue.length,
      lastError: queue.find(item => item.last_error)?.last_error || null,
    };
  };

  const [fieldResult, farmResult, intentResult] = await Promise.allSettled([
    fieldTask(),
    farmTask(),
    getMarketplaceOfflineIntentStatus(),
  ]);

  const results: OfflineQueueSyncResult[] = [
    {
      queue: 'field_operations',
      ok: fieldResult.status === 'fulfilled' && fieldResult.value.pending === 0,
      ...(fieldResult.status === 'fulfilled' ? {
        pending: fieldResult.value.pending,
        deferred: fieldResult.value.pending > 0,
        ...(fieldResult.value.lastError ? { error: fieldResult.value.lastError } : {}),
      } : {
        deferred: true,
        error: String((fieldResult.reason as any)?.message || fieldResult.reason).slice(0, 500),
      }),
    },
    {
      queue: 'farm_registrations',
      ok: farmResult.status === 'fulfilled' && farmResult.value.pending === 0,
      ...(farmResult.status === 'fulfilled' ? {
        processed: farmResult.value.processed,
        pending: farmResult.value.pending,
        deferred: farmResult.value.pending > 0,
        ...(farmResult.value.lastError ? { error: farmResult.value.lastError } : {}),
      } : {
        deferred: true,
        error: String((farmResult.reason as any)?.message || farmResult.reason).slice(0, 500),
      }),
    },
    {
      queue: 'marketplace_order_intents',
      ok: intentResult.status === 'fulfilled',
      ...(intentResult.status === 'fulfilled' ? {
        pending: intentResult.value.pending,
        requiresUserAction: intentResult.value.pending > 0,
      } : {
        deferred: true,
        error: String((intentResult.reason as any)?.message || intentResult.reason).slice(0, 500),
      }),
    },
  ];

  for (const result of results) {
    if (result.deferred || !result.ok) {
      console.warn(`[offline] ${result.queue} deferred:`, result.error || `${result.pending || 0} item(s) remain`);
    }
  }
  return results;
}
