import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

const FALLBACK_CROPS = [
  { key: 'maize', label: 'Maize' },
  { key: 'cassava', label: 'Cassava' },
  { key: 'rice', label: 'Rice' },
  { key: 'yam', label: 'Yam' },
  { key: 'tomato', label: 'Tomato' },
  { key: 'cowpea', label: 'Cowpea' },
  { key: 'plantain', label: 'Plantain' },
  { key: 'sorghum', label: 'Sorghum' },
  { key: 'groundnut', label: 'Groundnut' },
  { key: 'cocoa', label: 'Cocoa' },
  { key: 'oil_palm', label: 'Oil palm' },
  { key: 'pepper', label: 'Pepper' },
  { key: 'okra', label: 'Okra' },
  { key: 'soybean', label: 'Soybean' },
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
  identification_status?: string;
  identification_note?: string;
  top_species_id?: string | null;
  leaf_morphology?: { class?: string; description?: string; visual_evidence?: string[] };
  growth_stage_assessment?: { stage?: string; confidence?: number; visual_evidence?: string[] };
  chemical_recommendations?: Array<Record<string, any>>;
  registered_product_options?: Array<Record<string, any>>;
  chemical_status?: string;
  management?: Record<string, any>;
  threat?: Record<string, any>;
  vision_analysis?: Record<string, any>;
};

type LocationInfo = {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  country: string;
  state: string;
  lga: string;
  community: string;
  town: string;
  countryCode: string;
};

function pretty(value: any): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
      .join('\n');
  }
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(
        ([k, v]) =>
          `${k.replace(/_/g, ' ')}: ${typeof v === 'string' ? v : JSON.stringify(v)}`
      )
      .join('\n');
  }
  return String(value);
}

const C = {
  bg: '#F3F7F4',
  bgAccent: '#E7F1EA',
  card: 'rgba(255,255,255,0.88)',
  cardSolid: '#FFFFFF',
  sageCard: '#ECF4EE',
  border: '#D5E3D8',
  borderStrong: '#B7CEBC',
  emerald: '#0B7A4B',
  emeraldDark: '#075835',
  emeraldSoft: '#E2F3EA',
  ink: '#102419',
  inkMuted: '#4E6557',
  inkDim: '#7C9385',
  amberBg: '#FFF8E6',
  amberBorder: '#F2C96B',
  amberText: '#7D5400',
  dangerBg: '#FFF0F2',
  dangerBorder: '#F5B5BF',
  dangerText: '#9E1F34',
};

