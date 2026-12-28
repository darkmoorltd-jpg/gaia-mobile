export type LoopbackCaptureEvent = {
  sequence: number;
  sampleStart: number;
  frameCount: number;
  monotonicNs: number;
};

export function validateLoopbackTimeline(events: LoopbackCaptureEvent[]) {
  const errors: string[] = [];
  let gaps = 0;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (![e.sequence,e.sampleStart,e.frameCount,e.monotonicNs].every(Number.isFinite) ||
        !Number.isInteger(e.sequence) || !Number.isInteger(e.sampleStart) ||
        !Number.isInteger(e.frameCount) || e.frameCount <= 0) {
      errors.push(`invalid_event_${i}`);
      continue;
    }
    if (i > 0) {
      const prev = events[i - 1];
      if (e.sequence !== prev.sequence + 1) errors.push(`sequence_discontinuity_${i}`);
      if (e.sampleStart !== prev.sampleStart + prev.frameCount) {
        gaps++;
        errors.push(`sample_discontinuity_${i}`);
      }
      if (e.monotonicNs <= prev.monotonicNs) errors.push(`clock_not_monotonic_${i}`);
    }
  }
  return { valid: errors.length === 0, errors, gaps,
    samples: events.reduce((sum,e)=>sum+(Number.isFinite(e.frameCount)?e.frameCount:0),0) };
}

export function pcm16LeToFloat32(bytes: Uint8Array): Float32Array {
  if (bytes.length % 2 !== 0) throw new Error('PCM16LE byte length must be even');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(bytes.length / 2);
  for (let i=0;i<out.length;i++) out[i] = Math.max(-1, view.getInt16(i*2,true) / 32768);
  return out;
}

/** Maximum normalized cross-correlation across +/- maxLag samples. Diagnostic only. */
export function normalizedCrossCorrelation(a: Float32Array,b: Float32Array,maxLag=0): number {
  if (!a.length || !b.length || !Number.isInteger(maxLag) || maxLag < 0) return 0;
  let best = 0;
  for (let lag=-maxLag;lag<=maxLag;lag++) {
    let dot=0, aa=0, bb=0, count=0;
    for(let i=0;i<a.length;i++) {
      const j=i+lag;
      if(j<0||j>=b.length) continue;
      dot += a[i]*b[j]; aa += a[i]*a[i]; bb += b[j]*b[j]; count++;
    }
    if(count>1 && aa>1e-12 && bb>1e-12) best=Math.max(best,Math.abs(dot/Math.sqrt(aa*bb)));
  }
  return best;
}


/** Stateful linear resampler for continuous mono PCM streams; preserves phase across callbacks. */
export class StreamingLinearResampler {
  private previous: number | null = null;
  private position = 0;
  constructor(private readonly sourceRate: number, private readonly targetRate = 16000) {
    if (!Number.isFinite(sourceRate) || !Number.isFinite(targetRate) ||
        sourceRate < targetRate || targetRate <= 0) {
      throw new Error('Resampler requires sourceRate >= targetRate > 0');
    }
  }
  process(input: Float32Array): Float32Array {
    if (!input.length) return new Float32Array(0);
    if (this.sourceRate === this.targetRate) return new Float32Array(input);
    const data = new Float32Array((this.previous === null ? 0 : 1) + input.length);
    let start = 0;
    if (this.previous !== null) { data[0] = this.previous; start = 1; }
    data.set(input, start);
    if (data.length < 2) { this.previous = data[data.length - 1]; return new Float32Array(0); }
    const step = this.sourceRate / this.targetRate;
    const out: number[] = [];
    let p = this.position;
    while (p < data.length - 1) {
      const i = Math.floor(p), fraction = p - i;
      out.push(data[i] * (1 - fraction) + data[i + 1] * fraction);
      p += step;
    }
    this.position = p - (data.length - 1);
    this.previous = data[data.length - 1];
    return Float32Array.from(out);
  }
  reset() { this.previous = null; this.position = 0; }
}


export type EchoAlignment = {
  delaySamples: number;
  delayMs: number;
  correlation: number;
  fittedGain: number;
  residualRatio: number;
  referenceRms: number;
  microphoneRms: number;
  delayJitterSamples: number;
  stableWindows: number;
};

/**
 * Finds the positive delay at which the microphone best matches the playback
 * reference. Uses bounded, decimated search followed by a full-rate refinement.
 * Diagnostic only: speech mixed with playback can still correlate.
 */
