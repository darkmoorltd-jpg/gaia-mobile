import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert,
  Modal, TextInput, Image, RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';
import { INPUT_CATEGORIES } from 'src/data/input_categories';

export default function ProviderProducts() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  const [products, setProducts] = useState<any[]>([]);
  const [provider, setProvider] = useState<any>(null);
  const [busy, setBusy] = useState(true);
  const [ref, setRef] = useState(false);

  const [addModal, setAddModal] = useState(false);
  const [editModal, setEditModal] = useState<any>(null);
  const [acting, setActing] = useState(false);

  const [form, setForm] = useState({
    title: '', description: '', category: '', price: '', unit: 'kg', quantity: '', images: [] as string[],
  });

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    const [{ data: prov }, { data: prods }, { data: prodJson }] = await Promise.all([
      supabase.from('input_providers').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.rpc('input_provider_list_products'),
      supabase.rpc('input_provider_list_products'),
    ]);
    setProvider(prov);
    setProducts(Array.isArray(prodJson) ? prodJson : []);
    setBusy(false);
    setRef(false);
  }, [user]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const tierCap = provider ? (provider.tier_id === 'starter' ? 5 : provider.tier_id === 'growth' ? 20 : -1) : 0;
  const capLabel = tierCap < 0 ? 'Unlimited' : String(tierCap);

  const pickImages = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: 5,
      quality: 0.6,
    });
    if (!r.canceled) setForm(f => ({ ...f, images: r.assets.map(a => a.uri) }));
  };

  const uploadImage = async (uri: string): Promise<string | null> => {
    try {
      const resp = await fetch(uri);
      const blob = await resp.blob();
      if (blob.size > 4 * 1024 * 1024) return null;
      const path = `${user!.id}/${Date.now()}_${Math.random().toString(36).slice(2,8)}.jpg`;
      const { error } = await supabase.storage.from('input-product-media').upload(path, blob, { contentType: 'image/jpeg' });
      if (error) return null;
      return path;
    } catch { return null; }
  };

  const submitAdd = async () => {
    if (!form.title.trim() || !form.category || !form.price) {
      Alert.alert('Missing', 'Title, category, and price required.');
      return;
    }
    setActing(true);
    try {
      const imagePaths: string[] = [];
      for (const uri of form.images) {
        if (uri.startsWith('http')) { imagePaths.push(uri); continue; }
        const up = await uploadImage(uri);
        if (up) imagePaths.push(up);
      }
      const { data, error } = await supabase.rpc('input_provider_add_product', {
        p_title: form.title.trim(),
        p_description: form.description.trim(),
        p_category: form.category,
        p_price: parseFloat(form.price),
        p_unit: form.unit,
        p_quantity: parseFloat(form.quantity) || 0,
        p_images: imagePaths,
      });
      if (error) throw error;
      if (!data?.ok) throw new Error('add failed');
      setAddModal(false);
      setForm({ title: '', description: '', category: '', price: '', unit: 'kg', quantity: '', images: [] });
      Alert.alert('Submitted', 'Product is pending admin approval.');
      await load();
    } catch (e: any) { Alert.alert('Failed', e.message); }
    finally { setActing(false); }
  };

  const submitEdit = async () => {
    if (!editModal) return;
    setActing(true);
    try {
      const imagePaths: string[] = [];
      for (const uri of form.images) {
        if (uri.startsWith('http')) { imagePaths.push(uri); continue; }
        const up = await uploadImage(uri);
        if (up) imagePaths.push(up);
      }
      const { error } = await supabase.rpc('input_provider_update_product', {
        p_product_id: editModal.id,
        p_title: form.title.trim(),
        p_description: form.description.trim(),
        p_price: parseFloat(form.price),
        p_quantity: parseFloat(form.quantity) || 0,
        p_images: imagePaths,
      });
      if (error) throw error;
      setEditModal(null);
      Alert.alert('Updated', 'Product re-submitted for review.');
      await load();
    } catch (e: any) { Alert.alert('Failed', e.message); }
    finally { setActing(false); }
  };

  const confirmDelete = (p: any) => {
    Alert.alert('Delete product?', p.title, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: async () => {
        setActing(true);
        const { error } = await supabase.rpc('input_provider_delete_product', { p_product_id: p.id });
        setActing(false);
        if (error) { Alert.alert('Failed', error.message); return; }
        await load();
      }},
    ]);
  };

  const openAdd = () => {
    if (!provider) return Alert.alert('Not a provider');
    if (provider.status !== 'approved') return Alert.alert('Not approved');
    if (!provider.onboarding_fee_paid) return Alert.alert('Pay tier fee first');
    const activeCount = products.filter(p => p.approval_status !== 'rejected').length;
    if (tierCap >= 0 && activeCount >= tierCap) {
      return Alert.alert('Tier cap', `You've reached ${tierCap} products on ${provider.tier_id}. Upgrade to add more.`);
    }
    setForm({ title: '', description: '', category: provider.categories?.[0] || '', price: '', unit: 'kg', quantity: '', images: [] });
    setAddModal(true);
  };

  const openEdit = (p: any) => {
    setEditModal(p);
    setForm({
      title: p.title || '', description: p.description || '',
      category: p.category || '', price: String(p.price || ''), unit: p.unit || 'kg',
      quantity: String(p.quantity || p.stock_quantity || ''), images: p.images || [],
    });
  };

  if (busy && !provider) return <View style={styles.center}><ActivityIndicator color="#b388ff" /></View>;
  if (!provider) return <View style={styles.center}><Text style={styles.emptyTxt}>Not a provider</Text></View>;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={ref} onRefresh={() => { setRef(true); load(); }} tintColor="#b388ff" />}
      >
        <Text style={styles.title}>My Products</Text>
        <Text style={styles.sub}>{products.length} of {capLabel} on {provider.tier_id} tier</Text>

        <Pressable onPress={openAdd} style={styles.addBtn}>
          <Text style={styles.addBtnTxt}>+ ADD PRODUCT</Text>
        </Pressable>

        {products.length === 0 ? (
          <Text style={styles.emptyTxt}>No products yet.</Text>
        ) : null}

        {products.map(p => {
          const statusColor =
            p.approval_status === 'approved' ? '#00ff88' :
            p.approval_status === 'rejected' ? '#ff3b5c' : '#ffb300';
          return (
            <View key={p.id} style={styles.card}>
              {(p.images && p.images[0]) ? (
                <Image source={{ uri: p.images[0] }} style={styles.thumb} />
              ) : (
                <View style={styles.thumbFallback}><Text>📦</Text></View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={2}>{p.title}</Text>
                <Text style={styles.meta}>₦{Number(p.price).toLocaleString()} / {p.unit}</Text>
                <Text style={styles.meta}>{Number(p.stock_quantity || 0).toFixed(0)} in stock</Text>
                <View style={[styles.chip, { borderColor: statusColor, alignSelf: 'flex-start', marginTop: 6 }]}>
                  <Text style={[styles.chipTxt, { color: statusColor }]}>
                    {String(p.approval_status || 'pending').toUpperCase()}
                  </Text>
                </View>
              </View>
              <View style={{ gap: 6 }}>
                <Pressable onPress={() => openEdit(p)} style={styles.smallBtn}>
                  <Text style={styles.smallBtnTxt}>EDIT</Text>
                </Pressable>
                <Pressable onPress={() => confirmDelete(p)} style={[styles.smallBtn, { borderColor: '#ff3b5c' }]}>
                  <Text style={[styles.smallBtnTxt, { color: '#ff3b5c' }]}>DEL</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
        <View style={{ height: 80 }} />
      </ScrollView>

      {/* Add/Edit modal — reuse */}
      <Modal visible={addModal || !!editModal} animationType="slide" transparent onRequestClose={() => { setAddModal(false); setEditModal(null); }}>
        <View style={styles.modalBg}>
          <ScrollView style={styles.modalSheet}>
            <Pressable onPress={() => { setAddModal(false); setEditModal(null); }}>
              <Text style={styles.back}>CANCEL</Text>
            </Pressable>
            <Text style={styles.title}>{editModal ? 'Edit Product' : 'New Product'}</Text>

            <Text style={styles.label}>TITLE *</Text>
            <TextInput value={form.title} onChangeText={t => setForm(f => ({ ...f, title: t }))} style={styles.input} placeholderTextColor={palette.textDim} />

            <Text style={styles.label}>CATEGORY *</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {(provider.categories || []).map((c: string) => {
                const cat = INPUT_CATEGORIES.find(x => x.key === c);
                return (
                  <Pressable key={c} onPress={() => setForm(f => ({ ...f, category: c }))}
                    style={[styles.chip2, form.category === c && styles.chip2On]}>
                    <Text style={[styles.chip2Txt, form.category === c && styles.chip2TxtOn]}>
                      {cat ? cat.emoji + ' ' + cat.label : c}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>PRICE (₦) *</Text>
            <TextInput value={form.price} onChangeText={t => setForm(f => ({ ...f, price: t }))} keyboardType="numeric" style={styles.input} placeholderTextColor={palette.textDim} />

            <Text style={styles.label}>UNIT *</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
              {['kg','bag','litre','unit','tonne'].map(u => (
                <Pressable key={u} onPress={() => setForm(f => ({ ...f, unit: u }))}
                  style={[styles.chip2, form.unit === u && styles.chip2On]}>
                  <Text style={[styles.chip2Txt, form.unit === u && styles.chip2TxtOn]}>{u}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>QUANTITY IN STOCK *</Text>
            <TextInput value={form.quantity} onChangeText={t => setForm(f => ({ ...f, quantity: t }))} keyboardType="numeric" style={styles.input} placeholderTextColor={palette.textDim} />

            <Text style={styles.label}>DESCRIPTION</Text>
            <TextInput value={form.description} onChangeText={t => setForm(f => ({ ...f, description: t }))} multiline style={[styles.input, { minHeight: 60 }]} placeholderTextColor={palette.textDim} />

            <Text style={styles.label}>IMAGES (up to 5)</Text>
            <Pressable onPress={pickImages} style={styles.uploadBox}>
              <Text style={{ color: '#b388ff', fontWeight: '800' }}>
                {form.images.length > 0 ? `✓ ${form.images.length} image(s)` : '📸 PICK IMAGES'}
              </Text>
            </Pressable>

            <Pressable onPress={editModal ? submitEdit : submitAdd} disabled={acting}
              style={[styles.addBtn, acting && { opacity: 0.5 }]}>
              {acting ? <ActivityIndicator color="#000" /> :
                <Text style={styles.addBtnTxt}>{editModal ? 'UPDATE PRODUCT' : 'CREATE PRODUCT'}</Text>}
            </Pressable>
            <View style={{ height: 40 }} />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 80 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 16 },
  addBtn: { backgroundColor: '#b388ff', padding: 16, borderRadius: 12, alignItems: 'center', marginBottom: 16 },
  addBtnTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  emptyTxt: { fontSize: 13, color: p.textMuted, textAlign: 'center', paddingVertical: 40, fontStyle: 'italic' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  thumb: { width: 70, height: 70, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.2)' },
  thumbFallback: { width: 70, height: 70, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 14, fontWeight: '800', color: p.text },
  meta: { fontSize: 11, color: p.textMuted, marginTop: 3 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: p.border },
  chipTxt: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  smallBtn: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: '#b388ff' },
  smallBtnTxt: { fontSize: 10, fontWeight: '900', color: '#b388ff', letterSpacing: 0.5 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: p.abyss, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '94%' },
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginTop: 14, marginBottom: 6 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 15 },
  chip2: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chip2On: { borderColor: '#b388ff', backgroundColor: 'rgba(179,136,255,0.12)' },
  chip2Txt: { fontSize: 11, fontWeight: '700', color: p.textDim },
  chip2TxtOn: { color: '#b388ff' },
  uploadBox: { padding: 16, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1.5, borderColor: '#b388ff', borderStyle: 'dashed', alignItems: 'center' },
});
