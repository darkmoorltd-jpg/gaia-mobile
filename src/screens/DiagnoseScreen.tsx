import React, { useRef, useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView, Image,
  Modal, FlatList, ActivityIndicator, ImageBackground, Dimensions, TextInput, Linking,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme, typography, spacing, radius } from '../theme';
import { useAuth } from '../store/auth';
import { STATE_TO_REGION_CODE } from '../utils/regionCodes';
import { supabase } from '../api/supabase';
import { diagnose, DiagnosisError } from '../api/models';
import { qualityCheck } from '../api/quality';
import { getCaptureProfiles, getCaptureProfile, getRecommendedViews } from '../utils/diagnosticCapture';
import { createDiagnosticCase, addDiagnosticCaseImage, analyzeDiagnosticCase, updateDiagnosticCaseContext } from '../api/diagnosticCases';
import { applyClamp } from '../utils/cascadePolicy';
import { logScan } from '../utils/scanLog';

import ConfettiBurst from '../components/ConfettiBurst';
import { playSound, primeSounds } from '../utils/sounds';
import { success as hapticSuccess, warn as hapticWarn, error as hapticError, tap as hapticTap } from '../utils/haptics';
import { MarkdownOutput } from '../components/MarkdownOutput';
import AskGaiaPanel from '../components/AskGaiaPanel';
import { useTranslation } from 'react-i18next';


// ============================================================
// On-device diagnostics
// ============================================================


const { width } = Dimensions.get('window');

const BACKDROPS: Record<string, string> = {
  crops:     'https://images.unsplash.com/photo-1523348837708-15d4a09cfac2?w=1200',
  pests:     'https://images.unsplash.com/photo-1590691566903-692bf5ca7493?w=1200',
  soil:      'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?w=1200',
  livestock: 'https://images.unsplash.com/photo-1570042225831-d98fa7577f1e?w=1200',
};

export interface DiagnoseConfig {
  key: string;
  title: string;
  subtitle: string;
  emoji: string;
  color: string;
  modelKey: string;
  options: { key: string; label: string; emoji?: string }[];
  contextType: 'crop' | 'pest' | 'soil' | 'livestock';
}

