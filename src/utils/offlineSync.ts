import { syncQueue } from './offlineQueue';
import { syncPendingFarms } from './farmSync';

export type OfflineQueueName = 'field_operations' | 'farm_registrations';

export interface OfflineQueueSyncResult {
  queue: OfflineQueueName;
  ok: boolean;
  processed?: number;
  error?: string;
}

/**
 * Central scheduler for durable offline work.
 *
 * Money movement and marketplace checkout are intentionally excluded: wallet
 * checkout requires a live authenticated session, current stock locks and a PIN.
 * Replaying a payment from a background/offline queue would be unsafe.
 */
export async function syncAllOfflineQueues(): Promise<OfflineQueueSyncResult[]> {
  const tasks = await Promise.allSettled([
    syncQueue(),
    syncPendingFarms(),
  ]);

  return tasks.map((result, index) => {
    const queue: OfflineQueueName = index === 0 ? 'field_operations' : 'farm_registrations';
    if (result.status === 'fulfilled') {
      return {
        queue,
        ok: true,
        ...(typeof result.value === 'number' ? { processed: result.value } : {}),
      };
    }

    const error = String((result.reason as any)?.message || result.reason || 'Unknown sync error').slice(0, 500);
    console.warn(`[offline] ${queue} sync deferred:`, error);
    return { queue, ok: false, error };
  });
}
