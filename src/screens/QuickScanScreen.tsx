import React, { useRef, useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, Pressable, Image, ActivityIndicator,
  ScrollView, Modal, FlatList,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useTheme } from '../theme';
import { useAuth } from '../store/auth';
import { supabase } from '../api/supabase';
import { qualityCheck } from '../api/quality';
import * as FileSystem from 'expo-file-system/legacy';

type Stage =
  | 'camera'         // initial — camera open
  | 'preview'        // image captured, user decides what to do
  | 'checking'       // L1 quality gate running
  | 'identifying'    // L2 crop ID running
  | 'confirm_crop'   // L2 returned medium confidence — user confirms
  | 'error'          // L1/L2 failed — retry or manual
  | 'manual_pick'    // user wants to skip auto and pick crop manually
  | 'proceeding';    // handing off to DiagnoseScreen

interface Suggestion {
  crop_key: string | null;
  scientific_name: string;
  common_names: string[];
  score: number;
  supported: boolean;
}

const API_BASE = 'https://gaia-api-xuly.onrender.com';

// Map crop_key → tab config key used by DiagnoseScreen
const CROP_TO_TAB: Record<string, string> = {
  maize: 'crops', rice: 'crops', wheat: 'crops', sorghum: 'crops',
  pearl_millet: 'crops', barley: 'crops', cassava: 'crops', potato: 'crops',
  yam: 'crops', sweet_potato: 'crops', soybean: 'crops', cowpea: 'crops',
  groundnut: 'crops', common_bean: 'crops', chickpea: 'crops',
  oil_palm: 'crops', rapeseed: 'crops', sunflower: 'crops', cocoa: 'crops',
  coffee_arabica: 'crops', sugarcane: 'crops', cotton: 'crops',
  tomato: 'crops', chili_pepper: 'crops', onion: 'crops', cabbage: 'crops',
  okra: 'crops', banana_plantain: 'crops', mango: 'crops', citrus_sweet: 'crops',
};

