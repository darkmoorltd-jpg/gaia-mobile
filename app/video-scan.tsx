import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useTheme, darkPalette } from '../src/theme/index';
type Palette = typeof darkPalette;
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';
import {
  closeFieldCase, createFieldCase, uploadFieldEvidence,
} from 'src/services/agriculturalIntelligence/fieldCaseRepository';
import { assessFrameQuality } from 'src/services/agriculturalIntelligence/frameQuality';
import { assignFarmObservationZone, type SpatialAssignment } from '../src/services/agriculturalIntelligence/farmSpatialIntelligence';
import { createFarmSamplingPlan, matchPointToSamplingStation, type StationMatch } from '../src/services/agriculturalIntelligence/repeatableSpatialSampling';
import { analyzeAndPersistFieldEvidence, type PersistedSpecialistResult } from 'src/services/agriculturalIntelligence/analyzeFieldEvidence';
import {
  VideoCaptureController, type CaptureSummary,
} from 'src/services/agriculturalIntelligence/videoCaptureController';
import { VIDEO_DETECTION_CAPABILITIES, VIDEO_DETECTION_PRINCIPLES } from '../src/services/agriculturalIntelligence/videoDetectionCapabilities';

type Farm = {
  id: string;
  name: string | null;
  boundary_status: string | null;
  polygon_geojson: unknown;
};

type CameraFrame = { uri: string };

const CONSENT_VERSION = 'uaia-video-capture-v1.0';
const MAX_FRAMES = 20;
const FRAME_INTERVAL_MS = 2_000;

