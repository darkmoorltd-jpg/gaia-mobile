import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput, Image,
  Dimensions, ActivityIndicator, RefreshControl, StatusBar
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from 'src/theme';
import { fetchListings, CATEGORIES, naira, Listing } from 'src/utils/marketplace';
import { supabase } from 'src/api/supabase';

const { width } = Dimensions.get('window');
const GAP = 12;
const CARD_W = (width - 32 - GAP) / 2;
const FALLBACK = 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=900';

export default function MarketplaceHome() {
  const palette = useTheme((s) => s.palette);
  const mode = useTheme((s) => s.mode);
  const router = useRouter();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [cat, setCat] = useState('All');
  const [listings, setListings] = useState<Listing[]>([]);
  const [featuredStores, setFeaturedStores] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'newest' | 'low' | 'high'>('newest');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true); else setBusy(true);
    try {
      const [rows, storesResult] = await Promise.all([
        fetchListings(cat),
        supabase.from('marketplace_stores')
          .select('id,seller_id,store_name,images,status')
          .eq('status', 'active')
          .limit(10),
      ]);
      setListings(Array.isArray(rows) ? rows : []);
      setFeaturedStores(storesResult.data || []);
    } catch (e) {
      console.warn('Marketplace load failed', e);
    } finally {
      setBusy(false);
      setRefreshing(false);
    }
  }, [cat]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let result = listings.filter((l: any) =>
      !q ||
      String(l.title || '').toLowerCase().includes(q) ||
      String(l.location || '').toLowerCase().includes(q)
    );
    if (sort === 'low') result = [...result].sort((a: any, b: any) => Number(a.price) - Number(b.price));
    if (sort === 'high') result = [...result].sort((a: any, b: any) => Number(b.price) - Number(a.price));
    return result;
  }, [listings, search, sort]);

  const go = (path: string) => router.push(path as any);
  const openProduct = (id: string | number) =>
    router.push({ pathname: '/marketplace-product', params: { id: String(id) } } as any);

  return (
    <View style={styles.container}>
      <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={palette.neon} />}
      >
        <View style={styles.top}>
          <View>
            <Text style={styles.eyebrow}>BUY · SELL · GROW TOGETHER</Text>
            <Text style={styles.brand}>GAIA <Text style={styles.brandAccent}>Market</Text></Text>
            <Text style={styles.subBrand}>Nigeria's agricultural marketplace</Text>
          </View>
          <View style={styles.topActions}>
            <Pressable onPress={() => go('/marketplace-orders')} style={styles.roundBtn}><Text style={styles.actionIcon}>▤</Text></Pressable>
            <Pressable onPress={() => go('/marketplace-cart')} style={styles.roundBtn}><Text style={styles.actionIcon}>🛒</Text></Pressable>
          </View>
        </View>

        <View style={styles.searchRow}>
          <Text style={styles.searchGlyph}>⌕</Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search produce, seeds, livestock..."
            placeholderTextColor={palette.textDim}
            style={styles.searchInput}
            returnKeyType="search"
          />
          {!!search && <Pressable onPress={() => setSearch('')}><Text style={styles.clear}>×</Text></Pressable>}
        </View>

        <View style={styles.hero}>
          <Image source={{ uri: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=1200' }} style={styles.heroImage} />
          <View style={styles.heroShade} />
          <View style={styles.heroContent}>
            <View style={styles.pill}><Text style={styles.pillText}>THE FARM-TO-MARKET NETWORK</Text></View>
            <Text style={styles.heroTitle}>Your harvest.{'\n'}Your market.{'\n'}<Text style={styles.heroAccent}>More value.</Text></Text>
            <Text style={styles.heroCopy}>Discover trusted farm produce and quality agricultural inputs from verified sellers.</Text>
            <Pressable style={styles.heroButton} onPress={() => go('/marketplace-store')}>
              <Text style={styles.heroButtonText}>START SELLING  ↗</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.sectionHead}>
          <View><Text style={styles.kicker}>DISCOVER</Text><Text style={styles.sectionTitle}>Featured stores</Text></View>
          <Text style={styles.seeAll}>VERIFIED NETWORK</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storeRail}>
          {featuredStores.map((s, i) => (
            <Pressable key={s.id || i} style={styles.storeCard} onPress={() => {}}>
              <Image source={{ uri: s.images?.[0] || FALLBACK }} style={styles.storeImage} />
              <View style={styles.storeOverlay} />
              <View style={styles.storeInfo}>
                <Text style={styles.storeName} numberOfLines={1}>{s.store_name || 'GAIA Seller'}</Text>
                <Text style={styles.verified}>✓ VERIFIED STORE</Text>
              </View>
            </Pressable>
          ))}
          {!featuredStores.length && !busy ? <Text style={styles.muted}>Verified stores will appear here.</Text> : null}
        </ScrollView>

        <View style={styles.sectionHead}>
          <View><Text style={styles.kicker}>BROWSE BY TYPE</Text><Text style={styles.sectionTitle}>Categories</Text></View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRail}>
          {CATEGORIES.map((c: string, i: number) => (
            <Pressable key={c} onPress={() => setCat(c)} style={[styles.category, cat === c && styles.categoryActive]}>
              <Text style={[styles.categoryIndex, cat === c && styles.categoryIndexActive]}>{String(i + 1).padStart(2, '0')}</Text>
              <Text style={[styles.categoryText, cat === c && styles.categoryTextActive]}>{c}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.sectionHead}>
          <View><Text style={styles.kicker}>MARKETPLACE</Text><Text style={styles.sectionTitle}>{cat === 'All' ? 'Fresh on the market' : cat}</Text></View>
          <View style={styles.sortRow}>
            {(['newest', 'low', 'high'] as const).map(s => (
              <Pressable key={s} onPress={() => setSort(s)} style={[styles.sortBtn, sort === s && styles.sortBtnActive]}>
                <Text style={[styles.sortText, sort === s && styles.sortTextActive]}>{s === 'newest' ? 'NEW' : s === 'low' ? '₦ ↑' : '₦ ↓'}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {busy && listings.length === 0 ? <ActivityIndicator color="#00B967" style={{ marginVertical: 30 }} /> : null}
        {!busy && filtered.length === 0 ? (
          <View style={styles.empty}><Text style={styles.emptyIcon}>⌕</Text><Text style={styles.emptyTitle}>Nothing found</Text><Text style={styles.muted}>Try another search or category.</Text></View>
        ) : null}

        <View style={styles.grid}>
          {filtered.map((l: any) => (
            <Pressable key={l.id} onPress={() => openProduct(l.id)} style={styles.productCard}>
              <View>
                <Image source={{ uri: l.images?.[0] || FALLBACK }} style={styles.productImage} />
                <View style={styles.imageTag}><Text style={styles.imageTagText}>GAIA MARKET</Text></View>
              </View>
              <View style={styles.productBody}>
                <Text style={styles.productTitle} numberOfLines={2}>{l.title}</Text>
                <Text style={styles.price}>{naira(l.price)}<Text style={styles.unit}> / {l.unit}</Text></Text>
                <View style={styles.productMeta}>
                  <Text style={styles.rating}>★ {l.rating ? Number(l.rating).toFixed(1) : 'New'}</Text>
                  <Text style={styles.location} numberOfLines={1}>{l.location || 'Nigeria'}</Text>
                </View>
              </View>
            </Pressable>
          ))}
        </View>
        <Pressable onPress={() => go('/marketplace-store')} style={styles.sellBanner}>
          <View><Text style={styles.sellKicker}>HAVE SOMETHING TO SELL?</Text><Text style={styles.sellTitle}>Take your farm business online.</Text></View>
          <Text style={styles.sellArrow}>↗</Text>
        </Pressable>
        <View style={{ height: 36 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.abyss },
  scroll: { paddingTop: 58, paddingBottom: 40 },
  top: { paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: p.neon, fontSize: 9, fontWeight: '900', letterSpacing: 2 },
  brand: { color: p.text, fontSize: 29, fontWeight: '900', letterSpacing: -1.2, marginTop: 3 },
  brandAccent: { color: p.neon },
  subBrand: { color: p.textMuted, fontSize: 11, marginTop: 1 },
  topActions: { flexDirection: 'row', gap: 8 },
  roundBtn: { width: 42, height: 42, borderRadius: 15, backgroundColor: p.obsidian, borderWidth: 1, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
  actionIcon: { color: '#0A1F14', fontSize: 18, fontWeight: '900' },
  searchRow: { marginHorizontal: 18, marginTop: 20, borderRadius: 15, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E3EBE6', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  searchGlyph: { color: '#00B967', fontSize: 25, marginRight: 8 },
  searchInput: { flex: 1, color: '#0A1F14', paddingVertical: 14, fontSize: 13 },
  clear: { color: p.textDim, fontSize: 22, paddingLeft: 8 },
  hero: { height: 270, marginHorizontal: 16, marginTop: 20, borderRadius: 23, overflow: 'hidden', borderWidth: 1, borderColor: '#E3EBE6' },
  heroImage: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  heroShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,10,5,0.64)' },
  heroContent: { padding: 20, flex: 1, justifyContent: 'center', alignItems: 'flex-start' },
  pill: { backgroundColor: '#0E5D34', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6 },
  pillText: { color: '#BFFFD3', fontSize: 8, fontWeight: '900', letterSpacing: 1.2 },
  heroTitle: { color: '#FFFFFF', fontSize: 31, fontWeight: '900', lineHeight: 34, marginTop: 13, letterSpacing: -1 },
  heroAccent: { color: '#4AF28D' },
  heroCopy: { color: '#E0F0E5', fontSize: 11, lineHeight: 17, maxWidth: '78%', marginTop: 9 },
  heroButton: { backgroundColor: '#3DEB83', borderRadius: 11, paddingHorizontal: 15, paddingVertical: 11, marginTop: 15 },
  heroButtonText: { color: '#052010', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  sectionHead: { paddingHorizontal: 18, marginTop: 26, marginBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  kicker: { color: '#059669', fontSize: 8, fontWeight: '900', letterSpacing: 2 },
  sectionTitle: { color: '#0A1F14', fontSize: 20, fontWeight: '900', marginTop: 3, letterSpacing: -.4 },
  seeAll: { color: '#5B7068', fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  storeRail: { paddingHorizontal: 16, gap: 11 },
  storeCard: { width: 154, height: 105, borderRadius: 15, overflow: 'hidden', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E3EBE6' },
  storeImage: { width: '100%', height: '100%' },
  storeOverlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.42)' },
  storeInfo: { position: 'absolute', left: 10, right: 8, bottom: 10 },
  storeName: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  verified: { color: '#60F09A', fontSize: 8, fontWeight: '900', marginTop: 4, letterSpacing: .7 },
  muted: { color: '#5B7068', fontSize: 11, paddingHorizontal: 4 },
  categoryRail: { paddingHorizontal: 16, gap: 8 },
  category: { minWidth: 94, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 13, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E3EBE6' },
  categoryActive: { backgroundColor: p.neonSoft, borderColor: p.neon },
  categoryIndex: { color: '#8A9B92', fontSize: 9, fontWeight: '900' },
  categoryIndexActive: { color: '#16A34A' },
  categoryText: { color: '#0A1F14', fontSize: 11, fontWeight: '800', marginTop: 7 },
  categoryTextActive: { color: p.neonDim },
  sortRow: { flexDirection: 'row', gap: 5 },
  sortBtn: { borderWidth: 1, borderColor: '#E3EBE6', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: '#FFFFFF' },
  sortBtnActive: { backgroundColor: p.neon, borderColor: p.neon },
  sortText: { color: '#5B7068', fontSize: 8, fontWeight: '900' },
  sortTextActive: { color: '#FFFFFF' },
  grid: { paddingHorizontal: 16, flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  productCard: { width: CARD_W, backgroundColor: '#FFFFFF', borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#E3EBE6' },
  productImage: { width: '100%', height: 122, backgroundColor: p.surfaceHi },
  imageTag: { position: 'absolute', left: 8, top: 8, backgroundColor: 'rgba(4,25,13,.82)', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4 },
  imageTagText: { color: '#78F3A8', fontSize: 7, fontWeight: '900', letterSpacing: .7 },
  productBody: { padding: 10 },
  productTitle: { color: '#0A1F14', fontSize: 12, fontWeight: '800', minHeight: 32 },
  price: { color: p.neon, fontSize: 15, fontWeight: '900', marginTop: 7 },
  unit: { color: '#5B7068', fontSize: 9, fontWeight: '600' },
  productMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 9, alignItems: 'center' },
  rating: { color: '#D97706', fontSize: 9, fontWeight: '800' },
  location: { color: '#5B7068', fontSize: 9, maxWidth: '62%' },
  empty: { alignItems: 'center', paddingVertical: 35 },
  emptyIcon: { color: '#00B967', fontSize: 36 },
  emptyTitle: { color: '#0A1F14', fontSize: 16, fontWeight: '900', marginTop: 8 },
  sellBanner: { marginHorizontal: 16, marginTop: 24, padding: 17, borderRadius: 16, backgroundColor: '#DCFCE7', borderWidth: 1, borderColor: '#16A34A', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sellKicker: { color: '#166534', fontSize: 8, fontWeight: '900', letterSpacing: 1.5 },
  sellTitle: { color: '#0A1F14', fontSize: 14, fontWeight: '900', marginTop: 5 },
  sellArrow: { color: '#008546', fontSize: 28, fontWeight: '900' },
});