export function estimateEchoAlignment(
  reference: Float32Array,
  microphone: Float32Array,
  sampleRate = 16000,
  maxDelaySamples = 8000,
): EchoAlignment {
  if (!reference.length || !microphone.length) throw new Error('Reference and microphone signals are required');
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 ||
      !Number.isInteger(maxDelaySamples) || maxDelaySamples < 0) throw new Error('Invalid alignment parameters');
  // Limit correlation work to the loudest four-second reference window.
  // This bounds mobile CPU cost even when the fixture is up to 30 seconds.
  const windowLength=Math.min(reference.length,Math.max(512,Math.floor(sampleRate*4)));
  const hop=Math.max(1,Math.floor(sampleRate));
  let analysisStart=0,bestEnergy=-1;
  for(let start=0;start+windowLength<=reference.length;start+=hop){
    let energy=0;
    for(let i=0;i<windowLength;i+=4)energy+=reference[start+i]*reference[start+i];
    if(energy>bestEnergy){bestEnergy=energy;analysisStart=start;}
  }
  // Decimate the time axis, not the delay axis. Advancing candidate delays by
  // the same stride can skip a one-sample-wide correlation peak entirely.
  // A short coarse window keeps the all-delay scan bounded; final refinement
  // uses the full selected window.
  const stride=Math.max(1,Math.ceil(windowLength/8192));
  const coarseWindowLength=Math.min(windowLength,4096);
  let bestLag = 0, bestCorrelation = 0;
  const evaluate = (lag: number, step: number, requestedLength=windowLength) => {
    let dot=0, rr=0, mm=0, n=0;
    const limit=Math.min(requestedLength,microphone.length-analysisStart-lag);
    for(let i=0;i<limit;i+=step) {
      const r=reference[analysisStart+i], m=microphone[analysisStart+i+lag];
      dot+=r*m; rr+=r*r; mm+=m*m; n++;
    }
    if(n<128 || rr<1e-9 || mm<1e-9) return 0;
    return Math.abs(dot/Math.sqrt(rr*mm));
  };
  for(let lag=0;lag<=maxDelaySamples;lag++) {
    const score=evaluate(lag,stride,coarseWindowLength);
    if(score>bestCorrelation){bestCorrelation=score;bestLag=lag;}
  }
  const coarse=bestLag;
  bestCorrelation=0;
  const from=Math.max(0,coarse-2), to=Math.min(maxDelaySamples,coarse+2);
  for(let lag=from;lag<=to;lag++) {
    const score=evaluate(lag,1);
    if(score>bestCorrelation){bestCorrelation=score;bestLag=lag;}
  }
  let dot=0, rr=0, mm=0;
  const limit=Math.min(windowLength,microphone.length-analysisStart-bestLag);
  for(let i=0;i<limit;i++){const r=reference[analysisStart+i],m=microphone[analysisStart+i+bestLag];dot+=r*m;rr+=r*r;mm+=m*m;}
  const gain=rr>1e-9?dot/rr:0;
  const residual=Math.max(0,mm-2*gain*dot+gain*gain*rr);
  return {
    delaySamples:bestLag, delayMs:bestLag*1000/sampleRate,
    correlation:bestCorrelation, fittedGain:gain,
    residualRatio:mm>1e-9?residual/mm:1,
    referenceRms:Math.sqrt(rr/Math.max(1,limit)),
    microphoneRms:Math.sqrt(mm/Math.max(1,limit)), delayJitterSamples:0, stableWindows:0,
  };
}

export type EchoCalibrationRecord = { score: number; label: 0 | 1 };
export type EchoProbabilityCalibration = {
  version: 1;
  method: 'platt_logistic';
  intercept: number;
  slope: number;
  sampleCount: number;
  positiveCount: number;
  negativeCount: number;
};

