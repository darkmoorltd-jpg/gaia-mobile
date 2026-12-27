import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, Image, Platform, Pressable, ScrollView,
  StatusBar, StyleSheet, Text, TextInput, View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { supabase } from '../api/supabase';

type Domain = 'animal' | 'aquaculture';
type Page = 'dashboard' | 'identify' | 'diagnose' | 'water' | 'history' | 'report';
type Props = { domain: Domain };
type GpsState = { latitude: number; longitude: number; label: string } | null;
type WaterMeasurements = {
  temperature: string; ph: string; oxygen: string; ammonia: string; nitrite: string;
};

const API_BASE = 'https://gaia-api-xuly.onrender.com';

// Neo-Brutalist Field Console — Slate Mist Light Mode.
const C = {
  bg: '#E8EFF3', surface: '#F7FAFC', card: '#FFFFFF', ink: '#0C171E',
  muted: '#4A5E6A', dim: '#7A8F9B', border: '#0C171E', borderSoft: '#B6C7D1',
  cyan: '#2CE6F7', cyanSoft: '#D7FAFD', lime: '#A8FF24', limeSoft: '#ECFFD1',
  amber: '#FFD15C', amberSoft: '#FFF5D6', rose: '#FF5C7A', roseSoft: '#FFE3E8',
};

