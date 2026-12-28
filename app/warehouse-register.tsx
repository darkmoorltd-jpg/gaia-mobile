import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  Alert, ActivityIndicator, Image, Modal, Linking,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as WebBrowser from 'expo-web-browser';
import MapView, { Marker } from 'react-native-maps';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';
import { WAREHOUSE_AGREEMENT } from 'src/legal/content';

const GAIA_API_BASE = 'https://gaia-api-xuly.onrender.com';

const NIGERIAN_STATES = ['Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','FCT Abuja','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara'];

const DOC_SLOTS = [
  { key: 'cac_cert', label: 'CAC Certificate', required: true },
  { key: 'tin_cert', label: 'TIN Certificate', required: false },
  { key: 'director_id', label: 'Director Government ID', required: true },
  { key: 'utility_bill', label: 'Utility Bill (Office)', required: true },
  { key: 'letterhead', label: 'Company Letterhead + Stamp', required: false },
] as const;

const FLAG_LABELS: Record<string, string> = {
  company_name: 'Company name',
  cac_registration: 'CAC registration',
  tin: 'TIN',
  contact_person: 'Contact person',
  contact_phone: 'Contact phone',
  contact_email: 'Contact email',
  address: 'Address',
  gps: 'GPS location',
  bank_name: 'Bank name',
  bank_account_number: 'Bank account number',
  bank_account_name: 'Bank account name',
  total_capacity_tonnes: 'Storage capacity',
  references: 'Business references',
  warehouse_lga: 'Warehouse Local Government Area (LGA)',
  facility_count: 'Number of warehouse facilities',
  cold_storage_available: 'Cold-storage availability',
  refrigeration_capacity_tonnes: 'Refrigeration capacity (tonnes)',
  loading_facilities: 'Loading and unloading facilities',
  security_arrangements: 'Warehouse security arrangements',
  unit_types: 'Warehouse unit types',
  doc_cac_cert: 'CAC Certificate document',
  doc_tin_cert: 'TIN Certificate document',
  doc_director_id: 'Director ID document',
  doc_utility_bill: 'Utility Bill document',
  doc_letterhead: 'Letterhead document',
};

type Step = 1 | 2 | 3 | 4;
type DocKey = typeof DOC_SLOTS[number]['key'];

