import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../api/supabase';
import { saveFarm, type FarmPoint } from './farms';

const QUEUE_KEY_PREFIX = '@gaia_offline_farms_v2:';
const LEGACY_QUEUE_KEY = '@gaia_offline_farms';
const MAX_QUEUE_ITEMS = 500;

export interface QueuedFarm {
  local_id: string;
  owner_id: string;
  name: string;
  crop?: string;
  state: string;
  lga: string;
  community: string;
  ward: string;
  centroid_lat: number;
  centroid_lng: number;
  boundary: FarmPoint[];
  timestamp: number;
  retries: number;
  last_error?: string;
}

let storageTail: Promise<unknown> = Promise.resolve();
let activeSync: Promise<number> | null = null;

function withStorageLock<T>(work: () => Promise<T>): Promise<T> {
  const next = storageTail.then(work, work);
  storageTail = next.then(() => undefined, () => undefined);
  return next;
}

async function requireUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const id = data.session?.user?.id;
  if (!id) throw new Error('Sign in before saving or syncing offline farms.');
  return id;
}

function queueKey(userId: string) {
  return QUEUE_KEY_PREFIX + userId;
}

async function readQueue(userId: string): Promise<QueuedFarm[]> {
  const raw = await AsyncStorage.getItem(queueKey(userId));
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Offline farm queue is corrupted; local data was preserved.');
  return parsed.filter((farm: any) =>
    farm && farm.owner_id === userId &&
    typeof farm.local_id === 'string' &&
    typeof farm.name === 'string' &&
    Array.isArray(farm.boundary) &&
    Number.isFinite(farm.timestamp)
  ) as QueuedFarm[];
}

async function writeQueue(userId: string, queue: QueuedFarm[]) {
  await AsyncStorage.setItem(queueKey(userId), JSON.stringify(queue));
}

export async function queueFarm(farm: Omit<QueuedFarm, 'local_id' | 'owner_id' | 'timestamp' | 'retries' | 'last_error'>) {
  return withStorageLock(async () => {
    const ownerId = await requireUserId();
    const existing = await readQueue(ownerId);
    if (existing.length >= MAX_QUEUE_ITEMS) throw new Error('Offline farm queue is full. Connect and sync before adding more farms.');
    const item: QueuedFarm = {
      ...farm,
      owner_id: ownerId,
      local_id: 'local_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10),
      timestamp: Date.now(),
      retries: 0,
    };
    existing.push(item);
    await writeQueue(ownerId, existing);
    return item;
  });
}

export async function getQueue(): Promise<QueuedFarm[]> {
  return readQueue(await requireUserId());
}

export function syncPendingFarms(): Promise<number> {
  if (activeSync) return activeSync;
  activeSync = withStorageLock(async () => {
    const userId = await requireUserId();
    const queue = await readQueue(userId);
    if (!queue.length) {
      const legacy = await AsyncStorage.getItem(LEGACY_QUEUE_KEY);
      if (legacy && __DEV__) console.warn('[farm-sync] legacy unscoped queue retained for controlled recovery');
      return 0;
    }

    let successCount = 0;
    const remaining: QueuedFarm[] = [];
    for (let index = 0; index < queue.length; index++) {
      const farm = queue[index];
      try {
        if (await requireUserId() !== userId) {
          remaining.push(...queue.slice(index));
          break;
        }
        const { error } = await saveFarm({
          name: farm.name, crop: farm.crop, state: farm.state, lga: farm.lga,
          community: farm.community, ward: farm.ward,
          centroid_lat: farm.centroid_lat, centroid_lng: farm.centroid_lng,
          boundary: farm.boundary,
        });
        if (error) throw new Error(String(error));
        successCount++;
      } catch (error: any) {
        farm.retries = (farm.retries || 0) + 1;
        farm.last_error = String(error?.message || error || 'Unknown farm sync error').slice(0, 500);
        remaining.push(...queue.slice(index));
        break;
      }
    }
    // This key is permanently scoped to the original user, so it is safe to persist\n    // even if the active session changed while the network request was in flight.\n    await writeQueue(userId, remaining);
    const legacy = await AsyncStorage.getItem(LEGACY_QUEUE_KEY);
    if (legacy && __DEV__) console.warn('[farm-sync] legacy unscoped queue retained for controlled recovery');
    console.log('[farm-sync] account queue synced; remaining:', remaining.length);
    return successCount;
  }).finally(() => { activeSync = null; });
  return activeSync;
}
