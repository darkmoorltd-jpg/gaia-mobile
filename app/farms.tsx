import React, { useCallback, useState } from 'react';
import {
  View, Text, TextInput, Modal, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert, RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';
import { naira } from 'src/utils/marketplace'; // using existing util if available, or fallback

export default function FarmsList() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const { user } = useAuth();

  const [farms, setFarms] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [ref, setRef] = useState(false);
  const [editingFarm, setEditingFarm] = useState<any>(null);
  const [editedName, setEditedName] = useState('');
  const [savingName, setSavingName] = useState(false);

  // Load farms every time the screen comes into focus
  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    try {
      const { error: primaryFarmError } = await supabase.rpc('gaia_ensure_primary_farmer_farm');
      if (primaryFarmError) throw primaryFarmError;
      const [
        { data: plotData, error: plotError },
        { data: legacyFarms, error: farmError },
        { data: plotRegistry, error: registryError },
        { data: agentFarms, error: agentFarmError },
        { data: farmerRegistry, error: farmerRegistryError },
        { data: userProfile, error: profileError },
      ] = await Promise.all([
        supabase.rpc('gaia_list_accessible_farm_plots'),
        supabase.from('farms').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.from('farm_plots').select('farm_id').eq('farmer_id', user.id),
        supabase.from('farmer_farms').select('*').eq('farmer_user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase.from('farmer_registry').select('state,lga,community,ward,primary_crops,crop,land_area_hectares,farm_size_acres')
          .eq('user_id', user.id).maybeSingle(),
        supabase.from('user_profiles').select('country_code,operating_country_code,operating_state,operating_lga,ward')
          .eq('user_id', user.id).maybeSingle(),
      ]);
      if (plotError) throw plotError;
      if (farmError) throw farmError;
      if (registryError) throw registryError;
      if (agentFarmError) throw agentFarmError;
      if (farmerRegistryError) throw farmerRegistryError;
      if (profileError) throw profileError;

      const plots = Array.isArray(plotData) ? plotData : [];
      const allAgentRows = Array.isArray(agentFarms) ? agentFarms : [];
      const agentRows = allAgentRows.filter((f: any) => !f.is_archived);
      const location = {
        country_code: userProfile?.operating_country_code || userProfile?.country_code || null,
        state: farmerRegistry?.state || userProfile?.operating_state || null,
        lga: farmerRegistry?.lga || userProfile?.operating_lga || null,
        community: farmerRegistry?.community || null,
        ward: farmerRegistry?.ward || userProfile?.ward || null,
      };
      const linkedPlotIds = new Set(agentRows.map((f: any) => f.satellite_plot_id).filter(Boolean));
      const agentSatelliteFarmIds = new Set(agentRows.map((f: any) => f.satellite_farm_id).filter(Boolean));
      const representedFarmIds = new Set([
        ...(plotRegistry || []).map((p: any) => p.farm_id),
        ...Array.from(agentSatelliteFarmIds),
      ]);
      const visiblePlots = plots
        .filter((p: any) => !linkedPlotIds.has(p.plot_id) && !agentSatelliteFarmIds.has(p.farm_id))
        .map((p: any) => ({ ...location, ...p }));
      const agentFarmIds = new Set(allAgentRows.map((f: any) => f.id));
      const legacy = (legacyFarms || [])
        .filter((f: any) => !representedFarmIds.has(f.id) && !agentFarmIds.has(f.source_farmer_farm_id))
        .map((f: any) => ({ ...location, ...f, is_legacy_farm: true }));

      setFarms([
        ...visiblePlots.map((p: any) => ({
          ...p,
          id: p.plot_id,
          name: p.plot_name || p.farm_name || 'Farm plot',
          is_plot: true,
        })),
        ...agentRows.map((f: any) => {
          const canonicalFarm = (legacyFarms || []).find((candidate: any) =>
            candidate.id === f.satellite_farm_id || candidate.source_farmer_farm_id === f.id
          );
          return ({
          ...f,
          id: f.satellite_plot_id || f.id,
          farmer_farm_id: f.id,
          farm_id: f.satellite_farm_id,
          plot_id: f.satellite_plot_id,
          name: f.name || 'Agent-registered farm',
          crop: farmerRegistry?.primary_crops || farmerRegistry?.crop || null,
          area_hectares: f.polygon_area_hectares ?? (f.is_primary ? (
            Number(farmerRegistry?.land_area_hectares || 0) > 0
              ? Number(farmerRegistry?.land_area_hectares)
              : Number(farmerRegistry?.farm_size_acres || 0) > 0
                ? Number(farmerRegistry?.farm_size_acres) * 0.40468564224
                : null
          ) : null),
          area_is_reported: f.polygon_area_hectares == null && !!f.is_primary && (
            Number(farmerRegistry?.land_area_hectares || 0) > 0 || Number(farmerRegistry?.farm_size_acres || 0) > 0
          ),
          polygon: f.polygon_geojson,
          ...location,
          country_code: f.country_code || canonicalFarm?.country_code || location.country_code,
          state: f.state || canonicalFarm?.state || location.state,
          lga: f.lga || canonicalFarm?.lga || location.lga,
          community: f.community || canonicalFarm?.community || location.community,
          ward: f.ward || canonicalFarm?.ward || location.ward,
          boundary_status: f.boundary_status,
          is_agent_farm: true,
          is_plot: !!f.satellite_plot_id,
          satellite_farm_id: f.satellite_farm_id,
          satellite_plot_id: f.satellite_plot_id,
        });
        }),
        ...legacy,
      ]);
    } catch (e: any) {
      Alert.alert('Error', 'Could not load farms: ' + e.message);
    } finally {
      setBusy(false);
      setRef(false);
    }
  }, [user]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = () => {
    setRef(true);
    load();
  };


  const saveFarmName = async () => {
    const name = editedName.trim();
    if (!editingFarm || !name) {
      Alert.alert('Farm name required', 'Enter a name before saving.');
      return;
    }
    setSavingName(true);
    try {
      if (editingFarm.is_agent_farm) {
        const { error } = await supabase.from('farmer_farms')
          .update({ name, updated_at: new Date().toISOString() })
          .eq('id', editingFarm.farmer_farm_id).eq('farmer_user_id', user?.id);
        if (error) throw error;
      } else if (editingFarm.is_plot) {
        const { error: plotError } = await supabase.from('farm_plots')
          .update({ plot_name: name, updated_at: new Date().toISOString() })
          .eq('id', editingFarm.id).eq('farmer_id', user?.id);
        if (plotError) throw plotError;
        const { error: farmError } = await supabase.from('farms')
          .update({ name, updated_at: new Date().toISOString() })
          .eq('id', editingFarm.farm_id).eq('user_id', user?.id);
        if (farmError) throw farmError;
      } else {
        const { error } = await supabase.from('farms')
          .update({ name, updated_at: new Date().toISOString() })
          .eq('id', editingFarm.id).eq('user_id', user?.id);
        if (error) throw error;
      }
      setEditingFarm(null);
      await load();
    } catch (e: any) {
      Alert.alert('Could not rename farm', e?.message || 'Please try again.');
    } finally {
      setSavingName(false);
    }
  };

  const deleteFarm = (id: string, name: string, isPlot = false, agentFarmId?: string) => {
    const archiveOnly = !!agentFarmId || isPlot;
    Alert.alert(archiveOnly ? 'Archive Farm?' : 'Delete Farm?', archiveOnly
      ? `Archive "${name}" from your active farm list? Its verification and satellite history will be retained.`
      : `Are you sure you want to delete "${name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: archiveOnly ? 'Archive' : 'Delete', style: 'destructive', onPress: async () => {
        try {
          if (agentFarmId) {
            const { error } = await supabase.rpc('gaia_archive_my_farmer_farm', {
              p_farmer_farm_id: agentFarmId,
            });
            if (error) throw error;
          } else if (isPlot) {
            const { error } = await supabase.from('farm_plots')
              .update({ status: 'archived', is_active: false, updated_at: new Date().toISOString() })
              .eq('id', id).eq('farmer_id', user?.id);
            if (error) throw error;
          } else {
            const { error } = await supabase.from('farms').delete().eq('id', id).eq('user_id', user?.id);
            if (error) throw error;
          }
          await load();
        } catch (e: any) {
          Alert.alert('Could not delete farm', e?.message || 'Please try again.');
        }
      }},
    ]);
  };

  // Calculate hectares from boundary points array
  const getHectares = (boundary: any[]) => {
    if (!boundary || boundary.length < 3) return 0;
    // Simple Shoelace formula for area
    let area = 0;
    const R = 6378137; // Earth radius in meters
    for (let i = 0; i < boundary.length; i++) {
      const p1 = boundary[i];
      const p2 = boundary[(i + 1) % boundary.length];
      area += (p2.longitude - p1.longitude) * (2 + Math.sin(p1.latitude * Math.PI / 180) + Math.sin(p2.latitude * Math.PI / 180));
    }
    area = Math.abs(area * R * R / 2);
    return area / 10000; // Convert sq meters to hectares
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={ref} onRefresh={onRefresh} tintColor={palette.neon} />}
      >
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>BACK</Text>
        </Pressable>

        <View style={styles.headerRow}>
          <View>
            <Text style={styles.kicker}>YOUR LAND</Text>
            <Text style={styles.title}>My Farms</Text>
          </View>
          <Pressable onPress={() => router.push('/farm-mapping' as any)} style={styles.addBtn}>
            <Text style={styles.addBtnTxt}>+ ADD FARM</Text>
          </Pressable>
        </View>

        {busy && farms.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator color={palette.neon} />
            <Text style={styles.dim}>Loading your farms…</Text>
          </View>
        ) : farms.length === 0 ? (
          <View style={styles.empty}>
            <Text style={{ fontSize: 64, marginBottom: 16 }}>🗺️</Text>
            <Text style={styles.emptyTitle}>No farms mapped yet</Text>
            <Text style={styles.emptySub}>
              Map your farm boundary to unlock satellite monitoring, NDVI crop health, and BOA loan verification.
            </Text>
            <Pressable onPress={() => router.push('/farm-mapping' as any)} style={styles.emptyBtn}>
              <Text style={styles.emptyBtnTxt}>MAP YOUR FIRST FARM</Text>
            </Pressable>
          </View>
        ) : (
          farms.map((farm) => {
            const ha = Number(farm.area_hectares ?? farm.polygon_area_hectares ?? getHectares(farm.boundary || []));
            return (
              <Pressable
                key={farm.id}
                onPress={() => {
                  if (farm.is_agent_farm && (farm.boundary_status !== 'approved' || !farm.satellite_farm_id || !farm.satellite_plot_id)) {
                    Alert.alert(
                      'Satellite access pending',
                      farm.boundary_status === 'rejected'
                        ? 'The farm boundary was rejected. The agent must correct and resubmit it for Ministry review.'
                        : farm.boundary_status === 'invalidated'
                          ? 'This farm boundary was invalidated. Fresh GPS evidence and Ministry approval are required.'
                          : farm.boundary_status === 'not_submitted'
                            ? 'The farm is registered, but its boundary has not been mapped and submitted yet. An authorised GAIA Agent must map it before satellite analysis can start.'
                            : 'The farm boundary is awaiting Ministry approval. Satellite analysis unlocks after approval.'
                    );
                    return;
                  }
                  router.push({
                    pathname: '/satellite-intelligence',
                    params: farm.is_agent_farm
                      ? { plotId: farm.satellite_plot_id, farmId: farm.satellite_farm_id }
                      : farm.is_plot ? { plotId: farm.id, farmId: farm.farm_id } : { farmId: farm.id },
                  } as any);
                }}
                style={styles.card}
              >
                <View style={styles.cardIcon}>
                  <Text style={{ fontSize: 24 }}>🌾</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{farm.name || 'Unnamed Farm'}</Text>
                  <Text style={styles.cardSub}>
                    {farm.crop || 'Mixed Crops'} · {ha > 0 ? `${ha.toFixed(2)} ha${farm.area_is_reported ? ' reported' : ''}` : 'Area pending'}
                  </Text>
                  <Text style={styles.cardLoc}>
                    📍 {[farm.community, farm.ward, farm.lga, farm.state, countryName(farm.country_code || farm.country)].filter(Boolean).join(', ') || 'Location not provided'}
                  </Text>
                  {farm.is_agent_farm ? (
                    <Text style={styles.farmStatus}>
                      {farm.boundary_status === 'approved' && farm.satellite_farm_id && farm.satellite_plot_id
                        ? '● MINISTRY APPROVED · SATELLITE READY'
                        : farm.boundary_status === 'rejected'
                          ? '● REJECTED · RESUBMISSION REQUIRED'
                          : farm.boundary_status === 'invalidated'
                            ? '● INVALIDATED · FRESH EVIDENCE REQUIRED'
                            : '● REGISTERED · MINISTRY REVIEW PENDING'}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.actions}>
                  <Pressable onPress={(event) => { event.stopPropagation(); setEditingFarm(farm); setEditedName(farm.name || ''); }} style={styles.editBtn}>
                    <Text style={styles.editBtnTxt}>EDIT</Text>
                  </Pressable>
                  <Pressable onPress={(event) => { event.stopPropagation(); deleteFarm(farm.id, farm.name, !!farm.is_plot, farm.is_agent_farm ? farm.farmer_farm_id : undefined); }} style={styles.delBtn}>
                    <Text style={styles.delBtnTxt}>×</Text>
                  </Pressable>
                </View>
              </Pressable>
            );
          })
        )}
        <View style={{ height: 100 }} />
      <Modal visible={!!editingFarm} transparent animationType="fade" onRequestClose={() => setEditingFarm(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rename farm</Text>
            <TextInput value={editedName} onChangeText={setEditedName} placeholder="Enter farm name"
              placeholderTextColor={palette.textMuted} autoFocus maxLength={80} style={styles.nameInput} />
            <View style={styles.modalActions}>
              <Pressable onPress={() => setEditingFarm(null)} style={styles.cancelBtn}><Text style={styles.cancelTxt}>CANCEL</Text></Pressable>
              <Pressable onPress={saveFarmName} disabled={savingName} style={styles.saveBtn}>
                <Text style={styles.saveTxt}>{savingName ? 'SAVING…' : 'SAVE NAME'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      </ScrollView>
    </View>
  );
}

const countryName = (code?: string | null) => {
  if (!code) return null;
  const normalized = code.toUpperCase();
  if (normalized === 'NG') return 'Nigeria';
  try {
    const DisplayNames = (Intl as any).DisplayNames;
    return DisplayNames ? new DisplayNames(['en'], { type: 'region' }).of(normalized) || normalized : normalized;
  } catch {
    return normalized;
  }
};

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 2, color: p.neon },
  title: { fontSize: 32, fontWeight: '900', color: p.text, letterSpacing: -1, marginTop: 4 },
  addBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: p.neon },
  addBtnTxt: { fontSize: 12, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
  
  center: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  dim: { color: p.textMuted, fontSize: 13 },
  
  empty: { alignItems: 'center', padding: 30, marginTop: 40 },
  emptyTitle: { fontSize: 20, fontWeight: '900', color: p.text, marginBottom: 10 },
  emptySub: { fontSize: 13, color: p.textMuted, textAlign: 'center', lineHeight: 20, marginBottom: 24 },
  emptyBtn: { paddingHorizontal: 24, paddingVertical: 14, borderRadius: 12, backgroundColor: p.neon },
  emptyBtnTxt: { fontSize: 13, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },

  card: {
    flexDirection: 'row', alignItems: 'center', gap: 16,
    padding: 16, borderRadius: 16, backgroundColor: p.surface,
    borderWidth: 1, borderColor: p.border, marginBottom: 10,
  },
  cardIcon: {
    width: 50, height: 50, borderRadius: 12, backgroundColor: 'rgba(0,255,136,0.1)',
    alignItems: 'center', justifyContent: 'center',
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: p.text },
  cardSub: { fontSize: 12, color: p.neon, fontWeight: '600', marginTop: 2 },
  cardLoc: { fontSize: 11, color: p.textMuted, marginTop: 6 },
  farmStatus: { fontSize: 9, color: p.neon, fontWeight: '900', letterSpacing: 0.4, marginTop: 7 },
  actions: { alignItems: 'center', gap: 8 },
  editBtn: { paddingHorizontal: 9, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: p.neon },
  editBtnTxt: { fontSize: 9, color: p.neon, fontWeight: '900', letterSpacing: 0.5 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: p.surface, borderRadius: 18, borderWidth: 1, borderColor: p.border, padding: 20 },
  modalTitle: { color: p.text, fontSize: 20, fontWeight: '900', marginBottom: 16 },
  nameInput: { color: p.text, borderWidth: 1, borderColor: p.border, borderRadius: 10, padding: 13, fontSize: 15 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 11 },
  cancelTxt: { color: p.textMuted, fontSize: 10, fontWeight: '900' },
  saveBtn: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 9, backgroundColor: p.neon },
  saveTxt: { color: p.obsidian, fontSize: 10, fontWeight: '900' },
  delBtn: {
    width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,59,92,0.1)',
    alignItems: 'center', justifyContent: 'center',
  },
  delBtnTxt: { fontSize: 18, color: '#ff3b5c', fontWeight: '900', lineHeight: 20 },
});
