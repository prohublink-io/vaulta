import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  fetchStateFromServer,
  saveStateToServer,
  deleteStateFromServer,
} from "@/lib/api";
import type {
  AppState,
  Session,
  Transaction,
  FixedDeposit,
  FxAccount,
  FxTransaction,
  CryptoHolding,
  CryptoTransaction,
  StandingOrder,
  Frequency,
  Notification,
  TxTenor,
} from "./types";
import { TENOR_SECONDS } from "./types";
import { defaultStateFor, alexState } from "./mockData";
import { priceOf } from "@/lib/crypto";

// ── Per-user storage slots ────────────────────────────────────────────────────
type UserKey = "alex" | "veronica";
/** Bump whenever the seed/demo data changes. Any stored state (localStorage or
 *  server) tagged with an older version is discarded, so updated demo data shows
 *  up automatically on next load without anyone clearing their cache. */
const SEED_VERSION = 6;
type Persisted = Partial<AppState> & { __seed?: number };
const ACTIVE_USER_KEY = "vaulta_active_user";
const stateKey = (u: UserKey) => `vaulta_state_${u}`;
const sessionsKey = (u: UserKey) => `vaulta_sessions_${u}`;
const passwordKey = (u: UserKey) => `vaulta_password_${u}`;
const pinKey = (u: UserKey) => `vaulta_pin_${u}`;

const loadActiveUser = (): UserKey => {
  try {
    return localStorage.getItem(ACTIVE_USER_KEY) === "veronica" ? "veronica" : "alex";
  } catch {
    return "alex";
  }
};

const safeMerge = (base: AppState, parsed: Partial<AppState>): AppState => {
  return {
    ...base,
    ...parsed,
    profile: { ...base.profile, ...(parsed.profile ?? {}) },
    settings: {
      ...base.settings,
      ...(parsed.settings ?? {}),
      notifications: { ...base.settings.notifications, ...(parsed.settings?.notifications ?? {}) },
      security: { ...base.settings.security, ...(parsed.settings?.security ?? {}) },
      preferences: { ...base.settings.preferences, ...(parsed.settings?.preferences ?? {}) },
      linkedBanks: parsed.settings?.linkedBanks ?? base.settings.linkedBanks,
    },
  };
};

const loadPassword = (user: UserKey): string | null => {
  try { return localStorage.getItem(passwordKey(user)); } catch { return null; }
};

const loadSessions = (user: UserKey): Session[] => {
  try {
    const raw = localStorage.getItem(sessionsKey(user));
    return raw ? (JSON.parse(raw) as Session[]) : [];
  } catch {
    return [];
  }
};

const loadState = (user: UserKey): AppState => {
  const base = defaultStateFor(user);
  try {
    const raw = localStorage.getItem(stateKey(user));
    let merged = base;
    if (raw) {
      const parsed = JSON.parse(raw) as Persisted;
      // Only restore stored state if it matches the current seed version;
      // otherwise fall back to the fresh seed (self-healing stale cache).
      if (parsed.__seed === SEED_VERSION) merged = safeMerge(base, parsed);
    }
    const storedPassword = loadPassword(user);
    if (storedPassword) {
      merged = {
        ...merged,
        settings: {
          ...merged.settings,
          security: { ...merged.settings.security, password: storedPassword },
        },
      };
    }
    return { ...merged, userKey: user, sessions: loadSessions(user) };
  } catch {
    return base;
  }
};

