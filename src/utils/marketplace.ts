import { supabase } from '../api/supabase';
import * as SecureStore from 'expo-secure-store';


const CHECKOUT_KEY_PREFIX = 'gaia_marketplace_checkout_v1:';

function checkoutFingerprint(value: unknown): string {
  const input = JSON.stringify(value);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193);
    h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/**
 * Persist one idempotency key per account + exact checkout payload.
 * SecureStore lets an interrupted checkout be retried after an app restart without
 * persisting the buyer's PIN or delivery details in plain AsyncStorage.
 */
export async function getMarketplaceCheckoutKey(
  userId: string,
  payload: {
    items: { listing_id: number; quantity: number }[];
    deliveryName: string;
    deliveryPhone: string;
    deliveryAddress: string;
    deliveryMethod: 'home' | 'pickup';
  },
): Promise<string> {
  if (!userId) throw new Error('Sign in before checkout.');
  if (!['home', 'pickup'].includes(payload.deliveryMethod)) throw new Error('Invalid delivery method.');
  const totals = new Map<number, number>();
  if (!Array.isArray(payload.items) || payload.items.length < 1 || payload.items.length > 50) {
    throw new Error('Checkout must contain between 1 and 50 products.');
  }
  for (const item of payload.items) {
    const listingId = Number(item?.listing_id);
    const quantity = Number(item?.quantity);
    if (!Number.isSafeInteger(listingId) || listingId <= 0 ||
        !Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 100000) {
      throw new Error('Checkout contains an invalid product or quantity.');
    }
    const next = (totals.get(listingId) || 0) + quantity;
    if (!Number.isSafeInteger(next)) throw new Error('Checkout quantity is too large.');
    totals.set(listingId, next);
  }
  const normalized = {
    items: [...totals.entries()].map(([listing_id, quantity]) => ({ listing_id, quantity }))
      .sort((a, b) => a.listing_id - b.listing_id),
    deliveryName: payload.deliveryName.trim(),
    deliveryPhone: payload.deliveryPhone.trim(),
    deliveryAddress: payload.deliveryAddress.trim(),
    deliveryMethod: payload.deliveryMethod,
  };
  if (normalized.deliveryName.length < 2 || normalized.deliveryPhone.length < 7 ||
      (normalized.deliveryMethod === 'home' && normalized.deliveryAddress.length < 5)) {
    throw new Error('Enter valid delivery details before checkout.');
  }
  const fingerprint = checkoutFingerprint(normalized);
  const storageKey = CHECKOUT_KEY_PREFIX + userId;
  const raw = await SecureStore.getItemAsync(storageKey);
  if (raw) {
    try {
      const saved = JSON.parse(raw);
      if (saved?.fingerprint === fingerprint && typeof saved?.key === 'string' &&
          /^[A-Za-z0-9_-]{16,100}$/.test(saved.key)) return saved.key;
    } catch {
      // Replace malformed local metadata; the server remains authoritative.
    }
  }
  const key = 'MKT_' + userId.replace(/-/g, '') + '_' +
    Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
  await SecureStore.setItemAsync(storageKey, JSON.stringify({ fingerprint, key }));
  return key;
}

export async function clearMarketplaceCheckoutKey(userId: string, key: string): Promise<void> {
  const storageKey = CHECKOUT_KEY_PREFIX + userId;
  const raw = await SecureStore.getItemAsync(storageKey);
  if (!raw) return;
  try {
    const saved = JSON.parse(raw);
    if (saved?.key === key) await SecureStore.deleteItemAsync(storageKey);
  } catch {
    await SecureStore.deleteItemAsync(storageKey);
  }
}

export interface Listing {
  id: number;
  seller_id: string;
  title: string;
  description: string;
  category: string;
  price: number;
  unit: string;
  quantity: number;
  location: string;
  images: string[];
  delivery_method: string;
  delivery_fee: number;
  rating: number;
  reviews_count: number;
  views: number;
  sold: boolean;
  featured_until?: string;
  created_at: string;
}

export const CATEGORIES = [
  'All', 'Maize', 'Rice', 'Cassava', 'Tomato', 'Pepper', 'Cabbage',
  'Beans', 'Yam', 'Potato', 'Groundnut', 'Soybean', 'Other',
];

