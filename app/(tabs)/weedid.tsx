import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Image, ImageBackground, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

const CROPS = [
  { key: 'maize', label: 'Maize' }, { key: 'cassava', label: 'Cassava' },
  { key: 'rice', label: 'Rice' }, { key: 'yam', label: 'Yam' },
  { key: 'tomato', label: 'Tomato' }, { key: 'cowpea', label: 'Cowpea' },
  { key: 'plantain', label: 'Plantain' }, { key: 'sorghum', label: 'Sorghum' },
  { key: 'groundnut', label: 'Groundnut' }, { key: 'cocoa', label: 'Cocoa' },
  { key: 'oil_palm', label: 'Oil palm' }, { key: 'pepper', label: 'Pepper' },
  { key: 'okra', label: 'Okra' }, { key: 'soybean', label: 'Soybean' },
  { key: 'other', label: 'Other / not listed' },
];

type WeedResult = {
  weed_name?: string;
  common_name?: string;
  scientific_name?: string;
  label?: string;
  confidence?: number;
  top?: { label?: string; confidence?: number };
  predictions?: Array<{ label?: string; confidence?: number }>;
  crop?: string;
  recommendations?: string | string[] | Record<string, any>;
  control_advice?: string | string[] | Record<string, any>;
  prevention?: string | string[];
  toxicity?: string;
  competition?: string;
  lifecycle?: string;
  raw?: any;
};

