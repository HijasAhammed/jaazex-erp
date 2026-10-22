/** Keep monetary digits exact; only chart geometry uses approximate numbers. */
export function moneyMinorUnits(value: string): bigint {
  if (!/^\d+\.\d{2}$/.test(value)) throw new Error('Invalid monetary value.');
  return BigInt(value.replace('.', ''));
}

export function formatFinancialCurrency(value: string, currency: string): string {
  moneyMinorUnits(value);
  const [whole, fraction] = value.split('.');
  const integer = BigInt(whole).toLocaleString(currency === 'AED' ? 'en-AE' : 'en-IN');
  return `${currency === 'AED' ? 'AED ' : '₹ '}${integer}.${fraction}`;
}

export function salesBarHeight(value: string, maximum: bigint): number {
  const minor = moneyMinorUnits(value);
  if (minor === 0n || maximum === 0n) return 0;
  return Math.max(Number((minor * 10000n) / maximum) / 100, 4);
}
