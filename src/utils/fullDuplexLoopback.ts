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
