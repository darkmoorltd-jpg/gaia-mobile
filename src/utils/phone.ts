/**
 * Conservative E.164 formatting for signup.
 * Syntax validation is not number-assignment validation; OTP is still required.
 */
const TRUNK_ZERO = new Set([
  'NG','GH','KE','UG','TZ','ZA','GB','IE','FR','DE','IT','ES','PT','NL','BE',
  'CH','AT','SE','NO','DK','FI','PL','CZ','SK','HU','RO','BG','GR','HR','RS',
  'UA','TR','IS','LU','MT','CY','EE','LV','LT','SI','EG','MA','DZ','TN','ET',
  'CM','CI','SN','ML','BF','NE','TD','BJ','TG','SL','LR','GM','GW','GN','MR',
  'LY','SD','SS','CD','CG','GA','AO','ZM','ZW','MW','MZ','BW','NA','MG','RW',
  'BI','SO','DJ','ER','LS','SZ','MU','SC','CV','ST','KM','GQ','CF','IN','PK',
  'BD','LK','NP','MM','TH','VN','LA','KH','MY','ID','PH','AF','IR','IQ','SY',
  'LB','JO','IL','SA','YE','OM','AE','QA','BH','KW','AU','NZ'
]);

export type PhoneResult =
  | { ok: true; e164: string; digits: string }
  | { ok: false; error: string };

export function normalizePhoneNumber(input: string, callingCode: string, countryIso: string): PhoneResult {
  const raw = (input || '').trim();
  const dial = (callingCode || '').replace(/[^0-9]/g, '');
  if (!raw) return { ok: false, error: 'Enter a phone number.' };
  if (!dial) return { ok: false, error: 'Select a valid phone country code.' };

  const international = raw.startsWith('+') || raw.startsWith('00');
  let digits = raw.replace(/[^0-9]/g, '');
  if (raw.startsWith('00')) digits = digits.slice(2);

  if (international) {
    if (!digits.startsWith(dial)) {
      return { ok: false, error: 'The number does not match the selected phone country code.' };
    }
  } else {
    // National trunk prefixes are region-specific. Never strip zero globally.
    if (TRUNK_ZERO.has((countryIso || '').toUpperCase()) && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    if (!digits.startsWith(dial)) digits = dial + digits;
  }

  if (digits.length < 7 || digits.length > 15 || digits.startsWith('0')) {
    return { ok: false, error: 'Enter a valid international phone number.' };
  }
  const e164 = '+' + digits;
  if (!/^\+[1-9][0-9]{6,14}$/.test(e164)) {
    return { ok: false, error: 'Enter a valid international phone number.' };
  }
  return { ok: true, e164, digits };
}
