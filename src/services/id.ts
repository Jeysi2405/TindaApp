let counter = 0;

function randomHex(length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

/**
 * Generates an offline-safe, time-sortable, collision-resistant ID without
 * requiring network connectivity or native crypto bindings.
 */
export function generateId(prefix: string): string {
  counter = (counter + 1) % 65536;
  const timePart = Date.now().toString(36).padStart(9, '0');
  const seqPart = counter.toString(36).padStart(4, '0');
  const randPart = randomHex(8);
  return `${prefix}_${timePart}_${seqPart}_${randPart}`;
}

/**
 * Rounds currency values (PHP) to 2 decimal places safely.
 */
export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Formats a numeric PHP amount with thousands commas for display (e.g. "₱1,403.00").
 */
export function formatPeso(amount: number): string {
  const safe = Number.isFinite(amount) ? roundCurrency(amount) : 0;
  const negative = safe < 0;
  const [intPart, decPart] = Math.abs(safe).toFixed(2).split('.');
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}₱${withCommas}.${decPart}`;
}
