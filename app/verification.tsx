import React, { useMemo, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert,
  ActivityIndicator, Image, Modal, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { WebView } from 'react-native-webview';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';
import { NIGERIA_STATES, lgasForState } from '../src/data/nigeria_locations';
import { walletMe, hasWalletPin } from '../src/utils/wallet';

const API_BASE = 'https://gaia-api-xuly.onrender.com';
const PAYSTACK_PUBLIC = 'pk_live_3af5d245e74f86f0517d214b6872f4ac8236e057';
const FEE_KOBO = 200000;
const FEE_NAIRA = 2000;

type Step = 1 | 2;

const FARMER_CATEGORIES: Record<string, { icon: string; subs: string[]; countLabel?: string; countUnit?: string; group: string; assetName: string; isLivestock?: boolean }> = {
  'Arable Crops': { group: 'CROPS', icon: '🌾', subs: ['Maize','Rice','Sorghum','Millet','Cowpea','Soybean','Groundnut','Sesame','Wheat'], assetName: 'Crop Field' },
  'Tree Crops': { group: 'CROPS', icon: '🌴', subs: ['Cocoa','Oil Palm','Coconut','Cashew','Rubber','Coffee','Kola Nut','Shea'], countLabel: 'Number of Trees', countUnit: 'trees', assetName: 'Tree Plantation' },
  'Horticulture': { group: 'CROPS', icon: '🥬', subs: ['Tomato','Pepper','Onion','Cabbage','Lettuce','Carrot','Cucumber','Okra','Spinach','Watermelon'], assetName: 'Vegetable Garden' },
  'Roots & Tubers': { group: 'CROPS', icon: '🥔', subs: ['Cassava','Yam','Potato','Sweet Potato','Cocoyam','Ginger','Turmeric'], assetName: 'Roots Field' },
  'Cash Crops': { group: 'CROPS', icon: '💵', subs: ['Cotton','Sugarcane','Tobacco','Jute','Kenaf'], assetName: 'Cash Crop Field' },
  'Agro-Forestry': { group: 'CROPS', icon: '🌳', subs: ['Teak','Iroko','Mahogany','Bamboo','Eucalyptus','Gmelina','Pine'], countLabel: 'Number of Trees', countUnit: 'trees', assetName: 'Forest Plot' },
  'Horticulture (Flowers)': { group: 'CROPS', icon: '🌺', subs: ['Roses','Lilies','Orchids','Ornamental Plants'], assetName: 'Flower Garden' },
  'Medicinal & Herbs': { group: 'CROPS', icon: '🌿', subs: ['Moringa','Bitter Leaf','Neem','Lemon Grass','Aloe Vera','Scent Leaf'], assetName: 'Herb Farm' },
  'Mushroom': { group: 'CROPS', icon: '🍄', subs: ['Oyster Mushroom','Button Mushroom','Shiitake'], countLabel: 'Number of Bags', countUnit: 'bags', assetName: 'Mushroom Farm' },
  'Cattle': { group: 'LIVESTOCK', icon: '🐄', subs: ['Beef Cattle','Dairy Cattle','Cattle Fattening','Breeding'], countLabel: 'Number of Cattle', countUnit: 'heads', assetName: 'Cattle Ranch', isLivestock: true },
  'Sheep & Goats': { group: 'LIVESTOCK', icon: '🐐', subs: ['Sheep','Goats','Both'], countLabel: 'Number of Animals', countUnit: 'animals', assetName: 'Sheep/Goat Pen', isLivestock: true },
  'Poultry': { group: 'LIVESTOCK', icon: '🐔', subs: ['Broilers','Layers','Turkeys','Ducks','Guinea Fowl','Hatchery'], countLabel: 'Number of Birds', countUnit: 'birds', assetName: 'Poultry House', isLivestock: true },
  'Micro Livestock': { group: 'LIVESTOCK', icon: '🐇', subs: ['Rabbits','Guinea Pigs','Grasscutter'], countLabel: 'Number of Units', countUnit: 'units', assetName: 'Micro Livestock Pen', isLivestock: true },
  'Snailery': { group: 'LIVESTOCK', icon: '🐌', subs: ['Giant African Snail','Achatina','Archachatina'], countLabel: 'Number of Snails', countUnit: 'snails', assetName: 'Snail Farm', isLivestock: true },
  'Beekeeping': { group: 'LIVESTOCK', icon: '🐝', subs: ['Honey Production','Bee Products','Pollination Services'], countLabel: 'Number of Hives', countUnit: 'hives', assetName: 'Apiary (Beehives)', isLivestock: true },
  'Leather/Hides': { group: 'LIVESTOCK', icon: '🐂', subs: ['Hides','Skins','Processing'], assetName: 'Leather Workshop' },
  'Aquaculture': { group: 'WATER', icon: '🐟', subs: ['Catfish','Tilapia','Mixed Fish','Hatchery'], countLabel: 'Number of Ponds', countUnit: 'ponds', assetName: 'Fish Pond', isLivestock: true },
  'Wild Fishery': { group: 'WATER', icon: '🎣', subs: ['Freshwater','Coastal','Riverine'], countLabel: 'Number of Boats', countUnit: 'boats', assetName: 'Fishing Site' },
  'Ornamental Fish': { group: 'WATER', icon: '🐠', subs: ['Aquarium Fish','Koi','Goldfish'], countLabel: 'Number of Tanks', countUnit: 'tanks', assetName: 'Fish Tanks' },
  'Pasture': { group: 'SERVICES', icon: '🌱', subs: ['Natural Pasture','Improved Pasture','Fodder Farm'], assetName: 'Pasture Land' },
  'Agro-Processing': { group: 'SERVICES', icon: '🏭', subs: ['Garri Processing','Palm Oil','Rice Milling','Feed Production','Fruit Juice'], assetName: 'Processing Facility' },
  'Seed/Nursery': { group: 'SERVICES', icon: '🌾', subs: ['Seed Production','Seedlings','Grafting'], assetName: 'Nursery' },
  'Hydroponics/Greenhouse': { group: 'SERVICES', icon: '🏠', subs: ['Hydroponics','Greenhouse','Vertical Farming'], assetName: 'Greenhouse' },
  'Palm Wine/Beverage': { group: 'SERVICES', icon: '🍷', subs: ['Palm Wine Tapping','Kunu','Zobo'], assetName: 'Brewery/Tapping Site' },
  'Compost/Fertilizer': { group: 'SERVICES', icon: '♻️', subs: ['Compost Production','Organic Fertilizer','Biogas'], assetName: 'Compost Site' },
  'Logistics/Transporter': { group: 'SERVICES', icon: '🚛', subs: ['Cold Truck','Dry Truck','Motorcycle','Boat'], assetName: 'Vehicle' },
  'Cooperative/Association': { group: 'SERVICES', icon: '🤝', subs: ['Crop Coop','Livestock Coop','Fisheries Coop','Mixed Coop'], countLabel: 'Number of Members', countUnit: 'members', assetName: 'Meeting Hall' },
};

function computeFarmScale(hectares: number): string {
  if (hectares < 1) return 'Subsistence (< 1 Ha)';
  if (hectares < 2) return 'Small (< 2 Ha)';
  if (hectares < 10) return 'Medium (2-10 Ha)';
  if (hectares < 100) return 'Large (10-100 Ha)';
  return 'Commercial (> 100 Ha)';
}

function newRef() { return 'GAIA_VER_' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase(); }

export default function Verification() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [step, setStep] = useState<Step>(1);

  // Identity
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [stateVal, setStateVal] = useState('Kaduna');
  const [lga, setLga] = useState('');
  const [ward, setWard] = useState('');
  const [community, setCommunity] = useState('');
  const [address, setAddress] = useState('');
  const [dob, setDob] = useState('');
  const [sex, setSex] = useState('');
  const [bvn, setBvn] = useState('');
  const [nin, setNin] = useState('');
  const [ninVerified, setNinVerified] = useState(false);
  const [verifyingNin, setVerifyingNin] = useState(false);
  const [idType, setIdType] = useState('National ID Card');
  const [idNumber, setIdNumber] = useState('');
  const [portraitImage, setPortraitImage] = useState<string | null>(null);
  const [idImage, setIdImage] = useState<string | null>(null);
  const [ndpaConsent, setNdpaConsent] = useState(false);
  const [selfie, setSelfie] = useState<string | null>(null);

  // Farm
  const [farmerCategory, setFarmerCategory] = useState('Arable Crops');
  const [crop, setCrop] = useState('Maize');
  const [enterpriseCount, setEnterpriseCount] = useState('');
  const [farmSize, setFarmSize] = useState('1');
  const [landAreaHectares, setLandAreaHectares] = useState('');
  const [landTenure, setLandTenure] = useState('Owned');
  const [titleType, setTitleType] = useState('None');
  const [titleNumber, setTitleNumber] = useState('');
  const [farmOrientation, setFarmOrientation] = useState('Stand Alone');
  const [practices, setPractices] = useState<string[]>([]);
  const [farmingStartYear, setFarmingStartYear] = useState('');
  const [season, setSeason] = useState('Rainy');
  const [expectedYield, setExpectedYield] = useState('');
  const [lastHarvestYield, setLastHarvestYield] = useState('');
  const [waterSource, setWaterSource] = useState('Rain-fed');
  const [storageType, setStorageType] = useState('None');
  const [assets, setAssets] = useState<string[]>([]);
  const [livestockBreed, setLivestockBreed] = useState('');
  const [vaccinationStatus, setVaccinationStatus] = useState('Not Vaccinated');
  const [vetContact, setVetContact] = useState('');
  const [mortalityLastCycle, setMortalityLastCycle] = useState('');

  // GPS + photos
  const [gpsLat, setGpsLat] = useState<number | null>(null);
  const [gpsLng, setGpsLng] = useState<number | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [assetPhoto, setAssetPhoto] = useState<string | null>(null);

  // Payment
  const [busy, setBusy] = useState(false);
  const [walletBalance, setWalletBalance] = useState(0);
  const [showPayModal, setShowPayModal] = useState(false);
  const [payMethod, setPayMethod] = useState<'wallet' | 'card'>('wallet');
  const [payRef, setPayRef] = useState<string | null>(null);
  const [cardRef, setCardRef] = useState<string | null>(null);

  const isLivestock = FARMER_CATEGORIES[farmerCategory]?.isLivestock === true;
  const assetName = FARMER_CATEGORIES[farmerCategory]?.assetName || 'Farm';
  const lgaOptions = lgasForState(stateVal);

  useFocusEffect(useCallback(() => {
    (async () => {
      const w = await walletMe();
      if (w) setWalletBalance(Number(w.wallet.balance || 0));
    })();
  }, []));

  const toggleArr = (arr: string[], set: (a: string[]) => void, v: string) =>
    set(arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);

  const captureGps = async () => {
    setGpsBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { Alert.alert('Permission denied'); return; }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setGpsLat(loc.coords.latitude); setGpsLng(loc.coords.longitude);
    } catch (e: any) { Alert.alert('GPS failed', e.message); }
    finally { setGpsBusy(false); }
  };

  const pickImage = async (setter: (s: string | null) => void) => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.7 });
    if (!r.canceled) setter(r.assets[0].uri);
  };

  const uploadPhoto = async (uri: string, key: string): Promise<string> => {
    const resp = await fetch(uri);
    const blob = await resp.blob();
    const ext = (uri.split('.').pop() || 'jpg').toLowerCase();
    const path = `${user!.id}/kyc-${key}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('verifications').upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
    if (error) throw error;
    const { data } = await supabase.storage.from('verifications').createSignedUrl(path, 60 * 60 * 24 * 30);
    return data?.signedUrl || '';
  };

  const verifyNIN = async () => {
    const cleanNin = nin.replace(/\\D/g, '');
    if (!/^\\d{11}$/.test(cleanNin)) return Alert.alert('Invalid NIN', 'NIN must contain exactly 11 digits.');
    setVerifyingNin(true);
    try {
      const session = await supabase.auth.getSession();
      const token = session.data.session?.access_token;
      if (!token) throw new Error('Your session has expired. Sign in again.');
      const response = await fetch(API_BASE + '/verify-nin', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ nin: cleanNin }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || result.error || 'NIN verification failed.');
      if (!result.verified || !result.full_name) throw new Error(result.detail || result.message || 'NIN could not be verified.');
      setFullName(result.full_name);
      if (result.date_of_birth) setDob(String(result.date_of_birth).slice(0, 10));
      if (result.gender) {
        const gender = String(result.gender).toLowerCase();
        if (gender.startsWith('m')) setSex('Male');
        else if (gender.startsWith('f')) setSex('Female');
      }
      setNinVerified(true);
      Alert.alert('NIN verified', 'The returned identity details have been populated.');
    } catch (error: any) { Alert.alert('NIN verification failed', error.message || 'Please retry.'); }
    finally { setVerifyingNin(false); }
  };

  const validateStep1 = (): string | null => {
    if (!fullName.trim()) return 'Full name required';
    if (!phone.trim() || phone.replace(/\D/g, '').length < 10) return 'Valid phone required';
    if (!stateVal) return 'State required';
    if (!lga) return 'LGA required';
    if (!/^\d{11}$/.test(nin.replace(/\D/g, ''))) return 'A valid 11-digit NIN is required';
    if (!ninVerified) return 'Verify the farmer’s NIN before continuing';
    if (bvn && bvn.replace(/\D/g, '').length !== 11) return 'BVN must be 11 digits';
    if (!portraitImage) return 'Farmer portrait required';
    if (!idImage) return 'Government ID photo required';
    if (!selfie) return 'Selfie with ID required';
    if (!ndpaConsent) return 'NDPA consent is required';
    return null;
  };

  const validateStep2 = (): string | null => {
    if (!farmSize || Number(farmSize) <= 0) return 'Farm size required';
    if (gpsLat == null || gpsLng == null) return 'Capture GPS location';
    if (!assetPhoto) return `Take ${assetName} photo`;
    return null;
  };

  const next = () => {
    const err = validateStep1();
    if (err) { Alert.alert('Missing', err); return; }
    setStep(2);
  };

  const payWithWallet = async () => {
    if (walletBalance < FEE_NAIRA) {
      Alert.alert('Insufficient wallet', `Balance ₦${walletBalance.toLocaleString()}, need ₦${FEE_NAIRA.toLocaleString()}`, [
        { text: 'Top up', onPress: () => router.push('/wallet' as any) },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    setShowPayModal(false);
    await submitVerification('wallet', null);
  };

  const startCardPayment = () => {
    const ref = newRef();
    setCardRef(ref);
    setPayRef(ref);
    setShowPayModal(false);
  };

  const submitVerification = async (method: 'wallet' | 'card', ref: string | null) => {
    setBusy(true);
    try {
      const portraitUrl = await uploadPhoto(portraitImage!, 'portrait');
      const idUrl = await uploadPhoto(idImage!, 'id');
      const selfieUrl = await uploadPhoto(selfie!, 'selfie');
      const assetUrl = await uploadPhoto(assetPhoto!, 'asset');

      const kyc = {
        full_name: fullName.trim(),
        phone: phone.trim(),
        state: stateVal,
        lga,
        ward: ward || null,
        community: community || null,
        address: address.trim() || null,
        date_of_birth: dob || null,
        sex: sex || null,
        bvn: bvn || null,
        nin: nin.replace(/\\D/g, ''),
        nin_verified: ninVerified,
        ndpa_consent: ndpaConsent,
        id_type: idType,
        id_number: idNumber || null,
        farmer_portrait_url: portraitUrl,
        id_image_url: idUrl,
        selfie_url: selfieUrl,
        gps_lat: gpsLat,
        gps_lon: gpsLng,
      };
      const farm = {
        primary_crops: crop,
        farmer_category: farmerCategory,
        farmer_subcategory: crop,
        enterprise_count: enterpriseCount ? Number(enterpriseCount) : null,
        enterprise_unit: enterpriseCount ? (FARMER_CATEGORIES[farmerCategory]?.countUnit || null) : null,
        farm_size_acres: farmSize ? Number(farmSize) : null,
        land_area_hectares: landAreaHectares ? Number(landAreaHectares) : null,
        farm_size_scale: farmSize ? computeFarmScale(Number(farmSize) * 0.4047) : null,
        land_tenure: landTenure,
        title_type: titleType !== 'None' ? titleType : null,
        title_number: titleNumber || null,
        farm_orientation: farmOrientation,
        farming_practices: practices,
        farming_season: season,
        farming_start_year: farmingStartYear ? Number(farmingStartYear) : null,
        current_season: season,
        expected_yield: expectedYield ? Number(expectedYield) : null,
        last_harvest_yield: lastHarvestYield ? Number(lastHarvestYield) : null,
        livestock_breed: isLivestock ? (livestockBreed || null) : null,
        vaccination_status: isLivestock ? vaccinationStatus : null,
        vet_contact: vetContact || null,
        mortality_last_cycle: mortalityLastCycle ? Number(mortalityLastCycle) : null,
        water_source: waterSource,
        storage_type: storageType,
        assets: assets,
        asset_photo_url: assetUrl,
      };

      const { data, error } = await supabase.rpc('submit_verification', {
        p_farmer_id: null,
        p_kyc: kyc,
        p_farm: farm,
        p_payment_method: method,
        p_payment_ref: ref,
      });
      if (error) throw error;
      if (!data?.ok) {
        if (data?.error === 'insufficient_balance') {
          Alert.alert('Insufficient wallet', `Balance ₦${Number(data.balance).toLocaleString()}`, [
            { text: 'Top up', onPress: () => router.push('/wallet' as any) },
          ]);
          return;
        }
        throw new Error(data?.error || 'Submission failed');
      }

      Alert.alert('Verification submitted ✅', 'Admin will review within 1-3 business days.', [
        { text: 'OK', onPress: () => router.replace('/(tabs)' as any) },
      ]);
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    } finally {
      setBusy(false);
      setPayRef(null);
      setCardRef(null);
    }
  };

  const paystackHTML = () => {
    if (!payRef) return '';
    return `
      <html><body style="margin:0;background:#000;">
      <script src="https://js.paystack.co/v1/inline.js"></script>
      <script>
        PaystackPop.setup({
          key: '${PAYSTACK_PUBLIC}',
          email: '${user?.email || 'user@gaia.app'}',
          amount: ${FEE_KOBO},
          currency: 'NGN',
          ref: '${payRef}',
          callback: function(response) {
            window.ReactNativeWebView.postMessage(JSON.stringify({status:'success', reference: response.reference}));
          },
          onClose: function() {
            window.ReactNativeWebView.postMessage(JSON.stringify({status:'closed'}));
          }
        }).openIframe();
      </script></body></html>`;
  };

  const onPaystackMessage = async (raw: string) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.status !== 'success') { setPayRef(null); return; }
      // Wait for webhook to mark pending_payments completed
      for (let i = 0; i < 12; i++) {
        await new Promise(r => setTimeout(r, 1000));
        const { data: pp } = await supabase.from('pending_payments').select('status').eq('reference', msg.reference).maybeSingle();
        if (pp?.status === 'completed') break;
      }
      await submitVerification('card', msg.reference);
    } catch (e: any) {
      Alert.alert('Payment verify failed', e.message);
      setPayRef(null);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Verify Your Account</Text>
        <View style={styles.progress}>
          <View style={[styles.progressDot, step >= 1 && styles.progressDotActive]} />
          <View style={[styles.progressDot, step >= 2 && styles.progressDotActive]} />
        </View>
        <Text style={styles.stepLabel}>Step {step} of 2 · {step === 1 ? 'Identity' : 'Farm Details'}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {step === 1 && (
          <>
            <Text style={styles.section}>PERSONAL INFORMATION</Text>
            <Text style={styles.label}>FULL NAME *</Text>
            <TextInput value={fullName} onChangeText={setFullName} style={styles.input} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>PHONE *</Text>
            <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.input} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>DATE OF BIRTH (YYYY-MM-DD)</Text>
            <TextInput value={dob} onChangeText={setDob} style={styles.input} placeholderTextColor={palette.textDim} placeholder="1990-01-15" />
            <Text style={styles.label}>SEX</Text>
            <View style={styles.row}>
              {['Male','Female','Other'].map(o => (
                <Pressable key={o} onPress={() => setSex(o)} style={[styles.chip, sex === o && styles.chipOn]}>
                  <Text style={[styles.chipTxt, sex === o && styles.chipTxtOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.section}>LOCATION</Text>
            <Text style={styles.label}>STATE *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
              {NIGERIA_STATES.map(s => (
                <Pressable key={s} onPress={() => { setStateVal(s); setLga(''); }} style={[styles.chip, stateVal === s && styles.chipOn]}>
                  <Text style={[styles.chipTxt, stateVal === s && styles.chipTxtOn]}>{s}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Text style={styles.label}>LGA * ({lgaOptions.length} available)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
              {lgaOptions.map(l => (
                <Pressable key={l} onPress={() => setLga(l)} style={[styles.chip, lga === l && styles.chipOn]}>
                  <Text style={[styles.chipTxt, lga === l && styles.chipTxtOn]}>{l}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Text style={styles.label}>WARD</Text>
            <TextInput value={ward} onChangeText={setWard} style={styles.input} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>COMMUNITY</Text>
            <TextInput value={community} onChangeText={setCommunity} style={styles.input} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>STREET ADDRESS</Text>
            <TextInput value={address} onChangeText={setAddress} multiline style={[styles.input, { minHeight: 60 }]} placeholderTextColor={palette.textDim} />

            <Text style={styles.section}>IDENTITY VERIFICATION</Text>
            <Text style={styles.label}>NIN (11 DIGITS) *</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              <TextInput value={nin} onChangeText={(v) => { setNin(v.replace(/\D/g, '').slice(0, 11)); setNinVerified(false); }} keyboardType="number-pad" maxLength={11} style={[styles.input, { flex: 1 }]} placeholderTextColor={palette.textDim} />
              <Pressable onPress={verifyNIN} disabled={verifyingNin || ninVerified} style={{ paddingHorizontal: 14, justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: palette.neon, backgroundColor: ninVerified ? 'rgba(0,255,136,0.12)' : palette.surface }}>
                {verifyingNin ? <ActivityIndicator color={palette.neon} /> : <Text style={{ color: palette.neon, fontWeight: '900', fontSize: 11 }}>{ninVerified ? 'VERIFIED ✓' : 'VERIFY NIN'}</Text>}
              </Pressable>
            </View>
            <Text style={styles.label}>BVN (11 DIGITS)</Text>
            <TextInput value={bvn} onChangeText={setBvn} keyboardType="number-pad" maxLength={11} style={styles.input} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>ID TYPE</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
              {['National ID Card','Driver\'s License','International Passport','Voter\'s Card','NIN Slip'].map(t => (
                <Pressable key={t} onPress={() => setIdType(t)} style={[styles.chip, idType === t && styles.chipOn]}>
                  <Text style={[styles.chipTxt, idType === t && styles.chipTxtOn]}>{t}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Text style={styles.label}>ID NUMBER</Text>
            <TextInput value={idNumber} onChangeText={setIdNumber} style={styles.input} placeholderTextColor={palette.textDim} />
            <Text style={styles.section}>PHOTOS & DOCUMENTS</Text>
            <Text style={styles.label}>FARMER PORTRAIT *</Text>
            <Pressable onPress={() => pickImage(setPortraitImage)} style={styles.photoBtn}>
              {portraitImage ? <Image source={{ uri: portraitImage }} style={styles.photo} /> : <Text style={styles.photoTxt}>📸 TAKE / UPLOAD FARMER PORTRAIT</Text>}
            </Pressable>
            <Text style={styles.label}>GOVERNMENT ID PHOTO *</Text>
            <Pressable onPress={() => pickImage(setIdImage)} style={styles.photoBtn}>
              {idImage ? <Image source={{ uri: idImage }} style={styles.photo} /> : <Text style={styles.photoTxt}>📸 TAKE ID PHOTO</Text>}
            </Pressable>
            <Text style={styles.label}>SELFIE HOLDING ID *</Text>
            <Pressable onPress={() => pickImage(setSelfie)} style={styles.photoBtn}>
              {selfie ? <Image source={{ uri: selfie }} style={styles.photo} /> : <Text style={styles.photoTxt}>📸 TAKE SELFIE</Text>}
            </Pressable>

            <View style={{ marginTop: 16, marginBottom: 18, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface }}>
              <Text style={[styles.label, { marginTop: 0 }]}>NDPA 2023 CONSENT *</Text>
              <Pressable onPress={() => setNdpaConsent(v => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: ndpaConsent ? palette.neon : palette.textMuted, backgroundColor: ndpaConsent ? palette.neon : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {ndpaConsent ? <Text style={{ color: '#000', fontWeight: '900' }}>✓</Text> : null}
                </View>
                <Text style={{ flex: 1, color: palette.text, fontSize: 12, lineHeight: 18 }}>I consent to GAIA collecting and processing my identity, contact, banking (if provided), and farm information for farmer registration and verification, in accordance with the NDPA 2023 and the stated purposes.</Text>
              </Pressable>
            </View>
            <Pressable onPress={next} style={styles.cta}>
              <Text style={styles.ctaTxt}>NEXT: FARM DETAILS</Text>
            </Pressable>
          </>
        )}

        {step === 2 && (
          <>
            <Pressable onPress={() => setStep(1)}><Text style={styles.back}>BACK TO IDENTITY</Text></Pressable>

            <Text style={styles.section}>FARM CATEGORY *</Text>
            {['CROPS','LIVESTOCK','WATER','SERVICES'].map(group => (
              <View key={group} style={{ marginBottom: 10 }}>
                <Text style={styles.groupLbl}>{group}</Text>
                <View style={styles.grid}>
                  {Object.entries(FARMER_CATEGORIES).filter(([_, v]) => v.group === group).map(([cat, v]) => (
                    <Pressable key={cat} onPress={() => { setFarmerCategory(cat); setCrop(v.subs[0]); }} style={[styles.catTile, farmerCategory === cat && styles.catTileOn]}>
                      <Text style={{ fontSize: 18 }}>{v.icon}</Text>
                      <Text style={[styles.catTxt, farmerCategory === cat && { color: '#000' }]} numberOfLines={2}>{cat}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}

            <Text style={styles.label}>PRIMARY ENTERPRISE</Text>
            <View style={styles.row}>
              {FARMER_CATEGORIES[farmerCategory]?.subs.map(sub => (
                <Pressable key={sub} onPress={() => setCrop(sub)} style={[styles.chip, crop === sub && styles.chipOn]}>
                  <Text style={[styles.chipTxt, crop === sub && styles.chipTxtOn]}>{sub}</Text>
                </Pressable>
              ))}
            </View>

            {FARMER_CATEGORIES[farmerCategory]?.countLabel && (
              <>
                <Text style={styles.label}>{FARMER_CATEGORIES[farmerCategory].countLabel!.toUpperCase()}</Text>
                <TextInput value={enterpriseCount} onChangeText={setEnterpriseCount} keyboardType="number-pad" style={styles.input} placeholderTextColor={palette.textDim} />
              </>
            )}

            <Text style={styles.section}>FARM SIZE & LAND</Text>
            <Text style={styles.label}>FARM SIZE (ACRES) *</Text>
            <TextInput value={farmSize} onChangeText={setFarmSize} keyboardType="numeric" style={styles.input} placeholderTextColor={palette.textDim} />
            {farmSize ? <Text style={styles.hint}>{computeFarmScale(parseFloat(farmSize) * 0.4047)}</Text> : null}
            <Text style={styles.label}>PRECISE HECTARES</Text>
            <TextInput value={landAreaHectares} onChangeText={setLandAreaHectares} keyboardType="numeric" style={styles.input} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>LAND TENURE</Text>
            <View style={styles.row}>
              {['Owned','Leased','Communal','Cooperative'].map(o => (
                <Pressable key={o} onPress={() => setLandTenure(o)} style={[styles.chip, landTenure === o && styles.chipOn]}>
                  <Text style={[styles.chipTxt, landTenure === o && styles.chipTxtOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>TITLE DOCUMENT</Text>
            <View style={styles.row}>
              {['None','C of O','Deed','Survey Plan','Family Land'].map(o => (
                <Pressable key={o} onPress={() => setTitleType(o)} style={[styles.chip, titleType === o && styles.chipOn]}>
                  <Text style={[styles.chipTxt, titleType === o && styles.chipTxtOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>
            {titleType !== 'None' && (
              <TextInput value={titleNumber} onChangeText={setTitleNumber} style={styles.input} placeholder="Title / Deed #" placeholderTextColor={palette.textDim} />
            )}

            <Text style={styles.section}>FARM PRACTICES</Text>
            <Text style={styles.label}>ORIENTATION</Text>
            <View style={styles.row}>
              {['Stand Alone','Isolated','Contiguous','Both'].map(o => (
                <Pressable key={o} onPress={() => setFarmOrientation(o)} style={[styles.chip, farmOrientation === o && styles.chipOn]}>
                  <Text style={[styles.chipTxt, farmOrientation === o && styles.chipTxtOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>PRACTICES</Text>
            <View style={styles.row}>
              {['Crop rotation','Land rotation','Organic','Irrigation'].map(o => (
                <Pressable key={o} onPress={() => toggleArr(practices, setPractices, o)} style={[styles.chip, practices.includes(o) && styles.chipOn]}>
                  <Text style={[styles.chipTxt, practices.includes(o) && styles.chipTxtOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>FARMING START YEAR</Text>
            <TextInput value={farmingStartYear} onChangeText={setFarmingStartYear} keyboardType="number-pad" maxLength={4} style={styles.input} placeholderTextColor={palette.textDim} placeholder="2015" />
            <Text style={styles.label}>SEASON</Text>
            <View style={styles.row}>
              {['Rainy','Dry','Both'].map(o => (
                <Pressable key={o} onPress={() => setSeason(o)} style={[styles.chip, season === o && styles.chipOn]}>
                  <Text style={[styles.chipTxt, season === o && styles.chipTxtOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.section}>PRODUCTION</Text>
            <Text style={styles.label}>EXPECTED YIELD (KG)</Text>
            <TextInput value={expectedYield} onChangeText={setExpectedYield} keyboardType="numeric" style={styles.input} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>LAST HARVEST (KG)</Text>
            <TextInput value={lastHarvestYield} onChangeText={setLastHarvestYield} keyboardType="numeric" style={styles.input} placeholderTextColor={palette.textDim} />

            {isLivestock && (
              <>
                <Text style={styles.section}>LIVESTOCK</Text>
                <Text style={styles.label}>BREED</Text>
                <TextInput value={livestockBreed} onChangeText={setLivestockBreed} style={styles.input} placeholderTextColor={palette.textDim} />
                <Text style={styles.label}>VACCINATION</Text>
                <View style={styles.row}>
                  {['Fully Vaccinated','Partially','Not Vaccinated'].map(o => (
                    <Pressable key={o} onPress={() => setVaccinationStatus(o)} style={[styles.chip, vaccinationStatus === o && styles.chipOn]}>
                      <Text style={[styles.chipTxt, vaccinationStatus === o && styles.chipTxtOn]}>{o}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.label}>VET CONTACT</Text>
                <TextInput value={vetContact} onChangeText={setVetContact} keyboardType="phone-pad" style={styles.input} placeholderTextColor={palette.textDim} />
                <Text style={styles.label}>MORTALITY LAST CYCLE</Text>
                <TextInput value={mortalityLastCycle} onChangeText={setMortalityLastCycle} keyboardType="number-pad" style={styles.input} placeholderTextColor={palette.textDim} />
              </>
            )}

            <Text style={styles.section}>ASSETS & INFRASTRUCTURE</Text>
            <Text style={styles.label}>WATER SOURCE</Text>
            <View style={styles.row}>
              {['Rain-fed','Well','Borehole','River','Dam','Irrigation'].map(o => (
                <Pressable key={o} onPress={() => setWaterSource(o)} style={[styles.chip, waterSource === o && styles.chipOn]}>
                  <Text style={[styles.chipTxt, waterSource === o && styles.chipTxtOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>STORAGE</Text>
            <View style={styles.row}>
              {['None','Granary','Warehouse','Cold Storage'].map(o => (
                <Pressable key={o} onPress={() => setStorageType(o)} style={[styles.chip, storageType === o && styles.chipOn]}>
                  <Text style={[styles.chipTxt, storageType === o && styles.chipTxtOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>EQUIPMENT</Text>
            <View style={styles.row}>
              {['Tractor','Plough','Water Pump','Sprayer','Motorcycle','Truck','Hand Tools'].map(o => (
                <Pressable key={o} onPress={() => toggleArr(assets, setAssets, o)} style={[styles.chip, assets.includes(o) && styles.chipOn]}>
                  <Text style={[styles.chipTxt, assets.includes(o) && styles.chipTxtOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.section}>GPS & FARM PHOTO</Text>
            <Pressable onPress={captureGps} disabled={gpsBusy} style={[styles.gpsBtn, gpsLat ? styles.gpsBtnOn : undefined]}>
              {gpsBusy ? <ActivityIndicator color={palette.neon} /> : (
                <Text style={styles.gpsTxt}>{gpsLat ? `📍 ${gpsLat.toFixed(5)}, ${gpsLng?.toFixed(5)}` : '📍 CAPTURE FARM GPS *'}</Text>
              )}
            </Pressable>
            <Pressable onPress={() => router.push(`/farm-mapping?farmerId=${user?.id}` as any)} style={[styles.gpsBtn, { borderColor: '#b388ff' }]}>
              <Text style={[styles.gpsTxt, { color: '#b388ff' }]}>🗺️ DRAW FARM POLYGON (NDFR)</Text>
            </Pressable>
            <Text style={styles.label}>{assetName.toUpperCase()} PHOTO *</Text>
            <Pressable onPress={() => pickImage(setAssetPhoto)} style={styles.photoBtn}>
              {assetPhoto ? <Image source={{ uri: assetPhoto }} style={styles.photo} /> : <Text style={styles.photoTxt}>📸 TAKE {assetName.toUpperCase()} PHOTO</Text>}
            </Pressable>

            <View style={styles.feeBox}>
              <Text style={styles.feeLbl}>VERIFICATION FEE</Text>
              <Text style={styles.feeVal}>₦{FEE_NAIRA.toLocaleString()}</Text>
              <Text style={styles.feeSub}>Wallet: ₦{walletBalance.toLocaleString()}</Text>
            </View>

            <Pressable onPress={() => {
              const err = validateStep2();
              if (err) { Alert.alert('Missing', err); return; }
              setShowPayModal(true);
            }} disabled={busy} style={[styles.cta, busy && { opacity: 0.5 }]}>
              {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>PAY & SUBMIT</Text>}
            </Pressable>
          </>
        )}
        <View style={{ height: 80 }} />
      </ScrollView>

      <Modal visible={showPayModal} transparent animationType="slide" onRequestClose={() => setShowPayModal(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Pay ₦{FEE_NAIRA.toLocaleString()}</Text>
            <Pressable onPress={payWithWallet} style={[styles.payOpt, { borderColor: palette.neon }]}>
              <Text style={styles.payOptTxt}>💳 GAIA Wallet (₦{walletBalance.toLocaleString()})</Text>
            </Pressable>
            <Pressable onPress={startCardPayment} style={[styles.payOpt, { borderColor: '#3b82f6', marginTop: 8 }]}>
              <Text style={[styles.payOptTxt, { color: '#3b82f6' }]}>💰 Pay with Card (Paystack)</Text>
            </Pressable>
            <Pressable onPress={() => setShowPayModal(false)} style={{ marginTop: 16, alignItems: 'center' }}>
              <Text style={{ color: '#888' }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={!!payRef} animationType="slide" onRequestClose={() => setPayRef(null)}>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {payRef ? (
            <WebView originWhitelist={['*']} source={{ html: paystackHTML() }}
              onMessage={(e) => onPaystackMessage(e.nativeEvent.data)}
              javaScriptEnabled domStorageEnabled startInLoadingState />
          ) : null}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 16 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  progress: { flexDirection: 'row', gap: 6, marginTop: 16 },
  progressDot: { flex: 1, height: 4, borderRadius: 2, backgroundColor: p.border },
  progressDotActive: { backgroundColor: p.neon },
  stepLabel: { fontSize: 11, color: p.textMuted, marginTop: 8 },
  scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 60 },
  section: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 24, marginBottom: 8 },
  groupLbl: { fontSize: 10, fontWeight: '900', color: '#666', letterSpacing: 1.5, marginBottom: 6 },
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, marginTop: 14, marginBottom: 6, letterSpacing: 1 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 15 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chipOn: { borderColor: p.neon, backgroundColor: 'rgba(0,255,136,0.12)' },
  chipTxt: { fontSize: 11, fontWeight: '700', color: p.textDim },
  chipTxtOn: { color: p.neon },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  catTile: { width: '31%', padding: 10, borderRadius: 8, backgroundColor: p.surface, alignItems: 'center', marginBottom: 4 },
  catTileOn: { backgroundColor: p.neon },
  catTxt: { fontSize: 9, fontWeight: '800', color: p.textDim, marginTop: 2, textAlign: 'center' },
  photoBtn: { padding: 20, borderRadius: 12, borderWidth: 1.5, borderColor: p.neon, borderStyle: 'dashed', alignItems: 'center', backgroundColor: 'rgba(0,255,136,0.05)', marginBottom: 12 },
  photo: { width: '100%', height: 160, borderRadius: 8 },
  photoTxt: { color: p.neon, fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  gpsBtn: { padding: 16, borderRadius: 12, backgroundColor: 'rgba(0,255,136,0.08)', borderWidth: 1, borderColor: p.neon, alignItems: 'center', marginBottom: 10 },
  gpsBtnOn: { backgroundColor: 'rgba(0,255,136,0.2)' },
  gpsTxt: { color: p.neon, fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  hint: { fontSize: 12, fontWeight: '800', color: p.neon, marginBottom: 8 },
  feeBox: { padding: 16, borderRadius: 14, backgroundColor: 'rgba(0,255,136,0.06)', borderWidth: 1, borderColor: 'rgba(0,255,136,0.25)', marginTop: 20, alignItems: 'center' },
  feeLbl: { fontSize: 10, fontWeight: '900', letterSpacing: 2, color: p.textMuted },
  feeVal: { fontSize: 32, fontWeight: '900', color: p.neon, marginTop: 4 },
  feeSub: { fontSize: 11, color: p.textMuted, marginTop: 6 },
  cta: { padding: 18, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center', marginTop: 20 },
  ctaTxt: { fontSize: 13, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: p.surface, padding: 24, borderRadius: 16 },
  modalTitle: { fontSize: 20, fontWeight: '900', color: p.text, marginBottom: 20 },
  payOpt: { padding: 16, borderRadius: 12, borderWidth: 1.5, alignItems: 'center' },
  payOptTxt: { fontSize: 13, fontWeight: '900', letterSpacing: 1 },
});
