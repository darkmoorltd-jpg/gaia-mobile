import { useCallback, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, Alert, Modal, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';
import { fetchCart, placeMarketplaceOrder, naira, getMarketplaceCheckoutKey, clearMarketplaceCheckoutKey } from 'src/utils/marketplace';
import { walletMe, hasWalletPin } from 'src/utils/wallet';
import { enqueueMarketplaceOfflineIntent, getMarketplaceOfflineIntentStatus, completeMarketplaceOfflineIntentsForItems } from 'src/utils/marketplaceOfflineIntents';


function normalizeCheckoutItems(rows: any[]): { listing_id: number; quantity: number }[] {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 50) {
    throw new Error('Your cart must contain between 1 and 50 valid products.');
  }
  const totals = new Map<number, number>();
  for (const row of rows) {
    const listing = row?.listing;
    const listingId = Number(listing?.id);
    const quantity = Number(row?.quantity);
    if (!listing || !Number.isSafeInteger(listingId) || listingId <= 0) {
      throw new Error('A product in your cart is no longer available. Remove unavailable products and refresh your cart.');
    }
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 100000) {
      throw new Error('A product in your cart has an invalid quantity. Update your cart and try again.');
    }
    const next = (totals.get(listingId) || 0) + quantity;
    if (!Number.isSafeInteger(next)) throw new Error('The requested quantity is too large.');
    totals.set(listingId, next);
  }
  return [...totals.entries()]
    .map(([listing_id, quantity]) => ({ listing_id, quantity }))
    .sort((a, b) => a.listing_id - b.listing_id);
}

