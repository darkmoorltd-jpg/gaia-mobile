import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, ActivityIndicator, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { fromByteArray, toByteArray } from 'base64-js';
import { GaiaAudioEngine } from '../modules/gaia-audio-engine';
import type { GaiaAudioFrame } from '../modules/gaia-audio-engine';
import { StreamingOnnxVad } from '../src/utils/streamingOnnxVad';
import { pcm16LeToFloat32, StreamingLinearResampler, validateLoopbackTimeline, estimateEchoAlignment, estimateAdaptiveEchoDelay, echoAlignmentScore, calibratedEchoProbability } from '../src/utils/fullDuplexLoopback';
s=s.replace("import { StreamingOnnxVad } from '../src/utils/streamingOnnxVad';","import { StreamingOnnxVad } from '../src/utils/streamingOnnxVad';\nimport { estimateNativeClockDrift } from '../src/utils/acousticEchoControl';
import type { LoopbackCaptureEvent, EchoProbabilityCalibration } from '../src/utils/fullDuplexLoopback';

type Fixture = { pcm: Uint8Array; name: string };
function parseWav(bytes: Uint8Array): Fixture {
  if (bytes.length < 44) throw new Error('WAV is too short');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const str = (o:number,n:number) => String.fromCharCode(...bytes.slice(o,o+n));
  if (str(0,4)!=='RIFF'||str(8,4)!=='WAVE') throw new Error('Expected RIFF/WAVE');
  let offset=12, format=0, channels=0, rate=0, bits=0, data=-1, size=0;
  while(offset+8<=bytes.length) {
    const id=str(offset,4), length=view.getUint32(offset+4,true), body=offset+8;
    if(body+length>bytes.length) throw new Error('WAV chunk exceeds file');
    if(id==='fmt '&&length>=16){format=view.getUint16(body,true);channels=view.getUint16(body+2,true);rate=view.getUint32(body+4,true);bits=view.getUint16(body+14,true);}
    if(id==='data'){data=body;size=length;}
    offset=body+length+(length%2);
  }
  if(format!==1||channels!==1||rate!==16000||bits!==16||data<0||size<1024||size%2) throw new Error('Use mono PCM16LE 16 kHz WAV');
  if(size>16000*2*30) throw new Error('Loopback fixtures are limited to 30 seconds');
  return {pcm:bytes.slice(data,data+size),name:''};
}
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

export default function VadLoopbackScreen() {
  const vad=useRef(new StreamingOnnxVad()).current;
  const [fixture,setFixture]=useState<Fixture|null>(null);
  const [condition,setCondition]=useState('echo_only');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('Choose a 16 kHz mono PCM WAV fixture.');
  const [reportUri,setReportUri]=useState<string|null>(null);
  const [summary,setSummary]=useState('');
  const [alignmentSummary,setAlignmentSummary]=useState('');
  const [calibration,setCalibration]=useState<EchoProbabilityCalibration|null>(null);
  const alive=useRef(true);
  useEffect(()=>()=>{alive.current=false;void GaiaAudioEngine.stopPlayback().catch(()=>{});void GaiaAudioEngine.stopCapture().catch(()=>{});void vad.close().catch(()=>{});},[vad]);

  async function pickFixture(){
    const picked=await DocumentPicker.getDocumentAsync({type:['audio/wav','audio/x-wav','audio/wave'],copyToCacheDirectory:true});
    if(picked.canceled)return;
    setBusy(true);
    try{
      const file=picked.assets[0];
      const b64=await FileSystem.readAsStringAsync(file.uri,{encoding:FileSystem.EncodingType.Base64});
      const parsed=parseWav(toByteArray(b64)); parsed.name=file.name; setFixture(parsed); setReportUri(null);
      setStatus(`Loaded ${file.name}; ${(parsed.pcm.length/32000).toFixed(1)} seconds.`);
    }catch(e){Alert.alert('Fixture rejected',e instanceof Error?e.message:'Invalid WAV');}
    finally{setBusy(false);}
  }

  async function runLoopback(){
    if(!fixture||busy)return;
    setBusy(true);setSummary('');setReportUri(null);
    const timeline:LoopbackCaptureEvent[]=[];
    const playbackTimeline:Array<{sampleStart:number;sampleEnd:number;monotonicNs:number}> = [];
    const nativeClockSnapshots:Array<any> = [];
    const probabilities:number[]=[];
    const capturedMicSamples:number[]=[];
    const pcmBuffer:number[]=[];
    let resampler:StreamingLinearResampler|null=null;
    let inferenceTail=Promise.resolve();
    let captureRate=0;
    let frameId=0;
    let captureError:string|null=null;
    const subscription=GaiaAudioEngine.addAudioFrameListener((event:GaiaAudioFrame)=>{
      try{
        if(!Number.isFinite(event.sampleRate)||event.sampleRate<=0)throw new Error('Invalid native microphone sample rate');
        if(!resampler){captureRate=event.sampleRate;resampler=new StreamingLinearResampler(captureRate,16000);}
        if(event.sampleRate!==captureRate)throw new Error('Microphone sample rate changed during the loopback run');
        timeline.push({sequence:event.sequence,sampleStart:event.sampleStart,frameCount:event.frameCount,monotonicNs:event.monotonicNs});
        const input=pcm16LeToFloat32(toByteArray(event.data));
        if(input.length!==event.frameCount)throw new Error('Native PCM frame count does not match event metadata');
        const normalized=resampler.process(input);
        for(let i=0;i<normalized.length;i++){pcmBuffer.push(normalized[i]);if(capturedMicSamples.length<16000*32)capturedMicSamples.push(normalized[i]);}
        while(pcmBuffer.length>=512){
          const frame=Float32Array.from(pcmBuffer.splice(0,512));
          const id=frameId++;
          inferenceTail=inferenceTail.then(async()=>{
            const probability=await vad.pushFrame(frame);
            if(probability===null)throw new Error(`ONNX dropped microphone frame ${id}`);
            probabilities.push(probability);
          });
        }
      }catch(e){captureError=e instanceof Error?e.message:'Capture processing failed';}
    });
    try{
      await vad.initializeBundled();
      await vad.resetStream();
      const capabilities=await GaiaAudioEngine.getCapabilities();
      const started=await GaiaAudioEngine.startCapture(16000);
      const rate=Number(started.sampleRate||16000);
      setStatus(`Live microphone active at ${rate} Hz. Starting speaker fixture without stopping capture…`);
      await GaiaAudioEngine.startPlayback(16000);
      const readClockSnapshot=async()=>{
        const raw=await GaiaAudioEngine.getClockSnapshot();
        const ios=Platform.OS==='ios';
        const captureTimeSeconds=ios?Number(raw.captureHostTimeSeconds):Number(raw.captureTimeNs)/1e9;
        const renderTimeSeconds=ios?Number(raw.renderHostTimeSeconds):Number(raw.renderTimeNs)/1e9;
        nativeClockSnapshots.push({captureValid:Boolean(raw.captureValid),renderValid:Boolean(raw.renderValid),
          captureFramePosition:Number(raw.captureFramePosition),renderFramePosition:Number(raw.renderFramePosition),
          captureTimeSeconds,renderTimeSeconds,captureSampleRate:Number(raw.captureSampleRate),
          renderSampleRate:Number(ios?raw.renderSampleRate:raw.renderSampleRate),raw});
      };
      await readClockSnapshot();
      let lastClockRead=Date.now();
      for(let offset=0;offset+1024<=fixture.pcm.length;offset+=1024){
        const playbackAck=await GaiaAudioEngine.writePlaybackFrame(fromByteArray(fixture.pcm.slice(offset,offset+1024)));
        const sampleStart=Number(playbackAck.playbackSampleStart);
        const sampleEnd=Number(playbackAck.playbackSampleEnd);
        const monotonicNs=Number(playbackAck.monotonicNs);
        if(![sampleStart,sampleEnd,monotonicNs].every(Number.isFinite)||sampleEnd<=sampleStart)throw new Error('Invalid native playback reference timeline');
        playbackTimeline.push({sampleStart,sampleEnd,monotonicNs});
        if(Date.now()-lastClockRead>=1000){await readClockSnapshot();lastClockRead=Date.now();}
        // AVAudioPlayerNode scheduling is asynchronous; pace iOS writes to fixture time.
        if(Platform.OS==='ios')await wait(32);
      }
      await wait(500);
      await readClockSnapshot();
      await GaiaAudioEngine.stopPlayback();
      await wait(150);
      await GaiaAudioEngine.stopCapture();
      await inferenceTail;
      if(captureError)throw new Error(captureError);
      const checked=validateLoopbackTimeline(timeline);
      if(!checked.valid)throw new Error(`Invalid microphone timeline: ${checked.errors.slice(0,5).join(', ')}`);
      if(!probabilities.length)throw new Error('No live microphone frames reached ONNX');
      const mean=probabilities.reduce((a,b)=>a+b,0)/probabilities.length;
      const maxProbability=probabilities.reduce((a,b)=>Math.max(a,b),0);
      const sorted=[...probabilities].sort((a,b)=>a-b);
      const p95=sorted[Math.min(sorted.length-1,Math.floor(sorted.length*0.95))];
      const referenceSamples=pcm16LeToFloat32(fixture.pcm);
      const microphoneSamples=Float32Array.from(capturedMicSamples);
      const alignmentBase=estimateEchoAlignment(referenceSamples,microphoneSamples,16000,8000);
      const delayTrack=estimateAdaptiveEchoDelay(referenceSamples,microphoneSamples,16000,8000);
      const alignment={...alignmentBase,delaySamples:delayTrack.delaySamples,delayMs:delayTrack.delayMs,delayJitterSamples:delayTrack.jitterP95Samples,stableWindows:delayTrack.stableWindows};
      const rawEchoScore=echoAlignmentScore(alignment);
      let nativeClockDrift:any=null;
      const validClockSnapshots=nativeClockSnapshots.filter(x=>x.captureValid&&x.renderValid&&Number.isFinite(x.captureTimeSeconds)&&Number.isFinite(x.renderTimeSeconds)&&x.captureTimeSeconds>=0&&x.renderTimeSeconds>=0&&x.captureSampleRate>0&&x.renderSampleRate>0);
      if(validClockSnapshots.length>=2){try{nativeClockDrift=estimateNativeClockDrift(validClockSnapshots[0],validClockSnapshots[validClockSnapshots.length-1]);}catch{nativeClockDrift={suppressedReason:'Native clock snapshots invalid or discontinuous'};}}
      const calibratedProbability=calibration&&delayTrack.totalWindows>=3&&delayTrack.stableWindows>=3?calibratedEchoProbability(rawEchoScore,calibration):null;
      const report=[
        JSON.stringify({type:'metadata',schemaVersion:1,condition,fixture:fixture.name,platform:Platform.OS,captureSampleRate:captureRate,onnxSampleRate:16000,frames:probabilities.length,captureEvents:timeline.length,capturedSamples:checked.samples,playbackReferenceBlocks:playbackTimeline.length,nativeClockSnapshots:nativeClockSnapshots.map(({raw,...rest})=>rest),nativeClockDrift,playbackReferenceSamples:playbackTimeline.reduce((sum,item)=>sum+(item.sampleEnd-item.sampleStart),0),captureStartMetadata:started,audioCapabilities:capabilities,monotonicTimelineValid:checked.valid,meanSpeechProbability:mean,maxSpeechProbability:maxProbability,p95SpeechProbability:p95,echoAlignment:alignment,adaptiveDelayTrack:delayTrack,rawEchoAlignmentScore:rawEchoScore,calibration:calibration?{...calibration,calibratedEchoProbability:calibratedProbability,calibrationSuppressedReason:calibratedProbability===null?'Insufficient stable delay windows or no calibration model':null}:null,interpretation:condition==='echo_only'?'speech probability during playback-only trial; NOT an acoustic echo probability':'live microphone speech probability during playback; ground truth must be independently annotated'}),
        ...playbackTimeline.map((item,index)=>JSON.stringify({type:'playback_reference',blockId:index,...item})),
        ...timeline.map(item=>JSON.stringify({type:'capture_timeline',...item})),
        ...probabilities.map((probability,index)=>JSON.stringify({type:'mic_frame',frameId:index,condition,probability}))
      ].join('\n')+'\n';
      if(!FileSystem.cacheDirectory)throw new Error('Device cache directory unavailable');
      const uri=`${FileSystem.cacheDirectory}gaia-loopback-${Date.now()}.jsonl`;
      await FileSystem.writeAsStringAsync(uri,report,{encoding:FileSystem.EncodingType.UTF8});
      setReportUri(uri);
      setSummary(`Mic frames: ${probabilities.length} • mean VAD: ${mean.toFixed(3)} • max: ${maxProbability.toFixed(3)} • p95: ${p95.toFixed(3)}`);
      setAlignmentSummary(`Hardware drift: ${nativeClockDrift&&Number.isFinite(nativeClockDrift.driftPpm)?`${nativeClockDrift.driftPpm.toFixed(1)} ppm`:'unavailable'} • Estimated delay: ${alignment.delayMs.toFixed(1)} ms • jitter p95: ${(alignment.delayJitterSamples*1000/16000).toFixed(1)} ms • correlation: ${alignment.correlation.toFixed(3)} • residual: ${alignment.residualRatio.toFixed(3)} • ${calibratedProbability===null?'No validated calibration / stable delay windows':`calibrated echo probability: ${(calibratedProbability*100).toFixed(1)}%`}`);
      setStatus(`Full-duplex run captured ${checked.samples} mic samples at ${captureRate} Hz. Timeline contiguous. Export metrics for offline analysis.`);
    }catch(e){
      await GaiaAudioEngine.stopPlayback().catch(()=>{});await GaiaAudioEngine.stopCapture().catch(()=>{});
      setStatus(e instanceof Error?e.message:'Full-duplex loopback failed');
    }finally{subscription.remove();if(alive.current)setBusy(false);}
  }

  async function loadCalibration(){
    const picked=await DocumentPicker.getDocumentAsync({type:['application/json','text/json'],copyToCacheDirectory:true});
    if(picked.canceled)return;
    try{
      const raw=await FileSystem.readAsStringAsync(picked.assets[0].uri,{encoding:FileSystem.EncodingType.UTF8});
      const parsed=JSON.parse(raw) as EchoProbabilityCalibration;
      if(parsed.version!==1||parsed.method!=='platt_logistic'||!Number.isFinite(parsed.intercept)||!Number.isFinite(parsed.slope)||parsed.sampleCount<20||parsed.positiveCount<10||parsed.negativeCount<10)throw new Error('Calibration must be a version 1 Platt model trained on at least 10 independent examples per class');
      setCalibration(parsed);
      setStatus('Labelled echo calibration loaded. Verify it on a separate held-out device/session set before interpreting probabilities as production-calibrated.');
    }catch(e){Alert.alert('Calibration rejected',e instanceof Error?e.message:'Invalid calibration JSON');}
  }

  async function exportReport(){
    if(!reportUri)return;
    if(await Sharing.isAvailableAsync())await Sharing.shareAsync(reportUri,{mimeType:'application/x-ndjson',dialogTitle:'Export GAIA full-duplex loopback metrics'});
    else Alert.alert('Sharing unavailable','The report remains in app cache.');
  }

  return <SafeAreaView style={styles.root}><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.eyebrow}>DARKMOORAI • ENGINEERING</Text>
    <Text style={styles.title}>Full-Duplex Loopback Lab</Text>
    <Text style={styles.sub}>Live microphone PCM → ONNX while WAV playback remains active</Text>
    <View style={styles.card}>
      <Text style={styles.label}>1. Playback reference</Text>
      <Text style={styles.meta}>{fixture?.name||'No WAV selected'}</Text>
      <Button label="SELECT 16 kHz WAV" onPress={pickFixture} disabled={busy}/>
      <Button label={calibration?'CALIBRATION LOADED':'LOAD LABELLED CALIBRATION JSON'} onPress={loadCalibration} disabled={busy}/>
    </View>
    <View style={styles.card}>
      <Text style={styles.label}>2. Trial condition</Text>
      <TextInput value={condition} onChangeText={setCondition} style={styles.input} autoCapitalize="none" placeholder="echo_only / speech_over_playback"/>
      <Text style={styles.meta}>For echo_only, keep the room silent while the fixture plays. Label ground truth independently; this tool does not infer labels.</Text>
      <Button label="START LIVE MIC + SPEAKER TEST" onPress={runLoopback} disabled={busy||!fixture}/>
      <Button label="EXPORT METRICS JSONL" onPress={exportReport} disabled={busy||!reportUri}/>
    </View>
    {!!summary&&<View style={styles.card}><Text style={styles.summary}>{summary}</Text><Text style={styles.meta}>{alignmentSummary}</Text></View>}
    <Text style={styles.status}>{status}</Text>
    <Text style={styles.warning}>The alignment score is a waveform similarity diagnostic, not proof of echo. Calibrated echo probability is only emitted when a separately labelled calibration JSON is loaded; validate it on held-out devices and sessions. Raw microphone PCM is not saved.</Text>
    {busy&&<ActivityIndicator color="#00ff88" style={{marginTop:16}}/>}
  </ScrollView></SafeAreaView>;
}
function Button({label,onPress,disabled}:{label:string;onPress:()=>void;disabled:boolean}){return <Pressable onPress={onPress} disabled={disabled} style={[styles.button,disabled&&{opacity:0.35}]}><Text style={styles.buttonText}>{label}</Text></Pressable>;}
const styles=StyleSheet.create({
  root:{flex:1,backgroundColor:'#050b16'},content:{padding:20,paddingBottom:48},
  eyebrow:{color:'#00ff88',fontSize:11,fontWeight:'900',letterSpacing:2,marginTop:12},
  title:{color:'#f5f8fc',fontSize:28,fontWeight:'900',marginTop:8},sub:{color:'#8c9bad',fontSize:13,marginTop:6,marginBottom:20},
  card:{backgroundColor:'#0d1726',borderWidth:1,borderColor:'#1d3446',borderRadius:16,padding:16,marginBottom:14},
  label:{color:'#eaf4f8',fontSize:15,fontWeight:'800',marginBottom:8},meta:{color:'#a5b3c2',fontSize:12,lineHeight:18,marginTop:6},
  input:{backgroundColor:'#07111d',borderWidth:1,borderColor:'#294357',borderRadius:9,padding:12,color:'#eaf4f8',marginTop:8},
  button:{backgroundColor:'#00ff88',borderRadius:10,padding:13,alignItems:'center',marginTop:10},buttonText:{color:'#04110b',fontSize:11,fontWeight:'900'},
  status:{backgroundColor:'#101d2d',padding:14,borderRadius:12,color:'#d8e6ee',fontSize:12,lineHeight:18},
  summary:{color:'#00ff88',fontSize:14,fontWeight:'800'},warning:{color:'#d4a85b',fontSize:11,lineHeight:17,marginTop:16}
});
