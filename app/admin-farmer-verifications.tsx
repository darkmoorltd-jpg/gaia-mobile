import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';

const ADMIN_EMAIL = 'darkmoorltd@gmail.com';
type Tab = 'pending' | 'approved' | 'rejected' | 'all';

export default function AdminFarmerVerifications() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [tab, setTab] = useState<Tab>('pending');
  const [rows, setRows] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('admin_list_pending_verifications', {
      p_status: tab === 'all' ? 'all' : tab,
    });
    if (error) {
      console.error('queue load error', error);
      setRows([]);
    } else {
      setRows(Array.isArray(data) ? data : []);
    }
    setBusy(false);
  }, [isAdmin, tab]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = useMemo(() => {
    if (!search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter(r =>
      (r.full_name || '').toLowerCase().includes(q) ||
      (r.phone || '').includes(q) ||
      (r.agent_name || '').toLowerCase().includes(q),
    );
  }, [rows, search]);

  if (!isAdmin) {
    return <View style={styles.blocked}><Text style={styles.blockedTxt}>Access denied</Text></View>;
  }

  const counts = {
    pending: rows.filter(r => r.status === 'pending').length,
    approved: rows.filter(r => r.status === 'approved').length,
    rejected: rows.filter(r => r.status === 'rejected').length,
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Farmer Verifications</Text>
        <Text style={styles.sub}>Review · approve · reject</Text>
      </View>

      <View style={styles.tabRow}>
        {(['pending', 'approved', 'rejected', 'all'] as Tab[]).map(t => (
          <Pressable key={t} onPress={() => setTab(t)}
            style={[styles.tabBtn, tab === t && styles.tabActive]}>
            <Text style={[styles.tabTxt, tab === t && { color: '#000' }]}>
              {t === 'all' ? 'ALL' : `${t.toUpperCase()}${counts[t as 'pending'|'approved'|'rejected'] != null ? ' ' + counts[t as 'pending'|'approved'|'rejected'] : ''}`}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.searchWrap}>
        <TextInput value={search} onChangeText={setSearch}
          placeholder="Search name, phone, agent…"
          placeholderTextColor="#666666"
          selectionColor="#00ff88"
          keyboardAppearance="dark"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.search} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>

        {busy && rows.length === 0 ? (
          <ActivityIndicator color={palette.neon} style={{ marginTop: 40 }} />
        ) : null}

        {!busy && filtered.length === 0 ? (
          <Text style={styles.empty}>No farmers in this tab.</Text>
        ) : null}

        {filtered.map(r => {
          const statusColor =
            r.status === 'approved' ? palette.neon :
            r.status === 'pending' ? '#ffb300' :
            r.status === 'rejected' ? '#ff3b5c' : '#888';
          const age = r.submitted_at
            ? Math.floor((Date.now() - new Date(r.submitted_at).getTime()) / 3600000)
            : null;
          const slaColor = age != null && age >= 48 ? '#ff3b5c' : age != null && age >= 24 ? '#ffb300' : palette.neon;

          return (
            <Pressable key={r.farmer_id}
              onPress={() => router.push(`/admin-farmer-review?id=${r.farmer_id}` as any)}
              style={[styles.card, { borderLeftColor: statusColor, borderLeftWidth: 4 }]}>

              <View style={styles.cardRow}>
                <Text style={styles.name} numberOfLines={1}>{r.full_name || 'Unnamed'}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {age != null && r.status === 'pending' ? (
                    <Text style={[styles.sla, { color: slaColor }]}>⏱ {age}h</Text>
                  ) : null}
                  <View style={[styles.badge, { borderColor: statusColor }]}>
                    <Text style={[styles.badgeTxt, { color: statusColor }]}>
                      {String(r.status).toUpperCase()}
                    </Text>
                  </View>
                </View>
              </View>

              <Text style={styles.meta}>
                {[r.state, r.lga].filter(Boolean).join(' · ') || 'No location'}
              </Text>
              <Text style={styles.meta}>
                📞 {r.phone || '—'} · 📷 {r.image_count || 0}/5 · 🗺️ {r.farms_with_polygon || 0}/{r.farms_count || 0} farms · 🏦 {r.bank_accounts_count || 0} banks
              </Text>
              {r.ndfr_complete ? (
                <Text style={[styles.meta, { color: '#00ff88', fontWeight: '900' }]}>🏛️ NDFR COMPLETE</Text>
              ) : (
                <Text style={[styles.meta, { color: '#ffb300' }]}>⏳ NDFR PARTIAL — social/financial data missing</Text>
              )}
              {r.agent_name ? (
                <Text style={styles.meta} numberOfLines={1}>👤 Agent: {r.agent_name}</Text>
              ) : null}
              {r.rejection_reason ? (
                <Text style={[styles.meta, { color: '#ff3b5c', fontStyle: 'italic' }]} numberOfLines={2}>
                  ❌ {r.rejection_reason}
                </Text>
              ) : null}
            </Pressable>
          );
        })}

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  blockedTxt: { fontSize: 20, fontWeight: '900', color: '#ff3b5c' },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  tabRow: { flexDirection: 'row', paddingHorizontal: 20, gap: 4, marginBottom: 10 },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  tabActive: { backgroundColor: p.neon, borderColor: p.neon },
  tabTxt: { fontSize: 9, fontWeight: '900', color: '#aaaaaa', letterSpacing: 0.5 },
  searchWrap: { paddingHorizontal: 20, marginBottom: 8 },
  search: { padding: 14, borderRadius: 10, backgroundColor: '#000000', color: '#ffffff', borderWidth: 1.5, borderColor: 'rgba(0,255,136,0.35)', fontSize: 14, fontWeight: '600' },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  empty: { fontSize: 13, color: '#999999', textAlign: 'center', paddingVertical: 40, fontStyle: 'italic' },
  card: { backgroundColor: p.surface, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: p.border, marginBottom: 10 },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  name: { fontSize: 15, fontWeight: '900', color: p.text, flex: 1, paddingRight: 8 },
  sla: { fontSize: 11, fontWeight: '900' },
  badge: { borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  badgeTxt: { fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  meta: { fontSize: 11, color: '#999999', marginTop: 3 },
});
