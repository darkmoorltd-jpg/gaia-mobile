import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert,
  ActivityIndicator, Modal, RefreshControl, Image, StatusBar
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { WebView } from 'react-native-webview';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useTheme } from 'src/theme';
import { supabase } from 'src/api/supabase';
import { INPUT_CATEGORIES, categoryEmoji } from 'src/data/input_categories';

const PAYSTACK_PUBLIC = 'pk_live_3af5d245e74f86f0517d214b6872f4ac8236e057';
const TIERS = {
  starter: { name: 'Starter', price: 10000 },
  growth: { name: 'Growth', price: 30000 },
  enterprise: { name: 'Enterprise', price: 75000 },
};
const money = (n: any) => '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 0 });
const GREEN = '#36E982';
const PURPLE = '#B388FF';

export default function InputProviderDashboard() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [provider, setProvider] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [payRef, setPayRef] = useState<string | null>(null);
  const [showPin, setShowPin] = useState(false);
  const [pin, setPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState(INPUT_CATEGORIES[0]?.key || '');
  const [price, setPrice] = useState('');
  const [unit, setUnit] = useState('kg');
  const [stock, setStock] = useState('');
  const [desc, setDesc] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [video, setVideo] = useState<string | null>(null);
  const [application, setApplication] = useState('');

  const tierData = TIERS[(provider?.tier_id || 'starter') as keyof typeof TIERS] || TIERS.starter;

  const load = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true); else setBusy(true);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) { setProvider(null); return; }
      const { data: prov, error: provError } = await supabase
        .from('input_providers').select('*').eq('user_id', user.id).maybeSingle();
      if (provError) throw provError;
      setProvider(prov || null);
      if (prov) {
        const [p, o] = await Promise.all([
          supabase.rpc('input_my_products'),
          supabase.rpc('input_provider_orders'),
        ]);
        if (p.error) throw p.error;
        if (o.error) throw o.error;
        setProducts(Array.isArray(p.data) ? p.data : []);
        setOrders(Array.isArray(o.data) ? o.data : []);
      } else {
        setProducts([]); setOrders([]);
      }
    } catch (e: any) {
      Alert.alert('Could not load dashboard', e?.message || 'Please try again.');
    } finally {
      setBusy(false); setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const markShipped = (id: string, productName: string) => {
    Alert.alert('Mark as shipped?', `Buyer will be notified that "${productName}" is on the way.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'SHIP IT', onPress: async () => {
        const { error } = await supabase.rpc('input_mark_shipped', { p_order_id: id });
        if (error) Alert.alert('Failed', error.message);
        else { Alert.alert('Shipment updated', 'The order has been marked as shipped.'); load(); }
      }},
    ]);
  };

  const payWithWallet = () => { setPin(''); setShowPin(true); };

  const confirmPin = async () => {
    if (!/^\d{4}$/.test(pin)) { Alert.alert('Invalid PIN', 'Enter your 4-digit wallet PIN.'); return; }
    setPinBusy(true);
    try {
      const { error } = await supabase.rpc('input_pay_subscription_wallet_pin', {
        p_tier: provider.tier_id, p_amount: tierData.price, p_pin: pin,
      });
      if (error) throw error;
      setShowPin(false);
      Alert.alert('Payment submitted', 'Your subscription status is being refreshed.');
      load();
    } catch (e: any) {
      Alert.alert('Payment failed', e?.message?.includes('INVALID_PIN') ? 'Incorrect PIN.' : (e?.message || 'Please try again.'));
    } finally { setPinBusy(false); }
  };

  const startPayment = () => {
    if (!provider?.email) { Alert.alert('Missing account email', 'Contact support to update your provider profile.'); return; }
    const ref = 'GAIA_INPUT_' + Date.now().toString(36).toUpperCase();
    setPayRef(ref);
  };

  const onPayMsg = async (raw: string) => {
    try {
      const d = JSON.parse(raw);
      if (d.status === 'success' && d.reference) {
        const { error } = await supabase.rpc('input_verify_paystack_subscription', {
          p_provider_id: provider.id, p_tier_id: provider.tier_id, p_payment_ref: d.reference,
        });
        if (error) throw error;
        setPayRef(null); load();
      } else if (d.status === 'closed') setPayRef(null);
    } catch (e: any) {
      Alert.alert('Payment verification pending', e?.message || 'We could not verify this payment. Contact support if debited.');
      setPayRef(null);
    }
  };

  const uploadMedia = async (uri: string, folder: string, isVideo: boolean) => {
    try {
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' as any });
      const binary = globalThis.atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const ext = isVideo ? 'mp4' : 'jpg';
      const path = `${provider.user_id}/${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await supabase.storage.from('input-product-media').upload(path, bytes, {
        contentType: isVideo ? 'video/mp4' : 'image/jpeg', upsert: false,
      });
      if (error) throw error;
      return supabase.storage.from('input-product-media').getPublicUrl(path).data.publicUrl;
    } catch (e: any) {
      console.warn('Media upload failed', e?.message);
      return null;
    }
  };

  const pickMedia = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert('Permission required', 'Allow photo-library access to upload product media.'); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All, allowsMultipleSelection: true,
      selectionLimit: 21, quality: 0.75, videoMaxDuration: 60,
    });
    if (res.canceled) return;
    const nextImages = res.assets.filter(a => a.type !== 'video').map(a => a.uri).slice(0, 20);
    const nextVideo = res.assets.find(a => a.type === 'video')?.uri || null;
    setImages(prev => [...prev, ...nextImages].slice(0, 20));
    if (nextVideo) setVideo(nextVideo);
  };

  const resetForm = () => {
    setName(''); setCategory(INPUT_CATEGORIES[0]?.key || ''); setPrice('');
    setUnit('kg'); setStock(''); setDesc(''); setImages([]); setVideo(null); setApplication('');
  };

  const addProduct = async () => {
    const numericPrice = Number(price);
    const numericStock = Number(stock);
    if (!name.trim() || !price.trim() || !stock.trim() || !Number.isFinite(numericPrice) || numericPrice <= 0 ||
        !Number.isFinite(numericStock) || numericStock < 0 || !unit.trim()) {
      Alert.alert('Check product details', 'Enter a product name, valid price, unit and non-negative stock quantity.');
      return;
    }
    setAdding(true);
    try {
      const uploadedImages: string[] = [];
      for (const uri of images) {
        const url = await uploadMedia(uri, 'images', false);
        if (!url) throw new Error('An image failed to upload. Please retry or remove it.');
        uploadedImages.push(url);
      }
      let videoUrl: string | null = null;
      if (video) {
        videoUrl = await uploadMedia(video, 'videos', true);
        if (!videoUrl) throw new Error('Video upload failed. Please retry or remove the video.');
      }
      const { error } = await supabase.rpc('input_add_product', {
        p_name: name.trim(), p_category: category, p_price_ngn: numericPrice,
        p_unit: unit.trim(), p_quantity_available: numericStock,
        p_description: desc.trim() || null, p_images: uploadedImages,
        p_video_url: videoUrl, p_application: application.trim() || null,
      });
      if (error) throw error;
      setShowAdd(false); resetForm(); await load();
      Alert.alert('Product published', 'Your product is now in your catalogue.');
    } catch (e: any) {
      Alert.alert('Could not add product', e?.message || 'Please try again.');
    } finally { setAdding(false); }
  };

  if (busy) return <View style={styles.loading}><StatusBar barStyle="light-content" /><ActivityIndicator color={GREEN} size="large" /><Text style={styles.loadingText}>Loading your business...</Text></View>;

  if (!provider) return (
    <View style={styles.loading}>
      <Text style={styles.logo}>GAIA <Text style={{ color: GREEN }}>INPUT</Text></Text>
      <Text style={styles.noProvider}>No input-provider profile is linked to this account.</Text>
      <Pressable onPress={() => router.back()} style={styles.primaryButton}><Text style={styles.primaryButtonText}>GO BACK</Text></Pressable>
    </View>
  );

  const payHtml = payRef ? `
    <!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
    <body style="margin:0;background:#070B10;color:white;font-family:Arial">
    <script src="https://js.paystack.co/v1/inline.js"></script>
    <script>
      const handler = PaystackPop.setup({
        key: "${PAYSTACK_PUBLIC}", email: "${String(provider.email).replace(/"/g, '')}",
        amount: ${tierData.price * 100}, currency: "NGN", ref: "${payRef}",
        callback: function(r) { window.ReactNativeWebView.postMessage(JSON.stringify({status:"success",reference:r.reference})); },
        onClose: function() { window.ReactNativeWebView.postMessage(JSON.stringify({status:"closed"})); }
      });
      handler.openIframe();
    </script></body></html>` : '';

  if (!provider.onboarding_fee_paid) return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.paywall}>
        <Text style={styles.kicker}>GAIA INPUT PROVIDER</Text>
        <Text style={styles.pageTitle}>Launch your{'\n'}agri-input business.</Text>
        <Text style={styles.muted}>Your application has been approved. Choose your subscription payment method to activate your store.</Text>
        <View style={styles.planCard}>
          <View style={styles.planTop}><Text style={styles.planTag}>SELECTED PLAN</Text><Text style={styles.planBadge}>✦ {tierData.name.toUpperCase()}</Text></View>
          <Text style={styles.planPrice}>{money(tierData.price)}<Text style={styles.planPeriod}> / year</Text></Text>
          <View style={styles.divider} />
          <Text style={styles.benefit}>✓  Publish products to GAIA farmers</Text>
          <Text style={styles.benefit}>✓  Receive and manage buyer orders</Text>
          <Text style={styles.benefit}>✓  Build a verified supplier presence</Text>
          <Pressable onPress={startPayment} style={styles.primaryButton}><Text style={styles.primaryButtonText}>PAY WITH PAYSTACK  ↗</Text></Pressable>
          <Pressable onPress={payWithWallet} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>PAY WITH GAIA WALLET</Text></Pressable>
        </View>
        <Text style={styles.secureNote}>Payments are processed securely. Subscription activation requires server-side payment verification.</Text>
      </ScrollView>
      <Modal visible={!!payRef} animationType="slide" onRequestClose={() => setPayRef(null)}>
        <View style={{ flex: 1, backgroundColor: '#070B10' }}>
          <Pressable onPress={() => setPayRef(null)} style={{ padding: 18 }}><Text style={{ color: GREEN, fontWeight: '900' }}>CLOSE PAYMENT</Text></Pressable>
          {!!payRef && <WebView source={{ html: payHtml }} onMessage={e => onPayMsg(e.nativeEvent.data)} javaScriptEnabled domStorageEnabled originWhitelist={['https://*', 'about:blank']} style={{ flex: 1 }} />}
        </View>
      </Modal>
      <Modal visible={showPin} animationType="slide" transparent onRequestClose={() => setShowPin(false)}>
        <View style={styles.modalBackdrop}><View style={styles.pinSheet}>
          <Text style={styles.modalTitle}>Authorize wallet payment</Text><Text style={styles.muted}>Enter your 4-digit GAIA wallet PIN.</Text>
          <TextInput value={pin} onChangeText={setPin} secureTextEntry keyboardType="number-pad" maxLength={4} style={styles.input} placeholder="••••" placeholderTextColor="#718078" />
          <Pressable onPress={confirmPin} disabled={pinBusy} style={styles.primaryButton}>{pinBusy ? <ActivityIndicator color="#04130A" /> : <Text style={styles.primaryButtonText}>AUTHORIZE {money(tierData.price)}</Text>}</Pressable>
          <Pressable onPress={() => setShowPin(false)}><Text style={styles.cancelText}>Cancel</Text></Pressable>
        </View></View>
      </Modal>
    </View>
  );

  const totalSales = orders.reduce((sum, o) => sum + (o.payment_status === 'released' ? Number(o.total_ngn || 0) : 0), 0);
  const escrowCount = orders.filter(o => o.payment_status === 'held_in_escrow').length;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.dashboardScroll} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={GREEN} />}>
        <View style={styles.header}>
          <View><Text style={styles.kicker}>GAIA BUSINESS NETWORK</Text><Text style={styles.logo}>INPUT<Text style={{ color: GREEN }}> / PRO</Text></Text></View>
          <View style={styles.avatar}><Text style={styles.avatarText}>{String(provider.business_name || 'P').slice(0, 1).toUpperCase()}</Text></View>
        </View>
        <View style={styles.statusBanner}>
          <View style={styles.statusDot} /><View style={{ flex: 1 }}><Text style={styles.statusTitle}>Your store is active</Text><Text style={styles.statusSub}>Supplier account · {tierData.name} plan</Text></View>
          <Text style={styles.statusCheck}>✓</Text>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroGlow} />
          <Text style={styles.heroKicker}>YOUR BUSINESS AT A GLANCE</Text>
          <Text style={styles.businessName}>{provider.business_name}</Text>
          <Text style={styles.heroCaption}>Supplying the people who grow Nigeria.</Text>
          <View style={styles.heroFooter}><Text style={styles.heroTier}>✦ {tierData.name.toUpperCase()} PLAN</Text><Text style={styles.heroVerified}>✓ PROVIDER ACCOUNT</Text></View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}><Text style={styles.statIcon}>▦</Text><Text style={styles.statValue}>{products.length}</Text><Text style={styles.statLabel}>Products</Text></View>
          <View style={styles.statCard}><Text style={styles.statIcon}>↗</Text><Text style={styles.statValue}>{orders.length}</Text><Text style={styles.statLabel}>Orders</Text></View>
          <View style={styles.statCard}><Text style={[styles.statIcon, { color: PURPLE }]}>₦</Text><Text style={styles.statValue}>{money(totalSales)}</Text><Text style={styles.statLabel}>Released sales</Text></View>
        </View>

        <View style={styles.sectionHeader}><View><Text style={styles.kicker}>CATALOGUE</Text><Text style={styles.sectionTitle}>My products</Text></View>
          <Pressable onPress={() => setShowAdd(true)} style={styles.addButton}><Text style={styles.addButtonText}>＋ ADD PRODUCT</Text></Pressable>
        </View>
        {!products.length ? <View style={styles.emptyCard}><Text style={styles.emptyTitle}>Your catalogue starts here.</Text><Text style={styles.muted}>Add your first product and make it available to farmers.</Text><Pressable onPress={() => setShowAdd(true)}><Text style={styles.emptyLink}>＋ Create first listing</Text></Pressable></View> : null}
        <View style={styles.productList}>
          {products.map(p => (
            <View key={p.id} style={styles.productRow}>
              <View style={styles.productEmoji}><Text style={{ fontSize: 25 }}>{categoryEmoji(p.category)}</Text></View>
              <View style={{ flex: 1 }}><Text style={styles.productName} numberOfLines={1}>{p.name}</Text><Text style={styles.productMeta}>{money(p.price_ngn)} / {p.unit} · Stock {p.quantity_available}</Text></View>
              <View style={styles.activeBadge}><Text style={styles.activeBadgeText}>LISTED</Text></View>
            </View>
          ))}
        </View>

        <View style={styles.sectionHeader}><View><Text style={styles.kicker}>FULFILMENT</Text><Text style={styles.sectionTitle}>Buyer orders <Text style={{ color: PURPLE }}>({orders.length})</Text></Text></View><Text style={styles.escrowCount}>{escrowCount} IN ESCROW</Text></View>
        {!orders.length ? <View style={styles.emptyCard}><Text style={styles.emptyTitle}>No orders yet</Text><Text style={styles.muted}>New buyer orders will appear here.</Text></View> : null}
        {orders.map(o => {
          const released = o.payment_status === 'released';
          const held = o.payment_status === 'held_in_escrow';
          return <View key={o.id} style={styles.orderCard}>
            <View style={styles.orderTop}><Text style={styles.orderName} numberOfLines={1}>{o.product_name} × {o.quantity}</Text><Text style={[styles.orderStatus, released ? styles.statusGreen : styles.statusAmber]}>{released ? 'PAID OUT' : held ? 'IN ESCROW' : String(o.payment_status || 'UNPAID').toUpperCase()}</Text></View>
            <Text style={styles.orderTotal}>{money(o.total_ngn)}</Text>
            <Text style={styles.orderMeta}>Order #{String(o.id).slice(0, 8)}</Text>
            {o.status === 'pending' && held ? <Pressable onPress={() => markShipped(o.id, o.product_name)} style={styles.shipButton}><Text style={styles.shipButtonText}>↗  MARK AS SHIPPED</Text></Pressable> : null}
          </View>;
        })}

        <View style={styles.upgradeCard}><Text style={styles.upgradeKicker}>GROW WITH GAIA</Text><Text style={styles.upgradeTitle}>Ready for the next level?</Text><Text style={styles.upgradeCopy}>Review your plan and unlock more room to scale your supplier business.</Text></View>
        <View style={{ height: 35 }} />
      </ScrollView>

      <Modal visible={showAdd} animationType="slide" onRequestClose={() => !adding && setShowAdd(false)}>
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}><View><Text style={styles.kicker}>CATALOGUE MANAGEMENT</Text><Text style={styles.modalTitle}>New product</Text></View><Pressable onPress={() => !adding && setShowAdd(false)}><Text style={styles.close}>×</Text></Pressable></View>
          <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>PRODUCT NAME</Text><TextInput value={name} onChangeText={setName} style={styles.input} placeholder="e.g. NPK 15-15-15 Fertilizer" placeholderTextColor="#718078" />
            <Text style={styles.label}>CATEGORY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {INPUT_CATEGORIES.map(c => <Pressable key={c.key} onPress={() => setCategory(c.key)} style={[styles.chip, category === c.key && styles.chipOn]}><Text style={[styles.chipText, category === c.key && styles.chipTextOn]}>{c.emoji} {c.label}</Text></Pressable>)}
            </ScrollView>
            <View style={styles.formRow}><View style={{ flex: 1 }}><Text style={styles.label}>PRICE (₦)</Text><TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" style={styles.input} placeholder="25000" placeholderTextColor="#718078" /></View><View style={{ flex: 1 }}><Text style={styles.label}>UNIT</Text><TextInput value={unit} onChangeText={setUnit} style={styles.input} placeholder="kg, bag..." placeholderTextColor="#718078" /></View></View>
            <Text style={styles.label}>AVAILABLE QUANTITY</Text><TextInput value={stock} onChangeText={setStock} keyboardType="decimal-pad" style={styles.input} placeholder="100" placeholderTextColor="#718078" />
            <Text style={styles.label}>DESCRIPTION</Text><TextInput value={desc} onChangeText={setDesc} multiline style={[styles.input, styles.multiline]} placeholder="Describe quality, packaging and specifications..." placeholderTextColor="#718078" />
            <Text style={styles.label}>APPLICATION / RECOMMENDATIONS</Text><TextInput value={application} onChangeText={setApplication} multiline style={[styles.input, styles.multiline]} placeholder="How should farmers use this product?" placeholderTextColor="#718078" />
            <Pressable onPress={pickMedia} style={styles.mediaPicker}><Text style={styles.mediaIcon}>▧</Text><View style={{ flex: 1 }}><Text style={styles.mediaTitle}>Add product media</Text><Text style={styles.muted}>{images.length}/20 images · {video ? '1 video selected' : 'No video selected'}</Text></View><Text style={styles.mediaAction}>SELECT</Text></Pressable>
            {!!images.length && <ScrollView horizontal contentContainerStyle={{ gap: 8, marginTop: 10 }}>{images.map((uri, i) => <Image key={`${uri}-${i}`} source={{ uri }} style={styles.preview} />)}</ScrollView>}
            <Pressable onPress={addProduct} disabled={adding} style={[styles.primaryButton, adding && { opacity: .65 }]}>{adding ? <ActivityIndicator color="#04130A" /> : <Text style={styles.primaryButtonText}>PUBLISH PRODUCT  ↗</Text>}</Pressable>
            <View style={{ height: 35 }} />
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={showPin} animationType="slide" transparent onRequestClose={() => setShowPin(false)}>
        <View style={styles.modalBackdrop}><View style={styles.pinSheet}>
          <Text style={styles.modalTitle}>Authorize wallet payment</Text><Text style={styles.muted}>Enter your 4-digit GAIA wallet PIN.</Text>
          <TextInput value={pin} onChangeText={setPin} secureTextEntry keyboardType="number-pad" maxLength={4} style={styles.input} placeholder="••••" placeholderTextColor="#718078" />
          <Pressable onPress={confirmPin} disabled={pinBusy} style={styles.primaryButton}>{pinBusy ? <ActivityIndicator color="#04130A" /> : <Text style={styles.primaryButtonText}>AUTHORIZE {money(tierData.price)}</Text>}</Pressable>
          <Pressable onPress={() => setShowPin(false)}><Text style={styles.cancelText}>Cancel</Text></Pressable>
        </View></View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: '#070B10' },
  loading: { flex: 1, backgroundColor: '#070B10', alignItems: 'center', justifyContent: 'center', padding: 24 },
  loadingText: { color: '#91A39A', marginTop: 14, fontSize: 12 },
  logo: { color: '#F4FFF8', fontSize: 27, fontWeight: '900', letterSpacing: -1 },
  noProvider: { color: '#A5B5AC', textAlign: 'center', marginVertical: 20, lineHeight: 20 },
  dashboardScroll: { paddingTop: 58, paddingHorizontal: 17 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 19 },
  kicker: { color: GREEN, fontSize: 8, fontWeight: '900', letterSpacing: 2 },
  avatar: { width: 43, height: 43, borderRadius: 15, backgroundColor: '#173D2A', borderWidth: 1, borderColor: GREEN, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#D9FFE6', fontWeight: '900', fontSize: 19 },
  statusBanner: { backgroundColor: '#10271A', borderWidth: 1, borderColor: '#276B42', padding: 14, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: GREEN },
  statusTitle: { color: '#F2FFF6', fontWeight: '900', fontSize: 12 },
  statusSub: { color: '#8EAA98', fontSize: 10, marginTop: 3 },
  statusCheck: { color: GREEN, fontSize: 20, fontWeight: '900' },
  heroCard: { marginTop: 15, borderRadius: 20, padding: 20, backgroundColor: '#161128', borderWidth: 1, borderColor: '#7650B2', overflow: 'hidden' },
  heroGlow: { position: 'absolute', width: 180, height: 180, borderRadius: 90, backgroundColor: '#482778', opacity: .32, right: -50, top: -75 },
  heroKicker: { color: '#C5A5FF', fontSize: 8, fontWeight: '900', letterSpacing: 1.5 },
  businessName: { color: '#FFFFFF', fontSize: 25, fontWeight: '900', marginTop: 12, maxWidth: '90%' },
  heroCaption: { color: '#C2B6D7', fontSize: 11, marginTop: 5 },
  heroFooter: { flexDirection: 'row', gap: 18, marginTop: 22 },
  heroTier: { color: '#D7C0FF', fontSize: 8, fontWeight: '900', letterSpacing: .8 },
  heroVerified: { color: GREEN, fontSize: 8, fontWeight: '900', letterSpacing: .8 },
  statsRow: { flexDirection: 'row', gap: 9, marginTop: 13 },
  statCard: { flex: 1, minHeight: 103, backgroundColor: '#101820', borderWidth: 1, borderColor: '#263642', borderRadius: 15, padding: 11 },
  statIcon: { color: '#48E98B', fontSize: 18, fontWeight: '900' },
  statValue: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', marginTop: 8 },
  statLabel: { color: '#8FA39A', fontSize: 9, marginTop: 3 },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 27, marginBottom: 12 },
  sectionTitle: { color: '#F4FFF8', fontSize: 20, fontWeight: '900', marginTop: 4, letterSpacing: -.5 },
  addButton: { borderWidth: 1, borderColor: GREEN, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 9 },
  addButtonText: { color: GREEN, fontSize: 9, fontWeight: '900' },
  emptyCard: { backgroundColor: '#101820', borderWidth: 1, borderColor: '#263642', borderRadius: 15, padding: 17 },
  emptyTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', marginBottom: 6 },
  muted: { color: '#91A39A', fontSize: 10, lineHeight: 16 },
  emptyLink: { color: GREEN, fontSize: 11, fontWeight: '900', marginTop: 12 },
  productList: { gap: 8 },
  productRow: { backgroundColor: '#101820', borderWidth: 1, borderColor: '#263642', borderRadius: 14, padding: 11, flexDirection: 'row', alignItems: 'center', gap: 10 },
  productEmoji: { width: 47, height: 47, borderRadius: 12, backgroundColor: '#1A2A21', alignItems: 'center', justifyContent: 'center' },
  productName: { color: '#F2FFF6', fontSize: 12, fontWeight: '900' },
  productMeta: { color: '#91A39A', fontSize: 10, marginTop: 5 },
  activeBadge: { backgroundColor: '#123D28', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 5 },
  activeBadgeText: { color: GREEN, fontSize: 7, fontWeight: '900' },
  escrowCount: { color: '#D5B1FF', fontSize: 8, fontWeight: '900' },
  orderCard: { backgroundColor: '#101820', borderWidth: 1, borderColor: '#263642', borderRadius: 14, padding: 14, marginBottom: 8 },
  orderTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  orderName: { color: '#F3FFF7', fontSize: 12, fontWeight: '900', flex: 1 },
  orderStatus: { fontSize: 8, fontWeight: '900' },
  statusGreen: { color: GREEN }, statusAmber: { color: '#FFC857' },
  orderTotal: { color: '#FFFFFF', fontSize: 19, fontWeight: '900', marginTop: 10 },
  orderMeta: { color: '#849A8D', fontSize: 9, marginTop: 3 },
  shipButton: { backgroundColor: '#B388FF', borderRadius: 9, padding: 11, alignItems: 'center', marginTop: 12 },
  shipButtonText: { color: '#160B25', fontSize: 9, fontWeight: '900', letterSpacing: .8 },
  upgradeCard: { marginTop: 18, padding: 17, borderRadius: 16, backgroundColor: '#19152A', borderWidth: 1, borderColor: '#65459A' },
  upgradeKicker: { color: '#C5A5FF', fontSize: 8, fontWeight: '900', letterSpacing: 1.5 },
  upgradeTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', marginTop: 7 },
  upgradeCopy: { color: '#AFA2C3', fontSize: 10, lineHeight: 16, marginTop: 5 },
  paywall: { padding: 22, paddingTop: 85, flexGrow: 1 },
  pageTitle: { color: '#FFFFFF', fontSize: 34, fontWeight: '900', lineHeight: 38, marginTop: 13 },
  planCard: { backgroundColor: '#131A23', borderWidth: 1, borderColor: '#7954B6', borderRadius: 21, padding: 22, marginTop: 27 },
  planTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  planTag: { color: '#8FA39A', fontSize: 8, fontWeight: '900', letterSpacing: 1.4 },
  planBadge: { color: '#D3B8FF', fontSize: 9, fontWeight: '900' },
  planPrice: { color: '#FFFFFF', fontSize: 34, fontWeight: '900', marginTop: 20 },
  planPeriod: { color: '#9AA9A1', fontSize: 12, fontWeight: '600' },
  divider: { height: 1, backgroundColor: '#29333F', marginVertical: 18 },
  benefit: { color: '#D7E4DB', fontSize: 11, marginBottom: 12 },
  primaryButton: { backgroundColor: GREEN, borderRadius: 12, padding: 15, alignItems: 'center', justifyContent: 'center', marginTop: 18, minHeight: 49 },
  primaryButtonText: { color: '#04130A', fontSize: 10, fontWeight: '900', letterSpacing: .8 },
  secondaryButton: { borderWidth: 1, borderColor: '#7B57B7', borderRadius: 12, padding: 14, alignItems: 'center', marginTop: 10 },
  secondaryButtonText: { color: '#D4B9FF', fontSize: 10, fontWeight: '900' },
  secureNote: { color: '#718078', fontSize: 9, textAlign: 'center', lineHeight: 15, marginTop: 16 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.78)', justifyContent: 'flex-end' },
  pinSheet: { backgroundColor: '#101820', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 38 },
  modalTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', marginBottom: 7 },
  input: { backgroundColor: '#0B1118', borderWidth: 1, borderColor: '#344351', borderRadius: 11, padding: 14, color: '#FFFFFF', marginTop: 8, fontSize: 13 },
  cancelText: { color: '#A8B6AE', textAlign: 'center', marginTop: 17, fontSize: 11 },
  modalRoot: { flex: 1, backgroundColor: '#070B10', paddingTop: 55 },
  modalHeader: { paddingHorizontal: 20, paddingBottom: 15, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#25313A' },
  close: { color: '#FFFFFF', fontSize: 30, paddingHorizontal: 5 },
  formContent: { padding: 20 },
  label: { color: '#8FA39A', fontSize: 8, fontWeight: '900', letterSpacing: 1.3, marginTop: 16, marginBottom: 5 },
  multiline: { height: 85, textAlignVertical: 'top' },
  formRow: { flexDirection: 'row', gap: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 9, backgroundColor: '#111A22', borderWidth: 1, borderColor: '#2B3945' },
  chipOn: { backgroundColor: '#20203A', borderColor: PURPLE },
  chipText: { color: '#9EADA5', fontSize: 10, fontWeight: '700' },
  chipTextOn: { color: '#D7C1FF' },
  mediaPicker: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 13, backgroundColor: '#111A22', borderWidth: 1, borderColor: '#344351', marginTop: 19 },
  mediaIcon: { color: GREEN, fontSize: 25 },
  mediaTitle: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', marginBottom: 4 },
  mediaAction: { color: GREEN, fontSize: 9, fontWeight: '900' },
  preview: { width: 65, height: 65, borderRadius: 9, backgroundColor: '#1A2830' },
});