export default function DomainIDScreen({ domain }: Props) {
  const router = useRouter();
  const aqua = domain === 'aquaculture';
  const title = aqua ? 'AquacultureID' : 'AnimalID';
  const subtitle = aqua ? 'Aquatic Intelligence' : 'Veterinary Intelligence';
  const accent = aqua ? C.cyan : C.lime;

  const [page, setPage] = useState<Page>('dashboard');
  const [photo, setPhoto] = useState<string | null>(null);
  const [visionResult, setVisionResult] = useState<any>(null);
  const [visionMessage, setVisionMessage] = useState('');
  const [species, setSpecies] = useState('');
  const [age, setAge] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [duration, setDuration] = useState('');
  const [stock, setStock] = useState('');
  const [dead, setDead] = useState('');
  const [water, setWater] = useState<WaterMeasurements>({
    temperature: '', ph: '', oxygen: '', ammonia: '', nitrite: '',
  });
  const [gps, setGps] = useState<GpsState>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const pulse = useRef(new Animated.Value(1)).current;

  const detectGps = async () => {
    setGpsBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Location permission', 'Allow location access to attach field coordinates to this case.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const reverse = await Location.reverseGeocodeAsync({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      }).catch(() => []);
      const place = reverse?.[0];
      const label = place?.city || place?.district || place?.region || 'FIELD_LOCK';
      setGps({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        label: String(label).toUpperCase(),
      });
    } catch {
      Alert.alert('GPS unavailable', 'Could not obtain a location fix. You can continue without GPS.');
    } finally {
      setGpsBusy(false);
    }
  };

  useEffect(() => {
    void detectGps();
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.04, duration: 1000, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 1000, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [pulse]);

  const setSelectedPhoto = (uri: string) => {
    setPhoto(uri);
    setVisionResult(null);
    setVisionMessage('');
  };

  const pickPhoto = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission required', 'Allow photo-library access to attach an image.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], quality: 0.9, allowsEditing: true,
      });
      if (!result.canceled && result.assets?.[0]?.uri) setSelectedPhoto(result.assets[0].uri);
    } catch (error: any) {
      Alert.alert('Photo selection failed', error?.message || 'Please try again.');
    }
  };

  const takePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission required', 'Allow camera access to photograph the subject.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'], quality: 0.9, allowsEditing: true,
      });
      if (!result.canceled && result.assets?.[0]?.uri) setSelectedPhoto(result.assets[0].uri);
    } catch (error: any) {
      Alert.alert('Camera failed', error?.message || 'Please try again.');
    }
  };

  const request = async (path: string, method = 'GET', body?: unknown) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Your GAIA session has expired. Sign in again.');

    const response = await fetch(API_BASE + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + session.access_token,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json().catch(() => ({ detail: 'Unexpected server response' }));
    if (!response.ok) {
      throw new Error(payload?.detail || 'GAIA could not complete this request.');
    }
    return payload;
  };

  const identifyPhoto = async () => {
    if (!photo) {
      Alert.alert('Photograph required', 'Take or select a photograph first.');
      return;
    }
    setBusy(true);
    setVisionMessage('Checking image quality, then identifying the subject with DarkmoorAI…');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user?.id) throw new Error('Sign in again before uploading an image.');

      const imageResponse = await fetch(photo);
      if (!imageResponse.ok) throw new Error('Could not read the selected photograph.');
      const bytes = new Uint8Array(await imageResponse.arrayBuffer());
      const objectPath = session.user.id + '/' + Date.now() + '-' +
        Math.random().toString(36).slice(2) + '.jpg';

      const upload = await supabase.storage.from('gaia-domain-images').upload(objectPath, bytes, {
        contentType: 'image/jpeg', upsert: false,
      });
      if (upload.error) throw new Error(upload.error.message || 'Secure image upload failed.');

      const identified = await request('/domain-vision/identify', 'POST', {
        domain, object_path: objectPath,
      });
      setVisionResult(identified);
      setVisionMessage(
        identified.message || identified.identification?.user_message || ''
      );

      if (identified.decision === 'accepted') {
        const identification = identified.identification;
        const label = identification?.common_name || identification?.scientific_name;
        if (label) setSpecies(label);
        Alert.alert('Subject identified', (label || 'Subject accepted') +
          '. Continue with case intake; this is not a disease diagnosis.');
      } else {
        Alert.alert('Photograph needs attention',
          identified.message || identified.identification?.user_message ||
          'Please take another photograph.');
      }
    } catch (error: any) {
      const message = error?.message || 'Visual identification failed. Please try again.';
      setVisionMessage(message);
      Alert.alert('Image identification failed', message);
    } finally {
      setBusy(false);
    }
  };

  const submitCase = async (waterOnly = false) => {
    if (!species.trim()) {
      Alert.alert('Species required', 'Enter the animal or aquatic species.');
      return;
    }
    if (!waterOnly && !symptoms.trim()) {
      Alert.alert('Symptoms required', 'Describe at least one observed sign.');
      return;
    }

    const numericFields = [
      { label: 'Temperature', value: water.temperature },
      { label: 'pH', value: water.ph },
      { label: 'Dissolved oxygen', value: water.oxygen },
      { label: 'Ammonia', value: water.ammonia },
      { label: 'Nitrite', value: water.nitrite },
      { label: 'Stock population', value: stock },
      { label: 'Dead / affected count', value: dead },
    ];
    for (const item of numericFields) {
      if (item.value.trim() && !Number.isFinite(Number(item.value))) {
        Alert.alert('Invalid value', item.label + ' must be a valid number.');
        return;
      }
      if (item.value.trim() && Number(item.value) < 0) {
        Alert.alert('Invalid value', item.label + ' cannot be negative.');
        return;
      }
    }
    if (stock.trim() && dead.trim() && Number(dead) > Number(stock)) {
      Alert.alert('Check population', 'Dead / affected count cannot exceed total stock.');
      return;
    }

    setBusy(true);
    try {
      const symptomList = symptoms.split(/[,;\n]/).map((item) => item.trim()).filter(Boolean);
      const measurements: Record<string, { value: number; unit: string }> = {};
      if (water.temperature.trim()) measurements.temp_c = { value: Number(water.temperature), unit: '°C' };
      if (water.ph.trim()) measurements.ph_value = { value: Number(water.ph), unit: 'pH units' };
      if (water.oxygen.trim()) measurements.dissolved_oxygen_mg_l = { value: Number(water.oxygen), unit: 'mg/L' };
      if (water.ammonia.trim()) measurements.tan = { value: Number(water.ammonia), unit: 'mg/L as N' };
      if (water.nitrite.trim()) measurements.no2 = { value: Number(water.nitrite), unit: 'mg/L' };

      const deadCount = dead.trim() ? Number(dead) : null;
      const stockCount = stock.trim() ? Number(stock) : null;
      const body: Record<string, any> = {
        species: species.trim(),
        age: age.trim(),
        life_stage: age.trim(),
        duration: duration.trim(),
        symptoms: waterOnly ? [] : symptomList,
        presenting_complaint: waterOnly ? 'Water quality screening' : symptoms.trim(),
        dead_count: deadCount,
        estimated_population: stockCount,
        affected_count: deadCount,
        rapid_mortality: Number(dead || 0) > 0,
        water_measurements: measurements,
        ...(gps ? { latitude: gps.latitude, longitude: gps.longitude } : {}),
      };

      const path = aqua ? '/aquacultureid/cases' : '/animalid/cases';
      const saved = await request(path, 'POST', body);
      setReport(saved);
      setPage('report');
    } catch (error: any) {
      Alert.alert('Unable to submit case', error?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const loadHistory = async () => {
    setBusy(true);
    try {
      const rows = await request(aqua ? '/aquacultureid/history' : '/animalid/history');
      setHistory(Array.isArray(rows) ? rows : []);
      setPage('history');
    } catch (error: any) {
      Alert.alert('History unavailable', error?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const mortalityDelta = useMemo(() => {
    const deadCount = Number(dead || 0);
    const stockCount = Number(stock || 0);
    if (!deadCount) return '0 / 24H';
    if (!stockCount) return deadCount + ' DEAD';
    return ((deadCount / stockCount) * 100).toFixed(1) + '% LOSS';
  }, [dead, stock]);

  const field = (
    label: string, value: string, onChangeText: (value: string) => void,
    placeholder = 'Enter value', keyboardType: 'default' | 'numeric' = 'default',
  ) => (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label.toUpperCase()}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.dim}
        keyboardType={keyboardType}
        style={styles.input}
      />
    </View>
  );

  const action = (label: string, onPress: () => void, primary = false) => (
    <Pressable
      disabled={busy}
      onPress={onPress}
      style={[
        styles.actionBtn,
        { backgroundColor: primary ? accent : C.card },
        busy && { opacity: 0.55 },
      ]}
    >
      {busy ? <ActivityIndicator color={C.ink} /> :
        <Text style={styles.actionBtnText}>{label}</Text>}
    </Pressable>
  );

  const result = report?.result || {};
  const candidates = Array.isArray(result.candidates) ? result.candidates : [];
  const alerts = Array.isArray(result.alerts) ? result.alerts : [];
  const stepIndex = page === 'identify' ? 1 :
    page === 'diagnose' || page === 'water' ? 2 : page === 'report' ? 3 : 0;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.topBar}>
        <Pressable onPress={() => page === 'dashboard' ? router.back() : setPage('dashboard')}
          style={styles.backPill}>
          <Text style={styles.backPillText}>‹ BACK</Text>
        </Pressable>
        <Text style={styles.brand}>GAIA // {title.toUpperCase()}</Text>
        <View style={[styles.livePill, { backgroundColor: C.lime }]}>
          <Text style={styles.livePillText}>ONLINE</Text>
        </View>
      </View>

      <View style={styles.ribbon}>
        <View style={styles.ribbonTag}><Text style={styles.ribbonText}>[TELEMETRY: OK]</Text></View>
        <Pressable onPress={detectGps} style={styles.ribbonTag}>
          <Text style={styles.ribbonText}>
            {gpsBusy ? '[GPS: LOCKING...]' : gps ?
              '[GPS: ' + gps.label + ' · ' + gps.latitude.toFixed(2) + ',' + gps.longitude.toFixed(2) + ']' :
              '[GPS: TAP TO LOCK]'}
          </Text>
        </Pressable>
        <View style={[styles.ribbonTag, { backgroundColor: C.cyanSoft }]}>
          <Text style={styles.ribbonText}>[DARKMOORAI CORE]</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.consoleCard}>
          <View style={styles.consoleHeader}>
            <Text style={styles.consoleTitle}>{subtitle.toUpperCase()}</Text>
            <Text style={styles.consoleMeta}>{species ? species.toUpperCase() : 'NO SUBJECT LOCKED'}</Text>
          </View>
          <View style={styles.viewfinder}>
            {photo ? <Image source={{ uri: photo }} style={styles.viewfinderImg} /> :
              <View style={styles.viewfinderEmpty}>
                <Text style={styles.viewfinderIcon}>{aqua ? '🐟' : '🐄'}</Text>
                <Text style={styles.viewfinderEmptyTitle}>
                  {aqua ? 'Pond / Specimen Viewfinder' : 'Livestock / Specimen Viewfinder'}
                </Text>
                <Text style={styles.viewfinderEmptySub}>
                  Capture or upload a clear photo for image-quality checks and visual subject identification.
                </Text>
              </View>}
            <View style={[styles.corner, styles.cTL]} />
            <View style={[styles.corner, styles.cTR]} />
            <View style={[styles.corner, styles.cBL]} />
            <View style={[styles.corner, styles.cBR]} />
          </View>
          <View style={styles.consoleActions}>
            <Pressable onPress={takePhoto} disabled={busy}
              style={[styles.miniBtn, { backgroundColor: accent }]}>
              <Text style={styles.miniBtnText}>CAPTURE</Text>
            </Pressable>
            <Pressable onPress={pickPhoto} disabled={busy} style={styles.miniBtn}>
              <Text style={styles.miniBtnText}>UPLOAD</Text>
            </Pressable>
            {photo ? <Pressable disabled={busy} onPress={identifyPhoto}
              style={[styles.miniBtn, { backgroundColor: C.cyanSoft }]}>
              <Text style={styles.miniBtnText}>DARKMOORAI ID</Text>
            </Pressable> : null}
          </View>
        </View>

        <View style={styles.tileGrid}>
          <View style={[styles.tile, { backgroundColor: C.roseSoft }]}>
            <Text style={styles.tileLabel}>MORTALITY / LOSS</Text>
            <Text style={styles.tileValue}>{dead || '0'}</Text>
            <Text style={styles.tileSub}>{mortalityDelta}</Text>
          </View>
          <View style={[styles.tile, { backgroundColor: C.card }]}>
            <Text style={styles.tileLabel}>{aqua ? 'WATER / BIOMASS' : 'HERD / SIGNS'}</Text>
            <Text style={styles.tileValue} numberOfLines={1}>
              {aqua ? water.oxygen ? water.oxygen + ' mg/L' :
                water.ph ? 'pH ' + water.ph : 'PENDING' : stock || '—'}
            </Text>
            <Text style={styles.tileSub} numberOfLines={2}>
              {aqua ? 'T:' + (water.temperature || '—') + '°C · TAN:' + (water.ammonia || '—') :
                symptoms || 'No signs logged'}
            </Text>
          </View>
        </View>

        <View style={styles.pipelineCard}>
          {[
            { n: '01', label: 'SPECIES ID', active: stepIndex <= 1 },
            { n: '02', label: 'ASSESSMENT', active: stepIndex === 2 },
            { n: '03', label: 'REPORT', active: stepIndex === 3 },
          ].map((item, index) => (
            <React.Fragment key={item.n}>
              <View style={[styles.pipeStep, item.active && { backgroundColor: accent }]}>
                <Text style={styles.pipeNum}>STEP {item.n}</Text>
                <Text style={styles.pipeLabel}>{item.label}</Text>
              </View>
              {index < 2 ? <Text style={styles.pipeArrow}>→</Text> : null}
            </React.Fragment>
          ))}
        </View>

        {page === 'dashboard' && <>
          <Pressable onPress={() => setPage('identify')}
            style={[styles.primaryBanner, { backgroundColor: accent }]}>
            <Text style={styles.primaryBannerText}>RUN VISUAL IDENTIFICATION & CASE WORKFLOW →</Text>
          </Pressable>
          <View style={styles.moduleGrid}>
            <Pressable onPress={() => setPage('identify')} style={styles.moduleTile}>
              <Text style={styles.moduleEmoji}>📷</Text>
              <Text style={styles.moduleName}>Visual ID</Text>
              <Text style={styles.moduleHint}>DarkmoorAI visual intelligence</Text>
            </Pressable>
            <Pressable onPress={() => setPage('diagnose')} style={styles.moduleTile}>
              <Text style={styles.moduleEmoji}>🧬</Text>
              <Text style={styles.moduleName}>Case Intake</Text>
              <Text style={styles.moduleHint}>Clinical signs & triage</Text>
            </Pressable>
            {aqua ? <Pressable onPress={() => setPage('water')} style={styles.moduleTile}>
              <Text style={styles.moduleEmoji}>💧</Text>
              <Text style={styles.moduleName}>Water Screen</Text>
              <Text style={styles.moduleHint}>Pond measurements</Text>
            </Pressable> : null}
            <Pressable onPress={loadHistory} style={styles.moduleTile}>
              <Text style={styles.moduleEmoji}>📁</Text>
              <Text style={styles.moduleName}>Case Logs</Text>
              <Text style={styles.moduleHint}>Saved reports</Text>
            </Pressable>
          </View>
          <View style={styles.noteBox}>
            <Text style={styles.noteKicker}>SPECIALIST KNOWLEDGE SYSTEM</Text>
            <Text style={styles.noteText}>
              {aqua ? 'Aquaculture Brain: species, pathogens, clinical signs and approved water thresholds.' :
                'Veterinary Brain: species, differential diseases, clinical signs and diagnostic tests.'}
            </Text>
          </View>
        </>}

        {page === 'identify' && <View style={styles.panel}>
          <Text style={styles.panelTitle}>STEP 01 · DARKMOORAI VISUAL IDENTIFICATION</Text>
          {visionMessage ? <View style={[styles.noteBox, { backgroundColor: C.cyanSoft, marginBottom: 12 }]}>
            <Text style={styles.noteText}>{visionMessage}</Text>
          </View> : null}
          {visionResult?.identification ? <View style={[styles.noteBox, { backgroundColor: C.limeSoft, marginBottom: 12 }]}>
            <Text style={styles.noteKicker}>IDENTIFIED SUBJECT</Text>
            <Text style={styles.resultHeading}>{visionResult.identification.common_name || 'Subject detected'}</Text>
            <Text style={styles.noteText}>
              {visionResult.identification.scientific_name || 'Scientific name uncertain'} ·{' '}
              {Math.round((visionResult.identification.identification_confidence || 0) * 100)}% model estimate
            </Text>
            <Text style={styles.disclaimer}>Visual identification only. This is not a disease diagnosis.</Text>
          </View> : null}
          {field(aqua ? 'Species name' : 'Animal species', species, setSpecies,
            aqua ? 'e.g. Nile tilapia' : 'e.g. cattle, goat, poultry')}
          {field(aqua ? 'Life stage' : 'Age / life stage', age, setAge, 'e.g. juvenile, adult')}
          {action('CONTINUE TO CASE INTAKE →', () => setPage('diagnose'), true)}
        </View>}

        {page === 'diagnose' && <View style={styles.panel}>
          <Text style={styles.panelTitle}>STEP 02 · CASE & TRIAGE INTAKE</Text>
          {field('Species', species, setSpecies, aqua ? 'e.g. catfish' : 'e.g. goat, cattle')}
          {field('Observed / clinical signs', symptoms, setSymptoms, 'Comma-separated signs')}
          {field('Duration', duration, setDuration, 'e.g. 2 days')}
          {aqua ? <>
            {field('Total stock', stock, setStock, 'Pond population', 'numeric')}
            {field('Dead / affected', dead, setDead, 'Mortality count', 'numeric')}
            <Text style={styles.subSection}>WATER TELEMETRY</Text>
            {field('Temperature (°C)', water.temperature, (v) => setWater((p) => ({ ...p, temperature: v })), 'e.g. 28.5', 'numeric')}
            {field('pH', water.ph, (v) => setWater((p) => ({ ...p, ph: v })), 'e.g. 7.2', 'numeric')}
            {field('Dissolved oxygen (mg/L)', water.oxygen, (v) => setWater((p) => ({ ...p, oxygen: v })), 'e.g. 5.0', 'numeric')}
            {field('TAN (mg/L as N)', water.ammonia, (v) => setWater((p) => ({ ...p, ammonia: v })), 'e.g. 0.2', 'numeric')}
            {field('Nitrite (mg/L)', water.nitrite, (v) => setWater((p) => ({ ...p, nitrite: v })), 'e.g. 0.1', 'numeric')}
          </> : null}
          {action('SUBMIT & ANALYSE CASE →', () => submitCase(false), true)}
          <Text style={styles.disclaimer}>
            Differential decision-support only. Confirm clinical cases with a licensed veterinarian or aquatic animal-health specialist.
          </Text>
        </View>}

        {page === 'water' && aqua && <View style={styles.panel}>
          <Text style={styles.panelTitle}>POND WATER QUALITY SCREEN</Text>
          {field('Species', species, setSpecies, 'e.g. Nile tilapia')}
          {field('Life stage', age, setAge, 'e.g. fry, fingerling, grow-out')}
          {field('Temperature (°C)', water.temperature, (v) => setWater((p) => ({ ...p, temperature: v })), 'e.g. 28.5', 'numeric')}
          {field('pH', water.ph, (v) => setWater((p) => ({ ...p, ph: v })), 'e.g. 7.2', 'numeric')}
          {field('Dissolved oxygen (mg/L)', water.oxygen, (v) => setWater((p) => ({ ...p, oxygen: v })), 'e.g. 5.0', 'numeric')}
          {field('TAN (mg/L as N)', water.ammonia, (v) => setWater((p) => ({ ...p, ammonia: v })), 'e.g. 0.2', 'numeric')}
          {field('Nitrite (mg/L)', water.nitrite, (v) => setWater((p) => ({ ...p, nitrite: v })), 'e.g. 0.1', 'numeric')}
          {action('SAVE & ASSESS WATER →', () => submitCase(true), true)}
          <Text style={styles.disclaimer}>Only approved, species-compatible evidence should determine water-quality thresholds.</Text>
        </View>}

        {page === 'report' && <View style={styles.panel}>
          <Text style={styles.panelTitle}>SAVED DIAGNOSTIC REPORT</Text>
          <View style={styles.noteBox}>
            <Text style={styles.noteKicker}>{report?.case_reference || 'CASE SAVED'}</Text>
            <Text style={styles.noteText}>Case ID: {report?.case_id || '—'}</Text>
            <Text style={styles.resultHeading}>{String(report?.diagnostic_status || 'saved').replace(/_/g, ' ').toUpperCase()}</Text>
            <Text style={styles.noteText}>Engine: {result.engine_version || 'GAIA diagnostic engine'}</Text>
          </View>
          {alerts.map((alert: any, index: number) => <View key={'alert-' + index} style={styles.alertBox}>
            <Text style={styles.alertTitle}>⚠ {alert.urgency || 'ALERT'}</Text>
            <Text style={styles.noteText}>{alert.message || alert.type}</Text>
          </View>)}
          {candidates.length === 0 ? <View style={styles.noteBox}>
            <Text style={styles.noteKicker}>NO DIFFERENTIAL CANDIDATES</Text>
            <Text style={styles.noteText}>
              No approved differential records matched this case. This is not a negative diagnosis. The case is stored for follow-up.
            </Text>
          </View> : candidates.map((candidate: any, index: number) => <View
            key={String(candidate.disease_id || index)} style={styles.candidateCard}>
            <Text style={styles.resultHeading}>
              {index + 1}. {candidate.disease_name || candidate.name || candidate.candidate_name || 'Candidate'}
            </Text>
            <Text style={styles.noteText}>Score: {candidate.score ?? 'uncalibrated'} · {candidate.confidence_label || 'unassessed'}</Text>
            <Text style={styles.noteText}>Supporting: {JSON.stringify(candidate.supporting_evidence || [])}</Text>
            <Text style={styles.noteText}>Missing: {JSON.stringify(candidate.missing_evidence || [])}</Text>
          </View>)}
          {action('VIEW SAVED CASE LOGS', loadHistory, false)}
        </View>}

        {page === 'history' && <View style={styles.panel}>
          <Text style={styles.panelTitle}>SAVED CASE LOGS</Text>
          {history.length === 0 ? <View style={styles.noteBox}>
            <Text style={styles.noteText}>No saved cases for this account yet.</Text>
          </View> : history.map((item: any) => <Pressable key={String(item.id)}
            onPress={() => {
              setReport({ ...item, case_id: item.id, result: item.diagnostic_result || {} });
              setPage('report');
            }} style={styles.historyItem}>
            <View style={{ flex: 1 }}>
              <Text style={styles.resultHeading}>{item.case_reference || title}</Text>
              <Text style={styles.noteText}>
                {item.species_label || 'Species not recorded'} · {item.created_at ? new Date(item.created_at).toLocaleString() : 'Date unavailable'}
              </Text>
            </View>
            <Text style={styles.arrowBold}>›</Text>
          </Pressable>)}
        </View>}
        <View style={{ height: 96 }} />
      </ScrollView>

      <View style={styles.dock}>
        {([
          { key: 'dashboard' as Page, label: 'HOME' },
          { key: 'identify' as Page, label: 'SCAN' },
          { key: 'diagnose' as Page, label: 'INTAKE' },
          ...(aqua ? [{ key: 'water' as Page, label: 'WATER' }] : []),
          { key: 'history' as Page, label: 'LOGS' },
        ]).map((item, index) => {
          const active = page === item.key;
          const button = <Pressable key={item.key}
            onPress={() => item.key === 'history' ? loadHistory() : setPage(item.key)}
            style={[styles.dockBtn, active && { backgroundColor: accent },
              index === 1 && styles.dockCenterBtn]}>
            <Text style={styles.dockText}>{item.label}</Text>
          </Pressable>;
          return index === 1 ? <Animated.View key={item.key} style={{ transform: [{ scale: pulse }] }}>
            {button}
          </Animated.View> : button;
        })}
      </View>
    </View>
  );
}

