import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View, ActivityIndicator } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { fromByteArray, toByteArray } from 'base64-js';
import { GaiaAudioEngine } from '../modules/gaia-audio-engine';
import { StreamingOnnxVad } from '../src/utils/streamingOnnxVad';
import { captureLabelledVadRun, LabelledVadFrame, saveVadDeviceRun } from '../src/utils/streamingVadDeviceHarness';

type Wav = { pcm: Uint8Array; sampleRate: number; channels: number; bits: number; frames: Float32Array[] };

function readU16(v: DataView, o: number) { return v.getUint16(o, true); }
function readU32(v: DataView, o: number) { return v.getUint32(o, true); }

/** Strict PCM16 WAV parser: no resampling, channel mixing or hidden data conversion. */
function parseWav(bytes: Uint8Array): Wav {
  if (bytes.length < 44) throw new Error('WAV file is too short');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (o: number, n: number) => String.fromCharCode(...bytes.slice(o, o + n));
  if (ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WAVE') throw new Error('Expected RIFF/WAVE file');
  let offset = 12, format = 0, channels = 0, sampleRate = 0, bits = 0;
  let dataOffset = -1, dataSize = 0;
  while (offset + 8 <= bytes.length) {
    const id = ascii(offset, 4), size = readU32(view, offset + 4), body = offset + 8;
    if (body + size > bytes.length) throw new Error('WAV chunk exceeds file bounds');
    if (id === 'fmt ') {
      if (size < 16) throw new Error('Invalid WAV fmt chunk');
      format = readU16(view, body);
      channels = readU16(view, body + 2);
      sampleRate = readU32(view, body + 4);
      bits = readU16(view, body + 14);
    } else if (id === 'data') {
      dataOffset = body; dataSize = size;
    }
    offset = body + size + (size % 2);
  }
  if (format !== 1 || channels !== 1 || sampleRate !== 16000 || bits !== 16) {
    throw new Error('Only uncompressed mono PCM16LE WAV at 16 kHz is supported');
  }
  if (dataOffset < 0 || dataSize < 1024 || dataSize % 2) throw new Error('WAV has no valid PCM data chunk');
  const pcm = bytes.slice(dataOffset, dataOffset + dataSize);
  const viewPcm = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const frames: Float32Array[] = [];
  for (let sample = 0; sample + 512 <= pcm.length / 2; sample += 512) {
    const frame = new Float32Array(512);
    for (let i = 0; i < 512; i++) frame[i] = viewPcm.getInt16((sample + i) * 2, true) / 32768;
    frames.push(frame);
  }
  if (!frames.length) throw new Error('WAV does not contain a complete 512-sample VAD frame');
  return { pcm, sampleRate, channels, bits, frames };
}

function parseLabels(jsonl: string, frameCount: number): Array<{label: 0 | 1; condition: string}> {
  const labels = jsonl.split(/\r?\n/).filter(Boolean).map((line, i) => {
    let row: any;
    try { row = JSON.parse(line); } catch { throw new Error(`Invalid labels JSONL at line ${i + 1}`); }
    if (!Number.isInteger(row.frameId) || (row.label !== 0 && row.label !== 1) ||
        typeof row.condition !== 'string' || !row.condition.trim()) {
      throw new Error(`Each labels row needs integer frameId, label 0/1 and condition (line ${i + 1})`);
    }
    return row;
  }).sort((a, b) => a.frameId - b.frameId);
  if (labels.length !== frameCount || labels.some((x, i) => x.frameId !== i)) {
    throw new Error(`Labels must cover every WAV frame exactly once (expected ${frameCount})`);
  }
  return labels.map(x => ({ label: x.label, condition: x.condition }));
}

export default function VadBenchmarkScreen() {
  const vad = useRef(new StreamingOnnxVad()).current;
  const [wav, setWav] = useState<Wav | null>(null);
  const [wavName, setWavName] = useState('');
  const [labels, setLabels] = useState<Array<{label: 0 | 1; condition: string}> | null>(null);
  const [labelsName, setLabelsName] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState('Select a WAV fixture and its independently annotated JSONL labels.');
  const [reportUri, setReportUri] = useState<string | null>(null);
  const [playback, setPlayback] = useState(false);
  const [appCommit, setAppCommit] = useState('');
  const alive = useRef(true);

  useEffect(() => () => {
    alive.current = false;
    void GaiaAudioEngine.stopPlayback().catch(() => undefined);
    void vad.close().catch(() => undefined);
  }, [vad]);

  async function pickWav() {
    const result = await DocumentPicker.getDocumentAsync({ type: ['audio/wav', 'audio/x-wav', 'audio/wave'], copyToCacheDirectory: true });
    if (result.canceled) return;
    setBusy(true);
    try {
      const file = result.assets[0];
      const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
      const parsed = parseWav(toByteArray(base64));
      setWav(parsed); setWavName(file.name); setLabels(null); setLabelsName(''); setReportUri(null);
      setStatus(`Loaded ${parsed.frames.length} complete frames (${(parsed.frames.length * 32 / 1000).toFixed(1)} seconds). Select matching labels.`);
    } catch (e) { Alert.alert('WAV rejected', e instanceof Error ? e.message : 'Unable to read WAV'); }
    finally { setBusy(false); }
  }

  async function pickLabels() {
    if (!wav) return;
    const result = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', 'application/x-ndjson'], copyToCacheDirectory: true });
    if (result.canceled) return;
    try {
      const file = result.assets[0];
      const raw = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.UTF8 });
      const parsed = parseLabels(raw, wav.frames.length);
      setLabels(parsed); setLabelsName(file.name); setReportUri(null);
      setStatus(`Validated ${parsed.length} frame labels. Ready for on-device inference.`);
    } catch (e) { Alert.alert('Labels rejected', e instanceof Error ? e.message : 'Invalid labels file'); }
  }

  async function initialize() {
    setBusy(true);
    try { await vad.initializeBundled(); setReady(true); setStatus('Bundled ONNX model initialized on this device.'); }
    catch (e) { setReady(false); setStatus(e instanceof Error ? e.message : 'ONNX initialization failed'); }
    finally { setBusy(false); }
  }

  async function playFixture() {
    if (!wav) return;
    setBusy(true); setPlayback(true);
    try {
      await GaiaAudioEngine.startPlayback(16000);
      // 32 ms blocks preserve frame cadence; native write is awaited to avoid unbounded queueing.
      for (let offset = 0; offset + 1024 <= wav.pcm.length; offset += 1024) {
        const block = wav.pcm.slice(offset, offset + 1024);
        const base64 = fromByteArray(block);
        await GaiaAudioEngine.writePlaybackFrame(base64);
      }
    } catch (e) { Alert.alert('Fixture playback failed', e instanceof Error ? e.message : 'Native playback failed'); }
    finally { await GaiaAudioEngine.stopPlayback().catch(() => undefined); if (alive.current) { setPlayback(false); setBusy(false); } }
  }

  async function runBenchmark() {
    if (!wav || !labels || !ready) return;
    setBusy(true);
    try {
      const frames: LabelledVadFrame[] = wav.frames.map((frame, i) => ({ frame, ...labels[i] }));
      if (!/^[a-f0-9]{7,40}$/i.test(appCommit.trim())) throw new Error('Enter the exact tested Git commit SHA (7–40 hexadecimal characters) before benchmarking.');
      const result = await captureLabelledVadRun(vad, frames, {
        appCommit: appCommit.trim(),
        runId: `vad-${Date.now()}`,
        repeat: 1,
        fixtureSet: wavName,
      });
      const uri = await saveVadDeviceRun(result);
      setReportUri(uri);
      setStatus(`Captured ${result.records.length} real ONNX frame probabilities on ${String(result.metadata.platform)}. Export JSONL for evaluation.`);
    } catch (e) { setStatus(e instanceof Error ? e.message : 'Benchmark failed'); }
    finally { setBusy(false); }
  }

  async function exportReport() {
    if (!reportUri) return;
    if (!(await Sharing.isAvailableAsync())) { Alert.alert('Sharing unavailable', 'Use the device file browser to retrieve the report from app cache.'); return; }
    await Sharing.shareAsync(reportUri, { mimeType: 'application/x-ndjson', dialogTitle: 'Export GAIA VAD benchmark JSONL' });
  }

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>DARKMOORAI • ENGINEERING</Text>
        <Text style={styles.title}>VAD Device Lab</Text>
        <Text style={styles.sub}>Physical-device fixture playback and labelled ONNX evaluation</Text>
        <View style={styles.card}>
          <Text style={styles.section}>1. WAV fixture</Text>
          <Text style={styles.meta}>{wavName || 'No fixture selected'}{wav ? ` • ${wav.frames.length} frames • 16 kHz mono PCM16` : ''}</Text>
          <Button label="SELECT WAV FIXTURE" onPress={pickWav} disabled={busy} />
          <Button label="PLAY THROUGH NATIVE AUDIO" onPress={playFixture} disabled={!wav || busy} />
          {playback && <Text style={styles.good}>Native playback active…</Text>}
        </View>
        <View style={styles.card}>
          <Text style={styles.section}>2. Ground-truth labels</Text>
          <Text style={styles.meta}>{labelsName || 'No annotation file selected'}</Text>
          <Button label="SELECT FRAME LABELS JSONL" onPress={pickLabels} disabled={!wav || busy} />
          <Text style={styles.hint}>One row per frame: {"{"}"frameId":0,"label":1,"condition":"clean_speech"{"}"}. Labels must be independent of model output.</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.section}>3. Device ONNX runtime</Text>
          <Text style={ready ? styles.good : styles.meta}>{ready ? 'Model ready' : 'Model not initialized'}</Text>
          <TextInput value={appCommit} onChangeText={setAppCommit} autoCapitalize="none" autoCorrect={false} placeholder="Exact tested Git commit SHA" placeholderTextColor="#627589" style={styles.input} />
          <Button label="INITIALIZE BUNDLED MODEL" onPress={initialize} disabled={busy || ready} />
          <Button label="RUN LABELLED BENCHMARK" onPress={runBenchmark} disabled={busy || !ready || !wav || !labels} />
          <Button label="EXPORT JSONL REPORT" onPress={exportReport} disabled={!reportUri || busy} />
        </View>
        <View style={styles.status}><Text style={styles.statusText}>{status}</Text></View>
        {busy && <ActivityIndicator color="#00ff88" style={{marginTop:16}} />}
        <Text style={styles.warning}>This screen evaluates the WAV through the ONNX model and plays it through native output. It does not yet measure microphone-to-speaker acoustic echo cancellation. Do not treat this as an echo gate pass.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Button({label,onPress,disabled}:{label:string;onPress:()=>void;disabled:boolean}) {
  return <Pressable onPress={onPress} disabled={disabled} style={[styles.button,disabled&&styles.disabled]}><Text style={styles.buttonText}>{label}</Text></Pressable>;
}

