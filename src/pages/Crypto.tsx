import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { TrendingUp, TrendingDown, Bitcoin, ArrowRightLeft, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { useAppState, useTotalCryptoValue, useIsRestricted } from "@/state/AppState";
import { AnimatedNumber } from "@/components/vaulta/AnimatedNumber";
import { TxLoader } from "@/components/vaulta/TxLoader";
import { formatCurrency, formatDate } from "@/lib/format";
import { CRYPTO_LIST, coinFor, priceOf, formatCoinAmount } from "@/lib/crypto";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { CryptoHolding } from "@/state/types";

const fmtUsd = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ── Small shared bits ──────────────────────────────────────────────────────── */

const CoinToken = ({ symbol, size = "md" }: { symbol: string; size?: "sm" | "md" | "lg" }) => {
  const c = coinFor(symbol);
  const dim = size === "lg" ? "h-11 w-11 text-xl" : size === "sm" ? "h-8 w-8 text-sm" : "h-10 w-10 text-lg";
  return (
    <div className={cn("flex shrink-0 items-center justify-center rounded-full font-bold leading-none", dim, c.tint)}>
      {c.glyph}
    </div>
  );
};

const Change = ({ v, className }: { v: number; className?: string }) => (
  <span className={cn("inline-flex items-center gap-0.5 font-semibold", v >= 0 ? "text-success" : "text-destructive", className)}>
    {v >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
    {v >= 0 ? "+" : ""}{v.toFixed(2)}%
  </span>
);

const Row = ({ k, v, accent }: { k: string; v: string; accent?: boolean }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-muted-foreground">{k}</span>
    <span className={cn("text-right font-medium tabular-nums", accent && "font-display text-base text-primary")}>{v}</span>
  </div>
);

/* ── Page ────────────────────────────────────────────────────────────────────── */

const Crypto = () => {
  const { state, buyCrypto, sellCrypto, convertCrypto } = useAppState();
  const total = useTotalCryptoValue();
  const restricted = useIsRestricted();

  const holdings = useMemo(
    () => state.cryptoHoldings.filter((h) => h.amount > 0).sort((a, b) => b.amount * priceOf(b.symbol) - a.amount * priceOf(a.symbol)),
    [state.cryptoHoldings],
  );
  const isEmpty = holdings.length === 0;

  // Weighted 24h change across the portfolio
  const portfolioChange = useMemo(() => {
    if (total <= 0) return 0;
    const weighted = holdings.reduce((s, h) => s + h.amount * priceOf(h.symbol) * coinFor(h.symbol).change24h, 0);
    return weighted / total;
  }, [holdings, total]);

  const cashAccounts = state.accounts;

  // ── Trade form state ─────────────────────────────────────────────────────────
  const [tab, setTab] = useState<"buy" | "sell" | "convert">("buy");

  const [buyCoin, setBuyCoin] = useState("BTC");
  const [buyUsd, setBuyUsd] = useState("");
  const [buyFrom, setBuyFrom] = useState(cashAccounts[0]?.id ?? "");

  const [sellCoin, setSellCoin] = useState(holdings[0]?.symbol ?? "BTC");
  const [sellUnits, setSellUnits] = useState("");
  const [sellTo, setSellTo] = useState(cashAccounts[0]?.id ?? "");

  const [convFrom, setConvFrom] = useState(holdings[0]?.symbol ?? "BTC");
  const [convTo, setConvTo] = useState("ETH");
  const [convUnits, setConvUnits] = useState("");

  const [reviewOpen, setReviewOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const [pageLoading, setPageLoading] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setPageLoading(false), 900);
    return () => clearTimeout(t);
  }, []);

  const buyUsdNum = parseFloat(buyUsd) || 0;
  const buyUnits = buyUsdNum / priceOf(buyCoin);
  const fromAcc = cashAccounts.find((a) => a.id === buyFrom);

  const sellUnitsNum = parseFloat(sellUnits) || 0;
  const sellHolding = holdings.find((h) => h.symbol === sellCoin);
  const sellUsd = sellUnitsNum * priceOf(sellCoin);

  const convUnitsNum = parseFloat(convUnits) || 0;
  const convHolding = holdings.find((h) => h.symbol === convFrom);
  const convToUnits = (convUnitsNum * priceOf(convFrom)) / priceOf(convTo);

  const handleReview = () => {
    if (restricted) { toast.error("Unavailable", { description: "This account is currently deposit-only." }); return; }
    if (tab === "buy") {
      if (!fromAcc) { toast.error("Select a funding account"); return; }
      if (buyUsdNum <= 0) { toast.error("Enter an amount"); return; }
      if (buyUsdNum > fromAcc.balance) { toast.error("Insufficient account balance"); return; }
    } else if (tab === "sell") {
      if (!sellHolding) { toast.error("You don't hold this coin"); return; }
      if (sellUnitsNum <= 0) { toast.error("Enter an amount"); return; }
      if (sellUnitsNum > sellHolding.amount) { toast.error("Amount exceeds your holding"); return; }
    } else {
      if (convFrom === convTo) { toast.error("Choose two different coins"); return; }
      if (!convHolding) { toast.error("You don't hold this coin"); return; }
      if (convUnitsNum <= 0) { toast.error("Enter an amount"); return; }
      if (convUnitsNum > convHolding.amount) { toast.error("Amount exceeds your holding"); return; }
    }
    setReviewOpen(true);
  };

  const handleConfirm = () => {
    setReviewOpen(false);
    setLoading(true);
    setTimeout(() => {
      let ok = false;
      if (tab === "buy") {
        ok = !!buyCrypto(buyCoin, buyUsdNum, buyFrom);
        if (ok) { toast.success("Purchase complete", { description: `Bought ${formatCoinAmount(buyCoin, buyUnits)} ${buyCoin}` }); setBuyUsd(""); }
      } else if (tab === "sell") {
        ok = !!sellCrypto(sellCoin, sellUnitsNum, sellTo);
        if (ok) { toast.success("Sale complete", { description: `Sold ${formatCoinAmount(sellCoin, sellUnitsNum)} ${sellCoin} for ${formatCurrency(sellUsd)}` }); setSellUnits(""); }
      } else {
        ok = !!convertCrypto(convFrom, convTo, convUnitsNum);
        if (ok) { toast.success("Conversion complete", { description: `${formatCoinAmount(convFrom, convUnitsNum)} ${convFrom} → ${formatCoinAmount(convTo, convToUnits)} ${convTo}` }); setConvUnits(""); }
      }
      setLoading(false);
      if (!ok) toast.error("Trade could not be completed");
    }, 1300);
  };

  const reviewRows = (() => {
    if (tab === "buy") return [
      { k: "Buy", v: `${formatCoinAmount(buyCoin, buyUnits)} ${buyCoin}`, accent: true },
      { k: "Cost", v: formatCurrency(buyUsdNum) },
      { k: "From", v: fromAcc?.name ?? "—" },
      { k: "Price", v: `${formatCurrency(priceOf(buyCoin))} / ${buyCoin}` },
    ];
    if (tab === "sell") return [
      { k: "Sell", v: `${formatCoinAmount(sellCoin, sellUnitsNum)} ${sellCoin}` },
      { k: "Receive", v: formatCurrency(sellUsd), accent: true },
      { k: "To", v: cashAccounts.find((a) => a.id === sellTo)?.name ?? "—" },
      { k: "Price", v: `${formatCurrency(priceOf(sellCoin))} / ${sellCoin}` },
    ];
    return [
      { k: "Convert", v: `${formatCoinAmount(convFrom, convUnitsNum)} ${convFrom}` },
      { k: "Receive", v: `${formatCoinAmount(convTo, convToUnits)} ${convTo}`, accent: true },
      { k: "Value", v: formatCurrency(convUnitsNum * priceOf(convFrom)) },
    ];
  })();

  if (pageLoading) return <CryptoSkeleton />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">Crypto</h1>
        <p className="mt-1 text-sm text-muted-foreground">Buy, sell and convert digital assets — held separately from your cash balance.</p>
      </div>

      {/* Portfolio value */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="rounded-2xl border border-border bg-gradient-card p-5 shadow-card md:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
              <Bitcoin className="h-3.5 w-3.5" /> Crypto portfolio value
            </p>
            <p className="mt-1 font-display text-[32px] font-bold leading-tight tracking-tight tabular-nums md:text-[38px]">
              <span className="text-muted-foreground">$</span>
              <AnimatedNumber value={total} />
            </p>
            {!isEmpty && (
              <p className="mt-1 text-[13px] text-muted-foreground">
                <Change v={portfolioChange} className="text-[13px]" /> <span className="ml-1">last 24h</span>
              </p>
            )}
          </div>
          <div className="rounded-xl border border-border bg-background/60 px-4 py-3 text-right">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Coins held</p>
            <p className="font-display text-2xl font-bold tabular-nums">{holdings.length}</p>
          </div>
        </div>

        {/* Allocation bar */}
        {!isEmpty && (
          <div className="mt-5">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
              {holdings.map((h) => {
                const pct = (h.amount * priceOf(h.symbol)) / total * 100;
                return (
                  <div
                    key={h.id}
                    className="h-full"
                    style={{ width: `${pct}%`, backgroundColor: coinFor(h.symbol).hex }}
                    title={`${h.symbol} ${pct.toFixed(1)}%`}
                  />
                );
              })}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
              {holdings.map((h) => (
                <span key={h.id} className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: coinFor(h.symbol).hex }} />
                  {h.symbol} {((h.amount * priceOf(h.symbol)) / total * 100).toFixed(1)}%
                </span>
              ))}
            </div>
          </div>
        )}
      </motion.div>

      {isEmpty && (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center shadow-card">
          <Wallet className="mx-auto h-9 w-9 text-muted-foreground" />
          <p className="mt-3 font-medium">No crypto yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Buy your first coin below to start your portfolio.</p>
        </div>
      )}

      {/* Holdings grid */}
      {!isEmpty && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {holdings.map((h) => (
            <HoldingCard
              key={h.id}
              holding={h}
              onBuy={() => { setTab("buy"); setBuyCoin(h.symbol); }}
              onSell={() => { setTab("sell"); setSellCoin(h.symbol); }}
            />
          ))}
        </div>
      )}

      {/* Trade + Market */}
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        {/* Trade panel */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-card md:p-6">
          <h2 className="font-display text-lg font-semibold">Trade</h2>
          <p className="mt-1 text-sm text-muted-foreground">Buy with cash, sell to cash, or convert between coins.</p>

          <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mt-4">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="buy">Buy</TabsTrigger>
              <TabsTrigger value="sell">Sell</TabsTrigger>
              <TabsTrigger value="convert">Convert</TabsTrigger>
            </TabsList>

            {/* BUY */}
            <TabsContent value="buy" className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <Label>Coin</Label>
                <Select value={buyCoin} onValueChange={setBuyCoin}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CRYPTO_LIST.map((c) => (
                      <SelectItem key={c.symbol} value={c.symbol}>{c.glyph} {c.name} ({c.symbol}) · {formatCurrency(c.price)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Pay from</Label>
                <Select value={buyFrom} onValueChange={setBuyFrom}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {cashAccounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name} · {formatCurrency(a.balance)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Amount (USD)</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">$</span>
                  <Input inputMode="decimal" value={buyUsd} onChange={(e) => setBuyUsd(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0.00" className="pl-7 font-display text-base font-semibold tabular-nums" />
                </div>
              </div>
              <TradePreview label="You receive" value={`${formatCoinAmount(buyCoin, buyUnits || 0)} ${buyCoin}`} sub={`1 ${buyCoin} = ${formatCurrency(priceOf(buyCoin))}`} />
              <Button onClick={handleReview} className="w-full bg-gradient-primary shadow-glow">Review purchase</Button>
            </TabsContent>

            {/* SELL */}
            <TabsContent value="sell" className="mt-4 space-y-4">
              {isEmpty ? (
                <p className="py-6 text-center text-sm text-muted-foreground">You have no coins to sell yet.</p>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <Label>Coin</Label>
                    <Select value={sellCoin} onValueChange={setSellCoin}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {holdings.map((h) => (
                          <SelectItem key={h.id} value={h.symbol}>{coinFor(h.symbol).glyph} {h.name} · {formatCoinAmount(h.symbol, h.amount)} {h.symbol}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label>Amount ({sellCoin})</Label>
                      <button type="button" onClick={() => sellHolding && setSellUnits(String(sellHolding.amount))} className="text-xs font-medium text-primary hover:underline">Max</button>
                    </div>
                    <Input inputMode="decimal" value={sellUnits} onChange={(e) => setSellUnits(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0.00" className="font-display text-base font-semibold tabular-nums" />
                    <p className="text-[11px] text-muted-foreground">Holding: {sellHolding ? formatCoinAmount(sellCoin, sellHolding.amount) : "0"} {sellCoin}</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Deposit to</Label>
                    <Select value={sellTo} onValueChange={setSellTo}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {cashAccounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>{a.name} · {formatCurrency(a.balance)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <TradePreview label="You receive" value={formatCurrency(sellUsd || 0)} sub={`1 ${sellCoin} = ${formatCurrency(priceOf(sellCoin))}`} />
                  <Button onClick={handleReview} className="w-full bg-gradient-primary shadow-glow">Review sale</Button>
                </>
              )}
            </TabsContent>

            {/* CONVERT */}
            <TabsContent value="convert" className="mt-4 space-y-4">
              {isEmpty ? (
                <p className="py-6 text-center text-sm text-muted-foreground">You have no coins to convert yet.</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>From</Label>
                      <Select value={convFrom} onValueChange={setConvFrom}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {holdings.map((h) => (
                            <SelectItem key={h.id} value={h.symbol}>{coinFor(h.symbol).glyph} {h.symbol}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>To</Label>
                      <Select value={convTo} onValueChange={setConvTo}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {CRYPTO_LIST.filter((c) => c.symbol !== convFrom).map((c) => (
                            <SelectItem key={c.symbol} value={c.symbol}>{c.glyph} {c.symbol}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label>Amount ({convFrom})</Label>
                      <button type="button" onClick={() => convHolding && setConvUnits(String(convHolding.amount))} className="text-xs font-medium text-primary hover:underline">Max</button>
                    </div>
                    <Input inputMode="decimal" value={convUnits} onChange={(e) => setConvUnits(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0.00" className="font-display text-base font-semibold tabular-nums" />
                    <p className="text-[11px] text-muted-foreground">Holding: {convHolding ? formatCoinAmount(convFrom, convHolding.amount) : "0"} {convFrom}</p>
                  </div>
                  <TradePreview label="You receive" value={`${formatCoinAmount(convTo, convToUnits || 0)} ${convTo}`} sub={`1 ${convFrom} = ${formatCoinAmount(convTo, priceOf(convFrom) / priceOf(convTo))} ${convTo}`} />
                  <Button onClick={handleReview} className="w-full bg-gradient-primary shadow-glow"><ArrowRightLeft className="mr-2 h-4 w-4" />Review conversion</Button>
                </>
              )}
            </TabsContent>
          </Tabs>
        </div>

        {/* Market table */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-card md:p-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">Market</h2>
            <span className="text-xs text-muted-foreground">Prices as of today</span>
          </div>
          <div className="overflow-hidden rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Coin</th>
                  <th className="px-4 py-2 text-right font-medium">Price</th>
                  <th className="px-4 py-2 text-right font-medium">24h</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {CRYPTO_LIST.map((c) => (
                  <tr key={c.symbol} className="hover:bg-muted/30">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <CoinToken symbol={c.symbol} size="sm" />
                        <div className="leading-tight">
                          <p className="font-medium">{c.name}</p>
                          <p className="text-[11px] text-muted-foreground">{c.symbol}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(c.price)}</td>
                    <td className="px-4 py-2.5 text-right"><Change v={c.change24h} className="text-xs" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* History */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        <div className="border-b border-border p-5">
          <h2 className="font-display text-lg font-semibold">Crypto activity</h2>
          <p className="text-sm text-muted-foreground">Your recent buys, sells and conversions</p>
        </div>
        {state.cryptoTransactions.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">No crypto transactions yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {state.cryptoTransactions.slice(0, 12).map((ct) => {
              const isConvert = ct.type === "convert";
              const credit = ct.type === "sell";
              return (
                <li key={ct.id} className="flex items-center gap-4 px-5 py-3.5">
                  <CoinToken symbol={ct.symbol} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium capitalize">
                      {ct.type} {ct.symbol}
                      {isConvert && ct.toSymbol ? ` → ${ct.toSymbol}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatDate(ct.date)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold tabular-nums">
                      {isConvert
                        ? `${formatCoinAmount(ct.symbol, ct.amount)} → ${formatCoinAmount(ct.toSymbol ?? "", ct.toAmount ?? 0)}`
                        : `${credit ? "+" : "-"}${formatCoinAmount(ct.symbol, ct.amount)} ${ct.symbol}`}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">{formatCurrency(ct.usdValue)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Review dialog */}
      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{tab === "buy" ? "Confirm purchase" : tab === "sell" ? "Confirm sale" : "Confirm conversion"}</DialogTitle>
            <DialogDescription>Review your crypto trade before confirming.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4 text-sm">
            {reviewRows.map((r) => <Row key={r.k} k={r.k} v={r.v} accent={r.accent} />)}
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="ghost" onClick={() => setReviewOpen(false)}>Cancel</Button>
            <Button onClick={handleConfirm} className="bg-gradient-primary shadow-glow">Confirm</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <TxLoader open={loading} label="Processing trade…" />
    </div>
  );
};

/* ── Holding card ────────────────────────────────────────────────────────────── */

const HoldingCard = ({ holding, onBuy, onSell }: { holding: CryptoHolding; onBuy: () => void; onSell: () => void }) => {
  const c = coinFor(holding.symbol);
  const usd = holding.amount * c.price;
  return (
    <motion.div
      whileHover={{ y: -3 }}
      transition={{ type: "spring", stiffness: 300, damping: 22 }}
      className="rounded-2xl border border-border bg-gradient-card p-5 shadow-card"
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <CoinToken symbol={holding.symbol} size="lg" />
          <div>
            <p className="text-sm font-semibold">{holding.name}</p>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{holding.symbol}</p>
          </div>
        </div>
        <Change v={c.change24h} className="text-xs" />
      </div>
      <p className="mt-4 font-display text-2xl font-bold tabular-nums">${fmtUsd(usd)}</p>
      <p className="text-xs text-muted-foreground tabular-nums">{formatCoinAmount(holding.symbol, holding.amount)} {holding.symbol} · {formatCurrency(c.price)}</p>
      <div className="mt-4 flex gap-2">
        <Button size="sm" variant="outline" className="flex-1" onClick={onBuy}>Buy</Button>
        <Button size="sm" variant="outline" className="flex-1" onClick={onSell}>Sell</Button>
      </div>
    </motion.div>
  );
};

const TradePreview = ({ label, value, sub }: { label: string; value: string; sub: string }) => (
  <div className="rounded-xl border border-border bg-muted/40 p-4">
    <div className="flex items-center justify-between text-xs text-muted-foreground">
      <span>{label}</span>
      <span>{sub}</span>
    </div>
    <p className="mt-1 font-display text-2xl font-bold tabular-nums">{value}</p>
  </div>
);

const CryptoSkeleton = () => (
  <div className="space-y-6">
    <div>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="mt-2 h-4 w-80" />
    </div>
    <div className="rounded-2xl border border-border bg-card p-5 shadow-card md:p-6">
      <Skeleton className="h-4 w-44" />
      <Skeleton className="mt-2 h-10 w-56" />
      <Skeleton className="mt-5 h-2.5 w-full rounded-full" />
    </div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-40 w-full rounded-2xl" />
      ))}
    </div>
    <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
      <Skeleton className="h-80 w-full rounded-2xl" />
      <Skeleton className="h-80 w-full rounded-2xl" />
    </div>
  </div>
);

export default Crypto;
