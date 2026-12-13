/** Formatting helpers shared by the engine and the UI. */

/** Inches as a shop fraction to the nearest 1/16: 1.25 → "1-1/4". */
export function frac(value: number, denom = 16): string {
  const sign = value < 0 ? "-" : "";
  const v = Math.abs(value);
  let whole = Math.floor(v);
  let num = Math.round((v - whole) * denom);
  if (num === denom) {
    whole += 1;
    num = 0;
  }
  if (num === 0) return `${sign}${whole}`;
  let d = denom;
  while (num % 2 === 0) {
    num /= 2;
    d /= 2;
  }
  return whole === 0 ? `${sign}${num}/${d}` : `${sign}${whole}-${num}/${d}`;
}

/** Inches with a unit mark: 1.25 → 1-1/4". */
export const inch = (value: number) => `${frac(value)}"`;

/** Feet and inches for long dimensions: 77 → 6' 5". */
export function feetInches(value: number): string {
  const ft = Math.floor(value / 12);
  const rem = value - ft * 12;
  if (ft === 0) return inch(rem);
  if (Math.abs(rem) < 1 / 32) return `${ft}'`;
  return `${ft}' ${inch(rem)}`;
}

export const money = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n >= 100 ? 0 : 2 });

/** Whole dollars, for estimates where cents would be false precision. */
export const usd = (n: number) => `$${Math.max(1, Math.round(n)).toLocaleString("en-US")}`;

export const round =(n: number, places = 2) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A, B, … Z, AA, AB … */
export function letterLabel(i: number): string {
  let s = "";
  let n = i;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

export const titleCase = (s: string) =>
  s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
