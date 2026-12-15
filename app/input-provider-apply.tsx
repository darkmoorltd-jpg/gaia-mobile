import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  Alert, ActivityIndicator, KeyboardAvoidingView, Platform, Image, Linking,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from 'src/theme';
import { supabase } from 'src/api/supabase';
import { INPUT_CATEGORIES, getRequiredLicenses } from 'src/data/input_categories';

const TIERS = [
  { id: 'starter', name: 'Starter', price: 10000, limit: '5 products' },
  { id: 'growth', name: 'Growth', price: 30000, limit: '20 products' },
  { id: 'enterprise', name: 'Enterprise', price: 75000, limit: 'Unlimited' },
];

const NAFDAC_CATEGORIES = ['pesticides', 'herbicides', 'vet_drugs', 'feed'];

export default function InputProviderApply() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);

  const [loading, setLoading] = useState(true);
  const [existingApp, setExistingApp] = useState<any>(null);
  const [isResubmitting, setIsResubmitting] = useState(false);

  const [tier, setTier] = useState(TIERS[0]);
  const [businessName, setBusinessName] = useState('');
  const [businessReg, setBusinessReg] = useState('');
  const [phone, setPhone] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [state, setState] = useState('');
  const [lga, setLga] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountName, setBankAccountName] = useState('');
  const [gps, setGps] = useState<{ lat: number; lon: number } | null>(null);
  const [images, setImages] = useState<string[]>([]);

  const [cacImage, setCacImage] = useState<string | null>(null);
  const [idImage, setIdImage] = useState<string | null>(null);
  const [bankStatement, setBankStatement] = useState<string | null>(null);
  const [consentForm, setConsentForm] = useState<string | null>(null);

  // Regulatory license fields
  const [nafdacRegNumber, setNafdacRegNumber] = useState('');
  const [nafdacCertImage, setNafdacCertImage] = useState<string | null>(null);
  const [nafdacExpiresAt, setNafdacExpiresAt] = useState('');
  const [nascRegNumber, setNascRegNumber] = useState('');
  const [nascCertImage, setNascCertImage] = useState<string | null>(null);
  const [nascExpiresAt, setNascExpiresAt] = useState('');
  const [stateLicenseNumber, setStateLicenseNumber] = useState('');
  const [stateLicenseCertImage, setStateLicenseCertImage] = useState<string | null>(null);

  const [agreed, setAgreed] = useState(false);
  const [regulatoryAgreed, setRegulatoryAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const requiredLicenses = getRequiredLicenses(categories);
  const needsNafdac = requiredLicenses.nafdac;
  const needsNasc = requiredLicenses.nasc;

  useFocusEffect(
    useCallback(() => {
      (async () => {
        setLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { setLoading(false); return; }
        const { data } = await supabase.from('input_providers')
          .select('*').eq('user_id', user.id).maybeSingle();
        if (data) {
          setExistingApp(data);
          setBusinessName(data.business_name || '');
          setBusinessReg(data.business_reg_number || '');
          setPhone(data.phone || '');
          setCategories(data.categories || []);
          setState(data.state || '');
          setLga(data.lga || '');
          setCity(data.city || '');
          setAddress(data.address || '');
          setBankName(data.bank_name || '');
          setBankAccountNumber(data.bank_account_number || '');
          setBankAccountName(data.bank_account_name || '');
          setNafdacRegNumber(data.nafdac_reg_number || '');
          setNafdacExpiresAt(data.nafdac_expires_at ? String(data.nafdac_expires_at).slice(0, 10) : '');
          setNascRegNumber(data.nasc_reg_number || '');
          setNascExpiresAt(data.nasc_expires_at ? String(data.nasc_expires_at).slice(0, 10) : '');
          setStateLicenseNumber(data.state_license_number || '');
          if (data.gps_lat && data.gps_lon) setGps({ lat: data.gps_lat, lon: data.gps_lon });
          if (data.tier_id) {
            const t = TIERS.find(x => x.id === data.tier_id);
            if (t) setTier(t);
          }
          if (data.status === 'needs_resubmission') setIsResubmitting(true);
        }
        setLoading(false);
      })();
    }, []),
  );

  const toggleCategory = (key: string) => {
    setCategories(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
  };

  const captureGPS = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Location permission required'); return; }
    setBusy(true);
    try {
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setGps({ lat: loc.coords.latitude, lon: loc.coords.longitude });
      const geo = await Location.reverseGeocodeAsync({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });
      if (geo && geo.length > 0) {
        const p = geo[0];
        if (p.region) setState(p.region);
        if (p.subregion) setLga(p.subregion);
        if (p.city) setCity(p.city);
        else if (p.district) setCity(p.district);
      }
    } catch {} finally { setBusy(false); }
  };

  const pickImages = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true, selectionLimit: 5, quality: 0.6,
    });
    if (!res.canceled) setImages(res.assets.map(a => a.uri));
  };

  const pickDoc = async (setter: (uri: string | null) => void) => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: false, quality: 0.7,
    });
    if (!res.canceled) setter(res.assets[0].uri);
  };

  const uploadToBucket = async (uri: string, folder: string, bucket: string): Promise<string> => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const resp = await fetch(uri);
    const blob = await resp.blob();
    if (blob.size > 8 * 1024 * 1024) throw new Error('Image too large (max 8MB)');

    const ext = (uri.split('.').pop() || 'jpg').toLowerCase();
    const path = `${user.id}/${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error } = await supabase.storage.from(bucket).upload(path, blob, {
      contentType: blob.type || 'image/jpeg',
      upsert: false,
    });
    if (error) throw new Error(`Upload failed: ${error.message}`);

    return path;  // PATH, not URL — private buckets
  };

  const submit = async () => {
    // Validation
    if (!businessName.trim()) return Alert.alert('Missing', 'Business name required');
    if (!phone.trim()) return Alert.alert('Missing', 'Phone required');
    if (categories.length === 0) return Alert.alert('Missing', 'Select at least one category');

    if (needsNafdac) {
      if (!nafdacRegNumber.trim()) return Alert.alert('NAFDAC Required', 'Enter your NAFDAC registration number');
      if (!nafdacCertImage && !existingApp?.nafdac_cert_url) return Alert.alert('NAFDAC Certificate Required', 'Upload NAFDAC certificate');
    }
    if (needsNasc) {
      if (!nascRegNumber.trim()) return Alert.alert('NASC Required', 'Enter your NASC certification number');
      if (!nascCertImage && !existingApp?.nasc_cert_url) return Alert.alert('NASC Certificate Required', 'Upload NASC certificate');
    }

    if (images.length < 3 && !(existingApp?.store_images?.length >= 3))
      return Alert.alert('Photos Required', 'Upload at least 3 store photos');
    if (!cacImage && !existingApp?.cac_certificate_url) return Alert.alert('CAC Required');
    if (!idImage && !existingApp?.owner_id_url) return Alert.alert('ID Required');
    if (!bankStatement && !existingApp?.bank_statement_url) return Alert.alert('Bank Statement Required');
    if (!consentForm && !existingApp?.consent_form_url) return Alert.alert('Consent Form Required');
    if (!agreed) return Alert.alert('Consent Required', 'Confirm documents are authentic');
    if ((needsNafdac || needsNasc) && !regulatoryAgreed)
      return Alert.alert('Regulatory Compliance', 'Confirm you comply with NAFDAC/NASC regulations');

    setBusy(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not logged in');

      // Upload new docs (only those selected)
      let storePaths = existingApp?.store_images || [];
      if (images.length > 0) {
        storePaths = [];
        for (const uri of images) {
          storePaths.push(await uploadToBucket(uri, 'stores', 'input-store-images'));
        }
      }

      const cacPath = cacImage ? await uploadToBucket(cacImage, 'cac', 'input-provider-docs') : existingApp?.cac_certificate_url;
      const idPath = idImage ? await uploadToBucket(idImage, 'id', 'input-provider-docs') : existingApp?.owner_id_url;
      const bankPath = bankStatement ? await uploadToBucket(bankStatement, 'bank', 'input-provider-docs') : existingApp?.bank_statement_url;
      const consentPath = consentForm ? await uploadToBucket(consentForm, 'consent', 'input-provider-docs') : existingApp?.consent_form_url;

      const nafdacCertPath = nafdacCertImage
        ? await uploadToBucket(nafdacCertImage, 'nafdac', 'input-provider-docs')
        : existingApp?.nafdac_cert_url;
      const nascCertPath = nascCertImage
        ? await uploadToBucket(nascCertImage, 'nasc', 'input-provider-docs')
        : existingApp?.nasc_cert_url;
      const stateLicCertPath = stateLicenseCertImage
        ? await uploadToBucket(stateLicenseCertImage, 'state-license', 'input-provider-docs')
        : existingApp?.state_license_cert_url;

      const { error } = await supabase.rpc('input_provider_submit_application', {
        p_business_name: businessName.trim(),
        p_address: address || '',
        p_state: state,
        p_lga: lga,
        p_city: city,
        p_phone: phone.trim(),
        p_tier_id: tier.id,
        p_categories: categories,
        p_bank_name: bankName || '',
        p_bank_account_number: bankAccountNumber || '',
        p_bank_account_name: bankAccountName || '',
        p_business_reg_number: businessReg || null,
        p_gps_lat: gps?.lat || null,
        p_gps_lon: gps?.lon || null,
        p_store_images: storePaths,
        p_cac_certificate_url: cacPath,
        p_owner_id_url: idPath,
        p_bank_statement_url: bankPath,
        p_consent_form_url: consentPath,
        p_nafdac_reg_number: nafdacRegNumber || null,
        p_nafdac_cert_url: nafdacCertPath || null,
        p_nasc_reg_number: nascRegNumber || null,
        p_nasc_cert_url: nascCertPath || null,
        p_state_license_number: stateLicenseNumber || null,
        p_state_license_cert_url: stateLicCertPath || null,
      });

      if (error) throw error;

      // RPC already sets status='pending' — no client update needed
      setDone(true);
    } catch (e: any) {
      Alert.alert('Submission failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  const requestResubmission = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.rpc('input_provider_request_resubmission');
      if (error) throw error;
      setExistingApp({ ...existingApp, resubmission_requested: true });
      Alert.alert('Request sent', 'Admin will allow resubmission shortly.');
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  // ── STATE SCREENS ──

  if (loading) return <View style={styles.container}><ActivityIndicator color="#b388ff" style={{ marginTop: 100 }} /></View>;

  // PENDING
  if (existingApp?.status === 'pending' && !isResubmitting) {
    return (
      <View style={styles.container}>
        <View style={styles.doneBox}>
          <Text style={{ fontSize: 60, marginBottom: 10 }}>⏳</Text>
          <Text style={styles.doneTitle}>Under Review</Text>
          <Text style={styles.doneBody}>Your application is being reviewed. We'll notify you within 1-2 business days.</Text>
          <Pressable onPress={() => router.replace('/(tabs)' as any)} style={styles.cta}>
            <Text style={styles.ctaText}>BACK TO HOME</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // APPROVED & UNPAID
  if (existingApp?.status === 'approved' && !existingApp?.onboarding_fee_paid) {
    return (
      <View style={styles.container}>
        <View style={[styles.doneBox, { borderColor: '#00ff88' }]}>
          <Text style={{ fontSize: 60, marginBottom: 10 }}>✅</Text>
          <Text style={[styles.doneTitle, { color: '#00ff88' }]}>Approved!</Text>
          <Text style={styles.doneBody}>Pay your {tier.name} tier subscription (₦{tier.price.toLocaleString()}/year) to activate your storefront.</Text>
          <Pressable
            onPress={() => router.replace('/input-provider-dashboard' as any)}
            style={[styles.cta, { backgroundColor: '#00ff88' }]}
          >
            <Text style={[styles.ctaText, { color: '#000' }]}>PAY & ACTIVATE</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // APPROVED & PAID
  if (existingApp?.status === 'approved' && existingApp?.onboarding_fee_paid) {
    return (
      <View style={styles.container}>
        <View style={styles.doneBox}>
          <Text style={{ fontSize: 60, marginBottom: 10 }}>🚀</Text>
          <Text style={styles.doneTitle}>Store is Live</Text>
          <Text style={styles.doneBody}>Manage your products and orders from your dashboard.</Text>
          <Pressable
            onPress={() => router.replace('/input-provider-dashboard' as any)}
            style={styles.cta}
          >
            <Text style={styles.ctaText}>GO TO MY STORE</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // REJECTED
  if (existingApp?.status === 'rejected' && !isResubmitting) {
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={[styles.doneBox, { borderColor: '#ff3b5c' }]}>
            <Text style={{ fontSize: 60, marginBottom: 10 }}>❌</Text>
            <Text style={[styles.doneTitle, { color: '#ff3b5c' }]}>Application Rejected</Text>
            <Text style={styles.doneBody}>Reason: {existingApp.rejection_reason || 'Please review your documents.'}</Text>

            {existingApp.resubmission_requested ? (
              <View style={{ marginTop: 24, alignItems: 'center' }}>
                <ActivityIndicator color="#b388ff" />
                <Text style={[styles.ctaText, { color: '#b388ff', marginTop: 12 }]}>
                  REQUEST SENT. WAITING FOR ADMIN...
                </Text>
              </View>
            ) : (
              <Pressable
                onPress={requestResubmission}
                disabled={busy}
                style={[styles.cta, { backgroundColor: '#ff3b5c', marginTop: 24 }]}
              >
                {busy ? <ActivityIndicator color="#fff" /> : (
                  <Text style={[styles.ctaText, { color: '#fff' }]}>REQUEST RESUBMISSION</Text>
                )}
              </Pressable>
            )}
          </View>
        </ScrollView>
      </View>
    );
  }

  // DONE — just submitted
  if (done) {
    return (
      <View style={styles.container}>
        <View style={styles.doneBox}>
          <Text style={styles.doneIcon}>✓</Text>
          <Text style={styles.doneTitle}>Application Submitted</Text>
          <Text style={styles.doneBody}>Admin will review your documents and regulatory licenses. You'll be notified once approved.</Text>
          <Pressable
            onPress={() => router.replace('/(tabs)' as any)}
            style={styles.cta}
          >
            <Text style={styles.ctaText}>BACK TO HOME</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // ── THE FORM ──
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'iOS' ? 'padding' : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>{isResubmitting ? 'Resubmit Documents' : 'Sell Farm Inputs'}</Text>

        <Text style={styles.section}>CHOOSE PLAN</Text>
        <View style={{ gap: 8, marginTop: 8 }}>
          {TIERS.map(t => (
            <Pressable
              key={t.id}
              onPress={() => setTier(t)}
              style={[styles.tierCard, tier.id === t.id && styles.tierCardOn]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.tierName}>{t.name}</Text>
                <Text style={styles.tierLimit}>{t.limit}</Text>
              </View>
              <Text style={styles.tierPrice}>₦{t.price.toLocaleString()}/yr</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.section}>BUSINESS DETAILS</Text>
        <Text style={styles.label}>BUSINESS NAME *</Text>
        <TextInput value={businessName} onChangeText={setBusinessName} style={styles.input} />
        <Text style={styles.label}>CAC REG. NUMBER</Text>
        <TextInput value={businessReg} onChangeText={setBusinessReg} style={styles.input} />
        <Text style={styles.label}>PHONE *</Text>
        <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.input} />

        <Text style={styles.label}>WHAT DO YOU SELL? *</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
          {INPUT_CATEGORIES.map(c => (
            <Pressable
              key={c.key}
              onPress={() => toggleCategory(c.key)}
              style={[styles.chip, categories.includes(c.key) && styles.chipOn]}
            >
              <Text style={[styles.chipText, categories.includes(c.key) && styles.chipTextOn]}>
                {c.emoji} {c.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Regulatory notice */}
        {(needsNafdac || needsNasc) && (
          <View style={styles.regulatoryNotice}>
            <Text style={styles.regulatoryTitle}>⚠️ REGULATORY COMPLIANCE REQUIRED</Text>
            {needsNafdac && (
              <Text style={styles.regulatoryBody}>
                • NAFDAC registration required for selected category
              </Text>
            )}
            {needsNasc && (
              <Text style={styles.regulatoryBody}>
                • NASC certification required for seed sales
              </Text>
            )}
          </View>
        )}

        {/* NAFDAC fields (conditional) */}
        {needsNafdac && (
          <>
            <Text style={styles.section}>NAFDAC REGISTRATION</Text>
            <Text style={styles.label}>NAFDAC NUMBER *</Text>
            <TextInput
              value={nafdacRegNumber}
              onChangeText={setNafdacRegNumber}
              style={styles.input}
              placeholder="e.g., 05-1234"
              placeholderTextColor={palette.textDim}
            />
            <Text style={styles.label}>EXPIRY DATE (YYYY-MM-DD)</Text>
            <TextInput
              value={nafdacExpiresAt}
              onChangeText={setNafdacExpiresAt}
              style={styles.input}
              placeholder="2026-12-31"
              placeholderTextColor={palette.textDim}
            />
            <Text style={styles.label}>NAFDAC CERTIFICATE *</Text>
            <Pressable onPress={() => pickDoc(setNafdacCertImage)} style={styles.uploadBox}>
              {nafdacCertImage
                ? <Image source={{ uri: nafdacCertImage }} style={styles.uploadPreview} />
                : existingApp?.nafdac_cert_url
                ? <Text style={{ color: palette.neon }}>✅ Already uploaded</Text>
                : <Text style={styles.uploadPlaceholder}>📄 NAFDAC Certificate</Text>}
            </Pressable>
            <Pressable onPress={() => Linking.openURL('https://www.nafdac.gov.ng/')}>
              <Text style={styles.verifyLink}>Verify at NAFDAC portal →</Text>
            </Pressable>
          </>
        )}

        {/* NASC fields (conditional) */}
        {needsNasc && (
          <>
            <Text style={styles.section}>NASC CERTIFICATION</Text>
            <Text style={styles.label}>NASC NUMBER *</Text>
            <TextInput
              value={nascRegNumber}
              onChangeText={setNascRegNumber}
              style={styles.input}
              placeholder="NASC certification number"
              placeholderTextColor={palette.textDim}
            />
            <Text style={styles.label}>EXPIRY DATE (YYYY-MM-DD)</Text>
            <TextInput
              value={nascExpiresAt}
              onChangeText={setNascExpiresAt}
              style={styles.input}
              placeholder="2026-12-31"
              placeholderTextColor={palette.textDim}
            />
            <Text style={styles.label}>NASC CERTIFICATE *</Text>
            <Pressable onPress={() => pickDoc(setNascCertImage)} style={styles.uploadBox}>
              {nascCertImage
                ? <Image source={{ uri: nascCertImage }} style={styles.uploadPreview} />
                : existingApp?.nasc_cert_url
                ? <Text style={{ color: palette.neon }}>✅ Already uploaded</Text>
                : <Text style={styles.uploadPlaceholder}>📄 NASC Certificate</Text>}
            </Pressable>
          </>
        )}

        <Text style={styles.section}>STATE AGRICULTURAL LICENSE (optional)</Text>
        <Text style={styles.label}>LICENSE NUMBER</Text>
        <TextInput
          value={stateLicenseNumber}
          onChangeText={setStateLicenseNumber}
          style={styles.input}
          placeholder="State agri-merchant license"
          placeholderTextColor={palette.textDim}
        />
        <Pressable onPress={() => pickDoc(setStateLicenseCertImage)} style={styles.uploadBox}>
          {stateLicenseCertImage
            ? <Image source={{ uri: stateLicenseCertImage }} style={styles.uploadPreview} />
            : existingApp?.state_license_cert_url
            ? <Text style={{ color: palette.neon }}>✅ Already uploaded</Text>
            : <Text style={styles.uploadPlaceholder}>📄 State License (optional)</Text>}
        </Pressable>

        <Text style={styles.section}>LOCATION</Text>
        <Pressable
          onPress={captureGPS}
          style={[styles.input, { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }]}
        >
          <Text style={{ color: gps ? palette.neon : palette.textDim }}>
            {gps ? `📍 ${gps.lat.toFixed(4)}, ${gps.lon.toFixed(4)}` : 'Capture GPS'}
          </Text>
          <Text>📍</Text>
        </Pressable>
        <TextInput value={state} onChangeText={setState} placeholder="State" style={[styles.input, { marginBottom: 8 }]} placeholderTextColor={palette.textDim} />
        <TextInput value={lga} onChangeText={setLga} placeholder="LGA" style={[styles.input, { marginBottom: 8 }]} placeholderTextColor={palette.textDim} />
        <TextInput value={city} onChangeText={setCity} placeholder="City" style={[styles.input, { marginBottom: 8 }]} placeholderTextColor={palette.textDim} />
        <TextInput value={address} onChangeText={setAddress} placeholder="Address" style={styles.input} placeholderTextColor={palette.textDim} />

        <Text style={styles.section}>BANK DETAILS</Text>
        <TextInput value={bankName} onChangeText={setBankName} placeholder="Bank Name" style={[styles.input, { marginBottom: 8 }]} placeholderTextColor={palette.textDim} />
        <TextInput
          value={bankAccountNumber}
          onChangeText={setBankAccountNumber}
          placeholder="Account Number"
          keyboardType="number-pad"
          maxLength={10}
          style={[styles.input, { marginBottom: 8 }]}
          placeholderTextColor={palette.textDim}
        />
        <TextInput value={bankAccountName} onChangeText={setBankAccountName} placeholder="Account Name" style={styles.input} placeholderTextColor={palette.textDim} />

        <Text style={styles.section}>STORE PHOTOS (MIN 3)</Text>
        <Pressable
          onPress={pickImages}
          style={[styles.input, { flexDirection: 'row', justifyContent: 'space-between' }]}
        >
          <Text style={{ color: images.length >= 3 || existingApp?.store_images?.length >= 3 ? palette.neon : palette.textDim }}>
            {images.length > 0 ? `📸 ${images.length} Photo(s)` : 'Upload Photos'}
          </Text>
          <Text>📸</Text>
        </Pressable>

        <Text style={styles.section}>KYC DOCUMENTS</Text>
        <Pressable onPress={() => pickDoc(setCacImage)} style={styles.uploadBox}>
          {cacImage
            ? <Image source={{ uri: cacImage }} style={styles.uploadPreview} />
            : existingApp?.cac_certificate_url
            ? <Text style={{ color: palette.neon }}>✅ Already uploaded</Text>
            : <Text style={styles.uploadPlaceholder}>📄 CAC Certificate</Text>}
        </Pressable>
        <Pressable onPress={() => pickDoc(setIdImage)} style={styles.uploadBox}>
          {idImage
            ? <Image source={{ uri: idImage }} style={styles.uploadPreview} />
            : existingApp?.owner_id_url
            ? <Text style={{ color: palette.neon }}>✅ Already uploaded</Text>
            : <Text style={styles.uploadPlaceholder}>🪪 Owner ID</Text>}
        </Pressable>
        <Pressable onPress={() => pickDoc(setBankStatement)} style={styles.uploadBox}>
          {bankStatement
            ? <Image source={{ uri: bankStatement }} style={styles.uploadPreview} />
            : existingApp?.bank_statement_url
            ? <Text style={{ color: palette.neon }}>✅ Already uploaded</Text>
            : <Text style={styles.uploadPlaceholder}>🏦 Bank Statement</Text>}
        </Pressable>
        <Pressable onPress={() => pickDoc(setConsentForm)} style={styles.uploadBox}>
          {consentForm
            ? <Image source={{ uri: consentForm }} style={styles.uploadPreview} />
            : existingApp?.consent_form_url
            ? <Text style={{ color: palette.neon }}>✅ Already uploaded</Text>
            : <Text style={styles.uploadPlaceholder}>✍️ Consent Form</Text>}
        </Pressable>

        <Pressable onPress={() => setAgreed(!agreed)} style={styles.consentRow}>
          <View style={[styles.checkbox, agreed && styles.checkboxOn]}>
            {agreed ? <Text style={styles.checkMark}>✓</Text> : null}
          </View>
          <Text style={styles.consentText}>I confirm all uploaded documents are authentic.</Text>
        </Pressable>

        {(needsNafdac || needsNasc) && (
          <Pressable onPress={() => setRegulatoryAgreed(!regulatoryAgreed)} style={styles.consentRow}>
            <View style={[styles.checkbox, regulatoryAgreed && styles.checkboxOn]}>
              {regulatoryAgreed ? <Text style={styles.checkMark}>✓</Text> : null}
            </View>
            <Text style={styles.consentText}>
              I confirm I hold valid regulatory licenses (NAFDAC/NASC) for the categories I've selected, and I understand that selling unlicensed products is a criminal offense under Nigerian law.
            </Text>
          </Pressable>
        )}

        <Pressable
          onPress={submit}
          disabled={busy}
          style={[styles.cta, busy && { opacity: 0.5 }]}
        >
          {busy ? <ActivityIndicator color="#000" /> : (
            <Text style={styles.ctaText}>{isResubmitting ? 'RESUBMIT APPLICATION' : 'SUBMIT APPLICATION'}</Text>
          )}
        </Pressable>
        <View style={{ height: 60 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 80 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text, letterSpacing: -1 },
  section: { fontSize: 11, fontWeight: '900', letterSpacing: 2, color: '#b388ff', marginTop: 22, marginBottom: 4 },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginTop: 14, marginBottom: 6 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 15 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chipOn: { borderColor: '#b388ff', backgroundColor: 'rgba(179,136,255,0.12)' },
  chipText: { fontSize: 11, fontWeight: '700', color: p.textDim },
  chipTextOn: { color: '#b388ff' },
  tierCard: { flexDirection: 'row', padding: 16, borderRadius: 12, borderWidth: 2, borderColor: p.border, alignItems: 'center' },
  tierCardOn: { borderColor: '#b388ff', backgroundColor: 'rgba(179,136,255,0.1)' },
  tierName: { fontSize: 16, fontWeight: '900', color: p.text },
  tierLimit: { fontSize: 11, color: p.textMuted, marginTop: 4 },
  tierPrice: { fontSize: 16, fontWeight: '900', color: '#b388ff' },
  regulatoryNotice: { marginTop: 16, padding: 14, borderRadius: 12, backgroundColor: 'rgba(255,179,0,0.08)', borderWidth: 1, borderColor: '#ffb300' },
  regulatoryTitle: { fontSize: 11, fontWeight: '900', color: '#ffb300', letterSpacing: 1, marginBottom: 8 },
  regulatoryBody: { fontSize: 12, color: p.text, marginTop: 4, lineHeight: 18 },
  verifyLink: { fontSize: 12, color: '#b388ff', fontWeight: '700', marginTop: 8, textDecorationLine: 'underline' },
  cta: { padding: 18, borderRadius: 14, backgroundColor: '#b388ff', alignItems: 'center', marginTop: 24 },
  ctaText: { fontSize: 14, fontWeight: '900', color: '#000', letterSpacing: 1 },
  doneBox: { padding: 30, borderRadius: 20, backgroundColor: p.surface, borderWidth: 1, borderColor: '#b388ff', alignItems: 'center', marginTop: 60, marginHorizontal: 20 },
  doneIcon: { fontSize: 40, fontWeight: '900', color: '#b388ff' },
  doneTitle: { fontSize: 22, fontWeight: '900', color: p.text, marginTop: 12 },
  doneBody: { fontSize: 13, color: p.textMuted, marginTop: 8, textAlign: 'center', lineHeight: 20 },
  uploadBox: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1.5, borderColor: p.border, borderStyle: 'dashed', minHeight: 100, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  uploadPreview: { width: '100%', height: 160, borderRadius: 8 },
  uploadPlaceholder: { fontSize: 12, color: p.textMuted, textAlign: 'center' },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 14, padding: 14, borderRadius: 12, backgroundColor: 'rgba(179,136,255,0.06)', borderWidth: 1, borderColor: 'rgba(179,136,255,0.2)' },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#b388ff', alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  checkboxOn: { backgroundColor: '#b388ff' },
  checkMark: { fontSize: 14, fontWeight: '900', color: '#000' },
  consentText: { flex: 1, fontSize: 12, color: p.text, lineHeight: 18 },
});
