import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from 'src/api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

export default function ClinicalPatientWorkspace() {
  const router = useRouter();
  const params = useLocalSearchParams<{ patientId?: string }>();
  const patientId = String(params.patientId || '');
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    if (!patientId) { setData(null); setBusy(false); return; }
    setBusy(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error('Your session has expired. Sign in again.');
      const response = await fetch(API_BASE + '/clinical/staff/patients/' + encodeURIComponent(patientId) + '/workspace', {
        headers: { Authorization: 'Bearer ' + token },
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || 'Patient workspace unavailable (' + response.status + ')');
      setData(body);
    } catch (e: any) {
      setData(null);
      Alert.alert('Patient workspace unavailable', e.message || 'Could not load this patient.');
    } finally { setBusy(false); }
  }, [patientId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const profile = data?.health_profile;
  const metrics = data?.trends?.metrics || {};
  const readings = data?.readings || [];
  const alerts = data?.alerts || [];
  const scans = data?.meal_scans || [];

  const metricLabel: Record<string, string> = {
    systolic_bp: 'Systolic BP', diastolic_bp: 'Diastolic BP',
    blood_sugar_mgdl: 'Blood glucose', weight_kg: 'Weight', water_intake_liters: 'Water intake',
  };

  return <View style={styles.screen}>
    <View style={styles.header}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ Back</Text></Pressable>
      <Text style={styles.eyebrow}>DARKMOORAI • DR. VINC</Text>
      <Text style={styles.title}>Patient Workspace</Text>
      <Text style={styles.subtitle}>Read-only clinical view. Access is checked against your active clinical role and patient assignment.</Text>
    </View>
    {busy && !data ? <ActivityIndicator color="#00f5a0" size="large" style={{ marginTop: 35 }} /> : !data ? (
      <View style={styles.empty}><Text style={styles.section}>Workspace not available</Text><Text style={styles.meta}>Confirm that this patient is assigned to your clinician account, or contact a clinical administrator.</Text></View>
    ) : <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor="#00f5a0" />}>
      <View style={styles.hero}>
        <Text style={styles.patientName}>{[data.patient?.first_name, data.patient?.last_name].filter(Boolean).join(' ') || 'Patient'}</Text>
        <Text style={styles.meta}>{data.patient?.email || 'No email on file'}</Text>
        <Text style={styles.scope}>{String(data.access_scope || '').replaceAll('_', ' ').toUpperCase()}</Text>
      </View>

      <Pressable onPress={() => router.push({ pathname: '/clinical-care-plans' as any, params: { patientId } })} style={{backgroundColor:'#00e89a',padding:14,borderRadius:10,marginBottom:12,alignItems:'center'}}><Text style={{color:'#04120c',fontWeight:'900',fontSize:11}}>OPEN / MANAGE CARE PLANS →</Text></Pressable>
      <Text style={styles.section}>HEALTH PROFILE</Text>
      <View style={styles.card}>
        {profile ? <>
          <Text style={styles.label}>Patient-reported condition</Text><Text style={styles.value}>{profile.condition || 'Not recorded'}</Text>
          <View style={styles.grid}>
            <View style={styles.metric}><Text style={styles.label}>Current weight</Text><Text style={styles.value}>{profile.current_weight_kg ?? '—'} kg</Text></View>
            <View style={styles.metric}><Text style={styles.label}>Target weight</Text><Text style={styles.value}>{profile.target_weight_kg ?? '—'} kg</Text></View>
          </View>
          <Text style={styles.label}>Dietary restrictions</Text><Text style={styles.value}>{(profile.dietary_restrictions || []).join(', ') || 'None recorded'}</Text>
          <Text style={styles.label}>Known allergies</Text><Text style={styles.value}>{(profile.known_allergies || []).join(', ') || 'None recorded'}</Text>
          <Text style={styles.label}>Medications reported by patient</Text><Text style={styles.value}>{(profile.medications || []).join(', ') || 'None recorded'}</Text>
          {profile.trimester ? <Text style={styles.value}>Pregnancy trimester: {profile.trimester}</Text> : null}
          {profile.is_breastfeeding ? <Text style={styles.value}>Breastfeeding reported</Text> : null}
        </> : <Text style={styles.meta}>No clinical onboarding profile is available.</Text>}
      </View>

      <Text style={styles.section}>MEASUREMENT TRENDS</Text>
      <View style={styles.card}>
        {Object.keys(metrics).length ? Object.entries(metrics).map(([key, value]: [string, any]) => (
          <View key={key} style={styles.trendRow}>
            <View><Text style={styles.label}>{metricLabel[key] || key}</Text><Text style={styles.value}>{value.latest} {value.unit}</Text></View>
            <Text style={styles.delta}>{value.change === null ? '1 reading' : (value.change > 0 ? '+' : '') + value.change + ' vs prior'}</Text>
          </View>
        )) : <Text style={styles.meta}>No measurements recorded.</Text>}
        <Text style={styles.disclaimer}>Trend summaries are descriptive arithmetic, not diagnoses or risk scores. Measurements are patient-entered and may be inaccurate.</Text>
      </View>

      <Text style={styles.section}>RECENT MEASUREMENTS ({readings.length})</Text>
      {readings.slice(0, 20).map((row: any) => <View key={row.id} style={styles.rowCard}>
        <Text style={styles.rowTitle}>{row.date || (row.created_at ? new Date(row.created_at).toLocaleDateString() : 'Measurement')}</Text>
        <Text style={styles.meta}>{row.systolic_bp != null ? 'BP ' + row.systolic_bp + '/' + (row.diastolic_bp ?? '—') + ' mmHg  ' : ''}{row.blood_sugar_mgdl != null ? 'Glucose ' + row.blood_sugar_mgdl + ' mg/dL  ' : ''}{row.weight_kg != null ? 'Weight ' + row.weight_kg + ' kg  ' : ''}{row.water_intake_liters != null ? 'Water ' + row.water_intake_liters + ' L' : ''}</Text>
        {row.notes ? <Text style={styles.meta}>Patient note: {row.notes}</Text> : null}
      </View>)}

      <Text style={styles.section}>CLINICAL ALERTS ({alerts.length})</Text>
      {alerts.slice(0, 30).map((alert: any) => <View key={alert.id} style={styles.rowCard}>
        <View style={styles.alertHead}><Text style={[styles.severity, { color: alert.severity === 'emergency' ? '#ff536f' : alert.severity === 'urgent' ? '#ff9c48' : '#f4ce59' }]}>{String(alert.severity || 'info').toUpperCase()}</Text><Text style={styles.status}>{String(alert.status || '').toUpperCase()}</Text></View>
        <Text style={styles.rowTitle}>{alert.title}</Text><Text style={styles.meta}>{alert.description}</Text>
        {alert.resolution_note ? <Text style={styles.meta}>Resolution: {alert.resolution_note}</Text> : null}
        <Text style={styles.meta}>{alert.created_at ? new Date(alert.created_at).toLocaleString() : ''}</Text>
      </View>)}
      {!alerts.length ? <Text style={styles.meta}>No alerts recorded.</Text> : null}

      <Text style={styles.section}>MEAL SCAN HISTORY ({scans.length})</Text>
      {scans.slice(0, 20).map((scan: any) => <View key={scan.event_id} style={styles.rowCard}>
        <Text style={styles.rowTitle}>{scan.data?.reported_condition || 'Meal scan'}</Text>
        <Text style={styles.meta}>{scan.occurred_at ? new Date(scan.occurred_at).toLocaleString() : ''}</Text>
        <Text style={styles.meta}>{String(scan.evidence_status || 'ai_estimate_not_verified').replaceAll('_', ' ')}</Text>
        <Text style={styles.meta} numberOfLines={5}>{scan.data?.analysis || ''}</Text>
      </View>)}
      <Text style={styles.disclaimer}>{data.evidence_disclaimer || 'Patient-reported data and AI estimates are not independently verified clinical findings.'} This workspace is read-only and does not replace professional clinical judgment.</Text>
    </ScrollView>}
  </View>;
}

