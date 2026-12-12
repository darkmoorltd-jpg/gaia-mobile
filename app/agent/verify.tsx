import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert,
  ActivityIndicator, Image, Modal, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { WebView } from 'react-native-webview';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';
import { NIGERIA_STATES, lgasForState } from '../../src/data/nigeria_locations';
import { NIGERIAN_BANKS, NIGERIAN_BANK_NAMES, findBankCode } from '../../src/data/nigerian_banks';
import Dropdown from '../../src/components/Dropdown';
import FarmPolygonPreview from '../../src/components/FarmPolygonPreview';

const PAYSTACK_PUBLIC = 'pk_live_3af5d245e74f86f0517d214b6872f4ac8236e057';
const FEE_NAIRA = 2000;
const FEE_KOBO = 200000;

const FARMER_CATEGORIES: Record<string, { icon: string; subs: string[]; group: string; assetName: string; countLabel?: string; countUnit?: string; isLivestock?: boolean }> = {
  'Arable Crops': { group: 'CROPS', icon: '🌾', subs: ['Maize','Rice','Sorghum','Millet','Cowpea','Soybean','Groundnut','Sesame','Wheat'], assetName: 'Crop Field' },
  'Tree Crops': { group: 'CROPS', icon: '🌴', subs: ['Cocoa','Oil Palm','Coconut','Cashew','Rubber','Coffee','Kola Nut','Shea'], countLabel: 'Number of Trees', countUnit: 'trees', assetName: 'Tree Plantation' },
  'Horticulture': { group: 'CROPS', icon: '🥬', subs: ['Tomato','Pepper','Onion','Cabbage','Lettuce','Carrot','Cucumber','Okra'], assetName: 'Vegetable Garden' },
  'Roots & Tubers': { group: 'CROPS', icon: '🥔', subs: ['Cassava','Yam','Potato','Sweet Potato','Cocoyam','Ginger'], assetName: 'Roots Field' },
  'Cash Crops': { group: 'CROPS', icon: '💵', subs: ['Cotton','Sugarcane','Tobacco','Jute','Kenaf'], assetName: 'Cash Crop Field' },
  'Agro-Forestry': { group: 'CROPS', icon: '🌳', subs: ['Teak','Iroko','Mahogany','Bamboo','Eucalyptus'], countLabel: 'Number of Trees', countUnit: 'trees', assetName: 'Forest Plot' },
  'Medicinal & Herbs': { group: 'CROPS', icon: '🌿', subs: ['Moringa','Bitter Leaf','Neem','Aloe Vera','Scent Leaf'], assetName: 'Herb Farm' },
  'Mushroom': { group: 'CROPS', icon: '🍄', subs: ['Oyster','Button','Shiitake'], countLabel: 'Number of Bags', countUnit: 'bags', assetName: 'Mushroom Farm' },
  'Cattle': { group: 'LIVESTOCK', icon: '🐄', subs: ['Beef Cattle','Dairy Cattle','Breeding'], countLabel: 'Number of Cattle', countUnit: 'heads', assetName: 'Cattle Ranch', isLivestock: true },
  'Sheep & Goats': { group: 'LIVESTOCK', icon: '🐐', subs: ['Sheep','Goats','Both'], countLabel: 'Number of Animals', countUnit: 'animals', assetName: 'Sheep/Goat Pen', isLivestock: true },
  'Poultry': { group: 'LIVESTOCK', icon: '🐔', subs: ['Broilers','Layers','Turkeys','Ducks'], countLabel: 'Number of Birds', countUnit: 'birds', assetName: 'Poultry House', isLivestock: true },
  'Micro Livestock': { group: 'LIVESTOCK', icon: '🐇', subs: ['Rabbits','Guinea Pigs','Grasscutter'], countLabel: 'Number of Units', countUnit: 'units', assetName: 'Micro Livestock Pen', isLivestock: true },
  'Beekeeping': { group: 'LIVESTOCK', icon: '🐝', subs: ['Honey Production','Bee Products'], countLabel: 'Number of Hives', countUnit: 'hives', assetName: 'Apiary', isLivestock: true },
  'Aquaculture': { group: 'WATER', icon: '🐟', subs: ['Catfish','Tilapia','Mixed Fish'], countLabel: 'Number of Ponds', countUnit: 'ponds', assetName: 'Fish Pond', isLivestock: true },
  'Wild Fishery': { group: 'WATER', icon: '🎣', subs: ['Freshwater','Coastal','Riverine'], countLabel: 'Number of Boats', countUnit: 'boats', assetName: 'Fishing Site' },
  'Pasture': { group: 'SERVICES', icon: '🌱', subs: ['Natural','Improved','Fodder'], assetName: 'Pasture Land' },
  'Agro-Processing': { group: 'SERVICES', icon: '🏭', subs: ['Garri','Palm Oil','Rice Milling','Feed'], assetName: 'Processing Facility' },
  'Seed/Nursery': { group: 'SERVICES', icon: '🌾', subs: ['Seed Production','Seedlings','Grafting'], assetName: 'Nursery' },
  'Hydroponics/Greenhouse': { group: 'SERVICES', icon: '🏠', subs: ['Hydroponics','Greenhouse','Vertical Farming'], assetName: 'Greenhouse' },
  'Compost/Fertilizer': { group: 'SERVICES', icon: '♻️', subs: ['Compost','Organic Fertilizer','Biogas'], assetName: 'Compost Site' },
  'Logistics/Transporter': { group: 'SERVICES', icon: '🚛', subs: ['Cold Truck','Dry Truck','Motorcycle','Boat'], assetName: 'Vehicle' },
  'Cooperative/Association': { group: 'SERVICES', icon: '🤝', subs: ['Crop Coop','Livestock Coop','Mixed Coop'], countLabel: 'Number of Members', countUnit: 'members', assetName: 'Meeting Hall' },
};

