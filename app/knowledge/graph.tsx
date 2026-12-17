import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert, RefreshControl } from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

export default function KnowledgeGraph() {
  const router = useRouter();
  const { doc_id } = useLocalSearchParams<{ doc_id: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  const [entities, setEntities] = useState<any[]>([]);
  const [relations, setRelations] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [extracting, setExtracting] = useState(false);

  const load = useCallback(async () => {
    if (!doc_id) return;
    setBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const t = session?.access_token;
      if (!t) throw new Error('not auth');

      const r = await fetch(`${API_BASE}/knowledge/graph/${doc_id}`, {
        headers: { Authorization: 'Bearer ' + t },
      });
      if (!r.ok) throw new Error(await r.text());
      const d = await r.json();
      setEntities(d.entities || []);
      setRelations(d.relations || []);
    } catch (e: any) {
      // Ignore — user can extract
    } finally { setBusy(false); }
  }, [doc_id]);

  const refresh = useCallback(async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const extract = async () => {
    if (!doc_id) return;
    setExtracting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const t = session?.access_token;
      if (!t) throw new Error('not auth');

      const r = await fetch(`${API_BASE}/knowledge/graph/extract/${doc_id}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + t },
      });
      if (!r.ok) throw new Error((await r.text()).slice(0, 200));
      const d = await r.json();
      Alert.alert('Extracted', `${d.entities} entities, ${d.relations} relations`);
      await load();
    } catch (e: any) { Alert.alert('Extraction failed', e.message); }
    finally { setExtracting(false); }
  };

  const grouped = entities.reduce((acc: any, e: any) => {
    const t = e.entity_type || 'other';
    if (!acc[t]) acc[t] = [];
    acc[t].push(e);
    return acc;
  }, {});

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Knowledge Graph</Text>
        <Text style={styles.sub}>{entities.length} entities · {relations.length} relations</Text>

        {entities.length === 0 && !busy ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No entities extracted yet</Text>
            <Text style={styles.emptySub}>Extract entities and relationships from this document. Uses Groq — ~30s.</Text>
            <Pressable onPress={extract} disabled={extracting} style={styles.extractBtn}>
              {extracting ? <ActivityIndicator color="#000" /> : <Text style={styles.extractBtnTxt}>EXTRACT NOW</Text>}
            </Pressable>
          </View>
        ) : null}

        {busy ? <ActivityIndicator color={palette.neon} style={{ marginTop: 20 }} /> : null}

        {Object.keys(grouped).length > 0 ? (
          <>
            {Object.entries(grouped).map(([type, list]: any) => (
              <View key={type} style={styles.typeBlock}>
                <Text style={styles.typeLabel}>{type.toUpperCase()} ({list.length})</Text>
                {list.map((e: any) => (
                  <View key={e.id} style={styles.entityRow}>
                    <Text style={styles.entityName}>{e.name}</Text>
                    {e.description ? <Text style={styles.entityDesc} numberOfLines={2}>{e.description}</Text> : null}
                    <Text style={styles.entityMeta}>{e.mentions} mention{e.mentions !== 1 ? 's' : ''} · {(e.confidence * 100).toFixed(0)}% conf</Text>
                  </View>
                ))}
              </View>
            ))}

            {relations.length > 0 ? (
              <>
                <Text style={styles.sectionLbl}>RELATIONS ({relations.length})</Text>
                {relations.slice(0, 50).map((r: any) => (
                  <View key={r.id} style={styles.relationRow}>
                    <Text style={styles.relSource}>{r.source_name}</Text>
                    <Text style={styles.relArrow}>—{r.relation}→</Text>
                    <Text style={styles.relTarget}>{r.target_name}</Text>
                  </View>
                ))}
              </>
            ) : null}

            <Pressable onPress={extract} disabled={extracting} style={styles.reExtractBtn}>
              {extracting ? <ActivityIndicator color={palette.neon} /> : <Text style={styles.reExtractTxt}>RE-EXTRACT</Text>}
            </Pressable>
          </>
        ) : null}

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 60 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 20 },
  emptyBox: { padding: 24, borderRadius: 16, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center', marginTop: 20 },
  emptyTitle: { fontSize: 16, fontWeight: '900', color: p.text },
  emptySub: { fontSize: 12, color: p.textMuted, textAlign: 'center', marginTop: 8, lineHeight: 18, marginBottom: 16 },
  extractBtn: { paddingHorizontal: 24, paddingVertical: 14, borderRadius: 10, backgroundColor: p.neon, alignItems: 'center' },
  extractBtnTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
  typeBlock: { marginTop: 16 },
  typeLabel: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 2, marginBottom: 8 },
  entityRow: { padding: 12, borderRadius: 10, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 6 },
  entityName: { fontSize: 14, fontWeight: '800', color: p.text },
  entityDesc: { fontSize: 11, color: p.textMuted, marginTop: 3 },
  entityMeta: { fontSize: 10, color: p.textDim, marginTop: 4 },
  sectionLbl: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 24, marginBottom: 12 },
  relationRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, backgroundColor: p.surface, borderRadius: 8, marginBottom: 4, flexWrap: 'wrap' },
  relSource: { fontSize: 12, fontWeight: '800', color: p.text },
  relArrow: { fontSize: 11, color: p.neon, fontWeight: '700' },
  relTarget: { fontSize: 12, fontWeight: '800', color: p.text },
  reExtractBtn: { marginTop: 20, padding: 14, borderRadius: 10, borderWidth: 1.5, borderColor: p.neon, alignItems: 'center' },
  reExtractTxt: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 1 },
});
