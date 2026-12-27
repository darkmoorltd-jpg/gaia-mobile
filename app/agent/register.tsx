import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  Alert, ActivityIndicator, KeyboardAvoidingView, Platform, Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';
import { NIGERIA_STATES, lgasForState } from '../../src/data/nigeria_locations';
import { NIGERIAN_BANK_NAMES, findBankCode } from '../../src/data/nigerian_banks';
import Dropdown from '../../src/components/Dropdown';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

type BankAccount = {
  id: string; // local id
  bank_name: string;
  account_number: string;
  account_name: string;
  resolved: boolean;
};

const newBankAccount = (): BankAccount => ({
  id: Math.random().toString(36).slice(2),
  bank_name: '',
  account_number: '',
  account_name: '',
  resolved: false,
});

export default function AgentRegister() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  // Core
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [dob, setDob] = useState('');
  const [sex, setSex] = useState('');
  const [stateName, setStateName] = useState('Kaduna');
  const [lga, setLga] = useState('');
  const [ward, setWard] = useState('');
  const [community, setCommunity] = useState('');
  const [address, setAddress] = useState('');
  const [farmGps, setFarmGps] = useState<{ latitude: number; longitude: number; accuracy: number } | null>(null);
  const [capturingFarmGps, setCapturingFarmGps] = useState(false);

  // Identity
  const [nin, setNin] = useState('');
  const [ninVerified, setNinVerified] = useState(false);
  const [verifyingNin, setVerifyingNin] = useState(false);
  const [bvn, setBvn] = useState('');
  const [idType, setIdType] = useState('National ID');
  const [idNumber, setIdNumber] = useState('');
  const [idOcrBusy, setIdOcrBusy] = useState(false);
  const [idOcrResult, setIdOcrResult] = useState<any>(null);

  // Photos
  const [portraitPhoto, setPortraitPhoto] = useState<string | null>(null);
  const [idPhoto, setIdPhoto] = useState<string | null>(null);
  const [selfie, setSelfie] = useState<string | null>(null);

  // Bank accounts (multiple)
  const [accounts, setAccounts] = useState<BankAccount[]>([newBankAccount()]);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const [ndpaConsent, setNdpaConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  const resetForm = () => {
    setFullName(''); setPhone(''); setEmail(''); setPassword('');
    setDob(''); setSex(''); setLga(''); setWard(''); setCommunity(''); setAddress('');
    setNin(''); setNinVerified(false); setBvn(''); setIdType('National ID'); setIdNumber('');
    setPortraitPhoto(null); setIdPhoto(null); setSelfie(null); setFarmGps(null);
    setAccounts([newBankAccount()]); setNdpaConsent(false);
  };

  const pickPhoto = async (setter: (v: string) => void) => {
    const r = await ImagePicker.launchCameraAsync({ quality: 0.7, allowsEditing: true });
    if (!r.canceled) setter(r.assets[0].uri);
  };

  const captureFarmGps = async () => {
    setCapturingFarmGps(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        throw new Error('Location permission is required. Enable location access to capture the farm site.');
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation });
      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;
      const accuracy = position.coords.accuracy ?? 9999;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
          latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 ||
          (latitude === 0 && longitude === 0)) {
        throw new Error('The device returned invalid GPS coordinates. Move outdoors and try again.');
      }
      if (accuracy > 50) {
        throw new Error('GPS accuracy is too weak (±' + Math.round(accuracy) + 'm). Move to an open area and retry.');
      }
      setFarmGps({ latitude, longitude, accuracy });
      Alert.alert('Farm location captured', 'Coordinates saved at ±' + Math.round(accuracy) + 'm. Capture this while physically at the farmer’s farm, not at your office.');
    } catch (error: any) {
      Alert.alert('Farm GPS unavailable', error?.message || 'Could not capture the farm location.');
    } finally {
      setCapturingFarmGps(false);
    }
  };

  const scanIdentityDocument = async () => {
    if (!idPhoto) return Alert.alert('Document required', 'Capture the government identity document first.');
    if (!fullName.trim() || !dob.trim()) {
      return Alert.alert('Missing details', 'Enter the farmer’s full name and date of birth before running the document comparison.');
    }

    const documentTypeMap: Record<string, string> = {
      'National ID': 'nin_slip',
      'NIN Slip': 'nin_slip',
      'BVN Document': 'bvn_document',
      'License': 'drivers_licence',
      'Passport': 'international_passport',
      'Voter Card': 'voters_card',
    };
    const documentType = documentTypeMap[idType];
    if (!documentType) return Alert.alert('Unsupported document', 'Select a supported identity document type.');

    const expectedNumber = documentType === 'nin_slip' ? nin
      : documentType === 'bvn_document' ? bvn
      : idNumber;
    if (['nin_slip', 'bvn_document'].includes(documentType) &&
        (!expectedNumber || !/^\d{11}$/.test(expectedNumber))) {
      return Alert.alert('Identity number required', 'Enter the matching 11-digit identity number before scanning.');
    }

    setIdOcrBusy(true);
    setIdOcrResult(null);
    try {
      const session = await supabase.auth.getSession();
      const token = session.data.session?.access_token;
      if (!token) throw new Error('Your session has expired. Sign in again.');

      const extension = (idPhoto.split('.').pop() || 'jpg').split('?')[0].toLowerCase();
      const mime = extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
      const form = new FormData();
      form.append('document_type', documentType);
      form.append('expected_number', expectedNumber || '');
      form.append('expected_full_name', fullName.trim());
      form.append('expected_date_of_birth', dob.trim());
      form.append('image', {
        uri: idPhoto,
        name: 'identity-document.' + (mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg'),
        type: mime,
      } as any);

      const response = await fetch(API_BASE + '/identity-document/ocr', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: form,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || 'Identity document scan failed.');
      if (result?.ok !== true || !result?.status) throw new Error('The identity service returned an invalid response.');

      setIdOcrResult(result);
      if (result.status === 'matched') {
        Alert.alert('Document comparison passed', 'The visible document details match the information entered. Official identity verification is still required.');
      } else if (result.status === 'mismatch') {
        Alert.alert('Identity mismatch', 'The document details do not match the entered information. Correct the details or send the case for manual review.');
      } else {
        Alert.alert('Manual review required', 'The document could not be confidently matched. Retake a clearer image or request an authorised manual review.');
      }
    } catch (error: any) {
      Alert.alert('Document scan failed', error?.message || 'Please try again.');
    } finally {
      setIdOcrBusy(false);
    }
  };

  const uploadPhoto = async (uri: string, farmerId: string, folder: string): Promise<string | null> => {
    try {
      const resp = await fetch(uri);
      const blob = await resp.blob();
      const ext = (uri.split('.').pop() || 'jpg').toLowerCase();
      const path = `${farmerId}/${folder}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from('farmer-assets').upload(path, blob, {
        contentType: blob.type || 'image/jpeg',
        upsert: false,
      });
      if (error) throw new Error(`Failed to upload ${folder} image: ${error.message}`);
      const { data, error: signedUrlError } = await supabase.storage.from('farmer-assets').createSignedUrl(path, 60 * 60 * 24 * 30);
      if (signedUrlError || !data?.signedUrl) throw new Error(`Failed to create access URL for ${folder} image`);
      return data.signedUrl;
    } catch (error: any) {
      throw new Error(error?.message || `Failed to upload ${folder} image`);
    }
  };

  const verifyNIN = async () => {
    if (!nin || nin.replace(/\D/g, '').length !== 11) {
      Alert.alert('Invalid NIN', 'NIN must be exactly 11 digits');
      return;
    }
    setVerifyingNin(true);
    try {
      const sess = await supabase.auth.getSession();
      const token = sess.data.session?.access_token;
      const res = await fetch(API_BASE + '/verify-nin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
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
        Alert.alert('NIN Verified ✅', data.full_name);
      } else if (data.reason === 'not_found') {
        Alert.alert('Not Found', 'No NIMC record matches that NIN.');
      } else {
        Alert.alert('Verification Failed', data.detail || data.message || 'Could not verify NIN');
      }
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Network error');
    } finally { setVerifyingNin(false); }
  };

  // ── Bank accounts ──
  const addBankAccount = () => {
    if (accounts.length >= 5) return Alert.alert('Limit', 'Max 5 bank accounts');
    setAccounts([...accounts, newBankAccount()]);
  };
  const removeBankAccount = (id: string) => {
    if (accounts.length === 1) return Alert.alert('Required', 'At least 1 bank account required');
    setAccounts(accounts.filter(a => a.id !== id));
  };
  const updateAccount = (id: string, field: keyof BankAccount, value: any) => {
    setAccounts(accounts.map(a => a.id === id ? { ...a, [field]: value, resolved: field === 'account_number' || field === 'bank_name' ? false : a.resolved } : a));
  };

  const resolveAccount = async (acct: BankAccount) => {
    if (!acct.bank_name) return Alert.alert('Pick a bank first');
    if (acct.account_number.length !== 10) return Alert.alert('Enter 10-digit account number');
    const code = findBankCode(acct.bank_name);
    if (!code) return Alert.alert('Bank not supported');

    setResolvingId(acct.id);
    try {
      const { data, error } = await supabase.functions.invoke('paystack-verify-account', {
        body: { account_number: acct.account_number, bank_code: code },
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || 'Could not resolve');
      setAccounts(accounts.map(a => a.id === acct.id ? { ...a, account_name: data.account_name, resolved: true } : a));
    } catch (e: any) {
      Alert.alert('Verification failed', e.message);
    } finally { setResolvingId(null); }
  };

  const navigateToVerify = (farmerId: string) => {
    resetForm();
    router.replace('/agent/verify?farmerId=' + farmerId as any);
  };

  const submit = async () => {
    if (!fullName.trim() || !phone.trim()) return Alert.alert('Missing', 'Name and phone required.');
    if (!password || password.length < 6) return Alert.alert('Password', 'Min 6 characters.');
    if (!stateName.trim() || !lga.trim()) return Alert.alert('Missing', 'State and LGA required.');
    if (!farmGps) return Alert.alert('Farm GPS required', 'Capture the farm coordinates while physically at the farm. This is what places the registered farm on your field map.');
    if (!/^\\d{11}$/.test(nin)) return Alert.alert('NIN', 'Enter an 11-digit NIN.');
    if (!ninVerified) return Alert.alert('NIN verification required', 'Verify the farmer’s NIN before creating the farmer account.');
    if (idOcrResult?.status === 'mismatch') return Alert.alert('Identity mismatch', 'Resolve the document mismatch before submitting this farmer registration.');
    if (bvn && !/^\\d{11}$/.test(bvn)) return Alert.alert('BVN', 'BVN must contain exactly 11 digits.');
    if (!portraitPhoto) return Alert.alert('Required', 'Farmer portrait required.');
    if (!idPhoto) return Alert.alert('Required', 'Government ID photo required.');
    if (!selfie) return Alert.alert('Required', 'Selfie with ID required.');

    // Bank validation
    if (accounts.length === 0) return Alert.alert('Required', 'At least 1 bank account required');
    for (const acct of accounts) {
      if (!acct.bank_name) return Alert.alert('Bank', 'Bank name required for every account');
      if (acct.account_number.length !== 10) return Alert.alert('Bank', 'Each account needs 10-digit number');
      if (!acct.resolved) return Alert.alert('Bank', 'Verify each bank account before submitting');
    }

    if (!ndpaConsent) return Alert.alert('Consent Required', 'You must confirm the NDPA consent.');

    setBusy(true);
    try {
      const sess = await supabase.auth.getSession();
      const token = sess.data.session?.access_token;
      if (!token) throw new Error('Not authenticated');

      // Pre-check for existing farmer
      let existing: any = null;
      try {
        const { data, error } = await supabase.rpc('agent_lookup_farmer_by_phone', { p_phone: phone.trim() });
        if (error) throw new Error(`Could not check for an existing farmer: ${error.message}`);
        existing = data;
      } catch (e: any) {
        throw new Error(e?.message || 'Could not check for an existing farmer. Please retry.');
      }

      if (existing && existing.found) {
        setBusy(false);
        if (existing.owned_by_you) {
          if (existing.verification_status === 'approved') {
            return Alert.alert('Farmer already verified ✅', `${existing.name} is already registered and verified on your account.`);
          }
          Alert.alert('Farmer already registered', `${existing.name} is already on your account.\n\nContinue to verify?`, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Continue to verify', onPress: () => navigateToVerify(existing.farmer_id) },
          ]);
          return;
        } else {
          return Alert.alert('Phone already in use', `Registered by ${existing.registered_by_agent_name}. Contact admin.`);
        }
      }

      // 1. Create auth user via external API
      const r = await fetch(API_BASE + '/agent/register-farmer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({
          full_name: fullName.trim(), phone: phone.trim(),
          email: email.trim() || null, password: password.trim(),
          state: stateName.trim(), lga: lga.trim() || null,
          crop: null, farm_size_acres: null, gps_lat: farmGps.latitude, gps_lng: farmGps.longitude,
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.detail || data.error || 'HTTP ' + r.status);
      if (!data?.farmer_id || typeof data.farmer_id !== 'string') {
        throw new Error('Farmer account creation returned no valid farmer ID. Contact support before retrying.');
      }

      // 2. Upload photos
      let portraitUrl: string | null = null;
      let idUrl: string | null = null;
      let selfieUrl: string | null = null;
      {
        [portraitUrl, idUrl, selfieUrl] = await Promise.all([
          uploadPhoto(portraitPhoto, data.farmer_id, 'portrait'),
          uploadPhoto(idPhoto, data.farmer_id, 'id'),
          uploadPhoto(selfie, data.farmer_id, 'selfie'),
        ]);
      }

      // 3. Fill farmer_registry + user_profiles
      const { error: rpcErr } = await supabase.rpc('agent_complete_farmer_registration', {
        p_farmer_user_id: data.farmer_id,
        p_full_name: fullName.trim(), p_phone: phone.trim(),
        p_state: stateName.trim(), p_lga: lga.trim() || null, p_ward: ward.trim() || null,
        p_farmer_category: null, p_farmer_subcategory: null,
        p_farm_size_acres: null, p_gps_lat: farmGps.latitude, p_gps_lng: farmGps.longitude,
        p_data: {
          community: community.trim() || null,
          address: address.trim() || null,
          date_of_birth: dob || null, sex: sex || null,
          nin: nin, nin_verified: ninVerified,
          bvn: bvn || null,
          id_type: idType, id_number: idNumber || null,
          farmer_portrait_url: portraitUrl, id_document_url: idUrl,
          selfie_url: selfieUrl,
          bank_name: accounts[0].bank_name,
          bank_account_number: accounts[0].account_number,
          bank_account_name: accounts[0].account_name,
          bank_code: findBankCode(accounts[0].bank_name) || null,
          ndpa_consent: true,
        },
      });
      if (rpcErr) throw rpcErr;

      // 4. Save all bank accounts (including default)
      const { error: bankErr } = await supabase.rpc('agent_save_bank_accounts', {
        p_farmer_id: data.farmer_id,
        p_accounts: accounts.map(a => ({
          bank_name: a.bank_name,
          bank_code: findBankCode(a.bank_name) || null,
          account_number: a.account_number,
          account_name: a.account_name,
          is_verified: true,
        })),
      });
      if (bankErr) throw new Error(`Farmer profile saved, but bank accounts were not saved: ${bankErr.message}. Do not create another farmer account; retry support recovery.`);

      // 5. Update farmer_verifications with the uploaded docs
      const { error: verificationErr } = await supabase.from('farmer_verifications').upsert({
        user_id: data.farmer_id,
        full_name: fullName.trim(),
        phone: phone.trim(),
        state: stateName.trim(),
        lga: lga.trim() || null,
        address: address.trim() || null,
        nin: nin, bvn: bvn || null,
        id_type: idType, id_number: idNumber || null,
        id_image_url: idUrl,
        selfie_url: selfieUrl,
        submitted_by_agent: user?.id,
        status: 'pending',
      } as any, { onConflict: 'user_id' });
      if (verificationErr) throw new Error(`Farmer profile saved, but the verification record was not saved: ${verificationErr.message}. Do not create another farmer account; contact support for recovery.`);

      navigateToVerify(data.farmer_id);
    } catch (e: any) {
      Alert.alert('Failed', e.message);
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Register Farmer</Text>
        <Text style={styles.sub}>Step 1 of 2 — Identity, KYC docs, banking. Farm enterprises captured in Verify.</Text>

        {/* ── PERSONAL ── */}
        <Text style={styles.sectionLabel}>PERSONAL</Text>
        <Text style={styles.label}>FULL NAME *</Text>
        <TextInput value={fullName} onChangeText={setFullName} editable={!ninVerified}
          style={[styles.input, ninVerified && { opacity: 0.6 }]} placeholderTextColor="#888" placeholder="First Last" />
        <Text style={styles.label}>PHONE *</Text>
        <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.input} placeholderTextColor="#888" />
        <Text style={styles.label}>EMAIL (optional)</Text>
        <TextInput value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" style={styles.input} placeholderTextColor="#888" />
        <Text style={styles.label}>PASSWORD * (min 6)</Text>
        <TextInput value={password} onChangeText={setPassword} secureTextEntry style={styles.input} placeholderTextColor="#888" />
        <Text style={styles.label}>DATE OF BIRTH</Text>
        <TextInput value={dob} onChangeText={setDob} editable={!ninVerified}
          placeholder="1990-01-15" placeholderTextColor="#888"
          style={[styles.input, ninVerified && { opacity: 0.6 }]} />
        <Text style={styles.label}>SEX</Text>
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
          {['male', 'female', 'other'].map(opt => (
            <Pressable key={opt} onPress={() => setSex(opt)}
              style={{ flex: 1, padding: 12, borderRadius: 8, backgroundColor: sex === opt ? '#00ff88' : '#222', alignItems: 'center' }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: sex === opt ? '#000' : '#888', textTransform: 'uppercase' }}>{opt}</Text>
            </Pressable>
          ))}
        </View>

        {/* ── LOCATION ── */}
        <Text style={styles.sectionLabel}>LOCATION</Text>
        <Dropdown label="STATE *" value={stateName} options={NIGERIA_STATES}
          onChange={(v: string) => { setStateName(v); setLga(''); }} />
        <Dropdown label="LGA *" value={lga} options={lgasForState(stateName)} onChange={setLga}
          placeholder={stateName ? `Select LGA in ${stateName}` : 'Pick a state first'} />
        <Text style={styles.label}>WARD</Text>
        <TextInput value={ward} onChangeText={setWard} style={styles.input} placeholderTextColor="#888" />
        <Text style={styles.label}>COMMUNITY</Text>
        <TextInput value={community} onChangeText={setCommunity} style={styles.input} placeholderTextColor="#888" placeholder="Village name" />
        <Text style={styles.label}>RESIDENTIAL ADDRESS</Text>
        <TextInput value={address} onChangeText={setAddress} multiline style={[styles.input, { minHeight: 60 }]}
          placeholderTextColor="#888" placeholder="Street, house number, landmark" />

        {/* ── FARM LOCATION ── */}
        <Text style={styles.sectionLabel}>FARM LOCATION · REQUIRED FOR FIELD MAP</Text>
        <Text style={styles.hint}>Capture GPS while standing at the actual farm. Do not use your office or home location.</Text>
        <Pressable onPress={captureFarmGps} disabled={capturingFarmGps}
          style={{ padding: 14, borderRadius: 12, borderWidth: 1, borderColor: farmGps ? '#00ff88' : '#ffb300',
            backgroundColor: farmGps ? 'rgba(0,255,136,0.1)' : 'rgba(255,179,0,0.08)', marginBottom: 12, alignItems: 'center' }}>
          {capturingFarmGps ? <ActivityIndicator color="#00ff88" /> : (
            <Text style={{ color: farmGps ? '#00ff88' : '#ffb300', fontWeight: '900', fontSize: 12 }}>
              {farmGps ? '✓ FARM GPS CAPTURED · ±' + Math.round(farmGps.accuracy) + 'm' : '⌖ CAPTURE FARM GPS'}
            </Text>
          )}
          {farmGps ? <Text style={{ color: palette.textMuted, fontSize: 10, marginTop: 5 }}>
            {farmGps.latitude.toFixed(6)}, {farmGps.longitude.toFixed(6)}
          </Text> : null}
        </Pressable>

        {/* ── IDENTITY ── */}
        <Text style={styles.sectionLabel}>IDENTITY</Text>
        <Text style={styles.label}>NIN (11 digits) *</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          <TextInput value={nin} onChangeText={setNin} keyboardType="number-pad" maxLength={11}
            style={[styles.input, { flex: 1, marginBottom: 0 }]} placeholderTextColor="#888" />
          <Pressable onPress={verifyNIN} disabled={verifyingNin || ninVerified}
            style={{ backgroundColor: ninVerified ? 'rgba(0,255,136,0.2)' : '#222', borderWidth: 1, borderColor: '#00ff88',
              paddingHorizontal: 16, justifyContent: 'center', borderRadius: 12 }}>
            {verifyingNin ? <ActivityIndicator color="#00ff88" /> :
              <Text style={{ color: '#00ff88', fontWeight: '900' }}>{ninVerified ? '✅ VERIFIED' : 'VERIFY'}</Text>}
          </Pressable>
        </View>

        <Text style={styles.label}>BVN (11 digits)</Text>
        <TextInput value={bvn} onChangeText={setBvn} keyboardType="number-pad" maxLength={11} style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.label}>ID TYPE</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12, marginBottom: 8 }}>
          {['National ID','NIN Slip','BVN Document','License','Passport','Voter Card'].map(t => (
            <Pressable key={t} onPress={() => { setIdType(t); setIdOcrResult(null); }}
              style={[styles.chip, idType === t && styles.chipOn]}>
              <Text style={[styles.chipTxt, idType === t && styles.chipTxtOn]}>{t}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={styles.label}>ID NUMBER</Text>
        <TextInput value={idNumber} onChangeText={setIdNumber} style={styles.input} placeholderTextColor="#888" />

        {/* ── PHOTOS ── */}
        <Text style={styles.sectionLabel}>PHOTOS & DOCUMENTS</Text>
        <Text style={styles.label}>FARMER PORTRAIT *</Text>
        <Pressable onPress={() => pickPhoto(setPortraitPhoto)}
          style={[styles.photoBtn, portraitPhoto && styles.photoBtnFilled]}>
          {portraitPhoto ? <Image source={{ uri: portraitPhoto }} style={{ width: '100%', height: 140, borderRadius: 10 }} />
            : <Text style={styles.photoTxt}>📸 TAKE PORTRAIT</Text>}
        </Pressable>

        <Text style={styles.label}>GOVERNMENT ID PHOTO *</Text>
        <Pressable onPress={() => pickPhoto(setIdPhoto)}
          style={[styles.photoBtn, idPhoto && styles.photoBtnFilled]}>
          {idPhoto ? <Image source={{ uri: idPhoto }} style={{ width: '100%', height: 140, borderRadius: 10 }} />
            : <Text style={styles.photoTxt}>📸 TAKE ID DOCUMENT</Text>}
        </Pressable>

        <Pressable onPress={scanIdentityDocument} disabled={!idPhoto || idOcrBusy}
          style={[styles.photoBtn, { minHeight: 48, marginTop: 8, borderColor: '#00ff88', opacity: !idPhoto || idOcrBusy ? 0.55 : 1 }]}>
          {idOcrBusy ? <ActivityIndicator color="#00ff88" /> :
            <Text style={styles.photoTxt}>✦ SCAN & COMPARE ID WITH GAIA</Text>}
        </Pressable>
        {idOcrResult ? (
          <View style={{ padding: 12, marginTop: 8, marginBottom: 12, borderRadius: 10, backgroundColor: '#151515', borderWidth: 1, borderColor: idOcrResult.status === 'matched' ? '#00ff88' : idOcrResult.status === 'mismatch' ? '#ff5555' : '#d6a84b' }}>
            <Text style={{ color: idOcrResult.status === 'matched' ? '#00ff88' : idOcrResult.status === 'mismatch' ? '#ff7777' : '#e6c16a', fontWeight: '900' }}>
              {idOcrResult.status === 'matched' ? 'DOCUMENT MATCHED' : idOcrResult.status === 'mismatch' ? 'IDENTITY MISMATCH' : 'MANUAL REVIEW REQUIRED'}
            </Text>
            <Text style={{ color: '#ddd', marginTop: 6 }}>Name: {idOcrResult.extracted?.full_name || 'Not readable'}</Text>
            <Text style={{ color: '#ddd' }}>Date of birth: {idOcrResult.extracted?.date_of_birth || 'Not readable'}</Text>
            <Text style={{ color: '#ddd' }}>Document number: {idOcrResult.extracted?.identity_number_masked || 'Not readable'}</Text>
            <Text style={{ color: '#999', marginTop: 6, fontSize: 11 }}>{idOcrResult.message}</Text>
          </View>
        ) : null}

        <Text style={styles.label}>SELFIE WITH ID *</Text>
        <Pressable onPress={() => pickPhoto(setSelfie)}
          style={[styles.photoBtn, selfie && styles.photoBtnFilled]}>
          {selfie ? <Image source={{ uri: selfie }} style={{ width: '100%', height: 140, borderRadius: 10 }} />
            : <Text style={styles.photoTxt}>📸 TAKE SELFIE HOLDING ID</Text>}
        </Pressable>

        {/* ── BANK ACCOUNTS (MULTI) ── */}
        <Text style={styles.sectionLabel}>BANK ACCOUNTS ({accounts.length}/5)</Text>
        <Text style={styles.hint}>Add multiple accounts — first one is the default payout account.</Text>

        {accounts.map((acct, idx) => (
          <View key={acct.id} style={styles.acctCard}>
            <View style={styles.acctHeader}>
              <Text style={styles.acctBadge}>{idx === 0 ? '★ DEFAULT' : `ACCOUNT ${idx + 1}`}</Text>
              {idx > 0 ? (
                <Pressable onPress={() => removeBankAccount(acct.id)}>
                  <Text style={styles.acctRemove}>✕ REMOVE</Text>
                </Pressable>
              ) : null}
            </View>

            <Text style={styles.label}>BANK *</Text>
            <Dropdown
              label=""
              value={acct.bank_name}
              options={NIGERIAN_BANK_NAMES}
              onChange={(v: string) => updateAccount(acct.id, 'bank_name', v)}
            />

            <Text style={styles.label}>ACCOUNT NUMBER * (10 digits)</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              <TextInput
                value={acct.account_number}
                onChangeText={(t) => updateAccount(acct.id, 'account_number', t.replace(/\D/g, '').slice(0, 10))}
                keyboardType="number-pad" maxLength={10}
                style={[styles.input, { flex: 1, marginBottom: 0 }]} placeholderTextColor="#888" />
              <Pressable onPress={() => resolveAccount(acct)}
                disabled={resolvingId === acct.id || acct.account_number.length !== 10 || !acct.bank_name}
                style={[styles.resolveBtn, (resolvingId === acct.id || acct.account_number.length !== 10 || !acct.bank_name) && { opacity: 0.4 }]}>
                {resolvingId === acct.id ? <ActivityIndicator color="#000" size="small" />
                  : <Text style={styles.resolveBtnTxt}>{acct.resolved ? '✓' : 'VERIFY'}</Text>}
              </Pressable>
            </View>

            {acct.resolved ? (
              <View style={styles.resolvedBox}>
                <Text style={styles.resolvedLbl}>✅ VERIFIED ACCOUNT NAME</Text>
                <Text style={styles.resolvedTxt}>{acct.account_name}</Text>
              </View>
            ) : null}
          </View>
        ))}

        {accounts.length < 5 ? (
          <Pressable onPress={addBankAccount} style={styles.addAcctBtn}>
            <Text style={styles.addAcctTxt}>+ ADD ANOTHER BANK ACCOUNT ({5 - accounts.length} more)</Text>
          </Pressable>
        ) : null}

        {/* ── CONSENT ── */}
        <View style={{ marginTop: 24, padding: 16, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, borderWidth: 1, borderColor: '#333' }}>
          <Text style={{ fontSize: 11, fontWeight: '900', color: '#00ff88', letterSpacing: 1.5, marginBottom: 10 }}>
            NDPA 2023 CONSENT
          </Text>
          <Pressable onPress={() => setNdpaConsent(!ndpaConsent)}
            style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
            <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2,
              borderColor: ndpaConsent ? '#00ff88' : '#888', backgroundColor: ndpaConsent ? '#00ff88' : 'transparent',
              alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
              {ndpaConsent ? <Text style={{ fontSize: 14, fontWeight: '900', color: '#000' }}>✓</Text> : null}
            </View>
            <Text style={{ fontSize: 12, color: '#ccc', lineHeight: 18, flex: 1 }}>
              The farmer consents to GAIA collecting and processing identity, bank, and location data per NDPA 2023.
            </Text>
          </Pressable>
        </View>

        <Pressable onPress={submit} disabled={busy}
          style={[styles.cta, busy && { opacity: 0.5 }]}>
          {busy ? <ActivityIndicator color="#000" /> :
            <Text style={styles.ctaText}>REGISTER & CONTINUE TO VERIFY</Text>}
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
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chipOn: { borderColor: p.neon, backgroundColor: 'rgba(0,255,136,0.12)' },
  chipTxt: { fontSize: 11, fontWeight: '700', color: p.textDim },
  chipTxtOn: { color: p.neon },
  photoBtn: { padding: 20, borderRadius: 12, borderWidth: 1.5, borderColor: '#00ff88', borderStyle: 'dashed', alignItems: 'center', marginBottom: 12, backgroundColor: 'rgba(0,255,136,0.05)' },
  photoBtnFilled: { borderStyle: 'solid', padding: 4 },
  photoTxt: { color: '#00ff88', fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  hint: { fontSize: 11, color: p.textMuted, fontStyle: 'italic', marginBottom: 10 },
  acctCard: { padding: 14, marginBottom: 12, borderRadius: 12, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  acctHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  acctBadge: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1.5 },
  acctRemove: { fontSize: 10, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1 },
  resolveBtn: { backgroundColor: p.neon, paddingHorizontal: 20, borderRadius: 12, justifyContent: 'center', alignItems: 'center', minWidth: 100 },
  resolveBtnTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
  resolvedBox: { marginTop: 8, padding: 12, borderRadius: 10, backgroundColor: 'rgba(0,255,136,0.1)', borderWidth: 1, borderColor: p.neon },
  resolvedLbl: { fontSize: 9, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  resolvedTxt: { fontSize: 14, fontWeight: '900', color: p.text, marginTop: 4 },
  addAcctBtn: { padding: 14, borderRadius: 12, borderWidth: 1.5, borderColor: p.neon, borderStyle: 'dashed', alignItems: 'center', marginTop: 4, backgroundColor: 'rgba(0,255,136,0.05)' },
  addAcctTxt: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  cta: { padding: 18, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center', marginTop: 24 },
  ctaText: { fontSize: 13, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
});
