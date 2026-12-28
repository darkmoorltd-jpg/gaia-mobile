import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, Alert, Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

const NIGERIAN_STATES = ['Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','FCT Abuja','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara'];

type Step = 1 | 2 | 3 | 4 | 5;

export default function SellerVerify() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  const [step, setStep] = useState<Step>(1);
  const [correctionFields, setCorrectionFields] = useState<Record<string,string>>({});
  const [existingDocs, setExistingDocs] = useState<Record<string,string>>({});
  const [isCorrection, setIsCorrection] = useState(false);
  const [busy, setBusy] = useState(false);

  const [legalName, setLegalName] = useState('');
  const [dob, setDob] = useState('');
  const [nin, setNin] = useState('');

  const [cac, setCac] = useState('');

  const [bankName, setBankName] = useState('');
  const [acctNum, setAcctNum] = useState('');
  const [acctName, setAcctName] = useState('');

  const [state, setState] = useState('Lagos');
  const [lga, setLga] = useState('');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState<number | null>(null);
  const [lon, setLon] = useState<number | null>(null);
  const [locBusy, setLocBusy] = useState(false);

  const [selfie, setSelfie] = useState<string | null>(null);
  const [idDoc, setIdDoc] = useState<string | null>(null);
  const [cacCert, setCacCert] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data: v } = await supabase.from('seller_verifications').select('*').eq('user_id', user.id).maybeSingle();
      if (!v || v.status !== 'needs_fix') return;
      setIsCorrection(true);
      setCorrectionFields(v.correction_fields || {});
      setLegalName(v.legal_name || ''); setDob(v.date_of_birth || ''); setNin(v.nin || '');
      setCac(v.cac_registration || ''); setBankName(v.bank_name || '');
      setAcctNum(v.bank_account_number || ''); setAcctName(v.bank_account_name || '');
      setState(v.farm_state || 'Lagos'); setLga(v.farm_lga || ''); setAddress(v.farm_address || '');
      setLat(v.farm_gps_lat ?? null); setLon(v.farm_gps_lon ?? null);
      const { data: docs } = await supabase.from('seller_documents').select('doc_type,file_path').eq('verification_id', v.id);
      const map: Record<string,string> = {}; (docs || []).forEach((d:any) => { map[d.doc_type] = d.file_path; });
      setExistingDocs(map);
    })();
  }, [user]);

  const pick = async (setter: (s: string | null) => void) => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
    });
    if (!r.canceled) setter(r.assets[0].uri);
  };

  const takeSelfie = async (setter: (s: string | null) => void) => {
    const r = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
      cameraType: ImagePicker.CameraType.front,
    });
    if (!r.canceled) setter(r.assets[0].uri);
  };

  const captureGPS = async () => {
    setLocBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert('Permission denied', 'Location is required to pin your farm.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setLat(pos.coords.latitude);
      setLon(pos.coords.longitude);
      Alert.alert('Location pinned', `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`);
    } catch (e: any) {
      Alert.alert('GPS failed', e.message);
    } finally {
      setLocBusy(false);
    }
  };

  const upload = async (uri: string, key: string): Promise<string> => {
    const resp = await fetch(uri);
    const blob = await resp.blob();
    const ext = (uri.split('.').pop() || 'jpg').toLowerCase();
    const path = `${user!.id}/${key}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('seller-docs')
      .upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
    if (error) throw error;
    return path;
  };

  const validate = (): string | null => {
    if (step === 1) {
      if (!legalName.trim() || legalName.trim().length < 3) return 'Legal name required';
      if (!dob) return 'Date of birth required';
      const age = Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 86400000));
      if (age < 18) return 'Must be 18 or older';
      if (nin.replace(/\D/g, '').length !== 11) return 'NIN must be 11 digits';
    }
    if (step === 2 && !cac.trim()) return 'CAC registration required';
    if (step === 3) {
      if (!bankName.trim()) return 'Bank name required';
      if (acctNum.replace(/\D/g, '').length !== 10) return 'Account must be 10 digits';
      if (!acctName.trim()) return 'Account name required';
    }
    if (step === 4) {
      if (!lga.trim()) return 'LGA required';
      if (!address.trim()) return 'Farm address required';
      if (lat == null || lon == null) return 'Pin farm location (GPS)';
    }
    if (step === 5) {
      if ((!isCorrection && !selfie) || (isCorrection && correctionFields.selfie_with_id && !selfie)) return 'Upload the requested selfie with ID';
      if ((!isCorrection && !idDoc) || (isCorrection && correctionFields.id_document && !idDoc)) return 'Upload the requested government ID';
      if ((!isCorrection && !cacCert) || (isCorrection && correctionFields.cac_certificate && !cacCert)) return 'Upload the requested CAC certificate';
    }
    return null;
  };

  const next = () => {
    const err = validate();
    if (err) { Alert.alert('Missing', err); return; }
    setStep((step + 1) as Step);
  };

  const back = () => {
    if (step === 1) { router.back(); return; }
    setStep((step - 1) as Step);
  };

  const submit = async () => {
    const err = validate();
    if (err) { Alert.alert('Missing', err); return; }
    setBusy(true);
    try {
      const selfiePath = selfie ? await upload(selfie, 'selfie') : existingDocs.selfie_with_id;
      const idPath = idDoc ? await upload(idDoc, 'id') : existingDocs.id_document;
      const cacPath = cacCert ? await upload(cacCert, 'cac') : existingDocs.cac_certificate;

      if (isCorrection) {
        const { data: current, error: currentError } = await supabase.from('seller_verifications').select('id').eq('user_id', user!.id).single();
        if (currentError) throw currentError;
        const verificationIdBeforeSubmit = current.id;
        const replacementDocs = [
          { doc_type: 'selfie_with_id', file_path: selfiePath, changed: !!selfie },
          { doc_type: 'id_document', file_path: idPath, changed: !!idDoc },
          { doc_type: 'cac_certificate', file_path: cacPath, changed: !!cacCert },
        ];
        for (const d of replacementDocs) {
          if (!d.changed || !d.file_path) continue;
          const { data: prior, error: lookupError } = await supabase.from('seller_documents').select('id').eq('verification_id', verificationIdBeforeSubmit).eq('doc_type', d.doc_type).maybeSingle();
          if (lookupError) throw lookupError;
          const write = prior?.id
            ? await supabase.from('seller_documents').update({ file_path: d.file_path }).eq('id', prior.id)
            : await supabase.from('seller_documents').insert({ user_id: user!.id, verification_id: verificationIdBeforeSubmit, doc_type: d.doc_type, file_path: d.file_path });
          if (write.error) throw write.error;
        }
      }

      const { data, error } = await supabase.rpc('submit_seller_verification', {
        p_legal_name: legalName.trim(),
        p_date_of_birth: dob,
        p_nin: nin.replace(/\D/g, ''),
        p_cac_registration: cac.trim().toUpperCase(),
        p_bank_name: bankName.trim(),
        p_bank_account_number: acctNum.replace(/\D/g, ''),
        p_bank_account_name: acctName.trim(),
        p_farm_gps_lat: lat,
        p_farm_gps_lon: lon,
        p_farm_address: address.trim(),
        p_farm_state: state,
        p_farm_lga: lga.trim(),
      });
      if (error) throw error;
      if (!data?.ok) throw new Error('Submission failed');

      const verificationId = data.verification_id;
      const docs = [
        { doc_type: 'selfie_with_id', file_path: selfiePath },
        { doc_type: 'id_document', file_path: idPath },
        { doc_type: 'cac_certificate', file_path: cacPath },
      ];
      if (!isCorrection) {
        for (const d of docs) {
          if (!d.file_path) continue;
          const { error: writeError } = await supabase.from('seller_documents').insert({
            user_id: user!.id, verification_id: verificationId, doc_type: d.doc_type, file_path: d.file_path,
          });
          if (writeError) throw writeError;
        }
      }

      Alert.alert('Submitted', 'Admin will review within 1-2 business days.', [
        { text: 'OK', onPress: () => router.replace('/seller-dashboard' as any) },
      ]);
    } catch (e: any) {
      Alert.alert('Submission failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={back}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>{isCorrection ? 'Fix verification details' : 'Become a Seller'}</Text>
        {isCorrection ? <View style={{ padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#ffb300', backgroundColor: 'rgba(255,179,0,0.10)', marginTop: 12 }}><Text style={{ color: '#ffb300', fontWeight: '900', marginBottom: 6 }}>ADMIN REQUESTED CORRECTIONS</Text>{Object.entries(correctionFields).map(([k,reason]) => <Text key={k} style={{ color: palette.text, fontSize: 12, marginTop: 3 }}>• {k.replace(/_/g,' ')}: {reason}</Text>)}</View> : null}
        <View style={styles.progress}>
          {[1,2,3,4,5].map(s => <View key={s} style={[styles.dot, step >= s && styles.dotActive]} />)}
        </View>
        <Text style={styles.stepLabel}>Step {step} of 5</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {step === 1 && (
          <>
            <Text style={styles.sectionLabel}>IDENTITY</Text>
            <Text style={styles.label}>LEGAL NAME *</Text>
            <TextInput value={legalName} onChangeText={setLegalName} style={[styles.input, correctionFields.legal_name && styles.inputCorrection]} placeholder="Must match ID" placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>DATE OF BIRTH (YYYY-MM-DD) *</Text>
            <TextInput value={dob} onChangeText={setDob} style={[styles.input, correctionFields.date_of_birth && styles.inputCorrection]} placeholder="1990-01-01" placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>NIN (11 digits) *</Text>
            <TextInput value={nin} onChangeText={setNin} style={[styles.input, correctionFields.nin && styles.inputCorrection]} keyboardType="number-pad" maxLength={11} placeholderTextColor={palette.textDim} />
          </>
        )}

        {step === 2 && (
          <>
            <Text style={styles.sectionLabel}>BUSINESS</Text>
            <Text style={styles.label}>CAC REGISTRATION *</Text>
            <TextInput value={cac} onChangeText={setCac} style={[styles.input, correctionFields.cac_registration && styles.inputCorrection]} placeholder="RC-1234567" placeholderTextColor={palette.textDim} autoCapitalize="characters" />
            <Text style={styles.hint}>Registered company or business name. You'll upload the certificate in step 5.</Text>
          </>
        )}

        {step === 3 && (
          <>
            <Text style={styles.sectionLabel}>PAYOUT BANK</Text>
            <Text style={styles.label}>BANK NAME *</Text>
            <TextInput value={bankName} onChangeText={setBankName} style={[styles.input, correctionFields.bank_name && styles.inputCorrection]} placeholder="Access Bank" placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>ACCOUNT NUMBER *</Text>
            <TextInput value={acctNum} onChangeText={setAcctNum} style={[styles.input, correctionFields.bank_account_number && styles.inputCorrection]} keyboardType="number-pad" maxLength={10} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>ACCOUNT NAME *</Text>
            <TextInput value={acctName} onChangeText={setAcctName} style={[styles.input, correctionFields.bank_account_name && styles.inputCorrection]} placeholder="Must match CAC name" placeholderTextColor={palette.textDim} />
            <Text style={styles.hint}>Account name must match your CAC registration. Mismatches will be rejected.</Text>
          </>
        )}

        {step === 4 && (
          <>
            <Text style={styles.sectionLabel}>FARM LOCATION</Text>
            <Text style={styles.label}>STATE *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
              {NIGERIAN_STATES.map(s => (
                <Pressable key={s} onPress={() => setState(s)} style={[styles.chip, state === s && styles.chipOn, correctionFields.farm_state && styles.inputCorrection]}>
                  <Text style={[styles.chipTxt, state === s && styles.chipTxtOn]}>{s}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Text style={styles.label}>LGA *</Text>
            <TextInput value={lga} onChangeText={setLga} style={[styles.input, correctionFields.farm_lga && styles.inputCorrection]} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>FARM ADDRESS *</Text>
            <TextInput value={address} onChangeText={setAddress} multiline style={[styles.input, { minHeight: 70 }, correctionFields.farm_address && styles.inputCorrection]} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>GPS PIN *</Text>
            <Pressable onPress={captureGPS} disabled={locBusy} style={[styles.gpsBtn, correctionFields.farm_gps && styles.inputCorrection]}>
              {locBusy ? <ActivityIndicator color={palette.neon} /> :
                <Text style={styles.gpsBtnTxt}>
                  {lat != null ? `📍 ${lat.toFixed(5)}, ${lon?.toFixed(5)}` : '📍 TAP TO PIN FARM LOCATION'}
                </Text>}
            </Pressable>
          </>
        )}

        {step === 5 && (
          <>
            <Text style={styles.sectionLabel}>DOCUMENTS</Text>
            <DocRow label="Selfie holding ID *" uri={selfie} highlight={!!correctionFields.selfie_with_id} onPick={() => takeSelfie(setSelfie)} />
            <DocRow label="Government ID *" uri={idDoc} highlight={!!correctionFields.id_document} onPick={() => pick(setIdDoc)} />
            <DocRow label="CAC certificate *" uri={cacCert} highlight={!!correctionFields.cac_certificate} onPick={() => pick(setCacCert)} />
            <Text style={styles.hint}>Clear photos. Admin will compare against your typed info.</Text>
          </>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      <View style={styles.footer}>
        {step < 5 ? (
          <Pressable onPress={next} style={styles.cta}>
            <Text style={styles.ctaTxt}>CONTINUE</Text>
          </Pressable>
        ) : (
          <Pressable onPress={submit} disabled={busy} style={[styles.cta, busy && { opacity: 0.5 }]}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>SUBMIT FOR REVIEW</Text>}
          </Pressable>
        )}
      </View>
    </View>
  );
}

function DocRow({ label, uri, onPick, highlight }: { label: string; uri: string | null; onPick: () => void; highlight?: boolean }) {
  const { palette } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: palette.surface, borderRadius: 12, borderWidth: 2, borderColor: highlight ? '#ffb300' : palette.border, marginBottom: 8, backgroundColor: highlight ? 'rgba(255,179,0,0.08)' : palette.surface }}>
      {uri ? <Image source={{ uri }} style={{ width: 48, height: 48, borderRadius: 8 }} /> : null}
      <Text style={{ flex: 1, fontSize: 13, color: palette.text }}>{label}</Text>
      <Pressable onPress={onPick} style={{ paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: palette.neon, borderRadius: 8 }}>
        <Text style={{ fontSize: 10, fontWeight: '900', color: palette.neon }}>{uri ? 'CHANGE' : 'ADD'}</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 16 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  progress: { flexDirection: 'row', gap: 6, marginTop: 16 },
  dot: { flex: 1, height: 4, borderRadius: 2, backgroundColor: p.border },
  dotActive: { backgroundColor: p.neon },
  stepLabel: { fontSize: 11, color: p.textMuted, marginTop: 8 },
  scroll: { padding: 20, paddingBottom: 120 },
  sectionLabel: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 24, marginBottom: 8 },
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, marginTop: 14, marginBottom: 6, letterSpacing: 1 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 15 },
  inputCorrection: { borderColor: '#ffb300', borderWidth: 2, backgroundColor: 'rgba(255,179,0,0.08)' },
  inputCorrection: { borderColor: '#ffb300', borderWidth: 2, backgroundColor: 'rgba(255,179,0,0.08)' },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chipOn: { borderColor: p.neon, backgroundColor: 'rgba(0,255,136,0.12)' },
  chipTxt: { fontSize: 11, fontWeight: '700', color: p.textDim },
  chipTxtOn: { color: p.neon },
  gpsBtn: { padding: 16, borderRadius: 12, backgroundColor: 'rgba(0,255,136,0.1)', borderWidth: 1, borderColor: p.neon, alignItems: 'center', marginTop: 8 },
  gpsBtnTxt: { color: p.neon, fontWeight: '800', fontSize: 12, letterSpacing: 1 },
  hint: { fontSize: 11, color: p.textMuted, marginTop: 8, fontStyle: 'italic', lineHeight: 16 },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 20, paddingBottom: 30, backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border },
  cta: { backgroundColor: p.neon, padding: 18, borderRadius: 14, alignItems: 'center' },
  ctaTxt: { fontSize: 14, fontWeight: '900', color: '#000', letterSpacing: 1 },
});
