import { parsePhoneNumberFromString, getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js";

export type Country = { code: CountryCode; name: string; dial: string };

let cache: Country[] | null = null;
export function countries(): Country[] {
  if (cache) return cache;
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  cache = getCountries()
    .map((c) => ({ code: c, name: names.of(c) ?? c, dial: `+${getCountryCallingCode(c)}` }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return cache;
}

/** Normalizes to E.164; returns null when the number is not a valid number for the country. */
export function toE164(country: string, input: string): string | null {
  const p = parsePhoneNumberFromString(input, country as CountryCode);
  if (!p || !p.isValid()) return null;
  return p.number;
}

export function formatIntl(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}
