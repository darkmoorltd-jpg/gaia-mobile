import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  Alert, ActivityIndicator, Image, KeyboardAvoidingView, Platform, Modal,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import TextRecognition from '@react-native-ml-kit/text-recognition';
import { useTheme } from '../../src/theme';
import Dropdown from '../../src/components/Dropdown';
import { NIGERIA_STATES, lgasForState } from '../../src/data/nigeria_locations';
import { supabase } from '../../src/api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';
const PAYSTACK_PUBLIC = 'pk_live_3af5d245e74f86f0517d214b6872f4ac8236e057';
const FEE_KOBO = 200000;

const ID_TYPES = ['National ID Card', 'Drivers License', 'International Passport', 'Voters Card (PVC)', 'NIN Slip'];
const CROP_CATEGORIES = [
  'Arable Crops','Tree Crops','Horticulture','Roots & Tubers','Cash Crops',
  'Agro-Forestry','Floriculture','Medicinal & Herbs','Mushroom',
  'Cattle','Sheep & Goats','Poultry','Micro Livestock','Snailery','Beekeeping',
  'Aquaculture','Wild Fishery','Ornamental Fish',
  'Agro-Processing','Seed/Nursery','Hydroponics/Greenhouse','Compost/Fertilizer',
];
const SUB_BY_CATEGORY: Record<string, string[]> = {
  'Arable Crops': ['Maize','Rice','Sorghum','Millet','Cowpea','Soybean','Groundnut','Sesame','Wheat'],
  'Tree Crops': ['Cocoa','Oil Palm','Coconut','Cashew','Rubber','Coffee','Kola Nut','Shea'],
  'Horticulture': ['Tomato','Pepper','Onion','Cabbage','Lettuce','Carrot','Cucumber','Okra','Spinach','Watermelon'],
  'Roots & Tubers': ['Cassava','Yam','Potato','Sweet Potato','Cocoyam','Ginger','Turmeric'],
  'Cash Crops': ['Cotton','Sugarcane','Tobacco','Jute','Kenaf'],
  'Agro-Forestry': ['Teak','Iroko','Mahogany','Bamboo','Eucalyptus','Gmelina','Pine'],
  'Floriculture': ['Roses','Lilies','Orchids','Ornamental Plants','Landscaping'],
  'Medicinal & Herbs': ['Moringa','Bitter Leaf','Gongronema','Neem','Lemon Grass','Aloe Vera','Scent Leaf'],
  'Mushroom': ['Oyster Mushroom','Button Mushroom','Shiitake'],
  'Cattle': ['Beef Cattle','Dairy Cattle','Cattle Fattening','Breeding'],
  'Sheep & Goats': ['Sheep','Goats','Both'],
  'Poultry': ['Broilers','Layers','Turkeys','Ducks','Guinea Fowl','Hatchery'],
  'Micro Livestock': ['Rabbits','Guinea Pigs','Grasscutter'],
  'Snailery': ['Giant African Snail','Achatina','Archachatina'],
  'Beekeeping': ['Honey Production','Bee Products','Pollination Services'],
  'Aquaculture': ['Catfish','Tilapia','Mixed Fish','Hatchery'],
  'Wild Fishery': ['Freshwater','Coastal','Riverine'],
  'Ornamental Fish': ['Aquarium Fish','Koi','Goldfish'],
  'Agro-Processing': ['Garri Processing','Palm Oil','Rice Milling','Feed Production','Cheese/Dairy','Fruit Juice','Packaging'],
  'Seed/Nursery': ['Seed Production','Seedlings','Grafting','Tissue Culture'],
  'Hydroponics/Greenhouse': ['Hydroponics','Greenhouse','Vertical Farming','Aquaponics'],
  'Compost/Fertilizer': ['Compost Production','Organic Fertilizer','Biogas','Worm Farming'],
};

function newRef(agentId: string) {
  return 'GAIA_VER_' + agentId.slice(0, 8) + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6).toUpperCase();
}

