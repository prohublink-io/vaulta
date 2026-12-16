/**
 * Static crypto "market" catalog for the prototype.
 *
 * Holdings in app state only store { symbol, amount }; all display metadata
 * (price, 24h change, colour, glyph) is looked up here by ticker so the market
 * stays a single source of truth. Prices are fixed demo values.
 */

export interface CryptoMarketCoin {
  symbol: string;
  name: string;
  price: number;        // USD per unit
  change24h: number;    // percent, +/-
  /** Tailwind tint classes for the round token (bg + text). */
  tint: string;
  /** Solid hex colour (for allocation bars / dots rendered via inline style). */
  hex: string;
  /** Short glyph shown inside the token. */
  glyph: string;
  /** Sensible fractional precision when showing a unit amount. */
  precision: number;
}

export const CRYPTO_MARKET: Record<string, CryptoMarketCoin> = {
  BTC:  { symbol: "BTC",  name: "Bitcoin",   price: 68420.0, change24h: 2.4,  tint: "bg-amber-500/15 text-amber-500",   hex: "#f59e0b", glyph: "₿", precision: 6 },
  ETH:  { symbol: "ETH",  name: "Ethereum",  price: 3540.0,  change24h: 1.3,  tint: "bg-indigo-500/15 text-indigo-500", hex: "#6366f1", glyph: "Ξ", precision: 5 },
  SOL:  { symbol: "SOL",  name: "Solana",    price: 164.2,   change24h: 5.1,  tint: "bg-violet-500/15 text-violet-500", hex: "#8b5cf6", glyph: "◎", precision: 4 },
  USDC: { symbol: "USDC", name: "USD Coin",  price: 1.0,     change24h: 0.0,  tint: "bg-sky-500/15 text-sky-500",       hex: "#0ea5e9", glyph: "$", precision: 2 },
  XRP:  { symbol: "XRP",  name: "XRP",       price: 0.62,    change24h: -1.4, tint: "bg-slate-500/15 text-slate-400",   hex: "#94a3b8", glyph: "✕", precision: 2 },
  DOGE: { symbol: "DOGE", name: "Dogecoin",  price: 0.164,   change24h: 3.9,  tint: "bg-yellow-500/15 text-yellow-500", hex: "#eab308", glyph: "Ð", precision: 2 },
};

/** Ordered list for market/catalog views. */
export const CRYPTO_LIST: CryptoMarketCoin[] = Object.values(CRYPTO_MARKET);

export const coinFor = (symbol: string): CryptoMarketCoin =>
  CRYPTO_MARKET[symbol] ?? {
    symbol,
    name: symbol,
    price: 0,
    change24h: 0,
    tint: "bg-muted text-muted-foreground",
    hex: "#94a3b8",
    glyph: symbol.slice(0, 1),
    precision: 4,
  };

export const priceOf = (symbol: string): number => coinFor(symbol).price;

/** USD value of a unit amount of a coin. */
export const usdValueOf = (symbol: string, amount: number): number =>
  amount * priceOf(symbol);

/** Format a coin unit amount with its sensible precision (trailing zeros trimmed). */
export const formatCoinAmount = (symbol: string, amount: number): string => {
  const p = coinFor(symbol).precision;
  const fixed = amount.toFixed(p);
  // trim trailing zeros but keep at least 2 decimals for readability
  return fixed.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
};
