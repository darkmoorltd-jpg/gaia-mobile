import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../src/theme';
import { supabase } from '../../src/api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

export default function KnowledgeAsk() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState('');
  const [citations, setCitations] = useState<any[]>([]);
  const [confidence, setConfidence] = useState<number | null>(null);

  const ask = async () => {
    if (!question.trim()) return;
    setBusy(true); setAnswer(''); setCitations([]); setConfidence(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const t = session?.access_token;
      if (!t) throw new Error('not authenticated');
      const r = await fetch(API_BASE + '/knowledge/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
        body: JSON.stringify({ question: question.trim(), top_k: 8 }),
      });
      if (!r.ok) throw new Error((await r.text()).slice(0, 200));
      const d = await r.json();
      setAnswer(d.answer || '');
      setCitations(d.citations || []);
      setConfidence(d.confidence ?? null);
    } catch (e: any) {
      Alert.alert('Query failed', e.message);
    } finally { setBusy(false); }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Ask Your Knowledge</Text>
        <Text style={styles.sub}>Answers come from your uploaded documents with citations</Text>

        <TextInput value={question} onChangeText={setQuestion} multiline
          placeholder="e.g. What fungicides are recommended for maize leaf blight?"
          placeholderTextColor={palette.textDim} style={styles.input} />

        <Pressable onPress={ask} disabled={busy || !question.trim()} style={[styles.cta, (busy || !question.trim()) && { opacity: 0.5 }]}>
          {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>ASK</Text>}
        </Pressable>

        {busy ? (
          <View style={styles.center}>
            <ActivityIndicator color={palette.neon} size="large" />
            <Text style={styles.busyTxt}>Searching your knowledge base…</Text>
          </View>
        ) : null}

        {answer ? (
          <>
            {confidence != null ? (
              <Text style={styles.confidence}>Confidence: {(confidence * 100).toFixed(0)}% ({citations.length} sources)</Text>
            ) : null}
            <View style={styles.answerCard}>
              <Text style={styles.answerTxt}>{answer}</Text>
            </View>

            {citations.length > 0 ? (
              <>
                <Text style={styles.sectionLbl}>SOURCES ({citations.length})</Text>
                {citations.map((c, i) => (
                  <Pressable key={i} onPress={() => router.push(`/knowledge/document/${c.document_id}` as any)} style={styles.citationCard}>
                    <Text style={styles.citationId}>[{c.id}] {c.document_title}{c.page ? ` — page ${c.page}` : ''}</Text>
                    <Text style={styles.citationQuote} numberOfLines={3}>"{c.quote}"</Text>
                    <Text style={styles.citationSim}>Relevance: {(c.similarity * 100).toFixed(0)}%</Text>
                  </Pressable>
                ))}
              </>
            ) : (
              <Text style={styles.noResults}>No relevant sources found. Try uploading more documents or rephrasing.</Text>
            )}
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
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, color: p.text, borderWidth: 1, borderColor: p.border, fontSize: 15, minHeight: 90, textAlignVertical: 'top' },
  cta: { marginTop: 16, padding: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center' },
  ctaTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  center: { alignItems: 'center', paddingVertical: 30, gap: 12 },
  busyTxt: { fontSize: 12, color: p.textMuted },
  confidence: { marginTop: 20, fontSize: 12, color: p.neon, fontWeight: '800' },
  answerCard: { marginTop: 8, padding: 16, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  answerTxt: { fontSize: 14, color: p.text, lineHeight: 22 },
  sectionLbl: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 20, marginBottom: 12 },
  citationCard: { padding: 12, borderRadius: 10, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  citationId: { fontSize: 11, fontWeight: '900', color: p.neon },
  citationQuote: { fontSize: 12, color: p.text, marginTop: 6, fontStyle: 'italic', lineHeight: 18 },
  citationSim: { fontSize: 10, color: p.textMuted, marginTop: 6 },
  noResults: { fontSize: 12, color: p.textMuted, fontStyle: 'italic', marginTop: 20, textAlign: 'center' },
});
