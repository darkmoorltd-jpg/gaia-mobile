export const STATE_TO_REGION_CODE: Record<string, string> = {
  'Abia': 'NG-AB', 'Adamawa': 'NG-AD', 'Akwa Ibom': 'NG-AK',
  'Anambra': 'NG-AN', 'Bauchi': 'NG-BA', 'Bayelsa': 'NG-BY',
  'Benue': 'NG-BE', 'Borno': 'NG-BO', 'Cross River': 'NG-CR',
  'Delta': 'NG-DE', 'Ebonyi': 'NG-EB', 'Edo': 'NG-ED',
  'Ekiti': 'NG-EK', 'Enugu': 'NG-EN', 'FCT Abuja': 'NG-FC',
  'Gombe': 'NG-GO', 'Imo': 'NG-IM', 'Jigawa': 'NG-JI',
  'Kaduna': 'NG-KD', 'Kano': 'NG-KN', 'Katsina': 'NG-KT',
  'Kebbi': 'NG-KE', 'Kogi': 'NG-KO', 'Kwara': 'NG-KW',
  'Lagos': 'NG-LA', 'Nasarawa': 'NG-NA', 'Niger': 'NG-NI',
  'Ogun': 'NG-OG', 'Ondo': 'NG-ON', 'Osun': 'NG-OS',
  'Oyo': 'NG-OY', 'Plateau': 'NG-PL', 'Rivers': 'NG-RI',
  'Sokoto': 'NG-SO', 'Taraba': 'NG-TA', 'Yobe': 'NG-YO',
  'Zamfara': 'NG-ZA',
};

export const REGION_CODE_TO_STATE: Record<string, string> = Object.fromEntries(
  Object.entries(STATE_TO_REGION_CODE).map(([s, c]) => [c, s]),
);

export function getRegionCode(state: string | null | undefined): string | null {
  if (!state) return null;
  return STATE_TO_REGION_CODE[state] || null;
}
