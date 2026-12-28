import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from 'src/theme';
import { supabase } from 'src/api/supabase';

type PublicTrace = {
  ok: boolean;
  error?: string;
  product?: {
    product_name?: string | null;
    sku?: string | null;
    unit_code?: string | null;
    quantity?: number | null;
    net_weight_kg?: number | null;
    unit_of_measure?: string | null;
    status?: string | null;
    packed_at?: string | null;
    sold_at?: string | null;
  };
  source?: {
    batch_code?: string | null;
    crop_name?: string | null;
    harvest_date?: string | null;
    quality_grade?: string | null;
    farm_boundary_approved?: boolean;
  };
  lifecycle?: Array<{ status: string; occurred_at: string }>;
  events?: Array<{
    event_type: string;
    occurred_at: string;
    quantity_kg?: number | null;
    location?: { name?: string | null; state?: string | null; lga?: string | null } | null;
  }>;
  recall?: { recall_code?: string; reason?: string; issued_at?: string } | null;
  notice?: string;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function TraceBatch() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const routeToken = Array.isArray(params.token) ? params.token[0] : params.token;

  const [token, setToken] = useState(routeToken || '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PublicTrace | null>(null);

  const trace = useCallback(async (value: string) => {
    const normalized = value.trim();
    if (!UUID_RE.test(normalized)) {
      Alert.alert('Invalid QR token', 'Enter the complete GAIA product QR token.');
      return;
    }

    setBusy(true);
    setResult(null);
    try {
      const { data, error } = await supabase.rpc('gaia_public_consumer_trace', {
        p_public_token: normalized,
      });
      if (error) throw error;
      const payload = data as PublicTrace;
      if (!payload?.ok) {
        Alert.alert('Product not found', 'This QR token is invalid, revoked, or not registered.');
        return;
      }
      setResult(payload);
    } catch (error: any) {
      Alert.alert('Trace unavailable', error?.message || 'Could not retrieve the public trace record.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (routeToken && UUID_RE.test(routeToken)) {
      setToken(routeToken);
      void trace(routeToken);
    }
  }, [routeToken, trace]);

  const product = result?.product;
  const source = result?.source;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Product Trace</Text>
        <Text style={styles.sub}>Scan or enter the unique token printed in the GAIA product QR code.</Text>

        <View style={styles.lookupRow}>
          <TextInput
            value={token}
            onChangeText={setToken}
            placeholder="GAIA public QR token"
            placeholderTextColor={palette.textDim}
            style={[styles.input, { flex: 1 }]}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Pressable onPress={() => void trace(token)} disabled={busy} style={styles.btn}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnTxt}>TRACE</Text>}
          </Pressable>
        </View>

        {result && product && source ? (
          <View style={styles.resultBox}>
            <Text style={styles.badge}>PUBLIC TRACE RECORD · NOT AN AUTHENTICITY CERTIFICATE</Text>
            <Text style={styles.batchCode}>{product.product_name || source.crop_name || 'Agricultural product'}</Text>
            <Text style={styles.cropName}>{product.quantity ?? '—'} {product.unit_of_measure || 'units'} · {product.status || 'status unavailable'}{product.net_weight_kg != null ? ` · ${Number(product.net_weight_kg).toLocaleString()} kg net` : ''}</Text>

            {result.recall ? (
              <View style={styles.recallAlert}>
                <Text style={styles.recallTitle}>PRODUCT RECALL NOTICE</Text>
                <Text style={styles.recallCode}>{result.recall.recall_code || 'Recall issued'}</Text>
                <Text style={styles.recallReason}>{result.recall.reason || 'This source batch is subject to a recall.'}</Text>
                {result.recall.issued_at ? <Text style={styles.recallDate}>Issued: {new Date(result.recall.issued_at).toLocaleString()}</Text> : null}
                <Text style={styles.recallInstruction}>Do not consume or distribute this product. Follow the recall instructions issued by the responsible authority.</Text>
              </View>
            ) : null}
            <Text style={styles.sectionLabel}>SOURCE BATCH</Text>
            <Text style={styles.detail}>Batch: {source.batch_code || 'Not recorded'}</Text>
            <Text style={styles.detail}>Crop: {source.crop_name || 'Not recorded'}</Text>
            <Text style={styles.detail}>Harvest date: {source.harvest_date || 'Not recorded'}</Text>
            <Text style={styles.detail}>Quality grade: {source.quality_grade || 'Not recorded'}</Text>
            <Text style={styles.detail}>Farm boundary: {source.farm_boundary_approved ? 'Ministry-approved record linked' : 'Not verified in the farm register'}</Text>
            {product.packed_at ? <Text style={styles.detail}>Packed: {new Date(product.packed_at).toLocaleString()}</Text> : null}
            {product.sold_at ? <Text style={styles.detail}>Sold: {new Date(product.sold_at).toLocaleString()}</Text> : null}

            <Text style={styles.sectionLabel}>PRODUCT LIFECYCLE</Text>
            {(result.lifecycle || []).length ? (result.lifecycle || []).map((event, index) => (
              <View key={`lifecycle-${index}`} style={styles.timelineRow}>
                <View style={styles.dot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.eventType}>{String(event.status || 'STATUS').replace(/_/g, ' ').toUpperCase()}</Text>
                  <Text style={styles.eventDate}>{event.occurred_at ? new Date(event.occurred_at).toLocaleString() : 'Time not recorded'}</Text>
                </View>
              </View>
            )) : <Text style={styles.detail}>No subsequent product lifecycle changes have been recorded.</Text>}

            <Text style={styles.sectionLabel}>PUBLIC CUSTODY EVENTS</Text>
            {(result.events || []).length ? (result.events || []).map((event, index) => (
              <View key={index} style={styles.timelineRow}>
                <View style={styles.dot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.eventType}>{String(event.event_type || 'EVENT').replace(/_/g, ' ').toUpperCase()}</Text>
                  <Text style={styles.eventDate}>{event.occurred_at ? new Date(event.occurred_at).toLocaleString() : 'Time not recorded'}</Text>
                  {event.location ? <Text style={styles.eventNotes}>{[event.location.name, event.location.lga, event.location.state].filter(Boolean).join(', ')}</Text> : null}
                  {event.quantity_kg != null ? <Text style={styles.eventDate}>Recorded quantity: {Number(event.quantity_kg).toLocaleString()} kg</Text> : null}
                </View>
              </View>
            )) : <Text style={styles.detail}>No consumer-visible custody events have been published for this batch.</Text>}
            <Text style={styles.notice}>{result.notice}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  sub: { fontSize: 13, color: p.textMuted, marginTop: 4, marginBottom: 20 },
  lookupRow: { flexDirection: 'row', gap: 8, marginBottom: 24 },
  input: { backgroundColor: p.surface, padding: 16, borderRadius: 12, color: p.text, borderWidth: 1, borderColor: p.border },
  btn: { backgroundColor: p.neon, paddingHorizontal: 20, borderRadius: 12, justifyContent: 'center' },
  btnTxt: { fontSize: 12, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
  resultBox: { backgroundColor: p.surface, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: p.neon },
  badge: { color: p.neon, fontSize: 11, fontWeight: '900', letterSpacing: 1, marginBottom: 12 },
  batchCode: { fontSize: 22, fontWeight: '900', color: p.text },
  cropName: { fontSize: 15, color: p.textMuted, marginTop: 4, marginBottom: 12 },
  sectionLabel: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1.5, marginTop: 20, marginBottom: 8 },
  detail: { fontSize: 13, color: p.text, marginBottom: 5 },
  timelineRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: p.neon, marginTop: 4 },
  eventType: { fontSize: 12, fontWeight: '900', color: p.text },
  eventNotes: { fontSize: 12, color: p.textMuted, marginTop: 3 },
  eventDate: { fontSize: 10, color: p.textDim, marginTop: 4 },
  notice: { color: p.textDim, fontSize: 11, lineHeight: 16, marginTop: 18 },
  recallAlert: { backgroundColor: '#431d25', borderColor: '#d94a5b', borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 14 },
  recallTitle: { color: '#ff9aa5', fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  recallCode: { color: '#fff', fontSize: 15, fontWeight: '900', marginTop: 7 },
  recallReason: { color: '#fff', fontSize: 12, lineHeight: 18, marginTop: 6 },
  recallDate: { color: '#ffc4ca', fontSize: 10, marginTop: 7 },
  recallInstruction: { color: '#fff', fontSize: 11, lineHeight: 16, fontWeight: '800', marginTop: 9 },
});
