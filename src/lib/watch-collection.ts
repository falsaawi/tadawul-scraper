// Personal watch collection. Prices are rough secondary-market (grey-market)
// estimates in USD and should be verified — references marked "confirm" are my
// best guess from the photos and may need correcting. SAR shown at ~3.75/USD.
export const USD_TO_SAR = 3.75;

export type Confidence = "high" | "medium" | "low";

export interface Watch {
  id: number;
  tray: 1 | 2;
  slot: number;
  brand: string;
  model: string;
  ref?: string;
  specs: string;
  estLow: number; // USD
  estHigh: number; // USD
  confidence: Confidence;
  note?: string;
}

export const WATCHES: Watch[] = [
  // ---- Tray 1 (6) ----
  { id: 1, tray: 1, slot: 1, brand: "Rolex", model: "Oyster Perpetual — Celebration (turquoise)", ref: "124300 (41mm)?", specs: "Turquoise 'Celebration' bubble dial, smooth bezel, Oyster bracelet", estLow: 18000, estHigh: 26000, confidence: "medium", note: "Confirm case size (36 vs 41) — drives price" },
  { id: 2, tray: 1, slot: 2, brand: "Rolex", model: "Oyster Perpetual — Blue", ref: "124300 (41mm)?", specs: "Bright blue dial, smooth bezel, Oyster bracelet", estLow: 7500, estHigh: 9000, confidence: "medium", note: "Confirm case size" },
  { id: 3, tray: 1, slot: 3, brand: "Rolex", model: "Yacht-Master 40 — Rolesium", ref: "126622", specs: "Platinum bezel, rhodium/grey dial, Oyster bracelet", estLow: 12000, estHigh: 14500, confidence: "high" },
  { id: 4, tray: 1, slot: 4, brand: "Rolex", model: "Datejust — silver Roman dial", ref: "126334 (41mm)?", specs: "Silver dial, Roman numerals, fluted bezel, Jubilee bracelet", estLow: 10000, estHigh: 12500, confidence: "medium", note: "Confirm 36 vs 41mm" },
  { id: 5, tray: 1, slot: 5, brand: "Rolex", model: "Submariner Date — 'Starbucks'", ref: "126610LV", specs: "Green Cerachrom bezel, black dial, 41mm, Oyster bracelet", estLow: 14500, estHigh: 17000, confidence: "high" },
  { id: 6, tray: 1, slot: 6, brand: "Jaeger-LeCoultre", model: "Reverso — skeleton / tourbillon", ref: "confirm", specs: "Rectangular reversible case, open-worked movement, leather strap", estLow: 20000, estHigh: 60000, confidence: "low", note: "Exact model needed — value varies hugely (Tribute Tourbillon/Gyrotourbillon vs skeleton)" },

  // ---- Tray 2 (12) ----
  { id: 7, tray: 2, slot: 1, brand: "Rolex", model: "Explorer II — black", ref: "226570", specs: "42mm, black dial, orange 24h hand, Oyster bracelet", estLow: 9000, estHigh: 10500, confidence: "high" },
  { id: 8, tray: 2, slot: 2, brand: "Rolex", model: "Datejust / OP — champagne textured dial", ref: "confirm", specs: "Champagne/gold textured dial, smooth bezel, Oyster bracelet", estLow: 9000, estHigh: 13000, confidence: "low", note: "Confirm exact model & dial (palm/linen?)" },
  { id: 9, tray: 2, slot: 3, brand: "Rolex", model: "GMT-Master II — 'Batman'", ref: "126710BLNR", specs: "Blue/black Cerachrom bezel, Jubilee bracelet", estLow: 15500, estHigh: 18000, confidence: "high" },
  { id: 10, tray: 2, slot: 4, brand: "Rolex", model: "Datejust / Day-Date — green palm dial", ref: "confirm", specs: "Green palm-motif dial, fluted white-gold bezel", estLow: 12000, estHigh: 40000, confidence: "low", note: "If Day-Date 40 (President) value is much higher — confirm" },
  { id: 11, tray: 2, slot: 5, brand: "Rolex", model: "Cosmograph Daytona — white 'Panda'", ref: "116500LN", specs: "White dial, black ceramic bezel, Oyster bracelet", estLow: 30000, estHigh: 35000, confidence: "high" },
  { id: 12, tray: 2, slot: 6, brand: "Rolex", model: "GMT-Master II — 'Pepsi'", ref: "126710BLRO", specs: "Red/blue Cerachrom bezel, Jubilee bracelet", estLow: 18000, estHigh: 22000, confidence: "high" },
  { id: 13, tray: 2, slot: 7, brand: "Audemars Piguet", model: "Royal Oak — Perpetual Calendar (blue)", ref: "26574ST?", specs: "Steel, blue 'Grande Tapisserie' dial, perpetual calendar + moonphase", estLow: 120000, estHigh: 180000, confidence: "medium", note: "Confirm ref/complication — big price driver" },
  { id: 14, tray: 2, slot: 8, brand: "Rolex", model: "Oyster Perpetual — green dial", ref: "confirm", specs: "Green dial, smooth bezel, Oyster bracelet", estLow: 7500, estHigh: 9500, confidence: "low", note: "Dark green is non-standard for OP — confirm (possible custom dial)" },
  { id: 15, tray: 2, slot: 9, brand: "Rolex", model: "Yacht-Master 42 — black", ref: "226659 WG / 226627 Ti?", specs: "42mm, black Cerachrom bezel, black dial", estLow: 15000, estHigh: 32000, confidence: "low", note: "White gold vs RLX titanium changes value a lot — confirm" },
  { id: 16, tray: 2, slot: 10, brand: "Rolex", model: "Oyster Perpetual — mint/green", ref: "124300 (41mm)?", specs: "Pastel mint-green dial, smooth bezel, Oyster bracelet", estLow: 8000, estHigh: 9500, confidence: "medium", note: "Confirm case size" },
  { id: 17, tray: 2, slot: 11, brand: "Rolex", model: "Oyster Perpetual — black", ref: "124300 (41mm)?", specs: "Black dial, smooth bezel, Oyster bracelet", estLow: 7500, estHigh: 9000, confidence: "low", note: "Confirm (OP 41 vs Milgauss)" },
  { id: 18, tray: 2, slot: 12, brand: "Rolex", model: "GMT-Master II", ref: "confirm", specs: "GMT bezel, Jubilee bracelet (partly out of frame)", estLow: 15000, estHigh: 20000, confidence: "low", note: "Confirm bezel colour/ref" },
];

export function collectionTotals() {
  const low = WATCHES.reduce((a, w) => a + w.estLow, 0);
  const high = WATCHES.reduce((a, w) => a + w.estHigh, 0);
  return { low, high, mid: Math.round((low + high) / 2), count: WATCHES.length };
}
