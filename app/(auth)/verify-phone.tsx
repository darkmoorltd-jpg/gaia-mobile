import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '../../src/theme';
import { supabase } from '../../src/api/supabase';
import { useAuth } from '../../src/store/auth';

const RESEND_SECONDS = 60;

export default function VerifyPhoneScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; phone?: string }>();
  const mode = params.mode === 'signin' ? 'signin' : 'phone_change';
  const { palette } = useTheme();
  const [phone, setPhone] = useState(String(params.phone || ''));
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(true);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_SECONDS);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [recovered, setRecovered] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const started = useRef(false);

  const styles = useMemo(() => StyleSheet.create({
    root: { flex: 1, backgroundColor: palette.obsidian, padding: 24, justifyContent: 'center' },
    card: { borderRadius: 22, padding: 24, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
    brand: { color: palette.neon, fontSize: 13, fontWeight: '900', letterSpacing: 3, marginBottom: 18 },
    title: { color: palette.text, fontSize: 27, fontWeight: '800', marginBottom: 10 },
    body: { color: palette.textMuted, fontSize: 14, lineHeight: 21, marginBottom: 20 },
    phone: { color: palette.text, fontWeight: '800' },
    input: { color: palette.text, backgroundColor: palette.surfaceHi, borderColor: palette.borderHi, borderWidth: 1, borderRadius: 14, padding: 16, fontSize: 23, letterSpacing: 8, textAlign: 'center' },
    button: { marginTop: 16, backgroundColor: palette.neon, padding: 16, borderRadius: 14, alignItems: 'center' },
    buttonText: { color: palette.obsidian, fontWeight: '900', fontSize: 15 },
    secondary: { color: palette.neon, textAlign: 'center', marginTop: 20, fontWeight: '700' },
    muted: { color: palette.textDim, textAlign: 'center', marginTop: 20 },
    error: { color: palette.danger, marginTop: 14, lineHeight: 19 },
    notice: { color: palette.neon, marginTop: 14, lineHeight: 19 },
  }), [palette]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let active = true;
    (async () => {
      if (mode === 'signin') {
        if (!/^\\+[1-9][0-9]{6,14}$/.test(phone)) {
          setError('The phone number is invalid. Return to login and enter it in international format.');
        } else {
          setNotice('Enter the 6-digit code sent to your phone.');
        }
        setBusy(false);
        return;
      }

      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      if (userError || !user) {
        router.replace('/(auth)/login' as any);
        return;
      }
      const target = String(user.user_metadata?.phone_e164 || user.phone || '');
      if (!/^\\+[1-9][0-9]{6,14}$/.test(target)) {
        setError('No valid pending phone number was found on this account. Return to signup or update your phone details.');
        setBusy(false);
        return;
      }
      setPhone(target);
      if (user.phone_confirmed_at && user.phone === target) {
        const { data, error: registryError } = await supabase.rpc('gaia_register_verified_my_phone');
        if (!registryError && data?.verified === true) {
          router.replace('/(tabs)' as any);
          return;
        }
        setError(registryError?.message || 'This phone number is already linked to another account.');
        setBusy(false);
        return;
      }
      const { error: sendError } = await supabase.auth.updateUser({ phone: target });
      if (!active) return;
      if (sendError) {
        setCooldown(0);
        setError(sendError.message + ' Confirm that Phone Auth, phone confirmations, and an SMS provider are enabled in Supabase.');
      } else {
        setNotice('A 6-digit verification code has been sent by SMS.');
        setCooldown(RESEND_SECONDS);
      }
      setBusy(false);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const verify = async () => {
    const token = code.replace(/\\D/g, '').slice(0, 6);
    if (token.length !== 6) { setError('Enter the complete 6-digit code.'); return; }
    setSending(true); setError(''); setNotice('');
    const { data, error: verifyError } = await supabase.auth.verifyOtp({
      phone, token, type: mode === 'signin' ? 'sms' : 'phone_change',
    });
    if (verifyError) { setError(verifyError.message); setSending(false); return; }
    if (!data.user?.phone_confirmed_at || data.user.phone !== phone) {
      setError('Supabase did not confirm this phone number. Please try again.');
      setSending(false); return;
    }

    const { data: registry, error: registryError } = await supabase.rpc('gaia_register_verified_my_phone');
    if (registryError) {
      setError('Phone confirmed, but GAIA could not safely register the verified identity. Retry or contact support. ' + registryError.message);
      setSending(false); return;
    }
    if (registry?.verified !== true) {
      setError('This number is already linked to another GAIA account. Contact support; do not create another account.');
      setSending(false); return;
    }
    if (data.session) {
      useAuth.getState().setAuth(data.user, data.session);
      await useAuth.getState().refreshScans();
      await useAuth.getState().refreshRole();
    }
    if (mode === 'signin') {
      setRecovered(true);
      setNotice('Your account has been recovered through verified phone ownership.');
    } else {
      router.replace('/(tabs)' as any);
    }
    setSending(false);
  };

  const saveNewPassword = async () => {
    if (newPassword.length < 8) {
      setError('Use at least 8 characters for your new password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setSending(true);
    setError('');
    const { error: passwordError } = await supabase.auth.updateUser({ password: newPassword });
    if (passwordError) {
      setError(passwordError.message);
      setSending(false);
      return;
    }
    router.replace('/(tabs)' as any);
    setSending(false);
  };

  const resend = async () => {
    if (cooldown > 0 || sending || !phone) return;
    setSending(true); setError(''); setNotice('');
    const result = mode === 'signin'
      ? await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } })
      : await supabase.auth.resend({ type: 'phone_change', phone });
    if (result.error) setError(result.error.message);
    else { setNotice('A new verification code has been sent.'); setCooldown(RESEND_SECONDS); }
    setSending(false);
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.card}>
        <Text style={styles.brand}>DARKMOORAI · GAIA</Text>
        <Text style={styles.title}>{recovered ? 'Account recovered' : mode === 'signin' ? 'Sign in with your phone' : 'Verify your phone'}</Text>
        <Text style={styles.body}>
          {recovered
            ? 'Your phone number is verified and you are signed in. You can set a new password now or continue without changing it.'
            : <>Enter the 6-digit code sent to <Text style={styles.phone}>{phone || 'your registered number'}</Text>. Your number is not trusted by GAIA until Supabase confirms ownership.</>}
        </Text>
        {!recovered ? (
          <>
            <TextInput value={code} onChangeText={(v) => setCode(v.replace(/\\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode" maxLength={6} placeholder="••••••" placeholderTextColor={palette.textDim} style={styles.input} editable={!busy && !sending} />
            <Pressable style={styles.button} onPress={verify} disabled={busy || sending}>
              {busy || sending ? <ActivityIndicator color={palette.obsidian} /> : <Text style={styles.buttonText}>VERIFY CODE</Text>}
            </Pressable>
          </>
        ) : (
          <>
            <TextInput value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="New password (8+ characters)" placeholderTextColor={palette.textDim} style={[styles.input, { fontSize: 16, letterSpacing: 0, textAlign: 'left', marginBottom: 12 }]} editable={!sending} />
            <TextInput value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry placeholder="Confirm new password" placeholderTextColor={palette.textDim} style={[styles.input, { fontSize: 16, letterSpacing: 0, textAlign: 'left' }]} editable={!sending} />
            <Pressable style={styles.button} onPress={saveNewPassword} disabled={sending}>
              {sending ? <ActivityIndicator color={palette.obsidian} /> : <Text style={styles.buttonText}>SET NEW PASSWORD</Text>}
            </Pressable>
            <Pressable onPress={() => router.replace('/(tabs)' as any)}><Text style={styles.secondary}>CONTINUE WITHOUT CHANGING PASSWORD</Text></Pressable>
          </>
        )}
        {!!error && <Text style={styles.error}>{error}</Text>}
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
        {!recovered && <Pressable onPress={resend} disabled={busy || sending || cooldown > 0}>
          <Text style={[styles.secondary, (busy || sending || cooldown > 0) && { color: palette.textDim }]}>{cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend verification code'}</Text>
        </Pressable>}
        {!recovered && <Pressable onPress={() => router.back()}><Text style={styles.muted}>Back</Text></Pressable>}
      </View>
    </KeyboardAvoidingView>
  );
}
