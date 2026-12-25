import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput, Image,
  ActivityIndicator, Alert, Modal, FlatList, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

const CROPS: { key: string; label: string; emoji: string }[] = [
  { key: 'maize',     label: 'Maize',         emoji: '🌽' },
  { key: 'rice',      label: 'Rice',          emoji: '🌾' },
  { key: 'cassava',   label: 'Cassava',       emoji: '🥔' },
  { key: 'yam',       label: 'Yam',           emoji: '🍠' },
  { key: 'sorghum',   label: 'Sorghum',       emoji: '🌾' },
  { key: 'millet',    label: 'Pearl Millet',  emoji: '🌾' },
  { key: 'groundnut', label: 'Groundnut',     emoji: '🥜' },
  { key: 'cotton',    label: 'Cotton',        emoji: '☁️' },
  { key: 'cowpea',    label: 'Cowpea',        emoji: '🫘' },
  { key: 'tomato',    label: 'Tomato',        emoji: '🍅' },
  { key: 'pepper',    label: 'Pepper',        emoji: '🌶️' },
  { key: 'bean',      label: 'Bean',          emoji: '🫛' },
  { key: 'sugarcane', label: 'Sugarcane',     emoji: '🎍' },
];

const STATES: { label: string; code: string }[] = [
  { label: 'Abia', code: 'NG-AB' }, { label: 'Adamawa', code: 'NG-AD' },
  { label: 'Akwa Ibom', code: 'NG-AK' }, { label: 'Anambra', code: 'NG-AN' },
  { label: 'Bauchi', code: 'NG-BA' }, { label: 'Bayelsa', code: 'NG-BY' },
  { label: 'Benue', code: 'NG-BE' }, { label: 'Borno', code: 'NG-BO' },
  { label: 'Cross River', code: 'NG-CR' }, { label: 'Delta', code: 'NG-DE' },
  { label: 'Ebonyi', code: 'NG-EB' }, { label: 'Edo', code: 'NG-ED' },
  { label: 'Ekiti', code: 'NG-EK' }, { label: 'Enugu', code: 'NG-EN' },
  { label: 'FCT Abuja', code: 'NG-FC' }, { label: 'Gombe', code: 'NG-GO' },
  { label: 'Imo', code: 'NG-IM' }, { label: 'Jigawa', code: 'NG-JI' },
  { label: 'Kaduna', code: 'NG-KD' }, { label: 'Kano', code: 'NG-KN' },
  { label: 'Katsina', code: 'NG-KT' }, { label: 'Kebbi', code: 'NG-KE' },
  { label: 'Kogi', code: 'NG-KO' }, { label: 'Kwara', code: 'NG-KW' },
  { label: 'Lagos', code: 'NG-LA' }, { label: 'Nasarawa', code: 'NG-NA' },
  { label: 'Niger', code: 'NG-NI' }, { label: 'Ogun', code: 'NG-OG' },
  { label: 'Ondo', code: 'NG-ON' }, { label: 'Osun', code: 'NG-OS' },
  { label: 'Oyo', code: 'NG-OY' }, { label: 'Plateau', code: 'NG-PL' },
  { label: 'Rivers', code: 'NG-RI' }, { label: 'Sokoto', code: 'NG-SO' },
  { label: 'Taraba', code: 'NG-TA' }, { label: 'Yobe', code: 'NG-YO' },
  { label: 'Zamfara', code: 'NG-ZA' },
];

const GROWTH_STAGES = [
  { key: 'VE_V3', label: 'VE–V3' },
  { key: 'V4_V8', label: 'V4–V8' },
  { key: 'VT_R1', label: 'VT–R1' },
  { key: 'R2_R5', label: 'R2–R5' },
  { key: 'R6_STORAGE', label: 'R6' },
];

const STATE_LABEL: Record<string, string> = Object.fromEntries(STATES.map(s => [s.code, s.label]));

type Step = 'crop' | 'capture' | 'result';
type RetakeHint = null | 'flower' | 'stem';