function pretty(value: any): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map((v) => typeof v === 'string' ? v : JSON.stringify(v)).join('\n');
  if (typeof value === 'object') {
    return Object.entries(value).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${typeof v === 'string' ? v : JSON.stringify(v)}`).join('\n');
  }
  return String(value);
}

export default function WeedIDScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const { user, scansRemaining, refreshScans } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [crop, setCrop] = useState('maize');
  const [cropConfirmed, setCropConfirmed] = useState(false);
  const [otherCrop, setOtherCrop] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<WeedResult | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [cropImageUri, setCropImageUri] = useState<string | null>(null);
  const [cropVerificationId, setCropVerificationId] = useState<string | null>(null);
  const [cropVerifying, setCropVerifying] = useState(false);
  const [cropCandidates, setCropCandidates] = useState<any[]>([]);
  const [locationInfo, setLocationInfo] = useState<any>(null);
  const [locationBusy, setLocationBusy] = useState(false);

  const selectedCrop = CROPS.find((item) => item.key === crop)?.label || crop;
  const cropName = crop === 'other' ? otherCrop.trim() : selectedCrop;

  const detectFieldLocation = async () => {
    setLocationBusy(true);
    setError('');
    try {
      const permissionResult = await Location.requestForegroundPermissionsAsync();
      if (!permissionResult.granted) throw new Error('Location permission is needed to detect your field location.');
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const reverse = await Location.reverseGeocodeAsync({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
      const place = reverse?.[0] || {};
      const detected = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        country: place.country || '',
        state: place.region || '',
        lga: place.district || place.subregion || '',
        community: place.subLocality || place.name || '',
        town: place.city || place.subregion || place.district || '',
        countryCode: place.isoCountryCode || '',
      };
      setLocationInfo(detected);
    } catch (e: any) {
      setError(e?.message || 'Could not detect field location. You can retry.');
    } finally {
      setLocationBusy(false);
    }
  };

  const chooseCropPhoto = async () => {
    setError('');
    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permissionResult.granted) {
      setError('Allow photo-library access to verify the planted crop.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], quality: 0.85, allowsEditing: true, aspect: [4, 5],
    });
    if (!picked.canceled && picked.assets?.[0]?.uri) {
      setCropImageUri(picked.assets[0].uri);
      setCropConfirmed(false);
      setCropVerificationId(null);
    }
  };

  const verifySelectedCrop = async () => {
    if (!user) { setError('Sign in to verify the planted crop.'); return; }
    if (crop === 'other' && !otherCrop.trim()) { setError('Enter the crop name first.'); return; }
    setCropVerifying(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error('Your session has expired. Sign in again.');
      const headers = { Authorization: 'Bearer ' + token };
      const cropsResponse = await fetch(API_BASE + '/weed/crops', { headers });
      if (!cropsResponse.ok) throw new Error('Could not load the crop verification catalogue.');
      const cropPayload = await cropsResponse.json();
      const declared = crop === 'other' ? otherCrop.trim() : selectedCrop;
      const normalized = declared.toLowerCase();
      const matches = (cropPayload.crops || []).filter((item: any) => {
        const names = [item.scientific_name, ...(item.common_names || [])].filter(Boolean);
        return names.some((name: string) => name.toLowerCase() === normalized ||
          name.toLowerCase().includes(normalized) || normalized.includes(name.toLowerCase()));
      });
      const form = new FormData();
      form.append('declared_crop', declared);
      if (matches[0]?.id) form.append('crop_species_id', matches[0].id);
      if (locationInfo?.latitude != null) form.append('latitude', String(locationInfo.latitude));
      if (locationInfo?.longitude != null) form.append('longitude', String(locationInfo.longitude));
      if (locationInfo) {
        form.append('country', locationInfo.country || '');
        form.append('state', locationInfo.state || '');
        form.append('lga', locationInfo.lga || '');
        form.append('community', locationInfo.community || '');
        form.append('town', locationInfo.town || '');
        form.append('country_code', locationInfo.countryCode || '');
      }
      if (cropImageUri) {
        const file = await fetch(cropImageUri);
        const blob = await file.blob();
        form.append('image', blob, 'crop-verification.jpg');
      }
      const response = await fetch(API_BASE + '/weed/verify-crop', {
        method: 'POST', headers, body: form,
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.detail || payload.error || 'Crop verification failed.');
      if (!payload.crop_verification_id || !payload.crop_species_id) {
        throw new Error('The crop could not be matched to WeedID crop knowledge. Choose a supported crop or contact support.');
      }
      if (payload.verification_status === 'mismatch' || payload.verification_status === 'unconfirmed') {
        throw new Error('The photograph and selected crop do not agree. Retake the crop photo or correct the crop selection.');
      }
      setCropVerificationId(payload.crop_verification_id);
      setCropConfirmed(true);
      setCropCandidates(payload.plantnet_candidates || []);
    } catch (e: any) {
      setError(e?.message || 'Crop verification failed. Retry with a clearer crop photo or manual selection.');
    } finally {
      setCropVerifying(false);
    }
  };

  const reset = () => {
    setResult(null);
    setError('');
    setImageUri(null);
    setShowCamera(false);
    setCropVerificationId(null);
    setCropConfirmed(false);
  };

  const chooseImage = async () => {
    setError('');
    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permissionResult.granted) {
      setError('Allow photo-library access to select a weed image.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsEditing: true,
      aspect: [4, 5],
    });
    if (!picked.canceled && picked.assets?.[0]?.uri) {
      setImageUri(picked.assets[0].uri);
      setResult(null);
    }
  };

  const openCamera = async () => {
    if (!permission?.granted) {
      const granted = await requestPermission();
      if (!granted.granted) {
        setError('Camera permission is required to photograph a weed.');
        return;
      }
    }
    setShowCamera(true);
    setError('');
  };

  const capture = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85 });
      if (photo?.uri) {
        setImageUri(photo.uri);
        setShowCamera(false);
        setResult(null);
      }
    } catch (e: any) {
      setError(e?.message || 'Could not capture the photo. Try again.');
    }
  };

  const diagnose = async () => {
    if (!user) {
      setError('Sign in to use WeedID.');
      return;
    }
    if (!cropConfirmed || !cropName) {
      setError('Confirm the crop being cultivated before identifying the weed.');
      return;
    }
    if (!imageUri) {
      setError('Take or select a clear photo of the weed first.');
      return;
    }
    if (scansRemaining <= 0) {
      setError('You have no AI scans remaining. Top up your scan balance to continue.');
      return;
    }

    setBusy(true);
    setError('');
    setResult(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error('Your session has expired. Sign in again.');

      // The API receives the farmer-confirmed crop context and the weed photo.
      // The server is responsible for identification and returning control guidance.
      const response = await FileSystem.uploadAsync(API_BASE + '/weed/diagnose', imageUri, {
        httpMethod: 'POST',
        uploadType: FileSystem.FileSystemUploadType.MULTIPART,
        fieldName: 'image',
        mimeType: 'image/jpeg',
        headers: { Authorization: 'Bearer ' + token },
        parameters: { crop_verification_id: cropVerificationId || '', crop_key: cropName, latitude: locationInfo?.latitude != null ? String(locationInfo.latitude) : '', longitude: locationInfo?.longitude != null ? String(locationInfo.longitude) : '' },
      });

      let payload: any = {};
      try { payload = JSON.parse(response.body || '{}'); } catch {}
      if (response.status < 200 || response.status >= 300) {
        throw new Error(payload.error || payload.detail || `Weed diagnosis failed (HTTP ${response.status}).`);
      }
      const normalized: WeedResult = payload.result || payload.diagnosis || payload.data || payload;
      if (!normalized || (!normalized.top && !normalized.label && !normalized.weed_name &&
          !normalized.common_name && !normalized.scientific_name && !normalized.predictions?.length)) {
        throw new Error('The server returned no weed identification. Check the API response contract.');
      }
      setResult(normalized);
      await refreshScans().catch(() => {});
    } catch (e: any) {
      setError(e?.message || 'Weed identification failed. Check your connection and retry.');
    } finally {
      setBusy(false);
    }
  };

  const identifiedName = result?.weed_name || result?.common_name || result?.top?.label || result?.label || result?.scientific_name || 'Unidentified weed';
  const scientificName = result?.scientific_name && result.scientific_name !== identifiedName ? result.scientific_name : '';
  const confidence = result?.top?.confidence ?? result?.confidence;
  const advice = result?.control_advice ?? result?.recommendations;

  if (showCamera) {
    return (
      <View style={styles.cameraRoot}>
        <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
        <View style={styles.cameraTop}>
          <Pressable onPress={() => setShowCamera(false)} style={styles.cameraBack}><Text style={styles.cameraBackText}>×</Text></Pressable>
          <Text style={styles.cameraTitle}>WEED CAPTURE</Text>
        </View>
        <View style={styles.cameraFrame}><Text style={styles.frameHint}>Keep the whole weed leaf in frame</Text></View>
        <Pressable onPress={capture} style={styles.shutter}><View style={styles.shutterInner} /></Pressable>
      </View>
    );
  }

  if (result) {
    return (
      <View style={styles.root}>
        <ImageBackground source={{ uri: imageUri || '' }} style={styles.resultBackdrop} imageStyle={{ opacity: 0.12 }}>
          <LinearGradient colors={['rgba(4,12,8,0.94)', 'rgba(4,12,8,0.98)']} style={StyleSheet.absoluteFill} />
          <ScrollView contentContainerStyle={styles.content}>
            <Pressable onPress={reset}><Text style={styles.back}>← NEW IDENTIFICATION</Text></Pressable>
            <Text style={styles.kicker}>GAIA WEED INTELLIGENCE</Text>
            <Text style={styles.resultTitle}>{identifiedName}</Text>
            {scientificName ? <Text style={styles.scientific}>{scientificName}</Text> : null}
            {typeof confidence === 'number' ? <Text style={styles.confidence}>{confidence.toFixed(1)}% MODEL CONFIDENCE</Text> : null}
            <View style={styles.contextCard}>
              <Text style={styles.cardLabel}>CROP CONTEXT</Text>
              <Text style={styles.cardValue}>{cropName}</Text>
              <Text style={styles.muted}>Diagnosis contextualised to the crop you confirmed.</Text>
            </View>
            {imageUri ? <Image source={{ uri: imageUri }} style={styles.resultImage} /> : null}
            {result.predictions?.length ? (
              <View style={styles.card}>
                <Text style={styles.cardLabel}>ALTERNATIVE MATCHES</Text>
                {result.predictions.slice(0, 5).map((p, i) => (
                  <View key={i} style={styles.predictionRow}>
                    <Text style={styles.predictionName}>{p.label || 'Possible match'}</Text>
                    <Text style={styles.predictionPct}>{typeof p.confidence === 'number' ? `${p.confidence.toFixed(1)}%` : '—'}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {advice ? <View style={styles.card}><Text style={styles.cardLabel}>CONTROL & MANAGEMENT</Text><Text style={styles.body}>{pretty(advice)}</Text></View> : null}
            {result.prevention ? <View style={styles.card}><Text style={styles.cardLabel}>PREVENTION</Text><Text style={styles.body}>{pretty(result.prevention)}</Text></View> : null}
            {result.lifecycle ? <View style={styles.card}><Text style={styles.cardLabel}>LIFE CYCLE</Text><Text style={styles.body}>{pretty(result.lifecycle)}</Text></View> : null}
            {result.competition ? <View style={styles.card}><Text style={styles.cardLabel}>CROP COMPETITION</Text><Text style={styles.body}>{pretty(result.competition)}</Text></View> : null}
            {result.toxicity ? <View style={styles.warningCard}><Text style={styles.warningTitle}>SAFETY NOTE</Text><Text style={styles.body}>{result.toxicity}</Text></View> : null}
            <Text style={styles.disclaimer}>AI identification is a decision-support result, not a laboratory confirmation. Confirm high-impact or herbicide-sensitive cases with a qualified agronomist and follow local product labels.</Text>
            <Pressable onPress={reset} style={styles.primary}><Text style={styles.primaryText}>SCAN ANOTHER WEED</Text></Pressable>
            <View style={{ height: 40 }} />
          </ScrollView>
        </ImageBackground>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>← BACK TO GAIA</Text></Pressable>
        <LinearGradient colors={['#123c28', '#071b12']} style={styles.hero}>
          <Text style={styles.kicker}>GAIA FIELD INTELLIGENCE · MODULE</Text>
          <Text style={styles.heroTitle}>WeedID</Text>
          <Text style={styles.heroSub}>Identify weeds, understand crop competition and choose a safer control strategy.</Text>
          <View style={styles.heroPills}><Text style={styles.pill}>PHOTO DIAGNOSIS</Text><Text style={styles.pill}>CROP-AWARE</Text></View>
        </LinearGradient>

        <View style={styles.stepHeader}>
          <Text style={styles.stepNumber}>01</Text>
          <View style={{ flex: 1 }}><Text style={styles.sectionTitle}>Confirm your crop</Text><Text style={styles.muted}>Which crop is growing in the field where you found this weed?</Text></View>
        </View>
        <View style={styles.cropGrid}>
          {CROPS.map((item) => (
            <Pressable key={item.key} onPress={() => { setCrop(item.key); setCropConfirmed(false); setError(''); }} style={[styles.cropChip, crop === item.key && styles.cropChipActive]}>
              <Text style={[styles.cropChipText, crop === item.key && styles.cropChipTextActive]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
        {crop === 'other' ? <TextInput value={otherCrop} onChangeText={(v) => { setOtherCrop(v); setCropConfirmed(false); }} placeholder="Enter crop name" placeholderTextColor="#718078" style={styles.input} /> : null}
        <View style={styles.captureActions}>
          <Pressable onPress={chooseCropPhoto} style={styles.secondary}><Text style={styles.secondaryText}>{cropImageUri ? 'CHANGE CROP PHOTO' : 'VERIFY WITH CROP PHOTO'}</Text></Pressable>
          <Pressable onPress={verifySelectedCrop} disabled={cropVerifying} style={styles.primary}>
            {cropVerifying ? <ActivityIndicator color="#04120b" /> : <Text style={styles.primaryText}>VERIFY SELECTED CROP</Text>}
          </Pressable>
        </View>
        {cropImageUri ? <View style={styles.previewWrap}><Image source={{ uri: cropImageUri }} style={styles.preview} /><Pressable onPress={() => { setCropImageUri(null); setCropVerificationId(null); setCropConfirmed(false); }} style={styles.removePhoto}><Text style={styles.removePhotoText}>REMOVE CROP PHOTO</Text></Pressable></View> : null}
        {cropConfirmed ? <Text style={styles.muted}>✓ Crop verification saved. {cropCandidates.length ? 'Image candidates checked.' : 'Manual crop selection saved.'}</Text> : null}
        <View style={styles.stepHeader}>
          <Text style={styles.stepNumber}>GPS</Text>
          <View style={{ flex: 1 }}><Text style={styles.sectionTitle}>Field location</Text>
            <Text style={styles.muted}>Detect country, state, LGA, community and town from GPS.</Text></View>
        </View>
        <Pressable onPress={detectFieldLocation} disabled={locationBusy} style={styles.confirmButton}>
          {locationBusy ? <ActivityIndicator color="#00ff88" /> : <Text style={styles.confirmText}>{locationInfo ? '↻ REFRESH FIELD LOCATION' : '⌖ DETECT FIELD LOCATION'}</Text>}
        </Pressable>
        {locationInfo ? <View style={styles.card}>
          <Text style={styles.cardLabel}>GPS LOCATION · {locationInfo.countryCode || '—'}</Text>
          <Text style={styles.body}>Country: {locationInfo.country || 'Not resolved'}</Text>
          <Text style={styles.body}>State: {locationInfo.state || 'Not resolved'}</Text>
          <Text style={styles.body}>LGA: {locationInfo.lga || 'Not resolved'}</Text>
          <Text style={styles.body}>Community: {locationInfo.community || 'Not resolved'}</Text>
          <Text style={styles.body}>Town: {locationInfo.town || 'Not resolved'}</Text>
          <Text style={styles.muted}>GPS: {locationInfo.latitude.toFixed(5)}, {locationInfo.longitude.toFixed(5)}</Text>
        </View> : null}

        <View style={styles.stepHeader}>
          <Text style={styles.stepNumber}>02</Text>
          <View style={{ flex: 1 }}><Text style={styles.sectionTitle}>Photograph the weed</Text><Text style={styles.muted}>Capture one weed clearly. Include leaves and, if possible, the stem and flowers.</Text></View>
        </View>
        {imageUri ? (
          <View style={styles.previewWrap}>
            <Image source={{ uri: imageUri }} style={styles.preview} />
            <Pressable onPress={() => setImageUri(null)} style={styles.removePhoto}><Text style={styles.removePhotoText}>RETAKE / REMOVE</Text></Pressable>
          </View>
        ) : (
          <View style={styles.capturePanel}>
            <Text style={styles.captureIcon}>⌁</Text>
            <Text style={styles.captureTitle}>Get a clear field image</Text>
            <Text style={styles.muted}>Avoid motion blur, harsh shadows and images containing several different weeds.</Text>
            <View style={styles.captureActions}>
              <Pressable onPress={openCamera} style={styles.primary}><Text style={styles.primaryText}>OPEN CAMERA</Text></Pressable>
              <Pressable onPress={chooseImage} style={styles.secondary}><Text style={styles.secondaryText}>CHOOSE PHOTO</Text></Pressable>
            </View>
          </View>
        )}

        {error ? <View style={styles.errorCard}><Text style={styles.errorText}>{error}</Text></View> : null}
        <Pressable disabled={busy || !cropConfirmed || !cropVerificationId || !imageUri} onPress={diagnose} style={[styles.analyzeButton, (busy || !cropConfirmed || !cropVerificationId || !imageUri) && styles.disabled]}>
          {busy ? <ActivityIndicator color="#04120b" /> : <Text style={styles.analyzeText}>IDENTIFY WEED →</Text>}
        </Pressable>
        <Text style={styles.footerNote}>WeedID uses the confirmed crop as context for the server-side identification and recommendations. Do not apply herbicides based only on an AI result.</Text>
        <View style={{ height: 44 }} />
      </ScrollView>
    </View>
  );
}

const makeStyles = (p: any) => StyleSheet.create({
  root: { flex: 1, backgroundColor: p.obsidian },
  content: { padding: 20, paddingTop: 58, paddingBottom: 36 },
  back: { color: p.textMuted, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, marginBottom: 18 },
  hero: { padding: 22, borderRadius: 24, marginBottom: 26, borderWidth: 1, borderColor: 'rgba(0,255,136,0.25)' },
  kicker: { color: '#00ff88', fontSize: 9, fontWeight: '900', letterSpacing: 1.8 },
  heroTitle: { color: '#fff', fontSize: 38, fontWeight: '900', letterSpacing: -1.5, marginTop: 8 },
  heroSub: { color: 'rgba(255,255,255,0.78)', fontSize: 13, lineHeight: 20, marginTop: 6 },
  heroPills: { flexDirection: 'row', gap: 8, marginTop: 16 },
  pill: { color: '#00ff88', fontSize: 9, fontWeight: '900', borderWidth: 1, borderColor: 'rgba(0,255,136,0.4)', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6, overflow: 'hidden' },
  stepHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 14, marginTop: 6 },
  stepNumber: { color: '#00ff88', fontSize: 13, fontWeight: '900', borderWidth: 1, borderColor: 'rgba(0,255,136,0.5)', borderRadius: 10, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 7 },
  sectionTitle: { color: p.text, fontSize: 18, fontWeight: '900', marginBottom: 4 },
  muted: { color: p.textMuted, fontSize: 11, lineHeight: 17 },
  cropGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  cropChip: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  cropChipActive: { backgroundColor: 'rgba(0,255,136,0.12)', borderColor: '#00ff88' },
  cropChipText: { color: p.textMuted, fontSize: 11, fontWeight: '700' },
  cropChipTextActive: { color: '#00ff88' },
  input: { color: p.text, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 12, padding: 13, marginBottom: 12 },
  confirmButton: { padding: 14, borderRadius: 12, backgroundColor: 'rgba(0,255,136,0.12)', borderWidth: 1, borderColor: 'rgba(0,255,136,0.4)', alignItems: 'center', marginBottom: 28 },
  confirmedButton: { backgroundColor: '#00ff88' },
  confirmText: { color: '#00ff88', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  capturePanel: { padding: 22, borderRadius: 18, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, alignItems: 'center', marginBottom: 18 },
  captureIcon: { color: '#00ff88', fontSize: 42, fontWeight: '300' },
  captureTitle: { color: p.text, fontSize: 16, fontWeight: '900', marginBottom: 6 },
  captureActions: { flexDirection: 'row', gap: 10, marginTop: 18, width: '100%' },
  primary: { backgroundColor: '#00ff88', borderRadius: 12, paddingHorizontal: 15, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', flex: 1 },
  primaryText: { color: '#04120b', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  secondary: { borderWidth: 1, borderColor: '#00ff88', borderRadius: 12, paddingHorizontal: 15, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', flex: 1 },
  secondaryText: { color: '#00ff88', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  previewWrap: { borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: p.border, marginBottom: 18 },
  preview: { width: '100%', height: 250, resizeMode: 'cover' },
  removePhoto: { padding: 12, backgroundColor: '#18251e', alignItems: 'center' },
  removePhotoText: { color: '#ff758b', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  analyzeButton: { padding: 18, borderRadius: 14, backgroundColor: '#00ff88', alignItems: 'center', marginTop: 4 },
  analyzeText: { color: '#04120b', fontSize: 12, fontWeight: '900', letterSpacing: 1.2 },
  disabled: { opacity: 0.35 },
  errorCard: { padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,59,92,0.12)', borderWidth: 1, borderColor: '#ff3b5c', marginBottom: 12 },
  errorText: { color: '#ff8294', fontSize: 12, lineHeight: 18 },
  footerNote: { color: p.textDim, fontSize: 10, lineHeight: 16, marginTop: 14 },
  cameraRoot: { flex: 1, backgroundColor: '#000' },
  cameraTop: { position: 'absolute', top: 58, left: 20, right: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cameraBack: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  cameraBackText: { color: '#fff', fontSize: 28, lineHeight: 30 },
  cameraTitle: { color: '#fff', fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  cameraFrame: { position: 'absolute', top: '23%', left: '10%', right: '10%', height: '48%', borderWidth: 2, borderColor: '#00ff88', borderRadius: 22, alignItems: 'center', justifyContent: 'flex-end' },
  frameHint: { color: '#00ff88', backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, marginBottom: 12, fontSize: 10, fontWeight: '800' },
  shutter: { position: 'absolute', bottom: 48, alignSelf: 'center', width: 78, height: 78, borderRadius: 39, borderWidth: 3, borderColor: '#00ff88', backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#00ff88' },
  resultBackdrop: { flex: 1 },
  resultTitle: { color: '#fff', fontSize: 32, fontWeight: '900', marginTop: 8 },
  scientific: { color: '#a8b9ae', fontSize: 13, fontStyle: 'italic', marginTop: 3 },
  confidence: { color: '#00ff88', fontSize: 10, fontWeight: '900', letterSpacing: 1.2, marginTop: 12, marginBottom: 16 },
  contextCard: { padding: 15, borderRadius: 14, backgroundColor: 'rgba(0,255,136,0.1)', borderWidth: 1, borderColor: 'rgba(0,255,136,0.35)', marginBottom: 14 },
  card: { padding: 16, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', marginBottom: 12 },
  cardLabel: { color: '#00ff88', fontSize: 10, fontWeight: '900', letterSpacing: 1.3, marginBottom: 8 },
  cardValue: { color: '#fff', fontSize: 18, fontWeight: '900', marginBottom: 3 },
  body: { color: '#e5eee8', fontSize: 12, lineHeight: 19 },
  resultImage: { width: '100%', height: 210, borderRadius: 14, marginBottom: 14 },
  predictionRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  predictionName: { color: '#fff', fontSize: 12, flex: 1 },
  predictionPct: { color: '#00ff88', fontSize: 12, fontWeight: '900' },
  warningCard: { padding: 14, borderRadius: 12, backgroundColor: 'rgba(255,179,0,0.12)', borderWidth: 1, borderColor: '#ffb300', marginBottom: 12 },
  warningTitle: { color: '#ffb300', fontSize: 10, fontWeight: '900', marginBottom: 6, letterSpacing: 1 },
  disclaimer: { color: '#9eaaa2', fontSize: 10, lineHeight: 16, marginVertical: 10 },
});
