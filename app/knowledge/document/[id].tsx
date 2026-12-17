import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert, RefreshControl } from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../src/theme';
import { supabase } from '../../../src/api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

export default function DocumentDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const [doc, setDoc] = useState<any>(null);
  const [chunks, setChunks] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setBusy(true);
    const [{ data: d }, { data: c }] = await Promise.all([
      supabase.from('knowledge_documents').select('*').eq('id', id).maybeSingle(),
      supabase.from('knowledge_chunks').select('id,chunk_index,page_number,content_tokens,heading_path,content').eq('document_id', id).order('chunk_index').limit(20),
    ]);
    setDoc(d);
    setChunks(c || []);
    setBusy(false);
  }, [id]);

  const refresh = useCallback(async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const retry = async () => {
    if (!doc) return;
    setRetrying(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const t = session?.access_token;
      if (!t) throw new Error('not authenticated');
      const r = await fetch(API_BASE + '/knowledge/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
        body: JSON.stringify({ document_id: doc.id }),
      });
      if (!r.ok) {
        const err = await r.text();
        throw new Error(err.slice(0, 200));
      }
      Alert.alert('Retry started', 'Processing again...');
      await load();
    } catch (e: any) {
      Alert.alert('Retry failed', e.message);
    } finally { setRetrying(false); }
  };

  const remove = () => {
    Alert.alert('Delete document?', 'Removes the file and all chunks. Cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: async () => {
        await supabase.from('knowledge_documents').delete().eq('id', id);
        router.back();
      }},
    ]);
  };

  if (busy && !doc) return <View style={styles.center}><ActivityIndicator color={palette.neon} /></View>;
  if (!doc) return <View style={styles.center}><Text style={{ color: '#ff3b5c' }}>Not found</Text></View>;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title} numberOfLines={2}>{doc.title}</Text>
        <Text style={styles.meta}>{doc.filename} · {(doc.file_size_bytes / 1024).toFixed(0)} KB</Text>

        <View style={[styles.statusBox, { borderColor: doc.status === 'ready' ? palette.neon : doc.status === 'failed' ? '#ff3b5c' : '#ffb300' }]}>
          <Text style={[styles.statusTxt, { color: doc.status === 'ready' ? palette.neon : doc.status === 'failed' ? '#ff3b5c' : '#ffb300' }]}>
            {String(doc.status).toUpperCase()}
          </Text>
          {doc.status === 'failed' && doc.extraction_error ? (
            <Text style={styles.errorTxt}>{doc.extraction_error}</Text>
          ) : null}
        </View>

        <View style={styles.statRow}>
          <View style={styles.stat}><Text style={styles.statVal}>{doc.total_chunks || 0}</Text><Text style={styles.statLbl}>CHUNKS</Text></View>
          <View style={styles.stat}><Text style={styles.statVal}>{doc.total_tokens || 0}</Text><Text style={styles.statLbl}>TOKENS</Text></View>
          <View style={styles.stat}><Text style={styles.statVal}>{doc.word_count || 0}</Text><Text style={styles.statLbl}>WORDS</Text></View>
        </View>

        {doc.status === 'failed' ? (
          <Pressable onPress={retry} disabled={retrying} style={styles.retryBtn}>
            {retrying ? <ActivityIndicator color="#000" /> : <Text style={styles.retryBtnTxt}>RETRY PROCESSING</Text>}
          </Pressable>
        ) : null}

        <Pressable onPress={() => router.push(`/knowledge/graph?doc_id=${doc.id}` as any)} style={[styles.retryBtn, { backgroundColor: '#b388ff' }]}>
          <Text style={styles.retryBtnTxt}>🕸️ EXTRACT ENTITIES + GRAPH</Text>
        </Pressable>
        <Pressable onPress={remove} style={styles.deleteBtn}>
          <Text style={styles.deleteBtnTxt}>DELETE DOCUMENT</Text>
        </Pressable>

        <Text style={styles.sectionLbl}>FIRST 20 CHUNKS ({(chunks || []).length})</Text>
        {chunks.map((c: any) => (
          <View key={c.id} style={styles.chunkCard}>
            <Text style={styles.chunkMeta}>
              Chunk #{c.chunk_index}{c.page_number ? ` · p.${c.page_number}` : ''} · {c.content_tokens || 0} tokens
              {c.heading_path && c.heading_path.length ? ` · ${c.heading_path.join(' > ')}` : ''}
            </Text>
            <Text style={styles.chunkContent} numberOfLines={6}>{c.content}</Text>
          </View>
        ))}
        {chunks.length === 0 ? <Text style={styles.empty}>No chunks yet. Document is being processed.</Text> : null}

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 60 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 22, fontWeight: '900', color: p.text },
  meta: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 16 },
  statusBox: { padding: 14, borderRadius: 10, borderWidth: 1.5, marginBottom: 12 },
  statusTxt: { fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  errorTxt: { fontSize: 11, color: '#ff3b5c', marginTop: 6 },
  statRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  stat: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  statVal: { fontSize: 20, fontWeight: '900', color: p.neon },
  statLbl: { fontSize: 9, fontWeight: '800', color: p.textMuted, marginTop: 4, letterSpacing: 1 },
  retryBtn: { padding: 14, borderRadius: 10, backgroundColor: '#ffb300', alignItems: 'center', marginBottom: 8 },
  retryBtnTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
  deleteBtn: { padding: 14, borderRadius: 10, borderWidth: 1.5, borderColor: '#ff3b5c', alignItems: 'center', marginBottom: 24 },
  deleteBtnTxt: { fontSize: 12, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1 },
  sectionLbl: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginBottom: 12 },
  chunkCard: { padding: 12, borderRadius: 10, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  chunkMeta: { fontSize: 10, color: p.neon, fontWeight: '900', marginBottom: 6 },
  chunkContent: { fontSize: 12, color: p.text, lineHeight: 18 },
  empty: { fontSize: 12, color: p.textMuted, fontStyle: 'italic', textAlign: 'center', paddingVertical: 20 },
});
