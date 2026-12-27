import { useCallback, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, RefreshControl, Image,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { spacing, radius } from 'src/theme';
import { GaiaThemeMode, GaiaPalette, GAIA_PALETTES } from 'src/theme/gaiaTheme';
import { useGaiaMode, useGaiaPalette, useGaiaToggle, useGaiaThemeStore } from 'src/store/gaiaTheme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

type ChatKind = 'direct' | 'group' | 'channel';

interface ChatThread {
  id: string;
  otherUserId?: string;
  roomId?: string;
  kind: ChatKind;
  title: string;
  subtitle: string;
  lastMessage: string;
  timeLabel: string;
  unread: number;
  muted?: boolean;
  avatarUrl?: string | null;
  isDemo?: boolean;
}

const DEMO_THREADS: ChatThread[] = [
  { id: 'demo-group-1', roomId: 'demo-room-lagos', kind: 'group', title: 'Farmers Lagos Group', subtitle: '247 members • Agriculture Community', lastMessage: 'Great harvest this season! 🌾', timeLabel: '9:32 AM', unread: 243, isDemo: true },
  { id: 'demo-dm-1', otherUserId: 'demo-amina', kind: 'direct', title: 'Amina Yusuf', subtitle: 'Online', lastMessage: 'Thanks for the tips!', timeLabel: '8:47 AM', unread: 1, isDemo: true },
  { id: 'demo-group-2', roomId: 'demo-room-maize', kind: 'group', title: 'Maize Growers NG', subtitle: '118 members', lastMessage: "Let's plan our next harvest.", timeLabel: '7:50 AM', unread: 0, muted: true, isDemo: true },
  { id: 'demo-channel-1', roomId: 'demo-chan-gaia', kind: 'channel', title: 'GAIA Alerts & Weather', subtitle: 'Official broadcast', lastMessage: 'Rainfall advisory for Southwest & Enugu.', timeLabel: '6:20 AM', unread: 0, isDemo: true },
];

const FILTERS: { key: 'all' | ChatKind; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'direct', label: 'Direct' },
  { key: 'group', label: 'Groups' },
  { key: 'channel', label: 'Channels' },
];

