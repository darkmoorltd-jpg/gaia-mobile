export type ClockDriftMeasurement={driftPpm:number;captureRateHz:number;renderRateHz:number;elapsedSeconds:number;sampleDeltaCapture:number;sampleDeltaRender:number};
export function estimateClockDrift(cs:number,ce:number,cr:number,rs:number,re:number,rr:number,seconds:number):ClockDriftMeasurement{
 const v=[cs,ce,cr,rs,re,rr,seconds];if(!v.every(Number.isFinite)||cr<=0||rr<=0||seconds<=0||ce<=cs||re<=rs)throw new Error('Invalid clock measurement');
 const dc=ce-cs,dr=re-rs,cap=(dc/seconds)/cr,ren=(dr/seconds)/rr;
 return {driftPpm:(cap/ren-1)*1e6,captureRateHz:dc/seconds,renderRateHz:dr/seconds,elapsedSeconds:seconds,sampleDeltaCapture:dc,sampleDeltaRender:dr};
}
export type DriftControllerState={ratio:number;driftPpm:number;clamped:boolean};
export class ClockDriftController{private ratio=1;constructor(private readonly maxPpm=500,private readonly slewPpmPerUpdate=25){if(!Number.isFinite(maxPpm)||maxPpm<1||!Number.isFinite(slewPpmPerUpdate)||slewPpmPerUpdate<=0)throw new Error('Invalid drift controller limits');}
 update(ppm:number):DriftControllerState{if(!Number.isFinite(ppm))throw new Error('Invalid measured drift');const bounded=Math.max(-this.maxPpm,Math.min(this.maxPpm,ppm));const target=1+bounded/1e6;const step=this.slewPpmPerUpdate/1e6;this.ratio+=Math.max(-step,Math.min(step,target-this.ratio));return {ratio:this.ratio,driftPpm:(this.ratio-1)*1e6,clamped:bounded!==ppm};}reset(){this.ratio=1;}}
export function resampleWithRatio(input:Float32Array,ratio:number,phase=0):{samples:Float32Array;phase:number}{if(!Number.isFinite(ratio)||ratio<=0||!Number.isFinite(phase)||phase<0||phase>=1)throw new Error('Invalid resampling ratio or phase');if(input.length<2)return {samples:new Float32Array(0),phase};const out:number[]=[];let p=phase;while(p<input.length-1){const i=Math.floor(p),f=p-i;out.push(input[i]*(1-f)+input[i+1]*f);p+=ratio;}return {samples:Float32Array.from(out),phase:p-(input.length-1)};}
export type AecFrameResult={output:Float32Array;echoEstimate:Float32Array;erleDb:number;doubleTalk:boolean;adaptationFrozen:boolean;referenceRms:number;microphoneRms:number};
export class AdaptiveNlmsEchoCanceller{private weights:Float32Array;private history:Float32Array;private cursor=0;
 constructor(readonly filterLength=256,private readonly stepSize=0.25,private readonly leakage=0.000001,private readonly doubleTalkRatio=2.5,private readonly adaptationFloor=1e-7){if(!Number.isInteger(filterLength)||filterLength<16||filterLength>2048||!Number.isFinite(stepSize)||stepSize<=0||stepSize>1||!Number.isFinite(leakage)||leakage<0||leakage>=0.1||!Number.isFinite(doubleTalkRatio)||doubleTalkRatio<=1)throw new Error('Invalid NLMS configuration');this.weights=new Float32Array(filterLength);this.history=new Float32Array(filterLength);}
 process(reference:Float32Array,microphone:Float32Array):AecFrameResult{if(reference.length!==microphone.length)throw new Error('AEC frame lengths must match');const output=new Float32Array(microphone.length),echoEstimate=new Float32Array(microphone.length);let refEnergy=0,micEnergy=0,predictedEnergy=0,residualEnergy=0;
 for(let i=0;i<microphone.length;i++){refEnergy+=reference[i]*reference[i];micEnergy+=microphone[i]*microphone[i];}
 const refRms=Math.sqrt(refEnergy/Math.max(1,microphone.length)),micRms=Math.sqrt(micEnergy/Math.max(1,microphone.length));
 for(let i=0;i<microphone.length;i++){this.history[this.cursor]=reference[i];let estimate=0;for(let k=0;k<this.filterLength;k++)estimate+=this.weights[k]*this.history[(this.cursor-k+this.filterLength)%this.filterLength];echoEstimate[i]=estimate;predictedEnergy+=estimate*estimate;this.cursor=(this.cursor+1)%this.filterLength;}
 const echoRms=Math.sqrt(predictedEnergy/Math.max(1,microphone.length));const doubleTalk=refRms>0.003&&micRms>Math.max(echoRms*this.doubleTalkRatio,refRms*0.18);const frozen=doubleTalk||refRms<0.001;let read=(this.cursor-1+this.filterLength)%this.filterLength;
 for(let i=microphone.length-1;i>=0;i--){const error=microphone[i]-echoEstimate[i];output[i]=error;residualEnergy+=error*error;if(!frozen){let norm=this.adaptationFloor;for(let k=0;k<this.filterLength;k++){const v=this.history[(read-k+this.filterLength)%this.filterLength];norm+=v*v;}const mu=this.stepSize*error/norm;for(let k=0;k<this.filterLength;k++){const idx=(read-k+this.filterLength)%this.filterLength;this.weights[k]=(1-this.leakage)*this.weights[k]+mu*this.history[idx];}}read=(read-1+this.filterLength)%this.filterLength;}
 return {output,echoEstimate,erleDb:10*Math.log10((micEnergy+1e-12)/(residualEnergy+1e-12)),doubleTalk,adaptationFrozen:frozen,referenceRms:refRms,microphoneRms:micRms};}
 reset(){this.weights.fill(0);this.history.fill(0);this.cursor=0;}get coefficientEnergy(){let s=0;for(const w of this.weights)s+=w*w;return s;}}
