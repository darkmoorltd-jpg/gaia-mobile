import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, RefreshControl, Alert } from 'react-native';
import MapView, { Polygon, PROVIDER_DEFAULT } from 'react-native-maps';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';

type Tab = 'pending' | 'approved' | 'rejected' | 'invalidated' | 'all';

export default function AdminFarmBoundaryReview() {
  const router = useRouter();
  const { palette } = useTheme();
  const role = useAuth((s: any) => s.role);
  const user = useAuth((s: any) => s.user);
  const authLoading = useAuth((s: any) => s.loading);
  const refreshRole = useAuth((s: any) => s.refreshRole);
  const isAdmin = role === 'admin';
  useEffect(() => { if (user && role == null) refreshRole(); }, [user?.id, role, refreshRole]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [tab, setTab] = useState<Tab>('pending');
  const [rows, setRows] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notes, setNotes] = useState<Record<string,string>>({});
  const [acting, setActing] = useState<string | null>(null);
  const [errorText, setErrorText] = useState('');

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('admin_list_pending_farm_boundaries', { p_status: tab });
    if (error) { setErrorText(error.message); setRows([]); }
    else { setErrorText(''); setRows(Array.isArray(data) ? data : []); }
    setBusy(false);
  }, [isAdmin, tab]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    if (!isAdmin) return;
    const channel = supabase.channel('ministry-farm-boundary-review')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'farmer_farms' }, load)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [isAdmin, load]);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  const review = async (farmId: string, decision: 'approve' | 'reject') => {
    const note = (notes[farmId] || '').trim();
    if (note.length < 10) {
      Alert.alert('Review rationale required', 'Enter at least 10 characters explaining the evidence supporting this decision.');
      return;
    }
    Alert.alert(decision === 'approve' ? 'Approve farm boundary?' : 'Reject farm boundary?',
      decision === 'approve'
        ? 'This approves the submitted farm boundary after review. Your written rationale will be recorded in the audit event.'
        : 'The agent will need to correct the evidence and resubmit. Your written rationale will be recorded in the audit event.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: decision === 'approve' ? 'APPROVE' : 'REJECT', style: decision === 'reject' ? 'destructive' : 'default',
          onPress: async () => {
            setActing(farmId);
            const { data, error } = await supabase.rpc('admin_review_farm_boundary', {
              p_farm_id: farmId, p_decision: decision, p_notes: note || null,
            });
            setActing(null);
            if (error) { Alert.alert('Review failed', error.message); return; }
            if (!data?.ok) { Alert.alert('Review failed', 'The database did not confirm the review.'); return; }
            setNotes(prev => ({ ...prev, [farmId]: '' }));
            await load();
            Alert.alert('Recorded', decision === 'approve' ? 'Farm boundary approved and audit event recorded.' : 'Farm boundary rejected and correction reason recorded.');
          },
        },
      ]);
  };

  const invalidate = async (farmId: string) => {
    const note = (notes[farmId] || '').trim();
    if (note.length < 10) {
      Alert.alert('Invalidation rationale required', 'Explain why the previously approved boundary must be invalidated (minimum 10 characters).');
      return;
    }
    Alert.alert('Invalidate approved boundary?',
      'This removes the farm’s verified status and requires fresh GPS evidence and a new Ministry review. Existing traceability batches referencing this farm will block invalidation.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'INVALIDATE', style: 'destructive', onPress: async () => {
          setActing(farmId);
          const { data, error } = await supabase.rpc('admin_invalidate_farm_boundary', { p_farm_id: farmId, p_notes: note });
          setActing(null);
          if (error) { Alert.alert('Invalidation blocked', error.message); return; }
          if (!data?.ok || data.status !== 'invalidated') { Alert.alert('Invalidation failed', 'The database did not confirm invalidation.'); return; }
          setNotes(prev => ({ ...prev, [farmId]: '' }));
          await load();
          Alert.alert('Boundary invalidated', 'The previous approval is revoked. Fresh GPS evidence and Ministry review are required before this farm can be used as a verified origin.');
        } },
      ]);
  };
  if (authLoading || (user && role == null)) return <View style={styles.blocked}><ActivityIndicator color={palette.neon} /><Text style={styles.meta}>Loading account permissions…</Text></View>;
  if (!isAdmin) return <View style={styles.blocked}><Text style={styles.blockedTxt}>Access denied</Text></View>;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Farm Boundary Review</Text>
        <Text style={styles.sub}>Independent Ministry review · geospatial evidence</Text>
      </View>
      <View style={styles.tabs}>
        {(['pending','approved','rejected','invalidated','all'] as Tab[]).map(t => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabActive]}>
            <Text style={[styles.tabText, tab === t && { color: '#000' }]}>{t.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>
        {busy && rows.length === 0 ? <ActivityIndicator color={palette.neon} style={{ marginTop: 36 }} /> : null}
        {errorText ? <Text style={styles.error}>{errorText}</Text> : null}
        {!busy && rows.length === 0 ? <Text style={styles.empty}>No {tab === 'all' ? '' : tab + ' '}farm boundaries found.</Text> : null}
        {rows.map(r => {
          const statusColor = r.status === 'approved' ? palette.neon : r.status === 'pending' ? '#ffb300' : '#ff526b';
          const ageHours = r.submitted_at ? Math.max(0, Math.floor((Date.now() - new Date(r.submitted_at).getTime()) / 3600000)) : null;
          return (
            <View key={r.farm_id} style={[styles.card,{borderLeftColor:statusColor}]}>
              <View style={styles.row}>
                <Text style={styles.farmName}>{r.farm_name || 'Unnamed farm'}</Text>
                <Text style={[styles.badge,{color:statusColor,borderColor:statusColor}]}>{String(r.status).toUpperCase()}</Text>
              </View>
              <Text style={styles.meta}>Farmer: {r.farmer_name || 'Unknown'} · {r.state || 'State unknown'} / {r.lga || 'LGA unknown'}</Text>
              <Text style={styles.meta}>Agent: {r.agent_name || 'Agent record unavailable'}</Text>
              <View style={styles.metrics}>
                <Metric label="AREA" value={r.area_hectares == null ? '—' : Number(r.area_hectares).toFixed(2) + ' ha'} styles={styles} />
                <Metric label="GPS ACCURACY" value={r.gps_accuracy_m == null ? '—' : '±' + Number(r.gps_accuracy_m).toFixed(1) + ' m'} styles={styles} />
                <Metric label="VERTICES" value={String(r.vertices_count ?? '—')} styles={styles} />
              </View>
              <Text style={styles.meta}>GPS: {r.gps_lat == null ? '—' : Number(r.gps_lat).toFixed(6) + ', ' + Number(r.gps_lon).toFixed(6)}</Text>
              <Text style={styles.meta}>Evidence quality: {r.gps_accuracy_m == null ? 'Missing accuracy' : Number(r.gps_accuracy_m) <= 20 ? 'Within 20m acceptance threshold' : 'FAIL — exceeds 20m threshold'}</Text>
              {(() => {
                const ring = r.polygon_geojson?.coordinates?.[0];
                const coordinates = Array.isArray(ring) ? ring.map((p: any) => ({ latitude: Number(p[1]), longitude: Number(p[0]) })).filter((p: any) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude)) : [];
                if (coordinates.length < 3) return <Text style={styles.error}>Polygon evidence unavailable or invalid.</Text>;
                const center = coordinates.reduce((v: any, p: any) => ({ latitude: v.latitude + p.latitude / coordinates.length, longitude: v.longitude + p.longitude / coordinates.length }), { latitude: 0, longitude: 0 });
                return <MapView provider={PROVIDER_DEFAULT} style={styles.evidenceMap} initialRegion={{ ...center, latitudeDelta: 0.01, longitudeDelta: 0.01 }} scrollEnabled={false} zoomEnabled={false}>
                  <Polygon coordinates={coordinates} strokeColor={palette.neon} fillColor="rgba(0,255,136,0.18)" strokeWidth={2} />
                </MapView>;
              })()}
              <Text style={styles.meta}>Captured: {r.gps_captured_at ? new Date(r.gps_captured_at).toLocaleString() : '—'}</Text>
              <Text style={styles.meta}>Submitted: {r.submitted_at ? new Date(r.submitted_at).toLocaleString() : '—'}{ageHours != null && r.status === 'pending' ? ' · ' + ageHours + 'h waiting' : ''}</Text>
              <View style={styles.auditBlock}>
                <Text style={styles.auditTitle}>EVIDENCE AUDIT HISTORY · {(r.event_history || []).length} EVENTS</Text>
                {(r.event_history || []).length === 0
                  ? <Text style={styles.meta}>No recorded evidence or review events. A farm is not verified until its submission and Ministry decision are recorded.</Text>
                  : (r.event_history || []).map((event: any) => (
                    <View key={event.event_id} style={styles.auditEvent}>
                      <Text style={styles.auditEventTitle}>{String(event.event_type || 'event').replace(/_/g, ' ').toUpperCase()} · {String(event.status || '').toUpperCase()}</Text>
                      <Text style={styles.meta}>{event.actor_role || 'unknown actor'} · {event.created_at ? new Date(event.created_at).toLocaleString() : 'time unavailable'}</Text>
                      {event.gps_accuracy_m != null ? <Text style={styles.meta}>GPS accuracy ±{Number(event.gps_accuracy_m).toFixed(1)} m</Text> : null}
                      {event.notes ? <Text style={styles.meta}>Rationale: {event.notes}</Text> : null}
                    </View>
                  ))}
              </View>
              {r.boundary_rejection_reason ? <Text style={styles.rejectReason}>Previous rejection: {r.boundary_rejection_reason}</Text> : null}
              {r.status === 'pending' ? (
                <>
                  <TextInput value={notes[r.farm_id] || ''} onChangeText={v => setNotes(prev => ({...prev,[r.farm_id]:v}))}
                    placeholder="Reviewer rationale (minimum 10 characters, required for every decision)" placeholderTextColor="#777"
                    multiline style={styles.input} />
                  <View style={styles.actions}>
                    <Pressable disabled={acting === r.farm_id} onPress={() => review(r.farm_id,'approve')} style={[styles.action,styles.approve]}>
                      {acting === r.farm_id ? <ActivityIndicator color="#000" /> : <Text style={styles.actionDark}>APPROVE</Text>}
                    </Pressable>
                    <Pressable disabled={acting === r.farm_id} onPress={() => review(r.farm_id,'reject')} style={[styles.action,styles.reject]}>
                      <Text style={styles.actionLight}>REJECT</Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
              {r.status === 'approved' ? (
                <>
                  <TextInput value={notes[r.farm_id] || ''} onChangeText={v => setNotes(prev => ({ ...prev, [r.farm_id]: v }))}
                    placeholder="Reason for invalidation (minimum 10 characters)" placeholderTextColor="#777" multiline style={styles.input} />
                  <Pressable disabled={acting === r.farm_id} onPress={() => invalidate(r.farm_id)} style={[styles.action, styles.reject, { marginTop: 8 }]} >
                    {acting === r.farm_id ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionLight}>INVALIDATE APPROVED BOUNDARY</Text>}
                  </Pressable>
                </>
              ) : null}
            </View>
          );
        })}
        <View style={{height:50}} />
      </ScrollView>
    </View>
  );
}

