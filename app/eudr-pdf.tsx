import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { useTheme } from 'src/theme';
import { supabase } from 'src/api/supabase';

export default function EUDRPDF() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);

  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<any | null>(null);

  const load = async () => {
    if (!code.trim()) return;
    setBusy(true);
    const { data: batch } = await supabase
      .from('batches')
      .select('*, batch_events(*), batch_movements(*), container_batches(*, containers(*))')
      .eq('batch_code', code.trim().toUpperCase())
      .maybeSingle();

    if (!batch) {
      Alert.alert('Not Found', 'Batch not found');
      setBusy(false);
      return;
    }

    const { data: profile } = await supabase
      .from('user_profiles')
      .select('first_name, last_name, state, lga, phone')
      .eq('user_id', batch.farmer_id)
      .maybeSingle();

    setData({ ...batch, farmer: profile });
    setBusy(false);
  };

  const buildHtml = (b: any) => {
    const farmer = b.farmer || {};
    const farmerName = (farmer.first_name || '') + ' ' + (farmer.last_name || '');
    const container = (b.container_batches || [])[0]?.containers;
    const events = (b.batch_events || []).sort((a: any, x: any) => new Date(a.created_at).getTime() - new Date(x.created_at).getTime());

    return `
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  body { font-family: Helvetica, Arial, sans-serif; color: #111; padding: 40px; }
  .header { text-align: center; border-bottom: 3px solid #00c853; padding-bottom: 20px; margin-bottom: 30px; }
  .title { font-size: 28px; font-weight: 900; color: #00c853; margin: 0; }
  .subtitle { font-size: 12px; color: #666; margin-top: 6px; letter-spacing: 2px; }
  .badge { display: inline-block; background: #00c853; color: #fff; padding: 6px 16px; border-radius: 20px; font-size: 11px; font-weight: 900; letter-spacing: 1px; margin-top: 12px; }
  .section { margin-bottom: 24px; }
  .section-title { font-size: 14px; font-weight: 900; color: #00c853; letter-spacing: 1.5px; margin-bottom: 10px; border-bottom: 1px solid #e0e0e0; padding-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 8px 0; font-size: 12px; border-bottom: 1px solid #f0f0f0; vertical-align: top; }
  td.k { color: #666; width: 35%; }
  td.v { color: #111; font-weight: 600; }
  .footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; font-size: 10px; color: #888; text-align: center; }
  .timeline { margin-left: 4px; }
  .timeline-item { padding: 8px 0 8px 16px; border-left: 2px solid #00c853; position: relative; }
  .timeline-item::before { content: ''; position: absolute; left: -6px; top: 12px; width: 10px; height: 10px; background: #00c853; border-radius: 50%; }
  .timeline-type { font-size: 11px; font-weight: 900; color: #00c853; letter-spacing: 1px; }
  .timeline-note { font-size: 11px; color: #333; margin-top: 2px; }
  .timeline-date { font-size: 10px; color: #888; margin-top: 2px; }
</style>
</head>
<body>
  <div class="header">
    <h1 class="title">GAIA</h1>
    <div class="subtitle">EU DEFORESTATION REGULATION · TRACEABILITY EVIDENCE</div>
    <div class="badge">EVIDENCE REPORT · COMPLIANCE NOT DETERMINED</div>
  </div>

  <div class="section">
    <div class="section-title">BATCH IDENTIFICATION</div>
    <table>
      <tr><td class="k">Batch Code</td><td class="v">${b.batch_code}</td></tr>
      <tr><td class="k">Crop</td><td class="v">${b.crop_name}</td></tr>
      <tr><td class="k">Quantity</td><td class="v">${b.quantity_kg} kg</td></tr>
      <tr><td class="k">Quality Grade</td><td class="v">${b.quality_grade || 'A'}</td></tr>
      <tr><td class="k">Harvest Date</td><td class="v">${b.harvest_date}</td></tr>
    </table>
  </div>

  <div class="section">
    <div class="section-title">PRODUCER (FARMER)</div>
    <table>
      <tr><td class="k">Name</td><td class="v">${farmerName || '—'}</td></tr>
      <tr><td class="k">State / LGA</td><td class="v">${farmer.state || '—'} / ${farmer.lga || '—'}</td></tr>
      <tr><td class="k">Phone</td><td class="v">${farmer.phone || '—'}</td></tr>
      <tr><td class="k">Farm Location</td><td class="v">${b.location || '—'}</td></tr>
      <tr><td class="k">GPS Coordinates</td><td class="v">${b.gps_lat ? b.gps_lat.toFixed(6) : '—'}, ${b.gps_lon ? b.gps_lon.toFixed(6) : '—'}</td></tr>
    </table>
  </div>

  <div class="section">
    <div class="section-title">CHAIN OF CUSTODY</div>
    <div class="timeline">
      ${events.map((e: any) => `
        <div class="timeline-item">
          <div class="timeline-type">${(e.event_type || '').toUpperCase()}</div>
          <div class="timeline-note">${e.notes || ''}</div>
          <div class="timeline-date">${new Date(e.created_at).toLocaleString()}</div>
        </div>
      `).join('')}
    </div>
  </div>

  ${container ? `
  <div class="section">
    <div class="section-title">EXPORT DETAILS</div>
    <table>
      <tr><td class="k">Container Number</td><td class="v">${container.container_number}</td></tr>
      <tr><td class="k">Departure Port</td><td class="v">${container.departure_port || '—'}</td></tr>
      <tr><td class="k">Destination</td><td class="v">${container.destination_country || '—'}</td></tr>
      <tr><td class="k">Status</td><td class="v">${(container.status || '').toUpperCase()}</td></tr>
    </table>
  </div>
  ` : ''}

  <div class="section">
    <div class="section-title">DECLARATION</div>
    <p style="font-size: 11px; line-height: 1.6; color: #333;">
      This document compiles records currently available in GAIA; their accuracy and regulatory sufficiency have not been independently established. 
      The producer-submitted record states that the commodity was produced on the identified plot of land 
      No deforestation conclusion has been made by this report. The responsible operator must assess the relevant evidence under 
      Regulation (EU) 2023/1115. This document is not a statutory Due Diligence Statement and does not constitute regulatory approval.
    </p>
  </div>

  <div class="footer">
    Generated by GAIA · Darkmoor Ltd · ${new Date().toISOString().slice(0, 10)}<br>
    Verify at: https://gaia-mobile-docs.vercel.app/trace.html?batch=${b.batch_code}
  </div>
</body>
</html>`;
  };

  const generate = async () => {
    if (!data) return;
    setBusy(true);
    try {
      const html = buildHtml(data);
      const { uri } = await Print.printToFileAsync({ html });

      // EUDR-1.4: upload to the private farm namespace, then register server-verified metadata.
      let archivePath: string | null = null;
      let pendingPath: string | null = null;
      try {
        const farmId = data.source_farm_id;
        if (!farmId) throw new Error('This batch is not linked to a registered source farm. The PDF can be shared locally, but cannot enter the EUDR evidence registry.');

        const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' as any });
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

        const objectName = Date.now() + '-' + Math.random().toString(16).slice(2, 10) + '.pdf';
        const path = farmId + '/' + objectName;
        pendingPath = path;
        const { error: uploadError } = await supabase.storage
          .from('eudr-docs')
          .upload(path, bytes, { contentType: 'application/pdf', upsert: false });

        if (uploadError) throw uploadError;

        const { data: ingestion, error: ingestionError } = await supabase.functions.invoke('eudr-evidence-ingest', {
          body: {
            farm_id: farmId,
            batch_id: data.id,
            plot_id: null,
            storage_path: path,
            original_filename: 'GAIA-EUDR-' + String(data.batch_code).replace(/[^A-Za-z0-9._-]/g, '-') + '.pdf',
            evidence_type: 'production_record',
            source_type: 'platform_generated',
            source_name: 'GAIA traceability report',
            source_reference: data.batch_code,
            collected_at: new Date().toISOString(),
            metadata: { report_type: 'traceability_evidence_report', generated_by: 'GAIA Mobile' }
          }
        });
        if (ingestionError) throw ingestionError;
        if (!ingestion?.success || !ingestion?.evidence?.id) {
          throw new Error(ingestion?.error || 'Evidence registry did not confirm registration');
        }
        archivePath = ingestion.evidence.storage_path;
        pendingPath = null;
        console.log('[eudr] Evidence registered:', ingestion.evidence.id, ingestion.evidence.sha256_hex);
      } catch (e) {
        if (pendingPath) {
          try { await supabase.storage.from('eudr-docs').remove([pendingPath]); } catch (cleanupError) {
            console.warn('[eudr] orphan cleanup pending:', cleanupError);
          }
        }
        console.warn('[eudr] Evidence ingestion failed; PDF remains available for local sharing:', e);
      }

      setBusy(false);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: archivePath ? 'EUDR evidence PDF (registered privately)' : 'Share EUDR evidence PDF'
        });
      } else {
        Alert.alert('Generated', archivePath ? 'Evidence registered in private storage. Verification is still pending.' : 'PDF saved locally. It was not registered in the evidence registry: ' + uri);
      }
    } catch (e: any) {
      setBusy(false);
      Alert.alert('Failed', e.message);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>EUDR Document</Text>
        <Text style={styles.sub}>Generate a traceability evidence report. This is not a statutory EU Due Diligence Statement.</Text>

        <View style={styles.inputRow}>
          <TextInput value={code} onChangeText={setCode} placeholder="Batch code" placeholderTextColor={palette.textDim} style={[styles.input, { flex: 1 }]} autoCapitalize="characters" />
          <Pressable onPress={load} disabled={busy} style={styles.btn}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.btnTxt}>LOAD</Text>}
          </Pressable>
        </View>

        {data ? (
          <View style={styles.preview}>
            <Text style={styles.previewBatch}>{data.batch_code}</Text>
            <Text style={styles.previewMeta}>{data.crop_name} · {data.quantity_kg}kg</Text>
            <Text style={styles.previewMeta}>{(data.farmer?.first_name || '') + ' ' + (data.farmer?.last_name || '')}</Text>
            <Text style={styles.previewMeta}>{data.location}</Text>
            <Text style={styles.previewMeta}>Events: {(data.batch_events || []).length}</Text>
            {data.container_batches?.[0]?.containers ? (
              <Text style={styles.previewMeta}>Container: {data.container_batches[0].containers.container_number}</Text>
            ) : null}

            <Pressable onPress={generate} disabled={busy} style={[styles.btn, { width: '100%', marginTop: 16, backgroundColor: palette.neon }]}>
              <Text style={styles.btnTxt}>📄 GENERATE & SHARE PDF</Text>
            </Pressable>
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
  inputRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  input: { backgroundColor: p.surface, padding: 14, borderRadius: 10, color: p.text, borderWidth: 1, borderColor: p.border, fontSize: 15 },
  btn: { backgroundColor: p.neon, paddingHorizontal: 20, paddingVertical: 14, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  btnTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
  preview: { backgroundColor: p.surface, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: p.neon },
  previewBatch: { fontSize: 20, fontWeight: '900', color: p.neon, fontFamily: 'monospace', textAlign: 'center' },
  previewMeta: { fontSize: 12, color: p.text, textAlign: 'center', marginTop: 4 },
});
