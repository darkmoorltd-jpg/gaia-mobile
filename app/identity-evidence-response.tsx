import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { supabase } from 'src/api/supabase';
import { useTheme } from 'src/theme';

const API = (process.env.EXPO_PUBLIC_GAIA_API_URL || 'https://gaia-api-xuly.onrender.com').replace(/\/$/, '');
type EvidenceAction = {
  id: string; action_type: string; reason_code?: string; message?: string;
  requested_document_types?: string[]; related_document_ids?: string[]; created_at?: string;
};

export default function IdentityEvidenceResponse() {
  const router = useRouter();
  const { palette: p } = useTheme();
  const styles = useMemo(() => makeStyles(p), [p]);
  const params = useLocalSearchParams<{ caseId?: string }>();
  const caseId = String(params.caseId || '');
  const [actions, setActions] = useState<EvidenceAction[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyType, setBusyType] = useState('');
  const [error, setError] = useState('');

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Your session has expired. Sign in again.');
    const isForm = typeof FormData !== 'undefined' && init.body instanceof FormData;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: 'Bearer ' + session.access_token,
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...((init.headers || {}) as Record<string, string>),
    };
    const response = await fetch(API + path, { ...init, headers });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.detail || 'Request failed (' + response.status + ')');
    return body;
  }, []);

  const load = useCallback(async () => {
    if (!caseId) { setError('No identity case was supplied.'); setLoading(false); return; }
    setLoading(true); setError('');
    try {
      const [result, documentResult] = await Promise.all([
        request('/identity/onboarding/cases/' + caseId + '/evidence-requests'),
        request('/identity/onboarding/cases/' + caseId + '/documents'),
      ]);
      setActions(result.evidence_requests || []);
      setDocuments(documentResult.documents || []);
    } catch (e: any) { setError(e.message || 'Could not load your evidence requests.'); }
    finally { setLoading(false); }
  }, [caseId, request]);

  useEffect(() => { load(); }, [load]);

  const requests = actions.filter(x => x.action_type === 'evidence_requested');
  const responses = actions.filter(x => x.action_type === 'evidence_response_submitted');
  const requestedTypes = [...new Set(requests.flatMap(x => x.requested_document_types || []))];
  const submittedTypes = new Set(responses.flatMap(x => x.requested_document_types || []));
  const latestDocumentByType = new Map<string, any>();
  documents.forEach(doc => {
    const previous = latestDocumentByType.get(doc.document_type);
    if (!previous || new Date(doc.created_at).getTime() > new Date(previous.created_at).getTime()) {
      latestDocumentByType.set(doc.document_type, doc);
    }
  });
  const upload = async (documentType: string) => {
    setBusyType(documentType);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
        copyToCacheDirectory: true, multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      if (asset.size && asset.size > 10 * 1024 * 1024) {
        throw new Error('The selected file exceeds the 10 MB limit.');
      }
      const fileName = asset.name || (documentType + '.pdf');
      const extension = fileName.split('.').pop()?.toLowerCase();
      const inferredMime = extension === 'png' ? 'image/png'
        : extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg'
        : extension === 'webp' ? 'image/webp' : 'application/pdf';
      const form = new FormData();
      form.append('document_type', documentType);
      form.append('file', {
        uri: asset.uri, name: fileName,
        type: asset.mimeType || inferredMime,
      } as any);
      const result = await request('/identity/onboarding/cases/' + caseId + '/documents', {
        method: 'POST', body: form,
      });
      const status = result.document?.status || 'quarantined';
      Alert.alert('Evidence submitted', status === 'scan_clean'
        ? 'The file passed the security scan and is available for review.'
        : 'The file was received but remains quarantined until security scanning is completed.');
      await load();
    } catch (e: any) { Alert.alert('Upload blocked', e.message || 'Could not upload this document.'); }
    finally { setBusyType(''); }
  };

  return <View style={styles.root}>
    <ScrollView contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={p.neon} />}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹  BACK</Text></Pressable>
      <Text style={styles.eyebrow}>DARKMOORAI · IDENTITY ONBOARDING</Text>
      <Text style={styles.title}>Requested Evidence</Text>
      <Text style={styles.subtitle}>Submit only the documents requested by your identity reviewer for this case.</Text>
      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>Document security</Text>
        <Text style={styles.muted}>Accepted formats: PDF, JPEG, PNG and WebP. Maximum size: 10 MB. Every upload is held in private storage and quarantined until malware scanning clears it. An upload is not proof that your identity has been verified.</Text>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={p.neon} style={{ marginVertical: 25 }} /> : null}
      <Text style={styles.section}>REVIEWER REQUESTS · {requests.length}</Text>
      {requests.map(item => <View key={item.id} style={styles.card}>
        <Text style={styles.cardTitle}>{item.reason_code || 'Additional evidence requested'}</Text>
        <Text style={styles.muted}>{item.message || 'Please submit the requested documents.'}</Text>
        <Text style={styles.date}>{item.created_at ? new Date(item.created_at).toLocaleString() : ''}</Text>
        {(item.requested_document_types || []).map(type => <View key={item.id + type} style={styles.docRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.docType}>{type.replaceAll('_', ' ').toUpperCase()}</Text>
            <Text style={styles.muted}>{latestDocumentByType.has(type)
              ? 'Latest upload: ' + String(latestDocumentByType.get(type).status || 'received').replaceAll('_', ' ').toUpperCase()
              : submittedTypes.has(type) ? 'Upload submitted — document status pending' : 'Not yet submitted'}</Text>
          </View>
          <Pressable disabled={!!busyType} onPress={() => upload(type)} style={[styles.button, !!busyType && { opacity: 0.5 }]}>
            {busyType === type ? <ActivityIndicator color="#06120c" /> : <Text style={styles.buttonText}>UPLOAD</Text>}
          </Pressable>
        </View>)}
      </View>)}
      {!loading && requests.length === 0 ? <View style={styles.card}>
        <Text style={styles.cardTitle}>No additional evidence requested</Text>
        <Text style={styles.muted}>Your reviewer has not requested more documents for this case.</Text>
      </View> : null}
      <Text style={styles.section}>SUBMISSION HISTORY · {responses.length}</Text>
      {responses.map(item => <View key={item.id} style={styles.history}>
        <Text style={styles.cardTitle}>{(item.requested_document_types || []).join(', ')}</Text>
        <Text style={styles.muted}>{item.message || 'Document submitted'}</Text>
        <Text style={styles.date}>{item.created_at ? new Date(item.created_at).toLocaleString() : ''}</Text>
      </View>)}
      <Text style={styles.caseId}>CASE {caseId}</Text>
      <View style={{ height: 30 }} />
    </ScrollView>
  </View>;
}