export type NativeAudioClockSnapshot = {
  captureValid:boolean; renderValid:boolean;
  captureFramePosition:number; renderFramePosition:number;
  captureTimeSeconds:number; renderTimeSeconds:number;
  captureSampleRate:number; renderSampleRate:number;
};

/** Computes relative hardware-clock drift from paired snapshots sharing a monotonic timebase. */
export function estimateNativeClockDrift(previous:NativeAudioClockSnapshot,current:NativeAudioClockSnapshot) {
  const values=[previous.captureFramePosition,previous.renderFramePosition,previous.captureTimeSeconds,previous.renderTimeSeconds,
    current.captureFramePosition,current.renderFramePosition,current.captureTimeSeconds,current.renderTimeSeconds,
    previous.captureSampleRate,previous.renderSampleRate,current.captureSampleRate,current.renderSampleRate];
  if(!previous.captureValid||!previous.renderValid||!current.captureValid||!current.renderValid||
    !values.every(Number.isFinite)||current.captureTimeSeconds<=previous.captureTimeSeconds||
    current.renderTimeSeconds<=previous.renderTimeSeconds) throw new Error('Invalid or discontinuous native clock snapshots');
  const captureElapsed=current.captureTimeSeconds-previous.captureTimeSeconds;
  const renderElapsed=current.renderTimeSeconds-previous.renderTimeSeconds;
  const captureRate=(current.captureFramePosition-previous.captureFramePosition)/captureElapsed;
  const renderRate=(current.renderFramePosition-previous.renderFramePosition)/renderElapsed;
  if(captureRate<=0||renderRate<=0)throw new Error('Native audio clock did not advance');
  const captureNormalized=captureRate/current.captureSampleRate;
  const renderNormalized=renderRate/current.renderSampleRate;
  return {driftPpm:(captureNormalized/renderNormalized-1)*1e6,captureRateHz:captureRate,
    renderRateHz:renderRate,captureElapsedSeconds:captureElapsed,renderElapsedSeconds:renderElapsed};
}
