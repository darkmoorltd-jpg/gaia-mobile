import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Image, ActivityIndicator, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from 'src/theme';
import { supabase } from 'src/api/supabase';
import { INPUT_CATEGORIES } from 'src/data/input_categories';

const LIMIT = 30;

export default function InputStore() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);

  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [category, setCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async (reset = true) => {
    if (reset) setBusy(true); else setLoadingMore(true);
    try {
      const offset = reset ? 0 : rows.length;
      const { data, error } = await supabase.rpc('input_browse_products', {
        p_category: category,
        p_state: null,
        p_search: search.trim() || null,
        p_limit: LIMIT,
        p_offset: offset,
      });
      if (error) throw error;
      setTotal(Number(data?.total || 0));
      if (reset) setRows(data?.rows || []);
      else setRows(prev => [...prev, ...(data?.rows || [])]);
    } catch (e: any) {
      console.warn('browse error', e);
    } finally {
      setBusy(false);
      setLoadingMore(false);
    }
  }, [category, search, rows.length]);

  useEffect(() => { load(true); }, [category]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(true); } finally { setRefreshing(false); }
  }, [load]);

  const loadMore = () => {
    if (loadingMore || busy || rows.length >= total) return;
    load(false);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Farm Inputs</Text>
        <Text style={styles.sub}>{total.toLocaleString()} products from verified providers</Text>

        <View style={styles.searchRow}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search seeds, fertilizer, pesticide..."
            placeholderTextColor={palette.textDim}
            style={styles.search}
            returnKeyType="search"
            onSubmitEditing={() => load(true)}
            autoCapitalize="none"
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <Pressable
            onPress={() => setCategory(null)}
            style={[styles.chip, category === null && styles.chipOn]}
          >
            <Text style={[styles.chipTxt, category === null && styles.chipTxtOn]}>ALL</Text>
          </Pressable>
          {INPUT_CATEGORIES.map(c => (
            <Pressable
              key={c.key}
              onPress={() => setCategory(c.key)}
              style={[styles.chip, category === c.key && styles.chipOn]}
            >
              <Text style={[styles.chipTxt, category === c.key && styles.chipTxtOn]}>
                {c.emoji} {c.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#b388ff" />}
        onScrollEndDrag={({ nativeEvent }) => {
          const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
          if (contentOffset.y + layoutMeasurement.height > contentSize.height - 400) loadMore();
        }}
        scrollEventThrottle={200}
      >
        {busy && rows.length === 0 ? (
          <ActivityIndicator color="#b388ff" style={{ marginTop: 40 }} />
        ) : null}

        {!busy && rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyEmoji}>🌾</Text>
            <Text style={styles.emptyTitle}>No products found</Text>
            <Text style={styles.emptySub}>
              {search ? 'Try a different search' : 'No verified providers listed yet'}
            </Text>
          </View>
        ) : null}

        {rows.map(p => (
          <Pressable
            key={p.id}
            onPress={() => router.push(`/input-product?id=${p.id}` as any)}
            style={styles.card}
          >
            <Image
              source={{ uri: (p.images && p.images[0]) || 'https://images.unsplash.com/photo-1595246140625-573b715d11dc?w=600' }}
              style={styles.img}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.prodTitle} numberOfLines={2}>{p.title}</Text>
              <Text style={styles.providerName} numberOfLines={1}>🏢 {p.provider_name}</Text>
              <Text style={styles.providerLoc} numberOfLines={1}>📍 {[p.provider_city, p.provider_state].filter(Boolean).join(', ')}</Text>

              <View style={styles.badgeRow}>
                {p.nafdac_verified ? <Text style={styles.badgeNafdac}>✅ NAFDAC</Text> : null}
                {p.nasc_verified ? <Text style={styles.badgeNasc}>✅ NASC</Text> : null}
              </View>

              <View style={styles.footer}>
                <Text style={styles.price}>₦{Number(p.price).toLocaleString()}</Text>
                <Text style={styles.unit}>/{p.unit}</Text>
              </View>
              <Text style={styles.stock}>In stock: {Number(p.stock_quantity).toFixed(0)} {p.unit}</Text>
            </View>
          </Pressable>
        ))}

        {loadingMore ? <ActivityIndicator color="#b388ff" style={{ marginVertical: 20 }} /> : null}
        {rows.length > 0 && rows.length < total ? (
          <Text style={styles.more}>Scroll for more ({rows.length}/{total})</Text>
        ) : null}

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 16 },
  searchRow: { marginBottom: 12 },
  search: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 14 },
  chipRow: { gap: 8, paddingRight: 20 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chipOn: { borderColor: '#b388ff', backgroundColor: 'rgba(179,136,255,0.12)' },
  chipTxt: { fontSize: 11, fontWeight: '700', color: p.textDim },
  chipTxtOn: { color: '#b388ff' },
  scroll: { paddingHorizontal: 20, paddingTop: 12 },
  empty: { alignItems: 'center', paddingVertical: 60 },
  emptyEmoji: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 16, fontWeight: '900', color: p.text },
  emptySub: { fontSize: 12, color: p.textMuted, marginTop: 6, textAlign: 'center' },
  card: { flexDirection: 'row', gap: 12, padding: 12, borderRadius: 14, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 10 },
  img: { width: 100, height: 100, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.2)' },
  prodTitle: { fontSize: 14, fontWeight: '900', color: p.text },
  providerName: { fontSize: 11, color: p.textMuted, marginTop: 4 },
  providerLoc: { fontSize: 10, color: p.textDim, marginTop: 2 },
  badgeRow: { flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' },
  badgeNafdac: { fontSize: 9, fontWeight: '900', color: '#00ff88' },
  badgeNasc: { fontSize: 9, fontWeight: '900', color: '#00ff88' },
  footer: { flexDirection: 'row', alignItems: 'baseline', marginTop: 8 },
  price: { fontSize: 18, fontWeight: '900', color: '#b388ff' },
  unit: { fontSize: 11, color: p.textMuted, marginLeft: 4 },
  stock: { fontSize: 10, color: p.textMuted, marginTop: 4 },
  more: { fontSize: 11, color: p.textMuted, textAlign: 'center', paddingVertical: 16 },
});
