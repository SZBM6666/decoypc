const BIG = 2147483647;
export function dice(seed) {
  const a = new Int32Array(56);
  let mj = (161803398 - (seed === -2147483648 ? BIG : Math.abs(seed))) | 0, mk = 1;
  a[55] = mj;
  for (let i = 1; i < 55; i++) { const at = (21 * i) % 55; a[at] = mk; mk = (mj - mk) | 0; if (mk < 0) mk = (mk + BIG) | 0; mj = a[at]; }
  for (let k = 1; k < 5; k++) for (let i = 1; i < 56; i++) { a[i] = (a[i] - a[1 + ((i + 30) % 55)]) | 0; if (a[i] < 0) a[i] = (a[i] + BIG) | 0; }
  return { a, i: 0, j: 21 };
}
export function roll(d) {
  if (++d.i >= 56) d.i = 1;
  if (++d.j >= 56) d.j = 1;
  let v = (d.a[d.i] - d.a[d.j]) | 0;
  if (v === BIG) v--;
  if (v < 0) v = (v + BIG) | 0;
  return (d.a[d.i] = v);
}
export const part = (d) => roll(d) * (1 / BIG);
export function between(d, lo, hi) {
  const wide = hi - lo;
  if (wide <= BIG) return Math.trunc(part(d) * wide) + lo;
  const v = roll(d), flip = roll(d) % 2 === 0;
  return Math.trunc((((flip ? -v : v) + (BIG - 1)) / (2 * BIG - 1)) * wide) + lo;
}
