import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  Alert, ActivityIndicator, KeyboardAvoidingView, Platform, Image, Modal, FlatList,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useTheme } from '../../src/theme';
import { supabase } from '../../src/api/supabase';
import { NIGERIA_STATES, lgasForState, wardsForLga } from '../../src/data/nigeria_locations';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

// ── Reusable dropdown ──
function Dropdown({
  label, value, options, onSelect, placeholder, disabled, palette,
}: {
  label: string;
  value: string;
  options: string[];
  onSelect: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  palette: any;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={dStyles.label(palette)}>{label}</Text>
      <Pressable
        onPress={() => !disabled && setOpen(true)}
        style={[dStyles.trigger(palette), disabled && { opacity: 0.5 }]}
      >
        <Text style={value ? dStyles.value(palette) : dStyles.placeholder(palette)} numberOfLines={1}>
          {value || placeholder || 'Select...'}
        </Text>
        <Text style={dStyles.chevron(palette)}>▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={dStyles.modalBg}>
          <View style={dStyles.sheet(palette)}>
            <View style={dStyles.sheetHeader(palette)}>
              <Text style={dStyles.sheetTitle(palette)}>{label}</Text>
              <Pressable onPress={() => setOpen(false)}><Text style={dStyles.close(palette)}>CLOSE</Text></Pressable>
            </View>
            <FlatList
              data={options}
              keyExtractor={(item, i) => item + '-' + i}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => { onSelect(item); setOpen(false); }}
                  style={[dStyles.row(palette), value === item && dStyles.rowSelected(palette)]}
                >
                  <Text style={value === item ? dStyles.rowTxtSel(palette) : dStyles.rowTxt(palette)}>{item}</Text>
                  {value === item ? <Text style={{ color: palette.neon, fontWeight: '900' }}>✓</Text> : null}
                </Pressable>
              )}
              style={{ maxHeight: 500 }}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const dStyles = {
  label: (p: any) => ({ fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 6 }),
  trigger: (p: any) => ({
    padding: 14, borderRadius: 12, backgroundColor: p.surface,
    borderWidth: 1, borderColor: p.border,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
  }),
  value: (p: any) => ({ fontSize: 15, color: p.text, flex: 1 }),
  placeholder: (p: any) => ({ fontSize: 15, color: p.textDim, flex: 1 }),
  chevron: (p: any) => ({ fontSize: 16, color: p.textMuted, marginLeft: 8 }),
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  sheet: (p: any) => ({ backgroundColor: p.obsidian, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 20, maxHeight: '85%' }),
  sheetHeader: (p: any) => ({ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: p.border }),
  sheetTitle: (p: any) => ({ fontSize: 18, fontWeight: '900', color: p.text }),
  close: (p: any) => ({ fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 1 }),
  row: (p: any) => ({ paddingHorizontal: 20, paddingVertical: 14, flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' }),
  rowSelected: (p: any) => ({ backgroundColor: 'rgba(0,255,136,0.08)' }),
  rowTxt: (p: any) => ({ fontSize: 14, color: p.text }),
  rowTxtSel: (p: any) => ({ fontSize: 14, color: p.neon, fontWeight: '800' }),
};

export default function AgentRegister() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [dob, setDob] = useState('');
  const [sex, setSex] = useState('');

  const [stateName, setStateName] = useState('');
  const [lga, setLga] = useState('');
  const [ward, setWard] = useState('');
  const [community, setCommunity] = useState('');

  const [nin, setNin] = useState('');
  const [ninVerified, setNinVerified] = useState(false);
  const [verifyingNin, setVerifyingNin] = useState(false);
  const [portraitPhoto, setPortraitPhoto] = useState<string | null>(null);
  const [idPhoto, setIdPhoto] = useState<string | null>(null);

  const [ndpaConsent, setNdpaConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  const pickPhoto = async (setter: (v: string) => void) => {
    const r = await ImagePicker.launchCameraAsync({ quality: 0.7, allowsEditing: true });
    if (!r.canceled) setter(r.assets[0].uri);
  };

  const uploadPhoto = async (uri: string, farmerId: string, folder: string): Promise<string | null> => {
    try {
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      const path = farmerId + '/' + folder + '-' + Date.now() + '.jpg';
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const { error } = await supabase.storage.from('farmer-assets').upload(path, bytes.buffer, { contentType: 'image/jpeg' });
      if (error) return null;
      const { data } = supabase.storage.from('farmer-assets').createSignedUrl(path, 60 * 60 * 24 * 365);
      return data?.signedUrl || null;
    } catch { return null; }
  };

  const verifyNIN = async () => {
    if (!nin || nin.replace(/\D/g, '').length !== 11) {
      Alert.alert('Invalid NIN', 'NIN must be exactly 11 digits');
      return;
    }
    setVerifyingNin(true);
    try {
      const res = await fetch(API_BASE + '/verify-nin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nin: nin.replace(/\D/g, '') }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) throw new Error(data.detail || data.error || 'HTTP ' + res.status);

      if (data.verified && data.full_name) {
        setFullName(data.full_name);
        if (data.date_of_birth) setDob(String(data.date_of_birth).slice(0, 10));
        if (data.gender) {
          const g = String(data.gender).toLowerCase();
          if (g.startsWith('m')) setSex('male');
          else if (g.startsWith('f')) setSex('female');
        }
        setNinVerified(true);

        const dobNote = data.dob_redacted ? '\n\nDOB not released on your Ninja plan — enter manually.' : '';
        Alert.alert('NIN Verified ✅', `${data.full_name}${data.age ? ' · age ' + data.age : ''}${dobNote}`);
      } else if (data.reason === 'not_found') {
        Alert.alert('Not Found', 'No NIMC record matches that NIN.');
      } else {
        Alert.alert('Verification Failed', data.detail || data.message || 'Try again');
      }
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally {
      setVerifyingNin(false);
    }
  };

  const submit = async () => {
    if (!fullName.trim() || !phone.trim()) return Alert.alert('Missing', 'Name and phone required');
    if (!password || password.length < 6) return Alert.alert('Password', 'Min 6 characters');
    if (!stateName) return Alert.alert('Missing', 'Select a state');
    if (!lga) return Alert.alert('Missing', 'Select an LGA');
    if (!nin || nin.length !== 11) return Alert.alert('NIN', '11-digit NIN required');
    if (!portraitPhoto) return Alert.alert('Required', 'Farmer portrait required');
    if (!idPhoto) return Alert.alert('Required', 'Government ID photo required');
    if (!ndpaConsent) return Alert.alert('Consent Required', 'Check the NDPA consent');

    setBusy(true);
    try {
      const sess = await supabase.auth.getSession();
      const token = sess.data.session?.access_token;
      if (!token) throw new Error('Not authenticated');

      const r = await fetch(API_BASE + '/agent/register-farmer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || null,
          password: password.trim(),
          state: stateName,
          lga: lga,
          crop: null,
          farm_size_acres: null,
          gps_lat: null,
          gps_lng: null,
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.detail || data.error || 'HTTP ' + r.status);

      let portraitUrl: string | null = null;
      let idUrl: string | null = null;
      if (data.farmer_id) {
        await new Promise(res => setTimeout(res, 400));
        [portraitUrl, idUrl] = await Promise.all([
          uploadPhoto(portraitPhoto, data.farmer_id, 'portrait'),
          uploadPhoto(idPhoto, data.farmer_id, 'id'),
        ]);
      }

      const { error: rpcErr } = await supabase.rpc('agent_complete_farmer_registration', {
        p_farmer_user_id: data.farmer_id,
        p_full_name: fullName.trim(),
        p_phone: phone.trim(),
        p_state: stateName,
        p_lga: lga,
        p_ward: ward || null,
        p_farmer_category: null,
        p_farmer_subcategory: null,
        p_farm_size_acres: null,
        p_gps_lat: null,
        p_gps_lng: null,
        p_data: {
          community: community.trim() || null,
          date_of_birth: dob || null,
          sex: sex || null,
          nin: nin,
          nin_verified: ninVerified,
          farmer_portrait_url: portraitUrl,
          id_document_url: idUrl,
          ndpa_consent: true,
        },
      });
      if (rpcErr) throw rpcErr;

      router.replace(`/verify?farmerId=${data.farmer_id}` as any);
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Register Farmer</Text>
        <Text style={styles.sub}>Step 1 of 2 — Identity. Farm details captured separately.</Text>

        <Text style={styles.sectionLabel}>IDENTITY</Text>
        <Text style={styles.label}>NIN (11 digits) *</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 4 }}>
          <TextInput
            value={nin}
            onChangeText={setNin}
            keyboardType="number-pad"
            maxLength={11}
            editable={!ninVerified}
            style={[styles.input, { flex: 1, marginBottom: 0 }, ninVerified && { opacity: 0.6 }]}
            placeholderTextColor="#888"
          />
          <Pressable
            onPress={verifyNIN}
            disabled={verifyingNin || ninVerified}
            style={{
              backgroundColor: ninVerified ? 'rgba(0,255,136,0.2)' : '#222',
              borderWidth: 1, borderColor: '#00ff88',
              paddingHorizontal: 16, justifyContent: 'center', borderRadius: 12,
            }}
          >
            {verifyingNin ? <ActivityIndicator color="#00ff88" /> :
              <Text style={{ color: '#00ff88', fontWeight: '900' }}>{ninVerified ? '✅' : 'VERIFY'}</Text>}
          </Pressable>
        </View>
        {ninVerified ? <Text style={styles.hintOk}>✅ Verified — name & DOB auto-filled</Text> : null}

        <Text style={styles.label}>FULL NAME *</Text>
        <TextInput
          value={fullName}
          onChangeText={setFullName}
          editable={!ninVerified}
          style={[styles.input, ninVerified && { opacity: 0.6 }]}
          placeholder="First Last"
          placeholderTextColor="#888"
        />

        <Text style={styles.label}>DATE OF BIRTH (YYYY-MM-DD)</Text>
        <TextInput
          value={dob}
          onChangeText={setDob}
          editable={!ninVerified}
          placeholder="1990-01-15"
          placeholderTextColor="#888"
          style={[styles.input, ninVerified && { opacity: 0.6 }]}
        />

        <Text style={styles.label}>SEX</Text>
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 4 }}>
          {['male', 'female', 'other'].map(opt => (
            <Pressable
              key={opt}
              onPress={() => setSex(opt)}
              disabled={ninVerified}
              style={{
                flex: 1, padding: 12, borderRadius: 8,
                backgroundColor: sex === opt ? '#00ff88' : '#222',
                alignItems: 'center',
                opacity: ninVerified && sex !== opt ? 0.4 : 1,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '800', color: sex === opt ? '#000' : '#888', textTransform: 'uppercase' }}>{opt}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>PHONE *</Text>
        <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.label}>EMAIL (optional)</Text>
        <TextInput value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.label}>PASSWORD * (min 6)</Text>
        <TextInput value={password} onChangeText={setPassword} secureTextEntry style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.sectionLabel}>LOCATION</Text>

        <Dropdown
          label="STATE *"
          value={stateName}
          options={NIGERIA_STATES}
          onSelect={(v) => { setStateName(v); setLga(''); setWard(''); }}
          placeholder="Select state"
          palette={palette}
        />

        <Dropdown
          label="LGA *"
          value={lga}
          options={lgasForState(stateName)}
          onSelect={(v) => { setLga(v); setWard(''); }}
          placeholder={stateName ? `Select LGA in ${stateName}` : 'Select state first'}
          disabled={!stateName}
          palette={palette}
        />

        <Dropdown
          label="WARD"
          value={ward}
          options={wardsForLga(stateName, lga)}
          onSelect={setWard}
          placeholder={lga ? `Select ward in ${lga}` : 'Select LGA first'}
          disabled={!lga}
          palette={palette}
        />

        <Text style={styles.label}>COMMUNITY</Text>
        <TextInput value={community} onChangeText={setCommunity} style={styles.input} placeholder="Village / community name" placeholderTextColor="#888" />

        <Text style={styles.sectionLabel}>DOCUMENTS</Text>

        <Text style={styles.label}>FARMER PORTRAIT *</Text>
        <Pressable onPress={() => pickPhoto(setPortraitPhoto)} style={[styles.photoBtn, portraitPhoto && styles.photoBtnFilled]}>
          {portraitPhoto
            ? <Image source={{ uri: portraitPhoto }} style={{ width: '100%', height: 140, borderRadius: 10 }} />
            : <Text style={styles.photoTxt}>📸 TAKE PORTRAIT (face)</Text>}
        </Pressable>

        <Text style={styles.label}>GOVERNMENT ID PHOTO *</Text>
        <Pressable onPress={() => pickPhoto(setIdPhoto)} style={[styles.photoBtn, idPhoto && styles.photoBtnFilled]}>
          {idPhoto
            ? <Image source={{ uri: idPhoto }} style={{ width: '100%', height: 140, borderRadius: 10 }} />
            : <Text style={styles.photoTxt}>📸 TAKE ID DOCUMENT</Text>}
        </Pressable>

        <View style={styles.consentBox}>
          <Text style={styles.consentLbl}>DATA PROTECTION & CONSENT (NDPA 2023)</Text>
          <Pressable onPress={() => setNdpaConsent(!ndpaConsent)} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
            <View style={[styles.checkbox, ndpaConsent && styles.checkboxOn]}>
              {ndpaConsent ? <Text style={{ fontSize: 14, fontWeight: '900', color: '#000' }}>✓</Text> : null}
            </View>
            <Text style={styles.consentTxt}>
              The farmer has given explicit consent to GAIA to collect, process, and share their identity data, GPS, and farm information for agricultural services, per the Nigeria Data Protection Act 2023.
            </Text>
          </Pressable>
        </View>

        <Pressable onPress={submit} disabled={busy} style={[styles.cta, busy && { opacity: 0.5 }]}>
          {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaText}>REGISTER & CONTINUE TO VERIFY</Text>}
        </Pressable>

        <View style={{ height: 80 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 28, fontWeight: '900', color: p.text, letterSpacing: -1 },
  sub: { fontSize: 13, color: p.textMuted, marginTop: 4, marginBottom: 20 },
  sectionLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 2, color: p.neon, marginTop: 24, marginBottom: 12 },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginTop: 12, marginBottom: 6 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 15, marginBottom: 10 },
  hintOk: { fontSize: 11, color: '#00ff88', fontWeight: '800', marginBottom: 12, marginTop: 4 },
  photoBtn: { padding: 20, borderRadius: 12, borderWidth: 1.5, borderColor: '#00ff88', borderStyle: 'dashed', alignItems: 'center', marginBottom: 12, backgroundColor: 'rgba(0,255,136,0.05)' },
  photoBtnFilled: { borderStyle: 'solid', padding: 4 },
  photoTxt: { color: '#00ff88', fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  consentBox: { marginTop: 24, padding: 16, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, borderWidth: 1, borderColor: '#333' },
  consentLbl: { fontSize: 11, fontWeight: '900', color: '#00ff88', letterSpacing: 1.5, marginBottom: 10 },
  consentTxt: { fontSize: 12, color: '#ccc', lineHeight: 18, flex: 1 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#888', alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  checkboxOn: { borderColor: '#00ff88', backgroundColor: '#00ff88' },
  cta: { padding: 18, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center', marginTop: 24 },
  ctaText: { fontSize: 13, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
});
