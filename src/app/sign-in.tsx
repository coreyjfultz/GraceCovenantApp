import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import * as Apple from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';

import { Button, Field, Note, Screen, Segmented, Txt, type IconName } from '@/components/ui';
import { church } from '@/church.config';
import { api, type OAuthProvider } from '@/lib/data';
import { notify } from '@/lib/dialogs';
import { desktop } from '@/lib/pastoral/alerts';
import { registerForPush } from '@/lib/notifications';
import { GUEST_SIGNUP } from '@/lib/session';
import { writeStored } from '@/lib/storage';
import { space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

const TERMS = 'https://gracecovenant-church.com/terms/';
const PRIVACY = 'https://gracecovenant-church.com/privacy/';

const PROVIDERS: Record<OAuthProvider, { label: string; icon: IconName }> = {
  google: { label: 'Continue with Google', icon: 'logo-google' },
  azure: { label: 'Continue with Microsoft', icon: 'logo-microsoft' },
  apple: { label: 'Continue with Apple', icon: 'logo-apple' },
};

export default function SignIn() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  // Creating an account: a member of the church (waits for approval) or a guest (docs/ROLES.md).
  const [guest, setGuest] = useState(false);
  // Forgotten password: 'email' asks for the address, 'code' for the emailed code and a new password.
  const [reset, setReset] = useState<null | 'email' | 'code'>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { colors, isDark: dark } = useTheme();
  // Google, Microsoft or Apple, when the church's server has them turned on.
  const found = useAsync(() => api.oauthProviders(), []);
  const providers = found.data ?? [];
  // None yet (the server couldn't be reached)? Ask again when the person comes back to the app.
  const reloadProviders = found.reload;
  const none = !found.loading && !providers.length;
  useEffect(() => {
    if (!none) return;
    if (Platform.OS === 'web') {
      window.addEventListener('focus', reloadProviders);
      return () => window.removeEventListener('focus', reloadProviders);
    }
    const sub = AppState.addEventListener('change', (s) => s === 'active' && reloadProviders());
    return () => sub.remove();
  }, [none, reloadProviders]);
  const [via, setVia] = useState<OAuthProvider | null>(null);

  // Only the latest attempt clears the waiting state (the Windows app lets a sign-in be started again).
  const attempt = useRef(0);
  const withProvider = async (p: OAuthProvider) => {
    const mine = ++attempt.current;
    // The provider's account becomes a profile on the server; the session makes it a guest's (lib/session).
    writeStored(GUEST_SIGNUP, mode === 'up' && guest);
    setVia(p);
    setError(null);
    try {
      if (await api.signInWithProvider(p)) {
        registerForPush();
        // On Android the app is also opened at /auth-callback on top of this screen, so going
        // back one step would land here again: go all the way back instead.
        if (router.canDismiss()) router.dismissAll();
        else router.replace('/');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (attempt.current === mine) setVia(null);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'in') {
        await api.signIn(email.trim(), password);
      } else {
        if (!name.trim()) throw new Error('Please enter your name.');
        if (password.length < 8) throw new Error('Please choose a password of at least 8 characters.');
        const { needsConfirmation } = await api.signUp(email.trim(), password, name.trim(), guest);
        if (needsConfirmation) {
          notify('Check your email', guest ? 'We sent you a link to confirm your address. Then sign in and the app is yours to use.' : 'We sent you a link to confirm your address. After that, a church administrator will approve your account.');
          router.back();
          return;
        }
      }
      registerForPush();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.sendPasswordCode(email.trim());
      setReset('code');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const setNewPassword = async () => {
    setBusy(true);
    setError(null);
    try {
      if (password.length < 8) throw new Error('Please choose a password of at least 8 characters.');
      await api.resetPassword(email.trim(), code.replace(/\s/g, ''), password);
      registerForPush();
      notify('Password changed', 'You are signed in with your new password.');
      router.back();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setError(/expired|invalid/i.test(m) ? 'That code is wrong or has expired. Check the latest email, or send a new code.' : m);
    } finally {
      setBusy(false);
    }
  };

  if (reset) {
    return (
      <Screen>
        <Txt variant="title" style={{ textAlign: 'center' }}>Forgot your password?</Txt>
        {reset === 'email' ? (
          <>
            <Txt variant="muted" style={{ textAlign: 'center', marginVertical: space.lg }}>
              Enter the email address you use for the app. We’ll email you a code to choose a new password.
            </Txt>
            <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" onSubmitEditing={sendCode} />
            {error ? <Note icon="alert-circle-outline">{error}</Note> : null}
            <Button title="Email me a code" icon="mail-outline" onPress={sendCode} loading={busy} disabled={!email.trim()} />
          </>
        ) : (
          <>
            <Txt variant="muted" style={{ textAlign: 'center', marginVertical: space.lg }}>
              If {email.trim()} has an account, a 6-digit code is on its way. It can take a minute; check junk mail too.
            </Txt>
            <Field label="Code from the email" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={10} />
            <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" onSubmitEditing={setNewPassword} />
            {error ? <Note icon="alert-circle-outline">{error}</Note> : null}
            <Button title="Set my new password" onPress={setNewPassword} loading={busy} disabled={!code.trim() || !password} />
            <Button title="Send a new code" variant="ghost" onPress={sendCode} disabled={busy} style={{ marginTop: space.sm }} />
          </>
        )}
        <Button title="Back to sign in" variant="ghost" onPress={() => { setReset(null); setError(null); setPassword(''); }} style={{ marginTop: space.sm }} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Txt variant="title" style={{ textAlign: 'center' }}>{church.name}</Txt>
      <Txt variant="muted" style={{ textAlign: 'center', marginBottom: space.xl }}>Members’ area</Txt>
      {api.mode === 'demo' ? <Note>Demo mode — any email and password will work.</Note> : null}
      <Segmented value={mode} onChange={setMode} options={[{ value: 'in', label: 'Sign in' }, { value: 'up', label: 'Create account' }]} style={{ marginVertical: space.lg }} />
      {mode === 'up' ? (
        <>
          <Txt variant="label" style={{ marginBottom: 6 }}>I am</Txt>
          <Segmented<'member' | 'guest'>
            value={guest ? 'guest' : 'member'}
            onChange={(v) => setGuest(v === 'guest')}
            options={[{ value: 'member', label: 'A member of the church' }, { value: 'guest', label: 'A guest' }]}
            style={{ marginBottom: space.sm }}
          />
          <Txt variant="small" style={{ marginBottom: space.lg }}>
            {guest
              ? 'Guests use the Bible, library, hymnal, devotionals, sermons and their own notes and prayer closet right away, without the church’s people, messages or prayer requests.'
              : 'A church administrator approves members before the directory, messages and prayer requests open.'}
          </Txt>
          <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" />
        </>
      ) : null}
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'in' ? 'current-password' : 'new-password'} textContentType={mode === 'in' ? 'password' : 'newPassword'} onSubmitEditing={submit} />
      {error ? <Note icon="alert-circle-outline">{error}</Note> : null}
      <Button title={mode === 'in' ? 'Sign in' : 'Create account'} onPress={submit} loading={busy} disabled={!email || !password} />
      {mode === 'in' && api.mode !== 'demo' ? <Button title="Forgot your password?" variant="ghost" onPress={() => { setReset('email'); setError(null); setPassword(''); }} style={{ marginTop: space.sm }} /> : null}
      {providers.length ? (
        <>
          <View style={styles.or}>
            <View style={[styles.line, { backgroundColor: colors.border }]} />
            <Txt variant="small">or</Txt>
            <View style={[styles.line, { backgroundColor: colors.border }]} />
          </View>
          {providers.map((p) =>
            // On iPhone, Apple's own button (Apple requires its look).
            p === 'apple' && Platform.OS === 'ios' ? (
              <Apple.AppleAuthenticationButton
                key={p}
                buttonType={mode === 'up' ? Apple.AppleAuthenticationButtonType.SIGN_UP : Apple.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={dark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={10}
                style={{ height: 48, marginBottom: space.sm, opacity: via ? 0.5 : 1 }}
                onPress={() => !via && withProvider(p)}
              />
            ) : (
              // In the Windows app the sign-in happens in the browser, so the buttons stay usable: pressing
              // one again (say, after closing the browser) starts over.
              <Button key={p} variant="secondary" icon={PROVIDERS[p].icon} title={PROVIDERS[p].label} loading={via === p && !desktop} disabled={!!via && !desktop} onPress={() => withProvider(p)} style={{ marginBottom: space.sm }} />
            ),
          )}
          {via && desktop ? <Note>Finish signing in with {PROVIDERS[via].label.replace('Continue with ', '')} in your browser. The app will open again when you’re done.</Note> : null}
          {mode === 'up' ? <Txt variant="small" style={{ textAlign: 'center' }}>With {providers.includes('apple') ? 'Apple, Google or Microsoft' : 'Google or Microsoft'} there’s no password to remember; your name and email come from that account.</Txt> : null}
        </>
      ) : null}
      {mode === 'up' ? (
        <>
          <Txt variant="small" style={{ marginTop: space.lg, textAlign: 'center' }}>
            {guest
              ? 'You can ask to become a member any time.'
              : 'New accounts are approved by a church administrator before messaging and the member directory are available.'}
          </Txt>
          {/* Apple and Google expect members to agree to the terms (no tolerance for abuse) when they make an account. */}
          <Txt variant="small" style={{ marginTop: space.sm, textAlign: 'center' }}>
            By creating an account you agree to the{' '}
            <Text accessibilityRole="link" style={{ color: colors.primary }} onPress={() => WebBrowser.openBrowserAsync(TERMS)}>Terms of Use</Text> and{' '}
            <Text accessibilityRole="link" style={{ color: colors.primary }} onPress={() => WebBrowser.openBrowserAsync(PRIVACY)}>Privacy Policy</Text>.
          </Txt>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  or: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginVertical: space.lg },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
});