function Metric({label,value,styles}: any) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}

const createStyles = (p: any) => StyleSheet.create({
  container:{flex:1,backgroundColor:p.obsidian},
  blocked:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:p.obsidian},
  blockedTxt:{fontSize:20,fontWeight:'900',color:'#ff3b5c'},
  header:{paddingHorizontal:20,paddingTop:58,paddingBottom:14},
  back:{fontSize:11,fontWeight:'900',color:p.textMuted,letterSpacing:1.4,marginBottom:12},
  title:{fontSize:25,fontWeight:'900',color:p.text},
  sub:{fontSize:11,color:p.textMuted,marginTop:5},
  tabs:{flexDirection:'row',paddingHorizontal:16,gap:5,marginBottom:8},
  tab:{flex:1,paddingVertical:9,borderRadius:8,backgroundColor:p.surface,borderWidth:1,borderColor:p.border,alignItems:'center'},
  tabActive:{backgroundColor:p.neon,borderColor:p.neon},
  tabText:{fontSize:9,fontWeight:'900',color:'#aaa'},
  content:{paddingHorizontal:16,paddingTop:8},
  empty:{textAlign:'center',color:p.textMuted,paddingVertical:38,fontSize:13},
  error:{color:'#ff526b',padding:12},
  card:{backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderLeftWidth:4,borderRadius:12,padding:14,marginBottom:12},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  farmName:{fontSize:15,fontWeight:'900',color:p.text,flex:1},
  badge:{fontSize:8,fontWeight:'900',borderWidth:1,borderRadius:5,paddingHorizontal:7,paddingVertical:4},
  meta:{fontSize:10,color:p.textMuted,marginTop:6},
  evidenceMap:{height:180,borderRadius:10,marginTop:10,overflow:'hidden'},
  metrics:{flexDirection:'row',gap:8,marginTop:12,marginBottom:4},
  metric:{flex:1,backgroundColor:p.obsidian,borderRadius:8,padding:9},
  metricValue:{fontSize:13,fontWeight:'900',color:p.text},
  metricLabel:{fontSize:8,color:p.textMuted,marginTop:4,fontWeight:'800'},
  rejectReason:{fontSize:10,color:'#ff526b',marginTop:8},
  auditBlock:{marginTop:12,padding:10,borderRadius:8,backgroundColor:p.obsidian,borderWidth:1,borderColor:p.border},
  auditTitle:{fontSize:9,fontWeight:'900',letterSpacing:0.8,color:p.neon,marginBottom:8},
  auditEvent:{paddingVertical:7,borderTopWidth:1,borderTopColor:p.border},
  auditEventTitle:{fontSize:10,fontWeight:'900',color:p.text},
  input:{backgroundColor:p.obsidian,color:p.text,borderWidth:1,borderColor:p.border,borderRadius:8,padding:10,minHeight:44,marginTop:12,fontSize:11},
  actions:{flexDirection:'row',gap:8,marginTop:10},
  action:{flex:1,paddingVertical:12,borderRadius:8,alignItems:'center'},
  approve:{backgroundColor:p.neon},
  reject:{backgroundColor:'#9f2037'},
  actionDark:{color:'#000',fontWeight:'900',fontSize:10},
  actionLight:{color:'#fff',fontWeight:'900',fontSize:10},
});
