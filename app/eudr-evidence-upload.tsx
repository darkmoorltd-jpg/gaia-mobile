import React, { useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { supabase } from "../src/api/supabase";
import { useTheme } from "../src/theme";

const TYPES = [
  { id: "land_tenure", label: "Land tenure" },
  { id: "plot_geolocation", label: "Plot geolocation" },
  { id: "production_record", label: "Production record" },
  { id: "harvest_record", label: "Harvest record" },
  { id: "supply_chain_transaction", label: "Supply-chain transaction" },
  { id: "transport_record", label: "Transport record" },
  { id: "customs_record", label: "Customs record" },
  { id: "government_document", label: "Government document" },
  { id: "independent_audit", label: "Independent audit" },
  { id: "other", label: "Other" },
] as const;

export default function EudrEvidenceUpload() {
  const router = useRouter();
  const { farmId, plotId, batchId, farmName } = useLocalSearchParams<{
    farmId: string; plotId?: string; batchId?: string; farmName?: string;
  }>();
  const { palette } = useTheme();
  const [evidenceType, setEvidenceType] = useState<string>("land_tenure");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);

  const styles = useMemo(() => StyleSheet.create({
    root: { flex: 1, backgroundColor: palette.obsidian },
    body: { padding: 20, paddingTop: 58, paddingBottom: 48 },
    back: { color: palette.textMuted, fontSize: 11, fontWeight: "900", marginBottom: 14 },
    title: { color: palette.text, fontSize: 24, fontWeight: "900" },
    sub: { color: palette.textMuted, fontSize: 12, lineHeight: 19, marginTop: 7, marginBottom: 18 },
    card: { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 14 },
    label: { color: palette.neon, fontSize: 10, fontWeight: "900", letterSpacing: 1.2, marginBottom: 10 },
    text: { color: palette.textMuted, fontSize: 12, lineHeight: 19 },
    chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: { borderWidth: 1, borderColor: palette.border, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 9 },
    chipActive: { borderColor: palette.neon, backgroundColor: palette.neon },
    chipText: { color: palette.text, fontSize: 11, fontWeight: "700" },
    chipTextActive: { color: "#000" },
    button: { backgroundColor: palette.neon, borderRadius: 12, padding: 16, alignItems: "center", marginTop: 4 },
    buttonText: { color: "#000", fontSize: 12, fontWeight: "900", letterSpacing: 1 },
    success: { borderColor: palette.neon },
    successTitle: { color: palette.neon, fontSize: 14, fontWeight: "900", marginBottom: 8 },
  }), [palette]);

  const upload = async () => {
    if (!farmId) {
      Alert.alert("Farm required", "Open evidence upload from a registered farm.");
      return;
    }
    setBusy(true);
    setResult(null);
    let uploadedPath: string | null = null;
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.length) return;
      const asset = picked.assets[0];
      const filename = asset.name || "eudr-evidence.pdf";
      if (!filename.toLowerCase().endsWith(".pdf")) throw new Error("Only PDF documents are accepted.");
      if (asset.size && (asset.size <= 0 || asset.size > 10 * 1024 * 1024)) {
        throw new Error("PDF must be between 1 byte and 10 MB.");
      }

      const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: "base64" as any });
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      if (bytes.byteLength <= 0 || bytes.byteLength > 10 * 1024 * 1024) {
        throw new Error("PDF must be between 1 byte and 10 MB.");
      }

      const objectName = Date.now() + "-" + Math.random().toString(16).slice(2, 10) + ".pdf";
      uploadedPath = farmId + "/" + objectName;
      const { error: uploadError } = await supabase.storage.from("eudr-docs")
        .upload(uploadedPath, bytes, { contentType: "application/pdf", upsert: false });
      if (uploadError) throw uploadError;

      const { data, error } = await supabase.functions.invoke("eudr-evidence-ingest", {
        body: {
          farm_id: farmId,
          plot_id: plotId || null,
          batch_id: batchId || null,
          storage_path: uploadedPath,
          original_filename: filename,
          evidence_type: evidenceType,
          source_type: "farmer_submitted",
          source_name: "Farmer-provided document",
          collected_at: new Date().toISOString(),
          metadata: { upload_surface: "GAIA EUDR Evidence Registry", picker_mime_type: asset.mimeType || null },
        },
      });
      if (error) throw error;
      if (!data?.success || !data?.evidence?.id) throw new Error(data?.error || "Evidence registration was not confirmed.");

      setResult(data.evidence);
      uploadedPath = null; // Registered object is now retained in the private evidence archive.
      Alert.alert("Evidence registered", "The document is stored privately. Its SHA-256 hash is recorded and its review status is pending. It has not been verified.");
    } catch (error: any) {
      if (uploadedPath) {
        try { await supabase.storage.from("eudr-docs").remove([uploadedPath]); } catch (cleanupError) {
          console.warn("[eudr] orphan cleanup pending:", cleanupError);
        }
      }
      Alert.alert("Upload failed", error?.message || "Evidence could not be registered.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.body}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>EUDR EVIDENCE REGISTRY</Text>
        <Text style={styles.sub}>{farmName || "Selected farm"} · Upload original supporting documents. GAIA validates the PDF, calculates its SHA-256 hash and records its provenance. Upload does not mean verification or legal compliance.</Text>

        <View style={styles.card}>
          <Text style={styles.label}>EVIDENCE CLASSIFICATION</Text>
          <View style={styles.chipWrap}>
            {TYPES.map((item) => {
              const active = evidenceType === item.id;
              return <Pressable key={item.id} onPress={() => setEvidenceType(item.id)}
                style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{item.label}</Text>
              </Pressable>;
            })}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>INGESTION CONTROLS</Text>
          <Text style={styles.text}>• PDF only; maximum 10 MB.</Text>
          <Text style={styles.text}>• Farm ownership and optional plot/batch links are checked server-side.</Text>
          <Text style={styles.text}>• Duplicate SHA-256 documents are rejected within the same farm.</Text>
          <Text style={styles.text}>• Original object remains in private storage; records and events are append-only.</Text>
          <Text style={styles.text}>• Review status begins as pending. Only an authorised independent reviewer can verify it.</Text>
        </View>

        <Pressable onPress={upload} disabled={busy} style={[styles.button, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.buttonText}>SELECT PDF AND REGISTER EVIDENCE</Text>}
        </Pressable>

        {result ? <View style={[styles.card, styles.success]}>
          <Text style={styles.successTitle}>REGISTERED · PENDING REVIEW</Text>
          <Text style={styles.text}>Evidence ID: {result.id}</Text>
          <Text style={styles.text}>SHA-256: {result.sha256_hex}</Text>
          <Text style={styles.text}>Storage: private archive</Text>
        </View> : null}
      </ScrollView>
    </View>
  );
}
