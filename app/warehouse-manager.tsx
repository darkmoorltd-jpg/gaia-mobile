import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert, ActivityIndicator, Modal, Image } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';
import NotificationBell from 'src/components/NotificationBell';
import { usePushRegistration } from 'src/hooks/usePushRegistration';

export default function WarehouseManager() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  usePushRegistration(user);
  const styles = createStyles(palette);

  const [incoming, setIncoming] = useState<any[]>([]);
  const [canInspect, setCanInspect] = useState(false);
  const [busy, setBusy] = useState(true);

  // Modal
  const [selectedJob, setSelectedJob] = useState<any | null>(null);
  const [finalWeight, setFinalWeight] = useState('');
  const [varianceReason, setVarianceReason] = useState('');
  const [varianceEvidence, setVarianceEvidence] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [receiptIdempotencyKey, setReceiptIdempotencyKey] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    // Find jobs marked 'delivered' by the driver, awaiting receiver confirmation
    const { data } = await supabase.from('batch_movements')
      .select('*, batches(batch_code, crop_name), driver_profiles(license_number, user_profiles(first_name, last_name)), warehouse_companies(company_name), warehouse_units(unit_name)')
      .eq('status', 'delivered')
      .eq('assigned_receiver_id', user.id)
      .eq('payout_status', 'pending');
    if (data) setIncoming(data);
    setBusy(false);
  }, [user]);

  useFocusEffect(useCallback(() => {
    load();
    let alive = true;
    supabase.rpc('has_warehouse_role', { p_roles: ['warehouse_inspector','warehouse_admin','super_admin'] }).then(({ data }) => { if (alive) setCanInspect(data === true); });
    return () => { alive = false; };
  }, [load]));

  const pickSignature = async () => {
    const r = await ImagePicker.launchCameraAsync({ quality: 0.6 });
    if (!r.canceled) setSignature(r.assets[0].uri);
  };

  const pickVarianceEvidence = async () => {
    const r = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!r.canceled) setVarianceEvidence(r.assets[0].uri);
  };

  const confirmReceipt = async () => {
    const verifiedWeight = Number(finalWeight);
    if (!selectedJob || !signature || !finalWeight.trim() || !Number.isFinite(verifiedWeight) || verifiedWeight <= 0) {
      return Alert.alert('Invalid receipt', 'Enter a valid verified weight greater than zero and capture the receiver signature.');
    }
    const driverWeight = Number(selectedJob.quantity_kg) - Number(selectedJob.loss_kg || 0);
    const hasVariance = verifiedWeight !== driverWeight;
    if (hasVariance && (varianceReason.trim().length < 10 || !varianceEvidence)) {
      return Alert.alert('Variance evidence required', 'A weight difference requires a reason of at least 10 characters and a supporting photo.');
    }
    if (!hasVariance && (varianceReason.trim() || varianceEvidence)) {
      return Alert.alert('Remove variance evidence', 'Variance reason and evidence are only accepted when warehouse and driver weights differ.');
    }

    setBusy(true);
    try {
      // Upload evidence first. The database receipt transaction is not called unless this succeeds.
      const base64 = await FileSystem.readAsStringAsync(signature, { encoding: 'base64' as any });
      const storagePath = `sign-${selectedJob.id}-${Date.now()}.jpg`;
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const { error: uploadError } = await supabase.storage
        .from('receiver-signatures')
        .upload(storagePath, bytes, { contentType: 'image/jpeg', upsert: false });
      if (uploadError) throw uploadError;

      const { data: publicFile } = supabase.storage
        .from('receiver-signatures')
        .getPublicUrl(storagePath);
      if (!publicFile?.publicUrl) throw new Error('Could not resolve the uploaded signature evidence.');

      let varianceEvidenceUrl: string | null = null;
      if (hasVariance && varianceEvidence) {
        const varianceBase64 = await FileSystem.readAsStringAsync(varianceEvidence, { encoding: 'base64' as any });
        const varianceBinary = atob(varianceBase64);
        const varianceBytes = new Uint8Array(varianceBinary.length);
        for (let i = 0; i < varianceBinary.length; i++) varianceBytes[i] = varianceBinary.charCodeAt(i);
        const variancePath = `variance-${selectedJob.id}-${Date.now()}.jpg`;
        const { error: varianceUploadError } = await supabase.storage.from('receiver-signatures')
          .upload(variancePath, varianceBytes, { contentType: 'image/jpeg', upsert: false });
        if (varianceUploadError) throw varianceUploadError;
        varianceEvidenceUrl = supabase.storage.from('receiver-signatures').getPublicUrl(variancePath).data.publicUrl;
        if (!varianceEvidenceUrl) throw new Error('Could not resolve the variance evidence photo.');
      }

      // The database function owns the receipt state transition and payout queue.
      // Do not update batch_movements directly from the client.
      const { error: receiptError } = await supabase.rpc('gaia_receive_warehouse_movement', {
        p_movement_id: selectedJob.id,
        p_verified_weight_kg: verifiedWeight,
        p_signature_evidence_url: publicFile.publicUrl,
        p_idempotency_key: receiptIdempotencyKey,
        p_variance_reason: hasVariance ? varianceReason.trim() : null,
        p_variance_evidence_url: varianceEvidenceUrl,
      });
      if (receiptError) throw receiptError;

      Alert.alert('Receipt recorded', 'The receipt and inventory posting completed. Any eligible driver payout was queued by the server.');
      setShowModal(false);
      setSelectedJob(null);
      setSignature(null);
      setVarianceReason('');
      setVarianceEvidence(null);
      setReceiptIdempotencyKey(null);
      setFinalWeight('');
      await load();
    } catch (e: any) {
      Alert.alert('Receipt failed', e?.message || 'The receipt could not be recorded. No success was reported.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        {canInspect ? <Pressable onPress={() => router.push('/warehouse-inspection-queue' as any)} style={[styles.btn,{marginBottom:14}]}><Text style={styles.btnTxt}>🧭 INDEPENDENT INSPECTION TASKS</Text></Pressable> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={styles.title}>Incoming Deliveries</Text>
          <NotificationBell />
        </View>

        {busy && incoming.length === 0 ? <ActivityIndicator color={palette.neon} /> : null}
        {incoming.length === 0 && !busy ? <Text style={styles.empty}>No cargo awaiting confirmation.</Text> : null}

        {incoming.map((job) => (
          <View key={job.id} style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.batchCode}>{job.batches?.batch_code}</Text>
              <Text style={styles.status}>ARRIVED</Text>
            </View>
            <Text style={styles.meta}>Crop: {job.batches?.crop_name}</Text>
            <Text style={styles.meta}>Warehouse: {job.warehouse_companies?.company_name || 'Unassigned destination'}</Text>
            <Text style={styles.meta}>Receiving unit: {job.warehouse_units?.unit_name || 'Not linked'}</Text>
            <Text style={styles.meta}>Expected: {job.batches?.quantity_kg}kg</Text>
            <Text style={styles.meta}>Driver entered: {job.quantity_kg}kg</Text>
            <Text style={styles.meta}>Driver: {job.driver_profiles?.user_profiles?.first_name} ({job.driver_profiles?.license_number})</Text>

            <Pressable onPress={() => { setSelectedJob(job); setReceiptIdempotencyKey(`${job.id}:${user?.id}:${Date.now()}`); setFinalWeight(String(job.quantity_kg || '')); setVarianceReason(''); setVarianceEvidence(null); setShowModal(true); }} style={[styles.btn, { marginTop: 16 }]}>
              <Text style={styles.btnTxt}>📝 CONFIRM RECEIPT</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>

      <Modal visible={showModal} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Confirm Delivery</Text>
            <Text style={styles.meta}>Driver weight: {selectedJob?.quantity_kg}kg</Text>

            <Text style={styles.label}>VERIFIED WEIGHT (KG)</Text>
            <TextInput style={styles.input} keyboardType="numeric" value={finalWeight} onChangeText={setFinalWeight} placeholderTextColor="#666" />

            {Number(finalWeight) !== (Number(selectedJob?.quantity_kg || 0) - Number(selectedJob?.loss_kg || 0)) ? (
              <>
                <Text style={styles.label}>WEIGHT DISCREPANCY REASON * (MINIMUM 10 CHARACTERS)</Text>
                <TextInput style={styles.input} value={varianceReason} onChangeText={setVarianceReason} multiline placeholder="Explain the measured difference" placeholderTextColor="#666" />
                <Text style={styles.label}>DISCREPANCY SUPPORTING PHOTO *</Text>
                <Pressable onPress={pickVarianceEvidence} style={styles.photoBtn}>
                  {varianceEvidence ? <Image source={{ uri: varianceEvidence }} style={{ width: '100%', height: 100, borderRadius: 8 }} /> : <Text style={{ color: '#ffb300', fontWeight: '800' }}>📸 CAPTURE WEIGHT / SCALE EVIDENCE</Text>}
                </Pressable>
              </>
            ) : null}

            <Text style={styles.label}>RECEIVER SIGNATURE PHOTO *</Text>
            <Pressable onPress={pickSignature} style={styles.photoBtn}>
              {signature ? <Image source={{ uri: signature }} style={{ width: '100%', height: 100, borderRadius: 8 }} /> : <Text style={{ color: '#ffb300', fontWeight: '800' }}>📸 TAKE PHOTO OF SIGNED WAYBILL</Text>}
            </Pressable>

            <Pressable onPress={confirmReceipt} disabled={busy} style={[styles.btn, { marginTop: 20 }]}>
              {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnTxt}>CONFIRM RECEIPT & UPDATE STOCK</Text>}
            </Pressable>
            <Pressable onPress={() => setShowModal(false)} style={{ marginTop: 16, alignItems: 'center' }}>
              <Text style={{ color: '#888' }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 28, fontWeight: '900', color: p.text, marginBottom: 20 },
  empty: { color: p.textMuted, fontStyle: 'italic', textAlign: 'center', marginTop: 40 },
  card: { backgroundColor: p.surface, padding: 16, borderRadius: 14, marginBottom: 16, borderWidth: 1, borderColor: p.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  batchCode: { fontSize: 16, fontWeight: '900', color: p.text, fontFamily: 'monospace' },
  status: { fontSize: 10, fontWeight: '900', color: '#ffb300' },
  meta: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  btn: { backgroundColor: p.neon, paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  btnTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 20 },
  modalContent: { backgroundColor: '#222', padding: 20, borderRadius: 16 },
  modalTitle: { color: '#fff', fontSize: 20, fontWeight: '900', marginBottom: 12 },
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, marginBottom: 6, marginTop: 12 },
  input: { backgroundColor: p.obsidian, padding: 16, borderRadius: 10, color: p.text, borderWidth: 1, borderColor: p.border },
  photoBtn: { padding: 16, borderRadius: 10, borderWidth: 1, borderColor: '#ffb300', borderStyle: 'dashed', alignItems: 'center', backgroundColor: 'rgba(255,179,0,0.1)' },
});