export const UNITS = [
  'per kg', 'per ton', 'per bag', 'per basket', 'per crate',
  'per piece', 'per 100kg',
];

/**
 * Mirrors the database seller_can_sell() contract used by
 * create_marketplace_listing(): an approved seller verification AND a
 * currently active, unexpired seller subscription are both required.
 *
 * Farmer verification is a separate identity/farm workflow and must not be
 * treated as seller approval. The database RPC remains authoritative.
 */
export async function isVerifiedSeller(userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const now = new Date().toISOString();
    const [verification, subscription] = await Promise.all([
      supabase
        .from('seller_verifications')
        .select('id')
        .eq('user_id', userId)
        .eq('status', 'approved')
        .limit(1)
        .maybeSingle(),
      supabase
        .from('seller_subscriptions')
        .select('id')
        .eq('user_id', userId)
        .eq('status', 'active')
        .gt('period_end', now)
        .limit(1)
        .maybeSingle(),
    ]);
    if (verification.error || subscription.error) return false;
    return !!verification.data && !!subscription.data;
  } catch {
    return false;
  }
}

export async function fetchListings(category?: string): Promise<Listing[]> {
  try {
    let q = supabase
      .from('marketplace_listings')
      .select('*')
      .eq('sold', false).eq('approval_status', 'approved')
      .order('created_at', { ascending: false })
      .limit(200);
    if (category && category !== 'All') q = q.eq('category', category);
    const { data } = await q;
    return (data || []) as Listing[];
  } catch { return []; }
}

export async function fetchListingById(id: number | string): Promise<Listing | null> {
  try {
    const { data } = await supabase
      .from('marketplace_listings')
      .select('*')
      .eq('id', id)
      .eq('approval_status', 'approved')
      .eq('sold', false)
      .maybeSingle();
    return (data as Listing) || null;
  } catch { return null; }
}

export async function uploadListingImage(userId: string, uri: string): Promise<string | null> {
  try {
    const FileSystem = await import('expo-file-system/legacy');
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return null;

    const rand = Math.random().toString(36).slice(2, 8);
    const path = userId + '/' + Date.now() + '_' + rand + '.jpg';
    const url = 'https://pxvtvuwlpzwlkdoxjrep.supabase.co/storage/v1/object/listing-images/' + path;

    const up = await FileSystem.uploadAsync(url, uri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'image/jpeg',
        'x-upsert': 'false',
      },
    });
    if (up.status < 200 || up.status >= 300) return null;
    return 'https://pxvtvuwlpzwlkdoxjrep.supabase.co/storage/v1/object/public/listing-images/' + path;
  } catch { return null; }
}

export async function createListing(
  userId: string,
  listing: Partial<Listing>,
): Promise<{ id: number | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc('create_marketplace_listing', {
      p_title: listing.title || '',
      p_description: listing.description || '',
      p_category: listing.category || 'Other',
      p_price: Number(listing.price || 0),
      p_unit: listing.unit || 'per kg',
      p_quantity: Number(listing.quantity || 0),
      p_location: listing.location || '',
      p_images: listing.images || [],
      p_delivery_method: listing.delivery_method || 'both',
      p_delivery_fee: Number(listing.delivery_fee || 0),
    });
    if (error) return { id: null, error: error.message };
    if (!data?.ok) return { id: null, error: 'Listing failed' };
    return { id: Number(data.listing_id), error: null };
  } catch (e: any) {
    return { id: null, error: e.message || 'Insert failed' };
  }
}

