export function normalizeNigeriaPhone(input: string): string {
  const raw = String(input || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+234') && digits.length === 13 && /^\+234[789]\d{9}$/.test(raw)) return raw;
  if (digits.length === 11 && digits.startsWith('0')) return '+234' + digits.slice(1);
  if (digits.length === 10 && /^[789]/.test(digits)) return '+234' + digits;
  if (digits.length === 13 && digits.startsWith('234')) return '+' + digits;
  throw new Error('Enter a valid Nigerian mobile number, e.g. 08012345678 or +2348012345678.');
}