const shadow = {
  shadowColor: C.ink, shadowOpacity: 1, shadowRadius: 0,
  shadowOffset: { width: 3, height: 3 }, elevation: 3,
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  topBar: {
    paddingTop: Platform.OS === 'ios' ? 52 : 34, paddingHorizontal: 14, paddingBottom: 10,
    backgroundColor: C.surface, borderBottomWidth: 2, borderColor: C.border,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  backPill: { borderWidth: 1.5, borderColor: C.border, backgroundColor: C.card, paddingHorizontal: 10, paddingVertical: 6 },
  backPillText: { fontSize: 11, fontWeight: '900', color: C.ink },
  brand: { fontSize: 13, fontWeight: '900', color: C.ink, letterSpacing: 1 },
  livePill: { borderWidth: 1.5, borderColor: C.border, paddingHorizontal: 8, paddingVertical: 5 },
  livePillText: { fontSize: 10, fontWeight: '900', color: C.ink },
  ribbon: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: C.bg, borderBottomWidth: 1.5, borderColor: C.border },
  ribbonTag: { backgroundColor: C.card, borderWidth: 1.5, borderColor: C.border, paddingHorizontal: 7, paddingVertical: 3 },
  ribbonText: { fontSize: 9, fontWeight: '800', color: C.ink },
  content: { padding: 14 },
  consoleCard: { backgroundColor: C.card, borderWidth: 2, borderColor: C.border, padding: 12, marginBottom: 12, ...shadow },
  consoleHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  consoleTitle: { fontSize: 11, fontWeight: '900', color: C.ink, letterSpacing: 0.8 },
  consoleMeta: { fontSize: 10, fontWeight: '800', color: C.muted, maxWidth: '48%' },
  viewfinder: { height: 210, borderWidth: 2, borderColor: C.border, backgroundColor: C.surface, overflow: 'hidden', position: 'relative' },
  viewfinderImg: { width: '100%', height: '100%', resizeMode: 'cover' },
  viewfinderEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  viewfinderIcon: { fontSize: 34, marginBottom: 6 },
  viewfinderEmptyTitle: { fontSize: 14, fontWeight: '900', color: C.ink, textAlign: 'center' },
  viewfinderEmptySub: { fontSize: 11, color: C.muted, textAlign: 'center', marginTop: 4, lineHeight: 16 },
  corner: { position: 'absolute', width: 20, height: 20, borderColor: C.ink },
  cTL: { top: 8, left: 8, borderTopWidth: 3, borderLeftWidth: 3 },
  cTR: { top: 8, right: 8, borderTopWidth: 3, borderRightWidth: 3 },
  cBL: { bottom: 8, left: 8, borderBottomWidth: 3, borderLeftWidth: 3 },
  cBR: { bottom: 8, right: 8, borderBottomWidth: 3, borderRightWidth: 3 },
  consoleActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  miniBtn: { flex: 1, borderWidth: 1.5, borderColor: C.border, backgroundColor: C.surface, paddingVertical: 10, alignItems: 'center' },
  miniBtnText: { fontSize: 10, fontWeight: '900', color: C.ink, letterSpacing: 0.6 },
  tileGrid: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  tile: { flex: 1, borderWidth: 2, borderColor: C.border, padding: 12, ...shadow },
  tileLabel: { fontSize: 9, fontWeight: '900', color: C.ink, letterSpacing: 0.6 },
  tileValue: { fontSize: 22, fontWeight: '900', color: C.ink, marginTop: 4 },
  tileSub: { fontSize: 10, fontWeight: '700', color: C.muted, marginTop: 2 },
  pipelineCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderWidth: 2, borderColor: C.border, padding: 8, marginBottom: 12, gap: 6 },
  pipeStep: { flex: 1, borderWidth: 1.5, borderColor: C.border, backgroundColor: C.surface, paddingVertical: 7, alignItems: 'center' },
  pipeNum: { fontSize: 8, fontWeight: '900', color: C.muted },
  pipeLabel: { fontSize: 9, fontWeight: '900', color: C.ink, marginTop: 1 },
  pipeArrow: { fontSize: 14, fontWeight: '900', color: C.ink },
  primaryBanner: { borderWidth: 2, borderColor: C.border, paddingVertical: 15, paddingHorizontal: 8, alignItems: 'center', marginBottom: 12, ...shadow },
  primaryBannerText: { fontSize: 11, fontWeight: '900', color: C.ink, letterSpacing: 0.4, textAlign: 'center' },
  moduleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  moduleTile: { width: '48%', flexGrow: 1, backgroundColor: C.card, borderWidth: 2, borderColor: C.border, padding: 14, ...shadow },
  moduleEmoji: { fontSize: 22, marginBottom: 6 },
  moduleName: { fontSize: 13, fontWeight: '900', color: C.ink },
  moduleHint: { fontSize: 10, fontWeight: '700', color: C.muted, marginTop: 2 },
  panel: { backgroundColor: C.card, borderWidth: 2, borderColor: C.border, padding: 14, ...shadow },
  panelTitle: { fontSize: 12, fontWeight: '900', color: C.ink, letterSpacing: 0.8, marginBottom: 12 },
  subSection: { fontSize: 11, fontWeight: '900', color: C.ink, marginTop: 6, marginBottom: 8, letterSpacing: 0.8 },
  fieldWrap: { marginBottom: 11 },
  fieldLabel: { fontSize: 10, fontWeight: '900', color: C.ink, marginBottom: 5 },
  input: { backgroundColor: C.surface, borderWidth: 1.5, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 11, fontSize: 13, fontWeight: '700', color: C.ink },
  actionBtn: { borderWidth: 2, borderColor: C.border, paddingVertical: 14, paddingHorizontal: 8, alignItems: 'center', marginTop: 6, marginBottom: 10, ...shadow },
  actionBtnText: { fontSize: 11, fontWeight: '900', color: C.ink, letterSpacing: 0.6, textAlign: 'center' },
  noteBox: { backgroundColor: C.surface, borderWidth: 1.5, borderColor: C.border, padding: 12, marginTop: 8 },
  noteKicker: { fontSize: 9, fontWeight: '900', color: C.ink, letterSpacing: 0.8, marginBottom: 4 },
  noteText: { fontSize: 12, fontWeight: '600', color: C.muted, lineHeight: 17 },
  resultHeading: { fontSize: 14, fontWeight: '900', color: C.ink, marginTop: 4, marginBottom: 2 },
  alertBox: { backgroundColor: C.amberSoft, borderWidth: 1.5, borderColor: C.border, padding: 12, marginTop: 8 },
  alertTitle: { fontSize: 11, fontWeight: '900', color: C.ink, marginBottom: 3 },
  candidateCard: { backgroundColor: C.card, borderWidth: 1.5, borderColor: C.border, padding: 12, marginTop: 8 },
  historyItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderWidth: 1.5, borderColor: C.border, padding: 12, marginTop: 8 },
  arrowBold: { fontSize: 22, fontWeight: '900', color: C.ink, paddingLeft: 8 },
  disclaimer: { fontSize: 10, color: C.muted, lineHeight: 15, marginTop: 4 },
  dock: { position: 'absolute', left: 12, right: 12, bottom: Platform.OS === 'ios' ? 22 : 12, backgroundColor: C.surface, borderWidth: 2, borderColor: C.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 6, ...shadow },
  dockBtn: { flex: 1, borderWidth: 1.5, borderColor: C.border, backgroundColor: C.card, paddingVertical: 10, alignItems: 'center', marginHorizontal: 2 },
  dockCenterBtn: { paddingVertical: 12 },
  dockText: { fontSize: 9, fontWeight: '900', color: C.ink, letterSpacing: 0.5 },
});
