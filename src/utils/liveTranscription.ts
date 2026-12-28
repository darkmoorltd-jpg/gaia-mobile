import { supabase } from '../api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

export type LiveTranscriptEvent =
  | { type: 'ready' }
  | { type: 'speech_started' }
  | { type: 'utterance_end' }
  | { type: 'transcript'; text: string; is_final: boolean; speech_final: boolean; confidence?: number; language: string }
  | { type: 'unsupported_language'; language: string; supported_languages: string[]; fallback: string }
  | { type: 'error'; code: string };

export interface LiveTranscriptionSession {
  socket: WebSocket;
  sendPcm: (data: ArrayBuffer) => boolean;
  close: () => void;
}

/**
 * Opens the authenticated GAIA live STT transport.
 * Microphone capture is intentionally injected by the caller so this module
 * can be tested independently from native audio hardware.
 */
export async function connectLiveTranscription(
  language: string,
  onEvent: (event: LiveTranscriptEvent) => void,
  onClose?: (code: number, reason: string) => void,
): Promise<LiveTranscriptionSession> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Not authenticated');

  const normalized = (language || 'auto').toLowerCase().split('-')[0];
  const url = API_BASE.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:') +
    '/stt/live?language=' + encodeURIComponent(normalized);

  // React Native's WebSocket implementation accepts an options object with headers.
  const socket = new (WebSocket as any)(url, [], {
    headers: { Authorization: 'Bearer ' + token },
  }) as WebSocket;

  let closed = false;
  const opened = await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Live STT connection timed out')), 10000);
    socket.onopen = () => { clearTimeout(timeout); resolve(); };
    socket.onerror = () => { clearTimeout(timeout); reject(new Error('Live STT connection failed')); };
    socket.onclose = (event) => {
      clearTimeout(timeout);
      if (!closed) onClose?.(event.code, event.reason || '');
      if (!closed) reject(new Error('Live STT socket closed before opening'));
    };
  }).catch((error) => {
    try { socket.close(); } catch {}
    throw error;
  });
  void opened;

  socket.onmessage = (message) => {
    try {
      onEvent(JSON.parse(String(message.data)) as LiveTranscriptEvent);
    } catch {
      onEvent({ type: 'error', code: 'invalid_server_event' });
    }
  };
  socket.onerror = () => onEvent({ type: 'error', code: 'transport_error' });
  socket.onclose = (event) => {
    if (!closed) onClose?.(event.code, event.reason || '');
  };

  return {
    socket,
    sendPcm: (data) => {
      if (closed || socket.readyState !== WebSocket.OPEN || !data.byteLength) return false;
      socket.send(data);
      return true;
    },
    close: () => {
      if (closed) return;
      closed = true;
      try {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'close' }));
        socket.close();
      } catch {}
    },
  };
}


/** Convert Expo PCM int16 buffers to the 16 kHz mono format expected by GAIA's STT proxy. */
export function normalizePcm16(input: ArrayBuffer, sourceRate: number, targetRate = 16000): ArrayBuffer {
  if (!input.byteLength || input.byteLength % 2 !== 0) return new ArrayBuffer(0);
  const source = new Int16Array(input);
  if (!Number.isFinite(sourceRate) || sourceRate <= 0 || source.length === 0) return new ArrayBuffer(0);
  if (sourceRate === targetRate) return input;

  const outputLength = Math.max(1, Math.floor(source.length * targetRate / sourceRate));
  const output = new Int16Array(outputLength);
  const ratio = sourceRate / targetRate;

  if (ratio > 1) {
    // Weighted box low-pass before decimation to reduce aliasing on 44.1/48 kHz devices.
    for (let i = 0; i < outputLength; i++) {
      const from = i * ratio;
      const to = Math.min(source.length, (i + 1) * ratio);
      let weighted = 0;
      let weightTotal = 0;
      for (let j = Math.floor(from); j < Math.ceil(to); j++) {
        if (j < 0 || j >= source.length) continue;
        const overlap = Math.max(0, Math.min(to, j + 1) - Math.max(from, j));
        weighted += source[j] * overlap;
        weightTotal += overlap;
      }
      output[i] = Math.max(-32768, Math.min(32767, Math.round(weightTotal ? weighted / weightTotal : 0)));
    }
  } else {
    // Linear interpolation is appropriate when increasing the sample rate.
    for (let i = 0; i < outputLength; i++) {
      const position = i * ratio;
      const left = Math.min(source.length - 1, Math.floor(position));
      const right = Math.min(source.length - 1, left + 1);
      const fraction = position - left;
      const value = source[left] * (1 - fraction) + source[right] * fraction;
      output[i] = Math.max(-32768, Math.min(32767, Math.round(value)));
    }
  }
  return output.buffer;
}
