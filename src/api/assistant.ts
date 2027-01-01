import { supabase } from './supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

const makeUuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
  const r = Math.floor(Math.random() * 16);
  return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
});

export type AssistantMessage = {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: string;
  status?: string;
  metadata?: Record<string, unknown>;
  client_message_id?: string | null;
};

export type AssistantConversation = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Your session has expired. Sign in again.');
  const response = await fetch(API_BASE + path, {
    ...init,
    headers: {
      Authorization: 'Bearer ' + session.access_token,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  if (!response.ok) {
    let message = 'GAIA request failed (' + response.status + ')';
    try {
      const body = await response.json();
      message = body.detail || body.error || message;
    } catch {}
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

export async function listAssistantConversations(): Promise<AssistantConversation[]> {
  const result = await request<{ conversations: AssistantConversation[] }>('/assistant/conversations?limit=80');
  return result.conversations || [];
}

export async function createAssistantConversation(title = 'New chat'): Promise<AssistantConversation> {
  const result = await request<{ conversation: AssistantConversation }>('/assistant/conversations', {
    method: 'POST',
    body: JSON.stringify({ title }),
  });
  return result.conversation;
}

export async function getAssistantMessages(conversationId: string): Promise<AssistantMessage[]> {
  const result = await request<{ messages: AssistantMessage[] }>(
    '/assistant/conversations/' + encodeURIComponent(conversationId) + '/messages',
  );
  return result.messages || [];
}

export async function deleteAssistantConversation(conversationId: string): Promise<void> {
  await request('/assistant/conversations/' + encodeURIComponent(conversationId), { method: 'DELETE' });
}

type StreamResult = { message: AssistantMessage; gate: Record<string, unknown> };

export async function streamAssistantMessage(
  conversationId: string,
  message: string,
  onToken: (text: string) => void,
): Promise<StreamResult> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Your session has expired. Sign in again.');

  const body = JSON.stringify({
    conversation_id: conversationId,
    message,
    language: 'auto',
    client_message_id: makeUuid(),
  });
  const response = await fetch(API_BASE + '/assistant/chat/stream', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
    body,
  });
  if (!response.ok) {
    let detail = 'GAIA request failed (' + response.status + ')';
    try { const value = await response.json(); detail = value.detail || detail; } catch {}
    throw new Error(detail);
  }

  const reader = response.body?.getReader?.();
  const decoder = new TextDecoder();
  let buffer = '';
  let result: StreamResult | null = null;
  const consume = (frame: string) => {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    let payload: any;
    try { payload = JSON.parse(dataLines.join('\n')); } catch { return; }
    if (eventName === 'token' && typeof payload.text === 'string') onToken(payload.text);
    if (eventName === 'done') result = { message: payload.message, gate: payload.gate || {} };
    if (eventName === 'error') throw new Error(payload.error || 'GAIA could not complete the request.');
  };

  if (!reader) {
    const raw = await response.text();
    for (const frame of raw.replace(/\r\n/g, '\n').split('\n\n')) {
      if (frame.trim()) consume(frame);
    }
    if (!result) throw new Error('GAIA stream ended before a completion event.');
    return result;
  }

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        consume(frame);
        boundary = buffer.indexOf('\n\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) consume(buffer);
  } finally {
    reader.releaseLock?.();
  }
  if (!result) throw new Error('GAIA stream ended before a completion event.');
  return result;
}