export default function WarehouseRegisterWizard() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [step, setStep] = useState<Step>(1);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [existing, setExisting] = useState<any>(null);
  const [editMode, setEditMode] = useState(false);

  // Identity
  const [name, setName] = useState('');
  const [cac, setCac] = useState('');
  const [cacVerification, setCacVerification] = useState<any>(null);
  const [cacVerifying, setCacVerifying] = useState(false);
  const [tin, setTin] = useState('');
  const [years, setYears] = useState('');

  // Contact
  const [contactName, setContactName] = useState('');
  const [contactRole, setContactRole] = useState('Owner');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [state, setState] = useState('Lagos');
  const [address, setAddress] = useState('');
  const [warehouseLga, setWarehouseLga] = useState('');
  const [lat, setLat] = useState<number | null>(null);
  const [lon, setLon] = useState<number | null>(null);
  const [locBusy, setLocBusy] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [sitePhotos, setSitePhotos] = useState<string[]>([]);
  const [siteVideo, setSiteVideo] = useState<string | null>(null);

  // Documents — new uploads
  const [docs, setDocs] = useState<Record<string, string | null>>({});
  // Existing documents (in edit mode)
  const [existingDocs, setExistingDocs] = useState<Record<string, { url: string; path: string; ext: string }>>({});

  // Bank + capacity
  const [bankName, setBankName] = useState('');
  const [acctNum, setAcctNum] = useState('');
  const [acctName, setAcctName] = useState('');
  const [capacity, setCapacity] = useState('');
  const [facilityCount, setFacilityCount] = useState('1');
  const [unitTypes, setUnitTypes] = useState<string[]>([]);
  const [coldStorageAvailable, setColdStorageAvailable] = useState(false);
  const [refrigerationCapacity, setRefrigerationCapacity] = useState('');
  const [loadingFacilities, setLoadingFacilities] = useState('');
  const [securityArrangements, setSecurityArrangements] = useState('');

  // Refs
  const [ref1Name, setRef1Name] = useState('');
  const [ref1Phone, setRef1Phone] = useState('');
  const [ref2Name, setRef2Name] = useState('');
  const [ref2Phone, setRef2Phone] = useState('');

  // Agreement
  const [agreed, setAgreed] = useState(false);
  const [signature, setSignature] = useState('');
  const [showAgreement, setShowAgreement] = useState(false);

  // ---- load existing ----
  useFocusEffect(
    useCallback(() => {
      (async () => {
        if (!user) return;
        setChecking(true);
        const { data } = await supabase
          .from('warehouse_companies')
          .select('*')
          .eq('owner_id', user.id)
          .maybeSingle();
        setExisting(data);
        setChecking(false);
      })();
    }, [user]),
  );

  // ---- enter edit mode + pre-fill ----
  useEffect(() => {
    if (!existing) { setEditMode(false); return; }
    const editable =
      existing.verification_status === 'needs_info' ||
      (existing.verification_status === 'rejected' && !!existing.allow_resubmit);
    setEditMode(editable);
    if (!editable) return;

    setName(existing.company_name || '');
    setCac(existing.cac_registration || '');
    setTin(existing.tin || '');
    setYears(existing.years_in_business != null ? String(existing.years_in_business) : '');
    setContactName(existing.contact_person || '');
    setContactRole(existing.contact_role || 'Owner');
    setContactPhone(existing.contact_phone || '');
    setContactEmail(existing.contact_email || '');
    setState(existing.state || 'Lagos');
    setAddress(existing.address || '');
    setWarehouseLga(existing.warehouse_lga || '');
    setLat(existing.head_office_lat ?? null);
    setLon(existing.head_office_lon ?? null);
    setGpsAccuracy(existing.site_location_accuracy_m ?? null);
    setSitePhotos(Array.isArray(existing.facility_photos) ? existing.facility_photos.map((x: any) => x.path).filter(Boolean).map((p: string) => 'stored:' + p) : []);
    setSiteVideo(existing.site_video_path ? 'stored:' + existing.site_video_path : null);
    setBankName(existing.bank_name || '');
    setAcctNum(existing.bank_account_number || '');
    setAcctName(existing.bank_account_name || '');
    setCapacity(existing.total_capacity_tonnes != null ? String(existing.total_capacity_tonnes) : '');
    setFacilityCount(existing.facility_count != null ? String(existing.facility_count) : '1');
    setUnitTypes(Array.isArray(existing.unit_types) ? existing.unit_types : []);
    setColdStorageAvailable(existing.cold_storage_available === true);
    setRefrigerationCapacity(existing.refrigeration_capacity_tonnes != null ? String(existing.refrigeration_capacity_tonnes) : '');
    setLoadingFacilities(existing.loading_facilities?.description || '');
    setSecurityArrangements(existing.security_arrangements?.description || '');
    setRef1Name(existing.reference_1?.name || '');
    setRef1Phone(existing.reference_1?.phone || '');
    setRef2Name(existing.reference_2?.name || '');
    setRef2Phone(existing.reference_2?.phone || '');
    setSignature(existing.agreement_signature || '');
    setAgreed(!!existing.agreement_signed_at);

    // Load signed URLs for existing documents
    const raw = Array.isArray(existing.verification_documents) ? existing.verification_documents : [];
    if (raw.length > 0) {
      Promise.all(
        raw.map(async (d: any) => {
          const { data } = await supabase.storage.from('warehouse-docs').createSignedUrl(d.path, 60 * 60 * 24);
          const ext = (d.path || '').split('.').pop()?.toLowerCase() || 'jpg';
          return [d.slot, { url: data?.signedUrl || '', path: d.path, ext }] as const;
        }),
      ).then(pairs => setExistingDocs(Object.fromEntries(pairs.filter(([, v]) => v.url))));
    }
  }, [existing]);

  // ---- flagged helpers ----
  const flagged = useMemo(
    () => new Set<string>(Array.isArray(existing?.needs_info_fields) ? existing.needs_info_fields : []),
    [existing],
  );
  const isFlagged = (k: string) => editMode && flagged.has(k);
  const docFlagged = (slotKey: string) => editMode && flagged.has(`doc_${slotKey}`);
  const requestedCorrections = useMemo(
    () => (Array.isArray(existing?.needs_info_fields) ? existing.needs_info_fields : [])
      .map((key: string) => ({ key, label: FLAG_LABELS[key] || key.replace(/_/g, ' ') })),
    [existing],
  );

  // ---- validation ----
  const validateStep = (): string | null => {
    if (step === 1) {
      if (!name.trim()) return 'Company name required';
      if (!cac.trim()) return 'CAC registration required';
      if (!editMode && !cacVerification?.verified) return 'Verify your CAC registration before continuing';
      if (!tin.trim()) return 'TIN required';
    }
    if (step === 2) {
      if (!contactName.trim()) return 'Contact person required';
      if (!contactPhone.trim() || contactPhone.replace(/\D/g, '').length < 10)
        return 'Valid Nigerian phone required';
      if (!contactEmail.trim() || !contactEmail.includes('@')) return 'Valid email required';
      if (!state) return 'State required';
      if (!address.trim()) return 'Address required';
      if (!warehouseLga.trim()) return 'Warehouse LGA required';
      if (lat == null || lon == null) return 'Capture GPS while physically at the registered company address';
      if (gpsAccuracy == null || gpsAccuracy > 50) return 'GPS accuracy must be 50 metres or better. Capture again at the company site.';
    }
    if (step === 3) {
      if (sitePhotos.length < 15) return 'Capture at least 15 warehouse photos (' + sitePhotos.length + '/15).';
      if (!siteVideo) return 'Capture a warehouse walkthrough video (maximum 60 seconds).';
      // For each required slot, must have either new upload OR existing doc
      for (const slot of DOC_SLOTS) {
        if (!slot.required) continue;
        const hasNew = !!docs[slot.key];
        const hasExisting = !!existingDocs[slot.key];
        if (!hasNew && !hasExisting) return `${slot.label} upload required`;
      }
    }
    if (step === 4) {
      if (!bankName.trim()) return 'Bank name required';
      if (acctNum.replace(/\D/g, '').length !== 10) return 'Valid 10-digit account number required';
      if (!acctName.trim()) return 'Account name required';
      if (!capacity || Number(capacity) <= 0) return 'Capacity required';
      if (coldStorageAvailable && (!refrigerationCapacity.trim() || Number(refrigerationCapacity) <= 0)) return 'Enter the cold-storage refrigeration capacity in tonnes';
      if (!agreed) return 'You must accept the Warehouse Partner Agreement';
      if (!signature.trim()) return 'Type your full name as signature';
    }
    return null;
  };

  const next = () => {
    const err = validateStep();
    if (err) { Alert.alert('Missing', err); return; }
    setStep((step + 1) as Step);
  };

  const back = () => {
    if (step === 1) { router.back(); return; }
    setStep((step - 1) as Step);
  };

  const verifyCac = async () => {
    if (!cac.trim()) { Alert.alert('CAC required', 'Enter your CAC RC number first.'); return; }
    setCacVerifying(true); setCacVerification(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error('Session expired. Sign in again.');
      const response = await fetch(`${GAIA_API_BASE}/kyb/cac/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ registration_number: cac.trim(), registration_type: 'RC' }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.detail || 'CAC verification unavailable');
      if (!result?.verified || !result?.company) { setCacVerification({ verified: false }); throw new Error('No matching CAC record found. Check your RC number.'); }
      setCacVerification(result);
      setName(String(result.company.registered_name || name));
      Alert.alert('CAC verified', `${result.company.registered_name}\nStatus: ${result.company.registry_status || 'Returned'}`);
    } catch (e: any) { Alert.alert('CAC verification', e.message || 'Verification failed'); }
    finally { setCacVerifying(false); }
  };

  const captureLocation = async () => {
    setLocBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert('Permission denied', 'Location permission required');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setLat(pos.coords.latitude);
      setLon(pos.coords.longitude);
      setGpsAccuracy(pos.coords.accuracy ?? null);
      Alert.alert('Location captured', `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}\nAccuracy: ${Math.round(pos.coords.accuracy ?? 999)}m`);
    } catch (e: any) {
      Alert.alert('Location failed', e.message);
    } finally {
      setLocBusy(false);
    }
  };

  const captureWarehousePhoto = async () => {
    if (sitePhotos.length >= 30) { Alert.alert('Photo limit', 'Maximum 30 site photos.'); return; }
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) { Alert.alert('Camera permission required'); return; }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.82 });
    if (!result.canceled && result.assets[0]?.uri) setSitePhotos(items => [...items, result.assets[0].uri]);
  };

  const captureWarehouseVideo = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) { Alert.alert('Camera permission required'); return; }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Videos, videoMaxDuration: 60, quality: 0.7 });
    if (!result.canceled && result.assets[0]?.uri) setSiteVideo(result.assets[0].uri);
  };

  const pickDoc = async (key: DocKey) => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      quality: 0.7,
    });
    if (r.canceled) return;
    setDocs(d => ({ ...d, [key]: r.assets[0].uri }));
  };

  const uploadDoc = async (key: string, uri: string): Promise<string> => {
    const resp = await fetch(uri);
    const blob = await resp.blob();
    const ext = uri.split('.').pop()?.split('?')[0] || (key.includes('video') ? 'mp4' : 'jpg');
    const path = `${user!.id}/${key}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from('warehouse-docs')
      .upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: true });
    if (error) throw error;
    return path;
  };

  const submit = async () => {
    const err = validateStep();
    if (err) { Alert.alert('Missing', err); return; }
    setBusy(true);
    try {
      // Build merged documents list — new uploads uploaded, unchanged existing reused
      const docPaths: { slot: string; path: string }[] = [];
      const facilityPhotoPaths: any[] = [];
      for (let i = 0; i < sitePhotos.length; i++) {
        const uri = sitePhotos[i];
        const path = uri.startsWith('stored:') ? uri.slice(7) : await uploadDoc('warehouse-site-photo', uri);
        facilityPhotoPaths.push({ path, captured_at: new Date().toISOString(), latitude: lat, longitude: lon, capture_method: uri.startsWith('stored:') ? 'previously_submitted' : 'in_app_camera' });
      }
      const videoPath = siteVideo ? (siteVideo.startsWith('stored:') ? siteVideo.slice(7) : await uploadDoc('warehouse-site-video', siteVideo)) : null;
      for (const slot of DOC_SLOTS) {
        if (docs[slot.key]) {
          const path = await uploadDoc(slot.key, docs[slot.key]!);
          docPaths.push({ slot: slot.key, path });
        } else if (existingDocs[slot.key]) {
          docPaths.push({ slot: slot.key, path: existingDocs[slot.key].path });
        }
      }

      const ref1 = ref1Name && ref1Phone ? { name: ref1Name, phone: ref1Phone } : null;
      const ref2 = ref2Name && ref2Phone ? { name: ref2Name, phone: ref2Phone } : null;

      if (editMode && existing) {
        // --- RESUBMIT ---
        const { error } = await supabase.rpc('resubmit_warehouse_application', {
          p_company_id: existing.id,
          p_company_name: name.trim(),
          p_cac_registration: cac.trim().toUpperCase(),
          p_tin: tin.trim(),
          p_contact_person: contactName.trim(),
          p_contact_phone: contactPhone.trim(),
          p_contact_email: contactEmail.trim().toLowerCase(),
          p_contact_role: contactRole,
          p_state: state,
          p_address: address.trim(),
          p_years_in_business: parseInt(years) || 0,
          p_head_office_lat: lat,
          p_head_office_lon: lon,
          p_bank_name: bankName.trim(),
          p_bank_account_number: acctNum.replace(/\D/g, ''),
          p_bank_account_name: acctName.trim(),
          p_total_capacity_tonnes: Number(capacity),
          p_facility_count: parseInt(facilityCount) || 1,
          p_unit_types: unitTypes,
          p_documents: docPaths as any,
          p_reference_1: ref1,
          p_reference_2: ref2,
        });
        if (error) throw error;
        const { error: evidenceError } = await supabase.from('warehouse_companies').update({ facility_photos: facilityPhotoPaths, site_video_path: videoPath, site_location_accuracy_m: gpsAccuracy, site_location_captured_at: new Date().toISOString(), warehouse_lga: warehouseLga.trim(), cold_storage_available: coldStorageAvailable, refrigeration_capacity_tonnes: refrigerationCapacity ? Number(refrigerationCapacity) : null, loading_facilities: { description: loadingFacilities.trim() }, security_arrangements: { description: securityArrangements.trim() } }).eq('id', existing.id);
        if (evidenceError) throw evidenceError;
        Alert.alert(
          'Resubmitted',
          'Your updated application is back in the review queue. Admin will re-review within 1-3 business days.',
          [{ text: 'OK', onPress: () => router.back() }],
        );
      } else {
        // --- FRESH ---
        const { error } = await supabase.rpc('register_warehouse_company', {
          p_company_name: name.trim(),
          p_cac_registration: cac.trim().toUpperCase(),
          p_tin: tin.trim(),
          p_contact_person: contactName.trim(),
          p_contact_phone: contactPhone.trim(),
          p_contact_email: contactEmail.trim().toLowerCase(),
          p_state: state,
          p_address: address.trim(),
          p_years_in_business: parseInt(years) || 0,
          p_documents: docPaths,
          p_photos: [],
        });
        if (error) throw error;

        const { error: updErr } = await supabase
          .from('warehouse_companies')
          .update({
            head_office_lat: lat,
            head_office_lon: lon,
            bank_name: bankName.trim(),
            bank_account_number: acctNum.replace(/\D/g, ''),
            bank_account_name: acctName.trim(),
            total_capacity_tonnes: Number(capacity),
            facility_count: parseInt(facilityCount) || 1,
            unit_types: unitTypes,
            verification_documents: docPaths,
            facility_photos: facilityPhotoPaths,
            site_video_path: videoPath,
            warehouse_lga: warehouseLga.trim(),
            cold_storage_available: coldStorageAvailable,
            refrigeration_capacity_tonnes: refrigerationCapacity ? Number(refrigerationCapacity) : null,
            loading_facilities: { description: loadingFacilities.trim() },
            security_arrangements: { description: securityArrangements.trim() },
            site_location_accuracy_m: gpsAccuracy,
            site_location_captured_at: new Date().toISOString(),
            cac_verified_name: cacVerification?.company?.registered_name || null,
            cac_verified_at: cacVerification?.verified ? new Date().toISOString() : null,
            contact_role: contactRole,
            reference_1: ref1,
            reference_2: ref2,
            agreement_signed_at: new Date().toISOString(),
            agreement_version: WAREHOUSE_AGREEMENT.version,
            agreement_signature: signature.trim(),
          })
          .eq('owner_id', user!.id);
        if (updErr) throw updErr;

        const { data: savedCompany, error: companyLookupError } = await supabase.from('warehouse_companies').select('id').eq('owner_id', user!.id).single();
        if (companyLookupError || !savedCompany?.id) throw new Error('Application saved but its payment record could not be located. Contact support before retrying.');
        const { data: payment, error: paymentError } = await supabase.functions.invoke('charge-registration-fee', { body: { company_id: savedCompany.id } });
        if (paymentError || !payment?.ok || !payment?.authorization_url) {
          Alert.alert('Application saved — payment required', payment?.error || paymentError?.message || 'Payment could not be started. Return to application status to retry.', [{ text: 'OK', onPress: () => router.back() }]);
          return;
        }
        const checkout = await WebBrowser.openAuthSessionAsync(payment.authorization_url, 'gaia://warehouse-pay-fee');
        Alert.alert('Application submitted', checkout.type === 'success' ? 'Payment submitted for confirmation. Your application awaits admin review.' : 'Your application is saved. Complete the ₦20,000 application payment to enter the review queue.', [{ text: 'OK', onPress: () => router.back() }]);
      }
    } catch (e: any) {
      Alert.alert('Submission failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  // ---- states ----
  if (checking) {
    return <View style={styles.center}><ActivityIndicator color={palette.neon} /></View>;
  }

  if (existing && !editMode) {
    const st = existing.verification_status;
    const paid = !!existing.registration_fee_paid_at;
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
          <Text style={styles.title}>Company Status</Text>

          <View style={styles.statusCard}>
            <Text style={styles.companyName}>{existing.company_name}</Text>
            <Text style={styles.cacText}>CAC: {existing.cac_registration}</Text>

            <View style={[styles.badge, { borderColor: st === 'approved' ? palette.neon : st === 'pending' ? '#ffb300' : '#ff3b5c' }]}>
              <Text style={[styles.badgeText, { color: st === 'approved' ? palette.neon : st === 'pending' ? '#ffb300' : '#ff3b5c' }]}>
                {String(st).replace('_',' ').toUpperCase()}
              </Text>
            </View>

            {st === 'pending' && <><Text style={styles.hint}>{paid ? 'Payment received. Your application is awaiting admin review.' : 'Application received. Pay the ₦20,000 application fee to enter the review queue.'}</Text>{!paid && <Pressable onPress={() => router.push(`/warehouse-pay-fee?company_id=${existing.id}` as any)} style={styles.cta}><Text style={styles.ctaText}>PAY ₦20,000 APPLICATION FEE</Text></Pressable>}</>}
            {st === 'rejected' && !existing.allow_resubmit && (
              <>
                <Text style={styles.hint}>❌ {existing.rejection_reason || 'Application rejected.'}</Text>
                <Text style={styles.hint}>This application is closed. Contact support if you believe this is an error.</Text>
              </>
            )}
            {st === 'approved' && !paid && (
              <>
                <Text style={styles.hint}>
                  ✅ Approved! Pay ₦20,000 registration fee to activate your account.
                </Text>
                <Pressable
                  onPress={() => router.push(`/warehouse-pay-fee?company_id=${existing.id}` as any)}
                  style={styles.cta}
                >
                  <Text style={styles.ctaText}>PAY ₦20,000 REGISTRATION FEE</Text>
                </Pressable>
              </>
            )}
            {st === 'approved' && paid && (
              <>
                <Text style={styles.hint}>🎉 Fully activated. Add your first unit (30 days free).</Text>
                <Pressable onPress={() => router.push('/warehouse-dashboard' as any)} style={styles.cta}>
                  <Text style={styles.ctaText}>GO TO DASHBOARD</Text>
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      </View>
    );
  }

  // ---- wizard (fresh OR edit mode) ----
  const flagList = Array.from(flagged).filter(k => FLAG_LABELS[k]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={back}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>{editMode ? 'Update Application' : 'Register Warehouse'}</Text>
        <View style={styles.progress}>
          {[1,2,3,4].map(s => (
            <View key={s} style={[styles.progressDot, step >= s && styles.progressDotActive]} />
          ))}
        </View>
        <Text style={styles.stepLabel}>Step {step} of 4</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {editMode && existing ? (
          <View style={styles.editBanner}>
            <Text style={styles.editBannerTitle}>
              {existing.verification_status === 'needs_info' ? '📝 INFO NEEDED' : '📝 UPDATE REQUIRED'}
            </Text>
            {existing.rejection_reason ? (
              <Text style={styles.editBannerReason}>"{existing.rejection_reason}"</Text>
            ) : null}
            {flagList.length > 0 ? (
              <>
                <Text style={styles.editBannerSub}>Fix these fields:</Text>
                {flagList.map(k => (
                  <Text key={k} style={styles.editBannerItem}>• {FLAG_LABELS[k]}</Text>
                ))}
              </>
            ) : (
              <Text style={styles.editBannerSub}>Update anything that needs correcting and resubmit.</Text>
            )}
          </View>
        ) : null}

        {step === 1 && (
          <>
            <Text style={styles.sectionLabel}>COMPANY IDENTITY</Text>
            <Text style={styles.label}>COMPANY NAME *</Text>
            <TextInput value={name} onChangeText={setName} editable={!cacVerification?.verified} style={[styles.input, isFlagged('company_name') && styles.inputFlagged]} placeholder="Must match CAC exactly" placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>CAC REGISTRATION NUMBER *</Text>
            <TextInput value={cac} onChangeText={(value) => { setCac(value); setCacVerification(null); }} style={[styles.input, isFlagged('cac_registration') && styles.inputFlagged]} placeholder="RC-1234567" placeholderTextColor={palette.textDim} autoCapitalize="characters" />
            <Text style={styles.label}>TIN *</Text>
            <TextInput value={tin} onChangeText={setTin} style={[styles.input, isFlagged('tin') && styles.inputFlagged]} placeholderTextColor={palette.textDim} />
            <Pressable onPress={verifyCac} disabled={cacVerifying || !cac.trim()} style={[styles.locBtn, { marginTop: 14, opacity: cacVerifying || !cac.trim() ? 0.55 : 1 }]}>{cacVerifying ? <ActivityIndicator color={palette.neon} /> : <Text style={styles.locBtnText}>VERIFY CAC AGAINST REGISTRY</Text>}</Pressable>
            {cacVerification?.verified && <Text style={[styles.docStatus, { color: palette.neon, marginTop: 8 }]}>✓ {cacVerification.company.registered_name} · {cacVerification.company.registry_status}</Text>}
            {cacVerification && !cacVerification.verified && <Text style={[styles.docStatus, { color: '#ff3b5c', marginTop: 8 }]}>CAC record not found.</Text>}
            <Text style={styles.label}>YEARS IN BUSINESS</Text>
            <TextInput value={years} onChangeText={setYears} keyboardType="number-pad" style={styles.input} placeholderTextColor={palette.textDim} placeholder="e.g. 5" />
          </>
        )}

        {step === 2 && (
          <>
            <Text style={styles.sectionLabel}>CONTACT PERSON</Text>
            <Text style={styles.label}>FULL NAME *</Text>
            <TextInput value={contactName} onChangeText={setContactName} style={[styles.input, isFlagged('contact_person') && styles.inputFlagged]} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>ROLE</Text>
            <View style={styles.row}>
              {['Owner', 'Director', 'Manager'].map(r => (
                <Pressable key={r} onPress={() => setContactRole(r)} style={[styles.chip, contactRole === r && styles.chipActive]}>
                  <Text style={[styles.chipText, contactRole === r && { color: '#000' }]}>{r}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>PHONE *</Text>
            <TextInput value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" style={[styles.input, isFlagged('contact_phone') && styles.inputFlagged]} placeholder="080..." placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>EMAIL *</Text>
            <TextInput value={contactEmail} onChangeText={setContactEmail} autoCapitalize="none" keyboardType="email-address" style={[styles.input, isFlagged('contact_email') && styles.inputFlagged]} placeholderTextColor={palette.textDim} />

            <Text style={styles.sectionLabel}>HEAD OFFICE</Text>
            <Text style={styles.label}>STATE *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
              {NIGERIAN_STATES.map(s => (
                <Pressable key={s} onPress={() => setState(s)} style={[styles.chip, state === s && styles.chipActive]}>
                  <Text style={[styles.chipText, state === s && { color: '#000' }]}>{s}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Text style={styles.label}>WAREHOUSE LGA *</Text>
            <TextInput value={warehouseLga} onChangeText={setWarehouseLga} style={[styles.input, isFlagged('warehouse_lga') && styles.inputFlagged]} placeholder="Local Government Area" placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>PHYSICAL WAREHOUSE ADDRESS *</Text>
            <TextInput value={address} onChangeText={setAddress} multiline style={[styles.input, { minHeight: 70 }, isFlagged('address') && styles.inputFlagged]} placeholderTextColor={palette.textDim} />

            <Text style={styles.label}>GPS PIN *</Text>
            <Pressable onPress={captureLocation} disabled={locBusy} style={[styles.locBtn, isFlagged('gps') && styles.locBtnFlagged]}>
              {locBusy ? <ActivityIndicator color={palette.neon} /> :
                <Text style={styles.locBtnText}>
                  {lat != null ? `📍 ${lat.toFixed(5)}, ${lon?.toFixed(5)}` : '📍 TAP TO PIN MY LOCATION'}
                </Text>}
            </Pressable>
            {lat != null && lon != null ? (
              <View style={{ height: 190, borderRadius: 12, overflow: 'hidden', marginTop: 12 }}>
                <MapView style={{ flex: 1 }} initialRegion={{ latitude: lat, longitude: lon, latitudeDelta: 0.004, longitudeDelta: 0.004 }}>
                  <Marker coordinate={{ latitude: lat, longitude: lon }} title="Registered company address" />
                </MapView>
              </View>
            ) : null}
            <Text style={styles.metaSmall}>GPS horizontal accuracy: {gpsAccuracy == null ? 'not captured' : '±' + Math.round(gpsAccuracy) + ' metres'}. Capture this pin while physically present at the company site. A map pin alone does not prove occupancy; admin review and possible physical inspection remain mandatory.</Text>
          </>
        )}

        {step === 3 && (
          <>
            <Text style={styles.sectionLabel}>REQUIRED DOCUMENTS</Text>
            {editMode && requestedCorrections.length > 0 ? (
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.editBannerSub}>The review team requested corrections to these exact fields. Update each highlighted field or replace the named document before resubmitting:</Text>
                {requestedCorrections.map((item: {key:string;label:string}) => (
                  <Text key={item.key} style={styles.editBannerItem}>• {item.label}</Text>
                ))}
              </View>
            ) : null}
            {DOC_SLOTS.map(slot => {
              const newUri = docs[slot.key];
              const existingDoc = existingDocs[slot.key];
              const isBad = docFlagged(slot.key);
              const hasAny = !!newUri || !!existingDoc;
              const statusLabel = newUri ? '✓ New upload' : existingDoc ? '✓ Uploaded' : 'Not uploaded';
              const statusColor = isBad ? '#ff3b5c' : hasAny ? palette.neon : palette.textMuted;

              return (
                <View key={slot.key} style={[styles.docRow, isBad && { borderColor: '#ff3b5c' }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.docLabel}>{slot.label}{slot.required ? ' *' : ''}</Text>
                    <Text style={[styles.docStatus, { color: statusColor }]}>{statusLabel}{isBad ? ' — needs replacement' : ''}</Text>
                  </View>
                  {newUri ? (
                    <Image source={{ uri: newUri }} style={styles.thumb} />
                  ) : existingDoc && existingDoc.ext !== 'pdf' ? (
                    <Image source={{ uri: existingDoc.url }} style={styles.thumb} />
                  ) : existingDoc ? (
                    <Text style={{ fontSize: 24 }}>📄</Text>
                  ) : null}
                  <Pressable onPress={() => pickDoc(slot.key)} style={styles.docBtn}>
                    <Text style={styles.docBtnText}>{newUri ? 'CHANGE' : hasAny ? 'REPLACE' : 'UPLOAD'}</Text>
                  </Pressable>
                </View>
              );
            })}
            <Text style={styles.sectionLabel}>ON-SITE WAREHOUSE EVIDENCE — REQUIRED</Text>
            <Text style={styles.metaSmall}>Capture at least 15 current photos with the camera at the registered site. Include frontage and signage, access road, loading bay, storage zones, floors, roof, ventilation, security, equipment and cold-room systems where applicable. Gallery uploads are not accepted as site evidence.</Text>
            <Pressable onPress={captureWarehousePhoto} style={styles.locBtn}><Text style={styles.locBtnText}>📷 CAPTURE SITE PHOTO ({sitePhotos.length}/15)</Text></Pressable>
            <View style={styles.row}>{sitePhotos.slice(-6).map((uri, index) => uri.startsWith('stored:') ? <Text key={index} style={styles.docStatus}>Previously submitted photo</Text> : <Image key={index} source={{ uri }} style={styles.thumb} />)}</View>
            <Text style={styles.docStatus}>{sitePhotos.length >= 15 ? '✓ Minimum photo count met' : (15 - sitePhotos.length) + ' more photos required'}</Text>
            <Pressable onPress={captureWarehouseVideo} style={[styles.locBtn, { marginTop: 12 }]}><Text style={styles.locBtnText}>{siteVideo ? '✓ RECAPTURE WALKTHROUGH VIDEO' : '🎥 RECORD WAREHOUSE WALKTHROUGH (≤60s)'}</Text></Pressable>
            <Text style={styles.docStatus}>{siteVideo ? 'Video attached' : 'Video required'}</Text>
          </>
        )}

        {step === 4 && (
          <>
            <Text style={styles.sectionLabel}>PAYOUT BANK ACCOUNT</Text>
            <Text style={styles.label}>BANK NAME *</Text>
            <TextInput value={bankName} onChangeText={setBankName} style={[styles.input, isFlagged('bank_name') && styles.inputFlagged]} placeholder="e.g. Access Bank" placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>ACCOUNT NUMBER * (10 digits)</Text>
            <TextInput value={acctNum} onChangeText={setAcctNum} keyboardType="number-pad" maxLength={10} style={[styles.input, isFlagged('bank_account_number') && styles.inputFlagged]} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>ACCOUNT NAME *</Text>
            <TextInput value={acctName} onChangeText={setAcctName} style={[styles.input, isFlagged('bank_account_name') && styles.inputFlagged]} placeholderTextColor={palette.textDim} />

            <Text style={styles.sectionLabel}>CAPACITY</Text>
            <Text style={styles.label}>TOTAL CAPACITY (TONNES) *</Text>
            <TextInput value={capacity} onChangeText={setCapacity} keyboardType="numeric" style={[styles.input, isFlagged('total_capacity_tonnes') && styles.inputFlagged]} placeholderTextColor={palette.textDim} />
            <Text style={styles.label}>NUMBER OF FACILITIES</Text>
            <TextInput value={facilityCount} onChangeText={setFacilityCount} keyboardType="number-pad" style={[styles.input, isFlagged('facility_count') && styles.inputFlagged]} placeholderTextColor={palette.textDim} />

            <Text style={styles.label}>COLD STORAGE AVAILABLE?</Text>
            <Pressable onPress={() => setColdStorageAvailable(v => !v)} style={[styles.chip, coldStorageAvailable && styles.chipActive, isFlagged('cold_storage_available') && styles.inputFlagged]}><Text style={[styles.chipText,coldStorageAvailable&&{color:'#000'}]}>{coldStorageAvailable?'YES — COLD STORAGE':'NO COLD STORAGE'}</Text></Pressable>
            {coldStorageAvailable ? <><Text style={styles.label}>REFRIGERATION CAPACITY (TONNES)</Text><TextInput value={refrigerationCapacity} onChangeText={setRefrigerationCapacity} keyboardType="decimal-pad" style={[styles.input, isFlagged('refrigeration_capacity_tonnes') && styles.inputFlagged]} placeholder="Refrigeration capacity" placeholderTextColor={palette.textDim}/></> : null}
            <Text style={styles.label}>LOADING / UNLOADING FACILITIES</Text>
            <TextInput value={loadingFacilities} onChangeText={setLoadingFacilities} style={[styles.input, isFlagged('loading_facilities') && styles.inputFlagged]} placeholder="Loading bays, forklifts, ramps, weighing bridge…" placeholderTextColor={palette.textDim}/>
            <Text style={styles.label}>SECURITY ARRANGEMENTS</Text>
            <TextInput value={securityArrangements} onChangeText={setSecurityArrangements} style={[styles.input, isFlagged('security_arrangements') && styles.inputFlagged]} placeholder="Guards, CCTV, access control, perimeter fence…" placeholderTextColor={palette.textDim}/>
            <Text style={styles.label}>UNIT TYPES</Text>
            <View style={styles.row}>
              {['cold', 'dry', 'humidity', 'fumigation'].map(t => {
                const active = unitTypes.includes(t);
                return (
                  <Pressable key={t} onPress={() => setUnitTypes(u => active ? u.filter(x => x !== t) : [...u, t])} style={[styles.chip, active && styles.chipActive]}>
                    <Text style={[styles.chipText, active && { color: '#000' }]}>{t.toUpperCase()}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>REFERENCES (OPTIONAL)</Text>
            <TextInput value={ref1Name} onChangeText={setRef1Name} placeholder="Reference 1 — name" style={[styles.input, isFlagged('references') && styles.inputFlagged, { marginBottom: 8 }]} placeholderTextColor={palette.textDim} />
            <TextInput value={ref1Phone} onChangeText={setRef1Phone} placeholder="Reference 1 — phone" keyboardType="phone-pad" style={[styles.input, isFlagged('references') && styles.inputFlagged, { marginBottom: 8 }]} placeholderTextColor={palette.textDim} />
            <TextInput value={ref2Name} onChangeText={setRef2Name} placeholder="Reference 2 — name" style={styles.input} placeholderTextColor={palette.textDim} />
            <TextInput value={ref2Phone} onChangeText={setRef2Phone} placeholder="Reference 2 — phone" keyboardType="phone-pad" style={[styles.input, { marginTop: 8 }]} placeholderTextColor={palette.textDim} />

            {!editMode ? (
              <>
                <Text style={styles.sectionLabel}>AGREEMENT</Text>
                <Pressable onPress={() => setAgreed(a => !a)} style={styles.checkRow}>
                  <View style={[styles.checkbox, agreed && styles.checkboxActive]}>
                    {agreed ? <Text style={styles.checkMark}>✓</Text> : null}
                  </View>
                  <Text style={styles.checkLabel}>
                    I have read and accept the{' '}
                    <Text style={styles.link} onPress={() => setShowAgreement(true)}>Warehouse Partner Agreement</Text>
                    {' '}and{' '}
                    <Text style={styles.link} onPress={() => router.push('/legal/terms' as any)}>Terms of Service</Text>.
                  </Text>
                </Pressable>
                <Text style={styles.label}>E-SIGNATURE — TYPE FULL NAME *</Text>
                <TextInput value={signature} onChangeText={setSignature} style={styles.input} placeholder="Type your full legal name" placeholderTextColor={palette.textDim} />
              </>
            ) : (
              <Text style={styles.metaSmall}>
                Your original agreement remains in effect. Resubmitting does not revoke it.
              </Text>
            )}
          </>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      <View style={styles.footer}>
        {step < 4 ? (
          <Pressable onPress={next} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>CONTINUE</Text>
          </Pressable>
        ) : (
          <Pressable onPress={submit} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.5 }]}>
            {busy
              ? <ActivityIndicator color="#000" />
              : <Text style={styles.primaryBtnText}>{editMode ? 'RESUBMIT APPLICATION' : 'SUBMIT APPLICATION'}</Text>}
          </Pressable>
        )}
      </View>

      <Modal visible={showAgreement} animationType="slide">
        <View style={styles.container}>
          <View style={styles.header}>
            <Pressable onPress={() => setShowAgreement(false)}><Text style={styles.back}>CLOSE</Text></Pressable>
            <Text style={styles.title}>Warehouse Agreement</Text>
          </View>
          <ScrollView contentContainerStyle={styles.scroll}>
            <Text style={styles.agreementText}>{WAREHOUSE_AGREEMENT.body}</Text>
            <View style={{ height: 60 }} />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 16 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  progress: { flexDirection: 'row', gap: 6, marginTop: 16 },
  progressDot: { flex: 1, height: 4, borderRadius: 2, backgroundColor: p.border },
  progressDotActive: { backgroundColor: p.neon },
  stepLabel: { fontSize: 11, color: p.textMuted, marginTop: 8 },
  scroll: { padding: 20, paddingBottom: 120 },
  editBanner: { backgroundColor: 'rgba(59,130,246,0.12)', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#3b82f6', marginBottom: 20 },
  editBannerTitle: { fontSize: 12, fontWeight: '900', color: '#3b82f6', letterSpacing: 1.5, marginBottom: 6 },
  editBannerReason: { fontSize: 12, color: p.text, fontStyle: 'italic', marginBottom: 8, lineHeight: 18 },
  editBannerSub: { fontSize: 11, color: p.text, fontWeight: '700', marginTop: 4 },
  editBannerItem: { fontSize: 11, color: '#3b82f6', marginTop: 3, fontWeight: '700' },
  sectionLabel: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 24, marginBottom: 8 },
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, marginTop: 14, marginBottom: 6, letterSpacing: 1 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 15 },
  inputFlagged: { borderColor: '#ff3b5c', borderWidth: 2 },
  row: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chipActive: { borderColor: p.neon, backgroundColor: p.neon },
  chipText: { fontSize: 11, fontWeight: '700', color: p.textDim },
  locBtn: { padding: 16, borderRadius: 12, backgroundColor: 'rgba(0,255,136,0.1)', borderWidth: 1, borderColor: p.neon, alignItems: 'center', marginTop: 6 },
  locBtnFlagged: { borderColor: '#ff3b5c', borderWidth: 2 },
  locBtnText: { color: p.neon, fontWeight: '800', fontSize: 12, letterSpacing: 1 },
  docRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: p.surface, borderRadius: 12, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  docLabel: { fontSize: 13, color: p.text, fontWeight: '700' },
  docStatus: { fontSize: 11, marginTop: 2, fontWeight: '700' },
  thumb: { width: 40, height: 40, borderRadius: 6 },
  docBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: p.neon },
  docBtnText: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 8 },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: p.border, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  checkboxActive: { borderColor: p.neon, backgroundColor: p.neon },
  checkMark: { color: '#000', fontSize: 16, fontWeight: '900' },
  checkLabel: { flex: 1, fontSize: 13, color: p.text, lineHeight: 20 },
  link: { color: p.neon, textDecorationLine: 'underline' },
  metaSmall: { fontSize: 11, color: p.textMuted, marginTop: 16, lineHeight: 16 },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 20, paddingBottom: 30, backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border },
  primaryBtn: { backgroundColor: p.neon, padding: 18, borderRadius: 14, alignItems: 'center' },
  primaryBtnText: { fontSize: 14, fontWeight: '900', color: '#000', letterSpacing: 1 },
  statusCard: { backgroundColor: p.surface, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: p.border, marginTop: 20 },
  companyName: { fontSize: 22, fontWeight: '900', color: p.text },
  cacText: { fontSize: 12, color: p.textMuted, marginTop: 4, fontFamily: 'monospace' },
  badge: { alignSelf: 'flex-start', borderWidth: 1.5, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, marginTop: 12 },
  badgeText: { fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  hint: { fontSize: 13, color: p.text, marginTop: 16, lineHeight: 20 },
  cta: { padding: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center', marginTop: 16 },
  ctaText: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  agreementText: { fontSize: 12, color: p.text, lineHeight: 19 },
});