export async function deleteListing(id: number) {
  const { error } = await supabase.from('marketplace_listings').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function fetchSellerListings(sellerId: string): Promise<Listing[]> {
  try {
    const { data } = await supabase
      .from('marketplace_listings')
      .select('*')
      .eq('seller_id', sellerId)
      .order('created_at', { ascending: false });
    return (data || []) as Listing[];
  } catch { return []; }
}

export async function addToCart(buyerId: string, listingId: number, quantity: number = 1) {
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Quantity must be at least one.');
  const { data: listing, error: listingError } = await supabase.from('marketplace_listings').select('id,quantity,approval_status,sold').eq('id', listingId).maybeSingle();
  if (listingError) throw new Error(listingError.message);
  if (!listing || listing.approval_status !== 'approved' || listing.sold || listing.quantity < quantity) throw new Error('This listing is unavailable or has insufficient stock.');
  try {
    const { data: existing, error: existingError } = await supabase
      .from('marketplace_carts')
      .select('*')
      .eq('buyer_id', buyerId)
      .eq('listing_id', listingId)
      .maybeSingle();
    if (existingError) throw new Error(existingError.message);
    if (existing) {
      const nextQty = Number(existing.quantity) + quantity;
      if (nextQty > Number(listing.quantity)) throw new Error('Requested quantity exceeds available stock.');
      const { error } = await supabase.from('marketplace_carts').update({ quantity: nextQty }).eq('id', existing.id).eq('buyer_id', buyerId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('marketplace_carts').insert({ buyer_id: buyerId, listing_id: listingId, quantity });
      if (error) throw new Error(error.message);
    }
  } catch (error) { throw error; }
}

export async function fetchCart(buyerId: string): Promise<any[]> {
  if (!buyerId) throw new Error('Sign in to view your cart.');
  const { data, error } = await supabase
    .from('marketplace_carts')
    .select('*')
    .eq('buyer_id', buyerId);
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) return [];
  const ids = [...new Set(data.map((c: any) => Number(c.listing_id))
    .filter((id: number) => Number.isSafeInteger(id) && id > 0))];
  if (ids.length === 0) {
    return data.map((c: any) => ({ ...c, listing: null }));
  }
  const { data: listings, error: listingError } = await supabase
    .from('marketplace_listings')
    .select('*')
    .in('id', ids).eq('approval_status', 'approved').eq('sold', false);
  if (listingError) throw new Error(listingError.message);
  const map: Record<string, any> = {};
  (listings || []).forEach((listing: any) => {
    map[String(listing.id)] = listing;
  });
  return data.map((cartRow: any) => {
    const listing = map[String(cartRow.listing_id)] || null;
    return {
      ...cartRow,
      listing: listing && Number(listing.quantity) > 0 ? listing : null,
    };
  });
}

export async function updateCartQty(cartId: number, quantity: number) {
  if (!Number.isInteger(quantity)) throw new Error('Quantity must be a whole number.');
  try {
    if (quantity <= 0) {
      const { error } = await supabase.from('marketplace_carts').delete().eq('id', cartId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('marketplace_carts').update({ quantity }).eq('id', cartId);
      if (error) throw new Error(error.message);
    }
  } catch (error) { throw error; }
}

export async function clearCart(buyerId: string) {
  const { error } = await supabase.from('marketplace_carts').delete().eq('buyer_id', buyerId);
  if (error) throw new Error(error.message);
}

export function makeOrderRef(): string {
  const d = new Date();
  const ymd =
    d.getFullYear() +
    String(d.getMonth() + 1).padStart(2, '0') +
    String(d.getDate()).padStart(2, '0');
  const rand = Math.floor(Math.random() * 9999).toString().padStart(4, '0');
  return 'GAIA-' + ymd + '-' + rand;
}

export async function createOrder(payload: any) {
  try {
    const { data, error } = await supabase
      .from('marketplace_orders')
      .insert(payload)
      .select()
      .single();
    return { data, error: error ? error.message : null };
  } catch (e: any) {
    return { data: null, error: e.message };
  }
}

export async function fetchBuyerOrders(buyerId: string) {
  try {
    const { data } = await supabase
      .from('marketplace_orders')
      .select('*')
      .eq('buyer_id', buyerId)
      .order('created_at', { ascending: false })
      .limit(100);
    return data || [];
  } catch { return []; }
}

export async function fetchSellerOrders(sellerId: string) {
  try {
    const { data } = await supabase
      .from('marketplace_orders')
      .select('*')
      .eq('seller_id', sellerId)
      .order('created_at', { ascending: false })
      .limit(100);
    return data || [];
  } catch { return []; }
}

export async function updateOrderStatus(orderId: number, status: string) {
  // Guard: only the seller can flip shipped/delivered.
  // Confirmation MUST go through /marketplace/release (backend), never directly,
  // otherwise the escrow stays held and the seller is never paid.
  if (status === 'confirmed') {
    throw new Error('Use releaseEscrow() — do not set confirmed directly.');
  }
  try {
    const update: any = { status };
    if (status === 'shipped') update.shipped_at = new Date().toISOString();
    if (status === 'delivered') update.delivered_at = new Date().toISOString();
    await supabase.from('marketplace_orders').update(update).eq('id', orderId);
  } catch {}
}

export async function getSellerProfile(sellerId: string) {
  try {
    const { data } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('user_id', sellerId)
      .maybeSingle();
    return data || {};
  } catch { return {}; }
}

export function naira(n: number) {
  try {
    return 'N' + Number(n || 0).toLocaleString('en-NG');
  } catch { return 'N0'; }
}

export function statusColor(status: string, palette: any) {
  switch (status) {
    case 'pending': return palette.warning;
    case 'paid': return palette.neon;
    case 'accepted': return '#a78bfa';
    case 'shipped': return '#66d9ff';
    case 'delivered': return palette.neon;
    case 'confirmed': return palette.neon;
    case 'disputed': return palette.danger;
    default: return palette.textMuted;
  }
}


// ============================================================
// Escrow + wallet integration
// ============================================================
export const API_BASE = 'https://gaia-api-xuly.onrender.com';

async function authHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token || '';
  return {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + token,
  };
}

export async function payOrderFromWallet(orderRef: string, pin: string) {
  const r = await fetch(API_BASE + '/marketplace/pay', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ order_ref: orderRef, pin }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.detail || d.error || 'Payment failed');
  return d;
}

