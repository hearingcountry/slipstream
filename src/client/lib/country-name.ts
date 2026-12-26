import { DEFAULT_LOCALE, intlLocale, type Locale } from "@/lib/i18n";

/** English country name (as the data writes it) to ISO 3166 region code. Lower-case keys. */
const REGION: Record<string, string> = {
  argentina: "AR", australia: "AU", austria: "AT", azerbaijan: "AZ", bahrain: "BH", belgium: "BE", brazil: "BR",
  canada: "CA", chile: "CL", china: "CN", colombia: "CO", czechia: "CZ", "czech republic": "CZ", denmark: "DK",
  finland: "FI", france: "FR", germany: "DE", "great britain": "GB", hungary: "HU", india: "IN", indonesia: "ID",
  ireland: "IE", italy: "IT", japan: "JP", korea: "KR", "south korea": "KR", liechtenstein: "LI", malaysia: "MY",
  mexico: "MX", monaco: "MC", morocco: "MA", netherlands: "NL", "the netherlands": "NL", holland: "NL",
  "new zealand": "NZ", poland: "PL", portugal: "PT", qatar: "QA", rhodesia: "ZW", romania: "RO", russia: "RU",
  "saudi arabia": "SA", singapore: "SG", "south africa": "ZA", spain: "ES", sweden: "SE", switzerland: "CH",
  thailand: "TH", turkey: "TR", "türkiye": "TR", turkiye: "TR", uae: "AE", "united arab emirates": "AE",
  uk: "GB", "united kingdom": "GB", usa: "US", "united states": "US", "united states of america": "US",
  uruguay: "UY", venezuela: "VE", vietnam: "VN", "viet nam": "VN", ukraine: "UA", "hong kong": "HK",
  "hong kong, china": "HK", estonia: "EE", greece: "GR", norway: "NO", israel: "IL", egypt: "EG", peru: "PE",
  luxembourg: "LU", lithuania: "LT", latvia: "LV", slovakia: "SK", slovenia: "SI", croatia: "HR", serbia: "RS",
  bulgaria: "BG", belarus: "BY", kazakhstan: "KZ", iran: "IR", pakistan: "PK", philippines: "PH", taiwan: "TW",
  "san marino": "SM", "east germany": "DE", "west germany": "DE", cuba: "CU", bolivia: "BO", ecuador: "EC", jamaica: "JM",
};

const names = new Map<string, Intl.DisplayNames | null>();

/** A country name from the data in the reader's language. English is unchanged; an unknown name, or a runtime without Intl.DisplayNames, keeps the name as written. */
export function localizeCountry(name: string | null | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (!name) return name ?? "";
  if (locale === DEFAULT_LOCALE) return name;
  const code = REGION[name.trim().toLowerCase()];
  if (!code) return name;
  try {
    const tag = intlLocale(locale);
    if (!names.has(tag)) names.set(tag, new Intl.DisplayNames(tag, { type: "region" }));
    return names.get(tag)?.of(code) ?? name;
  } catch {
    return name;
  }
}