export default function WeedScan() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const { user } = useAuth();

  const [step, setStep] = useState<Step>('crop');
  const [cropKey, setCropKey] = useState<string>('maize');
  const [stateCode, setStateCode] = useState<string>('NG-KN');
  const [growthStage, setGrowthStage] = useState<string>('V4_V8');

  const [showStatePicker, setShowStatePicker] = useState(false);
  const [showCropPicker, setShowCropPicker] = useState(false);

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState('');
  const [qualityCoaching, setQualityCoaching] = useState<string[]>([]);

  // Retake loop state
  const [retakeHint, setRetakeHint] = useState<RetakeHint>(null);
  const [previousScanId, setPreviousScanId] = useState<string | null>(null);

  // GPS (optional; sent as lat/lon to enable outbreak mapping)
  const [gps, setGps] = useState<{ lat: number; lon: number } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status === 'granted') {
          const loc = await Location.getLastKnownPositionAsync({ maxAge: 300000 });
          if (loc) {
            setGps({ lat: loc.coords.latitude, lon: loc.coords.longitude });
          }
        }
      } catch {}
    })();
  }, []);

  const activeCrop = CROPS.find(c => c.key === cropKey) || CROPS[0];

  const requestCamera = async (): Promise<boolean> => {
    if (!permission?.granted) {
      const r = await requestPermission();
      if (!r.granted) {
        setError('Camera permission required');
        return false;
      }
    }
    return true;
  };

  const shoot = async () => {
    if (!(await requestCamera()) || !cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85 });
      if (photo?.uri) {
        setImageUri(photo.uri);
        setError('');
        setQualityCoaching([]);
      }
    } catch (e: any) {
      setError(e?.message || 'Capture failed');
    }
  };

  const pickFromGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.85,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      setImageUri(res.assets[0].uri);
      setError('');
      setQualityCoaching([]);
    }
  };

  const analyze = useCallback(async () => {
    if (!imageUri || !user) return;
    if (!cropKey) {
      Alert.alert('Select crop first');
      return;
    }

    setBusy(true);
    setError('');
    setQualityCoaching([]);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || '';
      if (!token) {
        Alert.alert('Session expired', 'Please log in again.');
        router.replace('/(auth)/login' as any);
        return;
      }

      const form = new FormData();
      form.append('image', {
        uri: imageUri,
        name: 'weed.jpg',
        type: 'image/jpeg',
      } as any);
      form.append('crop_key', cropKey);
      form.append('region_code', stateCode);
      if (growthStage) form.append('growth_stage', growthStage);
      if (gps) {
        form.append('latitude', String(gps.lat));
        form.append('longitude', String(gps.lon));
      }
      form.append('idempotency_key', 'weed_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8));

      const resp = await fetch(API_BASE + '/weed/diagnose', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: form,
      });

      // ── Handle 422 quality gate ──
      if (resp.status === 422) {
        const body = await resp.json().catch(() => ({}));
        const detail = body.detail || body;
        if (detail?.error === 'quality_gate_failed') {
          setError(detail.reason || 'Photo did not pass quality check');
          setQualityCoaching(Array.isArray(detail.coaching) ? detail.coaching : []);
          setBusy(false);
          return;
        }
        setError(detail?.reason || 'Could not process this photo');
        setBusy(false);
        return;
      }

      if (resp.status === 401) {
        Alert.alert('Session expired', 'Please log in again.');
        router.replace('/(auth)/login' as any);
        setBusy(false);
        return;
      }

      if (resp.status === 413) {
        setError('Image is too large. Try a smaller photo.');
        setBusy(false);
        return;
      }

      if (!resp.ok) {
        const body = await resp.text().catch(() => '');
        setError(`Diagnosis failed (${resp.status})`);
        console.warn('[weed-scan] error body:', body.slice(0, 200));
        setBusy(false);
        return;
      }

      const data = await resp.json();
      setResult(data);
      setStep('result');

      // Retake tracking
      if (data.identification_status === 'uncertain' || data.identification_status === 'insufficient_data') {
        if (data.scan_id) setPreviousScanId(data.scan_id);
      } else {
        // Confident — clear retake chain
        setPreviousScanId(null);
        setRetakeHint(null);
      }
    } catch (e: any) {
      if (e?.message?.includes('Network') || e?.message?.includes('fetch')) {
        setError('Network error. Check your connection.');
      } else {
        setError(e?.message || 'Diagnosis failed');
      }
    } finally {
      setBusy(false);
    }
  }, [imageUri, user, cropKey, stateCode, growthStage, gps, router]);

  const startRetake = (hint: RetakeHint) => {
    setRetakeHint(hint);
    setImageUri(null);
    setResult(null);
    setError('');
    setQualityCoaching([]);
    setStep('capture');
  };

  const resetToCrop = () => {
    setStep('crop');
    setImageUri(null);
    setResult(null);
    setError('');
    setQualityCoaching([]);
    setRetakeHint(null);
    setPreviousScanId(null);
  };

  // ═══════════════════════════════════════════════════════════════
  // STEP 1 — CROP VERIFY
  // ═══════════════════════════════════════════════════════════════
  if (step === 'crop') {
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => router.back()}>
            <Text style={styles.back}>BACK</Text>
          </Pressable>
          <Text style={styles.kicker}>STEP 1 OF 2</Text>
          <Text style={styles.title}>What crop is growing here?</Text>
          <Text style={styles.sub}>
            Weed identification is calibrated per crop — the same plant is a problem in maize but not in cassava.
          </Text>

          <Text style={styles.label}>CROP *</Text>
          <Pressable onPress={() => setShowCropPicker(true)} style={styles.selector}>
            <Text style={styles.selectorLabel}>
              {activeCrop.emoji} {activeCrop.label}
            </Text>
            <Text style={styles.selectorCaret}>▾</Text>
          </Pressable>

          <Text style={styles.label}>STATE *</Text>
          <Pressable onPress={() => setShowStatePicker(true)} style={styles.selector}>
            <Text style={styles.selectorLabel}>
              📍 {STATE_LABEL[stateCode] || stateCode}
            </Text>
            <Text style={styles.selectorCaret}>▾</Text>
          </Pressable>

          <Text style={styles.label}>GROWTH STAGE (optional)</Text>
          <View style={styles.chipRow}>
            {GROWTH_STAGES.map(gs => (
              <Pressable
                key={gs.key}
                onPress={() => setGrowthStage(gs.key)}
                style={[styles.chip, growthStage === gs.key && styles.chipActive]}
              >
                <Text style={[styles.chipText, growthStage === gs.key && styles.chipTextActive]}>
                  {gs.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {gps && (
            <View style={styles.gpsHint}>
              <Text style={styles.gpsHintText}>✓ Location captured ({gps.lat.toFixed(3)}, {gps.lon.toFixed(3)})</Text>
            </View>
          )}

          <Pressable onPress={() => setStep('capture')} style={styles.cta}>
            <Text style={styles.ctaText}>CONTINUE TO WEED PHOTO →</Text>
          </Pressable>
        </ScrollView>

        <Modal visible={showCropPicker} transparent animationType="slide" onRequestClose={() => setShowCropPicker(false)}>
          <Pressable style={styles.modalBg} onPress={() => setShowCropPicker(false)}>
            <View style={styles.modalSheet}>
              <Text style={styles.modalTitle}>SELECT CROP</Text>
              <FlatList
                data={CROPS}
                keyExtractor={(i) => i.key}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => { setCropKey(item.key); setShowCropPicker(false); }}
                    style={[styles.modalItem, cropKey === item.key && styles.modalItemActive]}
                  >
                    <Text style={styles.modalLabel}>{item.emoji} {item.label}</Text>
                    {cropKey === item.key ? <Text style={styles.modalCheck}>✓</Text> : null}
                  </Pressable>
                )}
              />
            </View>
          </Pressable>
        </Modal>

        <Modal visible={showStatePicker} transparent animationType="slide" onRequestClose={() => setShowStatePicker(false)}>
          <Pressable style={styles.modalBg} onPress={() => setShowStatePicker(false)}>
            <View style={styles.modalSheet}>
              <Text style={styles.modalTitle}>SELECT STATE</Text>
              <FlatList
                data={STATES}
                keyExtractor={(i) => i.code}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => { setStateCode(item.code); setShowStatePicker(false); }}
                    style={[styles.modalItem, stateCode === item.code && styles.modalItemActive]}
                  >
                    <Text style={styles.modalLabel}>{item.label}</Text>
                    {stateCode === item.code ? <Text style={styles.modalCheck}>✓</Text> : null}
                  </Pressable>
                )}
              />
            </View>
          </Pressable>
        </Modal>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // STEP 2 — WEED PHOTO
  // ═══════════════════════════════════════════════════════════════
  if (step === 'capture') {
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => (retakeHint ? resetToCrop() : setStep('crop'))}>
            <Text style={styles.back}>← BACK</Text>
          </Pressable>
          <Text style={styles.kicker}>STEP 2 OF 2</Text>
          <Text style={styles.title}>Photograph the weed</Text>
          <Text style={styles.sub}>
            {activeCrop.emoji} {activeCrop.label} · 📍 {STATE_LABEL[stateCode]}
          </Text>

          {retakeHint && (
            <View style={styles.retakeBanner}>
              <Text style={styles.retakeTitle}>
                🔄 SECOND VIEW — {retakeHint === 'flower' ? 'FLOWER HEAD' : 'STEM BASE'}
              </Text>
              <Text style={styles.retakeBody}>
                {retakeHint === 'flower'
                  ? 'Get close to the flower or seed head. These are the strongest diagnostic features for grasses and sedges.'
                  : 'Cut a stem at the base and photograph the cut surface. Nodal structure separates the look-alikes.'}
              </Text>
            </View>
          )}

          {imageUri ? (
            <View style={styles.previewBox}>
              <Image source={{ uri: imageUri }} style={styles.preview} />
              <Pressable onPress={() => setImageUri(null)} style={styles.clearBtn}>
                <Text style={styles.clearBtnText}>CLEAR</Text>
              </Pressable>
            </View>
          ) : permission?.granted ? (
            <View style={styles.cameraBox}>
              <CameraView ref={cameraRef} style={styles.camera} facing="back" />
              <View style={styles.frameOverlay} />
              <Pressable onPress={shoot} style={styles.shutter}>
                <View style={styles.shutterInner} />
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={requestCamera} style={styles.cameraBox}>
              <View style={styles.cameraPlaceholder}>
                <Text style={styles.cameraIcon}>📷</Text>
                <Text style={styles.cameraHint}>TAP TO OPEN CAMERA</Text>
              </View>
            </Pressable>
          )}

          <View style={styles.actionRow}>
            <Pressable onPress={pickFromGallery} style={styles.actionBtn}>
              <Text style={styles.actionBtnLabel}>📸 ALBUM</Text>
            </Pressable>
            <Pressable onPress={requestCamera} style={styles.actionBtn}>
              <Text style={styles.actionBtnLabel}>📷 CAMERA</Text>
            </Pressable>
          </View>

          {imageUri ? (
            <Pressable onPress={analyze} disabled={busy} style={styles.cta}>
              {busy ? <ActivityIndicator color={palette.obsidian} /> : <Text style={styles.ctaText}>🔍 IDENTIFY WEED</Text>}
            </Pressable>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {qualityCoaching.length > 0 && (
            <View style={styles.coachBox}>
              <Text style={styles.coachTitle}>HOW TO IMPROVE THIS PHOTO</Text>
              {qualityCoaching.map((c, i) => (
                <Text key={i} style={styles.coachLine}>• {c}</Text>
              ))}
            </View>
          )}

          <View style={styles.tips}>
            <Text style={styles.tipsTitle}>TIPS FOR A GOOD PHOTO</Text>
            <Text style={styles.tip}>• Fill the frame with the weed</Text>
            <Text style={styles.tip}>• Natural daylight, not direct midday sun</Text>
            <Text style={styles.tip}>• Show leaves clearly — sharp focus matters</Text>
            <Text style={styles.tip}>• Avoid grass that's touching the weed</Text>
          </View>

          <View style={{ height: 60 }} />
        </ScrollView>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // RESULT
  // ═══════════════════════════════════════════════════════════════
  if (step === 'result' && result) {
    const status = result.identification_status || 'insufficient_data';
    const confident = status === 'confident';
    const uncertain = status === 'uncertain';
    const insufficient = status === 'insufficient_data';

    const heroColor = confident ? palette.neon : uncertain ? '#ffb300' : '#ff3b5c';
    const heroIcon = confident ? '✓' : uncertain ? '?' : '!';
    const heroLabel = confident ? 'Confident ID'
                    : uncertain ? 'Uncertain — need more views'
                    : 'Not enough evidence';

    const management: Record<string, string[]> = result.management || {};
    const alternatives: { label: string; confidence: number }[] = result.alternatives || [];
    const safety: string[] = result.safety_warnings || [];

    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.topRow}>
            <Pressable onPress={resetToCrop}><Text style={styles.back}>← NEW SCAN</Text></Pressable>
            {result.scan_id ? (
              <Text style={styles.scanId}>#{String(result.scan_id).slice(0, 8)}</Text>
            ) : null}
          </View>

          <View style={[styles.hero, { backgroundColor: heroColor }]}>
            <Text style={styles.heroIcon}>{heroIcon}</Text>
            <Text style={styles.heroTitle}>{result.top_species_label || 'Unknown'}</Text>
            <Text style={styles.heroConf}>{heroLabel} · {typeof result.confidence === 'number' ? Math.round(result.confidence) : 0}%</Text>
          </View>

          {/* Retake prompt for uncertain / insufficient */}
          {(uncertain || insufficient) && (
            <View style={styles.retakeCard}>
              <Text style={styles.retakeCardTitle}>
                {insufficient ? 'Add another view to diagnose' : 'Add a confirming view'}
              </Text>
              <Text style={styles.retakeCardBody}>
                {insufficient
                  ? 'The model could not be confident from this angle. Add one more photo — a flower head or stem base is most diagnostic.'
                  : 'This ID needs one more view to move from uncertain to confident.'}
              </Text>
              <View style={styles.retakeButtonRow}>
                <Pressable onPress={() => startRetake('flower')} style={[styles.retakeBtn, { borderColor: '#ffb300' }]}>
                  <Text style={[styles.retakeBtnText, { color: '#ffb300' }]}>📸 FLOWER HEAD</Text>
                </Pressable>
                <Pressable onPress={() => startRetake('stem')} style={[styles.retakeBtn, { borderColor: '#3b82f6' }]}>
                  <Text style={[styles.retakeBtnText, { color: '#3b82f6' }]}>📸 STEM BASE</Text>
                </Pressable>
              </View>
              {previousScanId ? (
                <Text style={styles.retakeChain}>Follow-up to #{String(previousScanId).slice(0, 8)}</Text>
              ) : null}
            </View>
          )}

          {/* Reasoning */}
          {result.reasoning ? (
            <>
              <Text style={styles.sectionLabel}>WHY THIS ID</Text>
              <View style={styles.card}>
                <Text style={styles.body}>{result.reasoning}</Text>
              </View>
            </>
          ) : null}

          {/* Crop impact */}
          {result.crop_impact ? (
            <>
              <Text style={styles.sectionLabel}>IMPACT ON {activeCrop.label.toUpperCase()}</Text>
              <View style={styles.card}>
                <Text style={styles.body}>{result.crop_impact}</Text>
              </View>
            </>
          ) : null}

          {/* Safety warnings */}
          {safety.length > 0 && (
            <>
              <Text style={styles.sectionLabel}>⚠ SAFETY</Text>
              <View style={[styles.card, { borderColor: '#ff3b5c', backgroundColor: 'rgba(255,59,92,0.06)' }]}>
                {safety.map((s, i) => (
                  <Text key={i} style={styles.safetyLine}>• {s}</Text>
                ))}
              </View>
            </>
          )}

          {/* Management */}
          {Object.keys(management).length > 0 && (
            <>
              <Text style={styles.sectionLabel}>RECOMMENDED MANAGEMENT</Text>
              {['cultural', 'mechanical', 'biological', 'chemical'].map(cat => {
                const actions = management[cat];
                if (!Array.isArray(actions) || actions.length === 0) return null;
                const icons: Record<string, string> = {
                  cultural: '🌱', mechanical: '🔨', biological: '🐞', chemical: '🧪',
                };
                const catTitle = cat.charAt(0).toUpperCase() + cat.slice(1);
                return (
                  <View key={cat} style={styles.card}>
                    <Text style={styles.catTitle}>{icons[cat]} {catTitle}</Text>
                    {actions.map((a: string, i: number) => (
                      <Text key={i} style={styles.actionLine}>• {a}</Text>
                    ))}
                  </View>
                );
              })}
            </>
          )}

          {/* Alternatives */}
          {alternatives.length > 0 && (
            <>
              <Text style={styles.sectionLabel}>OTHER POSSIBILITIES</Text>
              <View style={styles.card}>
                {alternatives.slice(0, 5).map((alt, i) => (
                  <View key={i} style={styles.altRow}>
                    <Text style={styles.altLabel}>{alt.label}</Text>
                    <Text style={styles.altPct}>{Math.round(alt.confidence)}%</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* Pl@ntNet raw candidates */}
          {Array.isArray(result.plantnet_candidates) && result.plantnet_candidates.length > 0 && (
            <>
              <Text style={styles.sectionLabel}>PL@NTNET CANDIDATES</Text>
              <View style={styles.card}>
                {result.plantnet_candidates.map((c: string, i: number) => (
                  <Text key={i} style={styles.pnLine}>· {c}</Text>
                ))}
              </View>
            </>
          )}

          {/* Meta */}
          <Text style={styles.meta}>
            {result.rag_species_count} species considered · {result.processing_ms || 0}ms · {result.model_used || 'plantnet+deepseek'}
          </Text>

          <Pressable onPress={resetToCrop} style={[styles.cta, { marginTop: 16 }]}>
            <Text style={styles.ctaText}>SCAN ANOTHER WEED</Text>
          </Pressable>

          <View style={{ height: 80 }} />
        </ScrollView>
      </View>
    );
  }

  return null;
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 60 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  scanId: { fontSize: 10, color: p.textDim, fontFamily: 'monospace' },
  kicker: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 16 },
  title: { fontSize: 26, fontWeight: '900', color: p.text, marginTop: 6, letterSpacing: -0.5 },
  sub: { fontSize: 13, color: p.textMuted, marginTop: 6, marginBottom: 20, lineHeight: 19 },
  label: { fontSize: 10, fontWeight: '900', color: p.textMuted, letterSpacing: 1.5, marginTop: 18, marginBottom: 8 },
  selector: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderRadius: 14, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  selectorLabel: { fontSize: 15, fontWeight: '700', color: p.text },
  selectorCaret: { fontSize: 16, color: p.neon, fontWeight: '900' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  chipActive: { backgroundColor: p.neon, borderColor: p.neon },
  chipText: { fontSize: 12, fontWeight: '800', color: p.text },
  chipTextActive: { color: p.obsidian },
  gpsHint: { marginTop: 16, padding: 12, borderRadius: 10, backgroundColor: 'rgba(0,255,136,0.08)', borderWidth: 1, borderColor: 'rgba(0,255,136,0.3)' },
  gpsHintText: { fontSize: 11, color: p.neon, fontWeight: '700' },
  cta: { marginTop: 24, padding: 18, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center' },
  ctaText: { fontSize: 14, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
  cameraBox: { marginTop: 16, aspectRatio: 1, borderRadius: 22, overflow: 'hidden', backgroundColor: '#000', borderWidth: 1, borderColor: p.neon, position: 'relative' },
  camera: { flex: 1 },
  cameraPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  cameraIcon: { fontSize: 40 },
  cameraHint: { fontSize: 11, color: '#E2E8F0', letterSpacing: 1.5, fontWeight: '800' },
  frameOverlay: { position: 'absolute', top: '15%', left: '15%', right: '15%', bottom: '15%', borderWidth: 2, borderColor: '#00ff88', borderRadius: 18 },
  shutter: { position: 'absolute', bottom: 20, left: '50%', marginLeft: -36, width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 3, borderColor: '#00ff88', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#00ff88' },
  previewBox: { marginTop: 16, aspectRatio: 1, borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: p.neon, position: 'relative' },
  preview: { flex: 1, resizeMode: 'cover' },
  clearBtn: { position: 'absolute', top: 12, right: 12, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.7)' },
  clearBtnText: { fontSize: 11, fontWeight: '900', color: '#fff', letterSpacing: 1 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  actionBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  actionBtnLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.4, color: p.text },
  error: { color: '#ff3b5c', textAlign: 'center', marginTop: 14, fontSize: 13, fontWeight: '700' },
  coachBox: { marginTop: 12, padding: 14, borderRadius: 12, backgroundColor: 'rgba(255,179,0,0.12)', borderWidth: 1, borderColor: '#ffb300' },
  coachTitle: { fontSize: 10, fontWeight: '900', color: '#ffb300', letterSpacing: 1.5, marginBottom: 8 },
  coachLine: { fontSize: 12, color: '#fff', marginBottom: 4, lineHeight: 18 },
  tips: { marginTop: 20, padding: 14, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.4)', borderWidth: 1, borderColor: p.border },
  tipsTitle: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1.5, marginBottom: 8 },
  tip: { fontSize: 12, color: p.textMuted, marginBottom: 4, lineHeight: 18 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 22, maxHeight: '75%' },
  modalTitle: { fontSize: 11, fontWeight: '900', color: p.textMuted, letterSpacing: 1.5, marginBottom: 14 },
  modalItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderRadius: 12, marginBottom: 6, backgroundColor: 'rgba(255,255,255,0.05)' },
  modalItemActive: { backgroundColor: 'rgba(0,255,136,0.12)', borderWidth: 1, borderColor: p.neon },
  modalLabel: { fontSize: 15, color: '#fff', fontWeight: '600', flex: 1 },
  modalCheck: { color: p.neon, fontSize: 18, fontWeight: '900' },
  retakeBanner: { marginTop: 12, marginBottom: 16, padding: 14, borderRadius: 12, backgroundColor: 'rgba(255,179,0,0.15)', borderWidth: 1, borderColor: '#ffb300' },
  retakeTitle: { fontSize: 12, fontWeight: '900', color: '#ffb300', letterSpacing: 1, marginBottom: 6 },
  retakeBody: { fontSize: 12, color: '#fff', lineHeight: 18 },
  hero: { marginTop: 16, padding: 28, borderRadius: 22, alignItems: 'center' },
  heroIcon: { fontSize: 44, fontWeight: '900', color: '#fff' },
  heroTitle: { fontSize: 22, fontWeight: '900', color: '#fff', marginTop: 8, textAlign: 'center' },
  heroConf: { fontSize: 11, fontWeight: '800', color: '#fff', marginTop: 8, letterSpacing: 1 },
  retakeCard: { marginTop: 14, padding: 16, borderRadius: 14, backgroundColor: 'rgba(255,179,0,0.08)', borderWidth: 1, borderColor: '#ffb300' },
  retakeCardTitle: { fontSize: 14, fontWeight: '900', color: '#ffb300', marginBottom: 6 },
  retakeCardBody: { fontSize: 12, color: '#fff', lineHeight: 18, marginBottom: 12 },
  retakeButtonRow: { flexDirection: 'row', gap: 8 },
  retakeBtn: { flex: 1, paddingVertical: 14, borderRadius: 10, borderWidth: 1.5, alignItems: 'center' },
  retakeBtnText: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  retakeChain: { fontSize: 10, color: p.textDim, marginTop: 10, textAlign: 'center', fontFamily: 'monospace' },
  sectionLabel: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 22, marginBottom: 10 },
  card: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  body: { fontSize: 13, color: p.text, lineHeight: 20 },
  safetyLine: { fontSize: 13, color: '#ff3b5c', lineHeight: 20, marginBottom: 4, fontWeight: '700' },
  catTitle: { fontSize: 13, fontWeight: '900', color: p.text, marginBottom: 8 },
  actionLine: { fontSize: 12, color: p.textMuted, lineHeight: 19, marginBottom: 4 },
  altRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  altLabel: { fontSize: 13, color: p.text, fontWeight: '600', flex: 1 },
  altPct: { fontSize: 12, color: p.neon, fontWeight: '900' },
  pnLine: { fontSize: 12, color: p.textMuted, marginBottom: 3, fontStyle: 'italic' },
  meta: { fontSize: 10, color: p.textDim, textAlign: 'center', marginTop: 16, fontStyle: 'italic' },
});
