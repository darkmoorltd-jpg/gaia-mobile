// app/voice.tsx
// GAIA Agronomist — full experience with real audio + Supabase persistence

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, Dimensions, FlatList, KeyboardAvoidingView,
  Modal, Platform, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet,
  Text, TextInput, View,
} from 'react-native';
import { useAudioRecorder, RecordingPresets, AudioModule, setAudioModeAsync } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';
import { MarkdownOutput } from 'src/components/MarkdownOutput';
import { speak as speakSmart, LANGUAGES } from 'src/utils/voice';
import { resolveLanguage } from 'src/utils/language';
import VoiceHero from 'src/components/VoiceHero';
import { getVoicePalette, ThemeMode, VoiceState, VoicePalette } from 'src/theme/voiceTheme';

const API_BASE = 'https://gaia-api-xuly.onrender.com';
const MAX_HISTORY_SENT = 40;
const LISTEN_WINDOW_MS = 6500;

type Screen = 'home' | 'chat' | 'voice' | 'history' | 'more';

interface ChatMsg {
  msg_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

interface SessionRow {
  session_id: string;
  preview: string;
  count: number;
  updated_at: string;
}

function newSessionId() {
  const s = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 16; i++) out += s[Math.floor(Math.random() * s.length)];
  return 'sess-' + out;
}

function newMsgId() {
  return 'm-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function detectLanguage(text: string): string {
  const t = ' ' + text.toLowerCase() + ' ';
  if (/\b(barka|sannu|yaya|ina|nawa|zan|yau|gobe|kadai|dama|toh|nagode|madalla)\b/.test(t)) return 'ha-NG';
  if (/\b(bawo|ore|jowo|pele|abi|eki|eshey|jare|kilode)\b/.test(t)) return 'yo-NG';
  if (/\b(kedu|nnoo|ndewo|gini|bia|nwanne|maka|daalu)\b/.test(t)) return 'ig-NG';
  if (/\b(wetin|dey|sabi|chop|waka|shey)\b/.test(t)) return 'en-NG';
  if (/\b(bonjour|merci|oui|salut|comment)\b/.test(t)) return 'fr-FR';
  if (/\b(habari|asante|karibu|kwaheri|jambo|ndiyo)\b/.test(t)) return 'sw-KE';
  return 'en-NG';
}

const STOP_WORDS = [
  'stop', 'goodbye', 'bye', 'exit', 'end', 'quit',
  'thank you', 'thanks', 'that is all', 'that is enough',
  'i am done', 'im done', 'done', 'ok thanks', 'okay thanks',
  'sai anjima', 'sai an jima', 'nagode', 'na gode',
  'o da bo', 'o daabo', 'ese', 'o se',
  'ka o di', 'daalu', 'nnoo',
  'au revoir', 'merci', 'arrete',
  'kwaheri', 'asante',
];

function isStopPhrase(text: string): boolean {
  const words = text.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 8) return false;
  const l = words.join(' ');
  return STOP_WORDS.some((w) => l === w || l.endsWith(' ' + w) || l === w + '.');
}

function goodbyeFor(lang: string): string {
  if (lang.startsWith('ha')) return 'Sai anjima.';
  if (lang.startsWith('yo')) return 'O da bo.';
  if (lang.startsWith('ig')) return 'Ka o di.';
  if (lang.startsWith('fr')) return 'Au revoir.';
  if (lang.startsWith('sw')) return 'Kwaheri.';
  return 'Goodbye. Talk to you soon.';
}

class VoiceErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: any) { console.error('[voice] crash:', error, info); }
  render() {
    if (this.state.error) {
      return (
        <View style={{ flex: 1, padding: 20, backgroundColor: '#0a0e1a', justifyContent: 'center' }}>
          <Text style={{ color: '#ff3b5c', fontSize: 18, fontWeight: '900', marginBottom: 10 }}>Voice crashed</Text>
          <Text style={{ color: '#fff', fontSize: 12, marginBottom: 10, fontFamily: 'monospace' }}>{String(this.state.error)}</Text>
          <Text style={{ color: '#aaa', fontSize: 9, fontFamily: 'monospace' }}>{(this.state.error?.stack || '').slice(0, 800)}</Text>
        </View>
      );
    }
    return this.props.children;
  }
}

