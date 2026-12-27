import React, { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase } from 'src/api/supabase';
import { useAuth } from 'src/store/auth';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

export default function PatientAlertCentre() {
  const user = useAuth((s: any) => s.user);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error('Please sign in again.');
      const response = await fetch(API_BASE + '/clinical/alerts', { headers: { Authorization: 'Bearer ' + token } });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || 'Could not load your alerts.');
      setAlerts(Array.isArray(body.alerts) ? body.alerts : []);
    } catch (e: any) {
      setError(e.message || 'Alert service unavailable.');
    } finally { setBusy(false); }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const color = (s: string) => s === 'emergency' ? '#ff4568' : s === 'urgent' ? '#ff9b43' : s === 'warning' ? '#eac64c' : '#58baff';
  const openCount = alerts.filter(a => a.status !== 'resolved').length;

  return <View style={styles.screen}>
    <View style={styles.header}>
      <Text style={styles.eyebrow}>DARKMOORAI • DR. VINC</Text>
      <Text style={styles.title}>My Health Alerts</Text>
      <Text style={styles.subtitle}>Important notices recorded from your measurements or messages.</Text>
    </View>
    <View style={styles.summary}>
      <Text style={styles.number}>{openCount}</Text>
      <View><Text style={styles.summaryTitle}>ACTIVE ALERTS</Text><Text style={styles.summarySub}> {alerts.length} total records</Text></View>
    </View>
    {busy && alerts.length === 0 ? <ActivityIndicator color="#00f5a0" size="large" style={{marginTop:36}} /> :
      <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor="#00f5a0" />}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {alerts.map(a => <View key={a.id} style={styles.card}>
          <View style={styles.row}>
            <View style={[styles.dot,{backgroundColor:color(a.severity)}]} />
            <Text style={[styles.severity,{color:color(a.severity)}]}>{String(a.severity || 'info').toUpperCase()}</Text>
            <Text style={styles.status}>{String(a.status || '').toUpperCase()}</Text>
          </View>
          <Text style={styles.cardTitle}>{a.title}</Text>
          <Text style={styles.description}>{a.description}</Text>
          <Text style={styles.meta}>Recorded {a.created_at ? new Date(a.created_at).toLocaleString() : '—'}</Text>
          {a.acknowledged_at ? <Text style={styles.meta}>Reviewed by care team: {new Date(a.acknowledged_at).toLocaleString()}</Text> : null}
          {a.resolved_at ? <Text style={styles.meta}>Marked resolved: {new Date(a.resolved_at).toLocaleString()}</Text> : null}
        </View>)}
        {!alerts.length && !error ? <View style={styles.empty}><Text style={styles.emptyTitle}>No alerts recorded</Text><Text style={styles.subtitle}>Continue routine monitoring and follow the care plan agreed with your clinician.</Text></View> : null}
        <Text style={styles.disclaimer}>Dr. Vinc alerts are informational workflow flags, not a diagnosis. The app is not an emergency service and does not guarantee that a clinician has seen an alert. If you have severe symptoms or believe you may be in immediate danger, contact local emergency services or go to the nearest emergency department now.</Text>
      </ScrollView>}
  </View>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#07100e'},header:{padding:22,paddingTop:28},eyebrow:{color:'#00f5a0',fontSize:10,fontWeight:'900',letterSpacing:2},title:{color:'#f3f8f6',fontSize:27,fontWeight:'900',marginTop:8},subtitle:{color:'#9eaaa5',fontSize:12,lineHeight:18,marginTop:5},
 summary:{marginHorizontal:18,marginBottom:12,padding:16,borderRadius:15,backgroundColor:'#10221b',borderWidth:1,borderColor:'#1e4938',flexDirection:'row',alignItems:'center',gap:14},number:{fontSize:34,fontWeight:'900',color:'#00f5a0'},summaryTitle:{color:'#e6f0eb',fontWeight:'900',fontSize:11,letterSpacing:1},summarySub:{color:'#91a198',fontSize:11,marginTop:3},
 list:{padding:16,paddingBottom:44},card:{backgroundColor:'#101a17',borderColor:'#263832',borderWidth:1,borderRadius:15,padding:15,marginBottom:12},row:{flexDirection:'row',alignItems:'center',gap:8},dot:{width:8,height:8,borderRadius:4},severity:{fontSize:10,fontWeight:'900',letterSpacing:1},status:{marginLeft:'auto',fontSize:10,fontWeight:'800',color:'#9aa79f'},cardTitle:{color:'#f2f7f4',fontSize:16,fontWeight:'800',marginTop:12},description:{color:'#c1ccc6',fontSize:13,lineHeight:19,marginTop:6},meta:{color:'#89968f',fontSize:10,marginTop:8},empty:{padding:25,alignItems:'center',backgroundColor:'#101a17',borderRadius:14},emptyTitle:{color:'#f2f7f4',fontSize:17,fontWeight:'800'},error:{color:'#ff879b',marginBottom:12},disclaimer:{color:'#87968f',fontSize:10,lineHeight:16,textAlign:'center',marginTop:18}
});
