import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert,
} from 'react-native';
import * as Device from 'expo-device';
import * as Application from 'expo-application';
import { Platform, Dimensions } from 'react-native';
import { useTheme } from '../theme';
import { supabase } from '../api/supabase';

export const CURRENT_CONSENT_VERSION = 'ndpa_2023_v1';

type ConsentResult = {
  ok: boolean;
  consent_id?: string;
  ip_captured?: boolean;
  error?: string;
};

export default function ConsentScreen({
  userId,
  consentType = 'ndpa_farmer_registration',
  onGranted,
  onWithdrawn,
  agentAttested = false,
}: {
  userId: string;
  consentType?: string;
  onGranted: (result: ConsentResult) => void;
  onWithdrawn?: () => void;
  /** If capturing on behalf of a farmer by an agent, set to true */
  agentAttested?: boolean;
}) {
  const { palette } = useTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [currentVersion, setCurrentVersion] = useState('1.0');
  const [existingConsent, setExistingConsent] = useState<any>(null);

  useEffect(() => {
    (async () => {
      const { data: v } = await supabase.rpc('current_privacy_notice_version');
      if (typeof v === 'string') setCurrentVersion(v);

      const { data: latest } = await supabase
        .from('consent_records')
        .select('*')
        .eq('user_id', userId)
        .eq('consent_type', consentType)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      setExistingConsent(latest);
      setLoading(false);
    })();
  }, [userId, consentType]);

  const buildDeviceInfo = async (): Promise<any> => {
    const win = Dimensions.get('window');
    return {
      platform: Platform.OS,
      platform_version: String(Platform.Version),
      device_model: Device.modelName ?? null,
      device_manufacturer: Device.manufacturer ?? null,
      device_os: Device.osName ?? null,
      device_os_version: Device.osVersion ?? null,
      is_physical: Device.isDevice,
      app_id: Application.applicationId ?? null,
      app_version: Application.nativeApplicationVersion ?? null,
      build_version: Application.nativeBuildVersion ?? null,
      screen_width: Math.round(win.width),
      screen_height: Math.round(win.height),
      timestamp: new Date().toISOString(),
    };
  };

  const accept = async () => {
    if (!agreed) {
      return Alert.alert('Consent required', 'You must tick the box to continue.');
    }
    setSubmitting(true);
    try {
      const device = await buildDeviceInfo();
      const method = agentAttested ? 'agent_attested' : 'checkbox';

      const { data, error } = await supabase.rpc('record_consent', {
        p_user_id: userId,
        p_consent_type: consentType,
        p_consent_version: CURRENT_CONSENT_VERSION,
        p_privacy_notice_version: currentVersion,
        p_consent_method: method,
        p_device_information: device,
        p_notes: agentAttested
          ? 'Captured by agent on behalf of farmer. Agent attests farmer read and accepted the notice.'
          : null,
      });

      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || 'Consent not recorded');

      if (!data.version_is_current) {
        Alert.alert(
          'Notice update',
          'A newer privacy notice exists. Your consent is recorded for the version you read. You may be asked to review the newer version next time.',
        );
      }

      onGranted(data as ConsentResult);
    } catch (e: any) {
      Alert.alert('Failed to save consent', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const withdraw = () => {
    Alert.alert(
      'Withdraw consent?',
      'Withdrawing consent will prevent GAIA from processing your data. You will not be able to register or use GAIA services that require this consent.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Withdraw',
          style: 'destructive',
          onPress: async () => {
            setSubmitting(true);
            try {
              const { error } = await supabase.rpc('withdraw_consent', {
                p_user_id: userId,
                p_consent_type: consentType,
                p_reason: 'Withdrawn by user via in-app consent screen',
              });
              if (error) throw error;
              onWithdrawn?.();
            } catch (e: any) {
              Alert.alert('Failed', e.message);
            } finally {
              setSubmitting(false);
            }
          },
        },
      ],
    );
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={palette.neon} /></View>;
  }

  const alreadyGranted = existingConsent?.consent_status === 'granted'
    && existingConsent?.privacy_notice_version === currentVersion;

  if (alreadyGranted && !onWithdrawn) {
    // Consent already given for current version — skip silently
    onGranted({ ok: true, consent_id: existingConsent.id });
    return null;
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>GAIA — Data Protection & Privacy Consent</Text>

        <View style={styles.versionBadge}>
          <Text style={styles.versionLbl}>PRIVACY NOTICE</Text>
          <Text style={styles.versionVal}>v{currentVersion}</Text>
        </View>

        {agentAttested ? (
          <View style={styles.attestBanner}>
            <Text style={styles.attestTitle}>AGENT-ATTESTED CONSENT</Text>
            <Text style={styles.attestBody}>
              You are capturing this consent on behalf of the farmer. Ensure the
              farmer has read and understood this notice before ticking the box
              below. Recorded as agent-attested in the audit log.
            </Text>
          </View>
        ) : null}

        <Text style={styles.body}>
          Before proceeding, please read and understand the following:
        </Text>

        <Text style={styles.body}>
          By registering on GAIA, I acknowledge that Darkmoor Limited may collect and process my
          personal information, including my name, contact details, identification information,
          photographs, farm location, farm boundaries, agricultural records and other information
          provided during registration.
        </Text>

        <Text style={styles.heading}>My information may be processed for:</Text>
        <Text style={styles.body}>1. Farmer identification and registration.</Text>
        <Text style={styles.body}>2. Farm mapping and agricultural intelligence.</Text>
        <Text style={styles.body}>3. Crop, soil and livestock diagnostics.</Text>
        <Text style={styles.body}>4. Agricultural advisory services.</Text>
        <Text style={styles.body}>5. Verification of eligibility for agricultural programmes, grants and support.</Text>
        <Text style={styles.body}>6. Payments and financial transactions, where applicable.</Text>
        <Text style={styles.body}>7. Government agricultural planning and policy development, subject to applicable legal requirements.</Text>

        <Text style={styles.heading}>I understand that:</Text>
        <Text style={styles.bullet}>• My information will be handled in accordance with the Nigeria Data Protection Act 2023.</Text>
        <Text style={styles.bullet}>• My personal information will not automatically be made publicly accessible.</Text>
        <Text style={styles.bullet}>• Where third-party service providers are used, my information may be processed by them for legitimate service delivery.</Text>
        <Text style={styles.bullet}>• I have rights to access, correct and request deletion of my personal data, subject to applicable legal requirements.</Text>
        <Text style={styles.bullet}>• I can withdraw consent where consent is the legal basis for processing, without affecting processing lawfully carried out before withdrawal.</Text>

        <Text style={[styles.body, { marginTop: 16 }]}>
          I confirm that I have read and understood the GAIA Privacy Notice.
        </Text>

        <Pressable onPress={() => setAgreed(!agreed)} style={styles.checkRow}>
          <View style={[styles.cb, agreed && styles.cbOn]}>
            {agreed ? <Text style={styles.cm}>✓</Text> : null}
          </View>
          <Text style={styles.cbLabel}>
            I have read and agree to the GAIA Privacy Notice and consent to
            the processing of my personal data as explained above.
          </Text>
        </Pressable>

        <Text style={styles.rightsNote}>
          You may withdraw this consent at any time from your account settings.
          Withdrawal does not affect processing already carried out.
        </Text>

        <Pressable
          onPress={accept}
          disabled={!agreed || submitting}
          style={[styles.accept, (!agreed || submitting) && styles.acceptDisabled]}
        >
          {submitting
            ? <ActivityIndicator color="#000" />
            : <Text style={styles.acceptTxt}>ACCEPT & CONTINUE</Text>}
        </Pressable>

        {existingConsent?.consent_status === 'granted' ? (
          <Pressable onPress={withdraw} style={styles.withdrawBtn}>
            <Text style={styles.withdrawTxt}>WITHDRAW CONSENT</Text>
          </Pressable>
        ) : null}

        <Text style={styles.auditNote}>
          A record of your consent — including timestamp, IP address, device,
          and version of the notice you read — will be stored for compliance
          with the NDPA 2023.
        </Text>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '900', color: p.text, marginBottom: 12, lineHeight: 28 },
  versionBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: 'rgba(0,255,136,0.12)',
    borderWidth: 1, borderColor: p.neon, marginBottom: 16 },
  versionLbl: { fontSize: 9, fontWeight: '900', color: p.textMuted, letterSpacing: 1 },
  versionVal: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 0.5 },
  attestBanner: { padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,179,0,0.1)',
    borderWidth: 1, borderColor: '#ffb300', marginBottom: 16 },
  attestTitle: { fontSize: 10, fontWeight: '900', color: '#ffb300', letterSpacing: 1.5, marginBottom: 4 },
  attestBody: { fontSize: 11, color: p.text, lineHeight: 16 },
  body: { fontSize: 13, color: p.text, lineHeight: 20, marginBottom: 8 },
  heading: { fontSize: 14, fontWeight: '900', color: p.text, marginTop: 16, marginBottom: 8 },
  bullet: { fontSize: 13, color: p.text, lineHeight: 20, marginBottom: 6 },
  checkRow: { flexDirection: 'row', gap: 12, marginTop: 20, padding: 14,
    backgroundColor: p.surface, borderRadius: 12, borderWidth: 1, borderColor: p.border },
  cb: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: p.border,
    alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  cbOn: { borderColor: p.neon, backgroundColor: p.neon },
  cm: { fontSize: 16, fontWeight: '900', color: '#000' },
  cbLabel: { flex: 1, fontSize: 13, color: p.text, lineHeight: 20 },
  rightsNote: { fontSize: 11, color: p.textMuted, marginTop: 12, lineHeight: 16, fontStyle: 'italic' },
  accept: { marginTop: 24, padding: 18, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center' },
  acceptDisabled: { opacity: 0.4 },
  acceptTxt: { fontSize: 14, fontWeight: '900', color: '#000', letterSpacing: 1 },
  withdrawBtn: { marginTop: 12, padding: 14, borderRadius: 12, borderWidth: 1.5,
    borderColor: '#ff3b5c', alignItems: 'center' },
  withdrawTxt: { fontSize: 12, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1 },
  auditNote: { fontSize: 10, color: p.textDim, marginTop: 24, lineHeight: 14, textAlign: 'center' },
});