// ═════════════════════════════════════════════════════════════════
//  WAVEFORM
// ═════════════════════════════════════════════════════════════════
function Waveform({ color, active }: { color: string; active: boolean }) {
  const bars = 29;
  return (
    <View style={styles.waveform}>
      {Array.from({ length: bars }).map((_, i) => {
        const baseHeight = active ? 10 + ((i * 17) % 38) : 5 + ((i * 13) % 14);
        return (
          <View
            key={i}
            style={[
              styles.waveBar,
              {
                height: baseHeight,
                opacity: active ? 0.4 + ((i * 11) % 6) / 10 : 0.15,
                backgroundColor: color,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

// ═════════════════════════════════════════════════════════════════
//  TAB BAR
// ═════════════════════════════════════════════════════════════════
function TabBar({
  active, onChange, theme,
}: {
  active: Screen;
  onChange: (s: Screen) => void;
  theme: VoicePalette;
}) {
  const tabs: { key: Screen; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: 'home', label: 'Home', icon: 'home-outline' },
    { key: 'chat', label: 'Chat', icon: 'chatbubble-ellipses-outline' },
    { key: 'voice', label: 'Voice', icon: 'mic-outline' },
    { key: 'history', label: 'History', icon: 'time-outline' },
    { key: 'more', label: 'More', icon: 'grid-outline' },
  ];
  return (
    <View style={[styles.tabBar, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
      {tabs.map((t) => {
        const sel = active === t.key;
        return (
          <Pressable key={t.key} style={styles.tab} onPress={() => onChange(t.key)}>
            <Ionicons name={t.icon} size={20} color={sel ? theme.accent : theme.muted} />
            <Text style={[styles.tabLbl, { color: sel ? theme.accent : theme.muted }, sel && { fontWeight: '800' }]}>
              {t.label}
            </Text>
            {sel && <View style={[styles.tabInd, { backgroundColor: theme.accent }]} />}
          </Pressable>
        );
      })}
    </View>
  );
}

// ═════════════════════════════════════════════════════════════════
//  MESSAGE BUBBLE
// ═════════════════════════════════════════════════════════════════
function MessageBubble({
  item, theme, onCopy, onDelete,
}: {
  item: ChatMsg;
  theme: VoicePalette;
  onCopy: () => void;
  onDelete: () => void;
}) {
  const isUser = item.role === 'user';
  return (
    <View style={[styles.msgRow, isUser && { justifyContent: 'flex-end' }]}>
      {!isUser && (
        <View style={[styles.leaf, { backgroundColor: theme.accentDeep }]}>
          <MaterialCommunityIcons name="leaf" size={15} color="#fff" />
        </View>
      )}
      <View
        style={[
          styles.bubble,
          isUser
            ? { backgroundColor: theme.userBubble, borderColor: theme.userBubbleBorder, borderWidth: 1, borderTopRightRadius: 5 }
            : { backgroundColor: theme.assistantBubble, borderColor: theme.border, borderWidth: 1, borderTopLeftRadius: 5 },
        ]}
      >
        {isUser ? (
          <Text style={[styles.bubbleTxt, { color: theme.userBubbleText }]}>{item.content}</Text>
        ) : (
          <MarkdownOutput content={item.content} />
        )}
        <Text style={[styles.bubbleTime, { color: theme.muted }, isUser && { textAlign: 'right' }]}>
          {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Text>
        {!isUser && (
          <View style={[styles.msgActions, { borderTopColor: theme.border }]}>
            <Pressable onPress={onCopy} hitSlop={8}>
              <Ionicons name="copy-outline" size={15} color={theme.muted} />
            </Pressable>
            <Pressable onPress={onDelete} hitSlop={8}>
              <Ionicons name="trash-outline" size={15} color={theme.danger} />
            </Pressable>
          </View>
        )}
      </View>
      {isUser && (
        <Pressable onPress={onDelete} style={{ padding: 6 }} hitSlop={8}>
          <Ionicons name="trash-outline" size={14} color={theme.danger} />
        </Pressable>
      )}
    </View>
  );
}

// ═════════════════════════════════════════════════════════════════
//  MAIN COMPONENT
// ═════════════════════════════════════════════════════════════════
function Voice() {
  const router = useRouter();
  const { user } = useAuth();

  const [screen, setScreen] = useState<Screen>('home');
  const [themeMode, setThemeMode] = useState<ThemeMode>('dark');
  const theme = useMemo(() => getVoicePalette(themeMode), [themeMode]);

  const [sessionId, setSessionId] = useState<string>(newSessionId());
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [sessionsBusy, setSessionsBusy] = useState(false);

  const [showMemory, setShowMemory] = useState(false);
  const [showLanguages, setShowLanguages] = useState(false);
  const [memory, setMemory] = useState<Record<string, string>>({});

  const [voiceLang, setVoiceLang] = useState<string>('en-NG');
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [activeConv, setActiveConv] = useState(false);

  const [showTranscript, setShowTranscript] = useState(true);
  const [muted, setMuted] = useState(false);
  const [autoContinue, setAutoContinue] = useState(true);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const activeRef = useRef(false);
  const msgRef = useRef<ChatMsg[]>([]);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => { msgRef.current = messages; }, [messages]);

  // ── load memory ──
  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const { data } = await supabase.from('agronomist_memory').select('key,value').eq('user_id', user.id);
        const m: Record<string, string> = {};
        (data || []).forEach((r: any) => { m[r.key] = r.value; });
        setMemory(m);
      } catch {}
    })();
  }, [user]);

  // ── persistence ──
  const persistSession = async (msgs: ChatMsg[]) => {
    if (!user) return;
    try {
      await supabase.from('agronomist_sessions').upsert(
        { user_id: user.id, session_id: sessionId, messages: msgs, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,session_id' },
      );
    } catch (e) { console.log('persist failed', e); }
  };

  const appendMsg = async (role: 'user' | 'assistant', content: string) => {
    const msg: ChatMsg = { msg_id: newMsgId(), role, content, created_at: new Date().toISOString() };
    const next = [...msgRef.current, msg];
    setMessages(next);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    await persistSession(next);
    return msg;
  };

  const deleteMessage = (idx: number) => {
    Alert.alert('Delete message', 'Remove from history?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        const next = messages.filter((_, i) => i !== idx);
        setMessages(next);
        await persistSession(next);
      }},
    ]);
  };

  // ── sessions ──
  const loadSessions = async () => {
    if (!user) return;
    setSessionsBusy(true);
    try {
      const { data } = await supabase.from('agronomist_sessions')
        .select('session_id,messages,updated_at').eq('user_id', user.id)
        .order('updated_at', { ascending: false }).limit(50);
      const rows: SessionRow[] = (data || []).map((r: any) => {
        const msgs = Array.isArray(r.messages) ? r.messages : [];
        const first = msgs.find((m: any) => m.role === 'user');
        return { session_id: r.session_id, preview: first?.content?.slice(0, 80) || '(empty)', count: msgs.length, updated_at: r.updated_at };
      });
      setSessions(rows);
    } catch {}
    setSessionsBusy(false);
  };

  useEffect(() => { if (screen === 'history') loadSessions(); }, [screen]);

  const openSession = async (sid: string) => {
    if (!user) return;
    const { data } = await supabase.from('agronomist_sessions').select('messages')
      .eq('user_id', user.id).eq('session_id', sid).maybeSingle();
    const msgs = (data?.messages as ChatMsg[]) || [];
    setMessages(msgs);
    setSessionId(sid);
    setScreen('chat');
  };

  const deleteSession = (sid: string) => {
    Alert.alert('Delete conversation', 'Remove entire conversation?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        if (!user) return;
        await supabase.from('agronomist_sessions').delete().eq('user_id', user.id).eq('session_id', sid);
        setSessions((prev) => prev.filter((s) => s.session_id !== sid));
        if (sid === sessionId) { setMessages([]); setSessionId(newSessionId()); }
      }},
    ]);
  };

  const clearSession = () => {
    Alert.alert('Clear conversation', 'Delete all messages in this conversation?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        if (user) {
          await supabase.from('agronomist_sessions').delete().eq('user_id', user.id).eq('session_id', sessionId);
        }
        setMessages([]);
        setSessionId(newSessionId());
      }},
    ]);
  };

  // ── ask AI ──
  const askAI = async (question: string, lang: string): Promise<string> => {
    const { data: { session } } = await supabase.auth.getSession();
    const t = session?.access_token;
    if (!t) return '';
    try {
      const history = msgRef.current.slice(-MAX_HISTORY_SENT).map((m) => ({ role: m.role, content: m.content }));
      const r = await fetch(API_BASE + '/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
        body: JSON.stringify({
          language: voiceLang || resolveLanguage(question || ''),
          message: question,
          history,
        }),
      });
      if (!r.ok) return '';
      const d = await r.json();
      return d.reply || d.answer || '';
    } catch { return ''; }
  };

  // ── send text ──
  const sendText = async () => {
    if (!input.trim() || busy) return;
    const q = input.trim();
    setInput('');
    setBusy(true);
    try {
      await appendMsg('user', q);
      const lang = detectLanguage(q);
      const reply = await askAI(q, lang);
      await appendMsg('assistant', reply || 'Sorry, I could not reach the server.');
    } catch (e: any) {
      Alert.alert('GAIA error', e?.message || 'Try again');
    } finally {
      setBusy(false);
    }
  };

  // ── voice loop ──
  const startConversation = async () => {
    if (!user) { Alert.alert('Sign in required'); return; }
    if (activeRef.current) return;
    activeRef.current = true;
    setActiveConv(true);
    setVoiceState('listening');
    runLoop();
  };

  const stopConversation = async () => {
    activeRef.current = false;
    setActiveConv(false);
    setVoiceState('idle');
    try { Speech.stop(); } catch {}
    try { await recorder.stop(); } catch {}
    try { await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }); } catch {}
  };

  const recordTurn = async (): Promise<string | null> => {
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) { Alert.alert('Microphone permission required'); return null; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      const started = Date.now();
      while (activeRef.current && Date.now() - started < LISTEN_WINDOW_MS) {
        await new Promise((r) => setTimeout(r, 200));
      }
      try { await recorder.stop(); } catch {}
      const uri = recorder.uri || null;
      try { await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }); } catch {}
      return uri;
    } catch (e) { console.log('record failed', e); return null; }
  };

  const transcribeTurn = async (uri: string): Promise<{ text: string; lang: string }> => {
    const { data: { session } } = await supabase.auth.getSession();
    const t = session?.access_token;
    if (!t) return { text: '', lang: 'en-NG' };
    try {
      const res = await FileSystem.uploadAsync(API_BASE + '/stt', uri, {
        httpMethod: 'POST',
        uploadType: FileSystem.FileSystemUploadType.MULTIPART,
        fieldName: 'audio',
        mimeType: 'audio/m4a',
        headers: { Authorization: 'Bearer ' + t },
      });
      if (res.status < 200 || res.status >= 300) return { text: '', lang: 'en-NG' };
      const d = JSON.parse(res.body || '{}');
      const text = (d.text || '').trim();
      return { text, lang: detectLanguage(text) };
    } catch { return { text: '', lang: 'en-NG' }; }
  };

  const speak = async (text: string, lang: string): Promise<void> => {
    if (muted) return;
    try { await speakSmart(text, voiceLang); }
    catch { try { Speech.stop(); } catch {} }
  };

  const runLoop = async () => {
    while (activeRef.current) {
      setVoiceState('listening');
      const uri = await recordTurn();
      if (!activeRef.current) break;
      if (!uri) continue;

      setVoiceState('thinking');
      const { text, lang } = await transcribeTurn(uri);
      if (!activeRef.current) break;
      if (!text) continue;

      await appendMsg('user', '(voice) ' + text);

      if (isStopPhrase(text)) {
        const bye = goodbyeFor(lang);
        await appendMsg('assistant', bye);
        setVoiceState('speaking');
        await speak(bye, lang);
        break;
      }

      const reply = await askAI(text, lang);
      const finalReply = reply || 'Sorry, I did not catch that. Please say it again.';
      await appendMsg('assistant', finalReply);

      setVoiceState('speaking');
      await speak(finalReply, lang);
    }
    activeRef.current = false;
    setActiveConv(false);
    setVoiceState('idle');
  };

  const onMicPress = () => { if (activeConv) stopConversation(); else startConversation(); };
  const handleInterrupt = () => { setMuted(false); setVoiceState('listening'); };

  const statusLabel =
    voiceState === 'listening' ? 'Listening...' :
    voiceState === 'thinking' ? 'Thinking...' :
    voiceState === 'speaking' ? 'Speaking...' :
    'Tap to start';

  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content?.replace('(voice) ', '');
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant')?.content;

  // ═════════════════════════════════════════════════════════════════
  //  SCREENS
  // ═════════════════════════════════════════════════════════════════

  // ── HOME ──
  if (screen === 'home') {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.bg }]}>
        <StatusBar barStyle={theme.mode === 'dark' ? 'light-content' : 'dark-content'} />
        <View style={[styles.header, { backgroundColor: theme.bg }]}>
          <Pressable onPress={() => router.back()} style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Ionicons name="arrow-back" size={20} color={theme.ink} />
          </Pressable>
          <View style={styles.brand}>
            <View style={[styles.brandMark, { backgroundColor: theme.accentDeep }]}>
              <MaterialCommunityIcons name="leaf" size={21} color="#fff" />
            </View>
            <View>
              <Text style={[styles.brandName, { color: theme.accent }]}>GAIA</Text>
              <Text style={[styles.brandSub, { color: theme.muted }]}>Agronomist</Text>
            </View>
          </View>
          <Pressable onPress={() => setThemeMode(themeMode === 'dark' ? 'light' : 'dark')} style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Ionicons name={theme.mode === 'dark' ? 'sunny-outline' : 'moon-outline'} size={20} color={theme.accent} />
          </Pressable>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
          <View style={[styles.heroCard, { backgroundColor: theme.heroBg, borderColor: theme.accent }]}>
            <View style={[styles.heroGlow, { backgroundColor: theme.heroGlow }]} />
            <View style={{ flex: 1 }}>
              <View style={[styles.heroOnline, { backgroundColor: theme.accentSoftBg }]}>
                <View style={[styles.onlineDot, { backgroundColor: theme.accent }]} />
                <Text style={[styles.heroOnlineTxt, { color: theme.accent }]}>Online</Text>
              </View>
              <Text style={[styles.heroTitle, { color: theme.ink }]}>Your Farm's{'\n'}Intelligence Partner</Text>
              <Text style={[styles.heroSub, { color: theme.muted }]}>Ask. Learn. Grow... Together!</Text>
              <Pressable style={[styles.heroBtn, { backgroundColor: theme.accent }]} onPress={() => setScreen('chat')}>
                <Text style={[styles.heroBtnTxt, { color: theme.inkInverse }]}>Start a conversation</Text>
                <Ionicons name="arrow-forward" size={16} color={theme.inkInverse} />
              </Pressable>
            </View>
            <View style={styles.heroPlant}>
              <MaterialCommunityIcons name="sprout" size={88} color={theme.accent} />
            </View>
          </View>

          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitleNoMargin, { color: theme.ink }]}>Quick suggestions</Text>
            <Pressable onPress={() => setScreen('chat')}>
              <Text style={[styles.seeAll, { color: theme.accent }]}>Explore all</Text>
            </Pressable>
          </View>

          <View style={styles.suggestionGrid}>
            {[
              { icon: 'sprout', label: 'Crop\nDiagnosis' },
              { icon: 'layers', label: 'Soil\nHealth' },
              { icon: 'bug', label: 'Pest\nControl' },
              { icon: 'cow', label: 'Livestock\nCare' },
            ].map((item) => (
              <Pressable
                key={item.label}
                style={[styles.suggestionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
                onPress={() => setScreen('chat')}
              >
                <MaterialCommunityIcons name={item.icon as any} size={28} color={theme.accent} />
                <Text style={[styles.suggestionTxt, { color: theme.ink }]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>

          <Pressable
            style={[styles.voicePromo, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
            onPress={() => setScreen('voice')}
          >
            <View style={[styles.voicePromoIcon, { backgroundColor: theme.surface }]}>
              <Ionicons name="mic" size={22} color={theme.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.voicePromoT, { color: theme.accent }]}>Talk to GAIA</Text>
              <Text style={[styles.voicePromoS, { color: theme.muted }]}>Have a natural voice conversation with your agronomist.</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={theme.accent} />
          </Pressable>

          <Text style={[styles.sectionTitle, { color: theme.ink }]}>Ask GAIA</Text>
          <Pressable
            style={[styles.askCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => setScreen('chat')}
          >
            <Text style={[styles.askPlaceholder, { color: theme.muted }]}>What would you like to know about your farm?</Text>
            <View style={[styles.askArrow, { backgroundColor: theme.accentDeep }]}>
              <Ionicons name="arrow-forward" size={18} color="#fff" />
            </View>
          </Pressable>
        </ScrollView>

        <TabBar active={screen} onChange={setScreen} theme={theme} />
      </SafeAreaView>
    );
  }

  // ── CHAT ──
  if (screen === 'chat') {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.bg }]}>
        <StatusBar barStyle={theme.mode === 'dark' ? 'light-content' : 'dark-content'} />
        <View style={[styles.header, { backgroundColor: theme.bg }]}>
          <Pressable onPress={() => setScreen('home')} style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Ionicons name="arrow-back" size={20} color={theme.ink} />
          </Pressable>
          <View style={styles.brand}>
            <View style={[styles.brandMark, { backgroundColor: theme.accentDeep }]}>
              <MaterialCommunityIcons name="leaf" size={21} color="#fff" />
            </View>
            <View>
              <Text style={[styles.brandName, { color: theme.accent }]}>GAIA</Text>
              <Text style={[styles.brandSub, { color: theme.muted }]}>Agronomist</Text>
            </View>
          </View>
          <Pressable onPress={() => setScreen('history')} style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Ionicons name="time-outline" size={20} color={theme.ink} />
          </Pressable>
        </View>

        <View style={styles.onlineLine}>
          <View style={[styles.onlineDot, { backgroundColor: theme.accent }]} />
          <Text style={[styles.onlineTxt, { color: theme.accent }]}>GAIA is online</Text>
        </View>

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.chatList}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          <View style={styles.chatIntro}>
            <Text style={[styles.chatIntroTitle, { color: theme.accent }]}>Your farm.{'\n'}Understood.</Text>
            <Text style={[styles.chatIntroTxt, { color: theme.muted }]}>Ask GAIA about crops, soil, pests or livestock.</Text>
          </View>

          {messages.length === 0 ? (
            <View style={{ padding: 30, alignItems: 'center' }}>
              <Text style={[styles.emptyTxt, { color: theme.muted }]}>No messages yet. Say hello.</Text>
            </View>
          ) : (
            messages.map((m, i) => (
              <MessageBubble
                key={m.msg_id}
                item={m}
                theme={theme}
                onCopy={async () => { try { await Clipboard.setStringAsync(m.content); } catch {} }}
                onDelete={() => deleteMessage(i)}
              />
            ))
          )}

          {busy ? (
            <View style={styles.msgRow}>
              <View style={[styles.leaf, { backgroundColor: theme.accentDeep }]}>
                <MaterialCommunityIcons name="leaf" size={15} color="#fff" />
              </View>
              <View style={[styles.bubble, { backgroundColor: theme.assistantBubble, borderColor: theme.border, borderWidth: 1 }]}>
                <ActivityIndicator color={theme.accent} size="small" />
              </View>
            </View>
          ) : null}
        </ScrollView>

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[styles.composerWrap, { backgroundColor: theme.bg }]}>
            <Pressable onPress={clearSession} style={[styles.attachBtn, { backgroundColor: theme.surface }]}>
              <Ionicons name="trash-outline" size={20} color={theme.danger} />
            </Pressable>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Ask anything about your farm..."
              placeholderTextColor={theme.muted}
              style={[styles.composerInput, { backgroundColor: theme.surface, color: theme.ink, borderColor: theme.border }]}
              multiline
            />
            <Pressable onPress={() => setScreen('voice')} style={[styles.micBtn, { backgroundColor: theme.accentDeep }]}>
              <Ionicons name="mic" size={20} color="#fff" />
            </Pressable>
            <Pressable onPress={sendText} disabled={busy || !input.trim()} style={[styles.sendBtn, { backgroundColor: theme.accent, opacity: (!input.trim() || busy) ? 0.4 : 1 }]}>
              <Ionicons name="arrow-up" size={20} color={theme.inkInverse} />
            </Pressable>
          </View>
          <Text style={[styles.disclaimer, { color: theme.muted }]}>GAIA can make mistakes. Verify critical agricultural decisions locally.</Text>
        </KeyboardAvoidingView>

        <TabBar active={screen} onChange={setScreen} theme={theme} />
      </SafeAreaView>
    );
  }

  // ── VOICE (full screen) ──
  if (screen === 'voice') {
    const activeColor =
      voiceState === 'thinking' ? theme.thinkingColor :
      voiceState === 'speaking' ? theme.speakingColor :
      theme.listeningColor;

    const badgeText =
      voiceState === 'listening' ? 'Live Voice • Listening' :
      voiceState === 'thinking' ? 'Processing...' :
      voiceState === 'speaking' ? 'Speaking...' :
      'Ready';

    return (
      <View style={[styles.voiceScreen, { backgroundColor: theme.bg }]}>
        <StatusBar barStyle={theme.mode === 'dark' ? 'light-content' : 'dark-content'} />
        <SafeAreaView style={{ flex: 1 }}>
          <View style={styles.voiceHeader}>
            <View style={[styles.voiceModePill, { backgroundColor: theme.surface, borderColor: activeColor }]}>
              <View style={[styles.onlineDot, { backgroundColor: activeColor }]} />
              <Text style={[styles.voiceModeTxt, { color: theme.ink }]}>{badgeText}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Pressable
                style={[styles.languagePill, { backgroundColor: theme.surface, borderColor: theme.border }]}
                onPress={() => setShowLanguages(true)}
              >
                <Ionicons name="globe-outline" size={15} color={theme.accent} />
                <Text style={[styles.languagePillTxt, { color: theme.ink }]}>{voiceLang.split('-')[0].toUpperCase()}</Text>
                <Ionicons name="chevron-down" size={13} color={theme.muted} />
              </Pressable>
              <Pressable
                onPress={() => setThemeMode(themeMode === 'dark' ? 'light' : 'dark')}
                style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <Ionicons name={theme.mode === 'dark' ? 'sunny-outline' : 'moon-outline'} size={20} color={theme.accent} />
              </Pressable>
            </View>
          </View>

          <View style={styles.voiceBrand}>
            <Text style={[styles.voiceBrandName, { color: theme.accent }]}>GAIA</Text>
            <Text style={[styles.voiceBrandSub, { color: theme.muted }]}>Always here. Always listening.</Text>
          </View>

          <ScrollView contentContainerStyle={styles.voiceMain} showsVerticalScrollIndicator={false}>
            <VoiceHero
              state={voiceState}
              active={activeConv}
              theme={theme}
              statusLabel={statusLabel}
              onMicPress={onMicPress}
              lastUser={lastUser}
              lastAssistant={lastAssistant}
            />

            {voiceState === 'thinking' ? (
              <View style={[styles.thinkingBox, { backgroundColor: theme.surface, borderColor: theme.thinkingColor }]}>
                <ActivityIndicator size="small" color={theme.thinkingColor} />
                <Text style={[styles.thinkingTxt, { color: theme.ink }]}>Checking soil moisture, NPK balance & seasonal guidance...</Text>
              </View>
            ) : (
              <Waveform color={activeColor} active={activeConv} />
            )}

            {showTranscript && lastUser ? (
              <View style={styles.transcriptStack}>
                <View style={[styles.userTrans, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <Text style={[styles.transLbl, { color: theme.accent }]}>YOU</Text>
                  <Text style={[styles.transTxt, { color: theme.ink }]}>{lastUser}</Text>
                </View>
                {lastAssistant ? (
                  <View style={[styles.gaiaTrans, { backgroundColor: theme.surface, borderColor: voiceState === 'speaking' ? theme.speakingColor : theme.border }]}>
                    <View style={styles.gaiaTransHead}>
                      <View style={[styles.transLeaf, { backgroundColor: theme.accentDeep }]}>
                        <MaterialCommunityIcons name="leaf" size={15} color="#fff" />
                      </View>
                      <Text style={[styles.transLbl, { color: theme.accent }]}>GAIA AGRONOMIST</Text>
                      <View style={[styles.speakBadge, { backgroundColor: theme.surfaceElevated }]}>
                        <Ionicons
                          name={voiceState === 'speaking' ? 'volume-high' : voiceState === 'thinking' ? 'hourglass-outline' : 'checkmark-circle-outline'}
                          size={12}
                          color={activeColor}
                        />
                        <Text style={[styles.speakBadgeTxt, { color: activeColor }]}>
                          {voiceState === 'speaking' ? 'Speaking' : voiceState === 'thinking' ? 'Drafting' : 'Ready'}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.transTxt, { color: theme.ink }]}>{lastAssistant}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.voiceUtilityRow}>
            <Pressable style={[styles.voiceUtility, { backgroundColor: theme.surface, borderColor: theme.border }]} onPress={() => setShowTranscript(v => !v)}>
              <Ionicons name="document-text-outline" size={16} color={theme.accent} />
              <Text style={[styles.voiceUtilityTxt, { color: theme.ink }]}>{showTranscript ? 'Hide text' : 'Transcript'}</Text>
            </Pressable>
            <Pressable style={[styles.voiceUtility, { backgroundColor: theme.surface, borderColor: theme.border }]} onPress={() => setMuted(v => !v)}>
              <Ionicons name={muted ? 'volume-mute-outline' : 'volume-medium-outline'} size={16} color={muted ? theme.danger : theme.accent} />
              <Text style={[styles.voiceUtilityTxt, { color: theme.ink }]}>{muted ? 'Unmute' : 'Mute'}</Text>
            </Pressable>
            <Pressable style={[styles.voiceUtility, { backgroundColor: theme.surface, borderColor: theme.border }]} onPress={() => setShowLanguages(true)}>
              <Ionicons name="globe-outline" size={16} color={theme.accent} />
              <Text style={[styles.voiceUtilityTxt, { color: theme.ink }]}>Language</Text>
            </Pressable>
            <Pressable style={[styles.voiceUtility, { backgroundColor: theme.surface, borderColor: theme.border }]} onPress={handleInterrupt}>
              <Ionicons name="flash-outline" size={16} color={theme.accent} />
              <Text style={[styles.voiceUtilityTxt, { color: theme.ink }]}>Interrupt</Text>
            </Pressable>
          </View>

          <View style={styles.voiceBottom}>
            <Pressable style={styles.sideVoice} onPress={onMicPress}>
              <Ionicons name="mic-outline" size={24} color={theme.ink} />
              <Text style={[styles.sideVoiceLbl, { color: theme.muted }]}>{activeConv ? 'Stop' : 'Speak'}</Text>
            </Pressable>

            <Pressable
              style={[styles.voiceCoreBtn, { backgroundColor: theme.surface, borderColor: activeColor, shadowColor: activeColor }]}
              onPress={onMicPress}
            >
              <View style={[styles.voiceCoreInner, { backgroundColor: activeColor }]}>
                {voiceState === 'thinking' ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Ionicons name={activeConv ? 'stop' : 'mic'} size={28} color="#fff" />
                )}
              </View>
            </Pressable>

            <Pressable style={styles.sideVoice} onPress={() => { stopConversation(); setScreen('chat'); }}>
              <Ionicons name="close" size={26} color={theme.danger} />
              <Text style={[styles.sideVoiceLbl, { color: theme.muted }]}>End</Text>
            </Pressable>
          </View>

          <View style={[styles.voiceFooter, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <MaterialCommunityIcons name="sparkles" size={15} color={theme.accent} />
            <Text style={[styles.voiceFooterTxt, { color: theme.muted }]}>
              {autoContinue ? 'Auto-continue active after response' : 'Auto-continue paused'}
            </Text>
            <Pressable onPress={() => setAutoContinue(v => !v)}>
              <Ionicons name={autoContinue ? 'toggle' : 'toggle-outline'} size={24} color={autoContinue ? theme.accent : theme.muted} />
            </Pressable>
          </View>

          <Pressable onPress={() => { stopConversation(); setScreen('chat'); }} style={styles.switchTxt}>
            <Ionicons name="chatbubble-ellipses-outline" size={15} color={theme.muted} />
            <Text style={[styles.switchTxtLbl, { color: theme.muted }]}>Switch to text chat</Text>
          </Pressable>
        </SafeAreaView>

        <Modal visible={showLanguages} transparent animationType="slide" onRequestClose={() => setShowLanguages(false)}>
          <Pressable style={[styles.modalShade, { backgroundColor: theme.modalBackdrop }]} onPress={() => setShowLanguages(false)}>
            <Pressable style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]} onPress={() => {}}>
              <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
              <Text style={[styles.sheetTitle, { color: theme.ink }]}>Choose your language</Text>
              <Text style={[styles.sheetSub, { color: theme.muted }]}>Talk to GAIA in the language you are most comfortable with.</Text>
              {LANGUAGES.map((L: any) => (
                <Pressable
                  key={L.code}
                  style={[styles.langRow, { borderBottomColor: theme.border }]}
                  onPress={() => { setVoiceLang(L.code); setShowLanguages(false); }}
                >
                  <Text style={[styles.langRowTxt, { color: theme.ink }]}>{L.label}</Text>
                  <Ionicons name={voiceLang === L.code ? 'radio-button-on' : 'radio-button-off'} size={20} color={voiceLang === L.code ? theme.accent : theme.muted} />
                </Pressable>
              ))}
              <Pressable style={[styles.doneBtn, { backgroundColor: theme.accentDeep }]} onPress={() => setShowLanguages(false)}>
                <Text style={styles.doneBtnTxt}>Apply language</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    );
  }

  // ── HISTORY ──
  if (screen === 'history') {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.bg }]}>
        <StatusBar barStyle={theme.mode === 'dark' ? 'light-content' : 'dark-content'} />
        <View style={[styles.header, { backgroundColor: theme.bg }]}>
          <Pressable onPress={() => setScreen('home')} style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Ionicons name="arrow-back" size={20} color={theme.ink} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.ink }]}>History</Text>
          <Pressable onPress={clearSession} style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Ionicons name="trash-outline" size={20} color={theme.danger} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          {sessionsBusy ? (
            <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
          ) : sessions.length === 0 ? (
            <Text style={[styles.emptyTxt, { color: theme.muted, padding: 30, textAlign: 'center' }]}>No conversations yet.</Text>
          ) : (
            sessions.map((s) => (
              <Pressable
                key={s.session_id}
                onPress={() => openSession(s.session_id)}
                onLongPress={() => deleteSession(s.session_id)}
                delayLongPress={400}
                style={[styles.sessionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <View style={[styles.historyIcon, { backgroundColor: theme.surfaceElevated }]}>
                  <MaterialCommunityIcons name="leaf" size={20} color={theme.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.sessionPreview, { color: theme.ink }]} numberOfLines={2}>{s.preview}</Text>
                  <Text style={[styles.sessionMeta, { color: theme.muted }]}>{s.count} messages · {new Date(s.updated_at).toLocaleDateString()}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.muted} />
              </Pressable>
            ))
          )}
        </ScrollView>

        <TabBar active={screen} onChange={setScreen} theme={theme} />
      </SafeAreaView>
    );
  }

  // ── MORE ──
  const moreRows = [
    { icon: 'brain-outline', title: 'GAIA Memory', subtitle: 'Manage what GAIA remembers', action: () => setShowMemory(true) },
    { icon: 'language-outline', title: 'Language', subtitle: 'Choose your preferred language', action: () => setShowLanguages(true) },
    { icon: theme.mode === 'dark' ? 'sunny-outline' : 'moon-outline', title: 'Appearance', subtitle: theme.mode === 'dark' ? 'Currently Dark Mode' : 'Currently Light Mode', action: () => setThemeMode(themeMode === 'dark' ? 'light' : 'dark') },
    { icon: 'person-outline', title: 'Farmer profile', subtitle: 'Your farming details', action: () => {} },
    { icon: 'help-circle-outline', title: 'Help & support', subtitle: 'Get assistance', action: () => {} },
  ];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.bg }]}>
      <StatusBar barStyle={theme.mode === 'dark' ? 'light-content' : 'dark-content'} />
      <View style={[styles.header, { backgroundColor: theme.bg }]}>
        <Pressable onPress={() => setScreen('home')} style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Ionicons name="arrow-back" size={20} color={theme.ink} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.ink }]}>More</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={[styles.profileCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
          <View style={[styles.profileAvatar, { backgroundColor: theme.surface }]}>
            <Ionicons name="person" size={26} color={theme.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.profileName, { color: theme.accent }]}>{user?.email?.split('@')[0] || 'Your GAIA account'}</Text>
            <Text style={[styles.profileSub, { color: theme.muted }]}>Personalise your farm intelligence</Text>
          </View>
          <Ionicons name="chevron-forward" size={19} color={theme.muted} />
        </View>

        <View style={[styles.settingsCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {moreRows.map((row, i) => (
            <Pressable
              key={row.title}
              style={[styles.settingsRow, { borderBottomColor: theme.border }, i === moreRows.length - 1 && { borderBottomWidth: 0 }]}
              onPress={row.action}
            >
              <View style={[styles.settingsIcon, { backgroundColor: theme.surfaceElevated }]}>
                <Ionicons name={row.icon as any} size={20} color={theme.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.settingsTitle, { color: theme.ink }]}>{row.title}</Text>
                <Text style={[styles.settingsSub, { color: theme.muted }]}>{row.subtitle}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.muted} />
            </Pressable>
          ))}
        </View>

        <Text style={[styles.versionTxt, { color: theme.muted }]}>GAIA Agronomist · Version 1.0.0</Text>
      </ScrollView>

      <TabBar active={screen} onChange={setScreen} theme={theme} />

      {/* Memory modal */}
      <Modal visible={showMemory} transparent animationType="slide" onRequestClose={() => setShowMemory(false)}>
        <View style={[styles.modalShade, { backgroundColor: theme.modalBackdrop }]}>
          <View style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.sheetTitle, { color: theme.ink }]}>GAIA Memory</Text>
              <Pressable onPress={() => setShowMemory(false)} style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Ionicons name="close" size={18} color={theme.ink} />
              </Pressable>
            </View>
            <Text style={[styles.sheetSub, { color: theme.muted }]}>Information GAIA may use to make future answers more relevant.</Text>
            <View style={[styles.memoryNotice, { backgroundColor: theme.warningBg }]}>
              <Ionicons name="bulb-outline" size={22} color="#C28B12" />
              <Text style={[styles.memoryNoticeTxt, { color: theme.warningText }]}>You control what is saved. Review these details and remove anything that is no longer accurate.</Text>
            </View>
            {Object.entries(memory).length === 0 ? (
              <Text style={[styles.emptyTxt, { color: theme.muted, padding: 20 }]}>Nothing saved yet. Tell GAIA about yourself in a chat.</Text>
            ) : (
              Object.entries(memory).map(([k, v]) => (
                <View key={k} style={[styles.memoryFact, { borderBottomColor: theme.border }]}>
                  <Ionicons name="leaf-outline" size={18} color={theme.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.memoryKey, { color: theme.accent }]}>{k}</Text>
                    <Text style={[styles.memoryVal, { color: theme.ink }]}>{v}</Text>
                  </View>
                </View>
              ))
            )}
            <Pressable style={[styles.doneBtn, { backgroundColor: theme.accentDeep }]} onPress={() => setShowMemory(false)}>
              <Text style={styles.doneBtnTxt}>Done</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Language modal */}
      <Modal visible={showLanguages} transparent animationType="slide" onRequestClose={() => setShowLanguages(false)}>
        <View style={[styles.modalShade, { backgroundColor: theme.modalBackdrop }]}>
          <View style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <Text style={[styles.sheetTitle, { color: theme.ink }]}>Select Language</Text>
            <Text style={[styles.sheetSub, { color: theme.muted }]}>Choose the language GAIA should use with you.</Text>
            {LANGUAGES.map((L: any) => (
              <Pressable
                key={L.code}
                style={[styles.langRow, { borderBottomColor: theme.border }]}
                onPress={() => { setVoiceLang(L.code); setShowLanguages(false); }}
              >
                <Text style={[styles.langRowTxt, { color: theme.ink }]}>{L.label}</Text>
                <Ionicons name={voiceLang === L.code ? 'radio-button-on' : 'radio-button-off'} size={20} color={voiceLang === L.code ? theme.accent : theme.muted} />
              </Pressable>
            ))}
            <Pressable style={[styles.doneBtn, { backgroundColor: theme.accentDeep }]} onPress={() => setShowLanguages(false)}>
              <Text style={styles.doneBtnTxt}>Save language</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ═════════════════════════════════════════════════════════════════
