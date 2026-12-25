/** The church's finances: the budget, transactions, invoices, giving and alerts (docs/FINANCES.md). */
import { getSupabase } from '../data/supabase';
import { useAsync } from '../useAsync';
import { createDemoFinance } from './demo';
import { createSupabaseFinance } from './supabase';
import type { FinanceApi } from './types';

export * from './types';
export * from './report';
export * from './util';

const sb = getSupabase();
export const finance: FinanceApi = sb ? createSupabaseFinance(sb) : createDemoFinance();

export const usePlan = (year: number) => useAsync(() => finance.plan(year), [year], ['finance']);
export const useAccounts = () => useAsync(() => finance.accounts(), [], ['finance']);
