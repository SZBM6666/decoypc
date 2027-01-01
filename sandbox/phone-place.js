const PLACES = { us: ["310", "en"], ru: ["250", "ru"], ua: ["255", "uk"], by: ["257", "be"], kz: ["401", "kk"], az: ["400", "az"], am: ["283", "hy"], md: ["259", "ro"], kg: ["437", "ky"], de: ["262", "de"], at: ["232", "de"], ch: ["228", "de"], gb: ["234", "en"], ie: ["272", "en"], fr: ["208", "fr"], be: ["206", "nl"], nl: ["204", "nl"], es: ["214", "es"], pt: ["268", "pt"], it: ["222", "it"], gr: ["202", "el"], tr: ["286", "tr"], pl: ["260", "pl"], cz: ["230", "cs"], sk: ["231", "sk"], hu: ["216", "hu"], ro: ["226", "ro"], bg: ["284", "bg"], rs: ["220", "sr"], hr: ["219", "hr"], dk: ["238", "da"], se: ["240", "sv"], no: ["242", "no"], fi: ["244", "fi"], br: ["724", "pt"], mx: ["334", "es"], ar: ["722", "es"], co: ["732", "es"], cl: ["730", "es"], pe: ["716", "es"], ca: ["302", "en"], au: ["505", "en"], nz: ["530", "en"], za: ["655", "en"], in: ["404", "hi"], id: ["510", "in"], my: ["502", "ms"], sg: ["525", "en"], th: ["520", "th"], vn: ["452", "vi"], ph: ["515", "en"], cn: ["460", "zh"], tw: ["466", "zh"], hk: ["454", "zh"], jp: ["440", "ja"], kr: ["450", "ko"], ir: ["432", "fa"], sa: ["420", "ar"], ae: ["424", "ar"], eg: ["602", "ar"], il: ["425", "iw"], pk: ["410", "ur"], bd: ["470", "bn"] };

export function placeFor(wanted = "us") {
  const country = Object.hasOwn(PLACES, wanted) ? wanted : "us";
  const [code, language] = PLACES[country];
  return { country, language, operator: country === "us" ? "310260" : `${code}01`, code, name: country === "us" ? "T-Mobile" : "Mobile", locale: `${language}_${country.toUpperCase()}` };
}

export function askedPlace(place, mine, other) {
  if (!mine || !other || mine.length > 6 || other.length > 6) return null;
  const own = mine.toLowerCase(), wanted = other.toLowerCase();
  if (own === wanted) return null;
  if (own === place.country && Object.hasOwn(PLACES, wanted)) return wanted;
  if (own === place.language && own !== place.country) return Object.keys(PLACES).find((country) => country === wanted && PLACES[country][1] === wanted) ?? Object.keys(PLACES).find((country) => PLACES[country][1] === wanted) ?? null;
  if ((own === place.operator || own === place.code) && /^\d{3}(?:\d{2,3})?$/.test(wanted)) return Object.keys(PLACES).find((country) => PLACES[country][0] === wanted.slice(0, 3)) ?? null;
  return null;
}

const LONG = { US: "USA", RU: "RUS", UA: "UKR", BY: "BLR", KZ: "KAZ", AZ: "AZE", AM: "ARM", MD: "MDA", KG: "KGZ", DE: "DEU", AT: "AUT", CH: "CHE", GB: "GBR", IE: "IRL", FR: "FRA", BE: "BEL", NL: "NLD", ES: "ESP", PT: "PRT", IT: "ITA", GR: "GRC", TR: "TUR", PL: "POL", CZ: "CZE", SK: "SVK", HU: "HUN", RO: "ROU", BG: "BGR", RS: "SRB", HR: "HRV", DK: "DNK", SE: "SWE", NO: "NOR", FI: "FIN", BR: "BRA", MX: "MEX", AR: "ARG", CO: "COL", CL: "CHL", PE: "PER", CA: "CAN", AU: "AUS", NZ: "NZL", ZA: "ZAF", IN: "IND", ID: "IDN", MY: "MYS", SG: "SGP", TH: "THA", VN: "VNM", PH: "PHL", CN: "CHN", TW: "TWN", HK: "HKG", JP: "JPN", KR: "KOR", IR: "IRN", SA: "SAU", AE: "ARE", EG: "EGY", IL: "ISR", PK: "PAK", BD: "BGD" };
const LONG_LANGUAGE = { en: "eng", ru: "rus", uk: "ukr", be: "bel", kk: "kaz", az: "aze", hy: "hye", ro: "ron", ky: "kir", de: "deu", fr: "fra", nl: "nld", es: "spa", pt: "por", it: "ita", el: "ell", tr: "tur", pl: "pol", cs: "ces", sk: "slk", hu: "hun", bg: "bul", sr: "srp", hr: "hrv", da: "dan", sv: "swe", no: "nor", fi: "fin", hi: "hin", in: "ind", ms: "msa", th: "tha", vi: "vie", zh: "zho", ja: "jpn", ko: "kor", fa: "fas", ar: "ara", iw: "heb", ur: "urd", bn: "ben" };
const named = (type, code) => { try { return (code && new Intl.DisplayNames(["en"], { type }).of(code)) || code; } catch { return code; } };

export function placeName(value) {
  const parts = String(value ?? "").split(/[_-]/), language = parts[0].toLowerCase(), country = (parts.slice(1).find((part) => /^(?:[A-Za-z]{2}|\d{3})$/.test(part)) ?? "").toUpperCase(), script = parts.slice(1).find((part) => /^[A-Za-z]{4}$/.test(part)) ?? "";
  const words = [named("language", language), named("region", country)];
  return { language, country, script, longCountry: LONG[country] ?? "", longLanguage: LONG_LANGUAGE[language] ?? "", languageName: words[0], countryName: words[1], tag: [language || "und", script, country].filter(Boolean).join("-") };
}