type Ctx = {
  state: AppState;
  setState: (updater: (s: AppState) => AppState) => void;
  toggleTheme: () => void;
  setAuthed: (v: boolean) => void;
  /** Authenticate a user and start a session. */
  login: (user: UserKey) => void;
  addTransaction: (
    tx: Omit<Transaction, "id" | "reference" | "status" | "date"> &
      Partial<Pick<Transaction, "date" | "status" | "reference" | "tenor">>,
  ) => Transaction;
  transferBetween: (fromId: string, toId: string, amount: number, note?: string) => void;
  sendMoney: (fromId: string, beneficiaryName: string, amount: number, note?: string, tenor?: TxTenor) => void;
  payBill: (fromId: string, biller: string, amount: number, tenor?: TxTenor) => void;
  depositMoney: (toId: string, amount: number) => void;
  addGoalFunds: (goalId: string, amount: number, fromAccountId: string) => void;
  /** Append a notification to the user's feed. */
  pushNotification: (n: Omit<Notification, "id" | "date" | "read"> & Partial<Pick<Notification, "date" | "read">>) => void;
  createFixedDeposit: (principal: number, tenureMonths: number, rate: number, sourceAccountId: string) => FixedDeposit;
  breakFixedDeposit: (id: string) => void;
  convertFx: (fromId: string, toId: string, amount: number, rate: number) => FxTransaction | null;
  /** Buy crypto with cash: debit a cash account, credit the coin holding. */
  buyCrypto: (symbol: string, usdAmount: number, fromAccountId: string) => CryptoTransaction | null;
  /** Sell crypto for cash: debit the coin holding, credit a cash account. */
  sellCrypto: (symbol: string, units: number, toAccountId: string) => CryptoTransaction | null;
  /** Convert one held coin into another at market rates. */
  convertCrypto: (fromSymbol: string, toSymbol: string, units: number) => CryptoTransaction | null;
  createStandingOrder: (so: Omit<StandingOrder, "id" | "reference" | "status">) => StandingOrder;
  updateStandingOrder: (id: string, patch: Partial<StandingOrder>) => void;
  toggleStandingOrder: (id: string) => void;
  deleteStandingOrder: (id: string) => void;
  payLoan: (amount: number, fromAccountId: string) => void;
  setAvatar: (dataUrl: string) => void;
  /** Change the user's password. Persists locally + syncs to server. */
  changePassword: (newPassword: string) => void;
  /** Set or change the 4-digit transaction PIN. Syncs to server cross-device. */
  changePin: (newPin: string) => void;
  /** Verify a PIN entry against local cache / server. Returns true if correct. */
  verifyPin: (enteredPin: string) => Promise<boolean>;
  /** Re-fetch full financial state from the server. Returns true on success. */
  refreshStateFromServer: () => Promise<boolean>;
  /** Reset to the default seed state. */
  resetDemo: () => void;
};

const AppStateContext = createContext<Ctx | null>(null);

/** Users whose accounts are view-only — every money-moving action is blocked. */
const isRestrictedUser = (user: UserKey) => user === "veronica";