export default function QuickScanScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const { user, scansRemaining } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();

  const [stage, setStage] = useState<Stage>('camera');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [detectedCrop, setDetectedCrop] = useState<string | null>(null);
  const [detectedName, setDetectedName] = useState<string>('');
  const [detectedScore, setDetectedScore] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [cropOptions, setCropOptions] = useState<Array<{crop_key:string;common_name:string;scientific_name:string}>>([]);

  const cameraRef = useRef<CameraView>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        const response = await fetch(API_BASE + '/identity/crops', {
          headers: { Authorization: 'Bearer ' + session.access_token },
        });
        if (!response.ok) return;
        const payload = await response.json();
        if (active && Array.isArray(payload.items)) setCropOptions(payload.items);
      } catch (e) {
        console.warn('[CropID] canonical crop catalogue unavailable; using offline fallback', e);
      }
    })();
    return () => { active = false; };
  }, []);

  const requestCamera = async (): Promise<boolean> => {
    if (permission?.granted) return true;
    const r = await requestPermission();
    return !!r.granted;
  };

  const shoot = async () => {
    if (!(await requestCamera()) || !cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.75 });
      if (photo?.uri) {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        setImageUri(photo.uri);
        setStage('preview');
        setError('');
        setSuggestions([]);
        setDetectedCrop(null);
      }
    } catch (e: any) {
      setError(e?.message ?? 'Capture failed');
    }
  };

  const pickFromGallery = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.75,
      allowsEditing: false,
    });
    if (!r.canceled && r.assets[0]?.uri) {
      setImageUri(r.assets[0].uri);
      setStage('preview');
      setError('');
      setSuggestions([]);
      setDetectedCrop(null);
    }
  };

  const resetToCamera = () => {
    setStage('camera');
    setImageUri(null);
    setError('');
    setSuggestions([]);
    setDetectedCrop(null);
  };

  const runAnalyze = async () => {
    if (!imageUri || !user) return;
    // Client-side scan check — server is authoritative, but this saves Pl@ntNet quota
    if (scansRemaining <= 0) {
      setError('No scans left. Please buy more scans.');
      setStage('error');
      return;
    }
    setStage('checking');
    setError('');

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token ?? '';
      if (!token) {
        setError('Please sign in again');
        setStage('error');
        return;
      }

      // ── L1 QUALITY GATE ──
      const qc = await qualityCheck(imageUri, token);
      if (!qc.ok) {
        setError(qc.reason || 'Photo quality too low');
        setStage('error');
        return;
      }

      // ── L2 CROP IDENTIFICATION ──
      setStage('identifying');
      // Expo SDK 56+ global fetch is expo/fetch; its FormData serializer rejects
      // the RN { uri, name, type } part shape with
      // "Unsupported FormDataPart implementation". Use native FileSystem upload.
      const upload = await FileSystem.uploadAsync(
        API_BASE + '/identify-crop',
        imageUri,
        {
          httpMethod: 'POST',
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          fieldName: 'image',
          mimeType: 'image/jpeg',
          headers: { Authorization: 'Bearer ' + token },
          parameters: { organ: 'auto' },
        },
      );

      if (upload.status === 503) {
        // No PLANTNET_API_KEY — fall back to manual mode
        setStage('manual_pick');
        return;
      }

      if (upload.status < 200 || upload.status >= 300) {
        setError('Identification failed: ' + (upload.body || ('HTTP ' + upload.status)));
        setStage('error');
        return;
      }

      const data = JSON.parse(upload.body);

      if (!data.ok || !data.is_plant) {
        setError(data.message || 'This does not look like a plant');
        setStage('error');
        return;
      }

      setSuggestions(data.suggestions || []);

      if (data.confidence_level === 'high' && data.detected_crop_key) {
        // Auto-proceed
        setDetectedCrop(data.detected_crop_key);
        setDetectedName(data.detected_crop_scientific || data.detected_crop_key);
        setDetectedScore(data.detected_crop_score || 0);
        setStage('proceeding');
        // Hand off to DiagnoseScreen
        setTimeout(() => proceedToDiagnose(data.detected_crop_key!), 800);
      } else if (data.confidence_level === 'medium' && data.detected_crop_key) {
        setDetectedCrop(data.detected_crop_key);
        setDetectedName(data.detected_crop_scientific || data.detected_crop_key);
        setDetectedScore(data.detected_crop_score || 0);
        setStage('confirm_crop');
      } else {
        // Low confidence — show suggestions + manual option
        setStage('confirm_crop');
      }
    } catch (e: any) {
      setError(e?.message ?? 'Something went wrong');
      setStage('error');
    }
  };

  const proceedToDiagnose = (cropKey: string) => {
    if (!imageUri) return;
    router.replace(
      `/diagnose-crop?crop=${encodeURIComponent(cropKey)}&image=${encodeURIComponent(imageUri)}` as any
    );
  };

  const confirmCrop = (cropKey: string) => {
    proceedToDiagnose(cropKey);
  };

  // ═══════════════════════════════════════════════════════════════
  // CAMERA VIEW
  // ═══════════════════════════════════════════════════════════════
  if (stage === 'camera') {
    return (
      <View style={styles.cameraRoot}>
        {permission?.granted ? (
          <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
        ) : (
          <View style={styles.cameraPlaceholder}>
            <Pressable onPress={requestCamera} style={styles.permissionBtn}>
              <Text style={styles.permissionTxt}>TAP TO ENABLE CAMERA</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.cameraHud}>
          <View style={styles.scansBadge}>
            <Text style={styles.scansBadgeTxt}>{scansRemaining} SCANS</Text>
          </View>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backBtnTxt}>✕</Text>
          </Pressable>
        </View>

        <View style={styles.framingGuide} pointerEvents="none">
          <View style={styles.framingCorner} />
          <Text style={styles.framingHint}>Point at a leaf or stem</Text>
        </View>

        <View style={styles.shutterBar}>
          <Pressable onPress={pickFromGallery} style={styles.sideBtn}>
            <Text style={styles.sideBtnTxt}>ALBUM</Text>
          </Pressable>
          <Pressable onPress={shoot} style={styles.shutter}>
            <View style={styles.shutterInner} />
          </Pressable>
          <Pressable onPress={() => setStage('manual_pick')} style={styles.sideBtn}>
            <Text style={styles.sideBtnTxt}>MANUAL</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // PREVIEW — image captured, ask to analyze
  // ═══════════════════════════════════════════════════════════════
  if (stage === 'preview' && imageUri) {
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Pressable onPress={resetToCamera}>
            <Text style={styles.back}>← RETAKE</Text>
          </Pressable>

          <Text style={styles.title}>Ready to analyze?</Text>
          <Text style={styles.sub}>
            We'll check photo quality, detect the crop, then diagnose.
          </Text>

          <View style={styles.previewWrap}>
            <Image source={{ uri: imageUri }} style={styles.previewImg} />
          </View>

          <Pressable onPress={runAnalyze} style={styles.cta}>
            <Text style={styles.ctaTxt}>ANALYZE THIS PHOTO</Text>
          </Pressable>

          <Pressable onPress={() => setStage('manual_pick')} style={styles.ghostBtn}>
            <Text style={styles.ghostBtnTxt}>Select crop manually</Text>
          </Pressable>

          <View style={{ height: 60 }} />
        </ScrollView>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // CHECKING / IDENTIFYING — progress
  // ═══════════════════════════════════════════════════════════════
  if (stage === 'checking' || stage === 'identifying') {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={palette.neon} />
        <Text style={styles.stageTitle}>
          {stage === 'checking' ? 'Checking photo quality…' : 'Identifying crop…'}
        </Text>
        <Text style={styles.stageSub}>
          {stage === 'checking'
            ? 'Ensuring the photo is sharp and well-lit'
            : 'Matching against 30 supported crops'}
        </Text>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // CONFIRM CROP — medium confidence or ambiguous
  // ═══════════════════════════════════════════════════════════════
  if (stage === 'confirm_crop') {
    const supported = suggestions.filter(s => s.supported);
    const unsupported = suggestions.filter(s => !s.supported && s.scientific_name);

    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Pressable onPress={resetToCamera}>
            <Text style={styles.back}>← RETAKE</Text>
          </Pressable>

          <Text style={styles.title}>Confirm crop</Text>
          <Text style={styles.sub}>
            {detectedCrop
              ? 'Possible match — confirm to continue'
              : 'Pick the crop from the list'}
          </Text>

          {imageUri ? (
            <View style={styles.previewWrapSmall}>
              <Image source={{ uri: imageUri }} style={styles.previewImgSmall} />
            </View>
          ) : null}

          {supported.length > 0 ? (
            <>
              <Text style={styles.sectionLabel}>SUPPORTED CROPS</Text>
              {supported.map((s, i) => (
                <Pressable
                  key={i}
                  onPress={() => confirmCrop(s.crop_key!)}
                  style={styles.cropOption}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cropName}>
                      {s.crop_key!.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
                    </Text>
                    <Text style={styles.cropMeta}>{s.scientific_name}</Text>
                  </View>
                  <Text style={styles.cropScore}>
                    {(s.score * 100).toFixed(0)}%
                  </Text>
                </Pressable>
              ))}
            </>
          ) : null}

          {unsupported.length > 0 ? (
            <>
              <Text style={styles.sectionLabel}>OTHER MATCHES (unsupported)</Text>
              {unsupported.slice(0, 3).map((s, i) => (
                <View key={i} style={[styles.cropOption, { opacity: 0.6 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cropName}>{s.scientific_name}</Text>
                    {s.common_names?.length ? (
                      <Text style={styles.cropMeta}>{s.common_names.join(', ')}</Text>
                    ) : null}
                  </View>
                  <Text style={styles.cropScore}>
                    {(s.score * 100).toFixed(0)}%
                  </Text>
                </View>
              ))}
            </>
          ) : null}

          <Pressable onPress={() => setStage('manual_pick')} style={styles.ghostBtn}>
            <Text style={styles.ghostBtnTxt}>None of these — pick manually</Text>
          </Pressable>

          <View style={{ height: 60 }} />
        </ScrollView>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // ERROR — retry
  // ═══════════════════════════════════════════════════════════════
  if (stage === 'error') {
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Pressable onPress={resetToCamera}>
            <Text style={styles.back}>← RETAKE</Text>
          </Pressable>

          <Text style={styles.errorIcon}>⚠</Text>
          <Text style={styles.title}>{error || 'Could not analyze'}</Text>

          {imageUri ? (
            <View style={styles.previewWrapSmall}>
              <Image source={{ uri: imageUri }} style={styles.previewImgSmall} />
            </View>
          ) : null}

          <Pressable onPress={resetToCamera} style={styles.cta}>
            <Text style={styles.ctaTxt}>RETAKE PHOTO</Text>
          </Pressable>

          <Pressable onPress={() => setStage('manual_pick')} style={styles.ghostBtn}>
            <Text style={styles.ghostBtnTxt}>Select crop manually</Text>
          </Pressable>

          <View style={{ height: 60 }} />
        </ScrollView>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // PROCEEDING — auto-detected, briefly show confirmation
  // ═══════════════════════════════════════════════════════════════
  if (stage === 'proceeding') {
    return (
      <View style={styles.center}>
        <Text style={styles.checkmark}>✓</Text>
        <Text style={styles.stageTitle}>
          {detectedCrop!.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())} detected
        </Text>
        <Text style={styles.stageSub}>
          {detectedName} · {(detectedScore * 100).toFixed(0)}% match
        </Text>
        <ActivityIndicator color={palette.neon} style={{ marginTop: 20 }} />
        <Text style={[styles.stageSub, { marginTop: 12 }]}>Starting diagnosis…</Text>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // MANUAL PICK — user selects crop from 30-item list
  // ═══════════════════════════════════════════════════════════════
  const FALLBACK_CROPS = [
    'maize', 'rice', 'wheat', 'sorghum', 'pearl_millet', 'barley',
    'cassava', 'potato', 'yam', 'sweet_potato',
    'soybean', 'cowpea', 'groundnut', 'common_bean', 'chickpea',
    'oil_palm', 'rapeseed', 'sunflower', 'cocoa', 'coffee_arabica',
    'sugarcane', 'cotton', 'tomato', 'chili_pepper', 'onion',
    'cabbage', 'okra', 'banana_plantain', 'mango', 'citrus_sweet',
  ].map(crop_key => ({ crop_key, common_name: crop_key.replace(/_/g, ' ').replace(/\\b\\w/g, c => c.toUpperCase()), scientific_name: '' }));
  const MANUAL_CROPS = cropOptions.length ? cropOptions : FALLBACK_CROPS;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={resetToCamera}>
          <Text style={styles.back}>← BACK</Text>
        </Pressable>
        <Text style={styles.title}>Select crop</Text>
        <Text style={styles.sub}>Pick what you photographed</Text>
      </View>

      <FlatList
        data={MANUAL_CROPS}
        keyExtractor={(item) => item.crop_key}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              if (imageUri) proceedToDiagnose(item.crop_key);
              else router.replace(`/(tabs)/crops` as any);
            }}
            style={styles.manualRow}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.manualName}>{item.common_name}</Text>
              {!!item.scientific_name && <Text style={styles.cropMeta}>{item.scientific_name}</Text>}
            </View>
            <Text style={styles.manualChev}>›</Text>
          </Pressable>
        )}
        ListFooterComponent={<View style={{ height: 60 }} />}
      />
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian, padding: 30 },
  cameraRoot: { flex: 1, backgroundColor: '#000' },
  cameraPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  permissionBtn: { padding: 20, borderRadius: 12, backgroundColor: p.neon },
  permissionTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  cameraHud: { position: 'absolute', top: 50, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  scansBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.6)', borderWidth: 1, borderColor: p.neon },
  scansBadgeTxt: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  backBtnTxt: { fontSize: 20, color: '#fff', fontWeight: '900' },
  framingGuide: { position: 'absolute', top: '25%', left: '15%', right: '15%', bottom: '25%', alignItems: 'center', justifyContent: 'center' },
  framingCorner: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 2, borderColor: p.neon, borderRadius: 20, opacity: 0.85 },
  framingHint: { color: p.neon, fontSize: 12, fontWeight: '800', letterSpacing: 1, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, position: 'absolute', bottom: 20 },
  shutterBar: { position: 'absolute', bottom: 30, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sideBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.6)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  sideBtnTxt: { color: '#fff', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  shutter: { width: 76, height: 76, borderRadius: 38, backgroundColor: 'rgba(0,0,0,0.4)', borderWidth: 3, borderColor: p.neon, alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: p.neon },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 16 },
  title: { fontSize: 26, fontWeight: '900', color: p.text, letterSpacing: -0.5 },
  sub: { fontSize: 13, color: p.textMuted, marginTop: 4, marginBottom: 20 },
  previewWrap: { aspectRatio: 1, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: p.borderHi, marginBottom: 20 },
  previewImg: { flex: 1, resizeMode: 'cover' },
  previewWrapSmall: { aspectRatio: 1, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: p.border, marginBottom: 16, width: '50%', alignSelf: 'center' },
  previewImgSmall: { flex: 1, resizeMode: 'cover' },
  cta: { marginTop: 12, paddingVertical: 18, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center' },
  ctaTxt: { fontSize: 14, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
  ghostBtn: { marginTop: 16, padding: 14, alignItems: 'center' },
  ghostBtnTxt: { fontSize: 13, fontWeight: '700', color: p.textMuted },
  stageTitle: { fontSize: 20, fontWeight: '900', color: p.text, marginTop: 20, textAlign: 'center' },
  stageSub: { fontSize: 13, color: p.textMuted, marginTop: 8, textAlign: 'center' },
  checkmark: { fontSize: 64, color: p.neon, fontWeight: '900' },
  errorIcon: { fontSize: 48, color: '#ffb300', textAlign: 'center', marginBottom: 16 },
  sectionLabel: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 1.5, marginTop: 20, marginBottom: 8 },
  cropOption: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  cropName: { fontSize: 15, fontWeight: '800', color: p.text },
  cropMeta: { fontSize: 11, color: p.textMuted, marginTop: 2, fontStyle: 'italic' },
  cropScore: { fontSize: 16, fontWeight: '900', color: p.neon },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  listContent: { paddingHorizontal: 20, paddingTop: 8 },
  manualRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  manualName: { fontSize: 15, fontWeight: '700', color: p.text },
  manualChev: { fontSize: 22, color: p.textDim },
});
