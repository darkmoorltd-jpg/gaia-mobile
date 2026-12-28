import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert, ActivityIndicator } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import QRCode from 'react-native-qrcode-svg';
import { useRouter } from 'expo-router';
import { useTheme } from 'src/theme';
import { supabase } from 'src/api/supabase';

type BatchOption = {
  batch_id: string;
  batch_code: string;
  crop_name: string;
  harvest_date: string;
  quantity_kg: number;
  packaged_kg: number;
  available_kg: number;
};

const intentKey = (batchId: string, unitCode: string) =>
  `gaia_packaging_intent_v1:${batchId}:${unitCode.trim().toUpperCase()}`;

export default function ProcessorPackaging() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [selected, setSelected] = useState<BatchOption | null>(null);
  const [productName, setProductName] = useState('');
  const [sku, setSku] = useState('');
  const [unitCode, setUnitCode] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [uom, setUom] = useState('pack');
  const [netWeightKg, setNetWeightKg] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [created, setCreated] = useState<any>(null);

  const loadBatches = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('gaia_list_packaging_batches');
      if (error) throw error;
      if (!data?.ok) throw new Error('Could not load eligible source batches');
      setBatches(Array.isArray(data.batches) ? data.batches : []);
    } catch (error: any) {
      Alert.alert('Packaging access unavailable', error?.message || 'A verified processor account is required.');
      setBatches([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadBatches(); }, [loadBatches]);

  const serialize = async () => {
    if (!selected) return Alert.alert('Select a source batch', 'Choose an eligible farm-origin batch first.');
    const weight = Number(netWeightKg);
    const qty = Number(quantity);
    if (!productName.trim() || unitCode.trim().length < 3 || !Number.isFinite(weight) || weight <= 0
      || !Number.isFinite(qty) || qty <= 0 || !uom.trim()) {
      return Alert.alert('Packaging details incomplete', 'Enter product name, unique unit code, quantity, unit and positive net weight.');
    }
    if (weight > Number(selected.available_kg)) {
      return Alert.alert('Insufficient batch quantity', 'Net package weight exceeds the available source-batch balance.');
    }

    setBusy(true);
    setCreated(null);
    try {
      const key = intentKey(selected.batch_id, unitCode);
      let idempotencyKey = await AsyncStorage.getItem(key);
      if (!idempotencyKey) {
        idempotencyKey = `pack:${selected.batch_id}:${Date.now()}:${Math.random().toString(36).slice(2, 12)}`;
        await AsyncStorage.setItem(key, idempotencyKey);
      }

      const { data, error } = await supabase.rpc('gaia_serialize_product_unit', {
        p_batch_id: selected.batch_id,
        p_product_name: productName.trim(),
        p_sku: sku.trim() || null,
        p_unit_code: unitCode.trim(),
        p_quantity: qty,
        p_unit_of_measure: uom.trim(),
        p_net_weight_kg: weight,
        p_idempotency_key: idempotencyKey,
      });
      if (error) throw error;
      if (!data?.ok || !data?.product_unit_id || !data?.public_token) {
        throw new Error('Server did not confirm product serialization.');
      }
      await AsyncStorage.removeItem(key);
      setCreated(data);
      await loadBatches();
      Alert.alert('Product serialized', 'The server created a product unit and unique public QR token.');
    } catch (error: any) {
      Alert.alert('Serialization not confirmed', error?.message || 'Keep the same unit code and details when retrying an uncertain submission.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Product Serialization</Text>
        <Text style={styles.subtitle}>Create a consumer unit from a verified farm-origin batch. Each unit consumes a recorded net weight.</Text>
        <Pressable onPress={() => router.push('/product-lifecycle' as any)} style={{ backgroundColor: palette.surface, borderColor: palette.neon, borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 12 }}><Text style={{ color: palette.neon, fontWeight: '900', fontSize: 11 }}>OPEN PRODUCT LIFECYCLE OPERATIONS →</Text></Pressable>

        <Pressable onPress={() => router.push('/distribution-shipments' as any)} style={{ backgroundColor: palette.surface, borderColor: palette.neon, borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 12 }}><Text style={{ color: palette.neon, fontWeight: '900', fontSize: 11 }}>OPEN DISTRIBUTION & CUSTODY →</Text></Pressable>
        <Text style={styles.section}>ELIGIBLE SOURCE BATCHES</Text>
        {loading ? <ActivityIndicator color={palette.neon} /> : batches.length === 0 ? (
          <Text style={styles.empty}>No eligible batches are available. A verified processor account and approved farm-origin batch are required.</Text>
        ) : batches.map(batch => (
          <Pressable key={batch.batch_id} onPress={() => { setSelected(batch); setCreated(null); }}
            style={[styles.batchCard, selected?.batch_id === batch.batch_id && styles.selectedCard]}>
            <Text style={styles.batchCode}>{batch.batch_code}</Text>
            <Text style={styles.detail}>{batch.crop_name} · Harvested {batch.harvest_date}</Text>
            <Text style={styles.balance}>Available: {Number(batch.available_kg).toLocaleString()} kg</Text>
            <Text style={styles.detail}>Already packaged: {Number(batch.packaged_kg).toLocaleString()} kg / {Number(batch.quantity_kg).toLocaleString()} kg</Text>
          </Pressable>
        ))}

        <Text style={styles.section}>PACKAGE RECORD</Text>
        <TextInput value={productName} onChangeText={setProductName} placeholder="Consumer product name" placeholderTextColor={palette.textDim} style={styles.input} />
        <TextInput value={sku} onChangeText={setSku} placeholder="SKU (optional)" placeholderTextColor={palette.textDim} style={styles.input} autoCapitalize="characters" />
        <TextInput value={unitCode} onChangeText={setUnitCode} placeholder="Unique package code" placeholderTextColor={palette.textDim} style={styles.input} autoCapitalize="characters" />
        <View style={styles.row}>
          <TextInput value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" placeholder="Quantity" placeholderTextColor={palette.textDim} style={[styles.input, styles.half]} />
          <TextInput value={uom} onChangeText={setUom} placeholder="Unit (e.g. pack)" placeholderTextColor={palette.textDim} style={[styles.input, styles.half]} />
        </View>
        <TextInput value={netWeightKg} onChangeText={setNetWeightKg} keyboardType="decimal-pad" placeholder="Net product weight (kg)" placeholderTextColor={palette.textDim} style={styles.input} />
        <Text style={styles.warning}>Serialization is blocked unless the source farm is approved, the processor is verified and total packaged weight remains within the batch quantity.</Text>
        <Pressable onPress={() => void serialize()} disabled={busy || !selected} style={[styles.button, (busy || !selected) && styles.disabled]}>
          {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.buttonText}>SERIALIZE PRODUCT + CREATE QR TOKEN</Text>}
        </Pressable>

        {created ? (
          <View style={styles.result}>
            <Text style={styles.resultTitle}>SERIALIZATION CONFIRMED</Text>
            <Text style={styles.detail}>Unit: {created.unit_code}</Text>
            <Text style={styles.detail}>Product unit ID: {created.product_unit_id}</Text>
            <Text style={styles.detail}>Public QR token:</Text>
            <Text selectable style={styles.token}>{created.public_token}</Text>
            <View style={styles.qrFrame}>
              <QRCode value={`gaia://trace-batch?token=${created.public_token}`} size={190} />
            </View>
            <Text style={styles.warning}>The token is the QR payload. It does not independently certify authenticity or regulatory compliance.</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  content: { padding: 20, paddingTop: 56, paddingBottom: 48 },
  back: { color: p.textMuted, fontSize: 11, fontWeight: '800', marginBottom: 14 },
  title: { color: p.text, fontSize: 25, fontWeight: '900' },
  subtitle: { color: p.textMuted, fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 20 },
  section: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 1.5, marginTop: 18, marginBottom: 10 },
  batchCard: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 13, padding: 14, marginBottom: 9 },
  selectedCard: { borderColor: p.neon, borderWidth: 2 },
  batchCode: { color: p.text, fontWeight: '900', fontSize: 15 },
  detail: { color: p.textMuted, fontSize: 12, marginTop: 5 },
  balance: { color: p.neon, fontWeight: '800', fontSize: 13, marginTop: 8 },
  empty: { color: p.textMuted, fontSize: 13, lineHeight: 19, padding: 14, backgroundColor: p.surface, borderRadius: 12 },
  input: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, borderRadius: 11, padding: 14, marginBottom: 9 },
  row: { flexDirection: 'row', gap: 9 },
  half: { flex: 1 },
  warning: { color: p.textDim, fontSize: 11, lineHeight: 17, marginTop: 10 },
  button: { backgroundColor: p.neon, borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 16 },
  disabled: { opacity: 0.45 },
  buttonText: { color: p.obsidian, fontWeight: '900', fontSize: 11, letterSpacing: 0.5 },
  result: { marginTop: 20, backgroundColor: p.surface, borderWidth: 1, borderColor: p.neon, borderRadius: 14, padding: 15 },
  resultTitle: { color: p.neon, fontWeight: '900', fontSize: 12, marginBottom: 8 },
  token: { color: p.text, fontFamily: 'monospace', fontSize: 12, marginTop: 6 },
  qrFrame: { alignSelf: 'center', backgroundColor: '#FFFFFF', padding: 14, borderRadius: 12, marginTop: 14 },
});