const styles = StyleSheet.create({
  screen:{flex:1,backgroundColor:'#07100e'},header:{padding:20,paddingTop:18},back:{color:'#00f5a0',fontWeight:'800',marginBottom:15},eyebrow:{color:'#00f5a0',fontSize:10,fontWeight:'900',letterSpacing:2},title:{color:'#f3f8f6',fontSize:25,fontWeight:'900',marginTop:7},subtitle:{color:'#9eaaa5',fontSize:12,lineHeight:18,marginTop:6},content:{padding:16,paddingBottom:50},hero:{backgroundColor:'#10221b',borderColor:'#1e4938',borderWidth:1,borderRadius:15,padding:16,marginBottom:20},patientName:{color:'#f3f8f6',fontSize:21,fontWeight:'900'},scope:{color:'#00f5a0',fontSize:9,fontWeight:'900',letterSpacing:1.2,marginTop:10},section:{color:'#dff8eb',fontSize:11,fontWeight:'900',letterSpacing:1.2,marginTop:16,marginBottom:9},card:{backgroundColor:'#101a17',borderColor:'#263832',borderWidth:1,borderRadius:13,padding:14,marginBottom:8},label:{color:'#82958b',fontSize:10,fontWeight:'700',marginTop:8},value:{color:'#f2f7f4',fontSize:13,fontWeight:'700',marginTop:3},grid:{flexDirection:'row',gap:20,marginVertical:7},metric:{flex:1},trendRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingVertical:9,borderBottomWidth:1,borderBottomColor:'#24352e'},delta:{color:'#9eb0a6',fontSize:10},rowCard:{backgroundColor:'#101a17',borderColor:'#263832',borderWidth:1,borderRadius:12,padding:13,marginBottom:8},rowTitle:{color:'#f2f7f4',fontSize:13,fontWeight:'800'},meta:{color:'#9eaaa5',fontSize:10,lineHeight:16,marginTop:5},alertHead:{flexDirection:'row',justifyContent:'space-between'},severity:{fontSize:10,fontWeight:'900'},status:{color:'#8b9992',fontSize:10,fontWeight:'900'},disclaimer:{color:'#87968f',fontSize:10,lineHeight:16,marginTop:14},empty:{margin:20,padding:20,backgroundColor:'#101a17',borderRadius:14},
});
