import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../src/theme';
import { supabase } from '../../src/api/supabase';
import { useAuth } from '../../src/store/auth';

const RESEND_SECONDS = 60;

type Channel = 'sms' | 'whatsapp';

export default function VerifyPhoneScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const [phone, setPhone] = useState('');
  const [countryCode, setCountryCode] = useState('');
  const [channel, setChannel] = useState<Channel>('sms');
  const [availableChannels, setAvailableChannels] = useState<Channel[]>([]);
  const [challengeId, setChallengeId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(true);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const started = useRef(false);

  const styles = useMemo(() => StyleSheet.create({
    root: { flex: 1, backgroundColor: palette.obsidian, padding: 24, justifyContent: 'center' },
    card: { borderRadius: 22, padding: 24, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
    brand: { color: palette.neon, fontSize: 13, fontWeight: '900', letterSpacing: 3, marginBottom: 18 },
    title: { color: palette.text, fontSize: 27, fontWeight: '800', marginBottom: 10 },
    body: { color: palette.textMuted, fontSize: 14, lineHeight: 21, marginBottom: 20 },
    input: { color: palette.text, backgroundColor: palette.surfaceHi, borderColor: palette.borderHi, borderWidth: 1, borderRadius: 14, padding: 16, fontSize: 23, letterSpacing: 8, textAlign: 'center' },
    button: { marginTop: 16, backgroundColor: palette.neon, padding: 16, borderRadius: 14, alignItems: 'center' },
    buttonText: { color: palette.obsidian, fontWeight: '900', fontSize: 15 },
    secondary: { color: palette.neon, textAlign: 'center', marginTop: 18, fontWeight: '700' },
    muted: { color: palette.textDim, textAlign: 'center', marginTop: 20 },
    error: { color: palette.danger, marginTop: 14, lineHeight: 19 },
    notice: { color: palette.neon, marginTop: 14, lineHeight: 19 },
    channelRow: { flexDirection: 'row', gap: 10, marginBottom: 18 },
    channel: { flex: 1, borderWidth: 1, borderColor: palette.borderHi, borderRadius: 12, padding: 12, alignItems: 'center' },
    channelActive: { borderColor: palette.neon, backgroundColor: palette.surfaceHi },
    channelText: { color: palette.text, fontWeight: '800' },
  }), [palette]);

  const startChallenge = async (selected: Channel, resend = false, phoneOverride?: string, countryOverride?: string) => {
    if (sending || (resend && cooldown > 0)) return;
    setSending(true); setError(''); setNotice('');
    const { data, error: invokeError } = await supabase.functions.invoke('gaia-phone-verification', {
      body: {
        action: resend ? 'resend' : 'start',
        phone_e164: phoneOverride || phone,
        country_code: countryOverride || countryCode,
        channel: selected,
      },
    });
    if (invokeError || data?.error) {
      const reason = data?.error || invokeError?.message || 'Could not start phone verification.';
      const friendly: Record<string, string> = {
        phone_verification_temporarily_unavailable: 'Phone verification is not configured yet. Please try again later.',
        channel_not_available_in_country: 'This delivery channel is not enabled for your country yet. Try the other channel.',
        delivery_failed: 'The message could not be delivered. You can switch channels and try again.',
        resend_cooldown: 'Please wait before requesting another code.',
        rate_limited: 'Too many verification attempts. Try again later.',
        user_rate_limited: 'This account has requested too many codes. Try again later.',
        phone_rate_limited: 'Too many codes have been requested for this number. Try again later.',
        phone_already_claimed: 'This number is already linked to another GAIA account.',
        verification_in_progress: 'A verification request is still being processed. Wait briefly and try again.',
      };
      if (Number(data?.retry_after_seconds) > 0) {
        setCooldown(Math.min(3600, Number(data.retry_after_seconds)));
      }
      setError(friendly[reason] || reason.replaceAll('_', ' '));
      setSending(false);
      return;
    }
    setChallengeId(String(data.challenge_id));
    setChannel(selected);
    setCooldown(Number(data.cooldown_seconds || RESEND_SECONDS));
    setNotice(`A verification code was sent by ${selected === 'sms' ? 'SMS' : 'WhatsApp'} to ${phone}.`);
    setSending(false);
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let active = true;
    (async () => {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      if (userError || !user) {
        router.replace('/(auth)/login' as any);
        return;
      }
      let target = String(user.user_metadata?.phone_e164 || '').trim();
      let country = String(user.user_metadata?.phone_country_iso || user.user_metadata?.country_code || '').toUpperCase();

      // Older accounts may not have phone fields in Auth user_metadata.
      // Recover the contact from the user's own profile and normalize it
      // with the country calling code from the canonical countries table.
      if (!/^\+[1-9][0-9]{6,14}$/.test(target) || !/^[A-Z]{2}$/.test(country)) {
        const { data: profile, error: profileError } = await supabase
          .from('user_profiles')
          .select('phone,country_code')
          .eq('user_id', user.id)
          .maybeSingle();
        if (!active) return;
        if (profileError) {
          setError('We could not load your saved phone details. Please retry or contact support.');
          setBusy(false);
          return;
        }
        const profileCountry = String(profile?.country_code || '').toUpperCase();
        const rawPhone = String(profile?.phone || '').trim();
        const { data: countryRow, error: countryError } = await supabase
          .from('countries')
          .select('phone_prefix')
          .eq('code', profileCountry)
          .eq('enabled', true)
          .maybeSingle();
        if (!active) return;
        const prefix = String(countryRow?.phone_prefix || '').replace(/\D/g, '');
        const digits = rawPhone.replace(/\D/g, '');
        if (countryError || !/^[A-Z]{2}$/.test(profileCountry) || !prefix || !digits) {
          setError('Your saved phone number or country is incomplete. Update your profile or contact support before verification.');
          setBusy(false);
          return;
        }
        country = profileCountry;
        if (rawPhone.startsWith('+')) target = '+' + digits;
        else if (digits.startsWith(prefix)) target = '+' + digits;
        else target = '+' + prefix + digits.replace(/^0+/, '');
      }
      if (!/^\+[1-9][0-9]{6,14}$/.test(target) || !/^[A-Z]{2}$/.test(country)) {
        setError('Your saved phone number is invalid. Update your profile before verification.');
        setBusy(false);
        return;
      }
      const { data: existing, error: lookupError } = await supabase
        .from('user_phone_numbers')
        .select('phone_e164')
        .eq('user_id', user.id)
        .eq('phone_e164', target)
        .not('verified_at', 'is', null)
        .maybeSingle();
      if (!active) return;
      if (!lookupError && existing) {
        router.replace('/(tabs)' as any);
        return;
      }
      setPhone(target);
      setCountryCode(country);
      const { data: capabilityData, error: capabilityError } = await supabase.functions.invoke('gaia-phone-verification', {
        body: { action: 'capabilities', country_code: country },
      });
      if (!active) return;
      if (capabilityError || capabilityData?.error) {
        setError('Could not load phone delivery options. You can continue with email and verify your phone later.');
        setBusy(false);
        return;
      }
      const channels: Channel[] = [];
      if (capabilityData?.channels?.sms === true) channels.push('sms');
      if (capabilityData?.channels?.whatsapp === true) channels.push('whatsapp');
      setAvailableChannels(channels);
      setBusy(false);
      if (channels.length === 0) {
        setError('Phone verification is not yet enabled for this country. Continue with email and add your phone later.');
        return;
      }
      const preferred: Channel = channels.includes('sms') ? 'sms' : 'whatsapp';
      setChannel(preferred);
      await startChallenge(preferred, false, target, country);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const verify = async () => {
    const token = code.replace(/\D/g, '').slice(0, 8);
    if (!challengeId) { setError('Request a verification code first.'); return; }
    if (token.length < 4) { setError('Enter the verification code.'); return; }
    setSending(true); setError(''); setNotice('');
    const { data, error: invokeError } = await supabase.functions.invoke('gaia-phone-verification', {
      body: { action: 'verify', challenge_id: challengeId, code: token },
    });
    if (invokeError || data?.error || data?.verified !== true) {
      const reason = data?.error || invokeError?.message || 'Verification failed.';
      const friendly: Record<string, string> = {
        invalid_code: 'That code is incorrect. Check it and try again.',
        code_expired: 'This code has expired. Request a new one.',
        phone_already_claimed: 'This number is already linked to another GAIA account.',
        challenge_not_pending: 'This code can no longer be used. Request a new one.',
        too_many_attempts: 'Too many incorrect codes. Request a new verification code.',
        verification_state_error: 'Verification is still processing. Wait briefly, then retry.',
      };
      setError(friendly[reason] || reason.replaceAll('_', ' '));
      setSending(false);
      return;
    }
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (!user || userError) {
      setError('Phone verified, but your email session could not be confirmed. Sign in again.');
      setSending(false);
      return;
    }
    useAuth.getState().setUser(user);
    await useAuth.getState().refreshScans();
    await useAuth.getState().refreshRole();
    router.replace('/(tabs)' as any);
    setSending(false);
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.card}>
        <Text style={styles.brand}>DARKMOORAI · GAIA</Text>
        <Text style={styles.title}>Verify your phone</Text>
        <Text style={styles.body}>
          Confirm ownership of {phone || 'your phone number'}. Email remains your GAIA sign-in and account-recovery method. Phone verification does not create a login session.
        </Text>
        {availableChannels.length > 0 && (
          <View style={styles.channelRow}>
            {availableChannels.includes('sms') && (
              <Pressable style={[styles.channel, channel === 'sms' && styles.channelActive]} onPress={() => { setChannel('sms'); setCode(''); }} disabled={sending || cooldown > 0}>
                <Text style={styles.channelText}>SMS</Text>
              </Pressable>
            )}
            {availableChannels.includes('whatsapp') && (
              <Pressable style={[styles.channel, channel === 'whatsapp' && styles.channelActive]} onPress={() => { setChannel('whatsapp'); setCode(''); }} disabled={sending || cooldown > 0}>
                <Text style={styles.channelText}>WhatsApp</Text>
              </Pressable>
            )}
          </View>
        )}
        <TextInput value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode" maxLength={8} placeholder="••••••" placeholderTextColor={palette.textDim} style={styles.input} editable={!busy && !sending} />
        <Pressable style={styles.button} onPress={verify} disabled={busy || sending || !challengeId}>
          {busy || sending ? <ActivityIndicator color={palette.obsidian} /> : <Text style={styles.buttonText}>VERIFY PHONE</Text>}
        </Pressable>
        <Pressable onPress={() => startChallenge(channel, true)} disabled={busy || sending || cooldown > 0}>
          <Text style={[styles.secondary, (busy || sending || cooldown > 0) && { color: palette.textDim }]}>
            {challengeId ? (cooldown > 0 ? `Resend in ${cooldown}s · ${channel.toUpperCase()}` : `Resend via ${channel.toUpperCase()}`) : 'Send verification code'}
          </Text>
        </Pressable>
        {!!error && <Text style={styles.error}>{error}</Text>}
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
        <Pressable onPress={async () => {
          setSending(true);
          await supabase.auth.updateUser({ data: { phone_verification_skipped: true } });
          router.replace('/(tabs)' as any);
          setSending(false);
        }} disabled={sending}>
          <Text style={styles.secondary}>CONTINUE WITH EMAIL ONLY</Text>
        </Pressable>
        <Text style={styles.muted}>Phone verification can be completed later. Some countries do not yet have an enabled delivery route.</Text>
        <Pressable onPress={() => router.back()}><Text style={styles.muted}>Back</Text></Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
