import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { supabase } from 'src/api/supabase';
import { useAuth } from 'src/store/auth';

const API_BASE = 'https://gaia-api-xuly.onrender.com';
type Filter = 'open' | 'acknowledged' | 'all';

export default function ClinicalCommandCentre() {
  const router = useRouter();
  const user = useAuth((s: any) => s.user);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [filter, setFilter] = useState<Filter>('open');
  const [busy, setBusy] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [expandedAudit, setExpandedAudit] = useState<string | null>(null);
  const [audit, setAudit] = useState<Record<string, any[]>>({});
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

  const request = async (path: string, init: RequestInit = {}) => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Your session has expired. Sign in again.');
    const response = await fetch(API_BASE + path, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(init.headers || {}) },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.detail || 'Request failed (' + response.status + ')');
    return body;
  };

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    try {
      const data = await request('/clinical/staff/alerts?status=' + filter);
      setAlerts(Array.isArray(data.alerts) ? data.alerts : []);
    } catch (e: any) {
      setAlerts([]);
      Alert.alert('Clinical queue unavailable', e.message || 'Could not load alerts.');
    } finally {
      setBusy(false);
    }
  }, [user?.id, filter]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const act = async (alert: any, action: 'acknowledge' | 'resolve') => {
    const note = (resolutionNotes[alert.id] || '').trim();
    if (action === 'resolve' && note.length < 5) {
      Alert.alert('Resolution note required', 'Record at least five characters describing the clinical follow-up or disposition.');
      return;
    }
    setWorkingId(alert.id);
    try {
      await request('/clinical/staff/alerts/' + encodeURIComponent(alert.id) + '/action', {
        method: 'POST',
        body: JSON.stringify({ action, resolution_note: action === 'resolve' ? note : null }),
      });
      setResolutionNotes(current => ({ ...current, [alert.id]: '' }));
      await load();
    } catch (e: any) {
      Alert.alert('Action not completed', e.message || 'Refresh and try again.');
    } finally {
      setWorkingId(null);
    }
  };

  const toggleAudit = async (id: string) => {
    if (expandedAudit === id) { setExpandedAudit(null); return; }
    setExpandedAudit(id);
    if (audit[id]) return;
    try {
      const data = await request('/clinical/staff/alerts/' + encodeURIComponent(id) + '/audit');
      setAudit(current => ({ ...current, [id]: Array.isArray(data.audit) ? data.audit : [] }));
    } catch (e: any) {
      Alert.alert('Audit unavailable', e.message || 'Could not load audit history.');
    }
  };

  const severityColor = (severity: string) => severity === 'emergency' ? '#ff3b5c' : severity === 'urgent' ? '#ff8b35' : severity === 'warning' ? '#f4c542' : '#53b9ff';

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ Back</Text></Pressable>
        <Text style={styles.eyebrow}>DARKMOORAI • DR. VINC</Text>
        <Text style={styles.title}>Clinical Command Centre</Text>
        <Text style={styles.subtitle}>Authenticated clinical alert queue. Access is enforced by the API.</Text>
        <Pressable onPress={() => router.push({ pathname: '/clinical-adherence' as any, params: { view: 'follow-up' } })} style={{ marginTop: 12, padding: 12, borderWidth: 1, borderColor: '#00f5a0', borderRadius: 10 }}><Text style={{ color: '#00f5a0', fontWeight: '900', fontSize: 10 }}>OPEN ADHERENCE FOLLOW-UP QUEUE →</Text></Pressable>
      </View>
      <View style={styles.filters}>
        {(['open', 'acknowledged', 'all'] as Filter[]).map(item => (
          <Pressable key={item} onPress={() => setFilter(item)} style={[styles.filter, filter === item && styles.filterActive]}>
            <Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item.toUpperCase()}</Text>
          </Pressable>
        ))}
        <Pressable onPress={load} style={styles.refresh}><Text style={styles.refreshText}>REFRESH</Text></Pressable>
      </View>
      {busy && alerts.length === 0 ? <ActivityIndicator style={{ marginTop: 40 }} color="#00f5a0" size="large" /> : (
        <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor="#00f5a0" />}>
          <View style={styles.summary}><Text style={styles.summaryValue}>{alerts.length}</Text><Text style={styles.summaryLabel}>ALERTS IN THIS VIEW</Text><Text style={styles.summaryHint}>Emergency alerts are prioritised first.</Text></View>
          {[...alerts].sort((a, b) => ({ emergency: 0, urgent: 1, warning: 2, info: 3 }[a.severity as 'emergency'] ?? 4) - ({ emergency: 0, urgent: 1, warning: 2, info: 3 }[b.severity as 'emergency'] ?? 4)).map(alert => (
            <View key={alert.id} style={styles.card}>
              <View style={styles.cardTop}>
                <View style={[styles.severityDot, { backgroundColor: severityColor(alert.severity) }]} />
                <Text style={[styles.severity, { color: severityColor(alert.severity) }]}>{String(alert.severity || 'info').toUpperCase()}</Text>
                <Text style={styles.status}>{String(alert.status || '').toUpperCase()}</Text>
              </View>
              <Text style={styles.cardTitle}>{alert.title || 'Clinical alert'}</Text>
              <Text style={styles.description}>{alert.description || 'No further description provided.'}</Text>
              <Text style={styles.meta}>Patient ID: {alert.patient_id}</Text>
              <Pressable onPress={() => router.push({ pathname: '/clinical-patient-workspace' as any, params: { patientId: alert.patient_id } })} style={styles.auditToggle}><Text style={styles.auditToggleText}>OPEN PATIENT WORKSPACE →</Text></Pressable>
              <Text style={styles.meta}>Created: {alert.created_at ? new Date(alert.created_at).toLocaleString() : 'Unknown'}</Text>
              {alert.status !== 'resolved' && (
                <View style={styles.actions}>
                  {alert.status === 'open' && <Pressable disabled={workingId === alert.id} onPress={() => act(alert, 'acknowledge')} style={styles.ackButton}><Text style={styles.buttonText}>ACKNOWLEDGE</Text></Pressable>}
                  <TextInput
                    value={resolutionNotes[alert.id] || ''}
                    onChangeText={value => setResolutionNotes(current => ({ ...current, [alert.id]: value }))}
                    placeholder="Resolution note (required)"
                    placeholderTextColor="#7d8994"
                    multiline
                    style={styles.noteInput}
                  />
                  <Pressable disabled={workingId === alert.id} onPress={() => act(alert, 'resolve')} style={styles.resolveButton}>
                    {workingId === alert.id ? <ActivityIndicator color="#08110e" /> : <Text style={styles.resolveText}>RESOLVE</Text>}
                  </Pressable>
                </View>
              )}
              <Pressable onPress={() => toggleAudit(alert.id)} style={styles.auditToggle}><Text style={styles.auditToggleText}>{expandedAudit === alert.id ? 'HIDE AUDIT TRAIL' : 'VIEW AUDIT TRAIL'}</Text></Pressable>
              {expandedAudit === alert.id && (
                <View style={styles.auditBox}>
                  {(audit[alert.id] || []).length === 0 ? <Text style={styles.meta}>No audit events returned.</Text> : (audit[alert.id] || []).map(event => (
                    <View key={event.id} style={styles.auditEvent}>
                      <Text style={styles.auditAction}>{String(event.action || '').toUpperCase()}</Text>
                      <Text style={styles.meta}>{event.created_at ? new Date(event.created_at).toLocaleString() : ''}</Text>
                      <Text style={styles.meta}>Actor: {event.actor_user_id || 'System'}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          ))}
          {alerts.length === 0 && <View style={styles.empty}><Text style={styles.emptyTitle}>No alerts in this view</Text><Text style={styles.subtitle}>This does not prove that no patient needs care. Continue normal clinical monitoring.</Text></View>}
          <Text style={styles.disclaimer}>This queue is a workflow aid, not an emergency dispatch service. Emergency alerts are automated safety flags, not diagnoses. Do not wait for an in-app response when immediate medical care is needed.</Text>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#07100e' },
  header: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 16 },
  back: { color: '#00f5a0', fontSize: 15, marginBottom: 16, fontWeight: '700' },
  eyebrow: { color: '#00f5a0', fontSize: 10, letterSpacing: 2, fontWeight: '800' },
  title: { color: '#f3f8f6', fontSize: 25, fontWeight: '900', marginTop: 7 },
  subtitle: { color: '#9eaaa5', fontSize: 12, lineHeight: 18, marginTop: 5 },
  filters: { flexDirection: 'row', paddingHorizontal: 16, gap: 7, alignItems: 'center', paddingBottom: 12 },
  filter: { borderWidth: 1, borderColor: '#263832', borderRadius: 18, paddingVertical: 8, paddingHorizontal: 12 },
  filterActive: { backgroundColor: '#00f5a0', borderColor: '#00f5a0' },
  filterText: { color: '#aab7b1', fontSize: 10, fontWeight: '800' },
  filterTextActive: { color: '#07100e' },
  refresh: { marginLeft: 'auto', padding: 8 },
  refreshText: { color: '#00f5a0', fontWeight: '800', fontSize: 10 },
  list: { padding: 16, paddingBottom: 50 },
  summary: { backgroundColor: '#10221b', borderRadius: 16, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#1e4938' },
  summaryValue: { color: '#00f5a0', fontSize: 30, fontWeight: '900' },
  summaryLabel: { color: '#dce9e3', fontSize: 10, fontWeight: '900', letterSpacing: 1.5, marginTop: 2 },
  summaryHint: { color: '#9eaaa5', fontSize: 11, marginTop: 5 },
  card: { backgroundColor: '#101a17', borderRadius: 16, padding: 15, marginBottom: 12, borderWidth: 1, borderColor: '#263832' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  severityDot: { width: 8, height: 8, borderRadius: 4 },
  severity: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  status: { color: '#8b9992', fontSize: 10, fontWeight: '800', marginLeft: 'auto' },
  cardTitle: { color: '#f2f7f4', fontSize: 17, fontWeight: '800', marginTop: 12 },
  description: { color: '#c1ccc6', fontSize: 13, lineHeight: 19, marginTop: 6 },
  meta: { color: '#87968f', fontSize: 10, marginTop: 7 },
  actions: { marginTop: 14, gap: 8 },
  ackButton: { alignSelf: 'flex-start', backgroundColor: '#173d30', borderRadius: 9, paddingVertical: 10, paddingHorizontal: 13 },
  buttonText: { color: '#8fffd0', fontSize: 10, fontWeight: '900' },
  noteInput: { minHeight: 58, borderWidth: 1, borderColor: '#30453c', borderRadius: 10, padding: 10, color: '#f2f7f4', textAlignVertical: 'top', fontSize: 12 },
  resolveButton: { alignSelf: 'flex-start', backgroundColor: '#00f5a0', borderRadius: 9, paddingVertical: 11, paddingHorizontal: 17 },
  resolveText: { color: '#06100c', fontSize: 10, fontWeight: '900' },
  auditToggle: { borderTopWidth: 1, borderTopColor: '#263832', marginTop: 14, paddingTop: 12 },
  auditToggleText: { color: '#7de9bd', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  auditBox: { marginTop: 8, backgroundColor: '#09130f', borderRadius: 10, padding: 10 },
  auditEvent: { borderBottomWidth: 1, borderBottomColor: '#20332a', paddingVertical: 8 },
  auditAction: { color: '#e2eee8', fontSize: 11, fontWeight: '900' },
  empty: { padding: 28, alignItems: 'center', backgroundColor: '#101a17', borderRadius: 14 },
  emptyTitle: { color: '#f2f7f4', fontSize: 17, fontWeight: '800' },
  disclaimer: { color: '#87968f', fontSize: 10, lineHeight: 16, marginTop: 18, textAlign: 'center' },
});
