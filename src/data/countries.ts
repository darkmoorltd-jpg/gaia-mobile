// AUTO-GENERATED from the GAIA ISO 3166-1 country registry (249 assigned entries).
// Country presence means selectable, not that GAIA services are operational in that jurisdiction.
export interface CountryInfo {
  code: string; name: string; region: string; phone_prefix: string | null;
  currency: string | null; currency_symbol: string | null; currency_codes: string[];
  languages: string[]; default_language: string;
  payment_provider: 'paystack' | 'flutterwave' | 'stripe' | null;
  iso_alpha3: string; iso_numeric: string; m49_code: string; continent: string;
  subregion: string | null;
  jurisdiction_class: 'sovereign_state' | 'dependent_territory' | 'international_area' | 'unclassified';
}
export const ALL_COUNTRIES: CountryInfo[] = [
  {
    "code": "AF",
    "name": "Afghanistan",
    "region": "south_asia",
    "phone_prefix": "+93",
    "currency": "AFN",
    "currency_symbol": "؋",
    "currency_codes": [
      "AFN"
    ],
    "languages": [
      "fa",
      "ps",
      "uz",
      "tk"
    ],
    "default_language": "fa",
    "payment_provider": null,
    "iso_alpha3": "AFG",
    "iso_numeric": "004",
    "m49_code": "004",
    "continent": "AS",
    "subregion": "Southern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "AX",
    "name": "Åland Islands",
    "region": "europe",
    "phone_prefix": "+358",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "sv"
    ],
    "default_language": "sv",
    "payment_provider": null,
    "iso_alpha3": "ALA",
    "iso_numeric": "248",
    "m49_code": "248",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "AL",
    "name": "Albania",
    "region": "europe",
    "phone_prefix": "+355",
    "currency": "ALL",
    "currency_symbol": null,
    "currency_codes": [
      "ALL"
    ],
    "languages": [
      "sq",
      "el"
    ],
    "default_language": "sq",
    "payment_provider": null,
    "iso_alpha3": "ALB",
    "iso_numeric": "008",
    "m49_code": "008",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "DZ",
    "name": "Algeria",
    "region": "north_africa",
    "phone_prefix": "213",
    "currency": "DZD",
    "currency_symbol": "د.ج",
    "currency_codes": [
      "DZD"
    ],
    "languages": [
      "ar",
      "fr"
    ],
    "default_language": "ar",
    "payment_provider": "stripe",
    "iso_alpha3": "DZA",
    "iso_numeric": "012",
    "m49_code": "012",
    "continent": "AF",
    "subregion": "Northern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "AS",
    "name": "American Samoa",
    "region": "oceania",
    "phone_prefix": "+1",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "en",
      "sm",
      "to"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "ASM",
    "iso_numeric": "016",
    "m49_code": "016",
    "continent": "OC",
    "subregion": "Polynesia",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "AD",
    "name": "Andorra",
    "region": "europe",
    "phone_prefix": "+376",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "ca"
    ],
    "default_language": "ca",
    "payment_provider": null,
    "iso_alpha3": "AND",
    "iso_numeric": "020",
    "m49_code": "020",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "AO",
    "name": "Angola",
    "region": "southern_africa",
    "phone_prefix": "244",
    "currency": "AOA",
    "currency_symbol": "Kz",
    "currency_codes": [
      "AOA"
    ],
    "languages": [
      "pt"
    ],
    "default_language": "pt",
    "payment_provider": "flutterwave",
    "iso_alpha3": "AGO",
    "iso_numeric": "024",
    "m49_code": "024",
    "continent": "AF",
    "subregion": "Middle Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "AI",
    "name": "Anguilla",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "XCD",
    "currency_symbol": "$",
    "currency_codes": [
      "XCD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "AIA",
    "iso_numeric": "660",
    "m49_code": "660",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "AQ",
    "name": "Antarctica",
    "region": "other",
    "phone_prefix": "+672",
    "currency": null,
    "currency_symbol": null,
    "currency_codes": [],
    "languages": [],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "ATA",
    "iso_numeric": "010",
    "m49_code": "010",
    "continent": "AN",
    "subregion": null,
    "jurisdiction_class": "international_area"
  },
  {
    "code": "AG",
    "name": "Antigua & Barbuda",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "XCD",
    "currency_symbol": "$",
    "currency_codes": [
      "XCD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "ATG",
    "iso_numeric": "028",
    "m49_code": "028",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "AR",
    "name": "Argentina",
    "region": "south_america",
    "phone_prefix": "54",
    "currency": "ARS",
    "currency_symbol": "$",
    "currency_codes": [
      "ARS"
    ],
    "languages": [
      "es"
    ],
    "default_language": "es",
    "payment_provider": "stripe",
    "iso_alpha3": "ARG",
    "iso_numeric": "032",
    "m49_code": "032",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "AM",
    "name": "Armenia",
    "region": "middle_east",
    "phone_prefix": "+374",
    "currency": "AMD",
    "currency_symbol": "֏",
    "currency_codes": [
      "AMD"
    ],
    "languages": [
      "hy"
    ],
    "default_language": "hy",
    "payment_provider": null,
    "iso_alpha3": "ARM",
    "iso_numeric": "051",
    "m49_code": "051",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "AW",
    "name": "Aruba",
    "region": "north_america",
    "phone_prefix": "+297",
    "currency": "AWG",
    "currency_symbol": null,
    "currency_codes": [
      "AWG"
    ],
    "languages": [
      "nl",
      "pap",
      "es",
      "en"
    ],
    "default_language": "nl",
    "payment_provider": null,
    "iso_alpha3": "ABW",
    "iso_numeric": "533",
    "m49_code": "533",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "AU",
    "name": "Australia",
    "region": "oceania",
    "phone_prefix": "61",
    "currency": "AUD",
    "currency_symbol": "A$",
    "currency_codes": [
      "AUD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": "stripe",
    "iso_alpha3": "AUS",
    "iso_numeric": "036",
    "m49_code": "036",
    "continent": "OC",
    "subregion": "Australia and New Zealand",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "AT",
    "name": "Austria",
    "region": "europe",
    "phone_prefix": "43",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "de"
    ],
    "default_language": "de",
    "payment_provider": "stripe",
    "iso_alpha3": "AUT",
    "iso_numeric": "040",
    "m49_code": "040",
    "continent": "EU",
    "subregion": "Western Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "AZ",
    "name": "Azerbaijan",
    "region": "middle_east",
    "phone_prefix": "+994",
    "currency": "AZN",
    "currency_symbol": "₼",
    "currency_codes": [
      "AZN"
    ],
    "languages": [
      "az",
      "ru",
      "hy"
    ],
    "default_language": "az",
    "payment_provider": null,
    "iso_alpha3": "AZE",
    "iso_numeric": "031",
    "m49_code": "031",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BS",
    "name": "Bahamas",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "BSD",
    "currency_symbol": "$",
    "currency_codes": [
      "BSD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "BHS",
    "iso_numeric": "044",
    "m49_code": "044",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BH",
    "name": "Bahrain",
    "region": "middle_east",
    "phone_prefix": "+973",
    "currency": "BHD",
    "currency_symbol": null,
    "currency_codes": [
      "BHD"
    ],
    "languages": [
      "ar",
      "en",
      "fa",
      "ur"
    ],
    "default_language": "ar",
    "payment_provider": null,
    "iso_alpha3": "BHR",
    "iso_numeric": "048",
    "m49_code": "048",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BD",
    "name": "Bangladesh",
    "region": "south_asia",
    "phone_prefix": "880",
    "currency": "BDT",
    "currency_symbol": "৳",
    "currency_codes": [
      "BDT"
    ],
    "languages": [
      "bn"
    ],
    "default_language": "bn",
    "payment_provider": "stripe",
    "iso_alpha3": "BGD",
    "iso_numeric": "050",
    "m49_code": "050",
    "continent": "AS",
    "subregion": "Southern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BB",
    "name": "Barbados",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "BBD",
    "currency_symbol": "$",
    "currency_codes": [
      "BBD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "BRB",
    "iso_numeric": "052",
    "m49_code": "052",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BY",
    "name": "Belarus",
    "region": "europe",
    "phone_prefix": "+375",
    "currency": "BYN",
    "currency_symbol": null,
    "currency_codes": [
      "BYN"
    ],
    "languages": [
      "be",
      "ru"
    ],
    "default_language": "be",
    "payment_provider": null,
    "iso_alpha3": "BLR",
    "iso_numeric": "112",
    "m49_code": "112",
    "continent": "EU",
    "subregion": "Eastern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BE",
    "name": "Belgium",
    "region": "europe",
    "phone_prefix": "32",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "nl",
      "fr",
      "de"
    ],
    "default_language": "nl",
    "payment_provider": "stripe",
    "iso_alpha3": "BEL",
    "iso_numeric": "056",
    "m49_code": "056",
    "continent": "EU",
    "subregion": "Western Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BZ",
    "name": "Belize",
    "region": "north_america",
    "phone_prefix": "+501",
    "currency": "BZD",
    "currency_symbol": "$",
    "currency_codes": [
      "BZD"
    ],
    "languages": [
      "en",
      "es"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "BLZ",
    "iso_numeric": "084",
    "m49_code": "084",
    "continent": "NA",
    "subregion": "Central America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BJ",
    "name": "Benin",
    "region": "west_africa",
    "phone_prefix": "229",
    "currency": "XOF",
    "currency_symbol": "CFA",
    "currency_codes": [
      "XOF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "BEN",
    "iso_numeric": "204",
    "m49_code": "204",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BM",
    "name": "Bermuda",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "BMD",
    "currency_symbol": "$",
    "currency_codes": [
      "BMD"
    ],
    "languages": [
      "en",
      "pt"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "BMU",
    "iso_numeric": "060",
    "m49_code": "060",
    "continent": "NA",
    "subregion": "Northern America",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "BT",
    "name": "Bhutan",
    "region": "south_asia",
    "phone_prefix": "+975",
    "currency": null,
    "currency_symbol": null,
    "currency_codes": [
      "INR",
      "BTN"
    ],
    "languages": [
      "dz"
    ],
    "default_language": "dz",
    "payment_provider": null,
    "iso_alpha3": "BTN",
    "iso_numeric": "064",
    "m49_code": "064",
    "continent": "AS",
    "subregion": "Southern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BO",
    "name": "Bolivia",
    "region": "south_america",
    "phone_prefix": "591",
    "currency": "BOB",
    "currency_symbol": "Bs",
    "currency_codes": [
      "BOB"
    ],
    "languages": [
      "es",
      "qu",
      "ay"
    ],
    "default_language": "es",
    "payment_provider": "stripe",
    "iso_alpha3": "BOL",
    "iso_numeric": "068",
    "m49_code": "068",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BA",
    "name": "Bosnia",
    "region": "europe",
    "phone_prefix": "+387",
    "currency": "BAM",
    "currency_symbol": "KM",
    "currency_codes": [
      "BAM"
    ],
    "languages": [
      "bs",
      "hr",
      "sr"
    ],
    "default_language": "bs",
    "payment_provider": null,
    "iso_alpha3": "BIH",
    "iso_numeric": "070",
    "m49_code": "070",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BW",
    "name": "Botswana",
    "region": "southern_africa",
    "phone_prefix": "267",
    "currency": "BWP",
    "currency_symbol": "P",
    "currency_codes": [
      "BWP"
    ],
    "languages": [
      "en",
      "tn"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "BWA",
    "iso_numeric": "072",
    "m49_code": "072",
    "continent": "AF",
    "subregion": "Southern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BV",
    "name": "Bouvet Island",
    "region": "south_america",
    "phone_prefix": "+47",
    "currency": "NOK",
    "currency_symbol": "kr",
    "currency_codes": [
      "NOK"
    ],
    "languages": [],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "BVT",
    "iso_numeric": "074",
    "m49_code": "074",
    "continent": "AN",
    "subregion": "South America",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "BR",
    "name": "Brazil",
    "region": "south_america",
    "phone_prefix": "55",
    "currency": "BRL",
    "currency_symbol": "R$",
    "currency_codes": [
      "BRL"
    ],
    "languages": [
      "pt"
    ],
    "default_language": "pt",
    "payment_provider": "stripe",
    "iso_alpha3": "BRA",
    "iso_numeric": "076",
    "m49_code": "076",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "IO",
    "name": "British Indian Ocean Territory",
    "region": "east_africa",
    "phone_prefix": "+246",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "IOT",
    "iso_numeric": "086",
    "m49_code": "086",
    "continent": "AS",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "VG",
    "name": "British Virgin Islands",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "VGB",
    "iso_numeric": "092",
    "m49_code": "092",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "BN",
    "name": "Brunei",
    "region": "other",
    "phone_prefix": "+673",
    "currency": "BND",
    "currency_symbol": "$",
    "currency_codes": [
      "BND"
    ],
    "languages": [
      "ms",
      "en"
    ],
    "default_language": "ms",
    "payment_provider": null,
    "iso_alpha3": "BRN",
    "iso_numeric": "096",
    "m49_code": "096",
    "continent": "AS",
    "subregion": "South-eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BG",
    "name": "Bulgaria",
    "region": "europe",
    "phone_prefix": "359",
    "currency": "BGN",
    "currency_symbol": "лв",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "bg"
    ],
    "default_language": "bg",
    "payment_provider": "stripe",
    "iso_alpha3": "BGR",
    "iso_numeric": "100",
    "m49_code": "100",
    "continent": "EU",
    "subregion": "Eastern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BF",
    "name": "Burkina Faso",
    "region": "west_africa",
    "phone_prefix": "226",
    "currency": "XOF",
    "currency_symbol": "CFA",
    "currency_codes": [
      "XOF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "BFA",
    "iso_numeric": "854",
    "m49_code": "854",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BI",
    "name": "Burundi",
    "region": "east_africa",
    "phone_prefix": "257",
    "currency": "BIF",
    "currency_symbol": "FBu",
    "currency_codes": [
      "BIF"
    ],
    "languages": [
      "rn",
      "fr"
    ],
    "default_language": "rn",
    "payment_provider": "flutterwave",
    "iso_alpha3": "BDI",
    "iso_numeric": "108",
    "m49_code": "108",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "KH",
    "name": "Cambodia",
    "region": "southeast_asia",
    "phone_prefix": "855",
    "currency": "KHR",
    "currency_symbol": "៛",
    "currency_codes": [
      "KHR"
    ],
    "languages": [
      "km"
    ],
    "default_language": "km",
    "payment_provider": "stripe",
    "iso_alpha3": "KHM",
    "iso_numeric": "116",
    "m49_code": "116",
    "continent": "AS",
    "subregion": "South-eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CM",
    "name": "Cameroon",
    "region": "central_africa",
    "phone_prefix": "237",
    "currency": "XAF",
    "currency_symbol": "FCFA",
    "currency_codes": [
      "XAF"
    ],
    "languages": [
      "fr",
      "en"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "CMR",
    "iso_numeric": "120",
    "m49_code": "120",
    "continent": "AF",
    "subregion": "Middle Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CA",
    "name": "Canada",
    "region": "north_america",
    "phone_prefix": "1",
    "currency": "CAD",
    "currency_symbol": "C$",
    "currency_codes": [
      "CAD"
    ],
    "languages": [
      "en",
      "fr"
    ],
    "default_language": "en",
    "payment_provider": "stripe",
    "iso_alpha3": "CAN",
    "iso_numeric": "124",
    "m49_code": "124",
    "continent": "NA",
    "subregion": "Northern America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CV",
    "name": "Cape Verde",
    "region": "west_africa",
    "phone_prefix": "238",
    "currency": "CVE",
    "currency_symbol": "$",
    "currency_codes": [
      "CVE"
    ],
    "languages": [
      "pt"
    ],
    "default_language": "pt",
    "payment_provider": "flutterwave",
    "iso_alpha3": "CPV",
    "iso_numeric": "132",
    "m49_code": "132",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BQ",
    "name": "Caribbean Netherlands",
    "region": "north_america",
    "phone_prefix": "+599",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "nl",
      "pap",
      "en"
    ],
    "default_language": "nl",
    "payment_provider": null,
    "iso_alpha3": "BES",
    "iso_numeric": "535",
    "m49_code": "535",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "KY",
    "name": "Cayman Islands",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "KYD",
    "currency_symbol": "$",
    "currency_codes": [
      "KYD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "CYM",
    "iso_numeric": "136",
    "m49_code": "136",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "CF",
    "name": "Central African Republic",
    "region": "central_africa",
    "phone_prefix": "236",
    "currency": "XAF",
    "currency_symbol": "FCFA",
    "currency_codes": [
      "XAF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "CAF",
    "iso_numeric": "140",
    "m49_code": "140",
    "continent": "AF",
    "subregion": "Middle Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TD",
    "name": "Chad",
    "region": "central_africa",
    "phone_prefix": "235",
    "currency": "XAF",
    "currency_symbol": "FCFA",
    "currency_codes": [
      "XAF"
    ],
    "languages": [
      "fr",
      "ar"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "TCD",
    "iso_numeric": "148",
    "m49_code": "148",
    "continent": "AF",
    "subregion": "Middle Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CL",
    "name": "Chile",
    "region": "south_america",
    "phone_prefix": "56",
    "currency": "CLP",
    "currency_symbol": "$",
    "currency_codes": [
      "CLP"
    ],
    "languages": [
      "es"
    ],
    "default_language": "es",
    "payment_provider": "stripe",
    "iso_alpha3": "CHL",
    "iso_numeric": "152",
    "m49_code": "152",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CN",
    "name": "China",
    "region": "east_asia",
    "phone_prefix": "86",
    "currency": "CNY",
    "currency_symbol": "¥",
    "currency_codes": [
      "CNY"
    ],
    "languages": [
      "zh"
    ],
    "default_language": "zh",
    "payment_provider": "stripe",
    "iso_alpha3": "CHN",
    "iso_numeric": "156",
    "m49_code": "156",
    "continent": "AS",
    "subregion": "Eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CX",
    "name": "Christmas Island",
    "region": "oceania",
    "phone_prefix": "+61",
    "currency": "AUD",
    "currency_symbol": "$",
    "currency_codes": [
      "AUD"
    ],
    "languages": [
      "en",
      "zh",
      "ms"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "CXR",
    "iso_numeric": "162",
    "m49_code": "162",
    "continent": "OC",
    "subregion": "Australia and New Zealand",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "CC",
    "name": "Cocos Islands",
    "region": "oceania",
    "phone_prefix": "+61",
    "currency": "AUD",
    "currency_symbol": "$",
    "currency_codes": [
      "AUD"
    ],
    "languages": [
      "ms",
      "en"
    ],
    "default_language": "ms",
    "payment_provider": null,
    "iso_alpha3": "CCK",
    "iso_numeric": "166",
    "m49_code": "166",
    "continent": "AS",
    "subregion": "Australia and New Zealand",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "CO",
    "name": "Colombia",
    "region": "south_america",
    "phone_prefix": "57",
    "currency": "COP",
    "currency_symbol": "$",
    "currency_codes": [
      "COP"
    ],
    "languages": [
      "es"
    ],
    "default_language": "es",
    "payment_provider": "stripe",
    "iso_alpha3": "COL",
    "iso_numeric": "170",
    "m49_code": "170",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "KM",
    "name": "Comoros",
    "region": "east_africa",
    "phone_prefix": "+269",
    "currency": "KMF",
    "currency_symbol": "CF",
    "currency_codes": [
      "KMF"
    ],
    "languages": [
      "ar",
      "fr"
    ],
    "default_language": "ar",
    "payment_provider": null,
    "iso_alpha3": "COM",
    "iso_numeric": "174",
    "m49_code": "174",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CG",
    "name": "Congo",
    "region": "central_africa",
    "phone_prefix": "242",
    "currency": "XAF",
    "currency_symbol": "FCFA",
    "currency_codes": [
      "XAF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "COG",
    "iso_numeric": "178",
    "m49_code": "178",
    "continent": "AF",
    "subregion": "Middle Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CK",
    "name": "Cook Islands",
    "region": "oceania",
    "phone_prefix": "+682",
    "currency": "NZD",
    "currency_symbol": "$",
    "currency_codes": [
      "NZD"
    ],
    "languages": [
      "en",
      "mi"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "COK",
    "iso_numeric": "184",
    "m49_code": "184",
    "continent": "OC",
    "subregion": "Polynesia",
    "jurisdiction_class": "unclassified"
  },
  {
    "code": "CR",
    "name": "Costa Rica",
    "region": "north_america",
    "phone_prefix": "+506",
    "currency": "CRC",
    "currency_symbol": "₡",
    "currency_codes": [
      "CRC"
    ],
    "languages": [
      "es",
      "en"
    ],
    "default_language": "es",
    "payment_provider": null,
    "iso_alpha3": "CRI",
    "iso_numeric": "188",
    "m49_code": "188",
    "continent": "NA",
    "subregion": "Central America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CI",
    "name": "Cote d'Ivoire",
    "region": "west_africa",
    "phone_prefix": "225",
    "currency": "XOF",
    "currency_symbol": "CFA",
    "currency_codes": [
      "XOF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "paystack",
    "iso_alpha3": "CIV",
    "iso_numeric": "384",
    "m49_code": "384",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "HR",
    "name": "Croatia",
    "region": "europe",
    "phone_prefix": "385",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "hr"
    ],
    "default_language": "hr",
    "payment_provider": "stripe",
    "iso_alpha3": "HRV",
    "iso_numeric": "191",
    "m49_code": "191",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CU",
    "name": "Cuba",
    "region": "north_america",
    "phone_prefix": "+53",
    "currency": "CUP",
    "currency_symbol": "$",
    "currency_codes": [
      "CUP"
    ],
    "languages": [
      "es",
      "pap"
    ],
    "default_language": "es",
    "payment_provider": null,
    "iso_alpha3": "CUB",
    "iso_numeric": "192",
    "m49_code": "192",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CW",
    "name": "Curaçao",
    "region": "north_america",
    "phone_prefix": "+599",
    "currency": "XCG",
    "currency_symbol": "Cg.",
    "currency_codes": [
      "XCG"
    ],
    "languages": [
      "nl",
      "pap"
    ],
    "default_language": "nl",
    "payment_provider": null,
    "iso_alpha3": "CUW",
    "iso_numeric": "531",
    "m49_code": "531",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "CY",
    "name": "Cyprus",
    "region": "middle_east",
    "phone_prefix": "+357",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "el",
      "tr",
      "en"
    ],
    "default_language": "el",
    "payment_provider": null,
    "iso_alpha3": "CYP",
    "iso_numeric": "196",
    "m49_code": "196",
    "continent": "EU",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CZ",
    "name": "Czechia",
    "region": "europe",
    "phone_prefix": "420",
    "currency": "CZK",
    "currency_symbol": "Kč",
    "currency_codes": [
      "CZK"
    ],
    "languages": [
      "cs"
    ],
    "default_language": "cs",
    "payment_provider": "stripe",
    "iso_alpha3": "CZE",
    "iso_numeric": "203",
    "m49_code": "203",
    "continent": "EU",
    "subregion": "Eastern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "DK",
    "name": "Denmark",
    "region": "europe",
    "phone_prefix": "45",
    "currency": "DKK",
    "currency_symbol": "kr",
    "currency_codes": [
      "DKK"
    ],
    "languages": [
      "da"
    ],
    "default_language": "da",
    "payment_provider": "stripe",
    "iso_alpha3": "DNK",
    "iso_numeric": "208",
    "m49_code": "208",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "DJ",
    "name": "Djibouti",
    "region": "east_africa",
    "phone_prefix": "253",
    "currency": "DJF",
    "currency_symbol": "Fdj",
    "currency_codes": [
      "DJF"
    ],
    "languages": [
      "fr",
      "ar"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "DJI",
    "iso_numeric": "262",
    "m49_code": "262",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "DM",
    "name": "Dominica",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "XCD",
    "currency_symbol": "$",
    "currency_codes": [
      "XCD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "DMA",
    "iso_numeric": "212",
    "m49_code": "212",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "DO",
    "name": "Dominican Republic",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "DOP",
    "currency_symbol": "$",
    "currency_codes": [
      "DOP"
    ],
    "languages": [
      "es"
    ],
    "default_language": "es",
    "payment_provider": null,
    "iso_alpha3": "DOM",
    "iso_numeric": "214",
    "m49_code": "214",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CD",
    "name": "DR Congo",
    "region": "central_africa",
    "phone_prefix": "243",
    "currency": "CDF",
    "currency_symbol": "FC",
    "currency_codes": [
      "CDF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "COD",
    "iso_numeric": "180",
    "m49_code": "180",
    "continent": "AF",
    "subregion": "Middle Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "EC",
    "name": "Ecuador",
    "region": "south_america",
    "phone_prefix": "593",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "es"
    ],
    "default_language": "es",
    "payment_provider": "stripe",
    "iso_alpha3": "ECU",
    "iso_numeric": "218",
    "m49_code": "218",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "EG",
    "name": "Egypt",
    "region": "north_africa",
    "phone_prefix": "20",
    "currency": "EGP",
    "currency_symbol": "£E",
    "currency_codes": [
      "EGP"
    ],
    "languages": [
      "ar",
      "en"
    ],
    "default_language": "ar",
    "payment_provider": "stripe",
    "iso_alpha3": "EGY",
    "iso_numeric": "818",
    "m49_code": "818",
    "continent": "AF",
    "subregion": "Northern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SV",
    "name": "El Salvador",
    "region": "north_america",
    "phone_prefix": "+503",
    "currency": null,
    "currency_symbol": null,
    "currency_codes": [
      "SVC",
      "USD"
    ],
    "languages": [
      "es"
    ],
    "default_language": "es",
    "payment_provider": null,
    "iso_alpha3": "SLV",
    "iso_numeric": "222",
    "m49_code": "222",
    "continent": "NA",
    "subregion": "Central America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GQ",
    "name": "Equatorial Guinea",
    "region": "central_africa",
    "phone_prefix": "240",
    "currency": "XAF",
    "currency_symbol": "FCFA",
    "currency_codes": [
      "XAF"
    ],
    "languages": [
      "es",
      "fr"
    ],
    "default_language": "es",
    "payment_provider": "flutterwave",
    "iso_alpha3": "GNQ",
    "iso_numeric": "226",
    "m49_code": "226",
    "continent": "AF",
    "subregion": "Middle Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "ER",
    "name": "Eritrea",
    "region": "east_africa",
    "phone_prefix": "291",
    "currency": "ERN",
    "currency_symbol": "Nfk",
    "currency_codes": [
      "ERN"
    ],
    "languages": [
      "ti",
      "ar"
    ],
    "default_language": "ti",
    "payment_provider": "flutterwave",
    "iso_alpha3": "ERI",
    "iso_numeric": "232",
    "m49_code": "232",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "EE",
    "name": "Estonia",
    "region": "europe",
    "phone_prefix": "+372",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "et",
      "ru"
    ],
    "default_language": "et",
    "payment_provider": null,
    "iso_alpha3": "EST",
    "iso_numeric": "233",
    "m49_code": "233",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SZ",
    "name": "Eswatini",
    "region": "southern_africa",
    "phone_prefix": "268",
    "currency": "SZL",
    "currency_symbol": "E",
    "currency_codes": [
      "SZL"
    ],
    "languages": [
      "en",
      "ss"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "SWZ",
    "iso_numeric": "748",
    "m49_code": "748",
    "continent": "AF",
    "subregion": "Southern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "ET",
    "name": "Ethiopia",
    "region": "east_africa",
    "phone_prefix": "251",
    "currency": "ETB",
    "currency_symbol": "Br",
    "currency_codes": [
      "ETB"
    ],
    "languages": [
      "am",
      "en"
    ],
    "default_language": "am",
    "payment_provider": "flutterwave",
    "iso_alpha3": "ETH",
    "iso_numeric": "231",
    "m49_code": "231",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "FK",
    "name": "Falkland Islands",
    "region": "south_america",
    "phone_prefix": "+500",
    "currency": "FKP",
    "currency_symbol": "£",
    "currency_codes": [
      "FKP"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "FLK",
    "iso_numeric": "238",
    "m49_code": "238",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "FO",
    "name": "Faroe Islands",
    "region": "europe",
    "phone_prefix": "+298",
    "currency": "DKK",
    "currency_symbol": "kr",
    "currency_codes": [
      "DKK"
    ],
    "languages": [
      "fo",
      "da"
    ],
    "default_language": "fo",
    "payment_provider": null,
    "iso_alpha3": "FRO",
    "iso_numeric": "234",
    "m49_code": "234",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "FJ",
    "name": "Fiji",
    "region": "oceania",
    "phone_prefix": "679",
    "currency": "FJD",
    "currency_symbol": "FJ$",
    "currency_codes": [
      "FJD"
    ],
    "languages": [
      "en",
      "fj",
      "hi"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "FJI",
    "iso_numeric": "242",
    "m49_code": "242",
    "continent": "OC",
    "subregion": "Melanesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "FI",
    "name": "Finland",
    "region": "europe",
    "phone_prefix": "358",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fi",
      "sv"
    ],
    "default_language": "fi",
    "payment_provider": "stripe",
    "iso_alpha3": "FIN",
    "iso_numeric": "246",
    "m49_code": "246",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "FR",
    "name": "France",
    "region": "europe",
    "phone_prefix": "33",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "stripe",
    "iso_alpha3": "FRA",
    "iso_numeric": "250",
    "m49_code": "250",
    "continent": "EU",
    "subregion": "Western Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GF",
    "name": "French Guiana",
    "region": "south_america",
    "phone_prefix": "+594",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "GUF",
    "iso_numeric": "254",
    "m49_code": "254",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "PF",
    "name": "French Polynesia",
    "region": "oceania",
    "phone_prefix": "+689",
    "currency": "XPF",
    "currency_symbol": "CFPF",
    "currency_codes": [
      "XPF"
    ],
    "languages": [
      "fr",
      "ty"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "PYF",
    "iso_numeric": "258",
    "m49_code": "258",
    "continent": "OC",
    "subregion": "Polynesia",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "TF",
    "name": "French Southern Territories",
    "region": "east_africa",
    "phone_prefix": "+262",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "ATF",
    "iso_numeric": "260",
    "m49_code": "260",
    "continent": "AN",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "GA",
    "name": "Gabon",
    "region": "central_africa",
    "phone_prefix": "241",
    "currency": "XAF",
    "currency_symbol": "FCFA",
    "currency_codes": [
      "XAF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "GAB",
    "iso_numeric": "266",
    "m49_code": "266",
    "continent": "AF",
    "subregion": "Middle Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GM",
    "name": "Gambia",
    "region": "west_africa",
    "phone_prefix": "220",
    "currency": "GMD",
    "currency_symbol": "D",
    "currency_codes": [
      "GMD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "GMB",
    "iso_numeric": "270",
    "m49_code": "270",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GE",
    "name": "Georgia",
    "region": "middle_east",
    "phone_prefix": "+995",
    "currency": "GEL",
    "currency_symbol": "₾",
    "currency_codes": [
      "GEL"
    ],
    "languages": [
      "ka",
      "ru",
      "hy",
      "az"
    ],
    "default_language": "ka",
    "payment_provider": null,
    "iso_alpha3": "GEO",
    "iso_numeric": "268",
    "m49_code": "268",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "DE",
    "name": "Germany",
    "region": "europe",
    "phone_prefix": "49",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "de"
    ],
    "default_language": "de",
    "payment_provider": "stripe",
    "iso_alpha3": "DEU",
    "iso_numeric": "276",
    "m49_code": "276",
    "continent": "EU",
    "subregion": "Western Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GH",
    "name": "Ghana",
    "region": "west_africa",
    "phone_prefix": "233",
    "currency": "GHS",
    "currency_symbol": "₵",
    "currency_codes": [
      "GHS"
    ],
    "languages": [
      "en",
      "tw",
      "ha"
    ],
    "default_language": "en",
    "payment_provider": "paystack",
    "iso_alpha3": "GHA",
    "iso_numeric": "288",
    "m49_code": "288",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GI",
    "name": "Gibraltar",
    "region": "europe",
    "phone_prefix": "+350",
    "currency": "GIP",
    "currency_symbol": "£",
    "currency_codes": [
      "GIP"
    ],
    "languages": [
      "en",
      "es",
      "it",
      "pt"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "GIB",
    "iso_numeric": "292",
    "m49_code": "292",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "GR",
    "name": "Greece",
    "region": "europe",
    "phone_prefix": "30",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "el"
    ],
    "default_language": "el",
    "payment_provider": "stripe",
    "iso_alpha3": "GRC",
    "iso_numeric": "300",
    "m49_code": "300",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GL",
    "name": "Greenland",
    "region": "north_america",
    "phone_prefix": "+299",
    "currency": "DKK",
    "currency_symbol": "kr",
    "currency_codes": [
      "DKK"
    ],
    "languages": [
      "kl",
      "da",
      "en"
    ],
    "default_language": "kl",
    "payment_provider": null,
    "iso_alpha3": "GRL",
    "iso_numeric": "304",
    "m49_code": "304",
    "continent": "NA",
    "subregion": "Northern America",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "GD",
    "name": "Grenada",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "XCD",
    "currency_symbol": "$",
    "currency_codes": [
      "XCD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "GRD",
    "iso_numeric": "308",
    "m49_code": "308",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GP",
    "name": "Guadeloupe",
    "region": "north_america",
    "phone_prefix": "+590",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "GLP",
    "iso_numeric": "312",
    "m49_code": "312",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "GU",
    "name": "Guam",
    "region": "oceania",
    "phone_prefix": "+1",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "en",
      "ch"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "GUM",
    "iso_numeric": "316",
    "m49_code": "316",
    "continent": "OC",
    "subregion": "Micronesia",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "GT",
    "name": "Guatemala",
    "region": "north_america",
    "phone_prefix": "+502",
    "currency": "GTQ",
    "currency_symbol": "Q",
    "currency_codes": [
      "GTQ"
    ],
    "languages": [
      "es"
    ],
    "default_language": "es",
    "payment_provider": null,
    "iso_alpha3": "GTM",
    "iso_numeric": "320",
    "m49_code": "320",
    "continent": "NA",
    "subregion": "Central America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GG",
    "name": "Guernsey",
    "region": "europe",
    "phone_prefix": "+44",
    "currency": "GBP",
    "currency_symbol": "£",
    "currency_codes": [
      "GBP"
    ],
    "languages": [
      "en",
      "nrf"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "GGY",
    "iso_numeric": "831",
    "m49_code": "831",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "unclassified"
  },
  {
    "code": "GN",
    "name": "Guinea",
    "region": "west_africa",
    "phone_prefix": "224",
    "currency": "GNF",
    "currency_symbol": "FG",
    "currency_codes": [
      "GNF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "GIN",
    "iso_numeric": "324",
    "m49_code": "324",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GW",
    "name": "Guinea-Bissau",
    "region": "west_africa",
    "phone_prefix": "245",
    "currency": "XOF",
    "currency_symbol": "CFA",
    "currency_codes": [
      "XOF"
    ],
    "languages": [
      "pt"
    ],
    "default_language": "pt",
    "payment_provider": "flutterwave",
    "iso_alpha3": "GNB",
    "iso_numeric": "624",
    "m49_code": "624",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GY",
    "name": "Guyana",
    "region": "south_america",
    "phone_prefix": "+592",
    "currency": "GYD",
    "currency_symbol": "$",
    "currency_codes": [
      "GYD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "GUY",
    "iso_numeric": "328",
    "m49_code": "328",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "HT",
    "name": "Haiti",
    "region": "north_america",
    "phone_prefix": "+509",
    "currency": null,
    "currency_symbol": null,
    "currency_codes": [
      "HTG",
      "USD"
    ],
    "languages": [
      "ht",
      "fr"
    ],
    "default_language": "ht",
    "payment_provider": null,
    "iso_alpha3": "HTI",
    "iso_numeric": "332",
    "m49_code": "332",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "HM",
    "name": "Heard & McDonald Islands",
    "region": "oceania",
    "phone_prefix": "+672",
    "currency": "AUD",
    "currency_symbol": "$",
    "currency_codes": [
      "AUD"
    ],
    "languages": [],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "HMD",
    "iso_numeric": "334",
    "m49_code": "334",
    "continent": "AN",
    "subregion": "Australia and New Zealand",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "HN",
    "name": "Honduras",
    "region": "north_america",
    "phone_prefix": "+504",
    "currency": "HNL",
    "currency_symbol": "L",
    "currency_codes": [
      "HNL"
    ],
    "languages": [
      "es",
      "cab",
      "miq"
    ],
    "default_language": "es",
    "payment_provider": null,
    "iso_alpha3": "HND",
    "iso_numeric": "340",
    "m49_code": "340",
    "continent": "NA",
    "subregion": "Central America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "HK",
    "name": "Hong Kong",
    "region": "east_asia",
    "phone_prefix": "+852",
    "currency": "HKD",
    "currency_symbol": "$",
    "currency_codes": [
      "HKD"
    ],
    "languages": [
      "zh",
      "yue",
      "en"
    ],
    "default_language": "zh",
    "payment_provider": null,
    "iso_alpha3": "HKG",
    "iso_numeric": "344",
    "m49_code": "344",
    "continent": "AS",
    "subregion": "Eastern Asia",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "HU",
    "name": "Hungary",
    "region": "europe",
    "phone_prefix": "36",
    "currency": "HUF",
    "currency_symbol": "Ft",
    "currency_codes": [
      "HUF"
    ],
    "languages": [
      "hu"
    ],
    "default_language": "hu",
    "payment_provider": "stripe",
    "iso_alpha3": "HUN",
    "iso_numeric": "348",
    "m49_code": "348",
    "continent": "EU",
    "subregion": "Eastern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "IS",
    "name": "Iceland",
    "region": "europe",
    "phone_prefix": "+354",
    "currency": "ISK",
    "currency_symbol": "kr",
    "currency_codes": [
      "ISK"
    ],
    "languages": [
      "is",
      "en",
      "de",
      "da",
      "sv",
      "no"
    ],
    "default_language": "is",
    "payment_provider": null,
    "iso_alpha3": "ISL",
    "iso_numeric": "352",
    "m49_code": "352",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "IN",
    "name": "India",
    "region": "south_asia",
    "phone_prefix": "91",
    "currency": "INR",
    "currency_symbol": "₹",
    "currency_codes": [
      "INR"
    ],
    "languages": [
      "hi",
      "en",
      "ta",
      "te",
      "bn",
      "mr",
      "gu",
      "kn",
      "ml",
      "pa"
    ],
    "default_language": "en",
    "payment_provider": "stripe",
    "iso_alpha3": "IND",
    "iso_numeric": "356",
    "m49_code": "356",
    "continent": "AS",
    "subregion": "Southern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "ID",
    "name": "Indonesia",
    "region": "southeast_asia",
    "phone_prefix": "62",
    "currency": "IDR",
    "currency_symbol": "Rp",
    "currency_codes": [
      "IDR"
    ],
    "languages": [
      "id"
    ],
    "default_language": "id",
    "payment_provider": "stripe",
    "iso_alpha3": "IDN",
    "iso_numeric": "360",
    "m49_code": "360",
    "continent": "AS",
    "subregion": "South-eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "IR",
    "name": "Iran",
    "region": "middle_east",
    "phone_prefix": "98",
    "currency": "IRR",
    "currency_symbol": "﷼",
    "currency_codes": [
      "IRR"
    ],
    "languages": [
      "fa"
    ],
    "default_language": "fa",
    "payment_provider": "stripe",
    "iso_alpha3": "IRN",
    "iso_numeric": "364",
    "m49_code": "364",
    "continent": "AS",
    "subregion": "Southern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "IQ",
    "name": "Iraq",
    "region": "middle_east",
    "phone_prefix": "964",
    "currency": "IQD",
    "currency_symbol": "ع.د",
    "currency_codes": [
      "IQD"
    ],
    "languages": [
      "ar",
      "ku"
    ],
    "default_language": "ar",
    "payment_provider": "stripe",
    "iso_alpha3": "IRQ",
    "iso_numeric": "368",
    "m49_code": "368",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "IE",
    "name": "Ireland",
    "region": "europe",
    "phone_prefix": "353",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "en",
      "ga"
    ],
    "default_language": "en",
    "payment_provider": "stripe",
    "iso_alpha3": "IRL",
    "iso_numeric": "372",
    "m49_code": "372",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "IM",
    "name": "Isle of Man",
    "region": "europe",
    "phone_prefix": "+44",
    "currency": "GBP",
    "currency_symbol": "£",
    "currency_codes": [
      "GBP"
    ],
    "languages": [
      "en",
      "gv"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "IMN",
    "iso_numeric": "833",
    "m49_code": "833",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "unclassified"
  },
  {
    "code": "IL",
    "name": "Israel",
    "region": "middle_east",
    "phone_prefix": "972",
    "currency": "ILS",
    "currency_symbol": "₪",
    "currency_codes": [
      "ILS"
    ],
    "languages": [
      "he",
      "ar"
    ],
    "default_language": "he",
    "payment_provider": "stripe",
    "iso_alpha3": "ISR",
    "iso_numeric": "376",
    "m49_code": "376",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "IT",
    "name": "Italy",
    "region": "europe",
    "phone_prefix": "39",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "it"
    ],
    "default_language": "it",
    "payment_provider": "stripe",
    "iso_alpha3": "ITA",
    "iso_numeric": "380",
    "m49_code": "380",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "JM",
    "name": "Jamaica",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "JMD",
    "currency_symbol": "$",
    "currency_codes": [
      "JMD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "JAM",
    "iso_numeric": "388",
    "m49_code": "388",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "JP",
    "name": "Japan",
    "region": "east_asia",
    "phone_prefix": "81",
    "currency": "JPY",
    "currency_symbol": "¥",
    "currency_codes": [
      "JPY"
    ],
    "languages": [
      "ja"
    ],
    "default_language": "ja",
    "payment_provider": "stripe",
    "iso_alpha3": "JPN",
    "iso_numeric": "392",
    "m49_code": "392",
    "continent": "AS",
    "subregion": "Eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "JE",
    "name": "Jersey",
    "region": "europe",
    "phone_prefix": "+44",
    "currency": "GBP",
    "currency_symbol": "£",
    "currency_codes": [
      "GBP"
    ],
    "languages": [
      "en",
      "fr",
      "nrf"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "JEY",
    "iso_numeric": "832",
    "m49_code": "832",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "unclassified"
  },
  {
    "code": "JO",
    "name": "Jordan",
    "region": "middle_east",
    "phone_prefix": "962",
    "currency": "JOD",
    "currency_symbol": "د.ا",
    "currency_codes": [
      "JOD"
    ],
    "languages": [
      "ar"
    ],
    "default_language": "ar",
    "payment_provider": "stripe",
    "iso_alpha3": "JOR",
    "iso_numeric": "400",
    "m49_code": "400",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "KZ",
    "name": "Kazakhstan",
    "region": "central_asia",
    "phone_prefix": "+7",
    "currency": "KZT",
    "currency_symbol": "₸",
    "currency_codes": [
      "KZT"
    ],
    "languages": [
      "kk",
      "ru"
    ],
    "default_language": "kk",
    "payment_provider": null,
    "iso_alpha3": "KAZ",
    "iso_numeric": "398",
    "m49_code": "398",
    "continent": "AS",
    "subregion": "Central Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "KE",
    "name": "Kenya",
    "region": "east_africa",
    "phone_prefix": "254",
    "currency": "KES",
    "currency_symbol": "KSh",
    "currency_codes": [
      "KES"
    ],
    "languages": [
      "en",
      "sw"
    ],
    "default_language": "en",
    "payment_provider": "paystack",
    "iso_alpha3": "KEN",
    "iso_numeric": "404",
    "m49_code": "404",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "KI",
    "name": "Kiribati",
    "region": "oceania",
    "phone_prefix": "+686",
    "currency": "AUD",
    "currency_symbol": "$",
    "currency_codes": [
      "AUD"
    ],
    "languages": [
      "en",
      "gil"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "KIR",
    "iso_numeric": "296",
    "m49_code": "296",
    "continent": "OC",
    "subregion": "Micronesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "KW",
    "name": "Kuwait",
    "region": "middle_east",
    "phone_prefix": "+965",
    "currency": "KWD",
    "currency_symbol": null,
    "currency_codes": [
      "KWD"
    ],
    "languages": [
      "ar",
      "en"
    ],
    "default_language": "ar",
    "payment_provider": null,
    "iso_alpha3": "KWT",
    "iso_numeric": "414",
    "m49_code": "414",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "KG",
    "name": "Kyrgyzstan",
    "region": "central_asia",
    "phone_prefix": "+996",
    "currency": "KGS",
    "currency_symbol": "⃀",
    "currency_codes": [
      "KGS"
    ],
    "languages": [
      "ky",
      "uz",
      "ru"
    ],
    "default_language": "ky",
    "payment_provider": null,
    "iso_alpha3": "KGZ",
    "iso_numeric": "417",
    "m49_code": "417",
    "continent": "AS",
    "subregion": "Central Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "LA",
    "name": "Laos",
    "region": "southeast_asia",
    "phone_prefix": "856",
    "currency": "LAK",
    "currency_symbol": "₭",
    "currency_codes": [
      "LAK"
    ],
    "languages": [
      "lo"
    ],
    "default_language": "lo",
    "payment_provider": "stripe",
    "iso_alpha3": "LAO",
    "iso_numeric": "418",
    "m49_code": "418",
    "continent": "AS",
    "subregion": "South-eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "LV",
    "name": "Latvia",
    "region": "europe",
    "phone_prefix": "+371",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "lv",
      "ru",
      "lt"
    ],
    "default_language": "lv",
    "payment_provider": null,
    "iso_alpha3": "LVA",
    "iso_numeric": "428",
    "m49_code": "428",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "LB",
    "name": "Lebanon",
    "region": "middle_east",
    "phone_prefix": "+961",
    "currency": "LBP",
    "currency_symbol": "L£",
    "currency_codes": [
      "LBP"
    ],
    "languages": [
      "ar",
      "fr",
      "en",
      "hy"
    ],
    "default_language": "ar",
    "payment_provider": null,
    "iso_alpha3": "LBN",
    "iso_numeric": "422",
    "m49_code": "422",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "LS",
    "name": "Lesotho",
    "region": "southern_africa",
    "phone_prefix": "266",
    "currency": null,
    "currency_symbol": null,
    "currency_codes": [
      "LSL",
      "ZAR"
    ],
    "languages": [
      "en",
      "st"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "LSO",
    "iso_numeric": "426",
    "m49_code": "426",
    "continent": "AF",
    "subregion": "Southern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "LR",
    "name": "Liberia",
    "region": "west_africa",
    "phone_prefix": "231",
    "currency": "LRD",
    "currency_symbol": "L$",
    "currency_codes": [
      "LRD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "LBR",
    "iso_numeric": "430",
    "m49_code": "430",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "LY",
    "name": "Libya",
    "region": "north_africa",
    "phone_prefix": "218",
    "currency": "LYD",
    "currency_symbol": "ل.د",
    "currency_codes": [
      "LYD"
    ],
    "languages": [
      "ar"
    ],
    "default_language": "ar",
    "payment_provider": "stripe",
    "iso_alpha3": "LBY",
    "iso_numeric": "434",
    "m49_code": "434",
    "continent": "AF",
    "subregion": "Northern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "LI",
    "name": "Liechtenstein",
    "region": "europe",
    "phone_prefix": "+423",
    "currency": "CHF",
    "currency_symbol": "Fr.",
    "currency_codes": [
      "CHF"
    ],
    "languages": [
      "de"
    ],
    "default_language": "de",
    "payment_provider": null,
    "iso_alpha3": "LIE",
    "iso_numeric": "438",
    "m49_code": "438",
    "continent": "EU",
    "subregion": "Western Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "LT",
    "name": "Lithuania",
    "region": "europe",
    "phone_prefix": "+370",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "lt",
      "ru",
      "pl"
    ],
    "default_language": "lt",
    "payment_provider": null,
    "iso_alpha3": "LTU",
    "iso_numeric": "440",
    "m49_code": "440",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "LU",
    "name": "Luxembourg",
    "region": "europe",
    "phone_prefix": "+352",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "lb",
      "de",
      "fr"
    ],
    "default_language": "lb",
    "payment_provider": null,
    "iso_alpha3": "LUX",
    "iso_numeric": "442",
    "m49_code": "442",
    "continent": "EU",
    "subregion": "Western Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MO",
    "name": "Macao",
    "region": "east_asia",
    "phone_prefix": "+853",
    "currency": "MOP",
    "currency_symbol": null,
    "currency_codes": [
      "MOP"
    ],
    "languages": [
      "zh",
      "pt"
    ],
    "default_language": "zh",
    "payment_provider": null,
    "iso_alpha3": "MAC",
    "iso_numeric": "446",
    "m49_code": "446",
    "continent": "AS",
    "subregion": "Eastern Asia",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "MG",
    "name": "Madagascar",
    "region": "east_africa",
    "phone_prefix": "261",
    "currency": "MGA",
    "currency_symbol": "Ar",
    "currency_codes": [
      "MGA"
    ],
    "languages": [
      "mg",
      "fr"
    ],
    "default_language": "mg",
    "payment_provider": "flutterwave",
    "iso_alpha3": "MDG",
    "iso_numeric": "450",
    "m49_code": "450",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MW",
    "name": "Malawi",
    "region": "southern_africa",
    "phone_prefix": "265",
    "currency": "MWK",
    "currency_symbol": "MK",
    "currency_codes": [
      "MWK"
    ],
    "languages": [
      "en",
      "ny"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "MWI",
    "iso_numeric": "454",
    "m49_code": "454",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MY",
    "name": "Malaysia",
    "region": "southeast_asia",
    "phone_prefix": "60",
    "currency": "MYR",
    "currency_symbol": "RM",
    "currency_codes": [
      "MYR"
    ],
    "languages": [
      "ms",
      "en"
    ],
    "default_language": "ms",
    "payment_provider": "stripe",
    "iso_alpha3": "MYS",
    "iso_numeric": "458",
    "m49_code": "458",
    "continent": "AS",
    "subregion": "South-eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MV",
    "name": "Maldives",
    "region": "south_asia",
    "phone_prefix": "+960",
    "currency": "MVR",
    "currency_symbol": null,
    "currency_codes": [
      "MVR"
    ],
    "languages": [
      "dv",
      "en"
    ],
    "default_language": "dv",
    "payment_provider": null,
    "iso_alpha3": "MDV",
    "iso_numeric": "462",
    "m49_code": "462",
    "continent": "AS",
    "subregion": "Southern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "ML",
    "name": "Mali",
    "region": "west_africa",
    "phone_prefix": "223",
    "currency": "XOF",
    "currency_symbol": "CFA",
    "currency_codes": [
      "XOF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "MLI",
    "iso_numeric": "466",
    "m49_code": "466",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MT",
    "name": "Malta",
    "region": "europe",
    "phone_prefix": "+356",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "mt",
      "en"
    ],
    "default_language": "mt",
    "payment_provider": null,
    "iso_alpha3": "MLT",
    "iso_numeric": "470",
    "m49_code": "470",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MH",
    "name": "Marshall Islands",
    "region": "oceania",
    "phone_prefix": "+692",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "mh",
      "en"
    ],
    "default_language": "mh",
    "payment_provider": null,
    "iso_alpha3": "MHL",
    "iso_numeric": "584",
    "m49_code": "584",
    "continent": "OC",
    "subregion": "Micronesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MQ",
    "name": "Martinique",
    "region": "north_america",
    "phone_prefix": "+596",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "MTQ",
    "iso_numeric": "474",
    "m49_code": "474",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "MR",
    "name": "Mauritania",
    "region": "west_africa",
    "phone_prefix": "222",
    "currency": "MRU",
    "currency_symbol": "UM",
    "currency_codes": [
      "MRU"
    ],
    "languages": [
      "ar",
      "fr"
    ],
    "default_language": "ar",
    "payment_provider": "flutterwave",
    "iso_alpha3": "MRT",
    "iso_numeric": "478",
    "m49_code": "478",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MU",
    "name": "Mauritius",
    "region": "southern_africa",
    "phone_prefix": "230",
    "currency": "MUR",
    "currency_symbol": "Rs",
    "currency_codes": [
      "MUR"
    ],
    "languages": [
      "en",
      "fr"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "MUS",
    "iso_numeric": "480",
    "m49_code": "480",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "YT",
    "name": "Mayotte",
    "region": "east_africa",
    "phone_prefix": "+262",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "MYT",
    "iso_numeric": "175",
    "m49_code": "175",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "MX",
    "name": "Mexico",
    "region": "north_america",
    "phone_prefix": "52",
    "currency": "MXN",
    "currency_symbol": "$",
    "currency_codes": [
      "MXN"
    ],
    "languages": [
      "es"
    ],
    "default_language": "es",
    "payment_provider": "stripe",
    "iso_alpha3": "MEX",
    "iso_numeric": "484",
    "m49_code": "484",
    "continent": "NA",
    "subregion": "Central America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "FM",
    "name": "Micronesia",
    "region": "oceania",
    "phone_prefix": "+691",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "en",
      "chk",
      "pon",
      "yap",
      "kos",
      "uli",
      "woe",
      "nkr",
      "kpg"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "FSM",
    "iso_numeric": "583",
    "m49_code": "583",
    "continent": "OC",
    "subregion": "Micronesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MD",
    "name": "Moldova",
    "region": "europe",
    "phone_prefix": "+373",
    "currency": "MDL",
    "currency_symbol": null,
    "currency_codes": [
      "MDL"
    ],
    "languages": [
      "ro",
      "ru",
      "gag",
      "tr"
    ],
    "default_language": "ro",
    "payment_provider": null,
    "iso_alpha3": "MDA",
    "iso_numeric": "498",
    "m49_code": "498",
    "continent": "EU",
    "subregion": "Eastern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MC",
    "name": "Monaco",
    "region": "europe",
    "phone_prefix": "+377",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fr",
      "en",
      "it"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "MCO",
    "iso_numeric": "492",
    "m49_code": "492",
    "continent": "EU",
    "subregion": "Western Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MN",
    "name": "Mongolia",
    "region": "east_asia",
    "phone_prefix": "+976",
    "currency": "MNT",
    "currency_symbol": "₮",
    "currency_codes": [
      "MNT"
    ],
    "languages": [
      "mn",
      "ru"
    ],
    "default_language": "mn",
    "payment_provider": null,
    "iso_alpha3": "MNG",
    "iso_numeric": "496",
    "m49_code": "496",
    "continent": "AS",
    "subregion": "Eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "ME",
    "name": "Montenegro",
    "region": "europe",
    "phone_prefix": "+382",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "sr",
      "hu",
      "bs",
      "sq",
      "hr",
      "rom"
    ],
    "default_language": "sr",
    "payment_provider": null,
    "iso_alpha3": "MNE",
    "iso_numeric": "499",
    "m49_code": "499",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MS",
    "name": "Montserrat",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "XCD",
    "currency_symbol": "$",
    "currency_codes": [
      "XCD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "MSR",
    "iso_numeric": "500",
    "m49_code": "500",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "MA",
    "name": "Morocco",
    "region": "north_africa",
    "phone_prefix": "212",
    "currency": "MAD",
    "currency_symbol": "د.م.",
    "currency_codes": [
      "MAD"
    ],
    "languages": [
      "ar",
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "stripe",
    "iso_alpha3": "MAR",
    "iso_numeric": "504",
    "m49_code": "504",
    "continent": "AF",
    "subregion": "Northern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MZ",
    "name": "Mozambique",
    "region": "southern_africa",
    "phone_prefix": "258",
    "currency": "MZN",
    "currency_symbol": "MT",
    "currency_codes": [
      "MZN"
    ],
    "languages": [
      "pt"
    ],
    "default_language": "pt",
    "payment_provider": "flutterwave",
    "iso_alpha3": "MOZ",
    "iso_numeric": "508",
    "m49_code": "508",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MM",
    "name": "Myanmar",
    "region": "southeast_asia",
    "phone_prefix": "95",
    "currency": "MMK",
    "currency_symbol": "K",
    "currency_codes": [
      "MMK"
    ],
    "languages": [
      "my"
    ],
    "default_language": "my",
    "payment_provider": "stripe",
    "iso_alpha3": "MMR",
    "iso_numeric": "104",
    "m49_code": "104",
    "continent": "AS",
    "subregion": "South-eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "NA",
    "name": "Namibia",
    "region": "southern_africa",
    "phone_prefix": "264",
    "currency": null,
    "currency_symbol": null,
    "currency_codes": [
      "NAD",
      "ZAR"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "NAM",
    "iso_numeric": "516",
    "m49_code": "516",
    "continent": "AF",
    "subregion": "Southern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "NR",
    "name": "Nauru",
    "region": "oceania",
    "phone_prefix": "+674",
    "currency": "AUD",
    "currency_symbol": "$",
    "currency_codes": [
      "AUD"
    ],
    "languages": [
      "na",
      "en"
    ],
    "default_language": "na",
    "payment_provider": null,
    "iso_alpha3": "NRU",
    "iso_numeric": "520",
    "m49_code": "520",
    "continent": "OC",
    "subregion": "Micronesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "NP",
    "name": "Nepal",
    "region": "south_asia",
    "phone_prefix": "977",
    "currency": "NPR",
    "currency_symbol": "Rs",
    "currency_codes": [
      "NPR"
    ],
    "languages": [
      "ne"
    ],
    "default_language": "ne",
    "payment_provider": "stripe",
    "iso_alpha3": "NPL",
    "iso_numeric": "524",
    "m49_code": "524",
    "continent": "AS",
    "subregion": "Southern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "NL",
    "name": "Netherlands",
    "region": "europe",
    "phone_prefix": "31",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "nl"
    ],
    "default_language": "nl",
    "payment_provider": "stripe",
    "iso_alpha3": "NLD",
    "iso_numeric": "528",
    "m49_code": "528",
    "continent": "EU",
    "subregion": "Western Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "NC",
    "name": "New Caledonia",
    "region": "oceania",
    "phone_prefix": "+687",
    "currency": "XPF",
    "currency_symbol": "CFPF",
    "currency_codes": [
      "XPF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "NCL",
    "iso_numeric": "540",
    "m49_code": "540",
    "continent": "OC",
    "subregion": "Melanesia",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "NZ",
    "name": "New Zealand",
    "region": "oceania",
    "phone_prefix": "64",
    "currency": "NZD",
    "currency_symbol": "NZ$",
    "currency_codes": [
      "NZD"
    ],
    "languages": [
      "en",
      "mi"
    ],
    "default_language": "en",
    "payment_provider": "stripe",
    "iso_alpha3": "NZL",
    "iso_numeric": "554",
    "m49_code": "554",
    "continent": "OC",
    "subregion": "Australia and New Zealand",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "NI",
    "name": "Nicaragua",
    "region": "north_america",
    "phone_prefix": "+505",
    "currency": "NIO",
    "currency_symbol": "C$",
    "currency_codes": [
      "NIO"
    ],
    "languages": [
      "es",
      "en"
    ],
    "default_language": "es",
    "payment_provider": null,
    "iso_alpha3": "NIC",
    "iso_numeric": "558",
    "m49_code": "558",
    "continent": "NA",
    "subregion": "Central America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "NE",
    "name": "Niger",
    "region": "west_africa",
    "phone_prefix": "227",
    "currency": "XOF",
    "currency_symbol": "CFA",
    "currency_codes": [
      "XOF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "NER",
    "iso_numeric": "562",
    "m49_code": "562",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "NG",
    "name": "Nigeria",
    "region": "west_africa",
    "phone_prefix": "234",
    "currency": "NGN",
    "currency_symbol": "₦",
    "currency_codes": [
      "NGN"
    ],
    "languages": [
      "en",
      "ha",
      "yo",
      "ig",
      "pcm"
    ],
    "default_language": "en",
    "payment_provider": "paystack",
    "iso_alpha3": "NGA",
    "iso_numeric": "566",
    "m49_code": "566",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "NU",
    "name": "Niue",
    "region": "oceania",
    "phone_prefix": "+683",
    "currency": "NZD",
    "currency_symbol": "$",
    "currency_codes": [
      "NZD"
    ],
    "languages": [
      "niu",
      "en"
    ],
    "default_language": "niu",
    "payment_provider": null,
    "iso_alpha3": "NIU",
    "iso_numeric": "570",
    "m49_code": "570",
    "continent": "OC",
    "subregion": "Polynesia",
    "jurisdiction_class": "unclassified"
  },
  {
    "code": "NF",
    "name": "Norfolk Island",
    "region": "oceania",
    "phone_prefix": "+672",
    "currency": "AUD",
    "currency_symbol": "$",
    "currency_codes": [
      "AUD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "NFK",
    "iso_numeric": "574",
    "m49_code": "574",
    "continent": "OC",
    "subregion": "Australia and New Zealand",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "KP",
    "name": "North Korea",
    "region": "east_asia",
    "phone_prefix": "+850",
    "currency": "KPW",
    "currency_symbol": "₩",
    "currency_codes": [
      "KPW"
    ],
    "languages": [
      "ko"
    ],
    "default_language": "ko",
    "payment_provider": null,
    "iso_alpha3": "PRK",
    "iso_numeric": "408",
    "m49_code": "408",
    "continent": "AS",
    "subregion": "Eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MK",
    "name": "North Macedonia",
    "region": "europe",
    "phone_prefix": "+389",
    "currency": "MKD",
    "currency_symbol": null,
    "currency_codes": [
      "MKD"
    ],
    "languages": [
      "mk",
      "sq",
      "tr",
      "rmm",
      "sr"
    ],
    "default_language": "mk",
    "payment_provider": null,
    "iso_alpha3": "MKD",
    "iso_numeric": "807",
    "m49_code": "807",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MP",
    "name": "Northern Mariana Islands",
    "region": "oceania",
    "phone_prefix": "+1",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "fil",
      "tl",
      "zh",
      "ch",
      "en"
    ],
    "default_language": "fil",
    "payment_provider": null,
    "iso_alpha3": "MNP",
    "iso_numeric": "580",
    "m49_code": "580",
    "continent": "OC",
    "subregion": "Micronesia",
    "jurisdiction_class": "unclassified"
  },
  {
    "code": "NO",
    "name": "Norway",
    "region": "europe",
    "phone_prefix": "47",
    "currency": "NOK",
    "currency_symbol": "kr",
    "currency_codes": [
      "NOK"
    ],
    "languages": [
      "no"
    ],
    "default_language": "no",
    "payment_provider": "stripe",
    "iso_alpha3": "NOR",
    "iso_numeric": "578",
    "m49_code": "578",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "OM",
    "name": "Oman",
    "region": "middle_east",
    "phone_prefix": "+968",
    "currency": "OMR",
    "currency_symbol": null,
    "currency_codes": [
      "OMR"
    ],
    "languages": [
      "ar",
      "en",
      "bal",
      "ur"
    ],
    "default_language": "ar",
    "payment_provider": null,
    "iso_alpha3": "OMN",
    "iso_numeric": "512",
    "m49_code": "512",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "PK",
    "name": "Pakistan",
    "region": "south_asia",
    "phone_prefix": "92",
    "currency": "PKR",
    "currency_symbol": "₨",
    "currency_codes": [
      "PKR"
    ],
    "languages": [
      "ur",
      "en"
    ],
    "default_language": "ur",
    "payment_provider": "stripe",
    "iso_alpha3": "PAK",
    "iso_numeric": "586",
    "m49_code": "586",
    "continent": "AS",
    "subregion": "Southern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "PW",
    "name": "Palau",
    "region": "oceania",
    "phone_prefix": "+680",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "pau",
      "sov",
      "en",
      "tox",
      "ja",
      "fil",
      "zh"
    ],
    "default_language": "pau",
    "payment_provider": null,
    "iso_alpha3": "PLW",
    "iso_numeric": "585",
    "m49_code": "585",
    "continent": "OC",
    "subregion": "Micronesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "PS",
    "name": "Palestine",
    "region": "middle_east",
    "phone_prefix": "+970",
    "currency": null,
    "currency_symbol": null,
    "currency_codes": [],
    "languages": [
      "ar"
    ],
    "default_language": "ar",
    "payment_provider": null,
    "iso_alpha3": "PSE",
    "iso_numeric": "275",
    "m49_code": "275",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "unclassified"
  },
  {
    "code": "PA",
    "name": "Panama",
    "region": "north_america",
    "phone_prefix": "+507",
    "currency": null,
    "currency_symbol": null,
    "currency_codes": [
      "PAB",
      "USD"
    ],
    "languages": [
      "es",
      "en"
    ],
    "default_language": "es",
    "payment_provider": null,
    "iso_alpha3": "PAN",
    "iso_numeric": "591",
    "m49_code": "591",
    "continent": "NA",
    "subregion": "Central America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "PG",
    "name": "Papua New Guinea",
    "region": "oceania",
    "phone_prefix": "675",
    "currency": "PGK",
    "currency_symbol": "K",
    "currency_codes": [
      "PGK"
    ],
    "languages": [
      "en",
      "ho",
      "tpi"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "PNG",
    "iso_numeric": "598",
    "m49_code": "598",
    "continent": "OC",
    "subregion": "Melanesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "PY",
    "name": "Paraguay",
    "region": "south_america",
    "phone_prefix": "595",
    "currency": "PYG",
    "currency_symbol": "Gs",
    "currency_codes": [
      "PYG"
    ],
    "languages": [
      "es",
      "gn"
    ],
    "default_language": "es",
    "payment_provider": "stripe",
    "iso_alpha3": "PRY",
    "iso_numeric": "600",
    "m49_code": "600",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "PE",
    "name": "Peru",
    "region": "south_america",
    "phone_prefix": "51",
    "currency": "PEN",
    "currency_symbol": "S/",
    "currency_codes": [
      "PEN"
    ],
    "languages": [
      "es",
      "qu"
    ],
    "default_language": "es",
    "payment_provider": "stripe",
    "iso_alpha3": "PER",
    "iso_numeric": "604",
    "m49_code": "604",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "PH",
    "name": "Philippines",
    "region": "southeast_asia",
    "phone_prefix": "63",
    "currency": "PHP",
    "currency_symbol": "₱",
    "currency_codes": [
      "PHP"
    ],
    "languages": [
      "fil",
      "en"
    ],
    "default_language": "en",
    "payment_provider": "stripe",
    "iso_alpha3": "PHL",
    "iso_numeric": "608",
    "m49_code": "608",
    "continent": "AS",
    "subregion": "South-eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "PN",
    "name": "Pitcairn",
    "region": "oceania",
    "phone_prefix": "+870",
    "currency": "NZD",
    "currency_symbol": "$",
    "currency_codes": [
      "NZD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "PCN",
    "iso_numeric": "612",
    "m49_code": "612",
    "continent": "OC",
    "subregion": "Polynesia",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "PL",
    "name": "Poland",
    "region": "europe",
    "phone_prefix": "48",
    "currency": "PLN",
    "currency_symbol": "zł",
    "currency_codes": [
      "PLN"
    ],
    "languages": [
      "pl"
    ],
    "default_language": "pl",
    "payment_provider": "stripe",
    "iso_alpha3": "POL",
    "iso_numeric": "616",
    "m49_code": "616",
    "continent": "EU",
    "subregion": "Eastern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "PT",
    "name": "Portugal",
    "region": "europe",
    "phone_prefix": "351",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "pt"
    ],
    "default_language": "pt",
    "payment_provider": "stripe",
    "iso_alpha3": "PRT",
    "iso_numeric": "620",
    "m49_code": "620",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "PR",
    "name": "Puerto Rico",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "en",
      "es"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "PRI",
    "iso_numeric": "630",
    "m49_code": "630",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "unclassified"
  },
  {
    "code": "QA",
    "name": "Qatar",
    "region": "middle_east",
    "phone_prefix": "+974",
    "currency": "QAR",
    "currency_symbol": null,
    "currency_codes": [
      "QAR"
    ],
    "languages": [
      "ar",
      "es"
    ],
    "default_language": "ar",
    "payment_provider": null,
    "iso_alpha3": "QAT",
    "iso_numeric": "634",
    "m49_code": "634",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "RE",
    "name": "Réunion",
    "region": "east_africa",
    "phone_prefix": "+262",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "REU",
    "iso_numeric": "638",
    "m49_code": "638",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "RO",
    "name": "Romania",
    "region": "europe",
    "phone_prefix": "40",
    "currency": "RON",
    "currency_symbol": "lei",
    "currency_codes": [
      "RON"
    ],
    "languages": [
      "ro"
    ],
    "default_language": "ro",
    "payment_provider": "stripe",
    "iso_alpha3": "ROU",
    "iso_numeric": "642",
    "m49_code": "642",
    "continent": "EU",
    "subregion": "Eastern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "RU",
    "name": "Russia",
    "region": "europe",
    "phone_prefix": "7",
    "currency": "RUB",
    "currency_symbol": "₽",
    "currency_codes": [
      "RUB"
    ],
    "languages": [
      "ru"
    ],
    "default_language": "ru",
    "payment_provider": "stripe",
    "iso_alpha3": "RUS",
    "iso_numeric": "643",
    "m49_code": "643",
    "continent": "EU",
    "subregion": "Eastern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "RW",
    "name": "Rwanda",
    "region": "east_africa",
    "phone_prefix": "250",
    "currency": "RWF",
    "currency_symbol": "FRw",
    "currency_codes": [
      "RWF"
    ],
    "languages": [
      "rw",
      "fr",
      "en"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "RWA",
    "iso_numeric": "646",
    "m49_code": "646",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "WS",
    "name": "Samoa",
    "region": "oceania",
    "phone_prefix": "+685",
    "currency": "WST",
    "currency_symbol": null,
    "currency_codes": [
      "WST"
    ],
    "languages": [
      "sm",
      "en"
    ],
    "default_language": "sm",
    "payment_provider": null,
    "iso_alpha3": "WSM",
    "iso_numeric": "882",
    "m49_code": "882",
    "continent": "OC",
    "subregion": "Polynesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SM",
    "name": "San Marino",
    "region": "europe",
    "phone_prefix": "+378",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "it"
    ],
    "default_language": "it",
    "payment_provider": null,
    "iso_alpha3": "SMR",
    "iso_numeric": "674",
    "m49_code": "674",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "ST",
    "name": "Sao Tome and Principe",
    "region": "central_africa",
    "phone_prefix": "239",
    "currency": "STN",
    "currency_symbol": "Db",
    "currency_codes": [
      "STN"
    ],
    "languages": [
      "pt"
    ],
    "default_language": "pt",
    "payment_provider": "flutterwave",
    "iso_alpha3": "STP",
    "iso_numeric": "678",
    "m49_code": "678",
    "continent": "AF",
    "subregion": "Middle Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SA",
    "name": "Saudi Arabia",
    "region": "middle_east",
    "phone_prefix": "966",
    "currency": "SAR",
    "currency_symbol": "﷼",
    "currency_codes": [
      "SAR"
    ],
    "languages": [
      "ar"
    ],
    "default_language": "ar",
    "payment_provider": "stripe",
    "iso_alpha3": "SAU",
    "iso_numeric": "682",
    "m49_code": "682",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SN",
    "name": "Senegal",
    "region": "west_africa",
    "phone_prefix": "221",
    "currency": "XOF",
    "currency_symbol": "CFA",
    "currency_codes": [
      "XOF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "SEN",
    "iso_numeric": "686",
    "m49_code": "686",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "RS",
    "name": "Serbia",
    "region": "europe",
    "phone_prefix": "+381",
    "currency": "RSD",
    "currency_symbol": null,
    "currency_codes": [
      "RSD"
    ],
    "languages": [
      "sr",
      "hu",
      "bs",
      "rom"
    ],
    "default_language": "sr",
    "payment_provider": null,
    "iso_alpha3": "SRB",
    "iso_numeric": "688",
    "m49_code": "688",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SC",
    "name": "Seychelles",
    "region": "east_africa",
    "phone_prefix": "+248",
    "currency": "SCR",
    "currency_symbol": null,
    "currency_codes": [
      "SCR"
    ],
    "languages": [
      "en",
      "fr"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "SYC",
    "iso_numeric": "690",
    "m49_code": "690",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SL",
    "name": "Sierra Leone",
    "region": "west_africa",
    "phone_prefix": "232",
    "currency": "SLL",
    "currency_symbol": "Le",
    "currency_codes": [
      "SLE"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "SLE",
    "iso_numeric": "694",
    "m49_code": "694",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SG",
    "name": "Singapore",
    "region": "southeast_asia",
    "phone_prefix": "65",
    "currency": "SGD",
    "currency_symbol": "S$",
    "currency_codes": [
      "SGD"
    ],
    "languages": [
      "en",
      "zh",
      "ms",
      "ta"
    ],
    "default_language": "en",
    "payment_provider": "stripe",
    "iso_alpha3": "SGP",
    "iso_numeric": "702",
    "m49_code": "702",
    "continent": "AS",
    "subregion": "South-eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SX",
    "name": "Sint Maarten",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "XCG",
    "currency_symbol": "Cg.",
    "currency_codes": [
      "XCG"
    ],
    "languages": [
      "nl",
      "en"
    ],
    "default_language": "nl",
    "payment_provider": null,
    "iso_alpha3": "SXM",
    "iso_numeric": "534",
    "m49_code": "534",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "SK",
    "name": "Slovakia",
    "region": "europe",
    "phone_prefix": "+421",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "sk",
      "hu"
    ],
    "default_language": "sk",
    "payment_provider": null,
    "iso_alpha3": "SVK",
    "iso_numeric": "703",
    "m49_code": "703",
    "continent": "EU",
    "subregion": "Eastern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SI",
    "name": "Slovenia",
    "region": "europe",
    "phone_prefix": "+386",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "sl",
      "sh"
    ],
    "default_language": "sl",
    "payment_provider": null,
    "iso_alpha3": "SVN",
    "iso_numeric": "705",
    "m49_code": "705",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SB",
    "name": "Solomon Islands",
    "region": "oceania",
    "phone_prefix": "+677",
    "currency": "SBD",
    "currency_symbol": "$",
    "currency_codes": [
      "SBD"
    ],
    "languages": [
      "en",
      "tpi"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "SLB",
    "iso_numeric": "090",
    "m49_code": "090",
    "continent": "OC",
    "subregion": "Melanesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SO",
    "name": "Somalia",
    "region": "east_africa",
    "phone_prefix": "252",
    "currency": "SOS",
    "currency_symbol": "S",
    "currency_codes": [
      "SOS"
    ],
    "languages": [
      "so",
      "ar"
    ],
    "default_language": "so",
    "payment_provider": "flutterwave",
    "iso_alpha3": "SOM",
    "iso_numeric": "706",
    "m49_code": "706",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "ZA",
    "name": "South Africa",
    "region": "southern_africa",
    "phone_prefix": "27",
    "currency": "ZAR",
    "currency_symbol": "R",
    "currency_codes": [
      "ZAR"
    ],
    "languages": [
      "en",
      "af",
      "zu"
    ],
    "default_language": "en",
    "payment_provider": "paystack",
    "iso_alpha3": "ZAF",
    "iso_numeric": "710",
    "m49_code": "710",
    "continent": "AF",
    "subregion": "Southern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GS",
    "name": "South Georgia & South Sandwich Islands",
    "region": "south_america",
    "phone_prefix": "+500",
    "currency": null,
    "currency_symbol": null,
    "currency_codes": [],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "SGS",
    "iso_numeric": "239",
    "m49_code": "239",
    "continent": "AN",
    "subregion": "South America",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "KR",
    "name": "South Korea",
    "region": "east_asia",
    "phone_prefix": "82",
    "currency": "KRW",
    "currency_symbol": "₩",
    "currency_codes": [
      "KRW"
    ],
    "languages": [
      "ko"
    ],
    "default_language": "ko",
    "payment_provider": "stripe",
    "iso_alpha3": "KOR",
    "iso_numeric": "410",
    "m49_code": "410",
    "continent": "AS",
    "subregion": "Eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SS",
    "name": "South Sudan",
    "region": "east_africa",
    "phone_prefix": "211",
    "currency": "SSP",
    "currency_symbol": "£",
    "currency_codes": [
      "SSP"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "SSD",
    "iso_numeric": "728",
    "m49_code": "728",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "ES",
    "name": "Spain",
    "region": "europe",
    "phone_prefix": "34",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "es"
    ],
    "default_language": "es",
    "payment_provider": "stripe",
    "iso_alpha3": "ESP",
    "iso_numeric": "724",
    "m49_code": "724",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "LK",
    "name": "Sri Lanka",
    "region": "south_asia",
    "phone_prefix": "94",
    "currency": "LKR",
    "currency_symbol": "Rs",
    "currency_codes": [
      "LKR"
    ],
    "languages": [
      "si",
      "ta",
      "en"
    ],
    "default_language": "si",
    "payment_provider": "stripe",
    "iso_alpha3": "LKA",
    "iso_numeric": "144",
    "m49_code": "144",
    "continent": "AS",
    "subregion": "Southern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "BL",
    "name": "St. Barthélemy",
    "region": "north_america",
    "phone_prefix": "+590",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "BLM",
    "iso_numeric": "652",
    "m49_code": "652",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "SH",
    "name": "St. Helena",
    "region": "west_africa",
    "phone_prefix": "+290",
    "currency": "SHP",
    "currency_symbol": "£",
    "currency_codes": [
      "SHP"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "SHN",
    "iso_numeric": "654",
    "m49_code": "654",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "KN",
    "name": "St. Kitts & Nevis",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "XCD",
    "currency_symbol": "$",
    "currency_codes": [
      "XCD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "KNA",
    "iso_numeric": "659",
    "m49_code": "659",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "LC",
    "name": "St. Lucia",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "XCD",
    "currency_symbol": "$",
    "currency_codes": [
      "XCD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "LCA",
    "iso_numeric": "662",
    "m49_code": "662",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "MF",
    "name": "St. Martin",
    "region": "north_america",
    "phone_prefix": "+590",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "MAF",
    "iso_numeric": "663",
    "m49_code": "663",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "PM",
    "name": "St. Pierre & Miquelon",
    "region": "north_america",
    "phone_prefix": "+508",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": null,
    "iso_alpha3": "SPM",
    "iso_numeric": "666",
    "m49_code": "666",
    "continent": "NA",
    "subregion": "Northern America",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "VC",
    "name": "St. Vincent & Grenadines",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "XCD",
    "currency_symbol": "$",
    "currency_codes": [
      "XCD"
    ],
    "languages": [
      "en",
      "fr"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "VCT",
    "iso_numeric": "670",
    "m49_code": "670",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SD",
    "name": "Sudan",
    "region": "north_africa",
    "phone_prefix": "249",
    "currency": "SDG",
    "currency_symbol": "ج.س.",
    "currency_codes": [
      "SDG"
    ],
    "languages": [
      "ar",
      "en"
    ],
    "default_language": "ar",
    "payment_provider": "stripe",
    "iso_alpha3": "SDN",
    "iso_numeric": "729",
    "m49_code": "729",
    "continent": "AF",
    "subregion": "Northern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SR",
    "name": "Suriname",
    "region": "south_america",
    "phone_prefix": "+597",
    "currency": "SRD",
    "currency_symbol": "$",
    "currency_codes": [
      "SRD"
    ],
    "languages": [
      "nl",
      "en",
      "srn",
      "hns",
      "jv"
    ],
    "default_language": "nl",
    "payment_provider": null,
    "iso_alpha3": "SUR",
    "iso_numeric": "740",
    "m49_code": "740",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SJ",
    "name": "Svalbard & Jan Mayen",
    "region": "europe",
    "phone_prefix": "+47",
    "currency": "NOK",
    "currency_symbol": "kr",
    "currency_codes": [
      "NOK"
    ],
    "languages": [
      "no",
      "ru"
    ],
    "default_language": "no",
    "payment_provider": null,
    "iso_alpha3": "SJM",
    "iso_numeric": "744",
    "m49_code": "744",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "SE",
    "name": "Sweden",
    "region": "europe",
    "phone_prefix": "46",
    "currency": "SEK",
    "currency_symbol": "kr",
    "currency_codes": [
      "SEK"
    ],
    "languages": [
      "sv"
    ],
    "default_language": "sv",
    "payment_provider": "stripe",
    "iso_alpha3": "SWE",
    "iso_numeric": "752",
    "m49_code": "752",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "CH",
    "name": "Switzerland",
    "region": "europe",
    "phone_prefix": "41",
    "currency": "CHF",
    "currency_symbol": "CHF",
    "currency_codes": [
      "CHF"
    ],
    "languages": [
      "de",
      "fr",
      "it"
    ],
    "default_language": "de",
    "payment_provider": "stripe",
    "iso_alpha3": "CHE",
    "iso_numeric": "756",
    "m49_code": "756",
    "continent": "EU",
    "subregion": "Western Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "SY",
    "name": "Syria",
    "region": "middle_east",
    "phone_prefix": "+963",
    "currency": "SYP",
    "currency_symbol": "£",
    "currency_codes": [
      "SYP"
    ],
    "languages": [
      "ar",
      "ku",
      "hy",
      "arc",
      "fr",
      "en"
    ],
    "default_language": "ar",
    "payment_provider": null,
    "iso_alpha3": "SYR",
    "iso_numeric": "760",
    "m49_code": "760",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TW",
    "name": "Taiwan",
    "region": "east_asia",
    "phone_prefix": "+886",
    "currency": "TWD",
    "currency_symbol": "$",
    "currency_codes": [
      "TWD"
    ],
    "languages": [
      "zh",
      "nan",
      "hak"
    ],
    "default_language": "zh",
    "payment_provider": null,
    "iso_alpha3": "TWN",
    "iso_numeric": "158",
    "m49_code": "158",
    "continent": "AS",
    "subregion": "Eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TJ",
    "name": "Tajikistan",
    "region": "central_asia",
    "phone_prefix": "+992",
    "currency": "TJS",
    "currency_symbol": null,
    "currency_codes": [
      "TJS"
    ],
    "languages": [
      "tg",
      "ru"
    ],
    "default_language": "tg",
    "payment_provider": null,
    "iso_alpha3": "TJK",
    "iso_numeric": "762",
    "m49_code": "762",
    "continent": "AS",
    "subregion": "Central Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TZ",
    "name": "Tanzania",
    "region": "east_africa",
    "phone_prefix": "255",
    "currency": "TZS",
    "currency_symbol": "TSh",
    "currency_codes": [
      "TZS"
    ],
    "languages": [
      "sw",
      "en"
    ],
    "default_language": "sw",
    "payment_provider": "flutterwave",
    "iso_alpha3": "TZA",
    "iso_numeric": "834",
    "m49_code": "834",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TH",
    "name": "Thailand",
    "region": "southeast_asia",
    "phone_prefix": "66",
    "currency": "THB",
    "currency_symbol": "฿",
    "currency_codes": [
      "THB"
    ],
    "languages": [
      "th"
    ],
    "default_language": "th",
    "payment_provider": "stripe",
    "iso_alpha3": "THA",
    "iso_numeric": "764",
    "m49_code": "764",
    "continent": "AS",
    "subregion": "South-eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TL",
    "name": "Timor-Leste",
    "region": "other",
    "phone_prefix": "+670",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "tet",
      "pt",
      "id",
      "en"
    ],
    "default_language": "tet",
    "payment_provider": null,
    "iso_alpha3": "TLS",
    "iso_numeric": "626",
    "m49_code": "626",
    "continent": "OC",
    "subregion": "South-eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TG",
    "name": "Togo",
    "region": "west_africa",
    "phone_prefix": "228",
    "currency": "XOF",
    "currency_symbol": "CFA",
    "currency_codes": [
      "XOF"
    ],
    "languages": [
      "fr"
    ],
    "default_language": "fr",
    "payment_provider": "flutterwave",
    "iso_alpha3": "TGO",
    "iso_numeric": "768",
    "m49_code": "768",
    "continent": "AF",
    "subregion": "Western Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TK",
    "name": "Tokelau",
    "region": "oceania",
    "phone_prefix": "+690",
    "currency": "NZD",
    "currency_symbol": "$",
    "currency_codes": [
      "NZD"
    ],
    "languages": [
      "tkl",
      "en"
    ],
    "default_language": "tkl",
    "payment_provider": null,
    "iso_alpha3": "TKL",
    "iso_numeric": "772",
    "m49_code": "772",
    "continent": "OC",
    "subregion": "Polynesia",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "TO",
    "name": "Tonga",
    "region": "oceania",
    "phone_prefix": "+676",
    "currency": "TOP",
    "currency_symbol": "T$",
    "currency_codes": [
      "TOP"
    ],
    "languages": [
      "to",
      "en"
    ],
    "default_language": "to",
    "payment_provider": null,
    "iso_alpha3": "TON",
    "iso_numeric": "776",
    "m49_code": "776",
    "continent": "OC",
    "subregion": "Polynesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TT",
    "name": "Trinidad & Tobago",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "TTD",
    "currency_symbol": "$",
    "currency_codes": [
      "TTD"
    ],
    "languages": [
      "en",
      "hns",
      "fr",
      "es",
      "zh"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "TTO",
    "iso_numeric": "780",
    "m49_code": "780",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TN",
    "name": "Tunisia",
    "region": "north_africa",
    "phone_prefix": "216",
    "currency": "TND",
    "currency_symbol": "د.ت",
    "currency_codes": [
      "TND"
    ],
    "languages": [
      "ar",
      "fr"
    ],
    "default_language": "ar",
    "payment_provider": "stripe",
    "iso_alpha3": "TUN",
    "iso_numeric": "788",
    "m49_code": "788",
    "continent": "AF",
    "subregion": "Northern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TR",
    "name": "Turkey",
    "region": "middle_east",
    "phone_prefix": "90",
    "currency": "TRY",
    "currency_symbol": "₺",
    "currency_codes": [
      "TRY"
    ],
    "languages": [
      "tr"
    ],
    "default_language": "tr",
    "payment_provider": "stripe",
    "iso_alpha3": "TUR",
    "iso_numeric": "792",
    "m49_code": "792",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TM",
    "name": "Turkmenistan",
    "region": "central_asia",
    "phone_prefix": "+993",
    "currency": "TMT",
    "currency_symbol": null,
    "currency_codes": [
      "TMT"
    ],
    "languages": [
      "tk",
      "ru",
      "uz"
    ],
    "default_language": "tk",
    "payment_provider": null,
    "iso_alpha3": "TKM",
    "iso_numeric": "795",
    "m49_code": "795",
    "continent": "AS",
    "subregion": "Central Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "TC",
    "name": "Turks & Caicos Islands",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "TCA",
    "iso_numeric": "796",
    "m49_code": "796",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "TV",
    "name": "Tuvalu",
    "region": "oceania",
    "phone_prefix": "+688",
    "currency": "AUD",
    "currency_symbol": "$",
    "currency_codes": [
      "AUD"
    ],
    "languages": [
      "tvl",
      "en",
      "sm",
      "gil"
    ],
    "default_language": "tvl",
    "payment_provider": null,
    "iso_alpha3": "TUV",
    "iso_numeric": "798",
    "m49_code": "798",
    "continent": "OC",
    "subregion": "Polynesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "UM",
    "name": "U.S. Outlying Islands",
    "region": "oceania",
    "phone_prefix": null,
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "UMI",
    "iso_numeric": "581",
    "m49_code": "581",
    "continent": "OC",
    "subregion": "Micronesia",
    "jurisdiction_class": "unclassified"
  },
  {
    "code": "VI",
    "name": "U.S. Virgin Islands",
    "region": "north_america",
    "phone_prefix": "+1",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": null,
    "iso_alpha3": "VIR",
    "iso_numeric": "850",
    "m49_code": "850",
    "continent": "NA",
    "subregion": "Caribbean",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "UG",
    "name": "Uganda",
    "region": "east_africa",
    "phone_prefix": "256",
    "currency": "UGX",
    "currency_symbol": "USh",
    "currency_codes": [
      "UGX"
    ],
    "languages": [
      "en",
      "sw"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "UGA",
    "iso_numeric": "800",
    "m49_code": "800",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "UA",
    "name": "Ukraine",
    "region": "europe",
    "phone_prefix": "380",
    "currency": "UAH",
    "currency_symbol": "₴",
    "currency_codes": [
      "UAH"
    ],
    "languages": [
      "uk"
    ],
    "default_language": "uk",
    "payment_provider": "stripe",
    "iso_alpha3": "UKR",
    "iso_numeric": "804",
    "m49_code": "804",
    "continent": "EU",
    "subregion": "Eastern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "AE",
    "name": "United Arab Emirates",
    "region": "middle_east",
    "phone_prefix": "971",
    "currency": "AED",
    "currency_symbol": "د.إ",
    "currency_codes": [
      "AED"
    ],
    "languages": [
      "ar"
    ],
    "default_language": "ar",
    "payment_provider": "stripe",
    "iso_alpha3": "ARE",
    "iso_numeric": "784",
    "m49_code": "784",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "GB",
    "name": "United Kingdom",
    "region": "europe",
    "phone_prefix": "44",
    "currency": "GBP",
    "currency_symbol": "£",
    "currency_codes": [
      "GBP"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": "stripe",
    "iso_alpha3": "GBR",
    "iso_numeric": "826",
    "m49_code": "826",
    "continent": "EU",
    "subregion": "Northern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "US",
    "name": "United States",
    "region": "north_america",
    "phone_prefix": "1",
    "currency": "USD",
    "currency_symbol": "$",
    "currency_codes": [
      "USD"
    ],
    "languages": [
      "en",
      "es"
    ],
    "default_language": "en",
    "payment_provider": "stripe",
    "iso_alpha3": "USA",
    "iso_numeric": "840",
    "m49_code": "840",
    "continent": "NA",
    "subregion": "Northern America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "UY",
    "name": "Uruguay",
    "region": "south_america",
    "phone_prefix": "598",
    "currency": "UYU",
    "currency_symbol": "$U",
    "currency_codes": [
      "UYU"
    ],
    "languages": [
      "es"
    ],
    "default_language": "es",
    "payment_provider": "stripe",
    "iso_alpha3": "URY",
    "iso_numeric": "858",
    "m49_code": "858",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "UZ",
    "name": "Uzbekistan",
    "region": "central_asia",
    "phone_prefix": "+998",
    "currency": "UZS",
    "currency_symbol": null,
    "currency_codes": [
      "UZS"
    ],
    "languages": [
      "uz",
      "ru",
      "tg"
    ],
    "default_language": "uz",
    "payment_provider": null,
    "iso_alpha3": "UZB",
    "iso_numeric": "860",
    "m49_code": "860",
    "continent": "AS",
    "subregion": "Central Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "VU",
    "name": "Vanuatu",
    "region": "oceania",
    "phone_prefix": "+678",
    "currency": "VUV",
    "currency_symbol": null,
    "currency_codes": [
      "VUV"
    ],
    "languages": [
      "bi",
      "en",
      "fr"
    ],
    "default_language": "bi",
    "payment_provider": null,
    "iso_alpha3": "VUT",
    "iso_numeric": "548",
    "m49_code": "548",
    "continent": "OC",
    "subregion": "Melanesia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "VA",
    "name": "Vatican City",
    "region": "europe",
    "phone_prefix": "+39",
    "currency": "EUR",
    "currency_symbol": "€",
    "currency_codes": [
      "EUR"
    ],
    "languages": [
      "la",
      "it",
      "fr"
    ],
    "default_language": "la",
    "payment_provider": null,
    "iso_alpha3": "VAT",
    "iso_numeric": "336",
    "m49_code": "336",
    "continent": "EU",
    "subregion": "Southern Europe",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "VE",
    "name": "Venezuela",
    "region": "south_america",
    "phone_prefix": "58",
    "currency": null,
    "currency_symbol": null,
    "currency_codes": [
      "VES",
      "VED"
    ],
    "languages": [
      "es"
    ],
    "default_language": "es",
    "payment_provider": "stripe",
    "iso_alpha3": "VEN",
    "iso_numeric": "862",
    "m49_code": "862",
    "continent": "SA",
    "subregion": "South America",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "VN",
    "name": "Vietnam",
    "region": "southeast_asia",
    "phone_prefix": "84",
    "currency": "VND",
    "currency_symbol": "₫",
    "currency_codes": [
      "VND"
    ],
    "languages": [
      "vi"
    ],
    "default_language": "vi",
    "payment_provider": "stripe",
    "iso_alpha3": "VNM",
    "iso_numeric": "704",
    "m49_code": "704",
    "continent": "AS",
    "subregion": "South-eastern Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "WF",
    "name": "Wallis & Futuna",
    "region": "oceania",
    "phone_prefix": "+681",
    "currency": "XPF",
    "currency_symbol": "CFPF",
    "currency_codes": [
      "XPF"
    ],
    "languages": [
      "wls",
      "fud",
      "fr"
    ],
    "default_language": "wls",
    "payment_provider": null,
    "iso_alpha3": "WLF",
    "iso_numeric": "876",
    "m49_code": "876",
    "continent": "OC",
    "subregion": "Polynesia",
    "jurisdiction_class": "dependent_territory"
  },
  {
    "code": "EH",
    "name": "Western Sahara",
    "region": "north_africa",
    "phone_prefix": "+212",
    "currency": "MAD",
    "currency_symbol": null,
    "currency_codes": [
      "MAD"
    ],
    "languages": [
      "ar",
      "mey"
    ],
    "default_language": "ar",
    "payment_provider": null,
    "iso_alpha3": "ESH",
    "iso_numeric": "732",
    "m49_code": "732",
    "continent": "AF",
    "subregion": "Northern Africa",
    "jurisdiction_class": "unclassified"
  },
  {
    "code": "YE",
    "name": "Yemen",
    "region": "middle_east",
    "phone_prefix": "+967",
    "currency": "YER",
    "currency_symbol": null,
    "currency_codes": [
      "YER"
    ],
    "languages": [
      "ar"
    ],
    "default_language": "ar",
    "payment_provider": null,
    "iso_alpha3": "YEM",
    "iso_numeric": "887",
    "m49_code": "887",
    "continent": "AS",
    "subregion": "Western Asia",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "ZM",
    "name": "Zambia",
    "region": "southern_africa",
    "phone_prefix": "260",
    "currency": "ZMW",
    "currency_symbol": "ZK",
    "currency_codes": [
      "ZMW"
    ],
    "languages": [
      "en"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "ZMB",
    "iso_numeric": "894",
    "m49_code": "894",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  },
  {
    "code": "ZW",
    "name": "Zimbabwe",
    "region": "southern_africa",
    "phone_prefix": "263",
    "currency": "ZWL",
    "currency_symbol": "Z$",
    "currency_codes": [
      "ZWG"
    ],
    "languages": [
      "en",
      "sn",
      "nd"
    ],
    "default_language": "en",
    "payment_provider": "flutterwave",
    "iso_alpha3": "ZWE",
    "iso_numeric": "716",
    "m49_code": "716",
    "continent": "AF",
    "subregion": "Eastern Africa",
    "jurisdiction_class": "sovereign_state"
  }
];