//  STYLES
// ═════════════════════════════════════════════════════════════════
const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { height: 62, paddingHorizontal: 17, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerTitle: { fontSize: 17, fontWeight: '800', flex: 1, textAlign: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  brandMark: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontSize: 20, fontWeight: '900', letterSpacing: 1.2 },
  brandSub: { fontSize: 11, fontWeight: '600', marginTop: -2 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  onlineLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingBottom: 8 },
  onlineDot: { width: 8, height: 8, borderRadius: 4 },
  onlineTxt: { fontSize: 12, fontWeight: '700' },
  emptyTxt: { fontSize: 13, fontStyle: 'italic' },

  // home
  heroCard: { marginHorizontal: 17, marginTop: 8, minHeight: 220, borderRadius: 24, padding: 20, overflow: 'hidden', flexDirection: 'row', borderWidth: 1 },
  heroGlow: { position: 'absolute', width: 220, height: 220, borderRadius: 110, right: -70, top: -65, opacity: 0.16 },
  heroOnline: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 20, paddingHorizontal: 11, paddingVertical: 5 },
  heroOnlineTxt: { fontSize: 11, fontWeight: '700' },
  heroTitle: { fontSize: 24, fontWeight: '900', lineHeight: 29, marginTop: 14 },
  heroSub: { fontSize: 12, marginTop: 6 },
  heroBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', borderRadius: 22, paddingHorizontal: 14, paddingVertical: 10, marginTop: 16 },
  heroBtnTxt: { fontSize: 12, fontWeight: '800' },
  heroPlant: { width: 90, alignItems: 'center', justifyContent: 'center' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 20, marginTop: 22, marginBottom: 12 },
  sectionTitleNoMargin: { fontSize: 16, fontWeight: '800' },
  sectionTitle: { fontSize: 16, fontWeight: '800', marginHorizontal: 20, marginTop: 20, marginBottom: 12 },
  seeAll: { fontSize: 12, fontWeight: '700' },
  suggestionGrid: { flexDirection: 'row', paddingHorizontal: 14, gap: 8 },
  suggestionCard: { flex: 1, minHeight: 102, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, paddingHorizontal: 4 },
  suggestionTxt: { fontSize: 11, fontWeight: '700', textAlign: 'center', lineHeight: 14 },
  voicePromo: { marginHorizontal: 17, marginTop: 18, padding: 15, borderRadius: 19, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1 },
  voicePromoIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  voicePromoT: { fontSize: 14, fontWeight: '800' },
  voicePromoS: { fontSize: 11, lineHeight: 16, marginTop: 2 },
  askCard: { marginHorizontal: 17, borderRadius: 17, padding: 12, flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  askPlaceholder: { flex: 1, fontSize: 12 },
  askArrow: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },

  // tab bar
  tabBar: { height: 74, flexDirection: 'row', borderTopWidth: 1, paddingBottom: Platform.OS === 'ios' ? 6 : 2 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  tabLbl: { fontSize: 10, fontWeight: '600' },
  tabInd: { position: 'absolute', bottom: 0, width: 34, height: 3, borderRadius: 2 },

  // chat
  chatIntro: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 18 },
  chatIntroTitle: { fontSize: 28, fontWeight: '900', lineHeight: 33 },
  chatIntroTxt: { fontSize: 13, marginTop: 6 },
  chatList: { paddingHorizontal: 15, paddingBottom: 12, flexGrow: 1 },
  msgRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14, gap: 8 },
  leaf: { width: 30, height: 30, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  bubble: { maxWidth: '85%', borderRadius: 18, padding: 13 },
  bubbleTxt: { fontSize: 14, lineHeight: 20 },
  bubbleTime: { fontSize: 9, marginTop: 7 },
  msgActions: { flexDirection: 'row', gap: 16, marginTop: 10, paddingTop: 8, borderTopWidth: 1 },
  composerWrap: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 7 },
  attachBtn: { width: 39, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  composerInput: { flex: 1, minHeight: 42, maxHeight: 96, borderRadius: 21, paddingHorizontal: 15, paddingVertical: 10, fontSize: 13, borderWidth: 1 },
  micBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  sendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  disclaimer: { textAlign: 'center', fontSize: 9, paddingBottom: 7 },

  // voice
  voiceScreen: { flex: 1 },
  voiceHeader: { minHeight: 56, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  voiceModePill: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 24, borderWidth: 1 },
  voiceModeTxt: { fontSize: 12, fontWeight: '800' },
  voiceBrand: { alignItems: 'center', marginTop: 2 },
  voiceBrandName: { fontSize: 28, fontWeight: '900', letterSpacing: 4 },
  voiceBrandSub: { fontSize: 12, marginTop: 1 },
  voiceMain: { alignItems: 'center', paddingHorizontal: 18, paddingTop: 12, paddingBottom: 12 },
  waveform: { height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 10 },
  waveBar: { width: 3, borderRadius: 3 },
  thinkingBox: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, borderWidth: 1, width: '100%' },
  thinkingTxt: { flex: 1, fontSize: 11, fontWeight: '600', lineHeight: 16 },
  transcriptStack: { width: '100%', marginTop: 12, gap: 8 },
  userTrans: { width: '86%', padding: 11, borderRadius: 16, borderWidth: 1 },
  gaiaTrans: { width: '100%', padding: 12, borderRadius: 17, borderWidth: 1 },
  gaiaTransHead: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 6 },
  transLeaf: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  transLbl: { fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  transTxt: { fontSize: 12, lineHeight: 17 },
  speakBadge: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 16 },
  speakBadgeTxt: { fontSize: 9, fontWeight: '700' },
  languagePill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  languagePillTxt: { fontSize: 11, fontWeight: '700' },
  voiceUtilityRow: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 10, paddingVertical: 6, gap: 6 },
  voiceUtility: { flex: 1, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 18, borderWidth: 1 },
  voiceUtilityTxt: { fontSize: 9, fontWeight: '700' },
  voiceBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 24, paddingTop: 6, paddingBottom: 2 },
  sideVoice: { width: 70, alignItems: 'center', justifyContent: 'center', gap: 4 },
  sideVoiceLbl: { fontSize: 10, fontWeight: '600' },
  voiceCoreBtn: { width: 88, height: 88, borderRadius: 44, borderWidth: 2, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  voiceCoreInner: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  voiceFooter: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 22, borderWidth: 1 },
  voiceFooterTxt: { fontSize: 10, fontWeight: '600' },
  switchTxt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 4, marginBottom: 8, padding: 4 },
  switchTxtLbl: { fontSize: 10, fontWeight: '600' },

  // history
  sessionCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, marginHorizontal: 16, marginBottom: 10, borderWidth: 1 },
  historyIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  sessionPreview: { fontSize: 14, fontWeight: '600' },
  sessionMeta: { fontSize: 11, marginTop: 6 },

  // more
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, marginHorizontal: 16, marginBottom: 12, borderRadius: 16, borderWidth: 1 },
  profileAvatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  profileName: { fontSize: 16, fontWeight: '800' },
  profileSub: { fontSize: 11, marginTop: 4 },
  settingsCard: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  settingsRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 1 },
  settingsIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  settingsTitle: { fontSize: 14, fontWeight: '700' },
  settingsSub: { fontSize: 11, marginTop: 2 },
  versionTxt: { textAlign: 'center', fontSize: 10, marginTop: 20 },

  // modals
  modalShade: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 22, paddingTop: 12, paddingBottom: 28, borderWidth: 1 },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  sheetTitle: { fontSize: 22, fontWeight: '900' },
  sheetSub: { fontSize: 12, marginTop: 4, marginBottom: 16 },
  memoryNotice: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, marginBottom: 12 },
  memoryNoticeTxt: { flex: 1, fontSize: 11, lineHeight: 15 },
  memoryFact: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1 },
  memoryKey: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  memoryVal: { fontSize: 13, marginTop: 4 },
  langRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1 },
  langRowTxt: { fontSize: 14, fontWeight: '600' },
  doneBtn: { marginTop: 20, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  doneBtnTxt: { color: '#fff', fontSize: 14, fontWeight: '900', letterSpacing: 1 },
});

function VoiceWrapped() {
  return (
    <VoiceErrorBoundary>
      <Voice />
    </VoiceErrorBoundary>
  );
}

export default VoiceWrapped;