export default function Checkout() {
  const router = useRouter();
  const { palette } = useTheme();
  const { user } = useAuth();
  const styles = createStyles(palette);

  const [items, setItems] = useState<any[]>([]);
  const [delivFee, setDelivFee] = useState(2500);
  const [busy, setBusy] = useState(true);
  const [balance, setBalance] = useState(0);
  const [pinSet, setPinSet] = useState(false);
  const [offlineIntentCount, setOfflineIntentCount] = useState(0);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [verifiedPhone, setVerifiedPhone] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [address, setAddress] = useState('');
  const [method, setMethod] = useState<'home' | 'pickup'>('home');

  const [showPay, setShowPay] = useState(false);
  const [pin, setPin] = useState('');
  const [paying, setPaying] = useState(false);
  const paymentInFlight = useRef(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    const loadCheckout = async () => {
      if (!user) {
        setBusy(false);
        setItems([]);
        return;
      }
      setBusy(true);
      setBalance(0);
      setPinSet(false);
      setOfflineIntentCount(0);
      setItems([]);
      try {
        const rows = await fetchCart(user.id);
        if (!active) return;
        setItems(rows);
        const w = await walletMe();
        if (!active) return;
        if (w) setBalance(Number(w.wallet.balance || 0));
        setPinSet(await hasWalletPin());
        try { setOfflineIntentCount((await getMarketplaceOfflineIntentStatus()).pending); } catch {}
        try {
          const { data: cfg } = await supabase.from('marketplace_config').select('delivery_fee').eq('id', 1).single();
          if (active && cfg) setDelivFee(Number(cfg.delivery_fee) || 0);
          const [{ data: prof }, { data: verifiedContact, error: phoneLookupError }] = await Promise.all([
            supabase.from('user_profiles').select('first_name,last_name,phone,state').eq('user_id', user.id).maybeSingle(),
            supabase.from('user_phone_numbers').select('phone_e164').eq('user_id', user.id)
              .eq('is_primary', true).not('verified_at', 'is', null).maybeSingle(),
          ]);
          if (active && prof) {
            const n = ((prof.first_name || '') + ' ' + (prof.last_name || '')).trim();
            if (n) setName(n);
            if (prof.phone) setPhone(prof.phone);
            if (prof.state) setAddress(prof.state);
          }
          if (active) {
            const verified = !phoneLookupError && !!verifiedContact?.phone_e164;
            setPhoneVerified(verified);
            setVerifiedPhone(verified ? String(verifiedContact.phone_e164) : '');
            if (verified) setPhone(String(verifiedContact.phone_e164));
          }
        } catch (profileError: any) {
          console.warn('[marketplace] checkout profile/config load deferred:', profileError?.message || profileError);
        }
      } catch (loadError: any) {
        console.warn('[marketplace] checkout load failed:', loadError?.message || loadError);
        if (active) Alert.alert('Checkout unavailable', 'We could not load your cart and wallet. Check your connection and try again.');
      } finally {
        if (active) setBusy(false);
      }
    };
    void loadCheckout();
    return () => { active = false; };
  }, [user]));

  const subtotal = items.reduce((a, it) => a + Number((it.listing && it.listing.price) || 0) * it.quantity, 0);
  const sellerCount = new Set(items.map((it: any) => it.listing?.seller_id).filter(Boolean)).size;
  const delivery = method === 'home' && subtotal > 0 ? delivFee * Math.max(1, sellerCount) : 0;
  const total = subtotal + delivery;
  const shortfall = Math.max(0, total - balance);

  const startPayment = async () => {
    if (!user || paying) return;
    if (!phoneVerified || !verifiedPhone) {
      Alert.alert('Phone verification required', 'Verify your primary phone number before placing a marketplace order.', [
        { text: 'Verify phone', onPress: () => router.push('/(auth)/verify-phone' as any) },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    const digits = (value: string) => value.replace(/[^0-9]/g, '');
    if (digits(phone) !== digits(verifiedPhone)) {
      Alert.alert('Verified phone required', 'The delivery phone must match your verified primary phone number.');
      setPhone(verifiedPhone);
      return;
    }
    if (!name.trim() || !phone.trim() || (method === 'home' && !address.trim())) {
      Alert.alert('Missing info', method === 'home'
        ? 'Name, phone, and delivery address are required.'
        : 'Name and phone are required for pickup.');
      return;
    }
    let orderItems: { listing_id: number; quantity: number }[];
    try {
      orderItems = normalizeCheckoutItems(items);
    } catch (error: any) {
      Alert.alert('Review your cart', error?.message || 'Your cart contains an unavailable product.');
      return;
    }
    let network: Awaited<ReturnType<typeof NetInfo.fetch>>;
    try {
      network = await NetInfo.fetch();
    } catch {
      Alert.alert('Connection status unavailable', 'Check your internet connection before continuing. No order or payment was submitted.');
      return;
    }
    if (network.isConnected === false) {
      try {
        await enqueueMarketplaceOfflineIntent(orderItems);
        const status = await getMarketplaceOfflineIntentStatus();
        setOfflineIntentCount(status.pending);
        Alert.alert('Saved for later — not ordered', 'Your item list was saved on this device. No order was created, no payment was made, and no stock was reserved. Reconnect, review the live cart and enter your wallet PIN to place the order.');
      } catch (error: any) {
        Alert.alert('Could not save offline intent', error?.message || 'Please try again.');
      }
      return;
    }
    if (!pinSet) {
      Alert.alert('PIN required', 'Set your transfer PIN before paying.', [
        { text: 'Set PIN', onPress: () => router.push('/wallet-set-pin' as any) },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    if (shortfall > 0) {
      Alert.alert('Insufficient balance', 'Add ' + naira(shortfall) + ' to your wallet to continue.', [
        { text: 'Add money', onPress: () => router.push('/wallet' as any) },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    setPin('');
    setShowPay(true);
  };

  const confirmPay = async () => {
    if (paymentInFlight.current) return;
    if (!user) { Alert.alert('Sign in required', 'Sign in again before paying.'); return; }
    if (!phoneVerified || !verifiedPhone || phone.replace(/[^0-9]/g, '') !== verifiedPhone.replace(/[^0-9]/g, '')) {
      Alert.alert('Phone verification required', 'Verify your primary phone and use it as the delivery contact before paying.');
      setShowPay(false);
      return;
    }
    if (!/^[0-9]{4}$/.test(pin)) {
      Alert.alert('Invalid PIN', 'Enter your 4-digit PIN');
      return;
    }
    paymentInFlight.current = true;
    setPaying(true);
    try {
      const orderItems = normalizeCheckoutItems(items);
      const checkoutPayload = {
        items: orderItems,
        deliveryName: name.trim(),
        deliveryPhone: phone.trim(),
        deliveryAddress: address.trim(),
        deliveryMethod: method,
      };
      const idempotencyKey = await getMarketplaceCheckoutKey(user!.id, checkoutPayload);
      const result = await placeMarketplaceOrder(
        orderItems,
        checkoutPayload.deliveryName,
        checkoutPayload.deliveryPhone,
        checkoutPayload.deliveryAddress,
        method,
        pin,
        idempotencyKey,
      );
      // The server has confirmed payment. Local cleanup must never turn a paid
      // order into a misleading "payment failed" message.
      setPin('');
      setShowPay(false);
      setPaying(false);
      try { await clearMarketplaceCheckoutKey(user!.id, idempotencyKey); }
      catch (cleanupError: any) { console.warn('[marketplace] checkout key cleanup deferred:', cleanupError?.message || cleanupError); }
      try {
        await completeMarketplaceOfflineIntentsForItems(orderItems);
        setOfflineIntentCount((await getMarketplaceOfflineIntentStatus()).pending);
      } catch (cleanupError: any) {
        console.warn('[marketplace] offline intent cleanup deferred:', cleanupError?.message || cleanupError);
      }
      Alert.alert(
        'Payment successful',
        'Paid ' + naira(result.total) + ' from your wallet.\n\nFunds are held in escrow until you confirm delivery.',
        [{ text: 'View orders', onPress: () => router.replace('/marketplace-orders' as any) }],
      );
    } catch (e: any) {
      const network = await NetInfo.fetch().catch(() => ({ isConnected: null } as any));
      if (network.isConnected === false) {
        try {
          const orderItems = normalizeCheckoutItems(items);
          await enqueueMarketplaceOfflineIntent(orderItems);
          setOfflineIntentCount((await getMarketplaceOfflineIntentStatus()).pending);
          Alert.alert('Connection lost — payment not confirmed', 'Your order intent was saved locally. Do not assume payment succeeded. Reconnect, review your cart and retry with your wallet PIN. The server idempotency key is retained to protect against a response lost after a successful charge.');
          return;
        } catch (queueError: any) {
          Alert.alert('Connection lost', 'Payment outcome is not confirmed. Keep this checkout open and check your orders/wallet before attempting another payment. ' + (queueError?.message || ''));
          return;
        }
      }
      const messages: Record<string, string> = { INVALID_PIN: 'Incorrect wallet PIN. Check it and try again.', PIN_LOCKED: 'Your wallet PIN is temporarily locked after repeated failed attempts.', PIN_NOT_SET: 'Set your wallet PIN before paying.', INSUFFICIENT_BALANCE: 'Your wallet balance is no longer sufficient for this order.', WALLET_NOT_FOUND: 'Your wallet could not be found.' };
      Alert.alert('Payment failed', messages[e.code] || e.message || 'Try again');
    } finally {
      paymentInFlight.current = false;
      setPaying(false);
    }
  };

  if (busy) {
    return <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}><ActivityIndicator color={palette.neon} /></View>;
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Checkout</Text>
        {offlineIntentCount > 0 ? (
          <View style={{ padding: 12, borderRadius: 10, borderWidth: 1, borderColor: palette.warning, backgroundColor: 'rgba(255,179,0,0.08)', marginBottom: 12 }}>
            <Text style={{ color: palette.warning, fontSize: 12, fontWeight: '800' }}> {offlineIntentCount} offline order intent(s) awaiting your action</Text>
            <Text style={{ color: palette.textMuted, fontSize: 11, marginTop: 4 }}>These are not orders or payments. Stock is not reserved. Recheck the live cart before paying.</Text>
          </View>
        ) : null}

        <Text style={styles.section}>DELIVERY ADDRESS</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Full name" placeholderTextColor={palette.textDim} style={styles.input} />
        <TextInput value={phone} onChangeText={setPhone} editable={!phoneVerified} placeholder="Phone number" keyboardType="phone-pad" placeholderTextColor={palette.textDim} style={styles.input} />
        {!phoneVerified ? (
          <Pressable onPress={() => router.push('/(auth)/verify-phone' as any)} style={{ padding: 12, borderRadius: 10, borderWidth: 1, borderColor: palette.warning, marginBottom: 14 }}>
            <Text style={{ color: palette.warning, fontWeight: '800', fontSize: 12 }}>PHONE NOT VERIFIED · VERIFY BEFORE CHECKOUT</Text>
            <Text style={{ color: palette.textMuted, fontSize: 11, marginTop: 4 }}>Your account must have a verified primary phone number. This is checked again by the database when an order is created.</Text>
          </Pressable>
        ) : (
          <Text style={{ color: palette.neon, fontSize: 11, marginBottom: 14 }}>✓ Verified primary phone number</Text>
        )}
        <TextInput value={address} onChangeText={setAddress} placeholder="Delivery address" placeholderTextColor={palette.textDim} style={[styles.input, { height: 80, textAlignVertical: 'top' }]} multiline />

        <Text style={styles.section}>DELIVERY METHOD</Text>
        <Pressable onPress={() => setMethod('home')} style={[styles.optionRow, method === 'home' && styles.optionRowActive]}>
          <View style={[styles.radio, method === 'home' && styles.radioActive]} />
          <Text style={styles.optionTxt}>Home delivery</Text>
          <Text style={styles.optionPrice}>{naira(delivFee)}</Text>
        </Pressable>
        <Pressable onPress={() => setMethod('pickup')} style={[styles.optionRow, method === 'pickup' && styles.optionRowActive]}>
          <View style={[styles.radio, method === 'pickup' && styles.radioActive]} />
          <Text style={styles.optionTxt}>Pickup at seller</Text>
          <Text style={styles.optionPrice}>Free</Text>
        </Pressable>

        <Text style={styles.section}>WALLET</Text>
        <View style={styles.walletBox}>
          <View style={{ flex: 1 }}>
            <Text style={styles.walletLabel}>AVAILABLE BALANCE</Text>
            <Text style={styles.walletBal}>{naira(balance)}</Text>
          </View>
          {shortfall > 0 ? (
            <Pressable onPress={() => router.push('/wallet' as any)} style={styles.topupBtn}>
              <Text style={styles.topupTxt}>ADD MONEY</Text>
            </Pressable>
          ) : null}
        </View>
        {shortfall > 0 ? <Text style={styles.warnText}>You need {naira(shortfall)} more to complete this order.</Text> : null}
        {!pinSet ? (
          <Pressable onPress={() => router.push('/wallet-set-pin' as any)} style={styles.pinWarn}>
            <Text style={styles.pinWarnTxt}>SET YOUR PIN FIRST</Text>
          </Pressable>
        ) : null}

        <Text style={styles.section}>ORDER SUMMARY</Text>
        <View style={styles.summary}>
          <View style={styles.sumRow}><Text style={styles.sumLbl}>Subtotal ({items.length} items)</Text><Text style={styles.sumVal}>{naira(subtotal)}</Text></View>
          <View style={styles.sumRow}><Text style={styles.sumLbl}>Delivery</Text><Text style={styles.sumVal}>{naira(delivery)}</Text></View>
          <View style={styles.divider} />
          <View style={styles.sumRow}><Text style={styles.totalLbl}>Total</Text><Text style={styles.totalVal}>{naira(total)}</Text></View>
        </View>

        <View style={styles.escrow}>
          <Text style={styles.escrowTxt}>Funds held in escrow. Released to seller only after you confirm delivery.</Text>
        </View>

        <Pressable onPress={startPayment} disabled={paying || busy || !phoneVerified} style={[styles.cta, (paying || busy || !phoneVerified) && { opacity: 0.5 }]}>
          {paying ? <ActivityIndicator color={palette.obsidian} /> : <Text style={styles.ctaTxt}>PAY {naira(total)}</Text>}
        </Pressable>

        <View style={{ height: 80 }} />
      </ScrollView>

      <Modal visible={showPay} animationType="slide" transparent onRequestClose={() => setShowPay(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBg}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Confirm payment</Text>
            <Text style={styles.modalSub}>{naira(total)} from your wallet</Text>
            <View style={styles.modalRow}>
              <Text style={styles.modalLbl}>Balance after</Text>
              <Text style={styles.modalVal}>{naira(Math.max(0, balance - total))}</Text>
            </View>
            <Text style={styles.pinLbl}>ENTER 4-DIGIT PIN</Text>
            <TextInput
              value={pin}
              onChangeText={(v) => setPin(v.replace(/[^0-9]/g, '').slice(0, 4))}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
              placeholder="••••"
              placeholderTextColor="rgba(255,255,255,0.3)"
              style={styles.pinInput}
            />
            <Pressable
              onPress={confirmPay}
              disabled={paying || pin.length !== 4}
              style={[styles.payBtn, (paying || pin.length !== 4) && { opacity: 0.4 }]}
            >
              {paying ? <ActivityIndicator color="#000" /> : <Text style={styles.payTxt}>PAY {naira(total)}</Text>}
            </Pressable>
            <Pressable onPress={() => setShowPay(false)} style={styles.cancelLink}>
              <Text style={styles.cancelTxt}>Cancel</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 56 },
  back: { fontSize: 11, fontWeight: '700', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 30, fontWeight: '900', color: p.text, letterSpacing: -1, marginBottom: 16 },
  section: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginTop: 20, marginBottom: 10 },
  input: { borderWidth: 1.5, borderColor: p.border, backgroundColor: p.surface, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14, color: p.text, fontSize: 14, marginBottom: 10 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1.5, borderColor: p.border, marginBottom: 8 },
  optionRowActive: { borderColor: p.neon, backgroundColor: p.neonSoft },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: p.textMuted, alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: p.neon, backgroundColor: p.neon },
  optionTxt: { flex: 1, fontSize: 14, fontWeight: '700', color: p.text },
  optionPrice: { fontSize: 13, fontWeight: '800', color: p.neon },
  walletBox: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  walletLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted },
  walletBal: { fontSize: 22, fontWeight: '900', color: p.neon, marginTop: 4 },
  topupBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: p.neon },
  topupTxt: { fontSize: 11, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
  warnText: { fontSize: 12, color: p.warning, marginTop: 8, fontWeight: '700' },
  pinWarn: { marginTop: 8, padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,59,92,0.1)', borderWidth: 1, borderColor: 'rgba(255,59,92,0.3)', alignItems: 'center' },
  pinWarnTxt: { fontSize: 11, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1 },
  summary: { marginTop: 8, padding: 20, borderRadius: 16, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  sumLbl: { fontSize: 14, color: p.textMuted },
  sumVal: { fontSize: 14, color: p.text, fontWeight: '700' },
  divider: { height: 1, backgroundColor: p.border, marginVertical: 10 },
  totalLbl: { fontSize: 16, fontWeight: '800', color: p.text },
  totalVal: { fontSize: 20, fontWeight: '900', color: p.neon },
  escrow: { marginTop: 16, padding: 14, borderRadius: 12, backgroundColor: p.neonSoft, borderWidth: 1, borderColor: p.border },
  escrowTxt: { fontSize: 12, color: p.neon, lineHeight: 18 },
  cta: { marginTop: 20, paddingVertical: 18, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center' },
  ctaTxt: { fontSize: 13, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: p.obsidian, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40 },
  modalTitle: { fontSize: 22, fontWeight: '900', color: p.text, letterSpacing: -0.5 },
  modalSub: { fontSize: 13, color: p.textMuted, marginTop: 4, marginBottom: 16 },
  modalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  modalLbl: { fontSize: 13, color: p.textMuted },
  modalVal: { fontSize: 14, fontWeight: '800', color: p.text },
  pinLbl: { fontSize: 10, fontWeight: '900', letterSpacing: 1.8, color: p.textMuted, marginTop: 20, marginBottom: 8 },
  pinInput: { backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 16, color: '#fff', fontSize: 24, letterSpacing: 12, textAlign: 'center', fontWeight: '900' },
  payBtn: { marginTop: 20, padding: 18, borderRadius: 14, backgroundColor: '#00ff88', alignItems: 'center' },
  payTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1.5 },
  cancelLink: { marginTop: 12, padding: 12, alignItems: 'center' },
  cancelTxt: { fontSize: 13, color: 'rgba(255,255,255,0.5)' },
});