const styles=StyleSheet.create({
  root:{flex:1,backgroundColor:'#050b16'},
  content:{padding:20,paddingBottom:48},
  eyebrow:{color:'#00ff88',fontSize:11,fontWeight:'900',letterSpacing:2,marginTop:12},
  title:{color:'#f5f8fc',fontSize:30,fontWeight:'900',marginTop:8},
  sub:{color:'#8c9bad',fontSize:13,marginTop:5,marginBottom:20},
  card:{backgroundColor:'#0d1726',borderWidth:1,borderColor:'#1d3446',borderRadius:16,padding:16,marginBottom:14},
  section:{color:'#eaf4f8',fontSize:16,fontWeight:'800',marginBottom:8},
  meta:{color:'#a5b3c2',fontSize:12,marginBottom:10},
  hint:{color:'#71869a',fontSize:11,lineHeight:17,marginTop:8},
  input:{backgroundColor:'#07111d',borderWidth:1,borderColor:'#294357',borderRadius:9,padding:12,color:'#eaf4f8',fontSize:12,marginTop:8},
  button:{backgroundColor:'#00ff88',borderRadius:10,padding:13,alignItems:'center',marginTop:9},
  disabled:{opacity:0.35},
  buttonText:{color:'#04110b',fontSize:11,fontWeight:'900',letterSpacing:0.5},
  good:{color:'#00ff88',fontSize:12,marginTop:10},
  status:{backgroundColor:'#101d2d',padding:14,borderRadius:12,borderWidth:1,borderColor:'#244052'},
  statusText:{color:'#d8e6ee',fontSize:12,lineHeight:18},
  warning:{color:'#d4a85b',fontSize:11,lineHeight:17,marginTop:16},
});
