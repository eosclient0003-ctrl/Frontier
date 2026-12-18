// ---------------------------------------------------------------------------
// Frontier peg data — 1 Pixel Coin (PXC) = 1 piece of corn (0.25 kg retail).
// Corn retail prices and FX rates researched 18 Dec 2026 (sources noted).
// ---------------------------------------------------------------------------

export const PIECE_KG = 0.25 // one piece of corn = 250 g

// Reference price used for all internal (global) conversions: US retail.
// fx = local currency units per 1 USD. cornPerKg = local retail price per kg.
export const COUNTRIES = [
  {
    code: 'ZA', name: 'South Africa', currency: 'ZAR', symbol: 'R', flag: '🇿🇦',
    fx: 17.766, cornPerKg: 15.0,
    cornSource: 'Shoprite / Pick n Pay maize meal shelf price, 5 kg ≈ R15/kg (Rateweb, Nov 2026)',
    fxSource: 'USD/ZAR 17.766 (Trading Economics, 18 Dec 2026)',
  },
  {
    code: 'US', name: 'United States', currency: 'USD', symbol: '$', flag: '🇺🇸',
    fx: 1, cornPerKg: 2.60,
    cornSource: 'Retail sweet corn $0.25–$1.25 per piece, avg $0.65 (B17 / USDA, Jul 2026)',
    fxSource: 'Base currency',
  },
  {
    code: 'GB', name: 'United Kingdom', currency: 'GBP', symbol: '£', flag: '🇬🇧',
    fx: 0.7827, cornPerKg: 2.56,
    cornSource: 'Tesco Corn on the Cob twin pack £1.29 → £0.64/piece (Tesco, Dec 2026)',
    fxSource: 'GBP/USD 1.2776 (FX market, 18 Dec 2026)',
  },
  {
    code: 'NG', name: 'Nigeria', currency: 'NGN', symbol: '₦', flag: '🇳🇬',
    fx: 1379.5, cornPerKg: 797.4,
    cornSource: 'WFP African retail maize average $0.578/kg × FX (StatsPanda / WFP, Oct 2026)',
    fxSource: 'USD/NGN 1379.5 (Trading Economics, 18 Dec 2026)',
  },
  {
    code: 'KE', name: 'Kenya', currency: 'KES', symbol: 'KSh', flag: '🇰🇪',
    fx: 130.37, cornPerKg: 58.34,
    cornSource: 'Maize retail KSh 58.34/kg (WFP price monitor, Sep 2026)',
    fxSource: 'USD/KES 130.37 (CBK / mid-market, 18 Dec 2026)',
  },
  {
    code: 'IN', name: 'India', currency: 'INR', symbol: '₹', flag: '🇮🇳',
    fx: 92.497, cornPerKg: 35.0,
    cornSource: 'WFP zonal retail maize avg $0.38/kg × FX (WFP, Oct 2026)',
    fxSource: 'USD/INR 92.497 (FX market, 18 Dec 2026)',
  },
  {
    code: 'PK', name: 'Pakistan', currency: 'PKR', symbol: 'Rs', flag: '🇵🇰',
    fx: 278.0, cornPerKg: 133.4,
    cornSource: 'WFP city retail maize avg $0.48/kg × FX (WFP, Oct 2026)',
    fxSource: 'USD/PKR 277–279 interbank (18 Dec 2026)',
  },
  {
    code: 'CN', name: 'China', currency: 'CNY', symbol: '¥', flag: '🇨🇳',
    fx: 6.7098, cornPerKg: 2.50,
    cornSource: 'Grade-3 yellow corn retail ≈ ¥2.49–2.52/kg (SunSirs, 2026)',
    fxSource: 'USD/CNY 6.7098 (CFETS central parity, 18 Dec 2026)',
  },
  {
    code: 'DE', name: 'Eurozone (Germany)', currency: 'EUR', symbol: '€', flag: '🇪🇺',
    fx: 0.9335, cornPerKg: 3.00,
    cornSource: 'Maize retail €2.21–€3.80/kg, avg €3.00 (Selinawamucii, Feb 2026)',
    fxSource: 'EUR/USD 1.0712 (FX market, 18 Dec 2026)',
  },
  {
    code: 'BR', name: 'Brazil', currency: 'BRL', symbol: 'R$', flag: '🇧🇷',
    fx: 5.6717, cornPerKg: 7.03,
    cornSource: 'South American cereal retail avg $1.24/kg × FX (Expert Market Research, 2026)',
    fxSource: 'USD/BRL 5.6717 (FX market, 18 Dec 2026)',
  },
  {
    code: 'MX', name: 'Mexico', currency: 'MXN', symbol: '$', flag: '🇲🇽',
    fx: 19.9186, cornPerKg: 17.7,
    cornSource: 'Corn retail export avg $0.89/kg × FX (Tridge, Oct 2026)',
    fxSource: 'USD/MXN 19.9186 (FX market, 17 Dec 2026)',
  },
  {
    code: 'AU', name: 'Australia', currency: 'AUD', symbol: 'A$', flag: '🇦🇺',
    fx: 1.5545, cornPerKg: 1.50,
    cornSource: 'Australian cereal retail avg $0.965/kg × FX (Expert Market Research, 2026)',
    fxSource: 'AUD/USD 0.6433 (FX market, 17 Dec 2026)',
  },
]

export const COUNTRY_BY_CODE = Object.fromEntries(COUNTRIES.map((c) => [c.code, c]))

// Global reference: US retail price of one piece of corn, in USD.
export const REF_PXC_USD = (COUNTRY_BY_CODE.US.cornPerKg * PIECE_KG) / COUNTRY_BY_CODE.US.fx // 0.65
