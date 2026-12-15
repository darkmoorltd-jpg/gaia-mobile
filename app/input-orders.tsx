import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert, TextInput, Modal, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

export default function InputOrders() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);
  const [orders, setOrders] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [disputeModal, setDisputeModal] = useState<any>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeDesc, setDisputeDesc] = useState('');
  const [disputeBusy, setDisputeBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    const { data } = await supabase.from('input_orders')
      .select('*, input_products(name, unit, images, price_ngn)')
      .eq('buyer_id', user.id)
      .order('created_at', { ascending: false });
    setOrders(data || []);
    setBusy(false);
  }, [user]);

  const refresh = useCallback(async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const confirmReceipt = (o: any) => {
    const payout = Number(o.provider_payout || Number(o.total_ngn) * 0.95).toLocaleString();
    Alert.alert('Confirm receipt?', `Release ₦${payout} to provider?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'CONFIRM', onPress: async () => {
        try {
          const { error } = await supabase.rpc('input_buyer_confirm_receipt', { p_order_id: o.id });
          if (error) throw error;
          Alert.alert('Confirmed', 'Provider credited.');
          await load();
        } catch (e: any) { Alert.alert('Failed', e.message); }
      }},
    ]);
  };

  const submitDispute = async () => {
    if (!disputeModal || disputeReason.trim().length < 3) return Alert.alert('Reason required');
    setDisputeBusy(true);
    try {
      const { error } = await supabase.rpc('input_order_dispute', {
        p_order_id: disputeModal.id,
        p_reason: disputeReason.trim(),
        p_description: disputeDesc.trim(),
        p_evidence_paths: [],
      });
      if (error) throw error;
      setDisputeModal(null); setDisputeReason(''); setDisputeDesc('');
      Alert.alert('Dispute filed');
      await load();
    } catch (e: any) { Alert.alert('Failed', e.message); }
    finally { setDisputeBusy(false); }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#b388ff" />}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>My Input Orders</Text>

        {busy && orders.length === 0 ? <ActivityIndicator color="#b388ff" style={{ marginTop: 40 }} /> : null}
        {!busy && orders.length === 0 ? <Text style={styles.empty}>No orders yet.</Text> : null}

        {orders.map(o => {
          const statusColor =
            o.status === 'completed' ? '#00ff88' :
            o.status === 'disputed' ? '#ff3b5c' :
            o.status === 'delivered' ? '#3b82f6' :
            o.status === 'shipped' ? '#ffb300' :
            o.status === 'paid' || o.status === 'confirmed' ? '#b388ff' : '#888';
          return (
            <View key={o.id} style={styles.card}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={styles.orderRef}>{o.order_ref || o.id.slice(0, 8)}</Text>
                <Text style={[styles.status, { color: statusColor }]}>{String(o.status || 'pending').toUpperCase()}</Text>
              </View>
              <Text style={styles.prodName}>{o.input_products?.name || 'Product'} × {o.quantity} {o.input_products?.unit || ''}</Text>
              <Text style={styles.meta}>Total: ₦{Number(o.total_ngn).toLocaleString()}</Text>
              <Text style={styles.meta}>Address: {o.delivery_address}</Text>
              {o.tracking_number ? <Text style={styles.meta}>Tracking: {o.tracking_number}</Text> : null}
              <Text style={styles.time}>{new Date(o.created_at).toLocaleString()}</Text>

              {o.status === 'delivered' ? (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <Pressable onPress={() => { setDisputeModal(o); setDisputeReason(''); setDisputeDesc(''); }}
                    style={[styles.btn, { borderColor: '#ff3b5c', backgroundColor: 'transparent', borderWidth: 1.5 }]}>
                    <Text style={[styles.btnText, { color: '#ff3b5c' }]}>DISPUTE</Text>
                  </Pressable>
                  <Pressable onPress={() => confirmReceipt(o)} style={[styles.btn, { backgroundColor: '#00ff88', flex: 1 }]}>
                    <Text style={[styles.btnText, { color: '#000' }]}>CONFIRM RECEIPT</Text>
                  </Pressable>
                </View>
              ) : null}

              {o.status === 'pending' && o.payment_status === 'pending' ? (
                <Text style={styles.hint}>Waiting for payment confirmation…</Text>
              ) : null}
            </View>
          );
        })}
        <View style={{ height: 60 }} />
      </ScrollView>

      <Modal visible={!!disputeModal} transparent animationType="slide" onRequestClose={() => setDisputeModal(null)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>File Dispute</Text>
            <Text style={styles.label}>REASON *</Text>
            <TextInput value={disputeReason} onChangeText={setDisputeReason}
              placeholder="Damaged, expired, wrong product..." placeholderTextColor={palette.textDim}
              style={styles.input} />
            <Text style={styles.label}>DESCRIPTION</Text>
            <TextInput value={disputeDesc} onChangeText={setDisputeDesc} multiline
              placeholderTextColor={palette.textDim}
              style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]} />
            <Pressable onPress={submitDispute} disabled={disputeBusy}
              style={[styles.btn, { backgroundColor: '#ff3b5c', marginTop: 16 }]}>
              {disputeBusy ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: '#fff' }]}>SUBMIT DISPUTE</Text>}
            </Pressable>
            <Pressable onPress={() => setDisputeModal(null)} style={{ marginTop: 12, alignItems: 'center', padding: 12 }}>
              <Text style={{ color: palette.textMuted }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 60 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text, marginBottom: 16 },
  empty: { fontSize: 13, color: p.textMuted, textAlign: 'center', marginTop: 40, fontStyle: 'italic' },
  card: { backgroundColor: p.surface, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: p.border, marginBottom: 10 },
  orderRef: { fontSize: 13, fontWeight: '900', color: p.text, fontFamily: 'monospace' },
  status: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  prodName: { fontSize: 14, color: p.text, marginTop: 8, fontWeight: '700' },
  meta: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  time: { fontSize: 10, color: p.textDim, marginTop: 6 },
  hint: { fontSize: 12, color: '#ffb300', fontStyle: 'italic', marginTop: 8 },
  btn: { padding: 12, borderRadius: 10, alignItems: 'center', flex: 0.5 },
  btnText: { fontSize: 12, fontWeight: '900', letterSpacing: 1, color: '#000' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: p.abyss, padding: 24, borderRadius: 16 },
  modalTitle: { fontSize: 20, fontWeight: '900', color: p.text, marginBottom: 12 },
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, marginTop: 12, marginBottom: 6, letterSpacing: 1 },
  input: { padding: 14, borderRadius: 10, backgroundColor: p.surface, color: p.text, borderWidth: 1, borderColor: p.border, fontSize: 14 },
});
