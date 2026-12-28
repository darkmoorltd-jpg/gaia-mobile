import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { supabase } from '../api/supabase';

const QUEUE_KEY_PREFIX = 'gaia_offline_queue_v2:';
const LEGACY_QUEUE_KEY = 'gaia_offline_queue';
const MAX_QUEUE_ITEMS = 1000;
const RETRY_DELAY_MS = 30_000;

export interface QueueItem {
  id: string;
  table: string;
  action: 'insert' | 'update' | 'rpc';
  payload: any;
  match?: { column: string; value: any };
  createdAt: number;
  attempts: number;
  lastAttemptAt?: number;
  lastError?: string;
}

let storageTail: Promise<unknown> = Promise.resolve();
const activeSyncByUser = new Map<string, Promise<void>>();
const retryTimersByUser = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleRetry(userId: string, delayMs: number) {
  if (retryTimersByUser.has(userId)) return;
  const timer = setTimeout(() => {
    retryTimersByUser.delete(userId);
    // A timer belongs to the account that created it. Never let an old
    // account's retry silently process whichever account is now signed in.
    void currentUserId()
      .then(activeUserId => {
        if (activeUserId !== userId) return;
        return syncQueue(userId);
      })
      .catch(error => console.warn('[offline] account-scoped scheduled retry failed:', error));
  }, Math.max(1, delayMs));
  retryTimersByUser.set(userId, timer);
}

function withStorageLock<T>(work: () => Promise<T>): Promise<T> {
  const next = storageTail.then(work, work);
  storageTail = next.then(() => undefined, () => undefined);
  return next;
}

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const userId = data.session?.user?.id;
  if (!userId) throw new Error('Sign in before queuing field work.');
  return userId;
}

function queueKey(userId: string) {
  return QUEUE_KEY_PREFIX + userId;
}

function makeId() {
  return 'q_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
}

async function readQueue(userId: string): Promise<QueueItem[]> {
  const raw = await AsyncStorage.getItem(queueKey(userId));
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Offline queue is corrupted; local data was preserved.');
  return parsed.filter((item: any) =>
    item && typeof item.id === 'string' &&
    ['insert', 'update', 'rpc'].includes(item.action) &&
    typeof item.table === 'string'
  ) as QueueItem[];
}

async function writeQueue(userId: string, queue: QueueItem[]) {
  await AsyncStorage.setItem(queueKey(userId), JSON.stringify(queue));
}

/** Queue writes are account-scoped and serialized to prevent concurrent AsyncStorage lost updates. */
export async function enqueue(table: string, action: 'insert' | 'update', payload: any, match?: { column: string; value: any }) {
  return withStorageLock(async () => {
    const userId = await currentUserId();
    const queue = await readQueue(userId);
    if (queue.length >= MAX_QUEUE_ITEMS) throw new Error('Offline queue is full. Connect to the internet and sync before adding more work.');
    const item: QueueItem = { id: makeId(), table, action, payload, match, createdAt: Date.now(), attempts: 0 };
    queue.push(item);
    await writeQueue(userId, queue);
    return item;
  });
}

/** RPCs are deliberately never coalesced: evidence events and geometry saves are ordered, auditable operations. */
export async function enqueueRpc(functionName: string, args: Record<string, any>) {
  return withStorageLock(async () => {
    const userId = await currentUserId();
    const queue = await readQueue(userId);
    // A caller may retry enqueue after an uncertain network response. Reuse the
    // existing evidence event when its stable client event ID is identical.
    const clientEventId = args?.p_client_event_id;
    if (typeof clientEventId === 'string' && clientEventId.length > 0) {
      const existing = queue.find(item =>
        item.action === 'rpc' &&
        item.table === functionName &&
        item.payload?.p_client_event_id === clientEventId
      );
      if (existing) return existing;
    }
    if (queue.length >= MAX_QUEUE_ITEMS) throw new Error('Offline queue is full. Connect to the internet and sync before adding more work.');
    const item: QueueItem = {
      id: makeId(), table: functionName, action: 'rpc', payload: args,
      createdAt: Date.now(), attempts: 0,
    };
    queue.push(item);
    await writeQueue(userId, queue);
    return item;
  });
}

