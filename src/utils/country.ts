import { useEffect, useState } from 'react';

// Visitor country for branding ("Market places BD" / "Market places SA").
// Detection order: manual choice (Settings) > server header/IP lookup >
// cached detection > device timezone > browser language region > BD.
// Only the 2-letter country code is kept; no precise location is stored.

const MANUAL_KEY = 'mp_country_manual';
const DETECTED_KEY = 'mp_country_detected';
export const COUNTRY_EVENT = 'mp-country-changed';
export const DEFAULT_COUNTRY = 'BD';

export const COUNTRY_CODES = [
  'BD', 'SA', 'IN', 'PK', 'AE', 'QA', 'KW', 'BH', 'OM', 'NP', 'LK', 'MM',
  'TH', 'MY', 'SG', 'ID', 'PH', 'VN', 'KH', 'LA', 'BN', 'CN', 'JP', 'KR',
  'TW', 'HK', 'AF', 'IR', 'IQ', 'TR', 'EG', 'JO', 'LB', 'IL', 'YE', 'SY',
  'GB', 'IE', 'FR', 'DE', 'IT', 'ES', 'PT', 'NL', 'BE', 'CH', 'AT', 'SE',
  'NO', 'DK', 'FI', 'PL', 'CZ', 'SK', 'HU', 'RO', 'BG', 'GR', 'HR', 'RS',
  'UA', 'RU', 'US', 'CA', 'MX', 'BR', 'AR', 'CL', 'CO', 'PE', 'AU', 'NZ',
  'ZA', 'NG', 'KE', 'ET', 'GH', 'MA', 'DZ', 'TN', 'SD', 'SO', 'TZ', 'UG',
  'KZ', 'UZ', 'AZ', 'GE', 'AM', 'TJ', 'TM', 'KG', 'MN', 'MV', 'BT', 'FJ'
];

const TIMEZONE_COUNTRY: Record<string, string> = {
  'Asia/Dhaka': 'BD', 'Asia/Riyadh': 'SA', 'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN', 'Asia/Karachi': 'PK', 'Asia/Dubai': 'AE',
  'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Asia/Bahrain': 'BH',
  'Asia/Muscat': 'OM', 'Asia/Kathmandu': 'NP', 'Asia/Colombo': 'LK',
  'Asia/Yangon': 'MM', 'Asia/Bangkok': 'TH', 'Asia/Kuala_Lumpur': 'MY',
  'Asia/Singapore': 'SG', 'Asia/Jakarta': 'ID', 'Asia/Manila': 'PH',
  'Asia/Ho_Chi_Minh': 'VN', 'Asia/Phnom_Penh': 'KH', 'Asia/Vientiane': 'LA',
  'Asia/Shanghai': 'CN', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR',
  'Asia/Taipei': 'TW', 'Asia/Hong_Kong': 'HK', 'Asia/Kabul': 'AF',
  'Asia/Tehran': 'IR', 'Asia/Baghdad': 'IQ', 'Europe/Istanbul': 'TR',
  'Asia/Istanbul': 'TR', 'Africa/Cairo': 'EG', 'Asia/Amman': 'JO',
  'Asia/Beirut': 'LB', 'Asia/Jerusalem': 'IL', 'Asia/Aden': 'YE',
  'Asia/Damascus': 'SY', 'Europe/London': 'GB', 'Europe/Dublin': 'IE',
  'Europe/Paris': 'FR', 'Europe/Berlin': 'DE', 'Europe/Rome': 'IT',
  'Europe/Madrid': 'ES', 'Europe/Lisbon': 'PT', 'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE', 'Europe/Zurich': 'CH', 'Europe/Vienna': 'AT',
  'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK',
  'Europe/Helsinki': 'FI', 'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ',
  'Europe/Bratislava': 'SK', 'Europe/Budapest': 'HU', 'Europe/Bucharest': 'RO',
  'Europe/Sofia': 'BG', 'Europe/Athens': 'GR', 'Europe/Zagreb': 'HR',
  'Europe/Belgrade': 'RS', 'Europe/Kyiv': 'UA', 'Europe/Kiev': 'UA',
  'Europe/Moscow': 'RU', 'America/New_York': 'US', 'America/Chicago': 'US',
  'America/Denver': 'US', 'America/Los_Angeles': 'US', 'America/Toronto': 'CA',
  'America/Vancouver': 'CA', 'America/Mexico_City': 'MX',
  'America/Sao_Paulo': 'BR', 'America/Argentina/Buenos_Aires': 'AR',
  'America/Santiago': 'CL', 'America/Bogota': 'CO', 'America/Lima': 'PE',
  'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU',
  'Australia/Perth': 'AU', 'Pacific/Auckland': 'NZ',
  'Africa/Johannesburg': 'ZA', 'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE',
  'Africa/Addis_Ababa': 'ET', 'Africa/Accra': 'GH', 'Africa/Casablanca': 'MA',
  'Africa/Algiers': 'DZ', 'Africa/Tunis': 'TN', 'Africa/Khartoum': 'SD',
  'Africa/Mogadishu': 'SO', 'Africa/Dar_es_Salaam': 'TZ', 'Africa/Kampala': 'UG',
  'Asia/Almaty': 'KZ', 'Asia/Tashkent': 'UZ', 'Asia/Baku': 'AZ',
  'Asia/Tbilisi': 'GE', 'Asia/Yerevan': 'AM', 'Asia/Dushanbe': 'TJ',
  'Asia/Ashgabat': 'TM', 'Asia/Bishkek': 'KG', 'Asia/Ulaanbaatar': 'MN',
  'Indian/Maldives': 'MV', 'Asia/Thimphu': 'BT', 'Pacific/Fiji': 'FJ'
};

