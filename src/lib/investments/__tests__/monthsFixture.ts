import type { Reading } from "../marketIndicators";

/** Meses consecutivos "aaaa-mm-01", de `from` a `to` (inclusive), todos com o mesmo valor. */
export function months(from: string, to: string, value: number, skip: string[] = []): Reading[] {
  const out: Reading[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    if (!skip.includes(key)) out.push({ date: `${key}-01`, value });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}