export const AppStateProvider = ({ children }: { children: ReactNode }) => {
  const [state, setStateRaw] = useState<AppState>(() => loadState(loadActiveUser()));

  // View-only guard: blocks all spend/send/move actions for restricted accounts.
  const restrictedRef = useRef(isRestrictedUser(state.userKey));
  useEffect(() => { restrictedRef.current = isRestrictedUser(state.userKey); }, [state.userKey]);
  const blockRestricted = (): boolean => {
    if (restrictedRef.current) {
      toast.error("Unavailable", { description: "This account is currently deposit-only." });
      return true;
    }
    return false;
  };

  /** Re-fetch the full financial state from the server and merge it in.
   *  Server wins for financial data; local auth + theme are preserved. */
  const refreshStateFromServer = useCallback(async (): Promise<boolean> => {
    const user = state.userKey;
    const serverState = await fetchStateFromServer(stateKey(user));
    if (!serverState) return false;
    if ((serverState as Persisted).__seed !== SEED_VERSION) return false; // stale server copy
    setStateRaw((prev) => {
      const merged = safeMerge(defaultStateFor(prev.userKey), serverState as Partial<AppState>);
      return {
        ...merged,
        userKey: prev.userKey,
        authed: prev.authed,
        theme: prev.theme,
        sessions: prev.sessions,
      };
    });
    return true;
  }, [state.userKey]);

  // Debounce ref for server saves — avoids hammering on every keystroke
  const serverSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Persist to localStorage (immediate) + server (debounced 1.5 s) ──────────
  useEffect(() => {
    try {
      const { sessions, ...rest } = state;
      const stateNoSessions = { ...rest, __seed: SEED_VERSION };
      const key = stateKey(state.userKey);

      localStorage.setItem(key, JSON.stringify(stateNoSessions));
      localStorage.setItem(ACTIVE_USER_KEY, state.userKey);
      localStorage.setItem(sessionsKey(state.userKey), JSON.stringify(sessions ?? []));

      if (serverSaveTimer.current) clearTimeout(serverSaveTimer.current);
      serverSaveTimer.current = setTimeout(() => {
        saveStateToServer(key, stateNoSessions);
      }, 1500);
    } catch {
      /* ignore quota / network errors */
    }
  }, [state]);

  // ── Hydrate from server after login / user switch ────────────────────────────
  useEffect(() => {
    if (!state.authed) return;
    fetchStateFromServer(stateKey(state.userKey)).then((serverState) => {
      if (!serverState) return; // nothing on server yet — keep local state
      if ((serverState as Persisted).__seed !== SEED_VERSION) return; // stale server copy
      setStateRaw((prev) => {
        const merged = safeMerge(defaultStateFor(prev.userKey), serverState as Partial<AppState>);
        return {
          ...merged,
          userKey: prev.userKey,
          authed: prev.authed,
          theme: prev.theme,
          sessions: prev.sessions,
        };
      });
    });
  }, [state.authed, state.userKey]);

  // theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
  }, [state.theme]);

  const setState = useCallback((updater: (s: AppState) => AppState) => {
    setStateRaw((prev) => updater(prev));
  }, []);

  const toggleTheme = useCallback(() => {
    setState((s) => ({ ...s, theme: s.theme === "dark" ? "light" : "dark" }));
  }, [setState]);

  const setAuthed = useCallback((v: boolean) => {
    setState((s) => ({ ...s, authed: v }));
  }, [setState]);

  const login = useCallback((user: UserKey) => {
    try { localStorage.setItem(ACTIVE_USER_KEY, user); } catch { /* ignore */ }
    const next = loadState(user);
    const newSession: Session = {
      id: `sess-${Date.now()}`,
      device: "Chrome · Web",
      location: "Current session",
      timestamp: new Date().toISOString(),
      current: true,
    };
    setStateRaw((prev) => ({
      ...next,
      authed: true,
      theme: prev.theme,
      sessions: [newSession, ...next.sessions.map((s) => ({ ...s, current: false }))].slice(0, 5),
    }));
  }, []);

  /* ============= Notifications ============= */
  const pushNotification: Ctx["pushNotification"] = useCallback((n) => {
    const note: Notification = {
      id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: n.date ?? new Date().toISOString(),
      read: n.read ?? false,
      title: n.title,
      body: n.body,
      type: n.type,
    };
    setState((s) => ({ ...s, notifications: [note, ...s.notifications] }));
  }, [setState]);

  /** Schedule lifecycle notifications + settle a pending transaction. */
  const scheduleLifecycle = useCallback((tx: Transaction) => {
    const tenor = tx.tenor;
    if (!tenor) return;
    const totalMs = TENOR_SECONDS[tenor] * 1000;
    const friendly = tx.merchant.replace(/^Sent to |^Transfer to |^Transfer from /, "");
    const isWire = tenor === "wire";

    setTimeout(() => {
      pushNotification({
        type: "transaction",
        title: isWire ? "Wire authorized" : "Payment authorized",
        body: `${friendly} · ${tx.reference} cleared authorization.`,
      });
    }, Math.max(800, totalMs * 0.1));

    setTimeout(() => {
      setState((s) => ({
        ...s,
        transactions: s.transactions.map((t) =>
          t.id === tx.id ? { ...t, status: "completed" as const } : t,
        ),
      }));
      pushNotification({
        type: "transaction",
        title: isWire ? "Wire settled" : "Transaction settled",
        body: `${friendly} · ${tx.reference} is now posted to your account.`,
      });
    }, totalMs);
  }, [pushNotification, setState]);

  const addTransaction: Ctx["addTransaction"] = useCallback((tx) => {
    const initialStatus = tx.status ?? (tx.tenor && tx.tenor !== "instant" ? "pending" : "completed");
    const newTx: Transaction = {
      id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: tx.date ?? new Date().toISOString(),
      status: initialStatus,
      reference: tx.reference ?? `BRX-${Math.floor(Math.random() * 90000 + 10000)}`,
      merchant: tx.merchant,
      category: tx.category,
      amount: tx.amount,
      accountId: tx.accountId,
      note: tx.note,
      tenor: tx.tenor,
    };
    setState((s) => ({ ...s, transactions: [newTx, ...s.transactions] }));
    if (initialStatus === "pending") scheduleLifecycle(newTx);
    return newTx;
  }, [setState, scheduleLifecycle]);

  const adjustBalance = (s: AppState, accountId: string, delta: number): AppState => ({
    ...s,
    accounts: s.accounts.map((a) => (a.id === accountId ? { ...a, balance: +(a.balance + delta).toFixed(2) } : a)),
  });

  const transferBetween: Ctx["transferBetween"] = useCallback((fromId, toId, amount, note) => {
    if (blockRestricted()) return;
    setState((s) => {
      let next = adjustBalance(s, fromId, -amount);
      next = adjustBalance(next, toId, amount);
      const ref = `TR-${Math.floor(Math.random() * 90000 + 10000)}`;
      const date = new Date().toISOString();
      const fromName = s.accounts.find((a) => a.id === fromId)?.name ?? "Account";
      const toName = s.accounts.find((a) => a.id === toId)?.name ?? "Account";
      const newTxs: Transaction[] = [
        { id: `t-${Date.now()}-a`, date, merchant: `Transfer to ${toName}`, category: "Transfers", amount: -amount, accountId: fromId, status: "completed", reference: ref, note },
        { id: `t-${Date.now()}-b`, date, merchant: `Transfer from ${fromName}`, category: "Transfers", amount: amount, accountId: toId, status: "completed", reference: ref, note },
      ];
      return { ...next, transactions: [...newTxs, ...next.transactions] };
    });
  }, [setState]);

  const sendMoney: Ctx["sendMoney"] = useCallback((fromId, beneficiaryName, amount, note, tenor) => {
    if (blockRestricted()) return;
    const txTenor: TxTenor = tenor ?? "standard";
    const initialStatus: Transaction["status"] = txTenor === "instant" ? "completed" : "pending";
    const tx: Transaction = {
      id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: new Date().toISOString(),
      merchant: `Sent to ${beneficiaryName}`,
      category: "Transfers",
      amount: -amount,
      accountId: fromId,
      status: initialStatus,
      reference: `SND-${Math.floor(Math.random() * 90000 + 10000)}`,
      note,
      tenor: txTenor,
    };
    setState((s) => {
      const next = adjustBalance(s, fromId, -amount);
      return { ...next, transactions: [tx, ...next.transactions] };
    });
    if (initialStatus === "pending") scheduleLifecycle(tx);
  }, [setState, scheduleLifecycle]);

  const payBill: Ctx["payBill"] = useCallback((fromId, biller, amount, tenor) => {
    if (blockRestricted()) return;
    const txTenor: TxTenor = tenor ?? "fast";
    const initialStatus: Transaction["status"] = txTenor === "instant" ? "completed" : "pending";
    const tx: Transaction = {
      id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: new Date().toISOString(),
      merchant: `${biller} Bill`,
      category: "Utilities",
      amount: -amount,
      accountId: fromId,
      status: initialStatus,
      reference: `BIL-${Math.floor(Math.random() * 90000 + 10000)}`,
      tenor: txTenor,
    };
    setState((s) => {
      const next = adjustBalance(s, fromId, -amount);
      return { ...next, transactions: [tx, ...next.transactions] };
    });
    if (initialStatus === "pending") scheduleLifecycle(tx);
  }, [setState, scheduleLifecycle]);

  const depositMoney: Ctx["depositMoney"] = useCallback((toId, amount) => {
    if (blockRestricted()) return;
    setState((s) => {
      const next = adjustBalance(s, toId, amount);
      const tx: Transaction = {
        id: `t-${Date.now()}`,
        date: new Date().toISOString(),
        merchant: "External Deposit",
        category: "Transfers",
        amount: amount,
        accountId: toId,
        status: "completed",
        reference: `DEP-${Math.floor(Math.random() * 90000 + 10000)}`,
      };
      return { ...next, transactions: [tx, ...next.transactions] };
    });
  }, [setState]);

  const addGoalFunds: Ctx["addGoalFunds"] = useCallback((goalId, amount, fromAccountId) => {
    if (blockRestricted()) return;
    setState((s) => {
      const next = adjustBalance(s, fromAccountId, -amount);
      return {
        ...next,
        goals: next.goals.map((g) => (g.id === goalId ? { ...g, saved: +(g.saved + amount).toFixed(2) } : g)),
      };
    });
  }, [setState]);

  /* ============= Fixed deposits ============= */
  const createFixedDeposit: Ctx["createFixedDeposit"] = useCallback((principal, tenureMonths, rate, sourceAccountId) => {
    const start = new Date();
    const maturity = new Date(start);
    maturity.setMonth(maturity.getMonth() + tenureMonths);
    const id = `FD-${String(Math.floor(Math.random() * 90000 + 10000))}`;
    const fd: FixedDeposit = {
      id,
      principal,
      rate,
      startDate: start.toISOString(),
      maturityDate: maturity.toISOString(),
      status: "Active",
      sourceAccountId,
      tenureMonths,
    };
    setState((s) => {
      const next = adjustBalance(s, sourceAccountId, -principal);
      const tx: Transaction = {
        id: `t-${Date.now()}`,
        date: new Date().toISOString(),
        merchant: `Fixed Deposit ${id}`,
        category: "Deposits",
        amount: -principal,
        accountId: sourceAccountId,
        status: "completed",
        reference: id,
      };
      return {
        ...next,
        fixedDeposits: [fd, ...next.fixedDeposits],
        transactions: [tx, ...next.transactions],
      };
    });
    return fd;
  }, [setState]);

  const breakFixedDeposit: Ctx["breakFixedDeposit"] = useCallback((id) => {
    setState((s) => {
      const fd = s.fixedDeposits.find((d) => d.id === id);
      if (!fd || fd.status !== "Active") return s;
      const penalty = +(fd.principal * 0.01).toFixed(2);
      const refund = +(fd.principal - penalty).toFixed(2);
      const target = s.accounts.find((a) => a.id === "checking") ? "checking" : s.accounts[0]?.id;
      let next = adjustBalance(s, target, refund);
      next = {
        ...next,
        fixedDeposits: next.fixedDeposits.map((d) => (d.id === id ? { ...d, status: "Broken" as const } : d)),
      };
      const tx: Transaction = {
        id: `t-${Date.now()}`,
        date: new Date().toISOString(),
        merchant: `FD Break ${id} (penalty $${penalty.toFixed(2)})`,
        category: "Deposits",
        amount: refund,
        accountId: target,
        status: "completed",
        reference: id,
      };
      return { ...next, transactions: [tx, ...next.transactions] };
    });
  }, [setState]);

  /* ============= FX ============= */
  const convertFx: Ctx["convertFx"] = useCallback((fromId, toId, amount, rate) => {
    if (blockRestricted()) return null;
    let result: FxTransaction | null = null;
    setState((s) => {
      const fromAcc = s.fxAccounts.find((a) => a.id === fromId);
      const toAcc = s.fxAccounts.find((a) => a.id === toId);
      if (!fromAcc || !toAcc || fromAcc.balance < amount) return s;
      const converted = +(amount * rate).toFixed(2);
      const fx: FxTransaction = {
        id: `fx-${Date.now()}`,
        date: new Date().toISOString(),
        from: fromAcc.currency,
        to: toAcc.currency,
        amount,
        converted,
        rate,
        status: "completed",
      };
      result = fx;
      return {
        ...s,
        fxAccounts: s.fxAccounts.map((a) => {
          if (a.id === fromId) return { ...a, balance: +(a.balance - amount).toFixed(2) };
          if (a.id === toId) return { ...a, balance: +(a.balance + converted).toFixed(2) };
          return a;
        }),
        fxTransactions: [fx, ...s.fxTransactions],
      };
    });
    return result;
  }, [setState]);

  /* ============= Crypto ============= */
  /** Upsert a coin holding by symbol, adding `delta` units (clamped at 0). */
  const upsertHolding = (holdings: CryptoHolding[], symbol: string, name: string, delta: number): CryptoHolding[] => {
    const existing = holdings.find((h) => h.symbol === symbol);
    if (existing) {
      return holdings.map((h) =>
        h.symbol === symbol ? { ...h, amount: Math.max(0, +(h.amount + delta).toFixed(10)) } : h,
      );
    }
    if (delta <= 0) return holdings;
    return [...holdings, { id: `c-${symbol.toLowerCase()}-${Date.now()}`, symbol, name, amount: +delta.toFixed(10) }];
  };

  const buyCrypto: Ctx["buyCrypto"] = useCallback((symbol, usdAmount, fromAccountId) => {
    if (blockRestricted()) return null;
    const price = priceOf(symbol);
    if (price <= 0 || usdAmount <= 0) return null;
    const units = +(usdAmount / price).toFixed(10);
    const ctx: CryptoTransaction = {
      id: `ct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: new Date().toISOString(),
      type: "buy",
      symbol,
      amount: units,
      price,
      usdValue: +usdAmount.toFixed(2),
      status: "completed",
    };
    setState((s) => {
      const acc = s.accounts.find((a) => a.id === fromAccountId);
      if (!acc) return s;
      const name = s.cryptoHoldings.find((h) => h.symbol === symbol)?.name ?? symbol;
      const next = adjustBalance(s, fromAccountId, -usdAmount);
      const tx: Transaction = {
        id: `t-${Date.now()}`,
        date: ctx.date,
        merchant: `Bought ${symbol}`,
        category: "Crypto",
        amount: -(+usdAmount.toFixed(2)),
        accountId: fromAccountId,
        status: "completed",
        reference: `CRX-${Math.floor(Math.random() * 90000 + 10000)}`,
      };
      return {
        ...next,
        cryptoHoldings: upsertHolding(next.cryptoHoldings, symbol, name, units),
        cryptoTransactions: [ctx, ...next.cryptoTransactions],
        transactions: [tx, ...next.transactions],
      };
    });
    return ctx;
  }, [setState]);

  const sellCrypto: Ctx["sellCrypto"] = useCallback((symbol, units, toAccountId) => {
    if (blockRestricted()) return null;
    const price = priceOf(symbol);
    if (price <= 0 || units <= 0) return null;
    const usd = +(units * price).toFixed(2);
    const ctx: CryptoTransaction = {
      id: `ct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: new Date().toISOString(),
      type: "sell",
      symbol,
      amount: units,
      price,
      usdValue: usd,
      status: "completed",
    };
    let ok = true;
    setState((s) => {
      const holding = s.cryptoHoldings.find((h) => h.symbol === symbol);
      const acc = s.accounts.find((a) => a.id === toAccountId);
      if (!holding || holding.amount < units || !acc) { ok = false; return s; }
      const next = adjustBalance(s, toAccountId, usd);
      const tx: Transaction = {
        id: `t-${Date.now()}`,
        date: ctx.date,
        merchant: `Sold ${symbol}`,
        category: "Crypto",
        amount: usd,
        accountId: toAccountId,
        status: "completed",
        reference: `CRX-${Math.floor(Math.random() * 90000 + 10000)}`,
      };
      return {
        ...next,
        cryptoHoldings: upsertHolding(next.cryptoHoldings, symbol, holding.name, -units),
        cryptoTransactions: [ctx, ...next.cryptoTransactions],
        transactions: [tx, ...next.transactions],
      };
    });
    return ok ? ctx : null;
  }, [setState]);

  const convertCrypto: Ctx["convertCrypto"] = useCallback((fromSymbol, toSymbol, units) => {
    if (blockRestricted()) return null;
    const fromPrice = priceOf(fromSymbol);
    const toPrice = priceOf(toSymbol);
    if (fromPrice <= 0 || toPrice <= 0 || units <= 0 || fromSymbol === toSymbol) return null;
    const usd = +(units * fromPrice).toFixed(2);
    const toUnits = +(usd / toPrice).toFixed(10);
    const ctx: CryptoTransaction = {
      id: `ct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: new Date().toISOString(),
      type: "convert",
      symbol: fromSymbol,
      amount: units,
      price: fromPrice,
      usdValue: usd,
      toSymbol,
      toAmount: toUnits,
      status: "completed",
    };
    let ok = true;
    setState((s) => {
      const from = s.cryptoHoldings.find((h) => h.symbol === fromSymbol);
      if (!from || from.amount < units) { ok = false; return s; }
      const toName = s.cryptoHoldings.find((h) => h.symbol === toSymbol)?.name ?? toSymbol;
      let holdings = upsertHolding(s.cryptoHoldings, fromSymbol, from.name, -units);
      holdings = upsertHolding(holdings, toSymbol, toName, toUnits);
      return {
        ...s,
        cryptoHoldings: holdings,
        cryptoTransactions: [ctx, ...s.cryptoTransactions],
      };
    });
    return ok ? ctx : null;
  }, [setState]);

  /* ============= Standing orders ============= */
  const createStandingOrder: Ctx["createStandingOrder"] = useCallback((so) => {
    const id = `SO-${String(Math.floor(Math.random() * 9000 + 1000))}`;
    const order: StandingOrder = { ...so, id, reference: id, status: "Active" };
    setState((s) => ({ ...s, standingOrders: [order, ...s.standingOrders] }));
    return order;
  }, [setState]);

  const updateStandingOrder: Ctx["updateStandingOrder"] = useCallback((id, patch) => {
    setState((s) => ({
      ...s,
      standingOrders: s.standingOrders.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    }));
  }, [setState]);

  const toggleStandingOrder: Ctx["toggleStandingOrder"] = useCallback((id) => {
    setState((s) => ({
      ...s,
      standingOrders: s.standingOrders.map((o) =>
        o.id === id ? { ...o, status: o.status === "Active" ? "Paused" : "Active" } : o,
      ),
    }));
  }, [setState]);

  const deleteStandingOrder: Ctx["deleteStandingOrder"] = useCallback((id) => {
    setState((s) => ({ ...s, standingOrders: s.standingOrders.filter((o) => o.id !== id) }));
  }, [setState]);

  /* ============= Loan ============= */
  const payLoan: Ctx["payLoan"] = useCallback((amount, fromAccountId) => {
    if (blockRestricted()) return;
    setState((s) => {
      if (!s.loan) return s;
      const next = adjustBalance(s, fromAccountId, -amount);
      const remaining = Math.max(0, +(s.loan.remaining - amount).toFixed(2));
      const tx: Transaction = {
        id: `t-${Date.now()}`,
        date: new Date().toISOString(),
        merchant: `Loan Payment ${s.loan.id}`,
        category: "Loans",
        amount: -amount,
        accountId: fromAccountId,
        status: "completed",
        reference: s.loan.id,
      };
      return {
        ...next,
        loan: { ...s.loan, remaining },
        transactions: [tx, ...next.transactions],
      };
    });
  }, [setState]);

  const setAvatar: Ctx["setAvatar"] = useCallback((dataUrl) => {
    setState((s) => ({ ...s, profile: { ...s.profile, avatarUrl: dataUrl } }));
  }, [setState]);

  const changePassword: Ctx["changePassword"] = useCallback((newPassword) => {
    const key = passwordKey(state.userKey);
    localStorage.setItem(key, newPassword);
    saveStateToServer(key, { password: newPassword });
    setState((s) => ({
      ...s,
      settings: { ...s.settings, security: { ...s.settings.security, password: newPassword } },
    }));
  }, [setState, state.userKey]);

  const changePin: Ctx["changePin"] = useCallback((newPin) => {
    const key = pinKey(state.userKey);
    localStorage.setItem(key, newPin);
    saveStateToServer(key, { pin: newPin });
    setState((s) => ({
      ...s,
      settings: { ...s.settings, security: { ...s.settings.security, pin: newPin } },
    }));
  }, [setState, state.userKey]);

  const verifyPin: Ctx["verifyPin"] = useCallback(async (enteredPin) => {
    const key = pinKey(state.userKey);
    const local = (() => { try { return localStorage.getItem(key); } catch { return null; } })();
    if (local) return enteredPin === local;
    const serverData = await fetchStateFromServer(key);
    const serverPin = (serverData as { pin?: string } | null)?.pin ?? null;
    if (serverPin) {
      try { localStorage.setItem(key, serverPin); } catch { /* ignore */ }
      return enteredPin === serverPin;
    }
    return false; // no PIN set
  }, [state.userKey]);

  const resetDemo = useCallback(() => {
    const user = state.userKey;
    try {
      localStorage.removeItem(stateKey(user));
      localStorage.removeItem(sessionsKey(user));
      localStorage.removeItem(passwordKey(user));
      localStorage.removeItem(pinKey(user));
    } catch {
      // Ignore storage errors — proceed with reload regardless
    }

    deleteStateFromServer(stateKey(user)).catch(() => {});
    deleteStateFromServer(passwordKey(user)).catch(() => {});
    deleteStateFromServer(pinKey(user)).catch(() => {});

    window.location.href = "/";
  }, [state.userKey]);

  const value = useMemo<Ctx>(
    () => ({
      state,
      setState,
      toggleTheme,
      setAuthed,
      login,
      addTransaction,
      transferBetween,
      sendMoney,
      payBill,
      depositMoney,
      addGoalFunds,
      pushNotification,
      createFixedDeposit,
      breakFixedDeposit,
      convertFx,
      buyCrypto,
      sellCrypto,
      convertCrypto,
      createStandingOrder,
      updateStandingOrder,
      toggleStandingOrder,
      deleteStandingOrder,
      payLoan,
      setAvatar,
      changePassword,
      changePin,
      verifyPin,
      refreshStateFromServer,
      resetDemo,
    }),
    [state, setState, toggleTheme, setAuthed, login, addTransaction, transferBetween, sendMoney, payBill, depositMoney, addGoalFunds, pushNotification, createFixedDeposit, breakFixedDeposit, convertFx, buyCrypto, sellCrypto, convertCrypto, createStandingOrder, updateStandingOrder, toggleStandingOrder, deleteStandingOrder, payLoan, setAvatar, changePassword, changePin, verifyPin, refreshStateFromServer, resetDemo],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
};

export const useAppState = () => {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("useAppState must be used within AppStateProvider");
  return ctx;
};

export const useTotalBalance = () => {
  const { state } = useAppState();
  return state.accounts.reduce((sum, a) => sum + a.balance, 0);
};

/** True when the signed-in account is view-only (all spend/send actions blocked). */
export const useIsRestricted = (): boolean => {
  const { state } = useAppState();
  return isRestrictedUser(state.userKey);
};

/** Total USD value of the user's crypto holdings at current market prices. */
export const useTotalCryptoValue = () => {
  const { state } = useAppState();
  return state.cryptoHoldings.reduce((sum, h) => sum + h.amount * priceOf(h.symbol), 0);
};

/* helper used elsewhere */
export const rateForTenure = (months: number): number => {
  if (months <= 3) return 5.5;
  if (months <= 6) return 6.8;
  if (months <= 12) return 7.25;
  return 7.75;
};

/* placeholder export so any leftover import doesn't break */
export const _alexState = alexState;

/* Frequency helper */
export const advanceDate = (iso: string, freq: Frequency): string => {
  const d = new Date(iso);
  if (freq === "Weekly") d.setDate(d.getDate() + 7);
  if (freq === "Monthly") d.setMonth(d.getMonth() + 1);
  if (freq === "Quarterly") d.setMonth(d.getMonth() + 3);
  if (freq === "Annually") d.setFullYear(d.getFullYear() + 1);
  return d.toISOString();
};
