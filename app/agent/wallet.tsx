import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl, Alert, Modal } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { WebView } from 'react-native-webview';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';

const PAYSTACK_PUBLIC = 'pk_live_3af5d245e74f86f0517d214b6872f4ac8236e057';
const TOPUP_AMOUNT = 5000;
const TOPUP_KOBO = TOPUP_AMOUNT * 100;

function newRef() {
  return 'GAIA_AW_' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
}

export default function AgentWallet() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  const [balance, setBalance] = useState(0);
  const [totalEarned, setTotalEarned] = useState(0);
  const [totalWithdrawn, setTotalWithdrawn] = useState(0);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [payRef, setPayRef] = useState<string | null>(null);
  const [crediting, setCrediting] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('agent_wallet_summary');
      if (error) throw error;
      setBalance(Number(data?.balance || 0));
      setTotalEarned(Number(data?.total_earned || 0));
      setTotalWithdrawn(Number(data?.total_withdrawn || 0));
      setTransactions(Array.isArray(data?.transactions) ? data.transactions : []);
    } catch (e: any) {
      console.warn('wallet load:', e.message);
      Alert.alert('Load failed', e.message);
    } finally { setBusy(false); }
  }, [user]);

  const refresh = useCallback(async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const startTopup = () => {
    if (!user) return Alert.alert('Sign in required');
    setPayRef(newRef());
  };

  const paystackHTML = () => {
    if (!payRef) return '';
    return '<html><body style="margin:0;background:#000;">' +
      '<script src="https://js.paystack.co/v1/inline.js"></script>' +
      '<script>PaystackPop.setup({' +
      'key:\'' + PAYSTACK_PUBLIC + '\',' +
      'email:\'' + (user?.email || 'agent@gaia.app') + '\',' +
      'amount:' + TOPUP_KOBO + ',' +
      'currency:\'NGN\',' +
      'ref:\'' + payRef + '\',' +
      'callback:function(r){window.ReactNativeWebView.postMessage(JSON.stringify({status:\'success\',reference:r.reference}));},' +
      'onClose:function(){window.ReactNativeWebView.postMessage(JSON.stringify({status:\'closed\'}));}' +
      '}).openIframe();</script></body></html>';
  };

  const onPaystackMessage = async (raw: string) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.status !== 'success') { setPayRef(null); return; }

      setCrediting(true);
      const { data, error } = await supabase.rpc('agent_wallet_topup', {
        p_amount: TOPUP_AMOUNT,
        p_reference: msg.reference,
      });
      setCrediting(false);
      setPayRef(null);

      if (error) throw error;
      await load();
      Alert.alert('Top-up successful ✅', `New balance: ₦${Number(data?.new_balance || 0).toLocaleString()}`);
    } catch (e: any) {
      setCrediting(false);
      setPayRef(null);
      Alert.alert('Top-up failed', e.message);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>

        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Agent Wallet</Text>
        <Text style={styles.sub}>Used to pay ₦2,000 per farmer verification</Text>

        <View style={styles.balanceCard}>
          <Text style={styles.balanceLbl}>AVAILABLE BALANCE</Text>
          <Text style={styles.balanceVal}>₦{balance.toLocaleString()}</Text>
          <View style={styles.statRow}>
            <View style={styles.statCol}>
              <Text style={styles.statVal}>₦{totalEarned.toLocaleString()}</Text>
              <Text style={styles.statLbl}>TOTAL EARNED</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCol}>
              <Text style={styles.statVal}>₦{totalWithdrawn.toLocaleString()}</Text>
              <Text style={styles.statLbl}>WITHDRAWN</Text>
            </View>
          </View>
          <Text style={styles.balanceSub}>
            {balance >= 2000 ? `Can verify ${Math.floor(balance / 2000)} farmer${Math.floor(balance / 2000) === 1 ? '' : 's'}` : 'Top up to start verifying'}
          </Text>
        </View>

        <Pressable onPress={startTopup} style={styles.topupBtn}>
          <Text style={styles.topupTxt}>+ ADD ₦{TOPUP_AMOUNT.toLocaleString()} VIA CARD</Text>
        </Pressable>

        <Text style={styles.section}>TRANSACTIONS ({transactions.length})</Text>

        {busy && transactions.length === 0 ? <ActivityIndicator color={palette.neon} style={{ marginTop: 20 }} /> : null}

        {!busy && transactions.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTxt}>No transactions yet</Text>
            <Text style={styles.emptyHint}>Top up to start verifying, or earn ₦500 per approved farmer</Text>
          </View>
        ) : null}

        {transactions.map((t, i) => {
          const isCredit = t.type === 'credit';
          return (
            <View key={t.id || i} style={styles.txCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.txDesc}>{t.description || (isCredit ? 'Credit' : 'Debit')}</Text>
                <Text style={styles.txMeta}>{new Date(t.created_at).toLocaleString()}</Text>
                {t.reference ? <Text style={styles.txRef}>{t.reference}</Text> : null}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[styles.txAmt, { color: isCredit ? palette.neon : '#ff3b5c' }]}>
                  {isCredit ? '+' : '-'}₦{Number(t.amount || 0).toLocaleString()}
                </Text>
                {t.balance_after != null ? (
                  <Text style={styles.txBal}>bal ₦{Number(t.balance_after).toLocaleString()}</Text>
                ) : null}
              </View>
            </View>
          );
        })}
        <View style={{ height: 60 }} />
      </ScrollView>

      <Modal visible={!!payRef} animationType="slide" onRequestClose={() => setPayRef(null)}>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {crediting ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }}>
              <ActivityIndicator size="large" color={palette.neon} />
              <Text style={{ color: '#fff', marginTop: 16 }}>Crediting wallet…</Text>
            </View>
          ) : payRef ? (
            <WebView originWhitelist={['*']} source={{ html: paystackHTML() }}
              onMessage={(e) => onPaystackMessage(e.nativeEvent.data)}
              javaScriptEnabled domStorageEnabled startInLoadingState />
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 60 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 28, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 20 },
  balanceCard: { padding: 24, borderRadius: 20, backgroundColor: 'rgba(0,255,136,0.08)', borderWidth: 1.5, borderColor: p.neon, alignItems: 'center', marginBottom: 16 },
  balanceLbl: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 2 },
  balanceVal: { fontSize: 42, fontWeight: '900', color: p.text, marginTop: 6, letterSpacing: -2 },
  statRow: { flexDirection: 'row', alignItems: 'center', marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(0,255,136,0.2)', width: '100%' },
  statCol: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 15, fontWeight: '900', color: p.text },
  statLbl: { fontSize: 9, fontWeight: '800', color: p.textMuted, marginTop: 3, letterSpacing: 1 },
  statDivider: { width: 1, height: 28, backgroundColor: 'rgba(0,255,136,0.2)' },
  balanceSub: { fontSize: 12, color: p.textMuted, marginTop: 16, textAlign: 'center' },
  topupBtn: { padding: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center', marginBottom: 24 },
  topupTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  section: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginBottom: 12 },
  emptyCard: { padding: 24, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  emptyTxt: { fontSize: 13, fontWeight: '800', color: p.text },
  emptyHint: { fontSize: 11, color: p.textMuted, marginTop: 6, textAlign: 'center' },
  txCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  txDesc: { fontSize: 13, fontWeight: '800', color: p.text },
  txMeta: { fontSize: 10, color: p.textMuted, marginTop: 3 },
  txRef: { fontSize: 9, color: p.textDim, marginTop: 3, fontFamily: 'monospace' },
  txAmt: { fontSize: 15, fontWeight: '900' },
  txBal: { fontSize: 9, color: p.textDim, marginTop: 3 },
});