export default function Chat() {
  const router = useRouter();
  const user = useAuth((s) => s.user);

  const mode = useGaiaMode();
  const palette = useGaiaPalette();
  const toggle = useGaiaToggle();
  // Hydrate persisted theme on first mount
  useGaiaThemeStore.getState().hydrate();
  const styles = useMemo(() => createChatStyles(palette), [palette]);

  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [filter, setFilter] = useState<'all' | ChatKind>('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) { setThreads(DEMO_THREADS); setBusy(false); setRefreshing(false); return; }
    setBusy(true);
    try {
      await supabase.from('user_profiles').upsert(
        { user_id: user.id, email: (user.email || '').toLowerCase() },
        { onConflict: 'user_id' },
      );
      const { data: friendships } = await supabase
        .from('friendships')
        .select('sender_id,receiver_id,status')
        .eq('status', 'accepted')
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`);

      const friendIds = (friendships || []).map((r: any) =>
        r.sender_id === user.id ? r.receiver_id : r.sender_id,
      );
      const built: ChatThread[] = [];

      if (friendIds.length > 0) {
        const { data: profiles } = await supabase
          .from('user_profiles')
          .select('user_id,email,first_name,last_name,avatar_url')
          .in('user_id', friendIds);
        for (const p of profiles || []) {
          const full = ((p.first_name || '') + ' ' + (p.last_name || '')).trim();
          built.push({
            id: `dm-${p.user_id}`, otherUserId: p.user_id, kind: 'direct',
            title: full || (p.email ? p.email.split('@')[0] : 'Farmer'),
            subtitle: p.email || 'Direct chat', lastMessage: 'Tap to start chatting',
            timeLabel: 'now', unread: 0, avatarUrl: p.avatar_url,
          });
        }
      }

      const { data: memberships } = await supabase.from('chat_members').select('room_id').eq('user_id', user.id);
      const roomIds = (memberships || []).map((m: any) => m.room_id);
      if (roomIds.length > 0) {
        const { data: rooms } = await supabase.from('chat_rooms').select('id,name,kind,avatar_url').in('id', roomIds);
        for (const r of rooms || []) {
          if (r.kind === 'dm') continue;
          const kind: ChatKind = r.kind === 'channel' ? 'channel' : 'group';
          built.push({
            id: `room-${r.id}`, roomId: r.id, kind,
            title: r.name || (kind === 'channel' ? 'Channel' : 'Group'),
            subtitle: kind === 'channel' ? 'Broadcast channel' : 'Group chat',
            lastMessage: 'Open conversation', timeLabel: 'now', unread: 0, avatarUrl: r.avatar_url,
          });
        }
      }
      setThreads(built.length > 0 ? built : DEMO_THREADS);
    } catch {
      setThreads(DEMO_THREADS);
    } finally {
      setBusy(false);
      setRefreshing(false);
    }
  }, [user]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const totalUnread = useMemo(() => threads.reduce((acc, t) => acc + (t.unread || 0), 0), [threads]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) =>
      (filter === 'all' || t.kind === filter) &&
      (!q || t.title.toLowerCase().includes(q) || t.lastMessage.toLowerCase().includes(q)),
    );
  }, [threads, filter, search]);

  const openThread = (t: ChatThread) => {
    if (t.isDemo) {
      router.push({ pathname: '/chat-room', params: { demo: '1', name: t.title, group: t.kind === 'direct' ? '0' : '1', room: t.roomId || t.id } } as any);
      return;
    }
    if (t.kind === 'direct' && t.otherUserId) router.push(`/chat-room?uid=${t.otherUserId}` as any);
    else if (t.roomId) router.push(`/chat-room?room=${t.roomId}&group=1` as any);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <View style={styles.logoBadge}><Text style={styles.logoGlyph}>🌿</Text></View>
            <View>
              <Text style={styles.brandTitle}>GAIA</Text>
              <Text style={styles.brandTag}>Farm Smarter. Chat Better.</Text>
            </View>
          </View>
          <View style={styles.actions}>
            <Pressable onPress={toggle} style={styles.pillBtn}>
              <Text style={styles.pillBtnText}>{mode === 'dark' ? '☀ Light' : '🌙 Dark'}</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/friend-requests' as any)} style={styles.iconBtn}>
              <Text style={styles.iconBtnText}>🔔</Text>
              {totalUnread > 0 && <View style={styles.bellBadge}><Text style={styles.bellBadgeText}>{totalUnread > 99 ? '99+' : totalUnread}</Text></View>}
            </Pressable>
            <Pressable onPress={() => router.push('/add-friend' as any)} style={styles.plusBtn}>
              <Text style={styles.plusBtnText}>+</Text>
            </Pressable>
          </View>
        </View>
        <View style={styles.searchBox}>
          <Text>🔍</Text>
          <TextInput value={search} onChangeText={setSearch} placeholder="Search chats..." placeholderTextColor={palette.textDim} style={styles.searchInput} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {FILTERS.map((f) => {
            const active = filter === f.key;
            const count = f.key === 'all' ? totalUnread : threads.filter((t) => t.kind === f.key).reduce((s, t) => s + t.unread, 0);
            return (
              <Pressable key={f.key} onPress={() => setFilter(f.key)} style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
                {count > 0 && <View style={[styles.chipCount, active && styles.chipCountActive]}><Text style={[styles.chipCountText, active && styles.chipCountTextActive]}>{count}</Text></View>}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {busy ? (
        <View style={styles.center}><ActivityIndicator color={palette.green} /><Text style={styles.muted}>Loading chats…</Text></View>
      ) : (
        <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={palette.green} />}>
          {visible.map((t) => (
            <Pressable key={t.id} onPress={() => openThread(t)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}>
              {t.avatarUrl ? <Image source={{ uri: t.avatarUrl }} style={styles.avatar} /> : (
                <View style={styles.avatarFallback}><Text style={styles.avatarInitial}>{t.title.charAt(0).toUpperCase()}</Text></View>
              )}
              <View style={styles.rowMain}>
                <View style={styles.rowTop}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{t.title}</Text>
                  <Text style={[styles.rowTime, t.unread > 0 && styles.rowTimeUnread]}>{t.timeLabel}</Text>
                </View>
                <View style={styles.rowBottom}>
                  <Text style={styles.rowMsg} numberOfLines={1}>{t.lastMessage}</Text>
                  <View style={styles.badges}>
                    {t.muted && <Text style={styles.mutedIcon}>🔕</Text>}
                    {t.unread > 0 && <View style={styles.unreadPill}><Text style={styles.unreadText}>{t.unread}</Text></View>}
                  </View>
                </View>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const createChatStyles = (p: GaiaPalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg },
  header: { paddingTop: 54, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: p.surface, borderBottomWidth: 1, borderBottomColor: p.border },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logoBadge: { width: 42, height: 42, borderRadius: 14, backgroundColor: p.greenSoft, borderWidth: 1, borderColor: p.borderHi, alignItems: 'center', justifyContent: 'center' },
  logoGlyph: { fontSize: 22 },
  brandTitle: { fontSize: 22, fontWeight: '900', color: p.text, letterSpacing: -0.5 },
  brandTag: { fontSize: 11, color: p.textMuted, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pillBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.md, backgroundColor: p.surfaceAlt, borderWidth: 1, borderColor: p.border },
  pillBtnText: { fontSize: 12, fontWeight: '700', color: p.text },
  iconBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: p.surfaceAlt, borderWidth: 1, borderColor: p.border, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  iconBtnText: { fontSize: 16 },
  bellBadge: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: p.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  bellBadgeText: { color: '#FFF', fontSize: 10, fontWeight: '800' },
  plusBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: p.green, alignItems: 'center', justifyContent: 'center' },
  plusBtnText: { color: '#FFF', fontSize: 22, fontWeight: '800', lineHeight: 24 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: p.surfaceAlt, borderRadius: radius.md, borderWidth: 1, borderColor: p.border, paddingHorizontal: 12, marginBottom: spacing.sm },
  searchInput: { flex: 1, paddingVertical: 10, color: p.text, fontSize: 14 },
  chipsRow: { gap: 8, paddingVertical: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: p.surfaceAlt, borderWidth: 1, borderColor: p.border },
  chipActive: { backgroundColor: p.green, borderColor: p.green },
  chipText: { fontSize: 12, fontWeight: '700', color: p.textMuted },
  chipTextActive: { color: '#FFF' },
  chipCount: { backgroundColor: p.surface, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  chipCountActive: { backgroundColor: 'rgba(255,255,255,0.25)' },
  chipCountText: { fontSize: 10, fontWeight: '800', color: p.green },
  chipCountTextActive: { color: '#FFF' },
  list: { padding: spacing.md, gap: 8, paddingBottom: 100 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.lg, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  avatar: { width: 52, height: 52, borderRadius: 26 },
  avatarFallback: { width: 52, height: 52, borderRadius: 26, backgroundColor: p.greenSoft, borderWidth: 1, borderColor: p.borderHi, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 20, fontWeight: '900', color: p.green },
  rowMain: { flex: 1 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowTitle: { fontSize: 15, fontWeight: '800', color: p.text, flex: 1, marginRight: 8 },
  rowTime: { fontSize: 11, color: p.textDim, fontWeight: '600' },
  rowTimeUnread: { color: p.green, fontWeight: '800' },
  rowBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  rowMsg: { fontSize: 13, color: p.textMuted, flex: 1, marginRight: 8 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mutedIcon: { fontSize: 12 },
  unreadPill: { backgroundColor: p.green, borderRadius: 999, minWidth: 22, height: 22, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  unreadText: { color: '#FFF', fontSize: 11, fontWeight: '900' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  muted: { color: p.textMuted, fontSize: 13 },
});
