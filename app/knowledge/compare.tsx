import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, Alert } from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

export default function KnowledgeCompare() {
  const router = useRouter();
  const { collection_id } = useLocalSearchParams<{ collection_id?: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  const [docs, setDocs] = useState<any[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [answer, setAnswer] = useState('');
  const [citations, setCitations] = useState<any[]>([]);
  const [docsCompared, setDocsCompared] = useState(0);

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    try {
      let ids: string[] = [];
      if (collection_id) {
        const { data: members } = await supabase.from('knowledge_collection_docs')
          .select('document_id').eq('collection_id', collection_id);
        ids = (members || []).map((m: any) => m.document_id);
      }

      let query = supabase.from('knowledge_documents').select('id,title,status,category')
        .eq('user_id', user.id).eq('status', 'ready');
      if (ids.length > 0) query = query.in('id', ids);

      const { data } = await query.order('uploaded_at', { ascending: false }).limit(50);
      const readyDocs = data || [];
      setDocs(readyDocs);
      setSelected(new Set(readyDocs.slice(0, 3).map((d: any) => d.id)));
    } finally { setBusy(false); }
  }, [user, collection_id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };

  const run = async () => {
    if (!question.trim()) return Alert.alert('Question required');
    if (selected.size < 2) return Alert.alert('Select at least 2 documents');

    setComparing(true); setAnswer(''); setCitations([]); setDocsCompared(0);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const t = session?.access_token;
      if (!t) throw new Error('not authenticated');

      const r = await fetch(API_BASE + '/knowledge/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
        body: JSON.stringify({
          question: question.trim(),
          document_ids: Array.from(selected),
        }),
      });
      if (!r.ok) throw new Error((await r.text()).slice(0, 200));
      const d = await r.json();
      setAnswer(d.answer || '');
      setCitations(d.citations || []);
      setDocsCompared(d.documents_compared || 0);
    } catch (e: any) { Alert.alert('Compare failed', e.message); }
    finally { setComparing(false); }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Compare Documents</Text>
        <Text style={styles.sub}>Ask a question — per-document analysis + synthesis</Text>

        <Text style={styles.label}>SELECT DOCUMENTS ({selected.size} of {docs.length})</Text>
        {busy && docs.length === 0 ? <ActivityIndicator color={palette.neon} /> : null}
        {docs.length === 0 ? <Text style={styles.empty}>No ready documents yet.</Text> : null}
        {docs.map((d: any) => (
          <Pressable key={d.id} onPress={() => toggle(d.id)} style={[styles.docRow, selected.has(d.id) && styles.docRowSelected]}>
            <View style={[styles.checkbox, selected.has(d.id) && styles.checkboxOn]}>
              {selected.has(d.id) ? <Text style={styles.checkmark}>✓</Text> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.docTitle} numberOfLines={1}>{d.title}</Text>
              <Text style={styles.docMeta}>{d.category || 'uncategorized'}</Text>
            </View>
          </Pressable>
        ))}

        <Text style={styles.label}>QUESTION</Text>
        <TextInput value={question} onChangeText={setQuestion} multiline
          placeholder="e.g. What fungicides are recommended for maize leaf blight?"
          placeholderTextColor={palette.textDim} style={styles.input} />

        <Pressable onPress={run} disabled={comparing || selected.size < 2 || !question.trim()}
          style={[styles.cta, (comparing || selected.size < 2 || !question.trim()) && { opacity: 0.5 }]}>
          {comparing ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>COMPARE {selected.size} DOCUMENTS</Text>}
        </Pressable>

        {comparing ? (
          <View style={styles.center}>
            <ActivityIndicator color={palette.neon} size="large" />
            <Text style={styles.busyTxt}>Analyzing across documents…</Text>
          </View>
        ) : null}

        {answer ? (
          <>
            <Text style={styles.sectionLbl}>COMPARISON ({docsCompared} documents)</Text>
            <View style={styles.answerCard}>
              <Text style={styles.answerTxt}>{answer}</Text>
            </View>

            {citations.length > 0 ? (
              <>
                <Text style={styles.sectionLbl}>DOCUMENTS COMPARED</Text>
                {citations.map((c: any, i: number) => (
                  <Pressable key={i} onPress={() => router.push(`/knowledge/document/${c.document_id}` as any)} style={styles.citationCard}>
                    <Text style={styles.citationId}>[DOC {c.id}] {c.document_title}</Text>
                    <Text style={styles.citationMeta}>{c.chunk_count} chunks used</Text>
                  </Pressable>
                ))}
              </>
            ) : null}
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
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, marginTop: 16, marginBottom: 8, letterSpacing: 1 },
  empty: { fontSize: 12, color: p.textMuted, fontStyle: 'italic', paddingVertical: 20, textAlign: 'center' },
  docRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 6 },
  docRowSelected: { borderColor: p.neon, backgroundColor: 'rgba(0,255,136,0.08)' },
  checkbox: { width: 22, height: 22, borderRadius: 5, borderWidth: 2, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { borderColor: p.neon, backgroundColor: p.neon },
  checkmark: { fontSize: 14, fontWeight: '900', color: '#000' },
  docTitle: { fontSize: 13, fontWeight: '700', color: p.text },
  docMeta: { fontSize: 10, color: p.textMuted, marginTop: 2 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, color: p.text, borderWidth: 1, borderColor: p.border, fontSize: 15, minHeight: 90, textAlignVertical: 'top' },
  cta: { marginTop: 16, padding: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center' },
  ctaTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  center: { alignItems: 'center', paddingVertical: 30, gap: 12 },
  busyTxt: { fontSize: 12, color: p.textMuted },
  sectionLbl: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 20, marginBottom: 12 },
  answerCard: { padding: 16, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  answerTxt: { fontSize: 14, color: p.text, lineHeight: 22 },
  citationCard: { padding: 12, borderRadius: 10, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 6 },
  citationId: { fontSize: 12, fontWeight: '900', color: p.neon },
  citationMeta: { fontSize: 10, color: p.textMuted, marginTop: 4 },
});
