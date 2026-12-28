import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

type Choice = { id: string; label: string; owner_id?: string; company_id?: string; capacity_tonnes?: number; occupied_tonnes?: number };

export default function WarehouseAssignment() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [movements, setMovements] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<Choice[]>([]);
  const [units, setUnits] = useState<Choice[]>([]);
  const [selectedMovement, setSelectedMovement] = useState<any>(null);
  const [selectedWarehouse, setSelectedWarehouse] = useState<Choice | null>(null);
  const [selectedUnit, setSelectedUnit] = useState<Choice | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [picker, setPicker] = useState<'movement' | 'warehouse' | 'unit' | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const [movementResult, warehouseResult] = await Promise.all([
        supabase.from('batch_movements')
          .select('id,batch_id,status,quantity_kg,origin_location,destination_location,driver_id,created_at,batches!inner(batch_code,crop_name,farmer_id)')
          .eq('status', 'assigned')
          .is('warehouse_company_id', null)
          .is('dispatched_at', null)
          .eq('batches.farmer_id', user.id)
          .order('created_at', { ascending: false }),
        supabase.from('warehouse_companies')
          .select('id,company_name,owner_id,verification_status,supply_chain_partner_id')
          .eq('verification_status', 'approved')
          .not('registration_fee_paid_at', 'is', null)
          .not('supply_chain_partner_id', 'is', null)
          .order('company_name'),
      ]);
      if (movementResult.error) throw movementResult.error;
      if (warehouseResult.error) throw warehouseResult.error;
      setMovements(movementResult.data || []);
      setWarehouses((warehouseResult.data || []).map((w: any) => ({
        id: w.id, label: w.company_name, owner_id: w.owner_id,
      })));
    } catch (e: any) {
      Alert.alert('Assignment data unavailable', e.message || 'Could not load eligible movements and warehouses.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const chooseWarehouse = async (warehouse: Choice) => {
    setSelectedWarehouse(warehouse);
    setSelectedUnit(null);
    setPicker(null);
    const { data, error } = await supabase.from('warehouse_units')
      .select('id,company_id,unit_name,unit_type,state,lga,address,capacity_tonnes,occupied_tonnes,status')
      .eq('company_id', warehouse.id)
      .eq('status', 'active')
      .order('unit_name');
    if (error) return Alert.alert('Units unavailable', error.message);
    setUnits((data || []).map((u: any) => ({
      id: u.id,
      company_id: u.company_id,
      capacity_tonnes: Number(u.capacity_tonnes || 0),
      occupied_tonnes: Number(u.occupied_tonnes || 0),
      label: [u.unit_name, u.unit_type, u.lga, u.state].filter(Boolean).join(' · '),
    })));
  };

  const assign = async () => {
    if (!selectedMovement || !selectedWarehouse || !selectedUnit || !user?.id) {
      return Alert.alert('Incomplete assignment', 'Select a movement, verified warehouse and active unit.');
    }
    if (selectedUnit.company_id !== selectedWarehouse.id) {
      return Alert.alert('Invalid unit', 'The selected unit does not belong to this warehouse.');
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc('gaia_assign_movement_to_warehouse', {
        p_movement_id: selectedMovement.id,
        p_warehouse_company_id: selectedWarehouse.id,
        p_warehouse_unit_id: selectedUnit.id,
        p_receiver_id: selectedWarehouse.owner_id,
      });
      if (error) throw error;
      Alert.alert('Destination assigned', 'Warehouse owner is the authorized receiver. The destination is now locked before dispatch.');
      setSelectedMovement(null);
      setSelectedWarehouse(null);
      setSelectedUnit(null);
      await load();
    } catch (e: any) {
      Alert.alert('Assignment rejected', e.message || 'The server did not accept this destination.');
    } finally {
      setBusy(false);
    }
  };

  const movementLabel = (m: any) => `${m.batches?.batch_code || 'Batch'} · ${m.batches?.crop_name || 'Crop'} · ${Number(m.quantity_kg || 0).toLocaleString()} kg`;
  const options = picker === 'movement' ? movements.map(m => ({ id: m.id, label: movementLabel(m) }))
    : picker === 'warehouse' ? warehouses
    : units;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Warehouse Assignment</Text>
        <Text style={styles.sub}>Bind every dispatched load to a verified destination and accountable receiver before departure.</Text>

        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>PRE-DEPARTURE CONTROL</Text>
          <Text style={styles.noticeText}>Assignments are one-time and immutable after trip departure. This console assigns the warehouse owner as receiver; receiver-member selection is a later extension.</Text>
        </View>

        {loading ? <ActivityIndicator color={palette.neon} /> : null}
        <Text style={styles.label}>1 · MOVEMENT</Text>
        <Pressable style={styles.selector} onPress={() => setPicker('movement')}>
          <Text style={styles.selectorText}>{selectedMovement ? movementLabel(selectedMovement) : 'Select an assigned movement'}</Text>
        </Pressable>
        <Text style={styles.label}>2 · VERIFIED WAREHOUSE</Text>
        <Pressable style={styles.selector} onPress={() => setPicker('warehouse')}>
          <Text style={styles.selectorText}>{selectedWarehouse?.label || 'Select verified warehouse'}</Text>
        </Pressable>
        <Text style={styles.label}>3 · ACTIVE UNIT</Text>
        <Pressable style={styles.selector} disabled={!selectedWarehouse} onPress={() => setPicker('unit')}>
          <Text style={styles.selectorText}>{selectedUnit?.label || (selectedWarehouse ? 'Select active warehouse unit' : 'Choose warehouse first')}</Text>
        </Pressable>
        {selectedUnit ? <Text style={styles.helper}>Capacity: {selectedUnit.capacity_tonnes || 'Not recorded'} tonnes · Occupied: {selectedUnit.occupied_tonnes || 0} tonnes. Capacity is displayed, not yet reserved or enforced.</Text> : null}

        <Pressable style={[styles.primary, (!selectedMovement || !selectedWarehouse || !selectedUnit || busy) && { opacity: 0.45 }]} disabled={!selectedMovement || !selectedWarehouse || !selectedUnit || busy} onPress={assign}>
          {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryText}>LOCK DESTINATION & RECEIVER</Text>}
        </Pressable>
        <Pressable style={styles.secondary} onPress={load}><Text style={styles.secondaryText}>REFRESH ELIGIBLE MOVEMENTS</Text></Pressable>

        <Text style={styles.label}>ELIGIBLE MOVEMENTS · {movements.length}</Text>
        {movements.map(m => <View key={m.id} style={styles.card}><Text style={styles.cardTitle}>{movementLabel(m)}</Text><Text style={styles.helper}>{m.origin_location || 'Origin not recorded'} → {m.destination_location || 'Warehouse destination pending'}</Text></View>)}
        {!loading && movements.length === 0 ? <Text style={styles.empty}>No unassigned, pre-departure movements were found for this account.</Text> : null}
      </ScrollView>

      <Modal visible={!!picker} transparent animationType="slide" onRequestClose={() => setPicker(null)}>
        <View style={styles.modalBg}><View style={styles.modal}>
          <Text style={styles.modalTitle}>{picker === 'movement' ? 'Select movement' : picker === 'warehouse' ? 'Select verified warehouse' : 'Select active unit'}</Text>
          <ScrollView style={{ maxHeight: 420 }}>
            {options.map(option => <Pressable key={option.id} style={styles.option} onPress={() => {
              if (picker === 'movement') { setSelectedMovement(movements.find(m => m.id === option.id)); setPicker(null); }
              else if (picker === 'warehouse') chooseWarehouse(option);
              else { setSelectedUnit(option); setPicker(null); }
            }}><Text style={styles.optionText}>{option.label}</Text></Pressable>)}
            {options.length === 0 ? <Text style={styles.empty}>No eligible options.</Text> : null}
          </ScrollView>
          <Pressable onPress={() => setPicker(null)} style={styles.secondary}><Text style={styles.secondaryText}>CLOSE</Text></Pressable>
        </View></View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 58, paddingBottom: 48 },
  back: { color: p.textMuted, fontSize: 11, fontWeight: '900', marginBottom: 14 },
  title: { color: p.text, fontSize: 27, fontWeight: '900' },
  sub: { color: p.textMuted, fontSize: 13, lineHeight: 19, marginTop: 8, marginBottom: 18 },
  notice: { borderWidth: 1, borderColor: '#d69e2e', backgroundColor: 'rgba(214,158,46,0.08)', padding: 14, borderRadius: 12, marginBottom: 14 },
  noticeTitle: { color: '#f6c453', fontWeight: '900', fontSize: 10, letterSpacing: 1.5 },
  noticeText: { color: p.text, fontSize: 12, lineHeight: 18, marginTop: 6 },
  label: { color: p.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1.4, marginTop: 18, marginBottom: 7 },
  selector: { backgroundColor: p.surface, borderColor: p.border, borderWidth: 1, padding: 15, borderRadius: 10 },
  selectorText: { color: p.text, fontSize: 13, fontWeight: '700' },
  helper: { color: p.textMuted, fontSize: 11, lineHeight: 17, marginTop: 6 },
  primary: { backgroundColor: p.neon, padding: 16, borderRadius: 10, alignItems: 'center', marginTop: 24 },
  primaryText: { color: '#000', fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  secondary: { borderColor: p.border, borderWidth: 1, padding: 13, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  secondaryText: { color: p.text, fontWeight: '800', fontSize: 11 },
  card: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, padding: 13, borderRadius: 10, marginTop: 8 },
  cardTitle: { color: p.text, fontWeight: '800', fontSize: 13 },
  empty: { color: p.textMuted, textAlign: 'center', marginVertical: 22, fontSize: 12 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.82)', justifyContent: 'flex-end' },
  modal: { backgroundColor: p.abyss, padding: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  modalTitle: { color: p.text, fontSize: 18, fontWeight: '900', marginBottom: 12 },
  option: { paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: p.border },
  optionText: { color: p.text, fontSize: 13, fontWeight: '700' },
});