async function runItem(item: QueueItem) {
  const db: any = supabase;
  if (item.action === 'rpc') {
    const { data, error } = await db.rpc(item.table, item.payload);
    if (error) throw error;
    if (item.table === 'agent_submit_farm_boundary_evidence') {
      if (!data || typeof data !== 'object' || data.ok !== true || typeof data.event_id !== 'string') {
        throw new Error('Server did not return a confirmed farm evidence event. The queued item was retained for safe retry.');
      }
    } else if (data && typeof data === 'object' && data.ok === false) {
      throw new Error(data.message || data.error || 'Server rejected queued operation.');
    }
    // Retire the persisted client intent only after the server acknowledges
    // this exact evidence event. A later user capture can then receive a new ID.
    if (
      item.table === 'agent_submit_farm_boundary_evidence' &&
      typeof item.payload?.p_farm_id === 'string' &&
      typeof item.payload?.p_client_event_id === 'string'
    ) {
      const intentKey = `farm_boundary_evidence_intent_v1:${item.payload.p_farm_id}`;
      const rawIntent = await AsyncStorage.getItem(intentKey);
      if (rawIntent) {
        try {
          const intent = JSON.parse(rawIntent);
          if (intent?.p_client_event_id === item.payload.p_client_event_id) {
            await AsyncStorage.removeItem(intentKey);
          }
        } catch {
          // Leave malformed local evidence intent untouched for manual recovery.
        }
      }
    }
    return;
  }
  if (item.action === 'insert') {
    const { error } = await db.from(item.table).insert(item.payload);
    if (error) throw error;
    return;
  }
  if (item.action === 'update' && item.match) {
    const { error } = await db.from(item.table)
      .update(item.payload).eq(item.match.column as any, item.match.value);
    if (error) throw error;
    return;
  }
  throw new Error('Unsupported or malformed offline queue operation.');
}

/**
 * Processes one user's queue in strict FIFO order. A failed item and all dependants
 * remain queued; no later evidence operation can overtake its polygon save.
 */
export function syncQueue(expectedUserId?: string): Promise<void> {
  const requestedUserIdPromise = expectedUserId
    ? Promise.resolve(expectedUserId)
    : currentUserId();
  return requestedUserIdPromise.then(requestedUserId => {
    const existing = activeSyncByUser.get(requestedUserId);
    if (existing) return existing;
    const sync = withStorageLock(async () => {
    const userId = await currentUserId();
    if (userId !== requestedUserId) return;
    const network = await NetInfo.fetch();
    if (!network.isConnected) return;

    const queue = await readQueue(userId);
    if (!queue.length) return;

    const remaining: QueueItem[] = [];
    for (let index = 0; index < queue.length; index++) {
      // Auth may change while the queue is running. Stop before issuing the
      // next operation under a different account; retain this and later items.
      if (await currentUserId() !== userId) {
        remaining.push(...queue.slice(index));
        break;
      }
      const item = queue[index];
      const now = Date.now();
      if (item.lastAttemptAt && now - item.lastAttemptAt < RETRY_DELAY_MS) {
        remaining.push(...queue.slice(index));
        // A process restart clears in-memory timers. Re-arm the remaining
        // cooldown so a retained queue cannot become dormant while online.
        const waitMs = Math.max(1, RETRY_DELAY_MS - (now - item.lastAttemptAt));
        scheduleRetry(userId, waitMs);
        break;
      }
      try {
        await runItem(item);
      } catch (error: any) {
        item.attempts = (item.attempts || 0) + 1;
        item.lastAttemptAt = now;
        item.lastError = String(error?.message || error || 'Unknown sync error').slice(0, 500);
        remaining.push(item, ...queue.slice(index + 1));
        // Retry automatically even if the device remains online and emits no
        // further connectivity event. The failed item stays at the FIFO head.
        scheduleRetry(userId, RETRY_DELAY_MS);
        break;
      }
    }
    // This key is scoped to the original user, so persisting its remaining
    // items is safe even after sign-out. No other account's queue is touched.
    await writeQueue(userId, remaining);

    // The unscoped v1 queue cannot be safely attributed to a user. Leave it untouched
    // rather than replaying another account's writes after a device/account switch.
    const legacy = await AsyncStorage.getItem(LEGACY_QUEUE_KEY);
    if (legacy && __DEV__) console.warn('[offline] legacy unscoped queue retained for manual recovery');
    console.log('[offline] account queue synced; remaining:', remaining.length);
    }).finally(() => { activeSyncByUser.delete(requestedUserId); });
    activeSyncByUser.set(requestedUserId, sync);
    return sync;
  });
}

/** Return account-scoped queued RPC state for one farm without exposing other accounts' work. */
export async function getQueuedRpcStatus(functionName: string, farmId: string) {
  const userId = await currentUserId();
  const queue = await readQueue(userId);
  const items = queue.filter(item => item.action === 'rpc' && item.table === functionName && item.payload?.p_farm_id === farmId);
  return { pending: items.length, oldestCreatedAt: items.length ? Math.min(...items.map(item => item.createdAt || Date.now())) : null };
}
export async function getOfflineQueueStatus() {
  const userId = await currentUserId();
  const queue = await readQueue(userId);
  return {
    pending: queue.length,
    oldestCreatedAt: queue.length ? Math.min(...queue.map(item => item.createdAt || Date.now())) : null,
    lastError: queue.find(item => item.lastError)?.lastError || null,
  };
}