export default function WeedIDScreen() {
  const router = useRouter();
  const { user, scansRemaining, refreshScans } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [cameraMode, setCameraMode] = useState<'crop' | 'weed' | null>(null);

  const [cropImageUri, setCropImageUri] = useState<string | null>(null);
  const [cropName, setCropName] = useState<string>('');
  const [cropScientific, setCropScientific] = useState<string>('');
  const [cropVerificationId, setCropVerificationId] = useState<string | null>(null);
  const [cropVerifying, setCropVerifying] = useState(false);
  const [cropCandidates, setCropCandidates] = useState<any[]>([]);
  const [manualCropOpen, setManualCropOpen] = useState(false);
  const [manualCropText, setManualCropText] = useState('');

  const [weedImageUri, setWeedImageUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<WeedResult | null>(null);

  const [locationInfo, setLocationInfo] = useState<LocationInfo | null>(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusNote, setStatusNote] = useState('');

  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    detectFieldLocation();
  }, []);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.05, duration: 1100, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 1100, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const detectFieldLocation = async () => {
    setLocationBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setStatusNote('Location permission denied. Tap GPS bar to retry.');
        return null;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const reverse = await Location.reverseGeocodeAsync({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
      const place: any = reverse?.[0] || {};
      const detected: LocationInfo = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
        country: place.country || '',
        state: place.region || '',
        lga: place.district || place.subregion || '',
        community: place.subLocality || place.name || '',
        town: place.city || place.subregion || place.district || '',
        countryCode: place.isoCountryCode || '',
      };
      setLocationInfo(detected);
      return detected;
    } catch {
      return null;
    } finally {
      setLocationBusy(false);
    }
  };

  const normalizeUploadImage = async (uri: string) => {
    const normalized = await ImageManipulator.manipulateAsync(
      uri,
      [],
      { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG }
    );
    return normalized.uri;
  };

  const verifyCropFromImage = async (uri: string, declaredOverride?: string) => {
    if (!user) {
      setError('Sign in to verify your crop with DarkmoorAI.');
      return;
    }
    setCropImageUri(uri);
    setCropVerifying(true);
    setError('');
    setStatusNote('DarkmoorAI is verifying your crop...');

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error('Your session has expired. Sign in again.');

      const headers = { Authorization: 'Bearer ' + token };
      const loc = locationInfo || (await detectFieldLocation());

      let catalog: any[] = [];
      try {
        const cropsRes = await fetch(API_BASE + '/weed/crops', { headers });
        if (cropsRes.ok) {
          const cropPayload = await cropsRes.json();
          catalog = cropPayload.crops || [];
        }
      } catch {
      }

      let cropSpeciesId = '';
      if (declaredOverride) {
        const normalized = declaredOverride.trim().toLowerCase();
        const match = catalog.find((item: any) => {
          const names = [item.scientific_name, ...(item.common_names || [])]
            .filter(Boolean)
            .map((name: string) => String(name).toLowerCase());
          return names.some((name: string) =>
            name === normalized || name.includes(normalized) || normalized.includes(name)
          );
        });
        cropSpeciesId = match?.id || '';
      }

      // React Native FormData/File polyfills vary by Expo runtime. Use Expo's
      // native multipart uploader so the image is sent as a real file part.
      const parameters: Record<string, string> = {};
      if (declaredOverride) parameters.declared_crop = declaredOverride.trim();
      if (cropSpeciesId) parameters.crop_species_id = cropSpeciesId;
      if (loc) {
        parameters.latitude = String(loc.latitude);
        parameters.longitude = String(loc.longitude);
        parameters.country = loc.country || '';
        parameters.state = loc.state || '';
        parameters.lga = loc.lga || '';
        parameters.community = loc.community || '';
        parameters.town = loc.town || '';
        parameters.country_code = loc.countryCode || '';
      }

      const jpegUri = await normalizeUploadImage(uri);
      const upload = await FileSystem.uploadAsync(
        API_BASE + '/weed/verify-crop',
        jpegUri,
        {
          httpMethod: 'POST',
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          fieldName: 'image',
          mimeType: 'image/jpeg',
          headers,
          parameters,
        }
      );
      let payload: any = {};
      try {
        payload = JSON.parse(upload.body || '{}');
      } catch {
        throw new Error('Crop verification returned an unreadable server response.');
      }
      if (upload.status < 200 || upload.status >= 300 || !payload.ok) {
        const detail = payload.detail;
        const message = typeof detail === 'string'
          ? detail
          : detail?.coaching?.join?.(' ') || detail?.reason || detail?.error;
        throw new Error(message || payload.error || `Crop verification failed (HTTP ${upload.status}).`);
      }

      if (payload.verification_status === 'mismatch') {
        setCropCandidates(payload.plantnet_candidates || []);
        throw new Error(
          'Photo did not match the selected crop. Retake the photo or pick from the detected matches.'
        );
      }

      if (!['verified', 'manual'].includes(payload.verification_status) ||
          !payload.crop_verification_id) {
        const candidate = payload.plantnet_candidates?.[0];
        const candidateName = typeof candidate === 'string'
          ? candidate
          : candidate?.scientific_name || candidate?.common_name;
        setCropCandidates(payload.plantnet_candidates || []);
        throw new Error(
          candidateName
            ? `DarkmoorAI detected ${candidateName}, but it is not yet matched to GAIA's crop catalogue. Select the crop manually or retake the photo.`
            : 'DarkmoorAI could not confidently match this photo to a crop in GAIA. Select the crop manually or retake the photo.'
        );
      }

      const topSpecies = payload.top_species || {};
      const detectedSci = topSpecies.scientific_name ||
        payload.crop_scientific_name || '';
      const detectedName = topSpecies.common_names?.[0] ||
        payload.crop_common_name || declaredOverride ||
        detectedSci || 'Verified Crop';

      setCropName(detectedName);
      setCropScientific(detectedSci);
      setCropVerificationId(payload.crop_verification_id);
      setCropCandidates(payload.plantnet_candidates || []);
      setStatusNote(`Matched ${detectedName} — routing to Weed Scan...`);

      setTimeout(() => {
        setStep(2);
        setStatusNote('');
      }, 450);
    } catch (e: any) {
      setError(
        e?.message ||
          'DarkmoorAI crop verification failed. Try a clearer leaf photo or choose the crop manually.'
      );
      setStatusNote('');
    } finally {
      setCropVerifying(false);
    }
  };

  const selectManualCrop = async (name: string) => {
    if (!user) {
      setError('Sign in to select a crop.');
      return;
    }
    setCropVerifying(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error('Your session has expired. Sign in again.');
      const form = new FormData();
      form.append('declared_crop', name);
      if (locationInfo?.countryCode) form.append('country_code', locationInfo.countryCode);
      if (locationInfo?.state) form.append('state', locationInfo.state);
      if (locationInfo?.lga) form.append('lga', locationInfo.lga);
      if (locationInfo?.latitude != null) form.append('latitude', String(locationInfo.latitude));
      if (locationInfo?.longitude != null) form.append('longitude', String(locationInfo.longitude));
      const response = await fetch(API_BASE + '/weed/verify-crop', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: form,
      });
      const payload: any = await response.json();
      if (!response.ok || !payload.crop_verification_id || payload.verification_status !== 'manual') {
        throw new Error(payload.detail || 'This crop could not be matched to GAIA’s crop catalogue.');
      }
      setCropName(name);
      setCropScientific(payload.top_species?.scientific_name || '');
      setCropVerificationId(payload.crop_verification_id);
      setCropCandidates([]);
      setStep(2);
      setManualCropOpen(false);
      setStatusNote('');
    } catch (e: any) {
      setError(e?.message || 'Manual crop verification failed.');
    } finally {
      setCropVerifying(false);
    }
  };

  const diagnoseWeed = async (uriOverride?: string) => {
    const targetUri = uriOverride || weedImageUri;
    if (!user) {
      setError('Sign in to use WeedID.');
      return;
    }
    if (!cropVerificationId || !cropName) {
      setStep(1);
      setError('Verify your planted crop first.');
      return;
    }
    if (!targetUri) {
      setError('Take or upload a clear photo of the weed.');
      return;
    }
    if (scansRemaining <= 0) {
      setError('No AI scans remaining. Top up your balance to continue.');
      return;
    }

    setWeedImageUri(targetUri);
    setBusy(true);
    setError('');
    setResult(null);
    setStatusNote('Identifying weed against crop context...');

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error('Your session has expired. Sign in again.');

      const jpegUri = await normalizeUploadImage(targetUri);
      const response = await FileSystem.uploadAsync(
        API_BASE + '/weed/diagnose',
        jpegUri,
        {
          httpMethod: 'POST',
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          fieldName: 'image',
          mimeType: 'image/jpeg',
          headers: { Authorization: 'Bearer ' + token },
          parameters: {
            crop_verification_id: cropVerificationId,
            crop_key: cropScientific || cropName,
            ...(locationInfo?.countryCode ? { country_code: locationInfo.countryCode } : {}),
            ...(locationInfo?.state ? { state_name: locationInfo.state } : {}),
            ...(locationInfo?.lga ? { lga_name: locationInfo.lga } : {}),
            ...(locationInfo?.state ? { region_code: locationInfo.countryCode === 'NG' ? ({
              'Abia':'NG-AB','Adamawa':'NG-AD','Akwa Ibom':'NG-AK','Anambra':'NG-AN','Bauchi':'NG-BA',
              'Bayelsa':'NG-BY','Benue':'NG-BE','Borno':'NG-BO','Cross River':'NG-CR','Delta':'NG-DE',
              'Ebonyi':'NG-EB','Edo':'NG-ED','Ekiti':'NG-EK','Enugu':'NG-EN','Federal Capital Territory':'NG-FC',
              'Gombe':'NG-GO','Imo':'NG-IM','Jigawa':'NG-JI','Kaduna':'NG-KD','Kano':'NG-KN',
              'Katsina':'NG-KT','Kebbi':'NG-KE','Kogi':'NG-KO','Kwara':'NG-KW','Lagos':'NG-LA',
              'Nasarawa':'NG-NA','Niger':'NG-NI','Ogun':'NG-OG','Ondo':'NG-ON','Osun':'NG-OS',
              'Oyo':'NG-OY','Plateau':'NG-PL','Rivers':'NG-RI','Sokoto':'NG-SO','Taraba':'NG-TA',
              'Yobe':'NG-YO','Zamfara':'NG-ZA'
            } as Record<string,string>)[locationInfo.state] || 'NG' : locationInfo.state } : {}),
            ...(locationInfo ? {
              latitude: String(locationInfo.latitude),
              longitude: String(locationInfo.longitude),
            } : {}),
          },
        }
      );

      let payload: any = {};
      try {
        payload = JSON.parse(response.body || '{}');
      } catch {}

      if (response.status < 200 || response.status >= 300) {
        throw new Error(
          payload.error || payload.detail || `Weed diagnosis failed (HTTP ${response.status}).`
        );
      }

      const raw = payload.result || payload.diagnosis || payload.data || payload;
      const plantnetTop = raw.plantnet_top || raw.plantnet_candidates?.[0] || {};
      const topLabel = raw.weed_name || raw.common_name ||
        raw.top_species_label || plantnetTop.common_name ||
        plantnetTop.scientific_name ||
        (typeof plantnetTop === 'string' ? plantnetTop : '');
      const normalized: WeedResult = {
        ...raw,
        weed_name: raw.weed_name || raw.common_name || raw.top_species_label || topLabel,
        common_name: raw.common_name || raw.weed?.common_name || plantnetTop.common_name,
        scientific_name: raw.scientific_name || raw.weed?.scientific_name ||
          raw.top_species_label || plantnetTop.scientific_name,
        top: raw.top || (topLabel ? {
          label: topLabel,
          confidence: raw.confidence ?? (typeof plantnetTop.confidence === 'number'
            ? plantnetTop.confidence * 100
            : typeof plantnetTop.score === 'number' ? plantnetTop.score * 100 : undefined),
        } : undefined),
        predictions: raw.predictions || (topLabel ? [{
          label: topLabel,
          confidence: raw.confidence ?? (typeof plantnetTop.confidence === 'number'
            ? plantnetTop.confidence * 100
            : typeof plantnetTop.score === 'number' ? plantnetTop.score * 100 : undefined),
        }] : []),
        recommendations: raw.recommendations || raw.management,
      };

      if (!topLabel && !normalized.predictions?.length) {
        throw new Error(
          raw.identification_status === 'insufficient_data'
            ? 'DarkmoorAI could not identify a plant in this image. Retake a clear close-up of the weed.'
            : 'GAIA could not identify a plant in this image. Retake the photo in good light.'
        );
      }

      setResult(normalized);
      setStatusNote('');
      await refreshScans().catch(() => {});
    } catch (e: any) {
      setError(e?.message || 'Weed identification failed. Check connection and retry.');
      setStatusNote('');
    } finally {
      setBusy(false);
    }
  };

  const openCameraFor = async (mode: 'crop' | 'weed') => {
    setError('');
    if (!permission?.granted) {
      const granted = await requestPermission();
      if (!granted.granted) {
        setError('Camera permission is required to scan.');
        return;
      }
    }
    setCameraMode(mode);
  };

  const pickImageFor = async (mode: 'crop' | 'weed') => {
    setError('');
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Allow photo-library access to upload an image.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsEditing: true,
      aspect: [4, 5],
    });
    if (!picked.canceled && picked.assets?.[0]?.uri) {
      const uri = picked.assets[0].uri;
      if (mode === 'crop') {
        await verifyCropFromImage(uri);
      } else {
        setWeedImageUri(uri);
        await diagnoseWeed(uri);
      }
    }
  };

  const capturePhoto = async () => {
    if (!cameraRef.current || !cameraMode) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85 });
      const activeMode = cameraMode;
      setCameraMode(null);
      if (photo?.uri) {
        if (activeMode === 'crop') {
          await verifyCropFromImage(photo.uri);
        } else {
          setWeedImageUri(photo.uri);
          await diagnoseWeed(photo.uri);
        }
      }
    } catch (e: any) {
      setError(e?.message || 'Could not capture photo.');
    }
  };

  const resetAll = () => {
    setStep(1);
    setResult(null);
    setError('');
    setStatusNote('');
    setCropImageUri(null);
    setCropName('');
    setCropScientific('');
    setCropVerificationId(null);
    setCropCandidates([]);
    setWeedImageUri(null);
    setCameraMode(null);
    setManualCropOpen(false);
  };

  const gpsSummary = useMemo(() => {
    if (locationBusy) return 'Acquiring field GPS lock...';
    if (!locationInfo) return 'Tap to enable field GPS';
    const area = [locationInfo.community || locationInfo.town, locationInfo.lga, locationInfo.state]
      .filter(Boolean)
      .slice(0, 2)
      .join(' • ');
    return area || `${locationInfo.latitude.toFixed(4)}, ${locationInfo.longitude.toFixed(4)}`;
  }, [locationInfo, locationBusy]);

  const gpsCoords = locationInfo
    ? `${locationInfo.latitude.toFixed(4)}° N, ${locationInfo.longitude.toFixed(4)}° E${
        locationInfo.accuracy ? ` · ±${locationInfo.accuracy.toFixed(1)}m` : ''
      }`
    : 'Automatic reverse geocoding enabled';

  const identifiedName =
    result?.weed_name ||
    result?.common_name ||
    result?.top?.label ||
    result?.label ||
    result?.scientific_name ||
    'Unidentified weed';
  const scientificName =
    result?.scientific_name && result.scientific_name !== identifiedName
      ? result.scientific_name
      : '';
  const confidence = result?.top?.confidence ?? result?.confidence;
  const advice = result?.control_advice ?? result?.recommendations;
  const identificationStatus = (result as any)?.identification_status || 'unassessed';

  if (cameraMode) {
    return (
      <View style={styles.cameraRoot}>
        <StatusBar barStyle="light-content" />
        <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
        <View style={styles.cameraTopBar}>
          <Pressable onPress={() => setCameraMode(null)} style={styles.cameraIconBtn}>
            <Text style={styles.cameraIconText}>×</Text>
          </Pressable>
          <View style={styles.cameraBadge}>
            <Text style={styles.cameraBadgeText}>
              {cameraMode === 'crop' ? 'STEP 01 · DARKMOORAI CROP SCAN' : 'STEP 02 · WEED SCAN'}
            </Text>
          </View>
          <View style={{ width: 42 }} />
        </View>

        <View style={styles.cameraReticle}>
          <View style={[styles.corner, styles.cTL]} />
          <View style={[styles.corner, styles.cTR]} />
          <View style={[styles.corner, styles.cBL]} />
          <View style={[styles.corner, styles.cBR]} />
          <View style={styles.reticlePill}>
            <Text style={styles.reticlePillText}>
              {cameraMode === 'crop'
                ? 'Frame a healthy leaf of your planted crop'
                : 'Center one weed leaf clearly inside frame'}
            </Text>
          </View>
        </View>

        <View style={styles.cameraBottomBar}>
          <Pressable onPress={() => { const m = cameraMode; setCameraMode(null); pickImageFor(m); }} style={styles.cameraGalleryBtn}>
            <Text style={styles.cameraGalleryText}>GALLERY</Text>
          </Pressable>
          <Pressable onPress={capturePhoto} style={styles.cameraShutterOuter}>
            <View style={styles.cameraShutterInner} />
          </Pressable>
          <View style={{ width: 72 }} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />
      <LinearGradient colors={['#EAF3EC', '#F4F8F5', '#E8F2EB']} style={StyleSheet.absoluteFill} />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.headerBackBtn}>
            <Text style={styles.headerBackText}>‹</Text>
          </Pressable>
          <View style={styles.brandWrap}>
            <View style={styles.brandDot} />
            <Text style={styles.brandTitle}>GAIA WeedID</Text>
          </View>
          <View style={styles.scanChip}>
            <Text style={styles.scanChipText}>{scansRemaining ?? 0} SCANS</Text>
          </View>
        </View>

        <Pressable onPress={detectFieldLocation} style={styles.gpsStrip}>
          <View style={styles.gpsIconWrap}>
            {locationBusy ? (
              <ActivityIndicator size="small" color={C.emerald} />
            ) : (
              <Text style={styles.gpsIcon}>⌖</Text>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.gpsPrimary} numberOfLines={1}>
              {locationInfo ? `GPS: ${gpsSummary}` : gpsSummary}
            </Text>
            <Text style={styles.gpsSecondary} numberOfLines={1}>
              {gpsCoords}
            </Text>
          </View>
          <View style={[styles.gpsStatusPill, locationInfo && styles.gpsStatusPillActive]}>
            <Text style={[styles.gpsStatusText, locationInfo && styles.gpsStatusTextActive]}>
              {locationInfo ? 'LOCKED' : 'RETRY'}
            </Text>
          </View>
        </Pressable>

        <View style={styles.stepperCard}>
          <Pressable
            onPress={() => {
              setResult(null);
              setStep(1);
            }}
            style={styles.stepItem}
          >
            <View style={[styles.stepCircle, step >= 1 && styles.stepCircleActive]}>
              <Text style={[styles.stepCircleText, step >= 1 && styles.stepCircleTextActive]}>
                {cropVerificationId ? '✓' : '1'}
              </Text>
            </View>
            <Text style={styles.stepTitle}>Crop Verification</Text>
            <Text style={styles.stepSub} numberOfLines={1}>
              {cropName || 'DarkmoorAI auto-ID'}
            </Text>
          </Pressable>

          <View style={[styles.stepConnector, cropVerificationId && styles.stepConnectorActive]} />

          <Pressable
            onPress={() => {
              if (cropVerificationId) setStep(2);
            }}
            style={styles.stepItem}
          >
            <View
              style={[
                styles.stepCircle,
                step === 2 && styles.stepCircleActive,
                !cropVerificationId && styles.stepCircleLocked,
              ]}
            >
              <Text
                style={[
                  styles.stepCircleText,
                  step === 2 && styles.stepCircleTextActive,
                ]}
              >
                2
              </Text>
            </View>
            <Text style={styles.stepTitle}>Weed Analysis</Text>
            <Text style={styles.stepSub} numberOfLines={1}>
              {result ? identifiedName : 'ID & Severity'}
            </Text>
          </Pressable>
        </View>

        {statusNote ? (
          <View style={styles.statusBanner}>
            <ActivityIndicator size="small" color={C.emerald} />
            <Text style={styles.statusBannerText}>{statusNote}</Text>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {result ? (
          <>
            <View style={styles.heroCard}>
              {weedImageUri ? (
                <View style={styles.heroImageWrap}>
                  <Image source={{ uri: weedImageUri }} style={styles.heroImage} />
                  <View style={styles.detectionOverlay}>
                    <Text style={styles.detectionLabel}>
                      {result.top_species_id ? 'GAIA WEED MATCH' : 'BOTANICAL CANDIDATE · REVIEW REQUIRED'}
                    </Text>
                    <Text style={styles.detectionName}>{identifiedName}</Text>
                    <Text style={styles.detectionMeta}>
                      {scientificName ? `${scientificName} · ` : ''}
                      {typeof confidence === 'number' ? `${confidence.toFixed(1)}% Confidence` : ''}
                    </Text>
                  </View>
                </View>
              ) : null}
              <View style={styles.partnerRow}>
                <Text style={styles.partnerText}>Crop Context: {cropName}</Text>
                <View style={styles.verifiedTag}>
                  <Text style={styles.verifiedTagText}>
                    {result.top_species_id ? 'GAIA KNOWLEDGE MATCH' : 'REVIEW REQUIRED'}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.metricGrid}>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>Confidence</Text>
                <Text style={styles.metricValue}>
                  {typeof confidence === 'number' ? `${confidence.toFixed(1)}%` : '—'}
                </Text>
                <Text style={styles.metricSub}>
                  {identificationStatus.replace(/_/g, ' ')}
                </Text>
              </View>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>Crop Context</Text>
                <Text style={styles.metricValue} numberOfLines={1}>
                  {cropName}
                </Text>
                <Text style={styles.metricSub}>{cropScientific || 'Verified host'}</Text>
              </View>
            </View>

            {result.identification_note ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>IDENTIFICATION LIMITATION</Text>
                <Text style={styles.infoBody}>{result.identification_note}</Text>
              </View>
            ) : null}

            {result.leaf_morphology ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>LEAF MORPHOLOGY · DEEPSEEK VISION</Text>
                <Text style={styles.infoBody}>
                  {String(result.leaf_morphology.class || 'Uncertain').replace(/_/g, ' ').toUpperCase()}
                  {result.leaf_morphology.description ? '\n' + result.leaf_morphology.description : ''}
                  {result.leaf_morphology.visual_evidence?.length ? '\n' + result.leaf_morphology.visual_evidence.join('\n') : ''}
                </Text>
              </View>
            ) : null}

            {result.growth_stage_assessment ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>WEED GROWTH STAGE · DEEPSEEK VISION</Text>
                <Text style={styles.infoBody}>
                  {String(result.growth_stage_assessment.stage || 'Uncertain').replace(/_/g, ' ')}
                  {typeof result.growth_stage_assessment.confidence === 'number' ? ` · ${result.growth_stage_assessment.confidence}% assessment confidence` : ''}
                  {result.growth_stage_assessment.visual_evidence?.length ? '\n' + result.growth_stage_assessment.visual_evidence.join('\n') : ''}
                </Text>
              </View>
            ) : null}

            {result.threat ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>CROP THREAT ASSESSMENT</Text>
                <Text style={styles.infoBody}>{pretty(result.threat)}</Text>
              </View>
            ) : null}

            {result.chemical_recommendations?.length ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>REGISTERED PRODUCT · LOCAL STOCK VERIFIED</Text>
                <Text style={styles.infoBody}>{pretty(result.chemical_recommendations)}</Text>
                <Text style={styles.metricSub}>Stock records are location- and time-bound. Confirm the supplier still has stock and follow the exact approved label. GAIA does not invent application rates.</Text>
              </View>
            ) : (
              <View style={styles.warningCard}>
                <Text style={styles.warningKicker}>CHEMICAL RECOMMENDATION STATUS</Text>
                <Text style={styles.warningBody}>
                  {result.chemical_status === 'not_assessed' || !result.vision_analysis?.image_analyzed
                    ? 'DeepSeek Vision analysis did not complete. Chemical advice was not assessed; retake the image or retry later.'
                    : result.chemical_status === 'country_unknown'
                    ? 'Country not established. GAIA will not recommend a pesticide until jurisdiction is known.'
                    : result.chemical_status === 'registry_data_unavailable'
                    ? 'The country pesticide registry has not yet been populated with verified product labels. GAIA cannot safely name a chemical to buy yet.'
                    : result.chemical_status === 'registered_but_stock_unverified'
                    ? 'A registered product may match this crop, weed and growth stage, but GAIA has no current verified supplier stock in this LGA. Do not treat it as available to buy.'
                    : 'No current country-registered product with a verified crop, weed and growth-stage label match was found. Do not select a herbicide based on an AI guess.'}
                </Text>
                {result.registered_product_options?.length ? (
                  <Text style={styles.metricSub}>Registration records found (local stock not verified): {pretty(result.registered_product_options)}</Text>
                ) : null}
              </View>
            )}

            {result.prevention?.length ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>PREVENTION · STOP RE-INFESTATION</Text>
                <Text style={styles.infoBody}>{pretty(result.prevention)}</Text>
              </View>
            ) : null}

            {result.management ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>INTEGRATED WEED CONTROL</Text>
                <Text style={styles.infoBody}>{pretty(result.management)}</Text>
              </View>
            ) : null}

            {result.vision_analysis ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>VISION ANALYSIS PROVENANCE</Text>
                <Text style={styles.infoBody}>{pretty(result.vision_analysis)}</Text>
              </View>
            ) : null}

            {advice ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>RECOMMENDED ACTION</Text>
                <Text style={styles.infoBody}>{pretty(advice)}</Text>
              </View>
            ) : null}

            {result.prevention ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>PREVENTION</Text>
                <Text style={styles.infoBody}>{pretty(result.prevention)}</Text>
              </View>
            ) : null}

            {result.competition ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>CROP COMPETITION</Text>
                <Text style={styles.infoBody}>{pretty(result.competition)}</Text>
              </View>
            ) : null}

            {result.lifecycle ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>LIFE CYCLE</Text>
                <Text style={styles.infoBody}>{pretty(result.lifecycle)}</Text>
              </View>
            ) : null}

            {result.predictions?.length ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardKicker}>ALTERNATIVE MATCHES</Text>
                {result.predictions.slice(0, 5).map((p, i) => (
                  <View key={i} style={styles.predRow}>
                    <Text style={styles.predName}>{p.label || 'Candidate'}</Text>
                    <Text style={styles.predPct}>
                      {typeof p.confidence === 'number' ? `${p.confidence.toFixed(1)}%` : '—'}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {result.toxicity ? (
              <View style={styles.warningCard}>
                <Text style={styles.warningKicker}>SAFETY NOTE</Text>
                <Text style={styles.warningBody}>{result.toxicity}</Text>
              </View>
            ) : null}

            <Pressable onPress={resetAll} style={styles.primaryCta}>
              <Text style={styles.primaryCtaText}>START NEW FIELD SCAN</Text>
            </Pressable>
          </>
        ) : step === 1 ? (
          <>
            <View style={styles.heroCard}>
              <View style={styles.viewfinderBox}>
                {cropImageUri ? (
                  <Image source={{ uri: cropImageUri }} style={styles.heroImage} />
                ) : (
                  <View style={styles.emptyViewfinder}>
                    <View style={[styles.vCorner, styles.cTL]} />
                    <View style={[styles.vCorner, styles.cTR]} />
                    <View style={[styles.vCorner, styles.cBL]} />
                    <View style={[styles.vCorner, styles.cBR]} />
                    <Text style={styles.emptyIcon}>🌿</Text>
                    <Text style={styles.emptyTitle}>Scan your planted crop</Text>
                    <Text style={styles.emptySub}>
                      DarkmoorAI will identify your crop, lock your GPS field, and route you straight to Weed Scan.
                    </Text>
                  </View>
                )}
                {cropVerifying ? (
                  <View style={styles.loadingOverlay}>
                    <ActivityIndicator size="large" color="#FFFFFF" />
                    <Text style={styles.loadingOverlayText}>DarkmoorAI is identifying your crop...</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.actionRow}>
                <Pressable onPress={() => openCameraFor('crop')} style={styles.primaryCtaFlex}>
                  <Text style={styles.primaryCtaText}>OPEN CAMERA</Text>
                </Pressable>
                <Pressable onPress={() => pickImageFor('crop')} style={styles.secondaryCtaFlex}>
                  <Text style={styles.secondaryCtaText}>UPLOAD PHOTO</Text>
                </Pressable>
              </View>
            </View>

            <Pressable
              onPress={() => setManualCropOpen((v) => !v)}
              style={styles.fallbackToggle}
            >
              <Text style={styles.fallbackToggleText}>
                {manualCropOpen ? 'Hide manual crop selection' : 'No crop photo? Select crop manually ›'}
              </Text>
            </Pressable>

            {manualCropOpen ? (
              <View style={styles.infoCard}>
                <View style={styles.chipWrap}>
                  {FALLBACK_CROPS.map((item) => (
                    <Pressable
                      key={item.key}
                      onPress={() => {
                        void selectManualCrop(item.label);
                      }}
                      style={styles.cropChip}
                    >
                      <Text style={styles.cropChipText}>{item.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.manualRow}>
                  <TextInput
                    value={manualCropText}
                    onChangeText={setManualCropText}
                    placeholder="Or type crop name..."
                    placeholderTextColor={C.inkDim}
                    style={styles.manualInput}
                  />
                  <Pressable
                    onPress={() => {
                      if (!manualCropText.trim()) return;
                      void selectManualCrop(manualCropText.trim());
                    }}
                    style={styles.manualGoBtn}
                  >
                    <Text style={styles.manualGoText}>GO</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </>
        ) : (
          <>
            <View style={styles.heroCard}>
              <View style={styles.confirmedCropBar}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.confirmedKicker}>VERIFIED HOST CROP</Text>
                  <Text style={styles.confirmedName}>
                    {cropName} {cropScientific ? `(${cropScientific})` : ''}
                  </Text>
                </View>
                <Pressable onPress={() => setStep(1)} style={styles.changeCropBtn}>
                  <Text style={styles.changeCropText}>CHANGE</Text>
                </Pressable>
              </View>

              <View style={styles.viewfinderBox}>
                {weedImageUri ? (
                  <Image source={{ uri: weedImageUri }} style={styles.heroImage} />
                ) : (
                  <View style={styles.emptyViewfinder}>
                    <View style={[styles.vCorner, styles.cTL]} />
                    <View style={[styles.vCorner, styles.cTR]} />
                    <View style={[styles.vCorner, styles.cBL]} />
                    <View style={[styles.vCorner, styles.cBR]} />
                    <Text style={styles.emptyIcon}>🔍</Text>
                    <Text style={styles.emptyTitle}>Upload or scan the weed</Text>
                    <Text style={styles.emptySub}>
                      Capture one weed clearly against the soil or leaf background for accurate DarkmoorAI identification.
                    </Text>
                  </View>
                )}
                {busy ? (
                  <View style={styles.loadingOverlay}>
                    <ActivityIndicator size="large" color="#FFFFFF" />
                    <Text style={styles.loadingOverlayText}>Running WeedID diagnosis...</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.actionRow}>
                <Pressable onPress={() => openCameraFor('weed')} style={styles.primaryCtaFlex}>
                  <Text style={styles.primaryCtaText}>SCAN WEED</Text>
                </Pressable>
                <Pressable onPress={() => pickImageFor('weed')} style={styles.secondaryCtaFlex}>
                  <Text style={styles.secondaryCtaText}>UPLOAD WEED</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.metricGrid}>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>Step Status</Text>
                <Text style={styles.metricValue}>Ready</Text>
                <Text style={styles.metricSub}>Crop context locked</Text>
              </View>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>Location</Text>
                <Text style={styles.metricValue} numberOfLines={1}>
                  {locationInfo?.state || locationInfo?.town || 'GPS'}
                </Text>
                <Text style={styles.metricSub}>{locationInfo?.lga || 'Auto-tagged'}</Text>
              </View>
            </View>
          </>
        )}

        <View style={{ height: 110 }} />
      </ScrollView>

      <View style={styles.dockWrap}>
        <Pressable
          onPress={() => pickImageFor(step === 1 ? 'crop' : 'weed')}
          style={styles.dockItem}
        >
          <Text style={styles.dockIcon}>🖼</Text>
          <Text style={styles.dockLabel}>Gallery</Text>
        </Pressable>

        <Pressable
          onPress={() => setStep(1)}
          style={styles.dockItem}
        >
          <Text style={styles.dockIcon}>🌿</Text>
          <Text style={styles.dockLabel}>Crop</Text>
        </Pressable>

        <Animated.View style={{ transform: [{ scale: pulse }] }}>
          <Pressable
            onPress={() => openCameraFor(step === 1 ? 'crop' : 'weed')}
            style={styles.dockShutter}
          >
            <Text style={styles.dockShutterIcon}>⌖</Text>
          </Pressable>
        </Animated.View>

        <Pressable onPress={detectFieldLocation} style={styles.dockItem}>
          <Text style={styles.dockIcon}>📍</Text>
          <Text style={styles.dockLabel}>Field Map</Text>
        </Pressable>

        <Pressable onPress={resetAll} style={styles.dockItem}>
          <Text style={styles.dockIcon}>↺</Text>
          <Text style={styles.dockLabel}>Reset</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: Platform.OS === 'ios' ? 58 : 42,
    paddingBottom: 24,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  headerBackBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  headerBackText: { fontSize: 24, color: C.ink, lineHeight: 26, fontWeight: '600' },
  brandWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.emerald },
  brandTitle: { fontSize: 19, fontWeight: '800', color: C.ink, letterSpacing: -0.4 },
  scanChip: { backgroundColor: C.emeraldSoft, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: C.borderStrong },
  scanChipText: { fontSize: 10, fontWeight: '800', color: C.emeraldDark, letterSpacing: 0.6 },
  gpsStrip: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 18, padding: 12, borderWidth: 1, borderColor: C.border, marginBottom: 14, gap: 10, shadowColor: '#0B3A23', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  gpsIconWrap: { width: 36, height: 36, borderRadius: 12, backgroundColor: C.emeraldSoft, alignItems: 'center', justifyContent: 'center' },
  gpsIcon: { fontSize: 18, color: C.emerald, fontWeight: '700' },
  gpsPrimary: { fontSize: 13, fontWeight: '700', color: C.ink },
  gpsSecondary: { fontSize: 11, color: C.inkMuted, marginTop: 2 },
  gpsStatusPill: { backgroundColor: C.sageCard, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10 },
  gpsStatusPillActive: { backgroundColor: C.emeraldSoft },
  gpsStatusText: { fontSize: 9, fontWeight: '800', color: C.inkMuted, letterSpacing: 0.6 },
  gpsStatusTextActive: { color: C.emeraldDark },
  stepperCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16, borderWidth: 1, borderColor: C.border, marginBottom: 14 },
  stepItem: { flex: 1, alignItems: 'center' },
  stepCircle: { width: 28, height: 28, borderRadius: 14, backgroundColor: C.sageCard, borderWidth: 1, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  stepCircleActive: { backgroundColor: C.emerald, borderColor: C.emerald },
  stepCircleLocked: { opacity: 0.55 },
  stepCircleText: { fontSize: 12, fontWeight: '800', color: C.inkMuted },
  stepCircleTextActive: { color: '#FFFFFF' },
  stepTitle: { fontSize: 12, fontWeight: '700', color: C.ink },
  stepSub: { fontSize: 10, color: C.inkMuted, marginTop: 2 },
  stepConnector: { height: 2, width: 34, backgroundColor: C.border, marginBottom: 26, borderRadius: 2 },
  stepConnectorActive: { backgroundColor: C.emerald },
  statusBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.emeraldSoft, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.borderStrong, marginBottom: 12 },
  statusBannerText: { fontSize: 12, fontWeight: '600', color: C.emeraldDark, flex: 1 },
  errorCard: { backgroundColor: C.dangerBg, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.dangerBorder, marginBottom: 12 },
  errorText: { fontSize: 12, color: C.dangerText, lineHeight: 17, fontWeight: '600' },
  heroCard: { backgroundColor: C.cardSolid, borderRadius: 24, padding: 14, borderWidth: 1, borderColor: C.border, marginBottom: 14, shadowColor: '#0B3A23', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  confirmedCropBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.sageCard, borderRadius: 14, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: C.border },
  confirmedKicker: { fontSize: 9, fontWeight: '800', color: C.emerald, letterSpacing: 0.8 },
  confirmedName: { fontSize: 14, fontWeight: '800', color: C.ink, marginTop: 2 },
  changeCropBtn: { backgroundColor: '#FFFFFF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: C.borderStrong },
  changeCropText: { fontSize: 10, fontWeight: '800', color: C.emeraldDark },
  viewfinderBox: { height: 280, borderRadius: 18, overflow: 'hidden', backgroundColor: C.sageCard, borderWidth: 1, borderColor: C.border, marginBottom: 12 },
  heroImageWrap: { height: 260, borderRadius: 18, overflow: 'hidden', marginBottom: 10 },
  heroImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  emptyViewfinder: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  emptyIcon: { fontSize: 38, marginBottom: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: C.ink, marginBottom: 6, textAlign: 'center' },
  emptySub: { fontSize: 12, color: C.inkMuted, textAlign: 'center', lineHeight: 18 },
  loadingOverlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(11, 58, 35, 0.72)', alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingOverlayText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  detectionOverlay: { position: 'absolute', left: 12, right: 12, bottom: 12, backgroundColor: 'rgba(16, 36, 25, 0.78)', borderRadius: 14, padding: 12 },
  detectionLabel: { fontSize: 9, fontWeight: '800', color: '#7CFFBE', letterSpacing: 1 },
  detectionName: { fontSize: 18, fontWeight: '800', color: '#FFFFFF', marginTop: 2 },
  detectionMeta: { fontSize: 11, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  partnerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  partnerText: { fontSize: 12, fontWeight: '700', color: C.inkMuted },
  verifiedTag: { backgroundColor: C.emeraldSoft, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  verifiedTagText: { fontSize: 10, fontWeight: '800', color: C.emeraldDark },
  actionRow: { flexDirection: 'row', gap: 10 },
  primaryCtaFlex: { flex: 1, backgroundColor: C.emerald, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  secondaryCtaFlex: { flex: 1, backgroundColor: C.sageCard, borderRadius: 14, paddingVertical: 15, alignItems: 'center', borderWidth: 1, borderColor: C.borderStrong },
  primaryCta: { backgroundColor: C.emerald, borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginTop: 4 },
  primaryCtaText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  secondaryCtaText: { color: C.emeraldDark, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  metricGrid: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  metricCard: { flex: 1, backgroundColor: C.card, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: C.border },
  metricLabel: { fontSize: 11, fontWeight: '700', color: C.inkMuted },
  metricValue: { fontSize: 18, fontWeight: '800', color: C.ink, marginTop: 4 },
  metricSub: { fontSize: 10, color: C.inkDim, marginTop: 2 },
  infoCard: { backgroundColor: C.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.border, marginBottom: 12 },
  cardKicker: { fontSize: 10, fontWeight: '800', color: C.emerald, letterSpacing: 0.9, marginBottom: 8 },
  infoBody: { fontSize: 13, color: C.ink, lineHeight: 20 },
  predRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.border },
  predName: { fontSize: 13, color: C.ink, flex: 1, fontWeight: '600' },
  predPct: { fontSize: 13, color: C.emeraldDark, fontWeight: '800' },
  warningCard: { backgroundColor: C.amberBg, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.amberBorder, marginBottom: 12 },
  warningKicker: { fontSize: 10, fontWeight: '800', color: C.amberText, letterSpacing: 0.8, marginBottom: 4 },
  warningBody: { fontSize: 12, color: C.amberText, lineHeight: 18 },
  fallbackToggle: { alignItems: 'center', paddingVertical: 10, marginBottom: 6 },
  fallbackToggleText: { fontSize: 12, fontWeight: '700', color: C.emeraldDark },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  cropChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: C.sageCard, borderWidth: 1, borderColor: C.border },
  cropChipText: { fontSize: 12, fontWeight: '700', color: C.ink },
  manualRow: { flexDirection: 'row', gap: 8 },
  manualInput: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: C.borderStrong, paddingHorizontal: 12, paddingVertical: 10, color: C.ink, fontSize: 13 },
  manualGoBtn: { backgroundColor: C.emerald, borderRadius: 12, paddingHorizontal: 18, justifyContent: 'center' },
  manualGoText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  dockWrap: { position: 'absolute', left: 14, right: 14, bottom: Platform.OS === 'ios' ? 24 : 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', backgroundColor: 'rgba(255,255,255,0.94)', borderRadius: 28, paddingVertical: 10, paddingHorizontal: 8, borderWidth: 1, borderColor: C.border, shadowColor: '#0B3A23', shadowOpacity: 0.14, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
  dockItem: { alignItems: 'center', width: 58 },
  dockIcon: { fontSize: 18, marginBottom: 2 },
  dockLabel: { fontSize: 10, fontWeight: '700', color: C.inkMuted },
  dockShutter: { width: 60, height: 60, borderRadius: 30, backgroundColor: C.emerald, alignItems: 'center', justifyContent: 'center', marginTop: -22, borderWidth: 4, borderColor: '#FFFFFF', shadowColor: C.emerald, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  dockShutterIcon: { fontSize: 26, color: '#FFFFFF', fontWeight: '600' },
  vCorner: { position: 'absolute', width: 22, height: 22, borderColor: C.emerald },
  corner: { position: 'absolute', width: 28, height: 28, borderColor: '#7CFFBE' },
  cTL: { top: 14, left: 14, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 8 },
  cTR: { top: 14, right: 14, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 8 },
  cBL: { bottom: 14, left: 14, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 8 },
  cBR: { bottom: 14, right: 14, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 8 },
  cameraRoot: { flex: 1, backgroundColor: '#000' },
  cameraTopBar: { position: 'absolute', top: Platform.OS === 'ios' ? 56 : 38, left: 20, right: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cameraIconBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  cameraIconText: { color: '#FFFFFF', fontSize: 28, lineHeight: 30 },
  cameraBadge: { backgroundColor: 'rgba(11,122,75,0.88)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  cameraBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.9 },
  cameraReticle: { position: 'absolute', top: '22%', left: '9%', right: '9%', height: '48%', alignItems: 'center', justifyContent: 'flex-end' },
  reticlePill: { backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, marginBottom: 14 },
  reticlePillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  cameraBottomBar: { position: 'absolute', bottom: 44, left: 24, right: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cameraGalleryBtn: { backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  cameraGalleryText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  cameraShutterOuter: { width: 78, height: 78, borderRadius: 39, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(11,122,75,0.4)' },
  cameraShutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#FFFFFF' },
});
