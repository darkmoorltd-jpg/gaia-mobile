import AsyncStorage from '@react-native-async-storage/async-storage';

export interface QueuedAction {
  id: string;
  type: string;
  payload: any;
  createdAt: number;
  retries: number;
}

const QUEUE_KEY = '@gaia_queue_v1';

export async function getQueue(): Promise<QueuedAction[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export async function enqueue(type: string, payload: any): Promise<QueuedAction> {
  const queue = await getQueue();
  const item: QueuedAction = {
    id: type + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    type, payload,
    createdAt: Date.now(),
    retries: 0,
  };
  queue.push(item);
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  return item;
}

export async function remove(id: string): Promise<void> {
  const queue = await getQueue();
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue.filter(q => q.id !== id)));
}

export async function queueSize(): Promise<number> {
  return (await getQueue()).length;
}
