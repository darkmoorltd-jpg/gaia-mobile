/** Pure PCM16LE framing utility; independent of React Native and ONNX Runtime. */
const FRAME_SAMPLES = 512;

/** Converts little-endian PCM16 audio into contiguous 512-sample neural-VAD frames. */
export class StreamingVadPcmFramer {
  private pendingSamples = new Float32Array(0);
  private trailingByte: number | null = null;

  /**
   * Accept arbitrary PCM16LE byte chunks, including odd-sized transport
   * boundaries. A trailing half-sample is retained and joined to the next
   * chunk; no audio bytes are silently discarded.
   */
  pushPcm16(pcm: ArrayBuffer): Float32Array[] {
    if (!pcm.byteLength) return [];
    const bytes = new Uint8Array(pcm);
    const hasCarry = this.trailingByte !== null;
    const usableLength = bytes.length + (hasCarry ? 1 : 0);
    const sampleBytes = usableLength - (usableLength % 2);
    const incoming = new Float32Array(sampleBytes / 2);
    let byteIndex = 0;
    let sampleIndex = 0;

    if (hasCarry && sampleBytes >= 2) {
      const value = (this.trailingByte as number) | (bytes[0] << 8);
      incoming[sampleIndex++] = (value & 0x8000 ? value - 0x10000 : value) / 32768;
      byteIndex = 1;
      this.trailingByte = null;
    }

    const view = new DataView(pcm);
    while (byteIndex + 1 < bytes.length && sampleIndex < incoming.length) {
      incoming[sampleIndex++] = view.getInt16(byteIndex, true) / 32768;
      byteIndex += 2;
    }
    if (byteIndex < bytes.length) this.trailingByte = bytes[byteIndex];

    const combined = new Float32Array(this.pendingSamples.length + incoming.length);
    combined.set(this.pendingSamples, 0);
    combined.set(incoming, this.pendingSamples.length);

    const frames: Float32Array[] = [];
    let offset = 0;
    while (offset + 512 <= combined.length) {
      frames.push(combined.slice(offset, offset + 512));
      offset += 512;
    }
    this.pendingSamples = combined.slice(offset);
    return frames;
  }

  reset(): void {
    this.pendingSamples = new Float32Array(0);
    this.trailingByte = null;
  }

  bufferedSamples(): number {
    return this.pendingSamples.length;
  }

  hasIncompleteSample(): boolean {
    return this.trailingByte !== null;
  }
}

