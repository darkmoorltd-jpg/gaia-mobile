import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase } from 'src/api/supabase';
import { useAuth } from 'src/store/auth';
import { useTheme } from 'src/theme';

type Movement = { id: string; status: string; driver_id: string | null; origin_location: string | null; destination_location: string | null; };
type WarehouseUnit = { id: string; unit_name: string; company_id: string; geofence_lat: number | null; geofence_lon: number | null; geofence_radius_m: number | null; warehouse_companies?: { company_name: string; verification_status: string; verified_at: string | null } | null; };

export default function AdminDriverRouteGeofence() {
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseUnit[]>([]);
  const [movementId, setMovementId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [waypoints, setWaypoints] = useState('');
  const [routeSource, setRouteSource] = useState<'verified_provider' | 'dispatcher_verified'>('dispatcher_verified');
  const [routeReference, setRouteReference] = useState('');
  const [routeRationale, setRouteRationale] = useState('');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [radius, setRadius] = useState('150');
  const [locationSource, setLocationSource] = useState<'physical_site_survey' | 'verified_site_gps' | 'government_registry'>('physical_site_survey');
  const [geofenceEvidence, setGeofenceEvidence] = useState('');
  const [geofenceRationale, setGeofenceRationale] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true); setError('');
    try {
      const [m, w] = await Promise.all([
        supabase.from('batch_movements').select('id,status,driver_id,origin_location,destination_location')
          .in('status', ['assigned', 'in_transit']).not('driver_id', 'is', null).order('dispatched_at', { ascending: false }).limit(100),
        supabase.from('warehouse_units').select('id,unit_name,company_id,geofence_lat,geofence_lon,geofence_radius_m,warehouse_companies(company_name,verification_status,verified_at)')
          .order('unit_name').limit(200),
      ]);
      if (m.error) throw m.error;
      if (w.error) throw w.error;
      setMovements((m.data || []) as Movement[]);
      setWarehouses((w.data || []) as unknown as WarehouseUnit[]);
    } catch (e: any) { setError(e?.message || 'Could not load route and warehouse administration data.'); }
    finally { setLoading(false); }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const saveRoute = async () => {
    if (!movementId || !routeReference.trim() || routeRationale.trim().length < 10) {
      Alert.alert('Missing route review data', 'Select a live assigned movement and provide source reference and a rationale of at least 10 characters.'); return;
    }
    let parsed: unknown;
    try { parsed = JSON.parse(waypoints); } catch { Alert.alert('Invalid route', 'Waypoints must be valid JSON: an ordered array of {"lat": number, "lon": number}.'); return; }
    if (!Array.isArray(parsed) || parsed.length < 2 || parsed.length > 500) {
      Alert.alert('Invalid route', 'Provide 2–500 ordered waypoints from a verified route source.'); return;
    }
    setSaving(true);
    try {
      const { error: rpcError } = await supabase.rpc('gaia_set_driver_route_baseline', {
        p_movement_id: movementId, p_waypoints: parsed, p_route_source: routeSource,
        p_source_reference: routeReference.trim(), p_rationale: routeRationale.trim(),
      });
      if (rpcError) throw rpcError;
      Alert.alert('Route baseline saved', 'The route configuration and administrative rationale were recorded in the immutable audit trail.');
      setWaypoints(''); setRouteReference(''); setRouteRationale(''); await load();
    } catch (e: any) { Alert.alert('Route baseline rejected', e?.message || 'The server rejected this route.'); }
    finally { setSaving(false); }
  };

  const saveGeofence = async () => {
    const nlat = Number(lat), nlon = Number(lon), nradius = Number(radius);
    if (!unitId || !Number.isFinite(nlat) || !Number.isFinite(nlon) || !Number.isInteger(nradius)
      || !geofenceEvidence.trim() || geofenceRationale.trim().length < 10) {
      Alert.alert('Missing geofence evidence', 'Select a warehouse and enter valid coordinates, radius, evidence reference and rationale.'); return;
    }
    setSaving(true);
    try {
      const { error: rpcError } = await supabase.rpc('gaia_set_warehouse_geofence', {
        p_warehouse_unit_id: unitId, p_lat: nlat, p_lon: nlon, p_radius_m: nradius,
        p_location_source: locationSource, p_evidence_reference: geofenceEvidence.trim(),
        p_rationale: geofenceRationale.trim(),
      });
      if (rpcError) throw rpcError;
      Alert.alert('Geofence provisioned', 'Coordinates were saved with provenance and an immutable audit record. This is an advisory arrival signal, not warehouse receipt.');
      setLat(''); setLon(''); setGeofenceEvidence(''); setGeofenceRationale(''); await load();
    } catch (e: any) { Alert.alert('Geofence rejected', e?.message || 'The server rejected this geofence.'); }
    finally { setSaving(false); }
  };

  const disableGeofence = async () => {
    if (!unitId || geofenceRationale.trim().length < 10) {
      Alert.alert('Review rationale required', 'Select a warehouse and enter a rationale of at least 10 characters.'); return;
    }
    setSaving(true);
    try {
      const { error: rpcError } = await supabase.rpc('gaia_disable_warehouse_geofence', {
        p_warehouse_unit_id: unitId, p_rationale: geofenceRationale.trim(),
      });
      if (rpcError) throw rpcError;
      Alert.alert('Geofence disabled', 'The change was recorded in the immutable audit trail.'); await load();
    } catch (e: any) { Alert.alert('Disable rejected', e?.message || 'The server rejected this action.'); }
    finally { setSaving(false); }
  };

  const selectedUnit = warehouses.find(w => w.id === unitId);
  const verified = selectedUnit?.warehouse_companies?.verification_status === 'verified' && !!selectedUnit?.warehouse_companies?.verified_at;
  const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: palette.obsidian, padding: 18 },
    title: { color: palette.text, fontSize: 23, fontWeight: '800', marginBottom: 6 },
    sub: { color: palette.textMuted, fontSize: 13, lineHeight: 19, marginBottom: 16 },
    card: { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14 },
    heading: { color: palette.text, fontSize: 17, fontWeight: '800', marginBottom: 8 },
    label: { color: palette.textMuted, fontSize: 12, marginTop: 10, marginBottom: 5 },
    input: { color: palette.text, borderColor: palette.border, borderWidth: 1, borderRadius: 9, padding: 11, minHeight: 44 },
    multiline: { minHeight: 110, textAlignVertical: 'top' },
    item: { padding: 11, borderWidth: 1, borderColor: palette.border, borderRadius: 9, marginTop: 7 },
    selected: { borderColor: palette.neon, backgroundColor: palette.surface },
    itemText: { color: palette.text, fontSize: 13 },
    muted: { color: palette.textMuted, fontSize: 12, marginTop: 4 },
    button: { backgroundColor: palette.neon, padding: 13, borderRadius: 10, alignItems: 'center', marginTop: 14 },
    buttonText: { color: '#06110B', fontWeight: '800' },
    danger: { borderColor: '#E05A5A', borderWidth: 1, padding: 12, borderRadius: 10, alignItems: 'center', marginTop: 9 },
    dangerText: { color: '#E05A5A', fontWeight: '800' },
    warning: { color: '#F0B45A', fontSize: 12, lineHeight: 18, marginTop: 8 },
  });

  return <ScrollView style={styles.page} contentContainerStyle={{ paddingBottom: 40 }}>
    <Text style={styles.title}>Driver Route & Geofence Admin</Text>
    <Text style={styles.sub}>Configure only routes and warehouse coordinates backed by verifiable source evidence. Server-side admin authorization and immutable audit records apply.</Text>
    {loading ? <ActivityIndicator color={palette.neon} /> : null}
    {error ? <Text style={styles.warning}>{error}</Text> : null}
    <View style={styles.card}>
      <Text style={styles.heading}>1. Route baseline</Text>
      <Text style={styles.sub}>Choose a real assigned/in-transit movement. Waypoints must come from a verified routing provider or a dispatcher-verified route; do not enter illustrative coordinates.</Text>
      {movements.map(m => <Pressable key={m.id} style={[styles.item, movementId === m.id && styles.selected]} onPress={() => setMovementId(m.id)}>
        <Text style={styles.itemText}>{m.origin_location || 'Origin not recorded'} → {m.destination_location || 'Destination not recorded'}</Text>
        <Text style={styles.muted}>{m.status} · Driver {m.driver_id?.slice(0, 8)}… · {m.id.slice(0, 8)}…</Text>
      </Pressable>)}
      {!movements.length ? <Text style={styles.warning}>No active assigned movements are available. Do not create test movements to bypass this gate.</Text> : null}
      <Text style={styles.label}>Route source</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['dispatcher_verified', 'verified_provider'] as const).map(v => <Pressable key={v} style={[styles.item, { flex: 1 }, routeSource === v && styles.selected]} onPress={() => setRouteSource(v)}><Text style={styles.itemText}>{v === 'dispatcher_verified' ? 'Dispatcher verified' : 'Verified provider'}</Text></Pressable>)}
      </View>
      <Text style={styles.label}>Ordered waypoint JSON</Text>
      <TextInput value={waypoints} onChangeText={setWaypoints} multiline placeholder={'[{"lat": ..., "lon": ...}, {"lat": ..., "lon": ...}]'} placeholderTextColor={palette.textMuted} style={[styles.input, styles.multiline]} autoCapitalize="none" />
      <Text style={styles.label}>Source reference (route URL, ticket or evidence ID)</Text>
      <TextInput value={routeReference} onChangeText={setRouteReference} style={styles.input} placeholder="Verified source reference" placeholderTextColor={palette.textMuted} />
      <Text style={styles.label}>Administrative rationale</Text>
      <TextInput value={routeRationale} onChangeText={setRouteRationale} style={styles.input} placeholder="Why this route is approved" placeholderTextColor={palette.textMuted} />
      <Pressable disabled={saving} onPress={saveRoute} style={[styles.button, saving && { opacity: 0.5 }]}><Text style={styles.buttonText}>{saving ? 'Saving…' : 'Save audited route baseline'}</Text></Pressable>
    </View>
    <View style={styles.card}>
      <Text style={styles.heading}>2. Warehouse geofence</Text>
      <Text style={styles.sub}>A geofence is an arrival candidate only. It must never create a delivery, receipt or inventory posting.</Text>
      {warehouses.map(w => <Pressable key={w.id} style={[styles.item, unitId === w.id && styles.selected]} onPress={() => setUnitId(w.id)}>
        <Text style={styles.itemText}>{w.unit_name} · {w.warehouse_companies?.company_name || 'Unknown company'}</Text>
        <Text style={styles.muted}>{w.warehouse_companies?.verification_status || 'verification unknown'} · {w.geofence_lat == null ? 'Not configured' : `${w.geofence_lat}, ${w.geofence_lon} · ${w.geofence_radius_m}m`}</Text>
      </Pressable>)}
      {selectedUnit && !verified ? <Text style={styles.warning}>This warehouse company is not formally verified. The database will reject geofence provisioning.</Text> : null}
      <Text style={styles.label}>Latitude</Text><TextInput value={lat} onChangeText={setLat} keyboardType="decimal-pad" style={styles.input} placeholder="Verified site latitude" placeholderTextColor={palette.textMuted} />
      <Text style={styles.label}>Longitude</Text><TextInput value={lon} onChangeText={setLon} keyboardType="decimal-pad" style={styles.input} placeholder="Verified site longitude" placeholderTextColor={palette.textMuted} />
      <Text style={styles.label}>Radius in metres (25–1000)</Text><TextInput value={radius} onChangeText={setRadius} keyboardType="number-pad" style={styles.input} />
      <Text style={styles.label}>Coordinate provenance</Text>
      {(['physical_site_survey', 'verified_site_gps', 'government_registry'] as const).map(v => <Pressable key={v} style={[styles.item, locationSource === v && styles.selected]} onPress={() => setLocationSource(v)}><Text style={styles.itemText}>{v.replaceAll('_', ' ')}</Text></Pressable>)}
      <Text style={styles.label}>Evidence reference</Text><TextInput value={geofenceEvidence} onChangeText={setGeofenceEvidence} style={styles.input} placeholder="Survey report / evidence record ID" placeholderTextColor={palette.textMuted} />
      <Text style={styles.label}>Administrative rationale</Text><TextInput value={geofenceRationale} onChangeText={setGeofenceRationale} style={styles.input} placeholder="Reason for provisioning or disabling" placeholderTextColor={palette.textMuted} />
      <Pressable disabled={saving || !verified} onPress={saveGeofence} style={[styles.button, (saving || !verified) && { opacity: 0.45 }]}><Text style={styles.buttonText}>Provision / update geofence</Text></Pressable>
      <Pressable disabled={saving || !selectedUnit || selectedUnit.geofence_lat == null} onPress={disableGeofence} style={[styles.danger, (saving || !selectedUnit || selectedUnit.geofence_lat == null) && { opacity: 0.45 }]}><Text style={styles.dangerText}>Disable selected geofence</Text></Pressable>
    </View>
    <Pressable onPress={load} style={styles.item}><Text style={styles.itemText}>Refresh operational data</Text></Pressable>
  </ScrollView>;
}