export default function AgentVerify() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmerId?: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);

  const [loading, setLoading] = useState(true);
  const [farmer, setFarmer] = useState<any>(null);
  const [existingStatus, setExistingStatus] = useState<string | null>(null);

  // KYC
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [state, setState] = useState('Kaduna');
  const [lga, setLga] = useState('');
  const [address, setAddress] = useState('');
  const [bvn, setBvn] = useState('');
  const [nin, setNin] = useState('');
  const [idType, setIdType] = useState('National ID Card');
  const [idNumber, setIdNumber] = useState('');
  const [idImage, setIdImage] = useState<string | null>(null);
  const [selfie, setSelfie] = useState<string | null>(null);

  // Farm details (NEW)
  const [farmerCategory, setFarmerCategory] = useState('Arable Crops');
  const [farmerSubcategory, setFarmerSubcategory] = useState('Maize');
  const [farmSizeAcres, setFarmSizeAcres] = useState('');
  const [farmingType, setFarmingType] = useState('Rainy');
  const [yearsExperience, setYearsExperience] = useState('');
  const [householdSize, setHouseholdSize] = useState('');
  const [literacyLevel, setLiteracyLevel] = useState<1|2|3>(3);
  const [educationLevel, setEducationLevel] = useState<0|1|2|3|4>(2);
  const [disability, setDisability] = useState('');
  const [isYouth, setIsYouth] = useState(false);
  const [farmAddress, setFarmAddress] = useState('');

  const [gpsLat, setGpsLat] = useState<number | null>(null);
  const [gpsLng, setGpsLng] = useState<number | null>(null);

  const [busy, setBusy] = useState(false);
  const [payRef, setPayRef] = useState<string | null>(null);
  const [uploadedUrls, setUploadedUrls] = useState<{ id: string | null; selfie: string | null }>({ id: null, selfie: null });
  const [walletBalance, setWalletBalance] = useState<number>(0);

  useEffect(() => {
    (async () => {
      if (!params.farmerId) {
        Alert.alert('No farmer selected', 'Go back and pick a farmer');
        router.back();
        return;
      }
      // Load farmer from farmer_registry
      const { data: fr } = await supabase
        .from('farmer_registry')
        .select('*')
        .eq('user_id', params.farmerId)
        .maybeSingle();

      const { data: fv } = await supabase
        .from('farmer_verifications')
        .select('status')
        .eq('user_id', params.farmerId)
        .maybeSingle();

      setFarmer(fr);
      setExistingStatus(fv?.status || null);

      if (fr) {
        setFullName(fr.full_name || '');
        setPhone(fr.phone || '');
        setState(fr.state || 'Kaduna');
        setLga(fr.lga || '');
        setAddress(fr.farm_address || '');
        setNin(fr.nin || '');
        setBvn(fr.bvn || '');
        setFarmerCategory(fr.farmer_category || 'Arable Crops');
        setFarmerSubcategory(fr.farmer_subcategory || 'Maize');
        setFarmSizeAcres(fr.farm_size_acres ? String(fr.farm_size_acres) : '');
        setFarmingType(fr.farming_type || 'Rainy');
        setYearsExperience(fr.years_experience ? String(fr.years_experience) : '');
        setHouseholdSize(fr.household_size ? String(fr.household_size) : '');
        setLiteracyLevel(fr.literacy_level || 3);
        setEducationLevel(fr.education_level || 2);
        setDisability(fr.disability || '');
        setIsYouth(fr.youth || false);
        setFarmAddress(fr.farm_address || '');
        if (fr.gps_lat) setGpsLat(Number(fr.gps_lat));
        if (fr.gps_lon) setGpsLng(Number(fr.gps_lon));
      }

      try {
        const wr = await supabase.rpc('get_user_wallet_balance', { p_user_id: undefined as any });
        if (!wr.error && wr.data != null) setWalletBalance(Number(wr.data) || 0);
      } catch {}

      setLoading(false);
    })();
  }, [params.farmerId]);

  const pickImage = async (setter: (v: string) => void, isIdPhoto = false) => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.7 });
    if (!res.canceled) {
      const uri = res.assets[0].uri;
      setter(uri);
      if (isIdPhoto) {
        try {
          const result = await TextRecognition.recognize(uri);
          const matches = result.text.match(/\b\d{11}\b/g);
          if (matches && matches.length > 0) {
            Alert.alert('ID Detected', `Found number: ${matches[0]}`,
              [{ text: 'Ignore', style: 'cancel' },
               { text: 'Set as BVN', onPress: () => setBvn(matches[0]) },
               { text: 'Set as NIN', onPress: () => setNin(matches[0]) }]);
          }
        } catch {}
      }
    }
  };

  const uploadFile = async (uri: string, name: string): Promise<string | null> => {
    try {
      const sess = await supabase.auth.getSession();
      const agentId = sess.data.session?.user?.id;
      if (!agentId) return null;
      const response = await fetch(uri);
      const blob = await response.blob();
      const ab = await new Response(blob).arrayBuffer();
      const path = 'agents/' + agentId + '/' + name + '_' + Date.now() + '.jpg';
      const up = await supabase.storage.from('verifications').upload(path, ab, { contentType: 'image/jpeg' });
      if (up.error) return null;
      const { data: signed } = await supabase.storage.from('verifications').createSignedUrl(path, 60 * 60 * 24 * 365);
      return signed?.signedUrl || null;
    } catch { return null; }
  };

  const captureGps = async () => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { Alert.alert('GPS permission denied'); return; }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setGpsLat(loc.coords.latitude); setGpsLng(loc.coords.longitude);
    } catch (e: any) { Alert.alert('GPS failed', e.message); }
  };

  const submitVerification = async (paymentMethod: 'wallet' | 'card', paymentRef: string | null) => {
    if (!farmer) return;
    if (!fullName || !phone || !idImage || !selfie) {
      Alert.alert('Missing', 'Name, phone, ID photo, and selfie are required.'); return;
    }
    if (!farmerCategory || !farmerSubcategory) {
      Alert.alert('Missing', 'Crop category and type required.'); return;
    }
    if (!farmSizeAcres || Number(farmSizeAcres) <= 0) {
      Alert.alert('Missing', 'Farm size (acres) required.'); return;
    }

    setBusy(true);
    try {
      const idUrl = await uploadFile(idImage, 'id');
      const selfieUrl = await uploadFile(selfie, 'selfie');

      const { data: result, error } = await supabase.rpc('submit_verification', {
        p_farmer_id: farmer.user_id,
        p_kyc: {
          full_name: fullName,
          phone,
          state, lga: lga || null, address: address || null,
          bvn: bvn || null, nin: nin || null,
          id_type: idType, id_number: idNumber || null,
          id_image_url: idUrl, selfie_url: selfieUrl,
          gps_lat: gpsLat, gps_lng: gpsLng,
        },
        p_farm: {
          farmer_category: farmerCategory,
          farmer_subcategory: farmerSubcategory,
          primary_crops: farmerSubcategory,
          farm_size_acres: Number(farmSizeAcres),
          farming_type: farmingType,
          years_experience: yearsExperience ? parseInt(yearsExperience) : null,
          household_size: householdSize ? parseInt(householdSize) : null,
          literacy_level: literacyLevel,
          education_level: educationLevel,
          disability: disability || null,
          youth: isYouth,
          farm_address: farmAddress || address || null,
          gps_lat: gpsLat, gps_lon: gpsLng,
        },
        p_payment_method: paymentMethod,
        p_payment_ref: paymentRef,
      });

      setBusy(false);
      if (error) throw error;
      if (!result?.ok) throw new Error(result?.error || 'Verification failed');

      Alert.alert('Verification submitted ✅',
        `Paid ₦${result.amount_paid}. Balance after: ₦${Number(result.balance_after || 0).toLocaleString()}.\n\nAdmin will review shortly. You earn ₦500 once approved.`,
        [{ text: 'OK', onPress: () => router.replace('/agent/home' as any) }]);
    } catch (e: any) {
      setBusy(false);
      Alert.alert('Failed', e.message);
    }
  };

  const payFromWallet = () => submitVerification('wallet', null);

  const startCardPayment = async () => {
    if (!farmer) return;
    if (!fullName || !phone || !idImage || !selfie) {
      Alert.alert('Missing', 'Fill KYC + upload photos first.'); return;
    }
    setBusy(true);
    try {
      const sess = await supabase.auth.getSession();
      const agentId = sess.data.session?.user?.id || 'unknown';
      setPayRef(newRef(agentId));
    } catch (e: any) { Alert.alert('Failed', e.message); }
    finally { setBusy(false); }
  };

  const paystackHTML = () => {
    const email = 'agent.' + (farmer?.user_id || 'x').slice(0, 8) + '@gaia.app';
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/><script src="https://js.paystack.co/v1/inline.js"></script></head><body style="background:#000;margin:0"><script>window.addEventListener('load',function(){try{var h=PaystackPop.setup({key:'${PAYSTACK_PUBLIC}',email:'${email}',amount:${FEE_KOBO},currency:'NGN',ref:'${payRef||''}',label:'GAIA Verification Fee',onClose:function(){window.ReactNativeWebView.postMessage(JSON.stringify({status:'closed'}))},callback:function(r){window.ReactNativeWebView.postMessage(JSON.stringify({status:'success',reference:r.reference}))}});h.openIframe()}catch(err){window.ReactNativeWebView.postMessage(JSON.stringify({status:'error',message:String(err)}))}}) </script></body></html>`;
  };

  const onPaystackMessage = async (raw: string) => {
    try {
      const data = JSON.parse(raw);
      if (data.status !== 'success') { setPayRef(null); return; }
      setPayRef(null);
      await submitVerification('card', data.reference);
    } catch {}
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={palette.neon} size="large" /></View>;
  }
  if (!farmer) {
    return <View style={styles.center}><Text style={styles.muted}>Farmer not found</Text></View>;
  }
  if (existingStatus === 'approved' || existingStatus === 'pending') {
    return (
      <View style={styles.center}>
        <Text style={styles.lockedIcon}>{existingStatus === 'approved' ? '✅' : '⏳'}</Text>
        <Text style={styles.lockedTitle}>{existingStatus === 'approved' ? 'Farmer Verified' : 'Under Review'}</Text>
        <Text style={styles.muted}>
          {existingStatus === 'approved'
            ? 'Already approved. Details locked.'
            : 'Submitted. Awaiting admin review.'}
        </Text>
        <Pressable onPress={() => router.back()} style={styles.cta}>
          <Text style={styles.ctaText}>BACK</Text>
        </Pressable>
      </View>
    );
  }

  const subs = SUB_BY_CATEGORY[farmerCategory] || [];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Verify {farmer.full_name}</Text>
        <Text style={styles.sub}>Step 2 of 2 — KYC + Farm details</Text>

        {/* ============ KYC ============ */}
        <Text style={styles.sectionLabel}>KYC</Text>

        <Text style={styles.label}>FULL NAME</Text>
        <TextInput value={fullName} onChangeText={setFullName} style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.label}>PHONE</Text>
        <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.input} placeholderTextColor="#888" />

        <Dropdown label="STATE" value={state} options={NIGERIA_STATES} onChange={(v) => { setState(v); setLga(''); }} />
        <Dropdown label="LGA" value={lga} options={lgasForState(state)} onChange={setLga} />

        <Text style={styles.label}>ADDRESS</Text>
        <TextInput value={address} onChangeText={setAddress} style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.label}>BVN (11 digits)</Text>
        <TextInput value={bvn} onChangeText={setBvn} keyboardType="number-pad" maxLength={11} style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.label}>NIN (11 digits)</Text>
        <TextInput value={nin} onChangeText={setNin} keyboardType="number-pad" maxLength={11} style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.label}>ID TYPE</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {ID_TYPES.map(t => (
            <Pressable key={t} onPress={() => setIdType(t)} style={[styles.chip, idType === t && styles.chipOn]}>
              <Text style={[styles.chipTxt, idType === t && styles.chipTxtOn]}>{t}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Text style={styles.label}>ID NUMBER</Text>
        <TextInput value={idNumber} onChangeText={setIdNumber} style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.label}>ID PHOTO *</Text>
        <Pressable onPress={() => pickImage(setIdImage, true)} style={[styles.upload, idImage && styles.uploadFilled]}>
          {idImage ? <Image source={{ uri: idImage }} style={{ width: '100%', height: '100%' }} /> : <Text style={styles.uploadTxt}>TAP TO ADD ID PHOTO</Text>}
        </Pressable>

        <Text style={styles.label}>SELFIE WITH ID *</Text>
        <Pressable onPress={() => pickImage(setSelfie)} style={[styles.upload, selfie && styles.uploadFilled]}>
          {selfie ? <Image source={{ uri: selfie }} style={{ width: '100%', height: '100%' }} /> : <Text style={styles.uploadTxt}>TAP TO ADD SELFIE</Text>}
        </Pressable>

        {/* ============ FARM DETAILS (NEW) ============ */}
        <Text style={styles.sectionLabel}>🌾 FARM DETAILS</Text>

        <Text style={styles.label}>CROP CATEGORY *</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {CROP_CATEGORIES.map(c => (
            <Pressable key={c} onPress={() => { setFarmerCategory(c); setFarmerSubcategory(SUB_BY_CATEGORY[c]?.[0] || ''); }}
              style={[styles.chip, farmerCategory === c && styles.chipOn]}>
              <Text style={[styles.chipTxt, farmerCategory === c && styles.chipTxtOn]}>{c}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {subs.length > 0 ? (
          <>
            <Text style={styles.label}>SPECIFIC CROP / TYPE *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {subs.map(s => (
                <Pressable key={s} onPress={() => setFarmerSubcategory(s)} style={[styles.chip, farmerSubcategory === s && styles.chipOn]}>
                  <Text style={[styles.chipTxt, farmerSubcategory === s && styles.chipTxtOn]}>{s}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        <Text style={styles.label}>FARM SIZE (ACRES) *</Text>
        <TextInput value={farmSizeAcres} onChangeText={setFarmSizeAcres} keyboardType="numeric" style={styles.input} placeholder="e.g. 5" placeholderTextColor="#888" />

        <Text style={styles.label}>FARM ADDRESS</Text>
        <TextInput value={farmAddress} onChangeText={setFarmAddress} style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.label}>GPS LOCATION</Text>
        <Pressable onPress={captureGps} style={[styles.gpsBtn, gpsLat && styles.gpsBtnOn]}>
          <Text style={[styles.gpsTxt, gpsLat && styles.gpsTxtOn]}>
            {gpsLat && gpsLng ? `📍 ${gpsLat.toFixed(5)}, ${gpsLng.toFixed(5)}` : '📍 CAPTURE GPS LOCATION'}
          </Text>
        </Pressable>

        <Text style={styles.label}>FARMING TYPE</Text>
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
          {['Rainy','Dry','Both'].map(t => (
            <Pressable key={t} onPress={() => setFarmingType(t)} style={{ flex: 1, padding: 12, borderRadius: 8, backgroundColor: farmingType === t ? '#00ff88' : '#222', alignItems: 'center' }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: farmingType === t ? '#000' : '#888' }}>{t}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>YEARS OF EXPERIENCE</Text>
        <TextInput value={yearsExperience} onChangeText={setYearsExperience} keyboardType="number-pad" style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.label}>HOUSEHOLD SIZE</Text>
        <TextInput value={householdSize} onChangeText={setHouseholdSize} keyboardType="number-pad" style={styles.input} placeholderTextColor="#888" />

        <Text style={styles.label}>LITERACY LEVEL</Text>
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
          {[{v:1,l:'Illiterate'},{v:2,l:'Semi'},{v:3,l:'Literate'}].map(o => (
            <Pressable key={o.v} onPress={() => setLiteracyLevel(o.v as 1|2|3)} style={{ flex: 1, padding: 12, borderRadius: 8, backgroundColor: literacyLevel === o.v ? '#00ff88' : '#222', alignItems: 'center' }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: literacyLevel === o.v ? '#000' : '#888' }}>{o.l}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>EDUCATION LEVEL</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {[{v:0,l:'None'},{v:1,l:'Primary'},{v:2,l:'Secondary'},{v:3,l:'Tertiary'},{v:4,l:'Other'}].map(o => (
            <Pressable key={o.v} onPress={() => setEducationLevel(o.v as 0|1|2|3|4)} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, backgroundColor: educationLevel === o.v ? '#00ff88' : '#222', alignItems: 'center' }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: educationLevel === o.v ? '#000' : '#888' }}>{o.l}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>DISABILITY (IF ANY)</Text>
        <TextInput value={disability} onChangeText={setDisability} style={styles.input} placeholderTextColor="#888" />

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, marginBottom: 12 }}>
          <Text style={{ fontSize: 14, fontWeight: '800', color: '#fff' }}>Youth (Under 35)</Text>
          <Pressable onPress={() => setIsYouth(!isYouth)} style={{ width: 50, height: 28, borderRadius: 14, backgroundColor: isYouth ? '#00ff88' : '#333', justifyContent: 'center', paddingHorizontal: 3 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', alignSelf: isYouth ? 'flex-end' : 'flex-start' }} />
          </Pressable>
        </View>

        {/* ============ PAYMENT ============ */}
        <View style={styles.feeBox}>
          <Text style={styles.feeLbl}>VERIFICATION FEE</Text>
          <Text style={styles.feeVal}>₦2,000</Text>
          <Text style={styles.feeSub}>Wallet: ₦{walletBalance.toLocaleString()} · earns ₦500 on approval</Text>
        </View>

        {walletBalance >= 2000 ? (
          <Pressable onPress={payFromWallet} disabled={busy} style={[styles.cta, busy && { opacity: 0.5 }]}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaText}>PAY ₦2,000 FROM WALLET</Text>}
          </Pressable>
        ) : (
          <Pressable onPress={startCardPayment} disabled={busy} style={[styles.cta, busy && { opacity: 0.5 }]}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaText}>PAY ₦2,000 WITH CARD</Text>}
          </Pressable>
        )}

        <View style={{ height: 80 }} />
      </ScrollView>

      <Modal visible={!!payRef} animationType="slide" onRequestClose={() => setPayRef(null)}>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {payRef ? (
            <WebView originWhitelist={['*']} source={{ html: paystackHTML() }}
              onMessage={(e) => onPaystackMessage(e.nativeEvent.data)}
              javaScriptEnabled domStorageEnabled style={{ flex: 1, backgroundColor: '#000' }} />
          ) : null}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian, padding: 20 },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 80 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text, letterSpacing: -1 },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 20 },
  sectionLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 2, color: p.neon, marginTop: 24, marginBottom: 12 },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginTop: 16, marginBottom: 6 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 15, marginBottom: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chipOn: { borderColor: p.neon, backgroundColor: 'rgba(0,255,136,0.12)' },
  chipTxt: { fontSize: 11, fontWeight: '700', color: p.textDim },
  chipTxtOn: { color: p.neon },
  upload: { height: 140, borderRadius: 14, borderWidth: 1.5, borderColor: p.border, borderStyle: 'dashed', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: p.surface, marginBottom: 12 },
  uploadFilled: { borderStyle: 'solid' },
  uploadTxt: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1 },
  gpsBtn: { padding: 14, borderRadius: 12, borderWidth: 1.5, borderColor: p.border, alignItems: 'center', marginBottom: 12 },
  gpsBtnOn: { borderColor: p.neon, backgroundColor: 'rgba(0,255,136,0.08)' },
  gpsTxt: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 0.5 },
  gpsTxtOn: { color: p.neon },
  feeBox: { padding: 16, borderRadius: 14, backgroundColor: 'rgba(0,255,136,0.06)', borderWidth: 1, borderColor: 'rgba(0,255,136,0.25)', marginTop: 24, alignItems: 'center' },
  feeLbl: { fontSize: 10, fontWeight: '900', letterSpacing: 2, color: p.textMuted },
  feeVal: { fontSize: 32, fontWeight: '900', color: '#00ff88', letterSpacing: -1, marginTop: 4 },
  feeSub: { fontSize: 11, color: p.textMuted, marginTop: 6, textAlign: 'center' },
  cta: { padding: 18, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center', marginTop: 16 },
  ctaText: { fontSize: 14, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
  lockedIcon: { fontSize: 64, marginBottom: 12 },
  lockedTitle: { fontSize: 22, fontWeight: '900', color: p.text, marginBottom: 8 },
  muted: { fontSize: 13, color: p.textMuted, textAlign: 'center', lineHeight: 20, marginBottom: 20 },
});