export function normalizeCountry(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX' || code === 'T1') return null;
  return code;
}

function readKey(key: string): string | null {
  try { return normalizeCountry(localStorage.getItem(key)); } catch { return null; }
}

export function getManualCountry(): string | null {
  return readKey(MANUAL_KEY);
}

export function setManualCountry(code: string | null): void {
  try {
    if (code) localStorage.setItem(MANUAL_KEY, code);
    else localStorage.removeItem(MANUAL_KEY);
  } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent(COUNTRY_EVENT)); } catch { /* ignore */ }
}

function timezoneCountry(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return (tz && TIMEZONE_COUNTRY[tz]) || null;
  } catch { return null; }
}

function languageCountry(): string | null {
  try {
    for (const lang of navigator.languages || [navigator.language]) {
      const region = new Intl.Locale(lang).region;
      const code = normalizeCountry(region || '');
      if (code) return code;
    }
  } catch { /* ignore */ }
  return null;
}

export function getInitialCountry(): string {
  return getManualCountry() || readKey(DETECTED_KEY) || timezoneCountry() ||
    languageCountry() || DEFAULT_COUNTRY;
}

export function countryName(code: string, locale = 'en'): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'region' }).of(code);
    if (name) return name;
  } catch { /* ignore */ }
  return code;
}

export function countryFlag(code: string): string {
  const c = normalizeCountry(code);
  if (!c) return '🌐';
  return String.fromCodePoint(...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

let detectionStarted = false;

async function detectFromServer(): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch('/api/geo-country', { signal: ctrl.signal, credentials: 'same-origin' });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return normalizeCountry(data?.country);
  } catch { return null; }
}

/** Current visitor country code; updates when Settings choice changes. */
export function useCountry(): string {
  const [country, setCountry] = useState<string>(() => getInitialCountry());

  useEffect(() => {
    const refresh = () => setCountry(getInitialCountry());
    window.addEventListener(COUNTRY_EVENT, refresh);
    window.addEventListener('storage', refresh);
    if (!getManualCountry() && !detectionStarted) {
      detectionStarted = true;
      detectFromServer().then((code) => {
        if (code && !getManualCountry()) {
          try { localStorage.setItem(DETECTED_KEY, code); } catch { /* ignore */ }
          setCountry(code);
          // Notify every other component so logo, flag and Settings all
          // switch to the same country at the same moment.
          try { window.dispatchEvent(new CustomEvent(COUNTRY_EVENT)); } catch { /* ignore */ }
        }
      });
    }
    return () => {
      window.removeEventListener(COUNTRY_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  return country;
}
