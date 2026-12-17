import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';

export default function KnowledgeHome() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);
  const [docs, setDocs] = useState<any[]>([]);
  const [quota, setQuota] = useState<any>(null);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    const [{ data: d }, { data: q }] = await Promise.all([
      supabase.from('knowledge_documents').select('*').eq('user_id', user.id)
        .order('uploaded_at', { ascending: false }).limit(20),
      supabase.rpc('knowledge_user_quota'),
    ]);
    setDocs(d || []);
    setQuota(q);
    setBusy(false);
  }, [user]);

  const refresh = useCallback(async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (busy && !quota) return <View style={styles.center}><ActivityIndicator color={palette.neon} size="large" /></View>;

  const ready = docs.filter(d => d.status === 'ready').length;
  const processing = docs.filter(d => ['uploaded','extracting','chunking','embedding'].includes(d.status)).length;
  const failed = docs.filter(d => d.status === 'failed').length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Knowledge Centre</Text>
        <Text style={styles.sub}>Your private AI library</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>

        <View style={styles.statRow}>
          <View style={styles.stat}><Text style={styles.statVal}>{ready}</Text><Text style={styles.statLbl}>READY</Text></View>
          <View style={styles.stat}><Text style={[styles.statVal, { color: '#ffb300' }]}>{processing}</Text><Text style={styles.statLbl}>PROCESSING</Text></View>
          <View style={styles.stat}><Text style={[styles.statVal, { color: '#ff3b5c' }]}>{failed}</Text><Text style={styles.statLbl}>FAILED</Text></View>
        </View>

        {quota ? (
          <View style={styles.quotaBox}>
            <Text style={styles.quotaTxt}>
              {quota.doc_count}/{quota.max_docs} documents · {(quota.total_bytes / 1048576).toFixed(1)}/{quota.max_bytes / 1048576} MB · {quota.total_chunks}/{quota.max_chunks} chunks
            </Text>
            <View style={styles.quotaBar}>
              <View style={[styles.quotaFill, { width: `${Math.min(100, (quota.total_bytes / quota.max_bytes) * 100)}%` }]} />
            </View>
          </View>
        ) : null}

        <Pressable onPress={() => router.push('/knowledge/upload' as any)} style={styles.primaryBtn}>
          <Text style={styles.primaryBtnTxt}>+ UPLOAD DOCUMENTS</Text>
        </Pressable>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <Pressable onPress={() => router.push('/knowledge/ask' as any)} style={[styles.halfBtn, { backgroundColor: '#3b82f6' }]}>
            <Text style={styles.halfBtnTxt}>💬 ASK</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/knowledge/documents' as any)} style={[styles.halfBtn, { backgroundColor: palette.neon }]}>
            <Text style={[styles.halfBtnTxt, { color: '#000' }]}>📄 DOCS</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <Pressable onPress={() => router.push('/knowledge/collections' as any)} style={[styles.halfBtn, { backgroundColor: '#b388ff' }]}>
            <Text style={styles.halfBtnTxt}>📁 COLLECTIONS</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/knowledge/compare' as any)} style={[styles.halfBtn, { backgroundColor: '#ffb300' }]}>
            <Text style={[styles.halfBtnTxt, { color: '#000' }]}>⚖️ COMPARE</Text>
          </Pressable>
        </View>

        <Text style={styles.sectionLbl}>RECENT ({docs.length})</Text>
        {docs.length === 0 ? <Text style={styles.empty}>No documents yet. Upload your first one.</Text> : null}
        {docs.slice(0, 8).map((d: any) => (
          <Pressable key={d.id} onPress={() => router.push(`/knowledge/document/${d.id}` as any)} style={styles.docCard}>
            <View style={styles.docIcon}>
              <Text style={{ fontSize: 20 }}>{d.status === 'ready' ? '✅' : d.status === 'failed' ? '❌' : '⏳'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.docTitle} numberOfLines={1}>{d.title}</Text>
              <Text style={styles.docMeta} numberOfLines={1}>
                {d.category ? `${d.category} · ` : ''}{d.total_chunks || 0} chunks · {(d.file_size_bytes / 1024).toFixed(0)} KB
              </Text>
              {d.status === 'failed' && d.extraction_error ? (
                <Text style={styles.errorTxt} numberOfLines={2}>{d.extraction_error}</Text>
              ) : null}
            </View>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        ))}
        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 28, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  scroll: { paddingHorizontal: 20, paddingBottom: 60 },
  statRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  stat: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  statVal: { fontSize: 20, fontWeight: '900', color: p.neon },
  statLbl: { fontSize: 9, fontWeight: '800', color: p.textMuted, marginTop: 4, letterSpacing: 1 },
  quotaBox: { padding: 12, borderRadius: 10, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 12 },
  quotaTxt: { fontSize: 11, color: p.textMuted, marginBottom: 8 },
  quotaBar: { height: 6, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 3, overflow: 'hidden' },
  quotaFill: { height: '100%', backgroundColor: p.neon },
  primaryBtn: { padding: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center', marginBottom: 8 },
  primaryBtnTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  halfBtn: { flex: 1, padding: 14, borderRadius: 10, alignItems: 'center' },
  halfBtnTxt: { fontSize: 11, fontWeight: '900', color: '#fff', letterSpacing: 1 },
  sectionLbl: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 24, marginBottom: 12 },
  empty: { fontSize: 13, color: p.textMuted, fontStyle: 'italic', textAlign: 'center', paddingVertical: 20 },
  docCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  docIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: 'rgba(0,255,136,0.1)', alignItems: 'center', justifyContent: 'center' },
  docTitle: { fontSize: 14, fontWeight: '800', color: p.text },
  docMeta: { fontSize: 11, color: p.textMuted, marginTop: 3 },
  errorTxt: { fontSize: 10, color: '#ff3b5c', marginTop: 4 },
  chev: { fontSize: 22, color: p.textDim },
});
