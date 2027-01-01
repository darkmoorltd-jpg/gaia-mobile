import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform,
  Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useTheme } from '../theme';
import { useAuth } from '../store/auth';
import { MarkdownOutput } from '../components/MarkdownOutput';
import {
  AssistantConversation, AssistantMessage, createAssistantConversation,
  getAssistantMessages, listAssistantConversations, streamAssistantMessage,
} from '../api/assistant';

const STORAGE_KEY = '@gaia:assistant-conversations:v2';

type Message = { id: string; role: 'user' | 'assistant'; content: string; createdAt: string; attachment?: string; status?: string; metadata?: Record<string, unknown> };
type Conversation = { id: string; title: string; updatedAt: string; messages: Message[] };

const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const mapConversation = (c: AssistantConversation): Conversation => ({
  id: c.id, title: c.title || 'New chat', updatedAt: c.updated_at, messages: [],
});
const mapMessage = (m: AssistantMessage): Message => ({
  id: m.id, role: m.role === 'user' ? 'user' : 'assistant',
  content: m.content, createdAt: m.created_at, status: m.status, metadata: m.metadata,
});

export default function UnifiedAssistantScreen() {
  const palette = useTheme((s) => s.palette);
  const mode = useTheme((s) => s.mode);
  const setMode = useTheme((s) => s.setMode);
  const toggle = () => setMode(mode === 'dark' ? 'light' : 'dark');
  const styles = useMemo(() => createStyles(palette), [palette]);
  const user = useAuth((s: any) => s.user);
  const router = useRouter();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState('');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [ready, setReady] = useState(false);
  const [attachment, setAttachment] = useState<{ name: string; uri: string; mimeType?: string } | null>(null);

  const active = conversations.find(c => c.id === activeId) || null;

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        let cloud = await listAssistantConversations();
        if (!cloud.length) cloud = [await createAssistantConversation()];
        const initial = cloud.map(mapConversation);
        const messages = await getAssistantMessages(initial[0].id);
        initial[0].messages = messages.map(mapMessage);
        if (mounted) { setConversations(initial); setActiveId(initial[0].id); }
      } catch (error: any) {
        // Keep a local read-only cache available during an outage. Sending still
        // requires the authenticated cloud service; it never silently writes local-only.
        try {
          const raw = await AsyncStorage.getItem(STORAGE_KEY);
          const saved: Conversation[] = raw ? JSON.parse(raw) : [];
          if (mounted && saved.length) { setConversations(saved); setActiveId(saved[0].id); }
        } catch {}
        if (mounted && !conversations.length) {
          Alert.alert('GAIA is offline', error?.message || 'Cloud conversations could not be loaded.');
        }
      } finally { if (mounted) setReady(true); }
    })();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (ready && conversations.length) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(conversations)).catch(() => {});
  }, [conversations, ready]);

  const patchConversation = useCallback((conversationId: string, fn: (c: Conversation) => Conversation) => {
    setConversations(prev => prev.map(c => c.id === conversationId ? fn(c) : c));
  }, []);

  const startNew = async () => {
    if (busy) return;
    try {
      const cloud = await createAssistantConversation();
      const c = mapConversation(cloud);
      setConversations(prev => [c, ...prev]);
      setActiveId(c.id);
      setInput('');
      setAttachment(null);
      setDrawer(false);
    } catch (error: any) {
      Alert.alert('Could not start a new chat', error?.message || 'Check your connection and try again.');
    }
  };

  const selectConversation = async (conversationId: string) => {
    setActiveId(conversationId);
    setDrawer(false);
    const current = conversations.find(c => c.id === conversationId);
    if (current?.messages.length) return;
    try {
      const messages = await getAssistantMessages(conversationId);
      patchConversation(conversationId, c => ({ ...c, messages: messages.map(mapMessage) }));
    } catch (error: any) {
      Alert.alert('Could not load conversation', error?.message || 'Try again.');
    }
  };

  const chooseDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      if (!result.canceled && result.assets?.[0]) setAttachment({ name: result.assets[0].name, uri: result.assets[0].uri, mimeType: result.assets[0].mimeType || undefined });
    } catch {}
  };

  const chooseImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return;
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
      if (!result.canceled && result.assets?.[0]) setAttachment({ name: 'Image attachment', uri: result.assets[0].uri, mimeType: result.assets[0].mimeType || 'image/jpeg' });
    } catch {}
  };

  const send = async () => {
    const text = input.trim();
    if ((!text && !attachment) || busy || !active) return;
    if (attachment) {
      Alert.alert('File analysis is not connected yet', 'GAIA has not uploaded this file. Remove the attachment and send your text, or wait for the file-ingestion milestone.');
      return;
    }
    const conversationId = active.id;
    const userMessage: Message = { id: makeId(), role: 'user', content: text, createdAt: new Date().toISOString() };
    const streamId = 'stream-' + makeId();
    patchConversation(conversationId, c => ({
      ...c, title: c.messages.length ? c.title : (text.slice(0, 72) || 'New chat'),
      updatedAt: userMessage.createdAt,
      messages: [...c.messages, userMessage, { id: streamId, role: 'assistant', content: '', createdAt: new Date().toISOString(), status: 'streaming' }],
    }));
    setInput('');
    setBusy(true);
    try {
      const result = await streamAssistantMessage(conversationId, text, token => {
        patchConversation(conversationId, c => ({
          ...c, messages: c.messages.map(m => m.id === streamId ? { ...m, content: m.content + token } : m),
        }));
      });
      patchConversation(conversationId, c => ({
        ...c, updatedAt: result.message.created_at,
        messages: c.messages.map(m => m.id === streamId ? mapMessage(result.message) : m),
      }));
      try {
        const cloud = await listAssistantConversations();
        const latest = cloud.find(c => c.id === conversationId);
        if (latest) patchConversation(conversationId, c => ({ ...c, title: latest.title, updatedAt: latest.updated_at }));
      } catch {}
    } catch (error: any) {
      patchConversation(conversationId, c => ({
        ...c, messages: c.messages.map(m => m.id === streamId
          ? { ...m, content: error?.message || 'GAIA could not complete this request. Please try again.', status: 'failed' }
          : m),
      }));
    } finally { setBusy(false); }
  };

  const openSpecialist = (route: string) => { setDrawer(false); router.push(route as any); };

  if (!ready) return <SafeAreaView style={styles.loading}><ActivityIndicator color={palette.neon} /></SafeAreaView>;

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={() => setDrawer(true)} style={styles.headerButton}><Text style={styles.headerIcon}>☰</Text></Pressable>
        <Pressable onPress={() => setDrawer(true)} style={styles.brandRow}><Text style={styles.brand}>GAIA</Text><Text style={styles.chevron}>⌄</Text></Pressable>
        <Pressable onPress={toggle} style={styles.headerButton}><Text style={styles.headerIcon}>{mode === 'dark' ? '☼' : '☾'}</Text></Pressable>
      </View>

      {active?.messages.length ? (
        <FlatList
          style={styles.messages}
          contentContainerStyle={styles.messageContent}
          data={active.messages}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <View style={[styles.messageRow, item.role === 'user' && styles.userRow]}>
              {item.role === 'assistant' && <View style={styles.avatar}><Text style={styles.avatarText}>✳</Text></View>}
              <View style={[styles.messageBubble, item.role === 'user' && styles.userBubble]}>
                {item.attachment ? <Text style={styles.attachmentLabel}>▧  {item.attachment}</Text> : null}
                {item.role === 'assistant'
                  ? <MarkdownOutput content={item.content || (item.status === 'streaming' ? ' ' : '')} />
                  : <Text style={styles.userText}>{item.content}</Text>}
                {item.status === 'streaming' && !item.content ? <ActivityIndicator size="small" color={palette.neon} /> : null}
                {item.role === 'assistant' && item.metadata?.verification_status === 'not_verified'
                  ? <Text style={styles.verificationNote}>Unverified answer · check important information</Text> : null}
                {item.status === 'withheld'
                  ? <Text style={styles.verificationNote}>Withheld by GAIA safety and evidence checks</Text> : null}
              </View>
            </View>
          )}
        />
      ) : (
        <View style={styles.welcome}>
          <View style={styles.welcomeMark}><Text style={styles.markText}>✳</Text></View>
          <Text style={styles.welcomeTitle}>What can I help with?</Text>
          <Text style={styles.welcomeSubtitle}>Ask anything. Explore ideas, solve problems, or work through a task.</Text>
          <View style={styles.suggestions}>
            {['Explain a complex topic simply', 'Help me write or improve something', 'Analyse a document or image', 'Explore an agricultural question'].map((s, i) =>
              <Pressable key={s} onPress={() => setInput(s)} style={styles.suggestion}><Text style={styles.suggestionIcon}>{['✧','↗','▧','⌁'][i]}</Text><Text style={styles.suggestionText}>{s}</Text><Text style={styles.suggestionArrow}>›</Text></Pressable>
            )}
          </View>
        </View>
      )}

      {busy && <View style={styles.thinking}><ActivityIndicator size="small" color={palette.neon} /><Text style={styles.thinkingText}>GAIA is thinking</Text></View>}

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={8}>
        <View style={styles.composerWrap}>
          {attachment && <View style={styles.pendingAttachment}><Text style={styles.pendingText}>▧  {attachment.name}</Text><Pressable onPress={() => setAttachment(null)}><Text style={styles.removeAttachment}>×</Text></Pressable></View>}
          <View style={styles.composer}>
            <Pressable onPress={chooseDocument} style={styles.addButton}><Text style={styles.addText}>＋</Text></Pressable>
            <TextInput
              value={input} onChangeText={setInput} placeholder="Message GAIA" placeholderTextColor={palette.textDim}
              multiline maxLength={12000} style={styles.input} returnKeyType="default"
            />
            <Pressable onPress={chooseImage} style={styles.toolButton}><Text style={styles.toolText}>▧</Text></Pressable>
            <Pressable onPress={send} disabled={busy || (!input.trim() && !attachment)} style={[styles.sendButton, (busy || (!input.trim() && !attachment)) && styles.sendDisabled]}>
              <Text style={styles.sendText}>↑</Text>
            </Pressable>
          </View>
          <Text style={styles.disclaimer}>GAIA can make mistakes. Check important information.</Text>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={drawer} animationType="fade" transparent onRequestClose={() => setDrawer(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.scrim} onPress={() => setDrawer(false)} />
          <View style={styles.drawer}>
            <View style={styles.drawerTop}><Text style={styles.drawerBrand}>GAIA</Text><Pressable onPress={() => setDrawer(false)}><Text style={styles.close}>×</Text></Pressable></View>
            <Pressable style={styles.newChat} onPress={startNew}><Text style={styles.newChatText}>＋   New chat</Text></Pressable>
            <Text style={styles.sectionLabel}>YOUR WORKSPACE</Text>
            <Pressable style={styles.drawerItem} onPress={() => { setDrawer(false); }}><Text style={styles.drawerItemIcon}>⌕</Text><Text style={styles.drawerItemText}>Search chats</Text></Pressable>
            <Pressable style={styles.drawerItem} onPress={() => openSpecialist('/knowledge')}><Text style={styles.drawerItemIcon}>▤</Text><Text style={styles.drawerItemText}>Library</Text></Pressable>
            <Text style={styles.sectionLabel}>SPECIALIST INTELLIGENCE</Text>
            {[['Agriculture','/(tabs)/crops'],['Veterinary','/animalid'],['Aquaculture','/aquacultureid'],['Earth & satellite','/earth-intelligence'],['Climate','/early-warning']].map(([label, route]) =>
              <Pressable key={label} style={styles.drawerItem} onPress={() => openSpecialist(route as any)}><Text style={styles.drawerItemIcon}>✧</Text><Text style={styles.drawerItemText}>{label}</Text></Pressable>
            )}
            <Pressable style={styles.drawerItem} onPress={() => openSpecialist('/(tabs)/voice')}><Text style={styles.drawerItemIcon}>◖</Text><Text style={styles.drawerItemText}>Voice assistant</Text></Pressable>
            <Text style={styles.sectionLabel}>RECENT CHATS</Text>
            <ScrollView style={styles.history}>
              {conversations.slice().sort((a,b) => b.updatedAt.localeCompare(a.updatedAt)).map(c =>
                <Pressable key={c.id} onPress={() => selectConversation(c.id)} style={[styles.historyItem, c.id === activeId && styles.historyActive]}>
                  <Text numberOfLines={1} style={styles.historyText}>{c.title}</Text>
                </Pressable>
              )}
            </ScrollView>
            <Pressable style={styles.account} onPress={() => openSpecialist('/(tabs)/profile')}><View style={styles.accountAvatar}><Text style={styles.accountAvatarText}>{String(user?.email || 'G').slice(0,1).toUpperCase()}</Text></View><View style={{flex:1}}><Text style={styles.accountName}>{user?.user_metadata?.full_name || 'Your account'}</Text><Text style={styles.accountEmail}>{user?.email || 'GAIA account'}</Text></View><Text style={styles.accountMore}>•••</Text></Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  root:{flex:1,backgroundColor:p.obsidian}, loading:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:p.obsidian},
  header:{height:54,paddingHorizontal:14,flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:p.border},
  headerButton:{width:40,height:40,alignItems:'center',justifyContent:'center',borderRadius:20},headerIcon:{fontSize:23,color:p.text},
  brandRow:{flexDirection:'row',alignItems:'center',gap:6},brand:{fontSize:19,fontWeight:'800',letterSpacing:1,color:p.text},chevron:{fontSize:18,color:p.textMuted},
  welcome:{flex:1,justifyContent:'center',paddingHorizontal:22,paddingBottom:28},welcomeMark:{width:48,height:48,borderRadius:24,backgroundColor:p.surfaceHi,alignItems:'center',justifyContent:'center',marginBottom:22},
  markText:{fontSize:27,color:p.neon},welcomeTitle:{fontSize:29,fontWeight:'700',letterSpacing:-.8,color:p.text,marginBottom:9},welcomeSubtitle:{fontSize:15,lineHeight:22,color:p.textMuted,maxWidth:330,marginBottom:28},
  suggestions:{gap:9},suggestion:{minHeight:54,borderWidth:1,borderColor:p.border,borderRadius:15,paddingHorizontal:14,flexDirection:'row',alignItems:'center',gap:12,backgroundColor:p.surface},
  suggestionIcon:{fontSize:18,color:p.neon,width:22},suggestionText:{flex:1,fontSize:14,color:p.text},suggestionArrow:{fontSize:22,color:p.textDim},
  messages:{flex:1},messageContent:{paddingHorizontal:16,paddingTop:20,paddingBottom:24,gap:20},messageRow:{flexDirection:'row',alignItems:'flex-start',gap:10},userRow:{justifyContent:'flex-end'},
  avatar:{width:29,height:29,borderRadius:15,backgroundColor:p.surfaceHi,alignItems:'center',justifyContent:'center'},avatarText:{color:p.neon,fontSize:18},
  messageBubble:{maxWidth:'88%',paddingVertical:3,flexShrink:1},userBubble:{backgroundColor:p.surfaceHi,borderRadius:20,paddingHorizontal:15,paddingVertical:11},userText:{fontSize:15,lineHeight:23,color:p.text},
  attachmentLabel:{fontSize:12,color:p.neon,marginBottom:7},verificationNote:{fontSize:10,color:p.textDim,marginTop:7},thinking:{flexDirection:'row',alignItems:'center',gap:9,paddingHorizontal:20,paddingBottom:8},thinkingText:{fontSize:13,color:p.textMuted},
  composerWrap:{paddingHorizontal:12,paddingTop:8,paddingBottom:5},composer:{minHeight:54,maxHeight:150,borderWidth:1,borderColor:p.borderHi,borderRadius:27,backgroundColor:p.surfaceHi,flexDirection:'row',alignItems:'center',paddingHorizontal:7,gap:4},
  addButton:{width:36,height:38,alignItems:'center',justifyContent:'center'},addText:{fontSize:26,color:p.textMuted},input:{flex:1,maxHeight:116,minHeight:38,paddingTop:9,paddingBottom:8,fontSize:15,color:p.text},toolButton:{width:34,height:38,alignItems:'center',justifyContent:'center'},toolText:{fontSize:20,color:p.textMuted},
  sendButton:{width:38,height:38,borderRadius:20,backgroundColor:p.neon,alignItems:'center',justifyContent:'center'},sendDisabled:{opacity:.35},sendText:{fontSize:23,fontWeight:'800',color:p.obsidian,marginTop:-2},
  disclaimer:{textAlign:'center',fontSize:10,color:p.textDim,marginTop:8},pendingAttachment:{marginBottom:8,alignSelf:'flex-start',borderRadius:12,backgroundColor:p.surfaceHi,paddingVertical:8,paddingHorizontal:12,flexDirection:'row',gap:12,alignItems:'center'},pendingText:{fontSize:12,color:p.text},removeAttachment:{fontSize:19,color:p.textMuted},
  modalRoot:{flex:1,flexDirection:'row'},scrim:{...StyleSheet.absoluteFill,backgroundColor:'rgba(0,0,0,.55)'},drawer:{width:'84%',maxWidth:340,backgroundColor:p.abyss,paddingTop:Platform.OS==='ios'?12:28,paddingHorizontal:15,paddingBottom:8,borderRightWidth:1,borderColor:p.border},
  drawerTop:{height:48,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},drawerBrand:{fontSize:20,fontWeight:'900',letterSpacing:1.5,color:p.text},close:{fontSize:30,color:p.textMuted,paddingHorizontal:8},
  newChat:{height:48,borderWidth:1,borderColor:p.border,borderRadius:13,justifyContent:'center',paddingHorizontal:14,marginTop:9,marginBottom:22},newChatText:{fontSize:15,fontWeight:'600',color:p.text},
  sectionLabel:{fontSize:10,fontWeight:'800',letterSpacing:1.1,color:p.textDim,marginTop:12,marginBottom:8},drawerItem:{height:42,flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:9,borderRadius:9},drawerItemIcon:{fontSize:19,color:p.textMuted,width:20,textAlign:'center'},drawerItemText:{fontSize:14,color:p.text},
  history:{flex:1,marginTop:2},historyItem:{paddingVertical:11,paddingHorizontal:10,borderRadius:9},historyActive:{backgroundColor:p.surfaceHi},historyText:{fontSize:13,color:p.textMuted},
  account:{minHeight:62,borderTopWidth:1,borderTopColor:p.border,flexDirection:'row',alignItems:'center',gap:10,paddingTop:10},accountAvatar:{width:34,height:34,borderRadius:18,backgroundColor:p.surfaceHi,alignItems:'center',justifyContent:'center'},accountAvatarText:{fontWeight:'700',color:p.text},accountName:{fontSize:13,fontWeight:'700',color:p.text},accountEmail:{fontSize:11,color:p.textDim,marginTop:2},accountMore:{color:p.textMuted,fontSize:16,paddingHorizontal:8},
});
