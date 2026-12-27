import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../api/supabase';

const KEY_PREFIX = 'gaia_marketplace_order_intents_v1:';
const MAX_INTENTS = 50;

export interface MarketplaceOfflineIntent {
  id: string;
  userId: string;
  items: { listing_id: number; quantity: number }[];
  createdAt: number;
}

let storageTail: Promise<unknown> = Promise.resolve();
function withLock<T>(work: () => Promise<T>): Promise<T> {
  const next = storageTail.then(work, work);
  storageTail = next.then(() => undefined, () => undefined);
  return next;
}

async function signedInUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const userId = data.session?.user?.id;
  if (!userId) throw new Error('Sign in before saving an offline order intent.');
  return userId;
}

function key(userId: string) { return KEY_PREFIX + userId; }

function normalizeItems(items: { listing_id: number; quantity: number }[]) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) {
    throw new Error('An offline order intent must contain 1–50 cart lines.');
  }
  const totals = new Map<number, number>();
  for (const item of items) {
    const listingId = Number(item?.listing_id);
    const quantity = Number(item?.quantity);
    if (!Number.isSafeInteger(listingId) || listingId <= 0 ||
        !Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 100000) {
      throw new Error('The offline cart contains an invalid listing or quantity.');
    }
    const nextQuantity = (totals.get(listingId) || 0) + quantity;
    if (!Number.isSafeInteger(nextQuantity)) throw new Error('The offline cart quantity is too large.');
    totals.set(listingId, nextQuantity);
  }
  return [...totals.entries()]
    .map(([listing_id, quantity]) => ({ listing_id, quantity }))
    .sort((a, b) => a.listing_id - b.listing_id);
}

async function read(userId: string): Promise<MarketplaceOfflineIntent[]> {
  const raw = await AsyncStorage.getItem(key(userId));
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Offline marketplace intent data is corrupted; local data was preserved.');
  return parsed.filter((item: any) =>
    item && item.userId === userId && typeof item.id === 'string' &&
    Array.isArray(item.items) && Number.isFinite(item.createdAt)
  ) as MarketplaceOfflineIntent[];
}

async function write(userId: string, intents: MarketplaceOfflineIntent[]) {
  await AsyncStorage.setItem(key(userId), JSON.stringify(intents));
}

/**
 * Saves only listing IDs and quantities. It never stores a PIN, payment token,
 * address, phone number, price quote, or claim that an order has been submitted.
 */
export async function enqueueMarketplaceOfflineIntent(
  items: { listing_id: number; quantity: number }[],
): Promise<MarketplaceOfflineIntent> {
  return withLock(async () => {
    const userId = await signedInUserId();
    const normalized = normalizeItems(items);
    const intents = await read(userId);
    const fingerprint = JSON.stringify(normalized);
    const existing = intents.find(intent => JSON.stringify(intent.items) === fingerprint);
    if (existing) return existing;
    if (intents.length >= MAX_INTENTS) throw new Error('Offline order-intent limit reached. Reconnect and complete or review existing intents first.');
    const intent: MarketplaceOfflineIntent = {
      id: 'moi_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10),
      userId,
      items: normalized,
      createdAt: Date.now(),
    };
    intents.push(intent);
    await write(userId, intents);
    return intent;
  });
}

export async function getMarketplaceOfflineIntents(): Promise<MarketplaceOfflineIntent[]> {
  return withLock(async () => {
    const userId = await signedInUserId();
    return read(userId);
  });
}

export async function getMarketplaceOfflineIntentStatus(): Promise<{ pending: number; oldestCreatedAt: number | null }> {
  const intents = await getMarketplaceOfflineIntents();
  return {
    pending: intents.length,
    oldestCreatedAt: intents.length ? Math.min(...intents.map(item => item.createdAt)) : null,
  };
}

/** Remove only an intent whose exact normalized cart lines were successfully paid. */
export async function completeMarketplaceOfflineIntentsForItems(
  items: { listing_id: number; quantity: number }[],
): Promise<void> {
  await withLock(async () => {
    const userId = await signedInUserId();
    const fingerprint = JSON.stringify(normalizeItems(items));
    const intents = await read(userId);
    await write(userId, intents.filter(intent => JSON.stringify(intent.items) !== fingerprint));
  });
}
