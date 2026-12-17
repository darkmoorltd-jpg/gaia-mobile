import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';
const MAX_SIZE_MB = 50;

export default function KnowledgeUpload() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  const [files, setFiles] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('research');
  const [visibility, setVisibility] = useState<'private' | 'org' | 'public'>('private');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');

  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
             'text/plain','text/markdown','text/html','text/csv','application/json',
             'application/vnd.openxmlformats-officedocument.presentationml.presentation',
             'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
      copyToCacheDirectory: true,
      multiple: true,
    });
    if (!r.canceled) setFiles(prev => [...prev, ...r.assets]);
  };

  const uploadOne = async (asset: any): Promise<string | null> => {
    if (!user) return null;
    try {
      const sizeMB = (asset.size || 0) / (1024 * 1024);
      if (sizeMB > MAX_SIZE_MB) throw new Error(`${asset.name} exceeds ${MAX_SIZE_MB} MB limit`);

      // Read as base64 → bytes
      const b64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: 'base64' as any });
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

      // Storage path: {user_id}/{timestamp}-{safe_filename}
      const safeName = (asset.name || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${user.id}/${Date.now()}-${safeName}`;

      const { error: upErr } = await supabase.storage.from('knowledge-files')
        .upload(path, bytes.buffer, { contentType: asset.mimeType || 'application/octet-stream', upsert: false });
      if (upErr) throw upErr;

      // Create document record
      const { data: doc, error: docErr } = await supabase.from('knowledge_documents').insert({
        user_id: user.id,
        title: title.trim() || asset.name.replace(/\.[^.]+$/, ''),
        filename: asset.name,
        file_size_bytes: asset.size,
        mime_type: asset.mimeType,
        file_path: path,
        category,
        visibility,
        status: 'uploaded',
      }).select().single();
      if (docErr) throw docErr;

      return doc.id;
    } catch (e: any) {
      Alert.alert('Upload failed', `${asset.name}: ${e.message}`);
      return null;
    }
  };

  const triggerIngest = async (docId: string) => {
    const { data: { session } } = await supabase.auth.getSession();
    const t = session?.access_token;
    if (!t) throw new Error('not authenticated');
    const r = await fetch(API_BASE + '/knowledge/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
      body: JSON.stringify({ document_id: docId }),
    });
    if (!r.ok) {
      const err = await r.text();
      throw new Error(err.slice(0, 200));
    }
    return await r.json();
  };

  const submit = async () => {
    if (files.length === 0) return Alert.alert('Pick files first');
    setBusy(true);
    const docIds: string[] = [];

    // ── Phase 1: upload all files ──
    for (let i = 0; i < files.length; i++) {
      setProgress(`Uploading ${i + 1}/${files.length}: ${files[i].name}`);
      const id = await uploadOne(files[i]);
      if (id) docIds.push(id);
    }

    // ── Phase 2: trigger ingest for each doc ──
    let success = 0, failed = 0;
    for (let i = 0; i < docIds.length; i++) {
      setProgress(`Processing ${i + 1}/${docIds.length}...`);
      try {
        const result = await triggerIngest(docIds[i]);
        success++;
      } catch (e: any) {
        failed++;
        console.warn('ingest failed', e);
      }
    }

    setBusy(false);
    Alert.alert(
      'Upload complete',
      `${success} processed${failed > 0 ? `, ${failed} failed` : ''}.${failed > 0 ? '\n\nFailed docs are still saved — you can retry from their detail page.' : ''}`,
      [{ text: 'OK', onPress: () => router.back() }],
    );
  };

  const CATEGORIES = ['research', 'book', 'manual', 'journal', 'report', 'thesis', 'guideline', 'dataset', 'other'];
  const VISIBILITIES: any[] = [
    { id: 'private', label: 'Private', desc: 'Only you' },
    { id: 'org', label: 'Organization', desc: 'Your org members' },
    { id: 'public', label: 'Public', desc: 'Contribute to GAIA shared knowledge' },
  ];

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Upload to Knowledge</Text>
        <Text style={styles.sub}>PDF, DOCX, PPTX, XLSX, TXT, MD, HTML, CSV, JSON · max {MAX_SIZE_MB} MB each</Text>

        <Pressable onPress={pick} style={styles.pickBtn}>
          <Text style={styles.pickTxt}>+ SELECT FILES</Text>
        </Pressable>

        {files.map((f, i) => (
          <View key={i} style={styles.fileRow}>
            <Text style={styles.fileName} numberOfLines={1}>📄 {f.name}</Text>
            <Text style={styles.fileSize}>{(f.size / 1024).toFixed(0)} KB</Text>
          </View>
        ))}

        <Text style={styles.label}>TITLE (optional — defaults to filename)</Text>
        <TextInput value={title} onChangeText={setTitle} style={styles.input} placeholderTextColor={palette.textDim} placeholder="e.g. Maize Disease Research 2024" />

        <Text style={styles.label}>CATEGORY</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {CATEGORIES.map(c => (
            <Pressable key={c} onPress={() => setCategory(c)} style={[styles.chip, category === c && styles.chipOn]}>
              <Text style={[styles.chipTxt, category === c && styles.chipTxtOn]}>{c}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Text style={styles.label}>VISIBILITY</Text>
        {VISIBILITIES.map(v => (
          <Pressable key={v.id} onPress={() => setVisibility(v.id)} style={[styles.visRow, visibility === v.id && styles.visRowOn]}>
            <View style={[styles.radio, visibility === v.id && styles.radioOn]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.visTitle}>{v.label}</Text>
              <Text style={styles.visDesc}>{v.desc}</Text>
            </View>
          </Pressable>
        ))}

        {progress ? (
          <View style={styles.progressBox}>
            <ActivityIndicator color={palette.neon} />
            <Text style={styles.progressTxt}>{progress}</Text>
          </View>
        ) : null}

        <Pressable onPress={submit} disabled={busy || files.length === 0} style={[styles.cta, (busy || files.length === 0) && { opacity: 0.5 }]}>
          {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>UPLOAD & PROCESS ({files.length})</Text>}
        </Pressable>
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
  pickBtn: { padding: 20, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: p.neon, alignItems: 'center', marginBottom: 12 },
  pickTxt: { fontSize: 13, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  fileRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, backgroundColor: p.surface, borderRadius: 10, marginBottom: 6 },
  fileName: { fontSize: 13, color: p.text, flex: 1 },
  fileSize: { fontSize: 11, color: p.textMuted },
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, marginTop: 16, marginBottom: 6, letterSpacing: 1 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, color: p.text, borderWidth: 1, borderColor: p.border, fontSize: 15 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chipOn: { borderColor: p.neon, backgroundColor: 'rgba(0,255,136,0.12)' },
  chipTxt: { fontSize: 11, fontWeight: '700', color: p.textDim },
  chipTxtOn: { color: p.neon },
  visRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, marginBottom: 6 },
  visRowOn: { borderColor: p.neon, backgroundColor: 'rgba(0,255,136,0.08)' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: p.border },
  radioOn: { borderColor: p.neon, backgroundColor: p.neon },
  visTitle: { fontSize: 13, fontWeight: '800', color: p.text },
  visDesc: { fontSize: 11, color: p.textMuted, marginTop: 2 },
  progressBox: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: 'rgba(0,255,136,0.08)', marginTop: 16 },
  progressTxt: { fontSize: 12, color: p.neon, fontWeight: '700', flex: 1 },
  cta: { marginTop: 20, padding: 18, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center' },
  ctaTxt: { fontSize: 14, fontWeight: '900', color: '#000', letterSpacing: 1 },
});
