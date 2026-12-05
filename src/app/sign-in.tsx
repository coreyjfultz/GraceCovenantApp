import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Field, Note, Screen, Segmented, Txt } from '@/components/ui';
import { church } from '@/church.config';
import { api } from '@/lib/data';
import { notify } from '@/lib/dialogs';
import { registerForPush } from '@/lib/notifications';
import { space } from '@/lib/theme';

export default function SignIn() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  // Forgotten password: 'email' asks for the address, 'code' for the emailed code and a new password.
  const [reset, setReset] = useState<null | 'email' | 'code'>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'in') {
        await api.signIn(email.trim(), password);
      } else {
        if (!name.trim()) throw new Error('Please enter your name.');
        if (password.length < 8) throw new Error('Please choose a password of at least 8 characters.');
        const { needsConfirmation } = await api.signUp(email.trim(), password, name.trim());
        if (needsConfirmation) {
          notify('Check your email', 'We sent you a link to confirm your address. After that, a church administrator will approve your account.');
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
      {mode === 'up' ? <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" /> : null}
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'in' ? 'current-password' : 'new-password'} textContentType={mode === 'in' ? 'password' : 'newPassword'} onSubmitEditing={submit} />
      {error ? <Note icon="alert-circle-outline">{error}</Note> : null}
      <Button title={mode === 'in' ? 'Sign in' : 'Create account'} onPress={submit} loading={busy} disabled={!email || !password} />
      {mode === 'in' && api.mode !== 'demo' ? <Button title="Forgot your password?" variant="ghost" onPress={() => { setReset('email'); setError(null); setPassword(''); }} style={{ marginTop: space.sm }} /> : null}
      {mode === 'up' ? (
        <Txt variant="small" style={{ marginTop: space.lg, textAlign: 'center' }}>
          New accounts are approved by a church administrator before messaging and the member directory are available.
        </Txt>
      ) : null}
    </Screen>
  );
}
