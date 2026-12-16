export type AccountType = "checking" | "savings" | "investment";

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  number: string;
  routing: string;
  iban: string;
  /** SWIFT/BIC code used for receiving international wires. */
  swift: string;
  network: "Visa" | "Mastercard" | "Amex";
  balance: number;
  color: "violet" | "mint" | "indigo";
}

export type TxCategory =
  | "Food"
  | "Transport"
  | "Shopping"
  | "Utilities"
  | "Transfers"
  | "Salary"
  | "Entertainment"
  | "Health"
  | "FX"
  | "Deposits"
  | "Loans"
  | "Crypto";

/** Lifecycle tenor (total seconds from initiated → settled). Drives the
 * progressive timeline shown on the transaction detail page. */
export type TxTenor = "instant" | "fast" | "standard" | "slow" | "wire";
export const TENOR_SECONDS: Record<TxTenor, number> = {
  instant: 8,              // simulated deposits
  fast: 25,                // bills, internal transfers
  standard: 90,            // domestic transfers
  slow: 60 * 8,            // FD / Loan repayment clearing
  wire: 60 * 25,           // international wires (compressed for demo)
};

export interface Transaction {
  id: string;
  date: string; // ISO
  merchant: string;
  category: TxCategory;
  amount: number; // positive = credit, negative = debit
  accountId: string;
  status: "completed" | "pending";
  reference: string;
  note?: string;
  /** When set, the timeline progresses across this duration before settling. */
  tenor?: TxTenor;
}

/* Crypto */
/** A coin held in the user's crypto wallet. Display metadata (price, 24h
 *  change, colour, glyph) is looked up from the market catalog by `symbol`. */
export interface CryptoHolding {
  id: string;        // e.g. "btc"
  symbol: string;    // e.g. "BTC"
  name: string;      // e.g. "Bitcoin"
  amount: number;    // units held
}

export interface CryptoTransaction {
  id: string;
  date: string; // ISO
  type: "buy" | "sell" | "convert";
  symbol: string;      // primary coin ticker
  amount: number;      // units of `symbol`
  price: number;       // USD price per unit at execution
  usdValue: number;    // USD value of the trade
  /** Destination coin for a convert. */
  toSymbol?: string;
  toAmount?: number;
  status: "completed";
}

export interface Beneficiary {
  id: string;
  name: string;
  account: string;
  bank: string;
  avatarColor: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  emoji: string;
  saved: number;
  target: number;
  targetDate?: string;
}

export interface Session {
  id: string;
  device: string;
  location: string;
  timestamp: string; // ISO
  current: boolean;
}

export interface Notification {
  id: string;
  title: string;
  body: string;
  type: "transaction" | "security" | "promo" | "system";
  date: string;
  read: boolean;
}

export interface Profile {
  name: string;
  email: string;
  phone: string;
  tier: string;
  avatarInitials: string;
  avatarUrl?: string;
}

/* Fixed deposits */
export type FDStatus = "Active" | "Matured" | "Broken";
export interface FixedDeposit {
  id: string;
  principal: number;
  rate: number; // % p.a.
  startDate: string; // ISO
  maturityDate: string; // ISO
  status: FDStatus;
  sourceAccountId: string;
  tenureMonths: number;
}

/* Foreign currency accounts */
export type FxCurrency = "USD" | "GBP" | "EUR";
export interface FxAccount {
  id: string;
  currency: FxCurrency;
  name: string;
  number: string;
  flag: string;
  balance: number;
  symbol: string;
}

export interface FxTransaction {
  id: string;
  date: string;
  from: FxCurrency;
  to: FxCurrency;
  amount: number; // amount in `from`
  converted: number; // amount in `to`
  rate: number;
  status: "completed" | "pending";
}

/* Scheduled payments */
export type Frequency = "Weekly" | "Monthly" | "Quarterly" | "Annually";
export type SOStatus = "Active" | "Paused";
export interface StandingOrder {
  id: string;
  reference: string;
  recipient: string;
  sourceAccountId: string;
  amount: number;
  frequency: Frequency;
  nextDate: string; // ISO
  status: SOStatus;
  memo?: string;
}

/* Loans */
export interface Loan {
  id: string;
  name: string;
  principal: number;
  remaining: number;
  apr: number;
  termMonths: number;
  monthlyPayment: number;
  startDate: string;
}

/* Settings */
export interface NotificationPrefs {
  emailTransactions: boolean;
  emailPromos: boolean;
  emailStatements: boolean;
  pushTransactions: boolean;
  pushSecurity: boolean;
  pushOffers: boolean;
  smsAlerts: boolean;
  smsLargeTx: boolean;
  quietHours: boolean;
  quietStart: string; // "HH:mm"
  quietEnd: string;   // "HH:mm"
}

export interface SecuritySettings {
  twoFactor: boolean;
  password?: string;
  /** 4-digit transaction PIN required before confirming any transfer. */
  pin?: string;
}

export interface Preferences {
  currency: "USD" | "EUR" | "GBP";
  language: "English" | "Spanish" | "French";
}

export interface LinkedBank {
  id: string;
  name: string;
  mask: string;
}

export interface AppSettings {
  notifications: NotificationPrefs;
  security: SecuritySettings;
  preferences: Preferences;
  linkedBanks: LinkedBank[];
}

export interface AppState {
  theme: "light" | "dark";
  authed: boolean;
  userKey: "alex" | "veronica";
  profile: Profile;
  accounts: Account[];
  transactions: Transaction[];
  beneficiaries: Beneficiary[];
  goals: SavingsGoal[];
  notifications: Notification[];
  fixedDeposits: FixedDeposit[];
  fxAccounts: FxAccount[];
  fxTransactions: FxTransaction[];
  cryptoHoldings: CryptoHolding[];
  cryptoTransactions: CryptoTransaction[];
  standingOrders: StandingOrder[];
  loan: Loan | null;
  creditScore: number;
  settings: AppSettings;
  sessions: Session[];
}
