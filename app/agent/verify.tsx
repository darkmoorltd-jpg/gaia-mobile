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
  category: string; subcategory: string; count: string; countUnit: string;
  sizeAcres: string; isPrimary: boolean;
};

const newEnterprise = (isPrimary = false): Enterprise => ({
  category: 'Arable Crops', subcategory: 'Maize',
  count: '', countUnit: '', sizeAcres: '', isPrimary,
});

type Farm = {
  id: string; name: string;
  polygon_geojson: any; polygon_area_hectares: number | null;
  polygon_perimeter_meters: number | null; polygon_vertices_count: number | null;
  centroid_lat: number | null; centroid_lon: number | null;
  is_primary: boolean;
  boundary_status?: 'not_submitted' | 'pending' | 'approved' | 'rejected';
  boundary_rejection_reason?: string | null;
  gps_accuracy_m?: number | null;
};

export default function Verify() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmerId?: string; selfService?: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const selfService = params.selfService === '1' && !!user?.id && params.farmerId === user.id;
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [farmers, setFarmers] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [stateVal, setStateVal] = useState('Kaduna');
  const [lga, setLga] = useState('');

  // MULTIPLE FARMS
  const [farms, setFarms] = useState<Farm[]>([]);
  const [farmsBusy, setFarmsBusy] = useState(false);
  const [farmModal, setFarmModal] = useState<{ mode: 'add' | 'rename'; farm?: Farm } | null>(null);
  const [farmNameDraft, setFarmNameDraft] = useState('');
  const [farmStateDraft, setFarmStateDraft] = useState('');
  const [farmLgaDraft, setFarmLgaDraft] = useState('');
  const [farmCommunityDraft, setFarmCommunityDraft] = useState('');
  const [farmWardDraft, setFarmWardDraft] = useState('');

  const [enterprises, setEnterprises] = useState<Enterprise[]>([newEnterprise(true)]);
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

  // Social & Demographic
  const [householdSize, setHouseholdSize] = useState('');
  const [literacyLevel, setLiteracyLevel] = useState<0|1|2|3>(0);
  const [educationLevel, setEducationLevel] = useState<0|1|2|3|4>(0);
  const [disability, setDisability] = useState('');
  const [vulnerability, setVulnerability] = useState<string[]>([]);
  const [dateOfBirth, setDateOfBirth] = useState<string | null>(null);

  // Financial
  const [hasCredit, setHasCredit] = useState(false);
  const [hasInsurance, setHasInsurance] = useState(false);
  const [insuranceProvider, setInsuranceProvider] = useState('');
  const [insurancePolicy, setInsurancePolicy] = useState('');
  const [receivedSubsidy, setReceivedSubsidy] = useState(false);
  const [otherIncome, setOtherIncome] = useState('');

  // Cooperative
  const [isCoopMember, setIsCoopMember] = useState(false);
  const [coopName, setCoopName] = useState('');
  const [coopRole, setCoopRole] = useState('Member');
  const [coopJoinedYear, setCoopJoinedYear] = useState('');

  // Market
  const [sellsTo, setSellsTo] = useState<string[]>([]);
  const [hasContract, setHasContract] = useState(false);
  const [contractBuyer, setContractBuyer] = useState('');

  // Inputs
  const [fertilizerBrand, setFertilizerBrand] = useState('');
  const [fertilizerKg, setFertilizerKg] = useState('');
  const [seedSource, setSeedSource] = useState('Own Saved');
  const [pesticideUsage, setPesticideUsage] = useState('None');

  const [busy, setBusy] = useState(false);
  const [walletBalance, setWalletBalance] = useState(0);
  const [walletSource, setWalletSource] = useState<'agent'|'farmer'|'none'>('none');
  const [payRef, setPayRef] = useState<string | null>(null);

  const loadFarmers = useCallback(async () => {
    setLoading(true);
    try {
      if (selfService && user?.id) {
        const { data: gate, error: gateError } = await supabase.rpc('farmer_phase2_gate_status');
        if (gateError) throw gateError;
        if (!gate?.phase2_unlocked) throw new Error('Phase 1 Admin approval is required before farm verification.');
        const { data: reg, error: regError } = await supabase.from('farmer_registry').select('*').eq('user_id', user.id).maybeSingle();
        if (regError) throw regError;
        if (!reg) throw new Error('Your approved registration has not yet provisioned a farmer record. Contact support.');
        const own = { user_id: user.id, name: reg.full_name || user.email || 'Farmer', phone: reg.phone, state: reg.state, lga: reg.lga };
        setFarmers([own]);
        await applyFarmer(own);
        return;
      }
      const { data, error } = await supabase.rpc('agent_my_farmers', { p_filter: 'all', p_search: null, p_limit: 300 });
      if (!error && data) {
        const list = Array.isArray(data) ? data : [];
        setFarmers(list);
        const fid = params.farmerId;
        if (fid) {
          const found = list.find((x: any) => x.user_id === fid);
          if (found) applyFarmer(found);
        }
      } else if (error) throw error;
    } catch (e: any) {
      Alert.alert('Unable to load verification', e?.message || 'Please retry.');
    } finally { setLoading(false); }
  }, [params.farmerId, selfService, user?.id, user?.email]);

  const loadWallet = useCallback(async () => {
    if (!user) return;
    const { data: agentRow } = await supabase.from('agent_wallets').select('balance').eq('user_id', user.id).maybeSingle();
    if (agentRow) { setWalletBalance(Number(agentRow.balance || 0)); setWalletSource('agent'); return; }
    const { data: farmerRow } = await supabase.from('farmer_wallets').select('balance').eq('user_id', user.id).maybeSingle();
    if (farmerRow) { setWalletBalance(Number(farmerRow.balance || 0)); setWalletSource('farmer'); return; }
    setWalletBalance(0); setWalletSource('none');
  }, [user]);

  const loadFarms = useCallback(async (farmerId: string) => {
    setFarmsBusy(true);
    try {
      const { data } = await supabase.rpc('agent_list_farmer_farms', { p_farmer_id: farmerId });
      if (Array.isArray(data)) setFarms(data);
    } catch {}
    setFarmsBusy(false);
  }, []);

  useEffect(() => { loadFarmers(); }, [loadFarmers]);
  useFocusEffect(useCallback(() => { loadWallet(); }, [loadWallet]));

  // Reload farms every time screen refocuses (after polygon draw)
  useFocusEffect(useCallback(() => {
    if (selected?.user_id) loadFarms(selected.user_id);
  }, [selected?.user_id, loadFarms]));

  const applyFarmer = async (f: any) => {
    setSelected(f);
    const { data: reg } = await supabase.from('farmer_registry').select('*').eq('user_id', f.user_id).maybeSingle();
    setFullName(reg?.full_name || f.name || '');
    setPhone(reg?.phone || f.phone || '');
    setStateVal(reg?.state || f.state || '');
    setLga(reg?.lga || f.lga || '');
    setFarmStateDraft(reg?.state || f.state || '');
    setFarmLgaDraft(reg?.lga || f.lga || '');
    setFarmCommunityDraft(reg?.community || '');
    setFarmWardDraft(reg?.ward || '');
    setDateOfBirth(reg?.date_of_birth || null);
    await loadFarms(f.user_id);
  };

  const pickFarmer = (f: any) => applyFarmer(f);

  const backToList = () => {
    setSelected(null); setFullName(''); setPhone(''); setLga('');
    setAssetPhoto(null); setGpsLat(null); setGpsLng(null);
    setEnterprises([newEnterprise(true)]);
    setHouseholdSize(''); setLiteracyLevel(0); setEducationLevel(0);
    setDisability(''); setVulnerability([]); setDateOfBirth(null);
    setHasCredit(false); setHasInsurance(false); setInsuranceProvider('');
    setInsurancePolicy(''); setReceivedSubsidy(false); setOtherIncome('');
    setIsCoopMember(false); setCoopName(''); setCoopRole('Member'); setCoopJoinedYear('');
    setSellsTo([]); setHasContract(false); setContractBuyer('');
    setFertilizerBrand(''); setFertilizerKg(''); setSeedSource('Own Saved'); setPesticideUsage('None');

    setFarms([]);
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

  // ── FARMS management ──
  const openAddFarm = () => {
    setFarmNameDraft('Farm ' + (farms.length + 1));
    setFarmStateDraft(stateVal);
    setFarmLgaDraft(lga);
    setFarmModal({ mode: 'add' });
  };
  const openRenameFarm = (farm: Farm) => {
    setFarmNameDraft(farm.name);
    setFarmModal({ mode: 'rename', farm });
  };

  const saveFarmName = async () => {
    if (!selected) return;
    if (!farmNameDraft.trim() || farmNameDraft.trim().length < 2) {
      return Alert.alert('Name required', 'At least 2 characters');
    }
    if (farmModal?.mode === 'add' && (!farmStateDraft.trim() || !farmLgaDraft.trim())) {
      return Alert.alert('Farm location required', 'Enter the farm State and LGA. Community and Ward can be added when available.');
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('agent_save_farm_polygon', {
        p_farmer_id: selected.user_id,
        p_farm_id: farmModal?.mode === 'rename' ? farmModal.farm?.id || null : null,
        p_name: farmNameDraft.trim(),
        p_country_code: farmModal?.mode === 'add' ? 'NG' : null,
        p_state: farmModal?.mode === 'add' ? farmStateDraft.trim() || null : null,
        p_lga: farmModal?.mode === 'add' ? farmLgaDraft.trim() || null : null,
        p_community: farmModal?.mode === 'add' ? farmCommunityDraft.trim() || null : null,
        p_ward: farmModal?.mode === 'add' ? farmWardDraft.trim() || null : null,
      });
      if (error) throw error;
      if (!data?.ok) throw new Error('Save failed');
      setFarmModal(null);
      setFarmNameDraft('');
      await loadFarms(selected.user_id);

      // If new farm, immediately go draw polygon
      if (farmModal?.mode === 'add' && data.farm_id) {
        router.push(`/agent/farm-mapping?farmId=${data.farm_id}&farmerId=${selected.user_id}` as any);
      }
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteFarm = (farm: Farm) => {
    Alert.alert('Delete farm?', farm.name, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: async () => {
        try {
          const { error } = await supabase.rpc('agent_delete_farm', { p_farm_id: farm.id });
          if (error) throw error;
          await loadFarms(selected.user_id);
        } catch (e: any) { Alert.alert('Failed', e.message); }
      }},
    ]);
  };

  const setPrimary = async (farm: Farm) => {
    try {
      const { error } = await supabase.rpc('agent_set_primary_farm', { p_farm_id: farm.id });
      if (error) throw error;
      await loadFarms(selected.user_id);
    } catch (e: any) { Alert.alert('Failed', e.message); }
  };

  const drawPolygon = (farm: Farm) => {
    router.push(`/agent/farm-mapping?farmId=${farm.id}&farmerId=${selected.user_id}` as any);
  };

  // ── Enterprises ──
  const addEnterprise = () => {
    if (enterprises.length >= 4) return Alert.alert('Limit', 'Maximum 4 enterprises');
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
    setEnterprises(enterprises.map((e, i) => i === idx ? { ...e, category: cat, subcategory: meta?.subs[0] || '', countUnit: meta?.countUnit || '' } : e));
  };

  // ── Validation ──
  const validate = (): string | null => {
    if (!selected) return 'Pick a farmer first';
    if (farms.length === 0) return 'Add at least one farm';
    const primary = farms.find(f => f.is_primary);
    if (!primary) return 'Mark a farm as primary';
    if (!primary.polygon_geojson) return 'Draw polygon for primary farm';
    if (!enterprises[0]?.category) return 'Primary enterprise category required';
    if (!enterprises[0]?.subcategory) return 'Primary enterprise type required';
    if (!enterprises[0]?.sizeAcres || Number(enterprises[0].sizeAcres) <= 0) return 'Primary enterprise size required';
    if (gpsLat == null || gpsLng == null) return 'Capture farm GPS';
    if (!assetPhoto) return assetName + ' photo required';
    return null;
  };

  // ── Submit ──
  const submitWithMethod = async (method: 'wallet' | 'card', cardRef: string | null) => {
    const err = validate();
    if (err) { Alert.alert('Missing', err); return; }

    setBusy(true);
    try {
      const assetUrl = await uploadPhoto(assetPhoto!, 'asset');
      if (!assetUrl) throw new Error('Farm asset photo upload failed. Verification was not submitted.');

      const enterprisePayload = enterprises.map(e => ({
        category: e.category, subcategory: e.subcategory,
        count: e.count ? Number(e.count) : null,
        count_unit: e.countUnit || null,
        size_acres: e.sizeAcres ? Number(e.sizeAcres) : null,
        is_primary: e.isPrimary,
      }));

      const primary = enterprises[0];
      const primaryAcres = primary.sizeAcres ? Number(primary.sizeAcres) : 0;
      const totalAcres = enterprises.reduce((sum, e) => sum + (e.sizeAcres ? Number(e.sizeAcres) : 0), 0);
      const primaryFarm = farms.find(f => f.is_primary)!;

      const farm = {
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
        farming_practices: practices, farming_season: season, current_season: season,
        livestock_breed: isLivestock ? (livestockBreed || null) : null,
        vaccination_status: isLivestock ? vaccinationStatus : null,
        water_source: waterSource, storage_type: storageType, assets,
        asset_photo_url: assetUrl,
        enterprises: enterprisePayload,
        gps_lat: gpsLat, gps_lon: gpsLng,
        // legacy mirror of primary farm polygon
        farm_polygon_geojson: primaryFarm.polygon_geojson,
        polygon_area_hectares: primaryFarm.polygon_area_hectares,
        polygon_centroid_lat: primaryFarm.centroid_lat,
        polygon_centroid_lon: primaryFarm.centroid_lon,
      };

      const kyc = {
        full_name: fullName.trim(), phone: phone.trim(),
        state: stateVal, lga, gps_lat: gpsLat, gps_lon: gpsLng,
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

      const { error: enterpriseError } = await supabase.rpc('submit_farmer_enterprises', {
        p_farmer_id: selected.user_id, p_enterprises: enterprisePayload,
      });
      if (enterpriseError) {
        Alert.alert(
          'Verification submitted with an incomplete enterprise record',
          'The main verification was accepted, but enterprise details could not be saved. Do not pay or submit again. Contact support to reconcile this farmer record.'
        );
      }

      Alert.alert('Submitted ✅',
        `${farms.length} farm${farms.length > 1 ? 's' : ''}, ${enterprises.length} enterprise${enterprises.length > 1 ? 's' : ''} saved. Admin will review in 1-3 days.`,
        [{ text: 'OK', onPress: backToList }]);
      await loadWallet();
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    } finally {
      setBusy(false); setPayRef(null);
    }
  };

  const payWithWallet = async () => {
    if (walletSource === 'none') { Alert.alert('No wallet', 'Top up a wallet before paying.', [{ text: 'Open profile', onPress: () => router.push('/profile' as any) }, { text: 'Cancel', style: 'cancel' }]); return; }
    if (walletBalance < FEE_NAIRA) { Alert.alert('Insufficient wallet', 'Balance: ₦' + walletBalance.toLocaleString(), [{ text: 'Open profile', onPress: () => router.push('/profile' as any) }, { text: 'Cancel', style: 'cancel' }]); return; }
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
      let paymentConfirmed = false;
      for (let i = 0; i < 30; i++) {
        await new Promise(r => setTimeout(r, 1000));
        const { data: pp, error } = await supabase
          .from('pending_payments')
          .select('status')
          .eq('reference', msg.reference)
          .maybeSingle();
        if (error) throw new Error('Could not confirm payment status. Your verification has not been submitted.');
        if (pp?.status === 'completed') {
          paymentConfirmed = true;
          break;
        }
        if (pp?.status === 'failed' || pp?.status === 'cancelled') {
          throw new Error('Payment was not completed. Your verification has not been submitted.');
        }
      }
      if (!paymentConfirmed) {
        throw new Error('Payment is still awaiting server confirmation. Your verification has not been submitted. Check your wallet/payment history before trying again.');
      }
      await submitWithMethod('card', msg.reference);
    } catch (e: any) { Alert.alert('Card verify failed', e.message); setPayRef(null); }
  };

  // ── RENDER: loading ──
  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={palette.neon} /></View>;

  // ── RENDER: picker ──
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
          <TextInput value={search} onChangeText={setSearch} placeholder="Search name, phone, email..." placeholderTextColor={palette.textDim} style={styles.input} autoCapitalize="none" />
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

  // ── RENDER: locked states ──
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
            <Text style={styles.lockSub}>{bucket === 'approved' ? 'Fully verified. Fields locked.' : 'Submitted. Awaiting admin.'}</Text>
          </View>
          <Pressable onPress={backToList} style={styles.cta}><Text style={styles.ctaTxt}>BACK TO LIST</Text></Pressable>
        </ScrollView>
      </View>
    );
  }

  // ── RENDER: form ──
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={backToList}><Text style={styles.back}>CHANGE FARMER</Text></Pressable>
        <Text style={styles.title}>Verify: {selected.name}</Text>
        <Text style={styles.sub}>{selected.email}</Text>

        <View style={styles.lockNotice}>
          <Text style={styles.lockNoticeTxt}>✅ Identity, BVN, bank accounts, ID docs captured in Register.</Text>
        </View>

        {/* ── FARMS ── */}
        <Text style={styles.section}>FARMS & POLYGONS ({farms.length})</Text>
        <Text style={styles.hint}>Add every farm the farmer owns. Each gets a name and polygon.</Text>

        {farmsBusy ? <ActivityIndicator color={palette.neon} style={{ marginVertical: 12 }} /> : null}

        {!farmsBusy && farms.length === 0 ? (
          <View style={styles.emptyFarmsBox}>
            <Text style={styles.emptyFarmsTxt}>No farms yet. Tap ADD FARM below.</Text>
          </View>
        ) : null}

        {farms.map(farm => (
          <View key={farm.id} style={[styles.farmCard, farm.is_primary && styles.farmCardPrimary]}>
            <View style={styles.farmHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.farmName}>{farm.name}</Text>
                {farm.is_primary ? <Text style={styles.farmPrimaryBadge}>★ PRIMARY</Text> : null}
                <Text style={{ fontSize: 9, fontWeight: '900', marginTop: 4, color:
                  farm.boundary_status === 'approved' ? palette.neon :
                  farm.boundary_status === 'pending' ? '#ffb300' :
                  farm.boundary_status === 'rejected' ? '#ff3b5c' : palette.textMuted }}>
                  {(farm.boundary_status || 'not_submitted').replace('_', ' ').toUpperCase()}
                  {farm.gps_accuracy_m != null ? ' · GPS ±' + Number(farm.gps_accuracy_m).toFixed(1) + 'm' : ''}
                </Text>
                {farm.boundary_rejection_reason ? <Text style={{ fontSize: 10, color: '#ff3b5c', marginTop: 3 }}>
                  {farm.boundary_rejection_reason}
                </Text> : null}
              </View>
              <Pressable onPress={() => openRenameFarm(farm)}>
                <Text style={styles.farmRename}>RENAME</Text>
              </Pressable>
            </View>

            {farm.polygon_geojson ? (
              <>
                <FarmPolygonPreview
                  geojson={farm.polygon_geojson}
                  areaHectares={farm.polygon_area_hectares}
                  perimeterMeters={farm.polygon_perimeter_meters}
                  verticesCount={farm.polygon_vertices_count}
                  height={180}
                />
                <View style={styles.farmMetaRow}>
                  <Text style={styles.farmMeta}>📐 {farm.polygon_area_hectares?.toFixed(2) || '?'} ha</Text>
                  <Text style={styles.farmMeta}>📍 {farm.polygon_vertices_count || 0} vertices</Text>
                </View>
              </>
            ) : (
              <Pressable onPress={() => drawPolygon(farm)} style={styles.drawBtn}>
                <Text style={styles.drawBtnTxt}>🗺️ DRAW POLYGON</Text>
              </Pressable>
            )}

            <View style={styles.farmBtnRow}>
              {farm.polygon_geojson ? (
                <Pressable onPress={() => drawPolygon(farm)} style={[styles.farmBtn, { borderColor: '#b388ff' }]}>
                  <Text style={[styles.farmBtnTxt, { color: '#b388ff' }]}>EDIT POLYGON</Text>
                </Pressable>
              ) : null}
              {!farm.is_primary && farm.polygon_geojson ? (
                <Pressable onPress={() => setPrimary(farm)} style={[styles.farmBtn, { borderColor: palette.neon }]}>
                  <Text style={[styles.farmBtnTxt, { color: palette.neon }]}>SET PRIMARY</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => deleteFarm(farm)} style={[styles.farmBtn, { borderColor: '#ff3b5c' }]}>
                <Text style={[styles.farmBtnTxt, { color: '#ff3b5c' }]}>DELETE</Text>
              </Pressable>
            </View>
          </View>
        ))}

        <Pressable onPress={openAddFarm} style={styles.addFarmBtn}>
          <Text style={styles.addFarmTxt}>+ ADD FARM</Text>
        </Pressable>

        {/* ── ENTERPRISES ── */}
        <Text style={styles.section}>FARM ENTERPRISES</Text>
        <Text style={styles.hint}>Primary + up to 3 additional businesses.</Text>
        {enterprises.map((ent, idx) => {
          const catMeta = FARMER_CATEGORIES[ent.category];
          const isPrimary = idx === 0;
          return (
            <View key={idx} style={[styles.enterpriseCard, isPrimary && styles.enterpriseCardPrimary]}>
              <View style={styles.enterpriseHeader}>
                <Text style={[styles.enterpriseBadge, isPrimary && { color: palette.neon }]}>{isPrimary ? '★ PRIMARY' : `ENTERPRISE ${idx + 1}`}</Text>
                {!isPrimary ? <Pressable onPress={() => removeEnterprise(idx)}><Text style={styles.removeTxt}>✕ REMOVE</Text></Pressable> : null}
              </View>
              <Text style={styles.label}>CATEGORY GROUP *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
                {['CROPS', 'LIVESTOCK', 'WATER', 'SERVICES'].map(g => (
                  <Pressable key={g} onPress={() => {
                    const first = Object.entries(FARMER_CATEGORIES).find(([_, v]) => v.group === g);
                    if (first) setEnterpriseCategory(idx, first[0]);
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
              <TextInput value={ent.sizeAcres} onChangeText={v => updateEnterprise(idx, 'sizeAcres', v)} keyboardType="numeric" style={styles.input} placeholderTextColor={palette.textDim} />
              {catMeta?.countLabel ? (
                <>
                  <Text style={styles.label}>{catMeta.countLabel.toUpperCase()}</Text>
                  <TextInput value={ent.count} onChangeText={v => updateEnterprise(idx, 'count', v)} keyboardType="number-pad" style={styles.input} placeholderTextColor={palette.textDim} />
                </>
              ) : null}
            </View>
          );
        })}
        {enterprises.length < 4 ? (
          <Pressable onPress={addEnterprise} style={styles.addEnterpriseBtn}>
            <Text style={styles.addEnterpriseTxt}>+ ADD ANOTHER BUSINESS ({4 - enterprises.length} more)</Text>
          </Pressable>
        ) : null}

        {/* ── FARM OPS ── */}
        <Text style={styles.section}>FARM OPERATIONS</Text>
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
        <Text style={styles.label}>SEASON</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['Rainy','Dry','Both'].map(o => (
            <Pressable key={o} onPress={() => setSeason(o)} style={[styles.chip, season === o && styles.chipOn]}>
              <Text style={[styles.chipTxt, season === o && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>WATER SOURCE</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['Rain-fed','Well','Borehole','River','Dam','Irrigation'].map(o => (
            <Pressable key={o} onPress={() => setWaterSource(o)} style={[styles.chip, waterSource === o && styles.chipOn]}>
              <Text style={[styles.chipTxt, waterSource === o && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>
        {isLivestock ? (
          <>
            <Text style={styles.label}>LIVESTOCK BREED</Text>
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

        {/* ── SOCIAL & DEMOGRAPHIC ── */}
        <Text style={styles.section}>SOCIAL & DEMOGRAPHIC</Text>
        <Text style={styles.label}>HOUSEHOLD SIZE</Text>
        <TextInput value={householdSize} onChangeText={setHouseholdSize} keyboardType="number-pad"
          style={styles.input} placeholderTextColor={palette.textDim} placeholder="e.g. 6" />

        <Text style={styles.label}>LITERACY LEVEL</Text>
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
          {[{v:1,l:'Illiterate'},{v:2,l:'Semi-literate'},{v:3,l:'Literate'}].map(o => (
            <Pressable key={o.v} onPress={() => setLiteracyLevel(o.v as 1|2|3)}
              style={[styles.chip, literacyLevel === o.v && styles.chipOn]}>
              <Text style={[styles.chipTxt, literacyLevel === o.v && styles.chipTxtOn]}>{o.l}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>EDUCATION LEVEL</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {[{v:0,l:'None'},{v:1,l:'Primary'},{v:2,l:'Secondary'},{v:3,l:'Tertiary'},{v:4,l:'Other'}].map(o => (
            <Pressable key={o.v} onPress={() => setEducationLevel(o.v as 0|1|2|3|4)}
              style={[styles.chip, educationLevel === o.v && styles.chipOn]}>
              <Text style={[styles.chipTxt, educationLevel === o.v && styles.chipTxtOn]}>{o.l}</Text>
            </Pressable>
          ))}
        </View>

        {dateOfBirth ? (
          <Text style={styles.hint}>
            Youth (under 35): {Math.floor((Date.now() - new Date(dateOfBirth).getTime()) / (365.25 * 86400000)) < 35 ? 'Yes — auto from DOB' : 'No — auto from DOB'}
          </Text>
        ) : null}

        <Text style={styles.label}>DISABILITY (if any)</Text>
        <TextInput value={disability} onChangeText={setDisability} style={styles.input}
          placeholderTextColor={palette.textDim} placeholder="e.g. None / Visual impairment" />

        <Text style={styles.label}>VULNERABILITY STATUS (select all that apply)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['IDP','Refugee','Disabled','Elderly (60+)','Single Mother','Orphan-headed','Chronically Ill','Extremely Poor'].map(v => (
            <Pressable key={v} onPress={() => setVulnerability(prev =>
              prev.includes(v) ? prev.filter(x => x !== v) : [...prev, v])}
              style={[styles.chip, vulnerability.includes(v) && styles.chipOn]}>
              <Text style={[styles.chipTxt, vulnerability.includes(v) && styles.chipTxtOn]}>{v}</Text>
            </Pressable>
          ))}
        </View>

        {/* ── FINANCIAL ACCESS ── */}
        <Text style={styles.section}>FINANCIAL ACCESS</Text>
        <Pressable onPress={() => setHasCredit(!hasCredit)} style={[styles.chip, hasCredit && styles.chipOn, { paddingVertical: 12 }]}>
          <Text style={[styles.chipTxt, hasCredit && styles.chipTxtOn]}>{hasCredit ? '✅' : '⭕'} Has agricultural credit access</Text>
        </Pressable>

        <Pressable onPress={() => setHasInsurance(!hasInsurance)} style={[styles.chip, hasInsurance && styles.chipOn, { paddingVertical: 12, marginTop: 6 }]}>
          <Text style={[styles.chipTxt, hasInsurance && styles.chipTxtOn]}>{hasInsurance ? '✅' : '⭕'} Has crop/livestock insurance</Text>
        </Pressable>
        {hasInsurance ? (
          <>
            <Text style={styles.label}>INSURANCE PROVIDER</Text>
            <TextInput value={insuranceProvider} onChangeText={setInsuranceProvider} style={styles.input}
              placeholderTextColor={palette.textDim} placeholder="e.g. NAIC, Leadway" />
            <Text style={styles.label}>POLICY NUMBER</Text>
            <TextInput value={insurancePolicy} onChangeText={setInsurancePolicy} style={styles.input}
              placeholderTextColor={palette.textDim} />
          </>
        ) : null}

        <Pressable onPress={() => setReceivedSubsidy(!receivedSubsidy)} style={[styles.chip, receivedSubsidy && styles.chipOn, { paddingVertical: 12, marginTop: 6 }]}>
          <Text style={[styles.chipTxt, receivedSubsidy && styles.chipTxtOn]}>{receivedSubsidy ? '✅' : '⭕'} Received government subsidy</Text>
        </Pressable>

        <Text style={styles.label}>OTHER INCOME SOURCE</Text>
        <TextInput value={otherIncome} onChangeText={setOtherIncome} style={styles.input}
          placeholderTextColor={palette.textDim} placeholder="e.g. Trading, Transport, None" />

        {/* ── COOPERATIVE & MARKET ── */}
        <Text style={styles.section}>COOPERATIVE & MARKET</Text>
        <Pressable onPress={() => setIsCoopMember(!isCoopMember)} style={[styles.chip, isCoopMember && styles.chipOn, { paddingVertical: 12 }]}>
          <Text style={[styles.chipTxt, isCoopMember && styles.chipTxtOn]}>{isCoopMember ? '✅' : '⭕'} Member of a cooperative</Text>
        </Pressable>
        {isCoopMember ? (
          <>
            <Text style={styles.label}>COOPERATIVE NAME</Text>
            <TextInput value={coopName} onChangeText={setCoopName} style={styles.input} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>ROLE</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
              {['Member','Leader','Officer','Treasurer'].map(r => (
                <Pressable key={r} onPress={() => setCoopRole(r)}
                  style={[styles.chip, coopRole === r && styles.chipOn]}>
                  <Text style={[styles.chipTxt, coopRole === r && styles.chipTxtOn]}>{r}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>YEAR JOINED</Text>
            <TextInput value={coopJoinedYear} onChangeText={setCoopJoinedYear} keyboardType="number-pad"
              maxLength={4} style={styles.input} placeholderTextColor={palette.textDim} placeholder="e.g. 2019" />
          </>
        ) : null}

        <Text style={styles.label}>WHO DO YOU SELL TO? (select all)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['Local Market','Aggregator','Cooperative','Exporter','Processor','Direct Consumer','Online'].map(s => (
            <Pressable key={s} onPress={() => setSellsTo(prev =>
              prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s])}
              style={[styles.chip, sellsTo.includes(s) && styles.chipOn]}>
              <Text style={[styles.chipTxt, sellsTo.includes(s) && styles.chipTxtOn]}>{s}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable onPress={() => setHasContract(!hasContract)} style={[styles.chip, hasContract && styles.chipOn, { paddingVertical: 12 }]}>
          <Text style={[styles.chipTxt, hasContract && styles.chipTxtOn]}>{hasContract ? '✅' : '⭕'} Has contract farming agreement</Text>
        </Pressable>
        {hasContract ? (
          <>
            <Text style={styles.label}>CONTRACT BUYER</Text>
            <TextInput value={contractBuyer} onChangeText={setContractBuyer} style={styles.input}
              placeholderTextColor={palette.textDim} placeholder="Company name" />
          </>
        ) : null}

        {/* ── INPUT USAGE ── */}
        <Text style={styles.section}>INPUT USAGE</Text>
        <Text style={styles.label}>FERTILIZER BRAND</Text>
        <TextInput value={fertilizerBrand} onChangeText={setFertilizerBrand} style={styles.input}
          placeholderTextColor={palette.textDim} placeholder="e.g. NPK 15-15-15, Urea" />
        <Text style={styles.label}>FERTILIZER KG/SEASON</Text>
        <TextInput value={fertilizerKg} onChangeText={setFertilizerKg} keyboardType="numeric"
          style={styles.input} placeholderTextColor={palette.textDim} placeholder="e.g. 200" />

        <Text style={styles.label}>SEED SOURCE</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['Own Saved','Certified','Agro-Dealer','Cooperative','Government'].map(o => (
            <Pressable key={o} onPress={() => setSeedSource(o)}
              style={[styles.chip, seedSource === o && styles.chipOn]}>
              <Text style={[styles.chipTxt, seedSource === o && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>PESTICIDE USAGE</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {['None','Organic','Synthetic','Both'].map(o => (
            <Pressable key={o} onPress={() => setPesticideUsage(o)}
              style={[styles.chip, pesticideUsage === o && styles.chipOn]}>
              <Text style={[styles.chipTxt, pesticideUsage === o && styles.chipTxtOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>

        {/* ── GPS + PHOTO ── */}
        <Text style={styles.section}>GPS & PRIMARY PHOTO</Text>
        <Pressable onPress={captureGps} disabled={gpsBusy} style={[styles.actionBtn, gpsLat !== null && styles.actionBtnOn]}>
          {gpsBusy ? <ActivityIndicator color={palette.neon} /> : <Text style={styles.actionBtnTxt}>{gpsLat ? '📍 ' + gpsLat.toFixed(5) + ', ' + gpsLng?.toFixed(5) : '📍 CAPTURE FARM GPS *'}</Text>}
        </Pressable>

        <Text style={styles.label}>{assetName.toUpperCase()} PHOTO *</Text>
        <Pressable onPress={() => pickImage(setAssetPhoto)} style={styles.photoBtn}>
          {assetPhoto ? <Image source={{ uri: assetPhoto }} style={styles.photo} /> : <Text style={styles.photoTxt}>📸 TAKE {assetName.toUpperCase()} PHOTO</Text>}
        </Pressable>

        {/* ── FEE ── */}
        <View style={styles.feeBox}>
          <Text style={styles.feeLbl}>VERIFICATION FEE</Text>
          <Text style={styles.feeVal}>₦{FEE_NAIRA.toLocaleString()}</Text>
          <Text style={styles.feeSub}>{walletSource === 'none' ? 'No wallet — top up' : walletSource === 'agent' ? 'Agent wallet: ₦' + walletBalance.toLocaleString() : 'Farmer wallet: ₦' + walletBalance.toLocaleString()}</Text>
        </View>

        <Pressable onPress={payWithWallet} disabled={busy} style={[styles.cta, { marginTop: 20 }, busy && { opacity: 0.5 }]}>
          {busy ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>💳 PAY ₦2,000 FROM WALLET (₦{walletBalance.toLocaleString()})</Text>}
        </Pressable>
        <Pressable onPress={payWithCard} disabled={busy} style={[styles.cta, { backgroundColor: '#3b82f6', marginTop: 10 }, busy && { opacity: 0.5 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={[styles.ctaTxt, { color: '#fff' }]}>💰 PAY ₦2,000 WITH CARD</Text>}
        </Pressable>

        <View style={{ height: 80 }} />
      </ScrollView>

      {/* ── FARM NAME MODAL ── */}
      <Modal visible={!!farmModal} transparent animationType="fade">
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: '#1a1a1a', padding: 24, borderRadius: 20 }}>
            <Text style={{ fontSize: 20, fontWeight: '900', color: '#fff', marginBottom: 8 }}>
              {farmModal?.mode === 'rename' ? 'Rename Farm' : 'Name your farm'}
            </Text>
            <Text style={{ fontSize: 12, color: '#888', marginBottom: 16 }}>
              {farmModal?.mode === 'add' ? 'You\'ll draw the polygon next.' : 'Keep it descriptive.'}
            </Text>
            <TextInput
              value={farmNameDraft}
              onChangeText={setFarmNameDraft}
              placeholder="e.g. Plot 1 · Maize (North)"
              placeholderTextColor="#666"
              autoFocus
              style={{ padding: 14, borderRadius: 12, backgroundColor: '#000', color: '#fff', fontSize: 15, borderWidth: 1, borderColor: '#333', marginBottom: 12 }}
            />
            {farmModal?.mode === 'add' ? (
              <>
                <Text style={{ color: palette.neon, fontSize: 10, fontWeight: '900', marginBottom: 8 }}>FARM LOCATION · NIGERIA</Text>
                <TextInput value={farmStateDraft} onChangeText={setFarmStateDraft} placeholder="State" placeholderTextColor="#666" style={{ padding: 12, borderRadius: 10, backgroundColor: '#000', color: '#fff', fontSize: 14, borderWidth: 1, borderColor: '#333', marginBottom: 8 }} />
                <TextInput value={farmLgaDraft} onChangeText={setFarmLgaDraft} placeholder="LGA" placeholderTextColor="#666" style={{ padding: 12, borderRadius: 10, backgroundColor: '#000', color: '#fff', fontSize: 14, borderWidth: 1, borderColor: '#333', marginBottom: 8 }} />
                <TextInput value={farmCommunityDraft} onChangeText={setFarmCommunityDraft} placeholder="Community / village" placeholderTextColor="#666" style={{ padding: 12, borderRadius: 10, backgroundColor: '#000', color: '#fff', fontSize: 14, borderWidth: 1, borderColor: '#333', marginBottom: 8 }} />
                <TextInput value={farmWardDraft} onChangeText={setFarmWardDraft} placeholder="Ward (optional)" placeholderTextColor="#666" style={{ padding: 12, borderRadius: 10, backgroundColor: '#000', color: '#fff', fontSize: 14, borderWidth: 1, borderColor: '#333', marginBottom: 14 }} />
              </>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => setFarmModal(null)} style={{ flex: 1, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: '#333', alignItems: 'center' }}>
                <Text style={{ color: '#fff', fontWeight: '900' }}>CANCEL</Text>
              </Pressable>
              <Pressable onPress={saveFarmName} disabled={busy} style={{ flex: 1, padding: 14, borderRadius: 10, backgroundColor: palette.neon, alignItems: 'center' }}>
                {busy ? <ActivityIndicator color="#000" /> : <Text style={{ color: '#000', fontWeight: '900' }}>{farmModal?.mode === 'add' ? 'CREATE' : 'SAVE'}</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── PAYSTACK MODAL ── */}
      <Modal visible={!!payRef} animationType="slide" onRequestClose={() => setPayRef(null)}>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {payRef ? <WebView originWhitelist={['*']} source={{ html: paystackHTML() }} onMessage={(e) => onPaystackMessage(e.nativeEvent.data)} javaScriptEnabled domStorageEnabled startInLoadingState /> : null}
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
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginTop: 14, marginBottom: 6 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 15, marginBottom: 4 },
  hint: { fontSize: 11, color: p.textMuted, lineHeight: 16, marginBottom: 8, fontStyle: 'italic' },
  lockNotice: { marginTop: 12, marginBottom: 8, padding: 12, backgroundColor: 'rgba(0,255,136,0.06)', borderRadius: 10, borderWidth: 1, borderColor: 'rgba(0,255,136,0.2)' },
  lockNoticeTxt: { fontSize: 11, color: p.neon, lineHeight: 16 },
  empty: { fontSize: 13, color: p.textMuted, textAlign: 'center', padding: 40, fontStyle: 'italic' },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  personName: { fontSize: 14, fontWeight: '800', color: p.text },
  personMeta: { fontSize: 11, color: p.textMuted, marginTop: 2 },
  chevron: { fontSize: 22, color: p.textDim },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chipOn: { borderColor: p.neon, backgroundColor: 'rgba(0,255,136,0.12)' },
  chipTxt: { fontSize: 11, fontWeight: '700', color: p.textDim },
  chipTxtOn: { color: p.neon },

  // Farms
  emptyFarmsBox: { padding: 20, borderRadius: 12, borderWidth: 1.5, borderColor: p.border, borderStyle: 'dashed', alignItems: 'center', marginBottom: 12 },
  emptyFarmsTxt: { fontSize: 12, color: p.textMuted, fontStyle: 'italic' },
  farmCard: { padding: 14, marginBottom: 12, borderRadius: 12, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  farmCardPrimary: { borderColor: p.neon, borderWidth: 1.5 },
  farmHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  farmName: { fontSize: 15, fontWeight: '900', color: p.text },
  farmPrimaryBadge: { fontSize: 9, fontWeight: '900', color: p.neon, letterSpacing: 1, marginTop: 2 },
  farmRename: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  farmMetaRow: { flexDirection: 'row', gap: 16, marginTop: 8, marginBottom: 4 },
  farmMeta: { fontSize: 11, color: p.textMuted, fontWeight: '700' },
  drawBtn: { padding: 16, borderRadius: 10, borderWidth: 1.5, borderColor: '#b388ff', borderStyle: 'dashed', alignItems: 'center', backgroundColor: 'rgba(179,136,255,0.08)', marginVertical: 8 },
  drawBtnTxt: { fontSize: 12, fontWeight: '900', color: '#b388ff', letterSpacing: 1 },
  farmBtnRow: { flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' },
  farmBtn: { flex: 1, minWidth: 90, padding: 10, borderRadius: 8, borderWidth: 1.5, alignItems: 'center' },
  farmBtnTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  addFarmBtn: { padding: 16, borderRadius: 12, borderWidth: 1.5, borderColor: p.neon, borderStyle: 'dashed', alignItems: 'center', backgroundColor: 'rgba(0,255,136,0.05)' },
  addFarmTxt: { fontSize: 12, fontWeight: '900', color: p.neon, letterSpacing: 1 },

  // Enterprises (same as before)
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

  // Photos + fee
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
});