export function DiagnoseScreen({ config }: { config: DiagnoseConfig }) {
  const multiViewCasesEnabled = process.env.EXPO_PUBLIC_GAIA_DIAGNOSTIC_CASES_ENABLED === 'true';
  const { t } = useTranslation();
  const { palette } = useTheme();
  const soilMode = config.contextType === 'soil';
  const styles = createStyles(palette, soilMode);
  const { user, scansRemaining, refreshScans } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const [selected, setSelected] = useState(config.options[0]);
  const [showPicker, setShowPicker] = useState(false);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);


  // Load millet labels

  // Load cotton labels

  // Load okra labels

  // Load groundnut labels
  const [result, setResult] = useState<any | null>(null);
  const [scanId, setScanId] = useState<string | null>(null);
  const [viewTag, setViewTag] = useState<string>('upper_blade');
  const [growthStage, setGrowthStage] = useState<string>('V4_V8');
  const [yamSpecies, setYamSpecies] = useState<string>('');
  const [followUpOf, setFollowUpOf] = useState<string | null>(null);
  const [diagnosticCaseId, setDiagnosticCaseId] = useState<string | null>(null);
  const [caseImages, setCaseImages] = useState<Array<{ viewTag: string; imageId: string }>>([]);
  const [showViewPicker, setShowViewPicker] = useState(false);
  const [fieldContext, setFieldContext] = useState({ field_pattern: '', soil_test: '', tissue_test: '', soil_ph: '', weather_history: '', irrigation_or_waterlogging_history: '', fertilizer_history: '', herbicide_or_spray_history: '' });
  const [contextSaved, setContextSaved] = useState(false);
  const [regionCode, setRegionCode] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!user?.id) return;
      try {
        const { data } = await supabase
          .from('user_profiles')
          .select('state')
          .eq('user_id', user.id)
          .maybeSingle();
        if (data?.state && STATE_TO_REGION_CODE[data.state]) {
          setRegionCode(STATE_TO_REGION_CODE[data.state]);
        }
      } catch {}
    })();
  }, [user?.id]);
  const [confettiFire, setConfettiFire] = React.useState(false);
  React.useEffect(() => { primeSounds(); }, []);

    const [error, setError] = useState('');

  // Auto-start support — set by QuickScan bridge (auto-detected crop + image)
  const autoCrop = (config as any).autoCrop;
  const autoImage = (config as any).autoImage;
  const autoStart = (config as any).autoStart;
  const [autoTrigger, setAutoTrigger] = React.useState(false);
  
  React.useEffect(() => {
    if (!autoStart || !autoCrop || !autoImage) return;
    // Find matching option
    const opt = config.options.find((o: any) => o.key === autoCrop);
    if (opt) setSelected(opt);
    setImageUri(autoImage);
    // Trigger analyze after state settles
    setTimeout(() => setAutoTrigger(true), 250);
  }, []);
  
  React.useEffect(() => {
    if (!autoTrigger || !imageUri) return;
    setAutoTrigger(false);
    // QuickScan must not bypass the crop evidence-case workflow.
    if (config.contextType === 'crop' && multiViewCasesEnabled) addCurrentViewToCase();
    else analyze();
  }, [autoTrigger, imageUri]);
  const cameraRef = useRef<CameraView>(null);

  // Load pest labels (102 class names) on mount


  const backdrop = BACKDROPS[config.key] || BACKDROPS.crops;
  const captureProfiles = getCaptureProfiles(selected.key);
  const growthStageOptions = selected.key === 'soybean' ? [
    { k: 'VE_VC', l: 'Emergence / cotyledon' },
    { k: 'V1_Vn', l: 'Vegetative growth' },
    { k: 'R1_R2', l: 'Flowering' },
    { k: 'R3_R4', l: 'Pod development' },
    { k: 'R5_R6', l: 'Seed development' },
    { k: 'R7_R8', l: 'Maturity' },
    { k: 'HARVEST_STORAGE', l: 'Harvest / storage' },
   ] : selected.key === 'groundnut' ? [
    { k: 'VE', l: 'Emergence / seedling' },
    { k: 'V1_Vn', l: 'Vegetative growth' },
    { k: 'R1_R2', l: 'Flowering' },
    { k: 'R3_R4', l: 'Pegging / pod formation' },
    { k: 'R5_R6', l: 'Pod and kernel development' },
    { k: 'R7_R8', l: 'Maturity / harvest' },
    { k: 'POSTHARVEST', l: 'Postharvest / storage' },
  ] : selected.key === 'yam' ? [
    { k: 'PLANTING', l: 'Planting / sprouting' },
    { k: 'VINE_ESTABLISHMENT', l: 'Vine establishment' },
    { k: 'CANOPY_DEVELOPMENT', l: 'Canopy development' },
    { k: 'TUBER_INITIATION', l: 'Tuber initiation' },
    { k: 'TUBER_BULKING', l: 'Tuber bulking' },
    { k: 'MATURITY_HARVEST', l: 'Maturity / harvest' },
    { k: 'POSTHARVEST_STORAGE', l: 'Postharvest storage' },
  ] : selected.key === 'sweet_potato' ? [
    { k: 'PLANTING', l: 'Planting' },
    { k: 'VINE_ESTABLISHMENT', l: 'Vine establishment' },
    { k: 'CANOPY_DEVELOPMENT', l: 'Canopy development' },
    { k: 'ROOT_INITIATION', l: 'Storage-root initiation' },
    { k: 'ROOT_BULKING', l: 'Storage-root bulking' },
    { k: 'MATURITY_HARVEST', l: 'Maturity / harvest' },
    { k: 'POSTHARVEST_STORAGE', l: 'Postharvest storage' },
  ] : [
    { k: 'VE_V3', l: 'VE–V3' }, { k: 'V4_V8', l: 'V4–V8' }, { k: 'VT_R1', l: 'VT–R1' },
    { k: 'R2_R5', l: 'R2–R5' }, { k: 'R6_STORAGE', l: 'R6' },
  ];

  useEffect(() => {
    if (!captureProfiles.some((profile) => profile.key === viewTag)) {
      setViewTag(getRecommendedViews('leaf', selected.key)[0]);
    }
  }, [selected.key]);

  useEffect(() => {
    setGrowthStage(selected.key === 'tomato' ? 'TRANSPLANT_ESTABLISHMENT' : selected.key === 'sweet_potato' ? 'VINE_ESTABLISHMENT' : selected.key === 'soybean' ? 'VE_VC' : selected.key === 'groundnut' ? 'VE' : selected.key === 'yam' ? 'VINE_ESTABLISHMENT' : 'V4_V8');
  }, [selected.key]);

  const requestCamera = async () => {
    if (!permission?.granted) {
      const r = await requestPermission();
      if (!r.granted) {
        setError(t('diagnose.cameraPermission'));
        return false;
      }
    }
    return true;
  };

  const shoot = async () => {
    if (!(await requestCamera())) return;
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.7 });
      if (photo?.uri) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        setImageUri(photo.uri);
        setResult(null);
        setError('');
      }
    } catch (e: any) {
      setError(e?.message ?? t('diagnose.captureFailed'));
    }
  };

  const pickFromGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
      allowsEditing: false,
    });
    if (!res.canceled) {
      setImageUri(res.assets[0].uri);
      setResult(null);
      setError('');
    }
  };

  const addCurrentViewToCase = async () => {
    if (config.contextType !== 'crop') {
      setError('Multi-image plant diagnostic cases are currently available for crop assessments only.');
      return;
    }
    if (!imageUri || !user) return;
    if (caseImages.length >= 8) {
      setError('This diagnostic case has reached its 8-image limit. Analyze the current evidence before starting another case.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token ?? '';
      if (!token) throw new Error(t('diagnose.sessionExpired'));
      let activeCaseId = diagnosticCaseId;
      if (!activeCaseId) {
        if (selected.key === 'yam' && !yamSpecies) throw new Error('Select the yam species, or choose “Not sure”, before creating this case.');
        const created = await createDiagnosticCase(token, selected.key, growthStage, regionCode ?? undefined, selected.key === 'yam' ? yamSpecies : undefined);
        activeCaseId = created.case_id;
        setDiagnosticCaseId(activeCaseId);
      }
      const attached = await addDiagnosticCaseImage(token, activeCaseId, imageUri, viewTag);
      const nextImages = [...caseImages, { viewTag: attached.view_tag, imageId: attached.image_id }];
      setCaseImages(nextImages);
      setImageUri(null);
      setResult(null);
      const activeProfile = getCaptureProfile(viewTag, selected.key);
      const category = (selected.key === 'sweet_potato' || selected.key === 'soybean' || selected.key === 'groundnut' || selected.key === 'yam' || selected.key === 'tomato' || selected.key === 'pepper' || selected.key === 'eggplant') ? activeProfile.organ : (viewTag === 'lower_leaf' || viewTag === 'upper_whorl') ? 'nutrient_deficiency' : viewTag.startsWith('ear_') ? 'ear_rot' : viewTag.startsWith('tassel_') ? 'head_smut' : (viewTag === 'lower_stalk_external' || viewTag === 'stalk_split') ? 'stalk_rot' : viewTag.startsWith('root_') ? 'root_rot' : 'leaf';
      const recommended = getRecommendedViews(category, selected.key);
      const nextView = recommended.find((view) => !nextImages.some((item) => item.viewTag === view));
      if (nextView) setViewTag(nextView);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not add this view to the diagnostic case');
    } finally {
      setLoading(false);
    }
  };

  const saveDiagnosticFieldContext = async () => {
    if (!diagnosticCaseId || !user) return;
    setLoading(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token ?? '';
      if (!token) throw new Error(t('diagnose.sessionExpired'));
      await updateDiagnosticCaseContext(token, diagnosticCaseId, fieldContext);
      setContextSaved(true);
    } catch (e: any) {
      setError(e?.message || 'Could not save field context');
    } finally {
      setLoading(false);
    }
  };

  const analyzeMultiViewCase = async () => {
    if (!diagnosticCaseId || !user || caseImages.length < 2) return;
    setLoading(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token ?? '';
      if (!token) throw new Error(t('diagnose.sessionExpired'));
      const analysis = await analyzeDiagnosticCase(token, diagnosticCaseId);
      const mapped = {
        top: { label: 'Multi-view provisional evidence', confidence: 0 },
        predictions: [],
        model: 'GAIA Multi-Image Case Engine',
        processingMs: 0,
        scansRemaining: analysis.scans_remaining,
        diagnostic_status: 'provisional_triage',
        diagnostic_message: analysis.message,
        diagnostic_release_gate: analysis.release_gate || {},
        l4_candidate_pack: { candidates: analysis.candidates || [] },
        recommended_capture_views: [...new Set([...(analysis.required_views || []), ...(analysis.retake_views || [])])],
        multi_view_case: analysis,
      };
      setResult(mapped);
      if (analysis.scans_remaining !== undefined && analysis.scans_remaining !== null) {
        await refreshScans();
      }
    } catch (e: any) {
      setError(e?.message || 'Multi-image analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const analyze = async () => {
    if (!imageUri || !user) return;
    if (scansRemaining <= 0) {
      setError(t('diagnose.noScansBuyMore'));
      return;
    }
    setLoading(true);
    setError('');
    setResult(null);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token ?? '';
      if (!token) throw new Error(t('diagnose.sessionExpired'));      let res: any = null;

      // L1: quality gate — blocks bad photos before spending a scan
      {
        const qc = await qualityCheck(imageUri, token, viewTag);
        if (!qc.ok) {
          setError(qc.reason || 'Photo did not pass quality check');
          setLoading(false);
          return;
        }
      }

      // Try on-device first — any failure is silent, we fall back to server
      
      if (!res || !res.recommendations) {
        res = await diagnose(imageUri, selected.key, token, { cropHint: selected.key, viewTag, growthStage, regionCode: regionCode ?? undefined });
      }

      // L6: clamp confidence — single upper-leaf view capped at 70%
      const clamp = applyClamp(res.top?.confidence || 0, viewTag as any);
      res = { ...res, top: { ...res.top, confidence: clamp.clamped },
              confidenceClamped: clamp.wasClamped, clampReason: clamp.reason,
              needsRetake: clamp.needsRetake, retakePrompt: clamp.retakePrompt };
      setResult(res);

      // Persist to scan_history (non-blocking)
      try {
        const sid = await logScan({
          type: (config.key as any) || 'crops',
          model_key: selected.key,
          top_label: res.top?.label || 'Unknown',
          confidence: res.top?.confidence || 0,
          all_predictions: res.predictions || [],
          image_uri: imageUri,
          on_device: (res.model || '').toLowerCase().includes('on-device'),
          inference_ms: res.processingMs || 0,
          follow_up_of: followUpOf,
          view_tag: viewTag,
          growth_stage: growthStage,
          region_code: regionCode,
        });
        if (sid) setScanId(sid);
        setFollowUpOf(null);
      } catch (e) {
        console.warn('[diagnose] scan log failed', e);
      }

      const healthy = (res?.top?.label || '').toLowerCase().includes('healthy');
      if (healthy) {
        hapticSuccess();
        playSound('success');
        setConfettiFire(false);
        setTimeout(() => setConfettiFire(true), 30);
      } else {
        hapticWarn();
        playSound('error');
      }
      await refreshScans();
    } catch (e: any) {
      hapticError();
      if (e instanceof DiagnosisError) {
        if (e.status === 402) setError(t('diagnose.noScans'));
        else setError(e.message);
      } else {
        setError(e?.message ?? t('diagnose.diagnosisFailed'));
      }
    } finally {
      setLoading(false);
    }
  };

  // ----- RESULT VIEW -----
  if (result) {
    const top = result.top;
    const isHealthy = (top?.label || '').toLowerCase().includes('healthy');
    const accent = isHealthy ? palette.neon : palette.warning;

    return (
      <View style={styles.root}>
        <ImageBackground source={{ uri: backdrop }} style={styles.bg} imageStyle={{ opacity: soilMode ? 0 : 0.18 }}>
          <ConfettiBurst fire={confettiFire} origin="top" />
          <LinearGradient colors={(soilMode ? ['#ffffff', '#ffffff'] : ['rgba(0,0,0,0.55)', 'rgba(0,0,0,0.9)']) as any} style={styles.overlay}>
            <ScrollView contentContainerStyle={styles.scroll}>
              <Pressable onPress={() => { setResult(null); setFollowUpOf(null); setDiagnosticCaseId(null); setCaseImages([]); setFieldContext({ field_pattern: '', soil_test: '', tissue_test: '', soil_ph: '', weather_history: '', irrigation_or_waterlogging_history: '', fertilizer_history: '', herbicide_or_spray_history: '' }); setContextSaved(false); }}>
                <Text style={styles.back}>NEW SCAN</Text>
              </Pressable>

              <LinearGradient colors={[accent, accent + '99'] as any} style={styles.resultHero}>
                <Text style={styles.resultIcon}>{isHealthy ? '✓' : '!'}</Text>
                <Text style={styles.resultLabel}>{top?.label || 'Unknown'}</Text>
                <Text style={styles.resultConf}>
                  {result.diagnostic_status === 'provisional_triage'
                    ? 'PROVISIONAL TRIAGE · NOT A CONFIRMED DIAGNOSIS'
                    : 'MODEL OUTPUT · NOT A LAB CONFIRMATION'}
                </Text>
              </LinearGradient>

              {result.confidenceClamped ? (
                <View style={{ marginBottom: 16, padding: 14, borderRadius: 12, backgroundColor: 'rgba(255,179,0,0.12)', borderWidth: 1, borderColor: '#ffb300' }}>
                  <Text style={{ fontSize: 12, fontWeight: '900', color: '#ffb300', letterSpacing: 1, marginBottom: 8 }}>
                    ⚠ CONFIDENCE CAPPED AT {typeof result.top?.confidence === 'number' ? result.top.confidence.toFixed(0) : '70'}%
                  </Text>
                  {result.clampReason ? (
                    <Text style={{ fontSize: 12, color: (soilMode ? '#000000' : '#fff'), lineHeight: 18, marginBottom: 8 }}>
                      {result.clampReason}
                    </Text>
                  ) : null}
                  {result.retakePrompt ? (
                    <Text style={{ fontSize: 11, color: '#ffb300', fontStyle: 'italic', marginBottom: 12 }}>
                      {result.retakePrompt}
                    </Text>
                  ) : null}
                  <Pressable
                    onPress={() => {
                      const prevId = scanId;
                      setResult(null);
                      setImageUri(null);
                      setScanId(null);
                      setFollowUpOf(prevId);
                      // Auto-switch view tag based on retake suggestion
                      const p = (result.retakePrompt || '').toLowerCase();
                      if (selected.key === 'soybean') {
                        if (p.includes('underside')) setViewTag('soybean_leaf_underside');
                        else if (p.includes('root') || p.includes('nodule')) setViewTag('soybean_root_nodules');
                        else if (p.includes('pod') || p.includes('seed')) setViewTag('soybean_pod_closeup');
                        else if (p.includes('stem')) setViewTag('soybean_stem_cross_section');
                        else setViewTag('soybean_leaf_lesion_closeup');
                      } else if (selected.key === 'sweet_potato') {
                        if (p.includes('underside')) setViewTag('sweetpotato_leaf_underside');
                        else if (p.includes('vine') || p.includes('stalk')) setViewTag('sweetpotato_vine_cross_section');
                        else if (p.includes('root') || p.includes('tuber')) setViewTag('sweetpotato_storage_root_cross_section');
                        else setViewTag('sweetpotato_leaf_lesion_closeup');
                      } else if (selected.key === 'tomato') {
                        if (p.includes('fruit') || p.includes('calyx')) setViewTag('tomato_fruit_lesion_closeup');
                        else if (p.includes('root')) setViewTag('tomato_root_washed');
                        else if (p.includes('stem') || p.includes('vascular')) setViewTag('tomato_stem_cross_section');
                        else if (p.includes('field') || p.includes('patch')) setViewTag('tomato_field_pattern');
                        else if (p.includes('curl') || p.includes('virus')) setViewTag('tomato_leaf_curl_detail');
                        else if (p.includes('underside')) setViewTag('tomato_leaf_underside');
                        else setViewTag('tomato_leaf_lesion_closeup');
                      } else if (selected.key === 'groundnut') {
                        if (p.includes('underside')) setViewTag('groundnut_leaf_underside');
                        else if (p.includes('peg')) setViewTag('groundnut_peg_closeup');
                        else if (p.includes('pod')) setViewTag('groundnut_pod_shell_closeup');
                        else if (p.includes('kernel') || p.includes('aflatoxin') || p.includes('seed')) setViewTag('groundnut_kernel_closeup');
                        else if (p.includes('root') || p.includes('nodule')) setViewTag('groundnut_root_nodules');
                        else if (p.includes('stem')) setViewTag('groundnut_stem_cross_section');
                        else if (p.includes('field')) setViewTag('groundnut_field_pattern');
                        else setViewTag('groundnut_leaf_lesion_closeup');
                      } else {
                        if (p.includes('underside')) setViewTag('underside_shade');
                        else if (p.includes('stalk')) setViewTag('stalk_split');
                        else if (p.includes('root')) setViewTag('root_washed');
                      }
                    }}
                    style={{ paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#ffb300', alignItems: 'center' }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 }}>
                      RETAKE WITH RECOMMENDED VIEW
                    </Text>
                  </Pressable>
                </View>
              ) : null}


              {result.multi_view_case?.structured_differentials ? (
                <View style={styles.predCard}>
                  <Text style={styles.sectionLabel}>STRUCTURED DIFFERENTIALS · NOT DIAGNOSES</Text>
                  {Object.entries(result.multi_view_case.structured_differentials.domains || {}).map(([domain, items]: [string, any]) => (
                    <View key={domain} style={{ marginTop: 8 }}>
                      <Text style={{ color: palette.neon, fontSize: 11, fontWeight: '900' }}>{domain.replace(/_/g, ' ').toUpperCase()} · {Array.isArray(items) ? items.length : 0}</Text>
                      {(items as any[]).map((item: any) => (
                        <View key={item.card_id} style={{ marginTop: 5 }}>
                          <Text style={{ color: (soilMode ? '#000000' : '#fff'), fontSize: 11 }}>• {item.label} — {item.evidence_status || 'unreviewed'}; missing context: {(item.missing_context || []).join(', ') || 'none reported'}</Text>
                          {item.discovery_status === 'not_seeded_not_expert_reviewed' ? <Text style={{ color: '#fbbf24', fontSize: 9, marginTop: 3 }}>DRAFT DISCOVERY LEAD · NOT EXPERT REVIEWED</Text> : null}
                          {(item.source_refs || []).length > 0 ? (
                            <View style={{ marginTop: 4 }}>
                              {(item.source_refs as any[]).map((source: any, sourceIndex: number) => (
                                <Text key={source.source_id || sourceIndex} onPress={() => source.url ? Linking.openURL(source.url) : undefined} style={{ color: '#93c5fd', fontSize: 9, marginTop: 3, textDecorationLine: source.url ? 'underline' : 'none' }}>
                                  SOURCE: {typeof source === 'string' ? source : source.title || source.source_id}
                                </Text>
                              ))}
                            </View>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  ))}
                  {(result.multi_view_case.structured_differentials.laboratory_escalations || []).length > 0 ? (
                    <View style={{ marginTop: 12 }}>
                      <Text style={{ color: '#fbbf24', fontSize: 11, fontWeight: '900' }}>LABORATORY / FIELD VERIFICATION ESCALATION</Text>
                      {result.multi_view_case.structured_differentials.laboratory_escalations.map((item: any, index: number) => (
                        <View key={item.card_id + index} style={{ marginTop: 7 }}>
                          <Text style={{ color: (soilMode ? '#000000' : '#fff'), fontSize: 11, fontWeight: '800' }}>{item.card_id}</Text>
                          <Text style={{ color: '#fcd34d', fontSize: 10, marginTop: 3 }}>{item.trigger}</Text>
                          {item.recommended_tests.map((test: string, i: number) => <Text key={i} style={{ color: '#e5e7eb', fontSize: 10, marginTop: 3 }}>• {test}</Text>)}
                        </View>
                      ))}
                    </View>
                  ) : null}
                  <Text style={{ color: '#94a3b8', fontSize: 10, marginTop: 10 }}>{result.multi_view_case.structured_differentials.safety_message}</Text>
                </View>
              ) : null}

              {result.multi_view_case?.visual_evidence?.length > 0 ? (
                <>
                  <Text style={styles.sectionLabel}>MULTI-VIEW VISUAL EVIDENCE · OBSERVATIONS, NOT DIAGNOSES</Text>
                  {result.multi_view_case.visual_evidence.map((item: any) => (
                    <View key={item.card_id} style={styles.predCard}>
                      <Text style={styles.predLabel}>{item.common_name || item.card_id}</Text>
                      <Text style={{ color: '#fbbf24', fontSize: 10, marginTop: 4, fontWeight: '900' }}>{String(item.evidence_status || 'unreviewed').toUpperCase()} · {item.discovery_status === 'not_seeded_not_expert_reviewed' ? 'DRAFT DISCOVERY LEAD' : 'KB CANDIDATE'} · {item.views_assessed.join(', ')}</Text>
                  <Text style={{ color: '#94a3b8', fontSize: 9, marginTop: 4 }}>AI-reported visual observations; not expert-verified findings.</Text>
                      {item.supporting_evidence?.map((e: any, index: number) => (
                        <Text key={'s'+index} style={{ color: '#bbf7d0', fontSize: 11, lineHeight: 17, marginTop: 5 }}>+ [{e.view_tag}] {e.observation}</Text>
                      ))}
                      {item.contradicting_evidence?.map((e: any, index: number) => (
                        <Text key={'c'+index} style={{ color: '#fecaca', fontSize: 11, lineHeight: 17, marginTop: 5 }}>− [{e.view_tag}] {e.observation}</Text>
                      ))}
                      {item.view_assessments?.filter((view: any) => view.insufficient).map((view: any, index: number) => (
                        <Text key={'i'+index} style={{ color: '#fbbf24', fontSize: 10, lineHeight: 16, marginTop: 5 }}>? [{view.view_tag}] Insufficient visual evidence{view.reason ? ': ' + view.reason : ''}</Text>
                      ))}
                      <View style={{ marginTop: 8 }}>
                        {item.source_refs?.length ? item.source_refs.map((source: any, sourceIndex: number) => (
                          <Text key={source.source_id || sourceIndex} onPress={() => source.url ? Linking.openURL(source.url) : undefined} style={{ color: '#93c5fd', fontSize: 10, marginTop: 3, textDecorationLine: source.url ? 'underline' : 'none' }}>
                            SOURCE TRACE: {typeof source === 'string' ? source : source.title || source.source_id || source.url}
                          </Text>
                        )) : <Text style={{ color: '#93c5fd', fontSize: 10 }}>SOURCE TRACE: No source reference attached to this legacy card.</Text>}
                      </View>
                      {item.source_limitations ? <Text style={{ color: '#94a3b8', fontSize: 9, marginTop: 4 }}>{item.source_limitations}</Text> : null}
                    </View>
                  ))}
                </>
              ) : null}

              {result.capture_quality ? (
                <View style={{ padding: 12, borderRadius: 10, marginBottom: 12, backgroundColor: 'rgba(59,130,246,0.08)', borderWidth: 1, borderColor: 'rgba(59,130,246,0.35)' }}>
                  <Text style={{ color: '#93c5fd', fontSize: 10, fontWeight: '900' }}>CAPTURE QUALITY · {String(result.capture_quality.organ || 'ORGAN').toUpperCase()}</Text>
                  <Text style={{ color: '#e5e7eb', fontSize: 11, marginTop: 4 }}>Sharpness {result.capture_quality.sharpness} · {result.capture_quality.width}×{result.capture_quality.height}px</Text>
                  <Text style={{ color: '#94a3b8', fontSize: 10, marginTop: 4 }}>Image quality does not verify that the selected organ is correctly framed.</Text>
                </View>
              ) : null}

              {result.diagnostic_status === 'provisional_triage' && (result.recommended_capture_views || []).length > 0 ? (
                <View style={{ padding: 14, borderRadius: 12, marginBottom: 14, backgroundColor: 'rgba(0,255,136,0.07)', borderWidth: 1, borderColor: 'rgba(0,255,136,0.35)' }}>
                  <Text style={{ color: '#00ff88', fontSize: 11, fontWeight: '900', marginBottom: 8 }}>MORE VIEWS NEEDED</Text>
                  <Text style={{ color: (soilMode ? '#000000' : '#fff'), fontSize: 11, lineHeight: 17, marginBottom: 10 }}>Capture these additional views to improve the evidence record. They are not yet jointly interpreted by the API.</Text>
                  {result.recommended_capture_views.map((view: string) => (
                    <Text key={view} style={{ color: '#d1fae5', fontSize: 11, marginBottom: 3 }}>• {getCaptureProfile(view).label}</Text>
                  ))}
                  <Pressable onPress={() => { setResult(null); setImageUri(null); setScanId(null); setViewTag(result.recommended_capture_views[0]); setFollowUpOf(scanId); }} style={{ padding: 11, borderRadius: 9, backgroundColor: '#00ff88', alignItems: 'center', marginTop: 8 }}>
                    <Text style={{ color: '#001b10', fontSize: 11, fontWeight: '900' }}>CAPTURE NEXT VIEW</Text>
                  </Pressable>
                </View>
              ) : null}

              {result.diagnostic_status === 'provisional_triage' ? (
                <View style={{ padding: 14, borderRadius: 12, marginBottom: 14, backgroundColor: 'rgba(255,179,0,0.12)', borderWidth: 1, borderColor: '#ffb300' }}>
                  <Text style={{ color: '#ffb300', fontSize: 12, fontWeight: '900', marginBottom: 6 }}>NO CONFIRMED DIAGNOSIS</Text>
                  <Text style={{ color: (soilMode ? '#000000' : '#fff'), fontSize: 12, lineHeight: 18 }}>{result.diagnostic_message || 'The scientific evidence release gate is closed.'}</Text>
                </View>
              ) : null}

              {result.diagnostic_status !== 'provisional_triage' ? <Text style={styles.sectionLabel}>MODEL OUTPUT SCORES · NOT PROBABILITIES</Text> : null}
              {result.diagnostic_status !== 'provisional_triage' ? (result.predictions || []).slice(0, 8).map((p: any, i: number) => (
                <View key={i} style={styles.predCard}>
                  <View style={styles.predRow}>
                    <Text style={styles.predLabel}>{p.label}</Text>
                    <Text style={styles.predPct}>{p.confidence.toFixed(1)}%</Text>
                  </View>
                  <View style={styles.barBg}>
                    <View style={[styles.barFill, { width: (Math.min(p.confidence, 100) + '%') as any }]} />
                  </View>
                </View>
              )) : null}

              {result.diagnostic_status === 'provisional_triage' && (result.l4_candidate_pack?.candidates || []).length > 0 ? (
                <>
                  <Text style={styles.sectionLabel}>UNVERIFIED CONDITIONS TO CHECK · NOT DIAGNOSES</Text>
                  {(result.l4_candidate_pack?.candidates || []).slice(0, 8).map((candidate: any, index: number) => (
                    <View key={candidate.card_id || index} style={styles.predCard}>
                      <Text style={styles.predLabel}>{candidate.common_name || candidate.card_id}</Text>
                      <Text style={{ color: '#ffb300', fontSize: 10, marginTop: 5, fontWeight: '800' }}>
                        {(candidate.evidence_status || 'unreviewed').toUpperCase()} · {candidate.category || 'condition'}
                        {candidate.quarantine_flag ? ' · QUARANTINED' : ''}
                      </Text>
                      {(candidate.discriminators?.for_traits || []).length > 0 ? (
                        <View style={{ marginTop: 9 }}>
                          <Text style={{ color: '#00ff88', fontSize: 10, fontWeight: '900', marginBottom: 4 }}>SUPPORTING FEATURES TO CHECK</Text>
                          {candidate.discriminators.for_traits.slice(0, 4).map((item: any, i: number) => (
                            <Text key={i} style={{ color: '#d1fae5', fontSize: 11, lineHeight: 16 }}>• {typeof item === 'string' ? item : item.description || item.feature || JSON.stringify(item)}</Text>
                          ))}
                        </View>
                      ) : null}
                      {(candidate.discriminators?.against_traits || []).length > 0 ? (
                        <View style={{ marginTop: 8 }}>
                          <Text style={{ color: '#ff6b6b', fontSize: 10, fontWeight: '900', marginBottom: 4 }}>CONTRADICTING FEATURES TO CHECK</Text>
                          {candidate.discriminators.against_traits.slice(0, 4).map((item: any, i: number) => (
                            <Text key={i} style={{ color: '#fecaca', fontSize: 11, lineHeight: 16 }}>• {typeof item === 'string' ? item : item.description || item.feature || JSON.stringify(item)}</Text>
                          ))}
                        </View>
                      ) : null}
                      {Array.isArray(candidate.source_refs || candidate.sources) && (candidate.source_refs || candidate.sources).length > 0 ? (
                        <Text style={{ color: '#93c5fd', fontSize: 10, marginTop: 8 }}>SOURCE TRACE: {(candidate.source_refs || candidate.sources).map((s: any) => typeof s === 'string' ? s : s.source_id || s.id || s.title || s.url).join(' · ')}</Text>
                      ) : (
                        <Text style={{ color: '#94a3b8', fontSize: 10, marginTop: 8 }}>No source-level citation is attached to this legacy card.</Text>
                      )}
                      {candidate.discriminators?.lab_confirm ? (
                        <Text style={{ color: '#ffb300', fontSize: 10, fontWeight: '900', marginTop: 8 }}>LAB CONFIRMATION: {Array.isArray(candidate.discriminators.lab_confirm) ? candidate.discriminators.lab_confirm.join('; ') : String(candidate.discriminators.lab_confirm)}</Text>
                      ) : null}
                    </View>
                  ))}
                </>
              ) : null}

              {result.l5_analysis && result.l5_analysis.differential ? (
                <>
                  <Text style={styles.sectionLabel}>L5 DEEPSEEK DIFFERENTIAL</Text>
                  {result.l5_analysis.safety_flags && result.l5_analysis.safety_flags.length > 0 ? (
                    <View style={{ marginBottom: 12 }}>
                      {result.l5_analysis.safety_flags.map((flag: any, idx: number) => (
                        <View
                          key={idx}
                          style={{
                            padding: 12, borderRadius: 10, marginBottom: 6,
                            backgroundColor: flag.severity === 'high' ? 'rgba(255,59,92,0.15)' :
                                            flag.severity === 'medium' ? 'rgba(255,179,0,0.15)' :
                                            'rgba(59,130,246,0.15)',
                            borderWidth: 1,
                            borderColor: flag.severity === 'high' ? '#ff3b5c' :
                                        flag.severity === 'medium' ? '#ffb300' : '#3b82f6',
                          }}
                        >
                          <Text style={{
                            fontSize: 11, fontWeight: '900', letterSpacing: 1,
                            color: flag.severity === 'high' ? '#ff3b5c' :
                                   flag.severity === 'medium' ? '#ffb300' : '#3b82f6',
                            marginBottom: 4,
                          }}>
                            ⚠ {String(flag.type || '').toUpperCase().replace('_', ' ')} · {String(flag.severity || '').toUpperCase()}
                          </Text>
                          <Text style={{ fontSize: 12, color: (soilMode ? '#000000' : '#fff'), lineHeight: 18 }}>
                            {flag.message}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {result.l5_analysis.differential
                    .filter((d: any) => d.evidence_for && d.evidence_for.length > 0)
                    .slice(0, 4)
                    .map((d: any, idx: number) => {
                      const match = result.l5_analysis!.differential.find(
                        (x: any) => x.card_id === result.l5_analysis!.best_candidate_id
                      );
                      const isBest = d.card_id === result.l5_analysis!.best_candidate_id;
                      return (
                        <View
                          key={idx}
                          style={{
                            padding: 14, borderRadius: 12, marginBottom: 8,
                            backgroundColor: isBest ? 'rgba(0,255,136,0.08)' : 'rgba(0,0,0,0.5)',
                            borderWidth: 1,
                            borderColor: isBest ? '#00ff88' : '#333',
                          }}
                        >
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                            <Text style={{
                              fontSize: 13, fontWeight: '900', color: (soilMode ? '#000000' : '#fff'), flex: 1,
                            }}>
                              {d.card_id}
                            </Text>
                            <Text style={{
                              fontSize: 13, fontWeight: '900',
                              color: isBest ? '#00ff88' : '#8899a6',
                            }}>
                              {typeof d.match_score === 'number' ? `${d.match_score}%` : '—'}
                            </Text>
                          </View>

                          {d.evidence_for && d.evidence_for.length > 0 ? (
                            <>
                              <Text style={{ fontSize: 10, fontWeight: '900', color: '#00ff88', letterSpacing: 1, marginBottom: 4 }}>
                                ✓ EVIDENCE FOR
                              </Text>
                              {d.evidence_for.slice(0, 3).map((e: string, i: number) => (
                                <Text key={i} style={{ fontSize: 11, color: '#e5e7eb', lineHeight: 16, marginBottom: 2 }}>
                                  • {e}
                                </Text>
                              ))}
                            </>
                          ) : null}

                          {d.evidence_against && d.evidence_against.length > 0 ? (
                            <>
                              <Text style={{ fontSize: 10, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1, marginTop: 8, marginBottom: 4 }}>
                                ✗ EVIDENCE AGAINST
                              </Text>
                              {d.evidence_against.slice(0, 2).map((e: string, i: number) => (
                                <Text key={i} style={{ fontSize: 11, color: '#8899a6', lineHeight: 16, marginBottom: 2 }}>
                                  • {e}
                                </Text>
                              ))}
                            </>
                          ) : null}
                        </View>
                      );
                    })}

                  {result.l5_analysis.reasoning ? (
                    <View style={{
                      padding: 14, borderRadius: 12, marginBottom: 12,
                      backgroundColor: 'rgba(59,130,246,0.08)',
                      borderWidth: 1, borderColor: 'rgba(59,130,246,0.3)',
                    }}>
                      <Text style={{ fontSize: 10, fontWeight: '900', color: '#3b82f6', letterSpacing: 1, marginBottom: 6 }}>
                        L5 REASONING
                      </Text>
                      <Text style={{ fontSize: 12, color: '#e5e7eb', lineHeight: 18 }}>
                        {result.l5_analysis.reasoning}
                      </Text>
                    </View>
                  ) : null}

                  {result.l5_analysis.lab_confirmation_required ? (
                    <View style={{
                      padding: 12, borderRadius: 10, marginBottom: 12,
                      backgroundColor: 'rgba(255,179,0,0.15)',
                      borderWidth: 1, borderColor: '#ffb300',
                    }}>
                      <Text style={{ fontSize: 11, fontWeight: '900', color: '#ffb300', letterSpacing: 1 }}>
                        🧪 LAB CONFIRMATION RECOMMENDED
                      </Text>
                      <Text style={{ fontSize: 11, color: (soilMode ? '#000000' : '#fff'), marginTop: 4, lineHeight: 16 }}>
                        Visual evidence alone is insufficient for a definitive diagnosis. Contact your nearest extension office for a sample test.
                      </Text>
                    </View>
                  ) : null}
                </>
              ) : null}


              <Text style={styles.sectionLabel}>{result.diagnostic_status === 'provisional_triage' ? 'NEXT SAFE STEPS' : "GAIA'S ACTION PLAN"}</Text>
              {result.recommendations ? (
                <View style={styles.adviceCard}>
                  <MarkdownOutput content={result.recommendations} />
                </View>
              ) : (
                <View style={styles.adviceCard}>
                  <ActivityIndicator color={palette.neon} />
                  <Text style={styles.adviceLoading}>Preparing your action plan…</Text>
                </View>
              )}

              <AskGaiaPanel
                disease={result.diagnostic_status === 'provisional_triage' ? '' : (top?.label || '')}
                cropLabel={selected.label}
                contextType={config.contextType || 'crop'}
                confidence={undefined}
                      scanId={scanId}
      />

              <View style={{ height: 120 }} />
            </ScrollView>
          </LinearGradient>
        </ImageBackground>
      </View>
    );
  }

  // ----- INPUT VIEW -----
  return (
    <View style={styles.root}>
      <ImageBackground source={{ uri: backdrop }} style={styles.bg} imageStyle={{ opacity: 0.28 }}>
        <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0.88)'] as any} style={styles.overlay}>
          <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
            <Text style={styles.kicker}>{config.title}</Text>
            <Text style={styles.title}>{config.emoji}  {config.subtitle}</Text>

            <View style={styles.scanBar}>
              <Text style={styles.scanText}>{scansRemaining} SCANS LEFT</Text>
            </View>

            <Pressable onPress={() => setShowPicker(true)} style={styles.selector}>
              <Text style={styles.selectorLabel}>{selected.label}</Text>
              <Text style={styles.selectorCaret}>v</Text>
            </Pressable>
        <Text style={styles.sectionLabel}>CAPTURE ORGAN / VIEW</Text>
        <Text style={{ color: '#cbd5e1', fontSize: 12, lineHeight: 18, marginBottom: 10 }}>
          {getCaptureProfile(viewTag, selected.key).instruction}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {captureProfiles.map((v) => (
            <Pressable
              key={v.key}
              onPress={() => { setViewTag(v.key); setImageUri(null); setResult(null); }}
              style={{
                width: '48%',
                padding: 11,
                borderRadius: 10,
                alignItems: 'center',
                backgroundColor: viewTag === v.key ? palette.neon : 'rgba(0,0,0,0.55)',
                borderWidth: 1,
                borderColor: viewTag === v.key ? palette.neon : palette.border,
              }}
            >
              <Text style={{
                fontSize: 10, fontWeight: '900',
                color: viewTag === v.key ? palette.obsidian : (soilMode ? '#000000' : '#fff'),
                letterSpacing: 0.3,
              }}>{v.label}</Text>
              <Text style={{ fontSize: 9, color: viewTag === v.key ? palette.obsidian : '#9ca3af', marginTop: 3 }}>
                {v.organ.toUpperCase()}
              </Text>
            </Pressable>
          ))}
        </View>

        {selected.key === 'yam' && (
          <View style={{ marginBottom: 12 }}>
            <Text style={styles.sectionLabel}>YAM SPECIES — FARMER DECLARATION</Text>
            <Text style={{ color: '#cbd5e1', fontSize: 11, marginBottom: 8 }}>
              Select the species you believe you planted. GAIA does not verify species from this photograph.
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {[
                { key: 'Dioscorea rotundata', label: 'White yam — D. rotundata' },
                { key: 'Dioscorea alata', label: 'Water yam — D. alata' },
                { key: 'Dioscorea cayenensis', label: 'Yellow yam — D. cayenensis' },
                { key: 'Dioscorea dumetorum', label: 'Trifoliate / bitter yam — D. dumetorum' },
                { key: 'Dioscorea bulbifera', label: 'Aerial yam — D. bulbifera' },
                { key: 'unknown', label: 'Not sure / unknown' },
              ].map((item) => (
                <Pressable
                  key={item.key}
                  onPress={() => { setYamSpecies(item.key); setDiagnosticCaseId(null); setCaseImages([]); setImageUri(null); setResult(null); }}
                  style={{
                    paddingHorizontal: 10, paddingVertical: 8, borderRadius: 999,
                    backgroundColor: yamSpecies === item.key ? palette.neon : 'rgba(0,0,0,0.55)',
                    borderWidth: 1, borderColor: yamSpecies === item.key ? palette.neon : palette.border,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: yamSpecies === item.key ? palette.obsidian : (soilMode ? '#000000' : '#fff') }}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <Text style={styles.sectionLabel}>GROWTH STAGE</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {growthStageOptions.map((s) => (
            <Pressable
              key={s.k}
              onPress={() => setGrowthStage(s.k as any)}
              style={{
                paddingHorizontal: 12, paddingVertical: 8,
                borderRadius: 999,
                backgroundColor: growthStage === s.k ? palette.neon : 'rgba(0,0,0,0.55)',
                borderWidth: 1,
                borderColor: growthStage === s.k ? palette.neon : palette.border,
              }}
            >
              <Text style={{
                fontSize: 11, fontWeight: '800',
                color: growthStage === s.k ? palette.obsidian : (soilMode ? '#000000' : '#fff'),
              }}>{s.l}</Text>
            </Pressable>
          ))}
        </View>


            {imageUri ? (
              <View style={styles.previewBox}>
                <Image source={{ uri: imageUri }} style={styles.preview} />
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
                  <Text style={styles.cameraIcon}>CAM</Text>
                  <Text style={styles.cameraHint}>TAP TO OPEN CAMERA</Text>
                </View>
              </Pressable>
            )}

            {config.contextType === 'crop' ? (
              <Pressable onPress={() => setShowViewPicker(true)} style={[styles.selector, { marginTop: 12 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.selectorLabel}>CAPTURE VIEW · {getCaptureProfile(viewTag, selected.key).label}</Text>
                  <Text style={{ color: '#94a3b8', fontSize: 10, marginTop: 5 }}>{getCaptureProfile(viewTag, selected.key).instruction}</Text>
                  <Text style={{ color: '#64748b', fontSize: 9, marginTop: 4 }}>Minimum short edge {getCaptureProfile(viewTag, selected.key).minimumPixels}px · sharpness threshold {getCaptureProfile(viewTag, selected.key).minimumSharpness}</Text>
                </View>
                <Text style={styles.selectorCaret}>CHANGE</Text>
              </Pressable>
            ) : null}

            <View style={styles.actionRow}>
              <Pressable onPress={pickFromGallery} style={styles.actionBtn}>
                <Text style={styles.actionBtnLabel}>ALBUM</Text>
              </Pressable>
              <Pressable onPress={requestCamera} style={styles.actionBtn}>
                <Text style={styles.actionBtnLabel}>CAMERA</Text>
              </Pressable>
              <Pressable onPress={() => { setImageUri(null); setResult(null); }} style={styles.actionBtn}>
                <Text style={styles.actionBtnLabel}>RESET</Text>
              </Pressable>
            </View>

            {imageUri && config.contextType === 'crop' && multiViewCasesEnabled ? (
              <>
                <Pressable onPress={addCurrentViewToCase} disabled={loading} style={styles.cta}>
                  {loading
                    ? <ActivityIndicator color={palette.obsidian} />
                    : <Text style={styles.ctaText}>ADD THIS VIEW TO DIAGNOSTIC CASE</Text>}
                </Pressable>
                <Text style={{ color: '#94a3b8', fontSize: 10, lineHeight: 15, marginTop: 8 }}>
                  Crop assessments require multiple crop-specific evidence views. A single photograph is not submitted as a standalone diagnosis.
                </Text>
              </>
            ) : null}

            {imageUri && (config.contextType !== 'crop' || !multiViewCasesEnabled) ? (
              <Pressable onPress={analyze} disabled={loading} style={styles.cta}>
                {loading ? <ActivityIndicator color={palette.obsidian} /> : <Text style={styles.ctaText}>{config.contextType === 'crop' ? 'RUN PROVISIONAL SINGLE-PHOTO TRIAGE' : 'ANALYZE WITH AI'}</Text>}
              </Pressable>
            ) : null}

            {diagnosticCaseId && config.contextType === 'crop' && multiViewCasesEnabled ? (
              <View style={{ marginTop: 14, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: palette.border, backgroundColor: 'rgba(0,0,0,0.45)' }}>
                <Text style={{ color: palette.neon, fontSize: 11, fontWeight: '900' }}>ACTIVE MULTI-IMAGE CASE</Text>
                <Text style={{ color: (soilMode ? '#000000' : '#fff'), fontSize: 11, marginTop: 5 }}>{caseImages.length} image(s) attached · {caseImages.map((item) => item.viewTag).join(', ')}</Text>
                <View style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: palette.border }}>
                  <Text style={{ color: palette.neon, fontSize: 10, fontWeight: '900', marginBottom: 8 }}>FIELD CONTEXT · OPTIONAL BUT IMPORTANT FOR NUTRIENT / ABIOTIC DIFFERENTIALS</Text>
                  {([
                    ['field_pattern', 'Field pattern (whole field, patches, rows, edges)'],
                    ['soil_test', 'Soil test results / pH / EC'],
                    ['tissue_test', 'Plant tissue test results'],
                    ['weather_history', 'Recent drought, heat or heavy rain'],
                    ['irrigation_or_waterlogging_history', 'Irrigation, flooding or drainage history'],
                    ['fertilizer_history', 'Fertilizer / manure history'],
                    ['herbicide_or_spray_history', 'Herbicide / pesticide / spray history'],
                  ] as const).map(([key, label]) => (
                    <TextInput
                      key={key}
                      value={(fieldContext as any)[key]}
                      onChangeText={(value) => { setFieldContext((old) => ({ ...old, [key]: value })); setContextSaved(false); }}
                      placeholder={label}
                      placeholderTextColor="#94a3b8"
                      multiline
                      style={{ color: (soilMode ? '#000000' : '#fff'), fontSize: 11, minHeight: 38, paddingHorizontal: 10, paddingVertical: 8, marginTop: 6, borderRadius: 8, borderWidth: 1, borderColor: palette.border, backgroundColor: 'rgba(255,255,255,0.04)' }}
                    />
                  ))}
                  <Pressable onPress={saveDiagnosticFieldContext} disabled={loading} style={[styles.actionBtn, { marginTop: 8 }]}>
                    <Text style={styles.actionBtnLabel}>{contextSaved ? 'FIELD CONTEXT SAVED' : 'SAVE FIELD CONTEXT'}</Text>
                  </Pressable>
                </View>
                {caseImages.length >= 2 ? (
                  <Pressable onPress={analyzeMultiViewCase} disabled={loading} style={[styles.cta, { marginTop: 10 }]}>
                    {loading ? <ActivityIndicator color={palette.obsidian} /> : <Text style={styles.ctaText}>ANALYZE {caseImages.length} VIEWS TOGETHER</Text>}
                  </Pressable>
                ) : (
                  <Text style={{ color: '#fbbf24', fontSize: 10, marginTop: 8 }}>Add at least one more distinct view before analysis.</Text>
                )}
              </View>
            ) : null}

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.tips}>
              <Text style={styles.tipsTitle}>{t('diagnose.tipsHeading')}</Text>
              <Text style={styles.tip}>{t('diagnose.tipsUseDaylight')}</Text>
              <Text style={styles.tip}>{t('diagnose.tipsFillFrame')}</Text>
              <Text style={styles.tip}>{t('diagnose.tipsAvoidShadows')}</Text>
            </View>

            <View style={{ height: 140 }} />
          </ScrollView>
        </LinearGradient>
      </ImageBackground>

      <Modal visible={showViewPicker} transparent animationType="slide" onRequestClose={() => setShowViewPicker(false)}>
        <Pressable style={styles.modalBg} onPress={() => setShowViewPicker(false)}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>SELECT ORGAN-SPECIFIC CAPTURE VIEW</Text>
            <FlatList
              data={captureProfiles}
              keyExtractor={(item) => item.key}
              renderItem={({ item }) => (
                <Pressable onPress={() => { setViewTag(item.key); setShowViewPicker(false); setImageUri(null); }} style={[styles.modalItem, viewTag === item.key && styles.modalItemActive]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalLabel}>{item.label}</Text>
                    <Text style={{ color: '#94a3b8', fontSize: 10, marginTop: 4 }}>{item.instruction}</Text>
                    <Text style={{ color: '#64748b', fontSize: 9, marginTop: 3 }}>Minimum {item.minimumPixels}px · sharpness {item.minimumSharpness}</Text>
                  </View>
                  {viewTag === item.key && <Text style={styles.modalCheck}>✓</Text>}
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>

      <Modal visible={showPicker} transparent animationType="slide" onRequestClose={() => setShowPicker(false)}>
        <Pressable style={styles.modalBg} onPress={() => setShowPicker(false)}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>SELECT {config.title}</Text>
            <FlatList
              data={config.options}
              keyExtractor={(item) => item.key}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => { setSelected(item); setYamSpecies(''); setViewTag(getRecommendedViews('leaf', item.key)[0]); setShowPicker(false); setDiagnosticCaseId(null); setCaseImages([]); setImageUri(null); setResult(null); setFieldContext({ field_pattern: '', soil_test: '', tissue_test: '', soil_ph: '', weather_history: '', irrigation_or_waterlogging_history: '', fertilizer_history: '', herbicide_or_spray_history: '' }); setContextSaved(false); }}
                  style={[styles.modalItem, selected.key === item.key && styles.modalItemActive]}
                >
                  <Text style={styles.modalLabel}>{item.label}</Text>
                  {selected.key === item.key && <Text style={styles.modalCheck}>✓</Text>}
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const createStyles = (p: any, soilMode = false) => StyleSheet.create({
  root: { flex: 1, backgroundColor: soilMode ? '#ffffff' : p.obsidian },
  bg: { flex: 1 },
  overlay: { flex: 1, backgroundColor: soilMode ? '#ffffff' : 'transparent' },
  scroll: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 40 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.neon, marginBottom: 16 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 2, color: p.neon },
  title: { fontSize: 30, fontWeight: '900', color: soilMode ? '#000000' : '#fff', letterSpacing: -1, marginTop: 6 },
  scanBar: {
    marginTop: 18, padding: 12, borderRadius: 12,
    backgroundColor: soilMode ? '#f3f4f6' : 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: p.borderHi,
    alignSelf: 'flex-start',
  },
  scanText: { fontSize: 12, fontWeight: '800', letterSpacing: 1.5, color: p.neon },
  selector: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: 14, padding: 16, borderRadius: 14,
    backgroundColor: soilMode ? '#f3f4f6' : 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: p.border,
  },
  selectorLabel: { fontSize: 15, color: (soilMode ? '#000000' : '#fff'), fontWeight: '700' },
  selectorCaret: { color: p.neon, fontWeight: '900', fontSize: 14 },
  cameraBox: {
    marginTop: 16, aspectRatio: 1, borderRadius: 24, overflow: 'hidden',
    backgroundColor: '#000', borderWidth: 1, borderColor: p.borderHi, position: 'relative',
  },
  camera: { flex: 1 },
  cameraPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  cameraIcon: { fontSize: 22, color: p.neon, fontWeight: '900', letterSpacing: 3 },
  cameraHint: { fontSize: 11, color: 'rgba(255,255,255,0.6)', letterSpacing: 1.5, fontWeight: '700' },
  frameOverlay: {
    position: 'absolute', top: '15%', left: '15%', right: '15%', bottom: '15%',
    borderWidth: 2, borderColor: p.neon, borderRadius: 20, opacity: 0.8,
  },
  shutter: {
    position: 'absolute', bottom: 22, left: '50%', marginLeft: -36,
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderWidth: 3, borderColor: p.neon,
    alignItems: 'center', justifyContent: 'center',
  },
  shutterInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: p.neon },
  previewBox: {
    marginTop: 16, aspectRatio: 1, borderRadius: 24, overflow: 'hidden',
    borderWidth: 1, borderColor: p.borderHi,
  },
  preview: { flex: 1, resizeMode: 'cover' },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  actionBtn: {
    flex: 1, paddingVertical: 14, borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: p.border,
    alignItems: 'center',
  },
  actionBtnLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: (soilMode ? '#000000' : '#fff') },
  cta: {
    marginTop: 16, paddingVertical: 20, borderRadius: 16,
    backgroundColor: p.neon, alignItems: 'center',
  },
  ctaText: { fontSize: 15, fontWeight: '900', color: p.obsidian, letterSpacing: 1 },
  error: { color: p.danger, textAlign: 'center', marginTop: 12, fontSize: 13 },
  tips: {
    marginTop: 22, padding: 16, borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.5)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },
  tipsTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.neon, marginBottom: 8 },
  tip: { fontSize: 13, color: 'rgba(255,255,255,0.8)', marginBottom: 4 },
  resultHero: { borderRadius: 24, padding: 32, alignItems: 'center', marginTop: 8 },
  resultIcon: { fontSize: 60, color: '#000', fontWeight: '900' },
  resultLabel: { fontSize: 24, fontWeight: '900', color: '#000', marginTop: 8, textAlign: 'center' },
  resultConf: { fontSize: 11, letterSpacing: 1.5, fontWeight: '800', color: '#000', marginTop: 8 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: 'rgba(255,255,255,0.6)', marginTop: 22, marginBottom: 10 },
  predCard: {
    padding: 14, borderRadius: 14, marginBottom: 8,
    backgroundColor: soilMode ? '#f3f4f6' : 'rgba(0,0,0,0.5)', borderWidth: 1, borderColor: p.border,
  },
  predRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  predLabel: { fontSize: 14, color: (soilMode ? '#000000' : '#fff'), fontWeight: '600', flex: 1 },
  predPct: { fontSize: 14, color: p.neon, fontWeight: '900' },
  barBg: { height: 6, backgroundColor: 'rgba(0,255,136,0.15)', borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: p.neon, borderRadius: 3 },
  actionsCard: {
    padding: 16, borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.5)', borderWidth: 1, borderColor: p.border,
  },
  actionTitle: { fontSize: 14, color: p.neon, fontWeight: '800' },
  adviceCard: { padding: 16, borderRadius: 14, backgroundColor: soilMode ? '#f3f4f6' : 'rgba(0,0,0,0.45)', borderWidth: 1, borderColor: p.border, marginBottom: 12 },
  adviceLoading: { color: p.textMuted, fontSize: 12, marginTop: 8, textAlign: 'center' },
  actionBody: { fontSize: 13, color: 'rgba(255,255,255,0.75)', marginTop: 6, lineHeight: 19 },
  divider: { height: 1, backgroundColor: p.border, marginVertical: 12 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: '#0a0a0a', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    padding: 22, maxHeight: '70%', borderTopWidth: 1, borderColor: p.borderHi,
  },
  modalTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: 'rgba(255,255,255,0.6)', marginBottom: 14 },
  modalItem: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 16, borderRadius: 14, marginBottom: 8,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  modalItemActive: { backgroundColor: p.neonSoft, borderWidth: 1, borderColor: p.borderHi },
  modalLabel: { fontSize: 15, color: (soilMode ? '#000000' : '#fff'), fontWeight: '600', flex: 1 },
  modalCheck: { color: p.neon, fontSize: 18, fontWeight: '900' },
});