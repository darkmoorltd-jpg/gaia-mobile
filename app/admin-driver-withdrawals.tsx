import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, RefreshControl, Modal, Alert } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from 'src/theme';
import { supabase } from 'src/api/supabase';

type Decision = 'approved' | 'rejected' | 'completed';
type Filter = 'pending' | 'approved' | 'completed' | 'rejected' | 'all';

export default function AdminDriverWithdrawals() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [filter, setFilter] = useState<Filter>('pending');
  const [rows, setRows] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [decision, setDecision] = useState<Decision>('approved');
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('gaia_admin_list_driver_withdrawals', { p_status: filter });
    if (error) { Alert.alert('Could not load withdrawals', error.message); setRows([]); }
    else setRows(Array.isArray(data) ? data : []);
    setBusy(false); setRefreshing(false);
  }, [filter]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openReview = (row: any, next: Decision) => {
    setSelected(row); setDecision(next); setReason(''); setReference('');
  };
  const submitReview = async () => {
    if (!selected) return;
    if (reason.trim().length < 10) return Alert.alert('Rationale required', 'Enter at least 10 characters.');
    if (decision === 'completed' && reference.trim().length < 8) return Alert.alert('Transfer reference required', 'Enter the bank transfer reference after confirming the transfer externally.');
    setBusy(true);
    try {
      const { error } = await supabase.rpc('gaia_admin_review_driver_withdrawal', {
        p_withdrawal_id: selected.id, p_decision: decision, p_reason: reason.trim(),
        p_paystack_ref: decision === 'completed' ? reference.trim() : null,
      });
      if (error) throw error;
      setSelected(null); await load();
      Alert.alert('Withdrawal updated', decision === 'completed'
        ? 'Settlement reference recorded and wallet ledger debited.'
        : 'Withdrawal status and audit trail updated.');
    } catch (e: any) { Alert.alert('Review failed', e?.message || 'The request was not changed.'); }
    finally { setBusy(false); }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Driver Withdrawals</Text>
        <Text style={styles.sub}>Admin authorization · ledger settlement · immutable audit</Text>
      </View>
      <View style={styles.filters}>
        {(['pending','approved','completed','rejected','all'] as Filter[]).map(x => (
          <Pressable key={x} onPress={() => setFilter(x)} style={[styles.filter, filter === x && styles.filterActive]}>
            <Text style={[styles.filterText, filter === x && { color: '#000' }]}>{x.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={palette.neon} />}>
        {busy && rows.length === 0 ? <ActivityIndicator color={palette.neon} /> : null}
        {!busy && rows.length === 0 ? <Text style={styles.empty}>No withdrawal requests in this queue.</Text> : null}
        {rows.map(row => (
          <View key={row.id} style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.amount}>₦{Number(row.amount_naira || 0).toLocaleString('en-NG')}</Text>
              <Text style={[styles.status, { color: row.status === 'completed' ? palette.neon : row.status === 'rejected' ? '#ff3b5c' : '#ffb300' }]}>{String(row.status).toUpperCase()}</Text>
            </View>
            <Text style={styles.name}>{row.driver_name || row.driver_id}</Text>
            <Text style={styles.meta}>{row.bank_name || 'Bank not supplied'} · {row.bank_account_number || '—'}</Text>
            <Text style={styles.meta}>{row.bank_account_name || 'Account name missing'}</Text>
            <Text style={styles.meta}>Requested: {row.created_at ? new Date(row.created_at).toLocaleString() : '—'}</Text>
            {row.paystack_ref ? <Text style={styles.meta}>Transfer reference: {row.paystack_ref}</Text> : null}
            {row.admin_notes ? <Text style={styles.note}>Admin: {row.admin_notes}</Text> : null}
            {row.status === 'pending' ? (
              <View style={styles.actions}>
                <Pressable onPress={() => openReview(row, 'approved')} style={[styles.action, styles.approve]}><Text style={styles.actionText}>APPROVE</Text></Pressable>
                <Pressable onPress={() => openReview(row, 'rejected')} style={[styles.action, styles.reject]}><Text style={styles.actionText}>REJECT</Text></Pressable>
              </View>
            ) : null}
            {row.status === 'approved' ? (
              <Pressable onPress={() => openReview(row, 'completed')} style={[styles.action, styles.approve, { marginTop: 12 }]}><Text style={styles.actionText}>RECORD COMPLETED BANK TRANSFER</Text></Pressable>
            ) : null}
            {Array.isArray(row.audit) && row.audit.length ? (
              <Text style={styles.audit}>{row.audit.map((a: any) => a.action + ' · ' + new Date(a.created_at).toLocaleString()).join('\n')}</Text>
            ) : null}
          </View>
        ))}
      </ScrollView>
      <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => setSelected(null)}>
        <View style={styles.modalBg}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>{decision === 'completed' ? 'Confirm bank transfer' : decision === 'approved' ? 'Approve withdrawal' : 'Reject withdrawal'}</Text>
            <Text style={styles.meta}>₦{Number(selected?.amount_naira || 0).toLocaleString('en-NG')} · {selected?.bank_name} · {selected?.bank_account_number}</Text>
            {decision === 'completed' ? <Text style={styles.warning}>Only continue after the bank transfer has actually succeeded. This action records the reference and debits the driver's wallet ledger. It does not send money itself.</Text> : null}
            {decision === 'completed' ? <TextInput value={reference} onChangeText={setReference} placeholder="Bank transfer reference" placeholderTextColor={palette.textMuted} style={styles.input} autoCapitalize="none" /> : null}
            <TextInput value={reason} onChangeText={setReason} placeholder="Audit rationale (minimum 10 characters)" placeholderTextColor={palette.textMuted} style={[styles.input, { minHeight: 90 }]} multiline />
            <Pressable onPress={submitReview} disabled={busy} style={[styles.submit, busy && { opacity: 0.5 }]}>{busy ? <ActivityIndicator color="#000" /> : <Text style={styles.submitText}>CONFIRM</Text>}</Pressable>
            <Pressable onPress={() => setSelected(null)} style={styles.cancel}><Text style={styles.cancelText}>CANCEL</Text></Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 27, fontWeight: '900', color: p.text },
  sub: { fontSize: 11, color: p.textMuted, marginTop: 4 },
  filters: { flexDirection: 'row', paddingHorizontal: 16, gap: 5, marginBottom: 10 },
  filter: { flex: 1, borderRadius: 7, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, paddingVertical: 8, alignItems: 'center' },
  filterActive: { backgroundColor: p.neon, borderColor: p.neon },
  filterText: { color: p.textMuted, fontSize: 8, fontWeight: '900' },
  scroll: { padding: 18, paddingBottom: 70 },
  empty: { color: p.textMuted, textAlign: 'center', marginTop: 40 },
  card: { backgroundColor: p.surface, borderColor: p.border, borderWidth: 1, borderRadius: 14, padding: 15, marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  amount: { color: p.text, fontSize: 21, fontWeight: '900' },
  status: { fontSize: 10, fontWeight: '900' },
  name: { color: p.text, fontSize: 14, fontWeight: '800', marginTop: 8 },
  meta: { color: p.textMuted, fontSize: 11, marginTop: 4 },
  note: { color: '#ffb300', fontSize: 11, marginTop: 6 },
  audit: { color: p.textMuted, fontSize: 9, marginTop: 10, lineHeight: 14 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  action: { flex: 1, paddingVertical: 11, borderRadius: 8, alignItems: 'center', borderWidth: 1 },
  approve: { backgroundColor: p.neon, borderColor: p.neon },
  reject: { backgroundColor: '#ff3b5c', borderColor: '#ff3b5c' },
  actionText: { color: '#000', fontSize: 10, fontWeight: '900' },
  modalBg: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.85)' },
  modal: { backgroundColor: p.abyss, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 22, gap: 12 },
  modalTitle: { color: p.text, fontSize: 22, fontWeight: '900' },
  warning: { color: '#ffb300', fontSize: 11, lineHeight: 16 },
  input: { color: p.text, backgroundColor: p.surface, borderColor: p.border, borderWidth: 1, borderRadius: 10, padding: 13, fontSize: 13 },
  submit: { backgroundColor: p.neon, borderRadius: 10, padding: 15, alignItems: 'center' },
  submitText: { color: '#000', fontWeight: '900', fontSize: 12 },
  cancel: { alignItems: 'center', padding: 10 },
  cancelText: { color: p.textMuted, fontSize: 11, fontWeight: '800' },
});
