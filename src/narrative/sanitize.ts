// Barks are flavor only (brief §6): anything that could read as a game number or mechanic is dropped,
// so a model's output can never look load-bearing. Display uses textContent, so markup is harmless.
export const BARK_MAX_CHARS = 100;

const CONTROL = /[\u0000-\u001f\u007f]/;
const MECHANIC = [
  /\d\s*(cred|dice|die)\b/i,
  /\b(cred|dice|die)\s*\d/i,
  /\b(clock|clocks|drive|drives)\b/i,
];

export function sanitizeBark(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (CONTROL.test(raw)) return null;
  const text = raw.trim();
  if (text.length === 0 || text.length > BARK_MAX_CHARS) return null;
  if (MECHANIC.some((re) => re.test(text))) return null;
  return text;
}
