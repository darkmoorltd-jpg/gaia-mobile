import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Modal, ActivityIndicator, Alert, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';

export default function KnowledgeCollections() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  const [collections, setCollections] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    const { data } = await supabase.from('knowledge_collections')
      .select('*').eq('user_id', user.id).order('created_at', { ascending: false });
    setCollections(data || []);
    setBusy(false);
  }, [user]);

  const refresh = useCallback(async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const create = async () => {
    if (!name.trim()) return Alert.alert('Name required');
    setCreating(true);
    try {
      const { error } = await supabase.from('knowledge_collections').insert({
        user_id: user.id,
        name: name.trim(),
        description: description.trim() || null,
      });
      if (error) throw error;
      setShowCreate(false);
      setName(''); setDescription('');
      await load();
    } catch (e: any) { Alert.alert('Failed', e.message); }
    finally { setCreating(false); }
  };

  const remove = (c: any) => {
    Alert.alert('Delete collection?', `"${c.name}" — removes the collection, keeps the docs.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await supabase.from('knowledge_collections').delete().eq('id', c.id);
        await load();
      }},
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Collections</Text>
        <Text style={styles.sub}>{collections.length} collections</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>

        <Pressable onPress={() => setShowCreate(true)} style={styles.cta}>
          <Text style={styles.ctaTxt}>+ NEW COLLECTION</Text>
        </Pressable>

        {busy && collections.length === 0 ? <ActivityIndicator color={palette.neon} style={{ marginTop: 40 }} /> : null}
        {!busy && collections.length === 0 ? <Text style={styles.empty}>No collections yet.</Text> : null}

        {collections.map((c: any) => (
          <Pressable key={c.id}
            onPress={() => router.push(`/knowledge/compare?collection_id=${c.id}` as any)}
            onLongPress={() => remove(c)} delayLongPress={400}
            style={styles.card}>
            <View style={[styles.colorDot, { backgroundColor: c.color || palette.neon }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cName} numberOfLines={1}>{c.name}</Text>
              {c.description ? <Text style={styles.cDesc} numberOfLines={2}>{c.description}</Text> : null}
              <Text style={styles.cMeta}>{c.document_count || 0} documents</Text>
            </View>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        ))}
        <View style={{ height: 60 }} />
      </ScrollView>

      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>New Collection</Text>
            <Text style={styles.label}>NAME *</Text>
            <TextInput value={name} onChangeText={setName} style={styles.input} placeholderTextColor={palette.textDim} placeholder="e.g. Maize Disease Research" />
            <Text style={styles.label}>DESCRIPTION</Text>
            <TextInput value={description} onChangeText={setDescription} multiline style={[styles.input, { minHeight: 60 }]} placeholderTextColor={palette.textDim} />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <Pressable onPress={() => setShowCreate(false)} style={[styles.btn, { borderColor: palette.border }]}>
                <Text style={[styles.btnTxt, { color: palette.text }]}>CANCEL</Text>
              </Pressable>
              <Pressable onPress={create} disabled={creating} style={[styles.btn, { borderColor: palette.neon, backgroundColor: palette.neon }]}>
                {creating ? <ActivityIndicator color="#000" /> : <Text style={[styles.btnTxt, { color: '#000' }]}>CREATE</Text>}
              </Pressable>
            </View>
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
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  scroll: { paddingHorizontal: 20 },
  cta: { padding: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center', marginBottom: 16 },
  ctaTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  empty: { fontSize: 13, color: p.textMuted, fontStyle: 'italic', textAlign: 'center', paddingVertical: 40 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  colorDot: { width: 4, height: 44, borderRadius: 2 },
  cName: { fontSize: 15, fontWeight: '900', color: p.text },
  cDesc: { fontSize: 12, color: p.textMuted, marginTop: 2 },
  cMeta: { fontSize: 11, color: p.textDim, marginTop: 4 },
  chev: { fontSize: 22, color: p.textDim },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: p.surface, padding: 20, borderRadius: 16 },
  modalTitle: { fontSize: 20, fontWeight: '900', color: p.text, marginBottom: 12 },
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, marginTop: 12, marginBottom: 6, letterSpacing: 1 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.obsidian, color: p.text, borderWidth: 1, borderColor: p.border, fontSize: 15 },
  btn: { flex: 1, paddingVertical: 14, borderRadius: 10, borderWidth: 2, alignItems: 'center' },
  btnTxt: { fontSize: 12, fontWeight: '900', letterSpacing: 1 },
});