/** Fit Platt-style logistic calibration from independently labelled held-out sessions. */
export function fitEchoProbabilityCalibration(
  records: EchoCalibrationRecord[],
  minimumPerClass = 10,
): EchoProbabilityCalibration {
  if(!Number.isInteger(minimumPerClass)||minimumPerClass<2) throw new Error('minimumPerClass must be at least 2');
  const positives=records.filter(r=>r.label===1).length;
  const negatives=records.filter(r=>r.label===0).length;
  if(positives<minimumPerClass||negatives<minimumPerClass) throw new Error('Insufficient independently labelled examples in both classes');
  if(records.some(r=>!Number.isFinite(r.score)||r.score<0||r.score>1||(r.label!==0&&r.label!==1))) throw new Error('Invalid calibration record; score must be within 0..1 and label must be binary');
  let intercept=0, slope=1;
  const sigmoid=(x:number)=>1/(1+Math.exp(-Math.max(-30,Math.min(30,x))));
  for(let iteration=0;iteration<4000;iteration++){
    let gi=0,gs=0;
    for(const record of records){
      const p=sigmoid(intercept+slope*record.score);
      const error=p-record.label;
      gi+=error; gs+=error*record.score;
    }
    const rate=0.03/records.length;
    intercept-=rate*gi; slope-=rate*gs;
    if(!Number.isFinite(intercept)||!Number.isFinite(slope)) throw new Error('Calibration optimization diverged');
  }
  return {version:1,method:'platt_logistic',intercept,slope,sampleCount:records.length,positiveCount:positives,negativeCount:negatives};
}

export function calibratedEchoProbability(score:number, calibration:EchoProbabilityCalibration):number {
  if(!Number.isFinite(score)||calibration.version!==1||calibration.method!=='platt_logistic'||
     !Number.isFinite(calibration.intercept)||!Number.isFinite(calibration.slope)) throw new Error('Invalid echo calibration input');
  const z=Math.max(-30,Math.min(30,calibration.intercept+calibration.slope*score));
  return 1/(1+Math.exp(-z));
}

export function echoAlignmentScore(alignment:EchoAlignment):number {
  if(![alignment.correlation,alignment.residualRatio].every(Number.isFinite)) throw new Error('Invalid alignment features');
  const stability=Math.exp(-Math.max(0,alignment.delayJitterSamples)/160);
  return Math.max(0,Math.min(1,alignment.correlation*(1-Math.max(0,Math.min(1,alignment.residualRatio)))*stability));
}


export type AdaptiveEchoDelay = {
  delaySamples: number;
  delayMs: number;
  jitterP95Samples: number;
  stableWindows: number;
  totalWindows: number;
};

/** Tracks local delay around the global estimate to expose clock/route drift. */
export function estimateAdaptiveEchoDelay(
  reference:Float32Array,
  microphone:Float32Array,
  sampleRate=16000,
  maxDelaySamples=8000,
  windowSamples=2048,
  hopSamples=4096,
):AdaptiveEchoDelay {
  if(!Number.isInteger(windowSamples)||windowSamples<512||!Number.isInteger(hopSamples)||hopSamples<windowSamples) throw new Error('Invalid delay tracking window');
  const global=estimateEchoAlignment(reference,microphone,sampleRate,maxDelaySamples);
  const delays:number[]=[];
  const maxTrackDelay=Math.min(maxDelaySamples,global.delaySamples+160);
  const limit=Math.min(reference.length,microphone.length-maxTrackDelay);
  const maxDrift=160;
  for(let start=0;start+windowSamples<=limit;start+=hopSamples){
    let best=global.delaySamples,bestScore=0;
    const from=Math.max(0,global.delaySamples-maxDrift),to=Math.min(maxDelaySamples,global.delaySamples+maxDrift);
    for(let lag=from;lag<=to;lag+=2){
      let dot=0,rr=0,mm=0;
      for(let i=0;i<windowSamples;i+=2){
        const r=reference[start+i],m=microphone[start+i+lag];
        dot+=r*m;rr+=r*r;mm+=m*m;
      }
      if(rr>1e-9&&mm>1e-9){
        const score=Math.abs(dot/Math.sqrt(rr*mm));
        if(score>bestScore){bestScore=score;best=lag;}
      }
    }
    if(bestScore>0.05)delays.push(best);
  }
  if(!delays.length)return {delaySamples:global.delaySamples,delayMs:global.delayMs,jitterP95Samples:0,stableWindows:0,totalWindows:0};
  const sorted=[...delays].sort((a,b)=>a-b);
  const median=sorted[Math.floor(sorted.length/2)];
  const deviations=delays.map(v=>Math.abs(v-median)).sort((a,b)=>a-b);
  const jitter=deviations[Math.min(deviations.length-1,Math.floor(deviations.length*0.95))];
  return {delaySamples:median,delayMs:median*1000/sampleRate,jitterP95Samples:jitter,stableWindows:delays.filter(v=>Math.abs(v-median)<=32).length,totalWindows:delays.length};
}
