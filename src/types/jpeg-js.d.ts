declare module 'jpeg-js' {
  export interface DecodedJpeg {
    data: Uint8Array;
    width: number;
    height: number;
  }
  export interface DecodeOptions {
    useTArray?: boolean;
    formatAsRGBA?: boolean;
    tolerantDecoding?: boolean;
  }
  export function decode(data: Uint8Array, options?: DecodeOptions): DecodedJpeg;
  const jpeg: { decode: typeof decode };
  export default jpeg;
}
