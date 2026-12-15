import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  RefreshControl, Alert, Modal, Image, Linking, TextInput,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

const ADMIN_EMAIL = 'darkmoorltd@gmail.com';
const fmt = (s?: string) => s ? new Date(s).toLocaleString() : '—';

type Tab = 'pending' | 'approved' | 'rejected' | 'all';

const NAFDAC_CATS = ['pesticides', 'herbicides', 'vet_drugs', 'feed'];

export default function AdminInputs() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const user = useAuth((s: any) => s.user);
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;

  const [tab, setTab] = useState<Tab>('pending');
  const [products, setProducts] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [ref, setRef] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [acting, setActing] = useState(false);

  const [rejectModal, setRejectModal] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true);
    const { data } = await supabase.rpc('admin_list_input_products', { p_status: tab });
    setProducts(Array.isArray(data) ? data : []);
    setBusy(false);
    setRef(false);
  }, [isAdmin, tab]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const approve = async (p: any) => {
    setActing(true);
    const { error } = await supabase.rpc('admin_approve_input_product', { p_product_id: p.id });
    setActing(false);
    if (error) { Alert.alert('Cannot approve', error.message); return; }
    Alert.alert('Approved', p.title + ' is now live.');
    setSelected(null);
    load();
  };

  const confirmReject = async () => {
    if (!rejectModal) return;
    if (rejectReason.trim().length < 3) { Alert.alert('Reason required'); return; }
    setActing(true);
    const { error } = await supabase.rpc('admin_reject_input_product', {
      p_product_id: rejectModal.id, p_reason: rejectReason.trim(),
    });
    setActing(false);
    if (error) { Alert.alert('Failed', error.message); return; }
    Alert.alert('Rejected', rejectModal.title + ' was rejected.');
    setRejectModal(null); setSelected(null);
    load();
  };

  if (!isAdmin) return <View style={styles.blocked}><Text style={styles.blockedText}>Access denied</Text></View>;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={ref} onRefresh={() => { setRef(true); load(); }} tintColor="#b388ff" />}
      >
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Input Products</Text>
        <Text style={styles.sub}>{products.length} product(s)</Text>

        <View style={styles.tabBar}>
          {(['pending','approved','rejected','all'] as Tab[]).map(t => (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[styles.tabBtn, tab === t && styles.tabBtnOn]}
            >
              <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>{t.toUpperCase()}</Text>
            </Pressable>
          ))}
        </View>

        {busy && products.length === 0 ? <ActivityIndicator color="#b388ff" /> : null}
        {!busy && products.length === 0 ? (
          <View style={styles.empty}><Text style={styles.emptyText}>No {tab} products.</Text></View>
        ) : null}

        {products.map(p => {
          const statusColor =
            p.approval_status === 'approved' ? '#00ff88' :
            p.approval_status === 'rejected' ? '#ff3b5c' : '#ffb300';
          const needsNafdac = NAFDAC_CATS.includes(p.category);
          const needsNasc = p.category === 'seeds';
          const hasNafdac = !!p.provider_nafdac_ok;
          const hasNasc = !!p.provider_nasc_ok;
          const regOk = (!needsNafdac || hasNafdac) && (!needsNasc || hasNasc);

          return (
            <Pressable key={p.id} onPress={() => setSelected(p)} style={styles.card}>
              {(p.images && p.images[0]) ? (
                <Image source={{ uri: p.images[0] }} style={styles.thumb} />
              ) : (
                <View style={styles.thumbFallback}>
                  <Text style={{ fontSize: 24 }}>📦</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={2}>{p.title}</Text>
                <Text style={styles.meta} numberOfLines={1}>🏢 {p.provider_name || '—'}</Text>
                <Text style={styles.meta}>₦{Number(p.price).toLocaleString()} / {p.unit} · {Number(p.stock_quantity).toFixed(0)} in stock</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  <View style={[styles.chip, { borderColor: statusColor }]}>
                    <Text style={[styles.chipText, { color: statusColor }]}>
                      {String(p.approval_status || 'pending').toUpperCase()}
                    </Text>
                  </View>
                  {needsNafdac ? (
                    <View style={[styles.chip, { borderColor: hasNafdac ? '#00ff88' : '#ff3b5c' }]}>
                      <Text style={[styles.chipText, { color: hasNafdac ? '#00ff88' : '#ff3b5c' }]}>
                        NAFDAC {hasNafdac ? '✓' : '✗'}
                      </Text>
                    </View>
                  ) : null}
                  {needsNasc ? (
                    <View style={[styles.chip, { borderColor: hasNasc ? '#00ff88' : '#ff3b5c' }]}>
                      <Text style={[styles.chipText, { color: hasNasc ? '#00ff88' : '#ff3b5c' }]}>
                        NASC {hasNasc ? '✓' : '✗'}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          );
        })}

        <View style={{ height: 80 }} />
      </ScrollView>

      {/* Product detail modal */}
      <Modal visible={!!selected} animationType="slide" transparent onRequestClose={() => setSelected(null)}>
        <View style={styles.modalBg}>
          <View style={styles.modalSheet}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Pressable onPress={() => setSelected(null)}><Text style={styles.back}>CLOSE</Text></Pressable>
              <Text style={styles.title} numberOfLines={2}>{selected?.title}</Text>
              <Text style={styles.sub}>{selected?.category}</Text>

              {selected?.images && selected.images.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
                  {selected.images.map((img: string, i: number) => (
                    <Pressable key={i} onPress={() => Linking.openURL(img)}>
                      <Image source={{ uri: img }} style={styles.docImage} />
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}

              <Text style={styles.sectionLabel}>PRODUCT</Text>
              <Text style={styles.kv}><Text style={styles.k}>Title: </Text>{selected?.title || '—'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>Category: </Text>{selected?.category || '—'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>Price: </Text>₦{Number(selected?.price || 0).toLocaleString()}/{selected?.unit}</Text>
              <Text style={styles.kv}><Text style={styles.k}>Stock: </Text>{Number(selected?.stock_quantity || 0).toFixed(0)} {selected?.unit}</Text>
              <Text style={styles.kv}><Text style={styles.k}>Description: </Text>{selected?.description || '—'}</Text>

              <Text style={styles.sectionLabel}>PROVIDER</Text>
              <Text style={styles.kv}><Text style={styles.k}>Name: </Text>{selected?.provider_name || '—'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>State: </Text>{selected?.provider_state || '—'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>NAFDAC: </Text>{selected?.provider_nafdac || '—'} {selected?.provider_nafdac_ok ? '✅' : '❌'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>NASC: </Text>{selected?.provider_nasc || '—'} {selected?.provider_nasc_ok ? '✅' : '❌'}</Text>

              {selected?.approval_status === 'pending' ? (
                <>
                  <Text style={styles.sectionLabel}>DECISION</Text>
                  <Pressable
                    disabled={acting}
                    onPress={() => approve(selected)}
                    style={[styles.approveBtn, acting && { opacity: 0.5 }]}
                  >
                    <Text style={styles.approveTxt}>✅ APPROVE PRODUCT</Text>
                  </Pressable>
                  <Pressable
                    disabled={acting}
                    onPress={() => { setRejectModal(selected); setRejectReason(''); }}
                    style={[styles.rejectBtn, acting && { opacity: 0.5 }]}
                  >
                    <Text style={styles.rejectTxt}>❌ REJECT PRODUCT</Text>
                  </Pressable>
                </>
              ) : null}

              <View style={{ height: 60 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Reject modal (works on Android) */}
      <Modal visible={!!rejectModal} animationType="slide" transparent onRequestClose={() => setRejectModal(null)}>
        <View style={styles.modalBg}>
          <View style={styles.rejectModal}>
            <Text style={styles.title}>Reject {rejectModal?.title}?</Text>
            <Text style={styles.sub}>Provider will see this reason.</Text>

            <Text style={styles.fieldLabel}>REASON *</Text>
            <TextInput
              value={rejectReason}
              onChangeText={setRejectReason}
              multiline
              placeholder="e.g., Product image doesn't match title"
              placeholderTextColor={palette.textDim}
              style={styles.rejectInput}
            />

            <Pressable
              onPress={confirmReject}
              disabled={acting || rejectReason.trim().length < 3}
              style={[
                styles.approveBtn,
                { backgroundColor: '#ff3b5c', marginTop: 20 },
                (acting || rejectReason.trim().length < 3) && { opacity: 0.5 },
              ]}
            >
              {acting ? <ActivityIndicator color="#fff" /> : (
                <Text style={[styles.approveTxt, { color: '#fff' }]}>CONFIRM REJECT</Text>
              )}
            </Pressable>
            <Pressable
              onPress={() => setRejectModal(null)}
              style={{ marginTop: 16, alignItems: 'center', padding: 12 }}
            >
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
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 80 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 16 },
  tabBar: { flexDirection: 'row', gap: 4, marginBottom: 16, backgroundColor: p.surface, borderRadius: 10, padding: 4, borderWidth: 1, borderColor: p.border },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 6, alignItems: 'center' },
  tabBtnOn: { backgroundColor: 'rgba(179,136,255,0.15)' },
  tabText: { fontSize: 10, fontWeight: '800', color: p.textDim, letterSpacing: 0.5 },
  tabTextOn: { color: '#b388ff' },
  empty: { padding: 24, borderRadius: 14, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  emptyText: { fontSize: 12, color: p.textMuted },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  thumb: { width: 70, height: 70, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.2)' },
  thumbFallback: { width: 70, height: 70, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 14, fontWeight: '800', color: p.text },
  meta: { fontSize: 11, color: p.textMuted, marginTop: 3 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: p.border },
  chipText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  chevron: { fontSize: 22, color: p.textDim },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: p.abyss, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '94%' },
  rejectModal: { backgroundColor: p.abyss, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, marginHorizontal: 8 },
  sectionLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 2, color: '#b388ff', marginTop: 20, marginBottom: 8 },
  kv: { fontSize: 13, color: p.text, marginBottom: 6 },
  k: { color: p.textMuted, fontWeight: '700' },
  docImage: { width: 240, height: 240, borderRadius: 10, marginRight: 8, backgroundColor: 'rgba(0,0,0,0.2)' },
  approveBtn: { padding: 16, borderRadius: 12, backgroundColor: '#00ff88', alignItems: 'center', marginTop: 10 },
  approveTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  rejectBtn: { padding: 16, borderRadius: 12, borderWidth: 1.5, borderColor: '#ff3b5c', alignItems: 'center', marginTop: 8 },
  rejectTxt: { fontSize: 13, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1 },
  fieldLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 6, marginTop: 16 },
  rejectInput: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 14, minHeight: 100, textAlignVertical: 'top' },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  blockedText: { fontSize: 20, fontWeight: '900', color: p.danger },
});
