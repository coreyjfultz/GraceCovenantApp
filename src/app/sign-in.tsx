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
      {mode === 'up' ? (
        <Txt variant="small" style={{ marginTop: space.lg, textAlign: 'center' }}>
          New accounts are approved by a church administrator before messaging and the member directory are available.
        </Txt>
      ) : null}
    </Screen>
  );
}
