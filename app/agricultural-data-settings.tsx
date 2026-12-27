import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from 'src/theme';
import { getAgriculturalDataConsent, setAgriculturalDataConsent, type AgriculturalDataConsent } from 'src/utils/agriculturalData';

const EMPTY: AgriculturalDataConsent = {
  service_analytics: true, research_training: false, voice_research: false,
  image_research: false, consent_version: 'gaia-agricultural-data-v1',
};

export default function AgriculturalDataSettings() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const [consent, setConsent] = useState<AgriculturalDataConsent>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setConsent((await getAgriculturalDataConsent()) || EMPTY); }
    catch { setConsent(EMPTY); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const update = async (patch: Partial<AgriculturalDataConsent>) => {
    if (saving) return;
    const next = { ...consent, ...patch };
    setSaving(true);
    try {
      const result = await setAgriculturalDataConsent({
        research_training: next.research_training,
        voice_research: next.research_training && next.voice_research,
        image_research: next.research_training && next.image_research,
        service_analytics: next.service_analytics,
      });
      if (!result.ok) throw new Error(result.error || 'Could not save your choice.');
      setConsent(next);
    } catch (e: any) {
      Alert.alert('Could not update data preferences', e?.message || 'Please try again.');
      await load();
    } finally { setSaving(false); }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color={palette.neon} /></View>;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>← Back</Text></Pressable>
      <Text style={styles.title}>GAIA Agricultural Data</Text>
      <Text style={styles.intro}>
        Your scans and GAIA conversations remain available for delivering the service. Separately,
        you control whether selected, privacy-minimised observations may be used to develop and
        evaluate agricultural intelligence for Africa. Research participation is optional.
      </Text>

      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.copy}>
            <Text style={styles.label}>Contribute to agricultural research</Text>
            <Text style={styles.description}>Master permission for optional GAIA model and dataset development.</Text>
          </View>
          <Switch value={consent.research_training} disabled={saving}
            onValueChange={value => void update({
              research_training: value,
              voice_research: value && consent.voice_research,
              image_research: value && consent.image_research,
            })} />
        </View>
        <View style={styles.divider} />
        <View style={styles.row}>
          <View style={styles.copy}>
            <Text style={styles.label}>Crop, pest, soil and livestock scans</Text>
            <Text style={styles.description}>Share minimised diagnostic labels, confidence, model metadata and limited image-derived observations. Original image files are not copied into the research event by this setting.</Text>
          </View>
          <Switch value={consent.research_training && consent.image_research}
            disabled={saving || !consent.research_training}
            onValueChange={value => void update({ image_research: value })} />
        </View>
        <View style={styles.divider} />
        <View style={styles.row}>
          <View style={styles.copy}>
            <Text style={styles.label}>GAIA conversation content</Text>
            <Text style={styles.description}>Share your agricultural questions and GAIA responses, after basic identifier redaction, to improve multilingual agricultural assistance. This includes text and voice-transcribed conversations.</Text>
          </View>
          <Switch value={consent.research_training && consent.voice_research}
            disabled={saving || !consent.research_training}
            onValueChange={value => void update({ voice_research: value })} />
        </View>
        {saving ? <ActivityIndicator color={palette.neon} style={{ marginTop: 12 }} /> : null}
      </View>

      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>Important safeguards</Text>
        <Text style={styles.noticeText}>• Participation is off until you enable it.</Text>
        <Text style={styles.noticeText}>• Turning off the master permission stops future research capture.</Text>
        <Text style={styles.noticeText}>• Research records are separate from your service history.</Text>
        <Text style={styles.noticeText}>• Basic redaction cannot guarantee that every name or sensitive detail is removed. Do not include secrets or identity numbers in GAIA conversations.</Text>
        <Text style={styles.noticeText}>• Existing research records are not automatically erased when you withdraw. Use the data deletion request process for deletion requests.</Text>
      </View>
      <Text style={styles.version}>Consent version: {consent.consent_version}</Text>
    </ScrollView>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  content: { padding: 20, paddingTop: 60, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  back: { color: p.textMuted, fontSize: 13, fontWeight: '700', marginBottom: 18 },
  title: { color: p.text, fontSize: 27, fontWeight: '900', marginBottom: 10 },
  intro: { color: p.textMuted, fontSize: 13, lineHeight: 20, marginBottom: 18 },
  card: { backgroundColor: p.surface, borderColor: p.border, borderWidth: 1, borderRadius: 16, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  copy: { flex: 1 },
  label: { color: p.text, fontSize: 14, fontWeight: '800', marginBottom: 5 },
  description: { color: p.textMuted, fontSize: 11, lineHeight: 16 },
  divider: { height: 1, backgroundColor: p.border, marginVertical: 6 },
  notice: { marginTop: 18, backgroundColor: p.abyss, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: p.border },
  noticeTitle: { color: p.neon, fontSize: 13, fontWeight: '900', marginBottom: 8 },
  noticeText: { color: p.textMuted, fontSize: 11, lineHeight: 17, marginBottom: 5 },
  version: { color: p.textDim, fontSize: 10, marginTop: 16, textAlign: 'center' },
});
