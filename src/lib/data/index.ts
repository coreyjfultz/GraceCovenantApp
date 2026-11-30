import { createDemoBackend } from './demo';
import { createSupabaseBackend, getSupabase } from './supabase';
import type { Backend } from './types';

export * from './types';

const sb = getSupabase();
/** The app talks to Supabase when EXPO_PUBLIC_SUPABASE_URL / _ANON_KEY are set, otherwise to the on-device demo. */
export const api: Backend = sb ? createSupabaseBackend(sb) : createDemoBackend();