const makeStyles = (p: any) => StyleSheet.create({
  root: { flex: 1, backgroundColor: p.obsidian },
  content: { padding: 18, paddingTop: 58, paddingBottom: 40 },
  back: { color: p.textMuted, fontSize: 13, fontWeight: '800', marginBottom: 18 },
  eyebrow: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  title: { color: p.text, fontSize: 29, fontWeight: '900', marginTop: 7 },
  subtitle: { color: p.textMuted, fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 18 },
  notice: { backgroundColor: '#f5b94214', borderColor: '#f5b94255', borderWidth: 1, borderRadius: 13, padding: 13, marginBottom: 12 },
  noticeTitle: { color: '#f5b942', fontSize: 11, fontWeight: '900', marginBottom: 5 },
  section: { color: p.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1.5, marginTop: 18, marginBottom: 9 },
  card: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 12, padding: 13, marginBottom: 9 },
  cardTitle: { color: p.text, fontSize: 12, fontWeight: '900', marginBottom: 5 },
  muted: { color: p.textMuted, fontSize: 11, lineHeight: 16 },
  date: { color: p.textMuted, fontSize: 9, marginTop: 7 },
  docRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: p.border, paddingTop: 10, marginTop: 10 },
  docType: { color: p.text, fontSize: 10, fontWeight: '900', marginBottom: 4 },
  button: { backgroundColor: p.neon, borderRadius: 9, paddingVertical: 10, paddingHorizontal: 13, minWidth: 78, alignItems: 'center' },
  buttonText: { color: '#06120c', fontSize: 10, fontWeight: '900' },
  history: { borderLeftWidth: 2, borderLeftColor: p.neon, paddingLeft: 10, paddingVertical: 8, marginBottom: 7 },
  caseId: { color: p.textMuted, fontSize: 9, marginTop: 20, letterSpacing: 1 },
  error: { color: '#ff7777', fontSize: 12, marginVertical: 10 },
});