function computeFarmScale(hectares: number): string {
  if (hectares < 1) return 'Subsistence (< 1 Ha)';
  if (hectares < 2) return 'Small (< 2 Ha)';
  if (hectares < 10) return 'Medium (2-10 Ha)';
  if (hectares < 100) return 'Large (10-100 Ha)';
  return 'Commercial (> 100 Ha)';
}

function newRef() {
  return 'GAIA_VER_' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
}

type Enterprise = {
  category: string;
  subcategory: string;
  count: string;
  countUnit: string;
  sizeAcres: string;
  isPrimary: boolean;
};

const newEnterprise = (isPrimary = false): Enterprise => ({
  category: 'Arable Crops',
  subcategory: 'Maize',
  count: '',
  countUnit: '',
  sizeAcres: '',
  isPrimary,
});

export default function Verify() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmerId?: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [farmers, setFarmers] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [existingRegistry, setExistingRegistry] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [stateVal, setStateVal] = useState('Kaduna');
  const [lga, setLga] = useState('');
  const [ward, setWard] = useState('');
  const [community, setCommunity] = useState('');
  const [address, setAddress] = useState('');
  const [bvn, setBvn] = useState('');
  const [nin, setNin] = useState('');
  const [idType, setIdType] = useState('National ID Card');
  const [idNumber, setIdNumber] = useState('');
  const [idImage, setIdImage] = useState<string | null>(null);
  const [selfie, setSelfie] = useState<string | null>(null);

  // ── MULTI-ENTERPRISE STATE ──
  const [enterprises, setEnterprises] = useState<Enterprise[]>([newEnterprise(true)]);

  // Legacy fields still driven by primary enterprise
  const primaryCategory = enterprises[0]?.category || 'Arable Crops';
  const primaryMeta = FARMER_CATEGORIES[primaryCategory];
  const isLivestock = primaryMeta?.isLivestock === true;
  const assetName = primaryMeta?.assetName || 'Farm';

  const [landTenure, setLandTenure] = useState('Owned');
  const [titleType, setTitleType] = useState('None');
  const [farmOrientation, setFarmOrientation] = useState('Stand Alone');
  const [practices, setPractices] = useState<string[]>([]);
  const [season, setSeason] = useState('Rainy');
  const [waterSource, setWaterSource] = useState('Rain-fed');
  const [storageType, setStorageType] = useState('None');
  const [assets, setAssets] = useState<string[]>([]);
  const [livestockBreed, setLivestockBreed] = useState('');
  const [vaccinationStatus, setVaccinationStatus] = useState('Not Vaccinated');

  const [gpsLat, setGpsLat] = useState<number | null>(null);
  const [gpsLng, setGpsLng] = useState<number | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [assetPhoto, setAssetPhoto] = useState<string | null>(null);

  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [resolvedName, setResolvedName] = useState('');
  const [resolving, setResolving] = useState(false);

  const [busy, setBusy] = useState(false);
  const [walletBalance, setWalletBalance] = useState(0);
  const [walletSource, setWalletSource] = useState<'agent'|'farmer'|'none'>('none');
  const [payRef, setPayRef] = useState<string | null>(null);

  const lgaOptions = useMemo(() => lgasForState(stateVal), [stateVal]);

  // ── MULTI-ENTERPRISE HELPERS ──
  const addEnterprise = () => {
    if (enterprises.length >= 4) return Alert.alert('Limit', 'Maximum 4 enterprises (1 primary + 3 additional)');
    setEnterprises([...enterprises, newEnterprise(false)]);
  };

  const removeEnterprise = (idx: number) => {
    if (idx === 0) return;
    setEnterprises(enterprises.filter((_, i) => i !== idx));
  };

  const updateEnterprise = (idx: number, field: keyof Enterprise, value: string) => {
    setEnterprises(enterprises.map((e, i) => i === idx ? { ...e, [field]: value } : e));
  };

  const setEnterpriseCategory = (idx: number, cat: string) => {
    const meta = FARMER_CATEGORIES[cat];
    setEnterprises(enterprises.map((e, i) => i === idx
      ? { ...e, category: cat, subcategory: meta?.subs[0] || '', countUnit: meta?.countUnit || '' }
      : e));
  };

  const loadFarmers = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('agent_my_farmers', { p_filter: 'all', p_search: null, p_limit: 300 });
      if (!error && data) {
        const list = Array.isArray(data) ? data : [];
        setFarmers(list);
        const fid = params.farmerId;
        if (fid) {
          const found = list.find((x: any) => x.user_id === fid);
          if (found) applyFarmer(found);
        }
      }
    } catch {}
    setLoading(false);
  }, [params.farmerId]);

  const loadWallet = useCallback(async () => {
    if (!user) return;
    const { data: agentRow } = await supabase.from('agent_wallets').select('balance').eq('user_id', user.id).maybeSingle();
    if (agentRow) { setWalletBalance(Number(agentRow.balance || 0)); setWalletSource('agent'); return; }
    const { data: farmerRow } = await supabase.from('farmer_wallets').select('balance').eq('user_id', user.id).maybeSingle();
    if (farmerRow) { setWalletBalance(Number(farmerRow.balance || 0)); setWalletSource('farmer'); return; }
    setWalletBalance(0);
    setWalletSource('none');
  }, [user]);

  useEffect(() => { loadFarmers(); }, [loadFarmers]);
  useFocusEffect(useCallback(() => { loadWallet(); }, [loadWallet]));

  const applyFarmer = async (f: any) => {
    setSelected(f);
    const { data: reg } = await supabase.from('farmer_registry').select('*').eq('user_id', f.user_id).maybeSingle();
    setExistingRegistry(reg);

    setFullName(reg?.full_name || f.name || '');
    setPhone(reg?.phone || f.phone || '');
    setStateVal(reg?.state || f.state || 'Kaduna');
    setLga(reg?.lga || f.lga || '');
    setWard(reg?.ward || '');
    setCommunity(reg?.community || '');
    setNin(reg?.nin || '');
    setBvn(reg?.bvn || '');
    setBankName(reg?.bank_name || '');
    setAccountNumber(reg?.bank_account_number || '');
    setResolvedName(reg?.bank_account_name || '');

    // Load existing enterprises if any
    if (Array.isArray(reg?.enterprises) && reg.enterprises.length > 0) {
      setEnterprises(reg.enterprises.map((e: any, i: number) => ({
        category: e.category || 'Arable Crops',
        subcategory: e.subcategory || '',
        count: e.count != null ? String(e.count) : '',
        countUnit: e.count_unit || '',
        sizeAcres: e.size_acres != null ? String(e.size_acres) : '',
        isPrimary: i === 0 || e.is_primary === true,
      })));
    } else if (reg?.farmer_category) {
      setEnterprises([{
        category: reg.farmer_category,
        subcategory: reg.farmer_subcategory || '',
        count: reg.enterprise_count != null ? String(reg.enterprise_count) : '',
        countUnit: reg.enterprise_unit || '',
        sizeAcres: reg.farm_size_acres != null ? String(reg.farm_size_acres) : '',
        isPrimary: true,
      }]);
    }
  };

  const pickFarmer = (f: any) => applyFarmer(f);

  const backToList = () => {
    setSelected(null);
    setExistingRegistry(null);
    setFullName(''); setPhone(''); setLga(''); setAddress('');
    setBvn(''); setNin(''); setIdNumber('');
    setIdImage(null); setSelfie(null); setAssetPhoto(null);
    setGpsLat(null); setGpsLng(null);
    setBankName(''); setAccountNumber(''); setResolvedName('');
    setEnterprises([newEnterprise(true)]);
  };

  const toggleArr = (arr: string[], set: (a: string[]) => void, v: string) =>
    set(arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);

  const captureGps = async () => {
    setGpsBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { Alert.alert('Permission denied'); return; }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setGpsLat(loc.coords.latitude);
      setGpsLng(loc.coords.longitude);
    } catch (e: any) { Alert.alert('GPS failed', e.message); }
    finally { setGpsBusy(false); }
  };

  const pickImage = async (setter: (s: string | null) => void) => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.7 });
    if (!r.canceled) setter(r.assets[0].uri);
  };

  const uploadPhoto = async (uri: string, key: string): Promise<string> => {
    if (!user) throw new Error('not authenticated');
    const resp = await fetch(uri);
    const blob = await resp.blob();
    const ext = (uri.split('.').pop() || 'jpg').toLowerCase();
    const path = user.id + '/verify-' + key + '-' + Date.now() + '.' + ext;
    const up = await supabase.storage.from('verifications').upload(path, blob, {
      contentType: blob.type || 'image/jpeg', upsert: false,
    });
    if (up.error) throw up.error;
    const signed = await supabase.storage.from('verifications').createSignedUrl(path, 60 * 60 * 24 * 30);
    return signed.data?.signedUrl || '';
  };

  const resolveBank = async () => {
    if (!bankName) return Alert.alert('Pick a bank first');
    if (accountNumber.length !== 10) return Alert.alert('Enter 10-digit account number');
    const code = findBankCode(bankName);
    if (!code) return Alert.alert('Bank not supported', 'Pick another bank');
    setResolving(true);
    try {
      const { data, error } = await supabase.functions.invoke('paystack-verify-account', {
        body: { account_number: accountNumber, bank_code: code },
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || 'Could not resolve');
      setResolvedName(data.account_name);
    } catch (e: any) { Alert.alert('Verification failed', e.message); }
    finally { setResolving(false); }
  };

  const validate = (): string | null => {
    if (!selected) return 'Pick a farmer first';
    if (!fullName.trim()) return 'Full name required';
    if (!phone.trim() || phone.replace(/\D/g, '').length < 10) return 'Valid phone required';
    if (!stateVal) return 'State required';
    if (!lga) return 'LGA required';
    if (nin && nin.replace(/\D/g, '').length !== 11) return 'NIN must be 11 digits';
    if (bvn && bvn.replace(/\D/g, '').length !== 11) return 'BVN must be 11 digits';
    if (!idImage && !existingRegistry?.id_document_url) return 'ID photo required';
    if (!selfie) return 'Selfie required';

    // Multi-enterprise validation
    if (!enterprises[0]?.category) return 'Primary enterprise category required';
    if (!enterprises[0]?.subcategory) return 'Primary enterprise type required';
    if (!enterprises[0]?.sizeAcres || Number(enterprises[0].sizeAcres) <= 0) return 'Primary enterprise size required';
    for (let i = 1; i < enterprises.length; i++) {
      if (!enterprises[i].category) return `Enterprise ${i + 1}: category required`;
      if (!enterprises[i].subcategory) return `Enterprise ${i + 1}: type required`;
    }

    if (gpsLat == null || gpsLng == null) return 'Capture farm GPS';
    if (!assetPhoto) return assetName + ' photo required';
    if (!bankName) return 'Select bank';
    if (accountNumber.length !== 10) return 'Enter 10-digit account number';
    if (!resolvedName) return 'Verify bank account first';
    return null;
  };

  const submitWithMethod = async (method: 'wallet' | 'card', cardRef: string | null) => {
    const err = validate();
    if (err) { Alert.alert('Missing', err); return; }

    setBusy(true);
    try {
      const selfieUrl = await uploadPhoto(selfie!, 'selfie');
      const assetUrl = await uploadPhoto(assetPhoto!, 'asset');
      const idUrl = idImage ? await uploadPhoto(idImage, 'id') : (existingRegistry?.id_document_url || null);

      const kyc = {
        full_name: fullName.trim(), phone: phone.trim(),
        state: stateVal, lga, ward: ward || null, community: community || null,
        address: address.trim() || null,
        bvn: bvn || null, nin: nin || null,
        id_type: idType, id_number: idNumber || null,
        id_image_url: idUrl, selfie_url: selfieUrl,
        gps_lat: gpsLat, gps_lon: gpsLng,
        bank_name: bankName,
        bank_code: findBankCode(bankName) || null,
        bank_account_number: accountNumber,
        bank_account_name: resolvedName,
      };

      // ── Build enterprises payload ──
      const enterprisePayload = enterprises.map(e => ({
        category: e.category,
        subcategory: e.subcategory,
        count: e.count ? Number(e.count) : null,
        count_unit: e.countUnit || null,
        size_acres: e.sizeAcres ? Number(e.sizeAcres) : null,
        is_primary: e.isPrimary,
      }));

      const primary = enterprises[0];
      const primaryAcres = primary.sizeAcres ? Number(primary.sizeAcres) : 0;
      const totalAcres = enterprises.reduce((sum, e) => sum + (e.sizeAcres ? Number(e.sizeAcres) : 0), 0);

      const farm = {
        // Backward-compat legacy fields (primary only)
        primary_crops: primary.subcategory,
        farmer_category: primary.category,
        farmer_subcategory: primary.subcategory,
        enterprise_count: primary.count ? Number(primary.count) : null,
        enterprise_unit: primary.countUnit || null,
        farm_size_acres: primaryAcres,
        land_area_hectares: totalAcres > 0 ? +(totalAcres * 0.4047).toFixed(2) : null,
        farm_size_scale: computeFarmScale(primaryAcres * 0.4047),
        land_tenure: landTenure,
        title_type: titleType !== 'None' ? titleType : null,
        farm_orientation: farmOrientation,
        farming_practices: practices,
        farming_season: season,
        current_season: season,
        livestock_breed: isLivestock ? (livestockBreed || null) : null,
        vaccination_status: isLivestock ? vaccinationStatus : null,
        water_source: waterSource,
        storage_type: storageType,
        assets,
        asset_photo_url: assetUrl,
        // New: full enterprises array
        enterprises: enterprisePayload,
      };

      const { data, error } = await supabase.rpc('submit_verification', {
        p_farmer_id: selected.user_id,
        p_kyc: kyc, p_farm: farm,
        p_payment_method: method,
        p_payment_ref: cardRef,
      });
      if (error) throw error;
      if (!data?.ok) {
        if (data?.error === 'insufficient_balance') {
          Alert.alert('Insufficient wallet',
            'Balance: ₦' + Number(data.balance || 0).toLocaleString() + ' · need ₦2,000',
            [{ text: 'Open profile', onPress: () => router.push('/profile' as any) }, { text: 'Cancel', style: 'cancel' }]);
          return;
        }
        throw new Error(data?.error || 'Submission failed');
      }

      // ── Store enterprises separately ──
      try {
        await supabase.rpc('submit_farmer_enterprises', {
          p_farmer_id: selected.user_id,
          p_enterprises: enterprisePayload,
        });
      } catch (e) { console.warn('enterprises save failed', e); }

      // Save bank
      try {
        await supabase.rpc('agent_save_bank_details', {
          p_farmer_id: selected.user_id,
          p_bank_name: bankName,
          p_bank_code: findBankCode(bankName) || '',
          p_account_number: accountNumber,
          p_account_name: resolvedName,
        });
      } catch (e) { console.warn('bank save failed', e); }

      Alert.alert('Submitted ✅', `${enterprises.length} enterprise${enterprises.length > 1 ? 's' : ''} saved. Admin will review in 1-3 days.`, [
        { text: 'OK', onPress: backToList },
      ]);
      await loadWallet();
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    } finally {
      setBusy(false);
      setPayRef(null);
    }
  };

  const payWithWallet = async () => {
    if (walletSource === 'none') {
      Alert.alert('No wallet', 'Top up a wallet before paying.', [
        { text: 'Open profile', onPress: () => router.push('/profile' as any) }, { text: 'Cancel', style: 'cancel' }]);
      return;
    }
    if (walletBalance < FEE_NAIRA) {
      Alert.alert('Insufficient wallet', 'Balance: ₦' + walletBalance.toLocaleString() + ' · need ₦2,000',
        [{ text: 'Open profile', onPress: () => router.push('/profile' as any) }, { text: 'Cancel', style: 'cancel' }]);
      return;
    }
    await submitWithMethod('wallet', null);
  };

  const payWithCard = () => {
    const err = validate();
    if (err) { Alert.alert('Missing', err); return; }
    setPayRef(newRef());
  };

  const paystackHTML = () => {
    if (!payRef) return '';
    return '<html><body style="margin:0;background:#000;">' +
      '<script src="https://js.paystack.co/v1/inline.js"></script>' +
      '<script>PaystackPop.setup({' +
      'key:\'' + PAYSTACK_PUBLIC + '\',' +
      'email:\'' + (user?.email || 'user@gaia.app') + '\',' +
      'amount:' + FEE_KOBO + ',' +
      'currency:\'NGN\',' +
      'ref:\'' + payRef + '\',' +
      'callback:function(r){window.ReactNativeWebView.postMessage(JSON.stringify({status:\'success\',reference:r.reference}));},' +
      'onClose:function(){window.ReactNativeWebView.postMessage(JSON.stringify({status:\'closed\'}));}' +
      '}).openIframe();</script></body></html>';
  };

  const onPaystackMessage = async (raw: string) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.status !== 'success') { setPayRef(null); return; }
      for (let i = 0; i < 15; i++) {
        await new Promise(r => setTimeout(r, 1000));
        const { data: pp } = await supabase.from('pending_payments').select('status').eq('reference', msg.reference).maybeSingle();
        if (pp?.status === 'completed') break;
      }
      await submitWithMethod('card', msg.reference);
    } catch (e: any) {
      Alert.alert('Card verify failed', e.message);
      setPayRef(null);
    }
  };

  // ── RENDER ──
  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={palette.neon} /></View>;
  }

  if (!selected) {
    const filtered = search.trim()
      ? farmers.filter((f: any) => ((f.name || '') + ' ' + (f.email || '') + ' ' + (f.phone || '')).toLowerCase().includes(search.trim().toLowerCase()))
      : farmers;
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
          <Text style={styles.title}>Pick a Farmer</Text>
          <Text style={styles.sub}>Search the farmers you registered</Text>
          <TextInput value={search} onChangeText={setSearch} placeholder="Search name, phone, email..."
            placeholderTextColor={palette.textDim} style={styles.input} autoCapitalize="none" />
          {filtered.length === 0 ? <Text style={styles.empty}>No farmers found. Register one first.</Text> : null}
          {filtered.map((f: any) => {
            const status = f.bucket || 'registered';
            const color = status === 'approved' ? palette.neon : status === 'pending' ? '#ffb300' : status === 'rejected' ? '#ff3b5c' : '#8899a6';
            return (
              <Pressable key={f.user_id} onPress={() => pickFarmer(f)} style={styles.personRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.personName} numberOfLines={1}>{f.name || f.email}</Text>
                  <Text style={styles.personMeta} numberOfLines={1}>{(f.phone || 'no phone') + ' · ' + (f.state || 'no state')}</Text>
                  <Text style={{ fontSize: 10, fontWeight: '900', color, marginTop: 4 }}>{status.toUpperCase()}</Text>
                </View>
                <Text style={styles.chevron}>›</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  const bucket = selected.bucket || 'registered';
  if (bucket === 'approved' || bucket === 'pending') {
    const color = bucket === 'approved' ? palette.neon : '#ffb300';
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Pressable onPress={backToList}><Text style={styles.back}>CHANGE FARMER</Text></Pressable>
          <Text style={styles.title}>{selected.name}</Text>
          <Text style={styles.sub}>{selected.email}</Text>
          <View style={[styles.lockBox, { borderColor: color }]}>
            <Text style={[styles.lockTitle, { color }]}>{bucket === 'approved' ? 'Farmer Verified ✅' : 'Under Review ⏳'}</Text>
            <Text style={styles.lockSub}>{bucket === 'approved' ? 'This farmer is fully verified. Fields are locked.' : 'Submitted. Awaiting admin review.'}</Text>
          </View>
          <Pressable onPress={backToList} style={styles.cta}><Text style={styles.ctaTxt}>BACK TO LIST</Text></Pressable>
        </ScrollView>
      </View>
    );
  }

  const locked = (field: string) => !!(existingRegistry && existingRegistry[field]);
  const lockedStyle = (field: string) => locked(field) ? styles.inputLocked : null;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={backToList}><Text style={styles.back}>CHANGE FARMER</Text></Pressable>
        <Text style={styles.title}>Verify: {selected.name}</Text>
        <Text style={styles.sub}>{selected.email}</Text>

        <View style={styles.lockNotice}>
          <Text style={styles.lockNoticeTxt}>🔒 Identity fields locked from registration. Contact admin to change.</Text>
        </View>

        <Text style={styles.section}>IDENTITY</Text>
        <Text style={styles.label}>FULL NAME *</Text>
        <TextInput value={fullName} onChangeText={setFullName} editable={!locked('full_name')} style={[styles.input, lockedStyle('full_name')]} placeholderTextColor={palette.textDim} />
        <Text style={styles.label}>PHONE *</Text>
        <TextInput value={phone} onChangeText={setPhone} editable={!locked('phone')} keyboardType="phone-pad" style={[styles.input, lockedStyle('phone')]} placeholderTextColor={palette.textDim} />
        <Text style={styles.label}>STATE *</Text>
        {locked('state') ? <TextInput value={stateVal} editable={false} style={[styles.input, styles.inputLocked]} /> : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
            {NIGERIA_STATES.map(s => (
              <Pressable key={s} onPress={() => { setStateVal(s); setLga(''); }} style={[styles.chip, stateVal === s && styles.chipOn]}>
                <Text style={[styles.chipTxt, stateVal === s && styles.chipTxtOn]}>{s}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
        <Text style={styles.label}>LGA * ({lgaOptions.length})</Text>
        {locked('lga') ? <TextInput value={lga} editable={false} style={[styles.input, styles.inputLocked]} /> : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
            {lgaOptions.map(l => (
              <Pressable key={l} onPress={() => setLga(l)} style={[styles.chip, lga === l && styles.chipOn]}>
                <Text style={[styles.chipTxt, lga === l && styles.chipTxtOn]}>{l}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
        <Text style={styles.label}>WARD</Text>
        <TextInput value={ward} onChangeText={setWard} editable={!locked('ward')} style={[styles.input, lockedStyle('ward')]} placeholderTextColor={palette.textDim} />
        <Text style={styles.label}>COMMUNITY</Text>
        <TextInput value={community} onChangeText={setCommunity} editable={!locked('community')} style={[styles.input, lockedStyle('community')]} placeholderTextColor={palette.textDim} />
        <Text style={styles.label}>ADDRESS</Text>
        <TextInput value={address} onChangeText={setAddress} editable={!locked('address')} style={[styles.input, lockedStyle('address')]} placeholderTextColor={palette.textDim} />
        <Text style={styles.label}>NIN (11 digits)</Text>
        <TextInput value={nin} onChangeText={setNin} editable={!locked('nin')} keyboardType="number-pad" maxLength={11} style={[styles.input, lockedStyle('nin')]} placeholderTextColor={palette.textDim} />
        <Text style={styles.label}>BVN (11 digits)</Text>
        <TextInput value={bvn} onChangeText={setBvn} editable={!locked('bvn')} keyboardType="number-pad" maxLength={11} style={[styles.input, lockedStyle('bvn')]} placeholderTextColor={palette.textDim} />

        <Text style={styles.label}>ID TYPE</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
          {['National ID','License','Passport','Voter Card','NIN Slip'].map(t => (
            <Pressable key={t} onPress={() => setIdType(t)} style={[styles.chip, idType === t && styles.chipOn]}>
              <Text style={[styles.chipTxt, idType === t && styles.chipTxtOn]}>{t}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={styles.label}>ID NUMBER</Text>
        <TextInput value={idNumber} onChangeText={setIdNumber} style={styles.input} placeholderTextColor={palette.textDim} />

        <Text style={styles.label}>ID PHOTO {existingRegistry?.id_document_url ? '(ON FILE)' : '*'}</Text>
        <Pressable onPress={() => pickImage(setIdImage)} style={styles.photoBtn}>
          {idImage ? <Image source={{ uri: idImage }} style={styles.photo} />
            : existingRegistry?.id_document_url ? <Text style={styles.photoTxt}>✅ ID ON FILE</Text>
            : <Text style={styles.photoTxt}>📸 TAKE ID PHOTO</Text>}
        </Pressable>
        <Text style={styles.label}>SELFIE WITH ID *</Text>
        <Pressable onPress={() => pickImage(setSelfie)} style={styles.photoBtn}>
          {selfie ? <Image source={{ uri: selfie }} style={styles.photo} /> : <Text style={styles.photoTxt}>📸 TAKE SELFIE</Text>}
        </Pressable>

        <Text style={styles.section}>BANK ACCOUNT</Text>
        <Dropdown label="BANK *" value={bankName} options={NIGERIAN_BANK_NAMES}
          onChange={(v: string) => { setBankName(v); setResolvedName(''); }} />
        <Text style={styles.label}>ACCOUNT NUMBER * (10 digits)</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
          <TextInput value={accountNumber}
            onChangeText={(t) => { setAccountNumber(t.replace(/\D/g, '').slice(0, 10)); setResolvedName(''); }}
            keyboardType="number-pad" maxLength={10}
            style={[styles.input, { flex: 1, marginBottom: 0 }]} placeholderTextColor={palette.textDim} />
          <Pressable onPress={resolveBank} disabled={resolving || accountNumber.length !== 10 || !bankName}
            style={[styles.resolveBtn, (resolving || accountNumber.length !== 10 || !bankName) && { opacity: 0.4 }]}>
            {resolving ? <ActivityIndicator color="#000" size="small" /> : <Text style={styles.resolveBtnTxt}>VERIFY</Text>}
          </Pressable>
        </View>
        {resolvedName ? (
          <View style={styles.resolvedBox}>
            <Text style={styles.resolvedLbl}>✅ VERIFIED ACCOUNT NAME</Text>
            <Text style={styles.resolvedTxt}>{resolvedName}</Text>
            <Pressable onPress={() => setResolvedName('')} style={{ marginTop: 6 }}>
              <Text style={styles.resolvedClear}>Clear</Text>
            </Pressable>
          </View>
        ) : null}

        {/* ═══════════════════════════════════════════════════════════
            MULTI-ENTERPRISE SECTION
            ═══════════════════════════════════════════════════════════ */}
        <Text style={styles.section}>FARM ENTERPRISES</Text>
        <Text style={styles.hint}>One farmer can have multiple businesses. Primary is required, up to 3 additional allowed.</Text>

        {enterprises.map((ent, idx) => {
          const catMeta = FARMER_CATEGORIES[ent.category];
          const isPrimary = idx === 0;
          const showCount = catMeta?.countLabel;
          return (
            <View key={idx} style={[styles.enterpriseCard, isPrimary && styles.enterpriseCardPrimary]}>
              <View style={styles.enterpriseHeader}>
                <Text style={[styles.enterpriseBadge, isPrimary && { color: palette.neon }]}>
                  {isPrimary ? '★ PRIMARY ENTERPRISE' : `ENTERPRISE ${idx + 1}`}
                </Text>
                {!isPrimary ? (
                  <Pressable onPress={() => removeEnterprise(idx)}>
                    <Text style={styles.removeTxt}>✕ REMOVE</Text>
                  </Pressable>
                ) : null}
              </View>

              <Text style={styles.label}>CATEGORY GROUP *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
                {['CROPS', 'LIVESTOCK', 'WATER', 'SERVICES'].map(g => (
                  <Pressable key={g} onPress={() => {
                    const firstInGroup = Object.entries(FARMER_CATEGORIES).find(([_, v]) => v.group === g);
                    if (firstInGroup) setEnterpriseCategory(idx, firstInGroup[0]);
                  }} style={[styles.chip, catMeta?.group === g && styles.chipOn]}>
                    <Text style={[styles.chipTxt, catMeta?.group === g && styles.chipTxtOn]}>{g}</Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={styles.label}>BUSINESS TYPE *</Text>
              <View style={styles.grid}>
                {Object.entries(FARMER_CATEGORIES).filter(([_, v]) => v.group === catMeta?.group).map(([name, v]) => (
                  <Pressable key={name} onPress={() => setEnterpriseCategory(idx, name)}
                    style={[styles.catTile, ent.category === name && styles.catTileOn]}>
                    <Text style={{ fontSize: 16 }}>{v.icon}</Text>
                    <Text style={[styles.catTxt, ent.category === name && { color: '#000' }]} numberOfLines={2}>{name}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>SPECIFIC ENTERPRISE *</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {(catMeta?.subs || []).map(s => (
                  <Pressable key={s} onPress={() => updateEnterprise(idx, 'subcategory', s)}
                    style={[styles.chip, ent.subcategory === s && styles.chipOn]}>
                    <Text style={[styles.chipTxt, ent.subcategory === s && styles.chipTxtOn]}>{s}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>SIZE (ACRES) {isPrimary ? '*' : ''}</Text>
              <TextInput value={ent.sizeAcres} onChangeText={v => updateEnterprise(idx, 'sizeAcres', v)}
                keyboardType="numeric" style={styles.input} placeholderTextColor={palette.textDim} />

              {showCount ? (
                <>
                  <Text style={styles.label}>{catMeta?.countLabel?.toUpperCase()}</Text>
                  <TextInput value={ent.count} onChangeText={v => updateEnterprise(idx, 'count', v)}
                    keyboardType="number-pad" style={styles.input} placeholderTextColor={palette.textDim} />
                </>
              ) : null}
            </View>
          );
        })}

        {enterprises.length < 4 ? (
          <Pressable onPress={addEnterprise} style={styles.addEnterpriseBtn}>
            <Text style={styles.addEnterpriseTxt}>+ ADD ANOTHER BUSINESS ({4 - enterprises.length} more allowed)</Text>
          </Pressable>
        ) : (
          <Text style={styles.hint}>Maximum 4 enterprises reached.</Text>
        )}

        <Text style={styles.section}>FARM OPERATIONS (PRIMARY)</Text>
        <Text style={styles.label}>LAND TENURE</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['Owned','Leased','Communal','Cooperative'].map(o => (
            <Pressable key={o} onPress={() => setLandTenure(o)} style={[styles.chip, landTenure === o && styles.chipOn]}>
              <Text style={[styles.chipTxt, landTenure === o && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>TITLE DOCUMENT</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['None','C of O','Deed','Survey Plan','Family Land'].map(o => (
            <Pressable key={o} onPress={() => setTitleType(o)} style={[styles.chip, titleType === o && styles.chipOn]}>
              <Text style={[styles.chipTxt, titleType === o && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>ORIENTATION</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['Stand Alone','Isolated','Contiguous','Both'].map(o => (
            <Pressable key={o} onPress={() => setFarmOrientation(o)} style={[styles.chip, farmOrientation === o && styles.chipOn]}>
              <Text style={[styles.chipTxt, farmOrientation === o && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>PRACTICES</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['Crop rotation','Land rotation','Organic','Irrigation'].map(o => (
            <Pressable key={o} onPress={() => toggleArr(practices, setPractices, o)} style={[styles.chip, practices.includes(o) && styles.chipOn]}>
              <Text style={[styles.chipTxt, practices.includes(o) && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>SEASON</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['Rainy','Dry','Both'].map(o => (
            <Pressable key={o} onPress={() => setSeason(o)} style={[styles.chip, season === o && styles.chipOn]}>
              <Text style={[styles.chipTxt, season === o && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>

        {isLivestock ? (
          <>
            <Text style={styles.section}>LIVESTOCK DETAILS (PRIMARY)</Text>
            <Text style={styles.label}>BREED</Text>
            <TextInput value={livestockBreed} onChangeText={setLivestockBreed} style={styles.input} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>VACCINATION</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {['Fully Vaccinated','Partially','Not Vaccinated'].map(o => (
                <Pressable key={o} onPress={() => setVaccinationStatus(o)} style={[styles.chip, vaccinationStatus === o && styles.chipOn]}>
                  <Text style={[styles.chipTxt, vaccinationStatus === o && styles.chipTxtOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        <Text style={styles.label}>WATER SOURCE</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['Rain-fed','Well','Borehole','River','Dam','Irrigation'].map(o => (
            <Pressable key={o} onPress={() => setWaterSource(o)} style={[styles.chip, waterSource === o && styles.chipOn]}>
              <Text style={[styles.chipTxt, waterSource === o && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>STORAGE</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['None','Granary','Warehouse','Cold Storage'].map(o => (
            <Pressable key={o} onPress={() => setStorageType(o)} style={[styles.chip, storageType === o && styles.chipOn]}>
              <Text style={[styles.chipTxt, storageType === o && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>EQUIPMENT</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['Tractor','Plough','Water Pump','Sprayer','Motorcycle','Truck','Hand Tools'].map(o => (
            <Pressable key={o} onPress={() => toggleArr(assets, setAssets, o)} style={[styles.chip, assets.includes(o) && styles.chipOn]}>
              <Text style={[styles.chipTxt, assets.includes(o) && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.section}>GPS & PHOTO</Text>
        <Pressable onPress={captureGps} disabled={gpsBusy} style={[styles.actionBtn, gpsLat && styles.actionBtnOn]}>
          {gpsBusy ? <ActivityIndicator color={palette.neon} /> :
            <Text style={styles.actionBtnTxt}>{gpsLat ? '📍 ' + gpsLat.toFixed(5) + ', ' + gpsLng?.toFixed(5) : '📍 CAPTURE FARM GPS *'}</Text>}
        </Pressable>
        <Pressable onPress={() => router.push(('/farm-mapping?farmerId=' + selected.user_id) as any)}
          style={[styles.actionBtn, { borderColor: '#b388ff' }]}>
          <Text style={[styles.actionBtnTxt, { color: '#b388ff' }]}>🗺️ DRAW FARM POLYGON</Text>
        </Pressable>
        {existingRegistry?.farm_polygon_geojson ? (
          <>
            <Text style={styles.label}>SAVED BOUNDARY PREVIEW</Text>
            <View style={{ marginBottom: 12 }}>
              <FarmPolygonPreview
                geojson={existingRegistry.farm_polygon_geojson}
                areaHectares={existingRegistry.polygon_area_hectares}
                perimeterMeters={existingRegistry.polygon_perimeter_meters}
                verticesCount={existingRegistry.polygon_vertices_count}
                height={220}
              />
            </View>
          </>
        ) : null}
        <Text style={styles.label}>{assetName.toUpperCase()} PHOTO *</Text>
        <Pressable onPress={() => pickImage(setAssetPhoto)} style={styles.photoBtn}>
          {assetPhoto ? <Image source={{ uri: assetPhoto }} style={styles.photo} />
            : <Text style={styles.photoTxt}>📸 TAKE {assetName.toUpperCase()} PHOTO</Text>}
        </Pressable>

        <View style={styles.feeBox}>
          <Text style={styles.feeLbl}>VERIFICATION FEE</Text>
          <Text style={styles.feeVal}>₦{FEE_NAIRA.toLocaleString()}</Text>
          <Text style={styles.feeSub}>
            {walletSource === 'none' ? 'No wallet — top up from profile'
              : walletSource === 'agent' ? 'Agent wallet: ₦' + walletBalance.toLocaleString()
              : 'Farmer wallet: ₦' + walletBalance.toLocaleString()}
          </Text>
        </View>

        <Pressable onPress={payWithWallet} disabled={busy} style={[styles.cta, { marginTop: 20 }, busy && { opacity: 0.5 }]}>
          {busy ? <ActivityIndicator color="#000" />
            : <Text style={styles.ctaTxt}>💳 PAY ₦2,000 FROM WALLET (₦{walletBalance.toLocaleString()})</Text>}
        </Pressable>
        <Pressable onPress={payWithCard} disabled={busy} style={[styles.cta, { backgroundColor: '#3b82f6', marginTop: 10 }, busy && { opacity: 0.5 }]}>
          {busy ? <ActivityIndicator color="#fff" />
            : <Text style={[styles.ctaTxt, { color: '#fff' }]}>💰 PAY ₦2,000 WITH CARD</Text>}
        </Pressable>

        <View style={{ height: 80 }} />
      </ScrollView>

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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 80 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text, letterSpacing: -1 },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 16 },
  section: { fontSize: 11, fontWeight: '900', letterSpacing: 2, color: p.neon, marginTop: 24, marginBottom: 12 },
  groupLbl: { fontSize: 10, fontWeight: '900', color: '#666', letterSpacing: 1.5, marginBottom: 6 },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginTop: 14, marginBottom: 6 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 15, marginBottom: 4 },
  inputLocked: { backgroundColor: 'rgba(255,255,255,0.02)', borderColor: 'rgba(255,255,255,0.05)', color: '#888' },
  lockNotice: { marginTop: 12, marginBottom: 8, padding: 12, backgroundColor: 'rgba(0,255,136,0.06)', borderRadius: 10, borderWidth: 1, borderColor: 'rgba(0,255,136,0.2)' },
  lockNoticeTxt: { fontSize: 11, color: p.neon, lineHeight: 16 },
  hint: { fontSize: 11, color: p.textMuted, lineHeight: 16, marginBottom: 8, fontStyle: 'italic' },
  empty: { fontSize: 13, color: p.textMuted, textAlign: 'center', padding: 40, fontStyle: 'italic' },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  personName: { fontSize: 14, fontWeight: '800', color: p.text },
  personMeta: { fontSize: 11, color: p.textMuted, marginTop: 2 },
  chevron: { fontSize: 22, color: p.textDim },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chipOn: { borderColor: p.neon, backgroundColor: 'rgba(0,255,136,0.12)' },
  chipTxt: { fontSize: 11, fontWeight: '700', color: p.textDim },
  chipTxtOn: { color: p.neon },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  catTile: { width: '31%', padding: 10, borderRadius: 8, backgroundColor: p.surface, alignItems: 'center', marginBottom: 4 },
  catTileOn: { backgroundColor: p.neon },
  catTxt: { fontSize: 9, fontWeight: '800', color: p.textDim, marginTop: 2, textAlign: 'center' },
  enterpriseCard: { padding: 16, borderRadius: 12, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, marginBottom: 12 },
  enterpriseCardPrimary: { borderColor: p.neon, borderWidth: 1.5 },
  enterpriseHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  enterpriseBadge: { fontSize: 10, fontWeight: '900', letterSpacing: 1.5, color: p.textMuted },
  removeTxt: { fontSize: 10, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1 },
  addEnterpriseBtn: { padding: 16, borderRadius: 12, borderWidth: 1.5, borderColor: p.neon, borderStyle: 'dashed', alignItems: 'center', marginTop: 8, backgroundColor: 'rgba(0,255,136,0.05)' },
  addEnterpriseTxt: { fontSize: 12, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  photoBtn: { padding: 16, borderRadius: 12, borderWidth: 1.5, borderColor: p.neon, borderStyle: 'dashed', alignItems: 'center', backgroundColor: 'rgba(0,255,136,0.05)', marginBottom: 10 },
  photo: { width: '100%', height: 140, borderRadius: 8 },
  photoTxt: { color: p.neon, fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  actionBtn: { padding: 14, borderRadius: 12, backgroundColor: 'rgba(0,255,136,0.08)', borderWidth: 1, borderColor: '#00ff88', alignItems: 'center', marginBottom: 10 },
  actionBtnOn: { backgroundColor: 'rgba(0,255,136,0.2)' },
  actionBtnTxt: { color: '#00ff88', fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  feeBox: { padding: 16, borderRadius: 14, backgroundColor: 'rgba(0,255,136,0.06)', borderWidth: 1, borderColor: 'rgba(0,255,136,0.25)', marginTop: 20, alignItems: 'center' },
  feeLbl: { fontSize: 10, fontWeight: '900', letterSpacing: 2, color: p.textMuted },
  feeVal: { fontSize: 32, fontWeight: '900', color: '#00ff88', marginTop: 4 },
  feeSub: { fontSize: 11, color: p.textMuted, marginTop: 6, textAlign: 'center' },
  cta: { padding: 18, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center' },
  ctaTxt: { fontSize: 12, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
  lockBox: { padding: 24, borderRadius: 20, backgroundColor: p.surface, borderWidth: 2, alignItems: 'center', marginTop: 20 },
  lockTitle: { fontSize: 22, fontWeight: '900' },
  lockSub: { fontSize: 13, color: p.textMuted, marginTop: 8, textAlign: 'center', lineHeight: 20 },
  resolveBtn: { backgroundColor: p.neon, paddingHorizontal: 20, borderRadius: 12, justifyContent: 'center', alignItems: 'center', minWidth: 100 },
  resolveBtnTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
  resolvedBox: { marginTop: 12, padding: 14, borderRadius: 12, backgroundColor: 'rgba(0,255,136,0.1)', borderWidth: 1, borderColor: p.neon, alignItems: 'center' },
  resolvedLbl: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  resolvedTxt: { fontSize: 16, fontWeight: '900', color: p.text, marginTop: 6, textAlign: 'center' },
  resolvedClear: { fontSize: 11, color: p.textMuted, textDecorationLine: 'underline' },
});
