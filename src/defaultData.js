import { getTodayISO } from "./domain/dates.js";

export const DEFAULT_CATEGORIES = [
  { id: "cat_shows", name: "Cachês & Shows", type: "income", budgetCents: 0, color: "#059669", icon: "Music", parentId: null },
  { id: "cat_prod", name: "Produção & Freelas", type: "income", budgetCents: 0, color: "#b45309", icon: "Mic", parentId: null },
  { id: "cat_extra", name: "Rendimentos & Extras", type: "income", budgetCents: 0, color: "#0284c7", icon: "Sparkles", parentId: null },
  { id: "cat_food", name: "Alimentação & Mercado", type: "expense", budgetCents: 0, color: "#d97706", icon: "Utensils", parentId: null },
  { id: "cat_home", name: "Moradia & Contas Fixas", type: "expense", budgetCents: 0, color: "#475569", icon: "Home", parentId: null },
  { id: "cat_trans", name: "Transporte & Combustível", type: "expense", budgetCents: 0, color: "#ea580c", icon: "Car", parentId: null },
  { id: "cat_gear", name: "Equipamentos & Música", type: "expense", budgetCents: 0, color: "#9a3412", icon: "Guitar", parentId: null },
  { id: "cat_leisure", name: "Lazer & Assinaturas", type: "expense", budgetCents: 0, color: "#be123c", icon: "Tv", parentId: null },
  { id: "cat_health", name: "Saúde & Academia", type: "expense", budgetCents: 0, color: "#0d9488", icon: "HeartPulse", parentId: null },
  { id: "cat_fuel", name: "Combustível", type: "expense", budgetCents: 0, color: "#c2410c", icon: "Fuel", parentId: "cat_trans" },
  { id: "cat_maint", name: "Manutenção / Seguro", type: "expense", budgetCents: 0, color: "#f97316", icon: "Wrench", parentId: "cat_trans" },
  { id: "cat_subs", name: "Streaming & Apps", type: "expense", budgetCents: 0, color: "#9f1239", icon: "Tv", parentId: "cat_leisure" },
];

export const DEFAULT_ACCOUNTS = [
  { id: "acc_main", name: "Conta Principal", type: "checking", initialBalanceCents: 0, limitCents: 0, closingDay: 5, dueDay: 12 },
  { id: "acc_reserve", name: "Reserva de Emergência", type: "savings", initialBalanceCents: 0, limitCents: 0, closingDay: 5, dueDay: 12 },
  { id: "acc_cash", name: "Dinheiro / Carteira", type: "cash", initialBalanceCents: 0, limitCents: 0, closingDay: 5, dueDay: 12 },
  { id: "acc_card1", name: "Cartão Principal", type: "credit_card", initialBalanceCents: 0, limitCents: 300000, closingDay: 5, dueDay: 12 },
];

export const DEFAULT_RULES = [
  { id: "rule_1", keyword: "IFOOD", categoryId: "cat_food" },
  { id: "rule_2", keyword: "SUPERMERCADO", categoryId: "cat_food" },
  { id: "rule_3", keyword: "MERCADO", categoryId: "cat_food" },
  { id: "rule_4", keyword: "ALMOCO", categoryId: "cat_food" },
  { id: "rule_5", keyword: "ALMOÇO", categoryId: "cat_food" },
  { id: "rule_6", keyword: "UBER", categoryId: "cat_trans" },
  { id: "rule_7", keyword: "POSTO", categoryId: "cat_fuel" },
  { id: "rule_8", keyword: "GASOLINA", categoryId: "cat_fuel" },
  { id: "rule_9", keyword: "ALUGUEL", categoryId: "cat_home" },
  { id: "rule_10", keyword: "CACHÊ", categoryId: "cat_shows" },
  { id: "rule_11", keyword: "CACHE", categoryId: "cat_shows" },
];

export const createInitialState = () => ({
  version: 5,
  accounts: DEFAULT_ACCOUNTS,
  categories: DEFAULT_CATEGORIES,
  transactions: [],
  gigs: [],
  goals: [],
  debts: [],
  rules: DEFAULT_RULES,
  auditLog: [],
  settings: {
    theme: "light", // light | dark
    hideValues: false,
    onboardingDone: false,
    includeMaybeGigs: false,
    reserveMonths: 6,
    proLaboreCents: 0,
    appCreatedDate: getTodayISO(),
    pinCode: "",
  },
  updatedAt: Date.now(),
});