function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export default function VideoScanScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const { user } = useAuth();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const controllerRef = useRef<VideoCaptureController<CameraFrame> | null>(null);
  const activeCaseIdRef = useRef<string | null>(null);
  const locationRef = useRef<Location.LocationObject | null>(null);
  const locationPermissionGrantedRef = useRef(false);

  const [farms, setFarms] = useState<Farm[]>([]);
  const [farmId, setFarmId] = useState('');
  const [loadingFarms, setLoadingFarms] = useState(true);
  const [captureConsent, setCaptureConsent] = useState(false);
  const [locationConsent, setLocationConsent] = useState(false);
  const [captureFocus, setCaptureFocus] = useState<'vegetation' | 'soil_surface'>('vegetation');
  const [selectedGrowthStage, setSelectedGrowthStage] = useState('unknown');
  const [scanning, setScanning] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [acceptedCount, setAcceptedCount] = useState(0);
  const [rejectedCount, setRejectedCount] = useState(0);
  const [lastQuality, setLastQuality] = useState<string>('');
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<CaptureSummary | null>(null);
  const [specialistResults, setSpecialistResults] = useState<PersistedSpecialistResult[]>([]);
  const [zoneCounts, setZoneCounts] = useState<Record<string, number>>({});
  const [stationCounts, setStationCounts] = useState<Record<string, number>>({});
  const [unmatchedStationCount, setUnmatchedStationCount] = useState(0);

  const selectedFarm = farms.find((farm) => farm.id === farmId) ?? null;
  const samplingPlan = createFarmSamplingPlan(selectedFarm?.polygon_geojson, selectedFarm?.boundary_status);

  useEffect(() => {
    let mounted = true;
    const loadFarms = async () => {
      if (!user?.id) {
        if (mounted) {
          setFarms([]);
          setLoadingFarms(false);
        }
        return;
      }
      setLoadingFarms(true);
      const { data, error: queryError } = await supabase
        .from('farmer_farms')
        .select('id,name,boundary_status,polygon_geojson')
        .eq('farmer_user_id', user.id)
        .order('created_at', { ascending: false });
      if (!mounted) return;
      if (queryError) setError(queryError.message);
      const owned = (data ?? []) as Farm[];
      setFarms(owned);
      setFarmId((current) => current && owned.some((farm) => farm.id === current)
        ? current : (owned[0]?.id ?? ''));
      setLoadingFarms(false);
    };
    void loadFarms();
    return () => { mounted = false; };
  }, [user?.id]);

  const finishCapture = useCallback(async (result: CaptureSummary) => {
    setScanning(false);
    setSummary(result);
    const caseId = activeCaseIdRef.current;
    if (caseId) {
      try {
        await closeFieldCase(caseId, result.acceptedFrames > 0 ? 'completed' : 'failed');
      } catch (closeError: any) {
        setError(closeError?.message ?? 'Could not close the field case.');
      }
    }
    activeCaseIdRef.current = null;
    controllerRef.current = null;
  }, []);

  const startCapture = async () => {
    if (!user?.id) {
      setError('Sign in before starting a farm video assessment.');
      return;
    }
    if (!farmId) {
      setError('Select one of your registered farms first.');
      return;
    }
    if (!captureConsent) {
      setError('Agree to field image capture before starting.');
      return;
    }
    setError('');
    setSummary(null);
    setPreparing(true);
    try {
      let cameraGranted = cameraPermission?.granted ?? false;
      if (!cameraGranted) {
        const permission = await requestCameraPermission();
        cameraGranted = permission.granted;
      }
      if (!cameraGranted) throw new Error('Camera permission is required to capture farm evidence.');
      setCameraEnabled(true);
      // Wait for React to mount CameraView after the OS permission prompt.
      for (let attempt = 0; attempt < 20 && !cameraRef.current; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (!cameraRef.current) throw new Error('Camera preview did not initialize. Close and reopen the capture screen.');

      locationRef.current = null;
      locationPermissionGrantedRef.current = false;
      let locationConsentSnapshot: {
        granted: boolean;
        latitude?: number;
        longitude?: number;
        accuracyM?: number | null;
        capturedAt?: string;
      } = { granted: false };

      // Location is requested only after the user explicitly opts in.
      if (locationConsent) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.granted) {
          locationPermissionGrantedRef.current = true;
          const location = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          locationRef.current = location;
          locationConsentSnapshot = {
            granted: true,
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            accuracyM: location.coords.accuracy,
            capturedAt: new Date(location.timestamp).toISOString(),
          };
        } else {
          Alert.alert(
            'Location not shared',
            'GAIA will continue without GPS. You can still capture and assess visual evidence.',
          );
        }
      }

      const created = await createFieldCase({
        farmId,
        sessionId: uuid(),
        cropContext: { growthStage: selectedGrowthStage, growthStageSource: 'farmer_reported' },
        captureConsentGranted: true,
        captureConsentVersion: CONSENT_VERSION,
        location: locationConsentSnapshot,
      });
      activeCaseIdRef.current = created.id;
      setAcceptedCount(0);
      setRejectedCount(0);
      setLastQuality('');
      setSpecialistResults([]);
      setZoneCounts({});
      setStationCounts({});
      setUnmatchedStationCount(0);

      const controller = new VideoCaptureController<CameraFrame>({
        intervalMs: FRAME_INTERVAL_MS,
        maxFrames: MAX_FRAMES,
        maxDurationMs: 60_000,
        capture: async () => {
          if (!cameraRef.current) throw new Error('Camera is not ready.');
          const picture = await cameraRef.current.takePictureAsync({
            quality: 0.82,
            skipProcessing: false,
          });
          return picture?.uri ? { uri: picture.uri } : null;
        },
        onFrame: async (frame) => {
          const quality = await assessFrameQuality(frame.value.uri);
          setLastQuality(
            quality.accepted
              ? `Frame ${frame.index + 1}: quality accepted (blur ${quality.blurScore}).`
              : `Frame ${frame.index + 1}: rejected — ${quality.notes.join(' ')}`,
          );
          if (!quality.accepted) {
            setRejectedCount((count) => count + 1);
            return false;
          }

          // Obtain a new GPS fix for this frame. A session-start fix is not
          // reused as if it represented every later observation point.
          let frameLocation: Location.LocationObject | null = null;
          if (locationConsent && locationPermissionGrantedRef.current) {
            try {
              const candidateFix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
              const fixAgeMs = Date.now() - candidateFix.timestamp;
              frameLocation = fixAgeMs >= 0 && fixAgeMs <= 15_000 ? candidateFix : null;
              locationRef.current = frameLocation;
            } catch {
              frameLocation = null;
            }
          }
          const spatialAssignment: SpatialAssignment = assignFarmObservationZone(
            selectedFarm?.polygon_geojson,
            selectedFarm?.boundary_status,
            frameLocation ? {
              latitude: frameLocation.coords.latitude,
              longitude: frameLocation.coords.longitude,
              accuracyM: frameLocation.coords.accuracy,
            } : null,
          );
          const stationMatch: StationMatch = matchPointToSamplingStation(samplingPlan, frameLocation ? {
            latitude: frameLocation.coords.latitude,
            longitude: frameLocation.coords.longitude,
            accuracyM: frameLocation.coords.accuracy,
          } : null);
          const evidenceId = uuid();
          const uploaded = await uploadFieldEvidence({
            id: evidenceId,
            caseId: created.id,
            uri: frame.value.uri,
            mimeType: 'image/jpeg',
            modality: 'video_frame',
            capturedAt: frame.capturedAt,
            frameIndex: frame.index,
            quality: {
              accepted: true,
              blurScore: quality.blurScore,
              exposureScore: quality.exposureScore,
              glareDetected: quality.glareDetected,
              notes: quality.notes,
              sampledWidth: quality.sampledWidth,
              sampledHeight: quality.sampledHeight,
              spatialAssignment,
              repeatableSampling: stationMatch,
            },
            location: frameLocation ? {
              latitude: frameLocation.coords.latitude,
              longitude: frameLocation.coords.longitude,
              accuracyM: frameLocation.coords.accuracy,
              capturedAt: new Date(frameLocation.timestamp).toISOString(),
            } : null,
          });
          setAcceptedCount((count) => count + 1);
          setZoneCounts((current) => spatialAssignment.zoneId
            ? { ...current, [spatialAssignment.zoneId]: (current[spatialAssignment.zoneId] ?? 0) + 1 }
            : current);
          if (stationMatch.status === 'matched' && stationMatch.stationId) {
            setStationCounts((current) => ({ ...current, [stationMatch.stationId!]: (current[stationMatch.stationId!] ?? 0) + 1 }));
          } else {
            setUnmatchedStationCount((count) => count + 1);
          }

          // Specialist analysis starts only after the private object and ledger
          // row are both committed. Failures never erase the accepted evidence.
          try {
            const results = await analyzeAndPersistFieldEvidence({
              caseId: created.id,
              imageUri: frame.value.uri,
              farmId,
              sessionId: created.session_id,
              focus: captureFocus,
              growthStage: selectedGrowthStage === 'unknown' ? null : selectedGrowthStage,
              evidence: {
                id: evidenceId,
                modality: 'video_frame',
                capturedAt: frame.capturedAt,
                assetRef: uploaded.object_path,
                frameIndex: frame.index,
                quality: {
                  accepted: true,
                  blurScore: quality.blurScore,
                  exposureScore: quality.exposureScore,
                  glareDetected: quality.glareDetected,
                  notes: quality.notes,
                },
                location: frameLocation ? {
                  latitude: frameLocation.coords.latitude,
                  longitude: frameLocation.coords.longitude,
                  accuracyM: frameLocation.coords.accuracy,
                } : null,
              },
            });
            setSpecialistResults((current) => [...current, ...results]);
          } catch (analysisError: any) {
            setError(analysisError?.message || 'Evidence was saved, but specialist analysis could not start.');
          }
          return true;
        },
        onError: (captureError) => {
          setError(captureError instanceof Error ? captureError.message : 'A frame could not be processed.');
        },
        onStopped: finishCapture,
      });
      controllerRef.current = controller;
      setScanning(true);
      controller.start();
    } catch (startError: any) {
      const caseId = activeCaseIdRef.current;
      if (caseId) {
        try { await closeFieldCase(caseId, 'failed'); } catch {}
      }
      activeCaseIdRef.current = null;
      setError(startError?.message ?? 'Could not start video capture.');
    } finally {
      setPreparing(false);
    }
  };

  const stopCapture = async () => {
    const controller = controllerRef.current;
    if (controller) await controller.stop('manual');
  };

  useEffect(() => () => {
    const controller = controllerRef.current;
    if (controller?.isRunning) void controller.stop('cancelled');
  }, []);

  const Checkbox = ({ checked, onPress, label }: {
    checked: boolean; onPress: () => void; label: string;
  }) => (
    <Pressable onPress={onPress} style={styles.consentRow} accessibilityRole="checkbox" accessibilityState={{ checked }}>
      <View style={[styles.checkbox, checked && styles.checkboxOn]}>
        {checked ? <Text style={styles.checkmark}>✓</Text> : null}
      </View>
      <Text style={styles.consentText}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ BACK</Text></Pressable>
        <Text style={styles.kicker}>DARKMOORAI · FIELD INSTRUMENT</Text>
        <Text style={styles.title}>Video Agronomist</Text>
        <Text style={styles.subtitle}>Capture traceable farm evidence. GAIA does not infer field-wide disease or yield from a few frames.</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>1. Select your farm</Text>
        {loadingFarms ? <ActivityIndicator color={palette.neon} /> : farms.length === 0 ? (
          <Text style={styles.muted}>No farms are registered to this account. Register a farm before starting.</Text>
        ) : farms.map((farm) => (
          <Pressable key={farm.id} disabled={scanning || preparing} onPress={() => setFarmId(farm.id)}
            style={[styles.farmCard, farmId === farm.id && styles.farmSelected]}>
            <Text style={styles.farmName}>{farm.name || 'Unnamed farm'}</Text>
            <Text style={styles.muted}>Boundary: {farm.boundary_status || 'Not verified'}</Text>
            {farmId === farm.id ? <Text style={styles.selectedTag}>SELECTED</Text> : null}
          </Pressable>
        ))}

        {selectedFarm ? (
          <Pressable
            onPress={() => router.push({ pathname: '/farm-twin', params: { farmId: selectedFarm.id } } as any)}
            style={[styles.farmCard, { borderColor: palette.neon }]}
          >
            <Text style={styles.farmName}>OPEN DIGITAL FARM TWIN</Text>
            <Text style={styles.muted}>Review this farm's inspection history and recurring specialist observations.</Text>
          </Pressable>
        ) : null}

        <Text style={styles.sectionTitle}>2. Permissions and consent</Text>
        <View style={styles.consentCard}>
          <Checkbox checked={captureConsent} onPress={() => setCaptureConsent((v) => !v)}
            label="I agree that GAIA may capture and securely store photographs/video frames from this farm for the farm assessment I requested. This is operational diagnosis, not automatic permission for AI training." />
          <View style={styles.divider} />
          <Checkbox checked={locationConsent} onPress={() => setLocationConsent((v) => !v)}
            label="Optional: I agree to share my foreground GPS location with this assessment so evidence can be geographically contextualized. I can leave this off." />
          <Text style={styles.note}>Camera permission is requested by your device when you start. GPS permission is requested only if you enable the separate location option.</Text>
        </View>

        <Text style={styles.sectionTitle}>3. Evidence focus</Text>
        <View style={styles.focusRow}>
          <Pressable disabled={scanning || preparing} onPress={() => setCaptureFocus('vegetation')}
            style={[styles.focusButton, captureFocus === 'vegetation' && styles.focusSelected]}>
            <Text style={styles.focusText}>Crops / weeds</Text>
          </Pressable>
          <Pressable disabled={true}
            style={[styles.focusButton, captureFocus === 'soil_surface' && styles.focusSelected]}>
            <Text style={[styles.focusText, styles.focusDisabled]}>SoilID unavailable</Text>
          </Pressable>
        </View>
        <Text style={styles.note}>
          Plant frames are routed to verified CropID and WeedID only. PestID and SoilID are disabled because the current backend does not expose dedicated, verified specialist routes. Soil measurements require laboratory results.
        </Text>

        <Text style={styles.sectionTitle}>4. What GAIA Video Agronomist is designed to detect</Text>
        <View style={styles.consentCard}>
          <Text style={styles.note}>The capability map separates live, verified analysis from planned specialist domains. Planned capabilities are not yet running on your video.</Text>
          {VIDEO_DETECTION_CAPABILITIES.map((capability) => (
            <View key={capability.id} style={styles.capabilityRow}>
              <View style={styles.capabilityHeading}>
                <Text style={styles.capabilityTitle}>{capability.title}</Text>
                <Text style={capability.status === 'active' ? styles.resultStatus : styles.capabilityPlanned}>
                  {capability.status === 'active' ? 'ACTIVE' : capability.status === 'sensor_or_lab_required' ? 'SENSOR / LAB' : 'PLANNED'}
                </Text>
              </View>
              <Text style={styles.capabilityBody}>{capability.detects.join(' · ')}</Text>
              <Text style={styles.capabilityLimit}>Limits: {capability.cannotConclude.join(' · ')}</Text>
            </View>
          ))}
          <Text style={styles.note}>Detection safeguards</Text>
          {VIDEO_DETECTION_PRINCIPLES.map((principle) => (
            <Text key={principle} style={styles.capabilityPrinciple}>• {principle}</Text>
          ))}
        </View>

        <Text style={styles.sectionTitle}>5. Crop growth stage</Text>
        <View style={styles.consentCard}>
          <Text style={styles.note}>Record the dominant crop growth stage for this inspection. This is farmer-reported context, not an AI-verified phenology measurement. Select Unknown when the stage is mixed or uncertain.</Text>
          <View style={[styles.focusRow, { flexWrap: 'wrap' }]}>
            {[
              ['unknown', 'Unknown'],
              ['seedling', 'Seedling'],
              ['vegetative', 'Vegetative'],
              ['flowering', 'Flowering'],
              ['fruiting_grain_fill', 'Fruiting / grain fill'],
              ['maturity', 'Maturity'],
            ].map(([value, label]) => (
              <Pressable key={value} disabled={scanning || preparing}
                onPress={() => setSelectedGrowthStage(value)}
                style={[styles.focusButton, { flex: 0, width: '48%' }, selectedGrowthStage === value && styles.focusSelected]}>
                <Text style={styles.focusText}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.note}>Unknown-stage inspections remain available for diagnosis but are excluded from stage-controlled longitudinal comparisons.</Text>
        </View>

        <Text style={styles.sectionTitle}>6. Spatial sampling</Text>
        <View style={styles.consentCard}>
          <Text style={styles.note}>Farm sectors are assigned only when the selected farm has a verified GeoJSON boundary and a fresh GPS fix accurate to 30 m or better. GPS uncertainty touching the boundary is left unassigned.</Text>
          <Text style={styles.muted}>North-west: {zoneCounts.north_west ?? 0} · North-east: {zoneCounts.north_east ?? 0}</Text>
          <Text style={styles.muted}>South-west: {zoneCounts.south_west ?? 0} · South-east: {zoneCounts.south_east ?? 0}</Text>
          <Text style={styles.muted}>Unassigned observations are retained with their reason. Sectors are sampling references, not agronomic management zones.</Text>
          <Text style={styles.note}>Repeatable protocol: {samplingPlan?.protocolVersion ?? 'Unavailable — verified boundary required'}</Text>
          <Text style={styles.muted}>Matched stations: {Object.keys(stationCounts).length}/{samplingPlan?.stations.length ?? 0} · Unmatched frames: {unmatchedStationCount}</Text>
          <Text style={styles.muted}>{samplingPlan ? samplingPlan.stations.map((station) => `${station.id}: ${stationCounts[station.id] ?? 0}`).join(' · ') : 'No repeatable stations can be generated from this farm boundary.'}</Text>
          <Text style={styles.note}>Station IDs are stable only while the verified boundary geometry and protocol remain unchanged. A GPS frame is matched only within 25 m with accuracy of 15 m or better. Unmatched evidence is retained but excluded from station-to-station comparisons.</Text>
        </View>

        <Text style={styles.sectionTitle}>7. Capture</Text>
        {cameraEnabled || cameraPermission?.granted ? (
          <View style={styles.cameraWrap}>
            <CameraView ref={cameraRef} style={styles.camera} facing="back" />
            {!scanning ? <View pointerEvents="none" style={styles.cameraOverlay}>
              <Text style={styles.cameraOverlayText}>Aim steadily at representative crop and field areas</Text>
            </View> : null}
          </View>
        ) : (
          <View style={styles.cameraPlaceholder}>
            <Text style={styles.muted}>Camera preview appears after you grant camera permission.</Text>
          </View>
        )}

        <View style={styles.statsRow}>
          <View style={styles.stat}><Text style={styles.statValue}>{acceptedCount}</Text><Text style={styles.muted}>Accepted</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>{rejectedCount}</Text><Text style={styles.muted}>Rejected</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>{MAX_FRAMES}</Text><Text style={styles.muted}>Frame limit</Text></View>
        </View>
        {!!lastQuality && <Text style={styles.quality}>{lastQuality}</Text>}
        {specialistResults.length > 0 && (
          <View style={styles.resultsCard}>
            <Text style={styles.resultsTitle}>SPECIALIST EVIDENCE</Text>
            {specialistResults.slice(-12).map((item, index) => (
              <View key={item.observationId || item.domain + index} style={styles.resultRow}>
                <Text style={styles.resultName}>{item.specialistId || item.domain}</Text>
                <Text style={item.status === 'persisted' ? styles.resultStatus : styles.resultWarning}>
                  {item.status.toUpperCase()}
                </Text>
                {!!item.predictions?.length && (
                  <Text style={styles.resultMessage}>
                    {item.predictions.map((prediction) => `${prediction.label} (${Math.round(prediction.confidence * 100)}%)`).join(' · ')}
                  </Text>
                )}
                {!!item.message && <Text style={styles.resultMessage}>{item.message}</Text>}
              </View>
            ))}
          </View>
        )}
        {!!error && <Text style={styles.error}>{error}</Text>}
        {summary && <Text style={styles.success}>Capture ended: {summary.reason}. {summary.acceptedFrames} accepted from {summary.attemptedFrames} attempts.</Text>}

        <Pressable
          disabled={preparing || loadingFarms || !selectedFarm || !captureConsent || scanning}
          onPress={startCapture}
          style={[styles.primaryButton, (preparing || loadingFarms || !selectedFarm || !captureConsent || scanning) && styles.disabledButton]}>
          {preparing ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>START FIELD CAPTURE</Text>}
        </Pressable>
        {scanning && <Pressable onPress={stopCapture} style={styles.stopButton}><Text style={styles.stopText}>STOP CAPTURE</Text></Pressable>}
        <Text style={styles.footer}>Frames are sampled sequentially every 2 seconds, capped at 20 frames or 60 seconds. Each accepted frame receives its own GPS fix when location sharing is enabled. Blurry, excessively dark or overexposed frames are rejected before upload.</Text>
      </ScrollView>
    </View>
  );
}

function createStyles(p: Palette) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: p.abyss },
    header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 18, backgroundColor: p.obsidian, borderBottomWidth: 1, borderColor: p.border },
    back: { color: p.neon, fontWeight: '800', marginBottom: 16 },
    kicker: { color: p.neon, fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
    title: { color: p.text, fontSize: 27, fontWeight: '900', marginTop: 6 },
    subtitle: { color: p.textMuted, fontSize: 13, lineHeight: 19, marginTop: 7 },
    content: { padding: 18, paddingBottom: 44 },
    sectionTitle: { color: p.text, fontSize: 16, fontWeight: '800', marginTop: 14, marginBottom: 10 },
    farmCard: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, padding: 14, borderRadius: 14, marginBottom: 8 },
    farmSelected: { borderColor: p.neon, backgroundColor: p.neonSoft },
    farmName: { color: p.text, fontWeight: '800', fontSize: 15 },
    muted: { color: p.textMuted, fontSize: 12, marginTop: 5 },
    selectedTag: { color: p.neon, fontSize: 10, fontWeight: '900', marginTop: 8 },
    consentCard: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 14, padding: 14 },
    consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8 },
    checkbox: { width: 21, height: 21, borderRadius: 5, borderWidth: 1, borderColor: p.textMuted, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
    checkboxOn: { backgroundColor: p.neon, borderColor: p.neon },
    checkmark: { color: '#001a0d', fontWeight: '900' },
    consentText: { color: p.text, flex: 1, fontSize: 12, lineHeight: 18 },
    divider: { height: 1, backgroundColor: p.border, marginVertical: 8 },
    note: { color: p.textMuted, fontSize: 11, lineHeight: 16, marginTop: 8 },
    cameraWrap: { height: 280, borderRadius: 16, overflow: 'hidden', backgroundColor: '#111', borderWidth: 1, borderColor: p.border },
    camera: { flex: 1 },
    cameraOverlay: { position: 'absolute', left: 16, right: 16, bottom: 16, backgroundColor: 'rgba(0,0,0,0.55)', padding: 10, borderRadius: 8 },
    cameraOverlayText: { color: '#fff', textAlign: 'center', fontSize: 12 },
    cameraPlaceholder: { height: 150, borderRadius: 16, borderWidth: 1, borderColor: p.border, alignItems: 'center', justifyContent: 'center', padding: 20 },
    statsRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
    stat: { flex: 1, padding: 12, backgroundColor: p.surface, borderRadius: 12, alignItems: 'center' },
    statValue: { color: p.neon, fontSize: 22, fontWeight: '900' },
    quality: { color: p.textMuted, fontSize: 12, lineHeight: 18, marginTop: 10 },
    focusRow: { flexDirection: 'row', gap: 8 },
    focusButton: { flex: 1, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
    focusSelected: { borderColor: p.neon, backgroundColor: p.neonSoft },
    focusDisabled: { color: p.textMuted, opacity: 0.65 },
    focusText: { color: p.text, fontSize: 12, fontWeight: '800', textAlign: 'center' },
    capabilityRow: { borderTopWidth: 1, borderTopColor: p.border, paddingVertical: 10 },
    capabilityHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    capabilityTitle: { color: p.text, fontSize: 12, fontWeight: '800', flex: 1 },
    capabilityPlanned: { color: p.warning, fontSize: 10, fontWeight: '900' },
    capabilityBody: { color: p.text, fontSize: 11, lineHeight: 17, marginTop: 5 },
    capabilityLimit: { color: p.textMuted, fontSize: 10, lineHeight: 15, marginTop: 4 },
    capabilityPrinciple: { color: p.textMuted, fontSize: 11, lineHeight: 16, marginTop: 5 },
    resultsCard: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 14, padding: 14, marginTop: 12 },
    resultsTitle: { color: p.neon, fontSize: 11, fontWeight: '900', letterSpacing: 1, marginBottom: 8 },
    resultRow: { borderTopWidth: 1, borderTopColor: p.border, paddingVertical: 8 },
    resultName: { color: p.text, fontWeight: '800', fontSize: 12 },
    resultStatus: { color: p.neon, fontSize: 10, fontWeight: '900', marginTop: 3 },
    resultWarning: { color: p.warning, fontSize: 10, fontWeight: '900', marginTop: 3 },
    resultMessage: { color: p.textMuted, fontSize: 11, lineHeight: 16, marginTop: 3 },
    error: { color: p.danger, fontSize: 12, marginTop: 10 },
    success: { color: p.neon, fontSize: 12, lineHeight: 18, marginTop: 10 },
    primaryButton: { backgroundColor: p.neon, borderRadius: 14, padding: 16, alignItems: 'center', marginTop: 18 },
    disabledButton: { opacity: 0.4 },
    primaryText: { color: '#001a0d', fontWeight: '900', letterSpacing: 0.6 },
    stopButton: { borderWidth: 1, borderColor: p.danger, borderRadius: 14, padding: 15, alignItems: 'center', marginTop: 10 },
    stopText: { color: p.danger, fontWeight: '900' },
    footer: { color: p.textMuted, fontSize: 11, lineHeight: 17, marginTop: 14 },
  });
}
