import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';

export default function KnowledgeDocuments() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);
  const [docs, setDocs] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    const { data } = await supabase.from('knowledge_documents')
      .select('*').eq('user_id', user.id)
      .order('uploaded_at', { ascending: false });
    setDocs(data || []);
    setBusy(false);
  }, [user]);

  const refresh = useCallback(async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = search.trim()
    ? docs.filter(d =>
        (d.title || '').toLowerCase().includes(search.toLowerCase()) ||
        (d.filename || '').toLowerCase().includes(search.toLowerCase()) ||
        (d.category || '').toLowerCase().includes(search.toLowerCase())
      )
    : docs;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>All Documents ({filtered.length})</Text>
        <TextInput value={search} onChangeText={setSearch} placeholder="Search title, filename, category..." placeholderTextColor={palette.textDim} style={styles.search} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>
        {busy && docs.length === 0 ? <ActivityIndicator color={palette.neon} style={{ marginTop: 40 }} /> : null}
        {filtered.map((d: any) => (
          <Pressable key={d.id} onPress={() => router.push(`/knowledge/document/${d.id}` as any)} style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.docTitle} numberOfLines={1}>{d.title}</Text>
              <Text style={styles.docMeta} numberOfLines={1}>
                {d.category || 'uncategorized'} · {d.status} · {d.total_chunks || 0} chunks
              </Text>
              <Text style={styles.docMeta}>{new Date(d.uploaded_at).toLocaleDateString()}</Text>
            </View>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        ))}
        {!busy && filtered.length === 0 ? <Text style={styles.empty}>No matches.</Text> : null}
        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 24, fontWeight: '900', color: p.text },
  search: { marginTop: 12, padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 14 },
  scroll: { paddingHorizontal: 20 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  docTitle: { fontSize: 14, fontWeight: '800', color: p.text },
  docMeta: { fontSize: 11, color: p.textMuted, marginTop: 2 },
  chev: { fontSize: 22, color: p.textDim },
  empty: { fontSize: 13, color: p.textMuted, fontStyle: 'italic', textAlign: 'center', paddingVertical: 40 },
});
