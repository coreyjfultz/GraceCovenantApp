// The words of an alert about the church's money. No giver's name: it shows on a locked phone.
export type FinanceAlert = { user_id: string; kind: 'gift' | 'expense' | 'deposit' | 'over'; n: number; total: number; label: string; account: string };

const usd = (n: number) => Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export function alertMessage(a: FinanceAlert) {
  const one = a.n === 1;
  const all = `${usd(a.total)} in all`;
  const where = [a.label, a.account && `(${a.account})`].filter(Boolean).join(' ');
  switch (a.kind) {
    case 'gift':
      return { title: one ? `New gift: ${usd(a.total)}` : `${a.n} new gifts`, body: one ? a.label || 'Tap to see it.' : all, url: '/finance/giving' };
    case 'expense':
      return { title: one ? `Purchase: ${usd(a.total)}` : `${a.n} purchases`, body: one ? where || 'Tap to see it.' : all, url: '/finance/transactions' };
    case 'deposit':
      return { title: one ? `Deposit: ${usd(a.total)}` : `${a.n} deposits`, body: one ? where || 'Tap to see it.' : all, url: '/finance/transactions' };
    default:
      return { title: `Over budget: ${a.label}`, body: `Spending has passed the ${usd(a.total)} set for this ${a.account}.`, url: '/finance' };
  }
}
