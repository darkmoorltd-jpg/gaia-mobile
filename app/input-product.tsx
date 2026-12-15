import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Image, Alert, ActivityIndicator, Modal, Linking } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

export default function InputProduct() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(true);
  const [qty, setQty] = useState('1');
  const [showBuy, setShowBuy] = useState(false);
  const [address, setAddress] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [paying, setPaying] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setBusy(true);
    try {
      const { data: res, error } = await supabase.rpc('input_get_product', { p_product_id: id });
      if (error) throw error;
      setData(res);
    } catch (e: any) {
      Alert.alert('Could not load product', e.message);
    } finally { setBusy(false); }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const startCheckout = async () => {
    if (!user) { Alert.alert('Sign in required'); return; }
    if (!data) return;
    const q = parseFloat(qty);
    if (!Number.isFinite(q) || q <= 0) return Alert.alert('Invalid quantity');
    if (q > Number(data.product.stock_quantity)) return Alert.alert('Insufficient stock');
    if (!address.trim()) return Alert.alert('Delivery address required');
    if (!name.trim()) return Alert.alert('Your name is required');
    if (phone.replace(/\D/g,'').length < 10) return Alert.alert('Valid phone required');

    setPaying(true);
    try {
      const { data: charge, error } = await supabase.functions.invoke('charge-input-order', {
        body: {
          product_id: data.product.id, quantity: q,
          delivery_address: address.trim(),
          buyer_name: name.trim(), buyer_phone: phone.trim(),
          buyer_notes: notes.trim() || null,
        },
      });
      if (error) throw error;
      if (!charge?.ok) throw new Error(charge?.error || 'Payment init failed');

      const r = await WebBrowser.openAuthSessionAsync(charge.authorization_url, 'gaia://input-orders');
      if (r.type === 'success') {
        // Poll for webhook to mark paid
        let paid = false;
        for (let i = 0; i < 15; i++) {
          await new Promise(res => setTimeout(res, 1000));
          const { data: ord } = await supabase.from('input_orders')
            .select('status, payment_status').eq('id', charge.order_id).maybeSingle();
          if (ord?.payment_status === 'paid') { paid = true; break; }
        }
        if (paid) {
          Alert.alert('Order placed', 'Provider has been notified. Track delivery in My Orders.', [
            { text: 'View orders', onPress: () => router.replace('/input-orders' as any) },
          ]);
        } else {
          Alert.alert('Payment processing', 'Open My Orders in 30 seconds to see confirmation.');
        }
      }
    } catch (e: any) {
      Alert.alert('Checkout failed', e.message);
    } finally { setPaying(false); }
  };

  if (busy) return <View style={styles.center}><ActivityIndicator color="#b388ff" size="large" /></View>;
  if (!data) return <View style={styles.center}><Text style={{ color: '#ff3b5c', fontWeight: '900' }}>Not available</Text></View>;

  const p = data.product; const prov = data.provider;
  const img = (p.images && p.images[0]) || 'https://images.unsplash.com/photo-1595246140625-573b715d11dc?w=800';

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Image source={{ uri: img }} style={styles.hero} />

        <Text style={styles.title}>{p.title}</Text>
        <Text style={styles.category}>{String(p.category || '').toUpperCase()}</Text>
        <Text style={styles.price}>₦{Number(p.price).toLocaleString()} <Text style={styles.unit}>/ {p.unit}</Text></Text>
        <Text style={styles.stock}>In stock: {p.stock_quantity} {p.unit}</Text>

        {prov.nafdac_verified || prov.nasc_verified ? (
          <View style={styles.regBadges}>
            {prov.nafdac_verified ? (
              <View style={styles.regBadge}>
                <Text style={styles.regBadgeTxt}>✅ NAFDAC VERIFIED</Text>
              </View>
            ) : null}
            {prov.nasc_verified ? (
              <View style={styles.regBadge}>
                <Text style={styles.regBadgeTxt}>✅ NASC VERIFIED</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <Text style={styles.sectionLbl}>PROVIDER</Text>
        <View style={styles.card}>
          <Text style={styles.provName}>{prov.business_name}</Text>
          <Text style={styles.meta}>📍 {[prov.city, prov.lga, prov.state].filter(Boolean).join(', ')}</Text>
          {prov.nafdac_reg_number ? <Text style={styles.meta}>NAFDAC: {prov.nafdac_reg_number}</Text> : null}
          {prov.nasc_reg_number ? <Text style={styles.meta}>NASC: {prov.nasc_reg_number}</Text> : null}
          <Pressable onPress={() => Linking.openURL(`tel:${prov.phone}`)} style={styles.callBtn}>
            <Text style={styles.callBtnTxt}>📞 CALL PROVIDER</Text>
          </Pressable>
        </View>

        <Text style={styles.sectionLbl}>DESCRIPTION</Text>
        <Text style={styles.body}>{p.description || 'No description provided.'}</Text>

        {data.reviews && data.reviews.length > 0 ? (
          <>
            <Text style={styles.sectionLbl}>REVIEWS ({data.reviews.length})</Text>
            <Text style={styles.rating}>⭐ {Number(data.rating_avg).toFixed(1)} ({data.rating_count} reviews)</Text>
            {data.reviews.slice(0, 5).map((r: any, i: number) => (
              <View key={i} style={styles.reviewRow}>
                <Text style={styles.reviewName}>{r.buyer_name || 'Buyer'}</Text>
                <Text style={styles.reviewStars}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</Text>
                {r.comment ? <Text style={styles.reviewBody}>{r.comment}</Text> : null}
              </View>
            ))}
          </>
        ) : null}

        <View style={{ height: 100 }} />
      </ScrollView>

      <View style={styles.footer}>
        <Pressable onPress={() => setShowBuy(true)} style={styles.buyBtn}>
          <Text style={styles.buyBtnTxt}>BUY NOW</Text>
        </Pressable>
      </View>

      <Modal visible={showBuy} animationType="slide" transparent onRequestClose={() => setShowBuy(false)}>
        <View style={styles.modalBg}>
          <ScrollView style={styles.modalCard}>
            <Text style={styles.modalTitle}>Order {p.title}</Text>
            <Text style={styles.label}>QUANTITY ({p.unit})</Text>
            <TextInput value={qty} onChangeText={setQty} keyboardType="numeric" style={styles.input} placeholderTextColor="#666" />
            <Text style={styles.label}>DELIVERY ADDRESS</Text>
            <TextInput value={address} onChangeText={setAddress} multiline style={[styles.input, { minHeight: 60 }]} placeholderTextColor="#666" />
            <Text style={styles.label}>YOUR NAME</Text>
            <TextInput value={name} onChangeText={setName} style={styles.input} placeholderTextColor="#666" />
            <Text style={styles.label}>PHONE</Text>
            <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.input} placeholderTextColor="#666" />
            <Text style={styles.label}>NOTES</Text>
            <TextInput value={notes} onChangeText={setNotes} multiline style={[styles.input, { minHeight: 60 }]} placeholderTextColor="#666" />

            {qty && !isNaN(parseFloat(qty)) ? (
              <View style={styles.totalBox}>
                <Text style={styles.totalLbl}>TOTAL</Text>
                <Text style={styles.totalVal}>₦{(Number(p.price) * parseFloat(qty || '0')).toLocaleString()}</Text>
                <Text style={styles.totalSub}>Paid via Paystack · held until delivery confirmed</Text>
              </View>
            ) : null}

            <Pressable onPress={startCheckout} disabled={paying} style={[styles.buyBtn, { marginTop: 16 }, paying && { opacity: 0.5 }]}>
              {paying ? <ActivityIndicator color="#000" /> : <Text style={styles.buyBtnTxt}>PAY WITH PAYSTACK</Text>}
            </Pressable>
            <Pressable onPress={() => setShowBuy(false)} style={{ marginTop: 12, alignItems: 'center', padding: 12 }}>
              <Text style={{ color: '#888' }}>Cancel</Text>
            </Pressable>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 80 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  hero: { width: '100%', height: 240, borderRadius: 16, backgroundColor: p.surface, marginBottom: 16 },
  title: { fontSize: 22, fontWeight: '900', color: p.text },
  category: { fontSize: 10, color: '#b388ff', letterSpacing: 1.5, fontWeight: '900', marginTop: 6 },
  price: { fontSize: 30, fontWeight: '900', color: '#b388ff', marginTop: 8 },
  unit: { fontSize: 13, color: p.textMuted, fontWeight: '500' },
  stock: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  regBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  regBadge: { backgroundColor: 'rgba(0,255,136,0.15)', borderWidth: 1, borderColor: '#00ff88', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  regBadgeTxt: { fontSize: 10, fontWeight: '900', color: '#00ff88', letterSpacing: 1 },
  sectionLbl: { fontSize: 11, fontWeight: '900', color: p.textMuted, letterSpacing: 2, marginTop: 24, marginBottom: 8 },
  card: { backgroundColor: p.surface, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: p.border },
  provName: { fontSize: 16, fontWeight: '900', color: p.text },
  meta: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  callBtn: { marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: 'rgba(179,136,255,0.15)', borderWidth: 1, borderColor: '#b388ff', alignItems: 'center' },
  callBtnTxt: { fontSize: 12, fontWeight: '900', color: '#b388ff', letterSpacing: 1 },
  body: { fontSize: 13, color: p.text, lineHeight: 20 },
  rating: { fontSize: 14, fontWeight: '900', color: '#ffd700', marginBottom: 8 },
  reviewRow: { padding: 12, backgroundColor: p.surface, borderRadius: 10, borderWidth: 1, borderColor: p.border, marginBottom: 6 },
  reviewName: { fontSize: 13, fontWeight: '900', color: p.text },
  reviewStars: { fontSize: 14, color: '#ffd700', marginTop: 4 },
  reviewBody: { fontSize: 12, color: p.textMuted, marginTop: 6 },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 20, backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border },
  buyBtn: { backgroundColor: '#b388ff', padding: 18, borderRadius: 14, alignItems: 'center' },
  buyBtnTxt: { fontSize: 14, fontWeight: '900', color: '#000', letterSpacing: 1 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: p.abyss, padding: 24, borderRadius: 16, maxHeight: '90%' },
  modalTitle: { fontSize: 20, fontWeight: '900', color: p.text, marginBottom: 12 },
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, marginTop: 12, marginBottom: 6, letterSpacing: 1 },
  input: { padding: 14, borderRadius: 10, backgroundColor: p.surface, color: p.text, borderWidth: 1, borderColor: p.border, fontSize: 14 },
  totalBox: { marginTop: 16, padding: 16, backgroundColor: 'rgba(179,136,255,0.08)', borderRadius: 12, alignItems: 'center' },
  totalLbl: { fontSize: 10, fontWeight: '900', color: '#b388ff', letterSpacing: 1 },
  totalVal: { fontSize: 28, fontWeight: '900', color: p.text, marginTop: 4 },
  totalSub: { fontSize: 10, color: p.textMuted, marginTop: 4 },
});