export async function releaseEscrow(orderId: string | number) {
  const { data, error } = await supabase.rpc('marketplace_release_escrow_v2', {
    p_order_id: Number(orderId),
  });
  if (error) throw new Error(error.message);
  if (!data?.ok) throw new Error(data?.reason || 'Escrow release failed');
  return data as { seller_credited: number; platform_fee: number; already_released?: boolean };
}

export async function placeMarketplaceOrder(
  items: { listing_id: number; quantity: number }[],
  deliveryName: string,
  deliveryPhone: string,
  deliveryAddress: string,
  deliveryMethod: 'home' | 'pickup',
  pin: string,
  idempotencyKey: string,
): Promise<{ reference: string; total: number; order_ids: number[]; already_processed?: boolean }> {
  const args = {
    p_items: items,
    p_delivery_name: deliveryName,
    p_delivery_phone: deliveryPhone,
    p_delivery_address: deliveryAddress,
    p_delivery_method: deliveryMethod,
    p_pin: pin,
    p_idempotency_key: idempotencyKey,
  };
  let { data, error } = await supabase.rpc('marketplace_checkout_v2', args);
  // The database serializes concurrent requests for the same buyer/key. A
  // racing duplicate can receive 23505 while the winning transaction commits.
  // Retry the exact same RPC once so the committed result can be returned.
  if (error?.code === '23505') {
    await new Promise(resolve => setTimeout(resolve, 200));
    const retry = await supabase.rpc('marketplace_checkout_v2', args);
    data = retry.data;
    error = retry.error;
  }
  if (error) {
    const failure: any = new Error(error.message);
    failure.code = error.code;
    throw failure;
  }
  if (!data?.ok) {
    const failure: any = new Error(data?.message || 'Marketplace checkout failed.');
    failure.code = data?.code || 'CHECKOUT_FAILED';
    throw failure;
  }
  return data;
}
// Convenience wrapper used by confirmation flows.
export async function confirmDelivery(orderId: string | number) {
  return releaseEscrow(orderId);
}

export async function cancelOrder(orderId: string | number, reason: string = '') {
  const r = await fetch(API_BASE + '/marketplace/cancel', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ order_id: String(orderId), reason }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.detail || d.error || 'Cancel failed');
  return d;
}

export interface SellerSummary {
  available_balance: number;
  pending_escrow: number;
  lifetime_earned: number;
  orders_paid: number;
  orders_awaiting_shipment: number;
  orders_completed: number;
  recent_payouts: any[];
}

export async function getSellerSummary(): Promise<SellerSummary> {
  const fallback: SellerSummary = {
    available_balance: 0, pending_escrow: 0, lifetime_earned: 0,
    orders_paid: 0, orders_awaiting_shipment: 0, orders_completed: 0,
    recent_payouts: [],
  };
  try {
    const { data, error } = await supabase.rpc('marketplace_seller_summary');
    if (error || !data) return fallback;
    return data as SellerSummary;
  } catch { return fallback; }
}
