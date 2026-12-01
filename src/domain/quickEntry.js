import { toCents } from "./money.js";

const PAYMENT_KEYWORDS = [
  { regex: /\b(pix)\b/i, method: "Pix" },
  { regex: /\b(cr[eé]dito|cart[aã]o|cc)\b/i, method: "Crédito" },
  { regex: /\b(d[eé]bito)\b/i, method: "Débito" },
  { regex: /\b(dinheiro|esp[eé]cie|cash)\b/i, method: "Dinheiro" },
  { regex: /\b(boleto|ted|doc|transf(?:er[eê]ncia)?)\b/i, method: "Boleto" },
];

const INCOME_KEYWORDS = /^(?:\+|recebi|entrada|cach[eê]|cache|ganhei|sal[aá]rio|freela)\b/i;

/**
 * Interpreta entrada rápida de texto local (zero IA):
 * Exemplos:
 *  - "pix 35 almoço" -> expense, 3500 cents, Pix, "Almoço"
 *  - "cartão 124,90 supermercado" -> expense, 12490 cents, Crédito, "Supermercado"
 *  - "recebi 800 cachê bar do zé" -> income, 80000 cents, "Cachê Bar do Zé"
 */
export function parseQuickEntry(rawText, categories = [], rules = []) {
  if (!rawText || typeof rawText !== "string") return null;
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const isIncome = INCOME_KEYWORDS.test(trimmed);
  const type = isIncome ? "income" : "expense";

  let remaining = trimmed.replace(/^[+-]\s*/, "");
  let paymentMethod = "Pix";

  for (const pm of PAYMENT_KEYWORDS) {
    if (pm.regex.test(remaining)) {
      paymentMethod = pm.method;
      remaining = remaining.replace(pm.regex, " ");
      break;
    }
  }

  // Remove verbo de entrada se estiver no início ("recebi 800...")
  remaining = remaining.replace(/^(?:recebi|entrada|ganhei|paguei|gastei)\b/i, " ");

  // Extrai o primeiro valor monetário (ex: R$ 1.250,50, 35, 24.50)
  const amountRegex = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})|\d+(?:[.,]\d{1,2})?)/i;
  const amountMatch = remaining.match(amountRegex);
  if (!amountMatch) return null;

  const amountCents = toCents(amountMatch[1]);
  if (amountCents <= 0) return null;

  const descRaw = remaining
    .replace(amountMatch[0], " ")
    .replace(/\s+/g, " ")
    .trim();

  const description = descRaw
    ? descRaw.charAt(0).toUpperCase() + descRaw.slice(1)
    : type === "income"
    ? "Receita rápida"
    : "Despesa rápida";

  // Sugere categoria via regras ou correspondência de nome
  const upper = `${trimmed} ${description}`.toUpperCase();
  let categoryId = null;

  const matchedRule = (rules || []).find(
    (r) => r.keyword && upper.includes(r.keyword.toUpperCase())
  );
  if (matchedRule) {
    const ruleCat = (categories || []).find((c) => c.id === matchedRule.categoryId);
    if (ruleCat && ruleCat.type === type) {
      categoryId = ruleCat.id;
    }
  }

  if (!categoryId) {
    const typedCats = (categories || []).filter((c) => c.type === type);
    const nameMatch = typedCats.find((c) =>
      c.name
        .toUpperCase()
        .split(/[\s&/]+/)
        .some((w) => w.length >= 4 && upper.includes(w))
    );
    categoryId = nameMatch?.id || typedCats[0]?.id || null;
  }

  return {
    type,
    amountCents,
    description,
    paymentMethod,
    categoryId,
  };
}

/**
 * Valida entrada de transação antes de persistir.
 */
export function validateTransactionInput(tx) {
  const errors = [];
  if (!tx || typeof tx !== "object") return { valid: false, errors: ["Dados inválidos."] };
  const allowedTypes = ["expense", "income", "transfer", "card_payment"];
  if (!allowedTypes.includes(tx.type)) errors.push("Tipo de lançamento inválido.");
  if (!Number.isInteger(tx.amountCents) || tx.amountCents <= 0) {
    errors.push("Informe um valor maior que zero.");
  }
  if (!tx.date || !/^\d{4}-\d{2}-\d{2}$/.test(tx.date)) {
    errors.push("Data inválida (use AAAA-MM-DD).");
  }
  if (tx.type === "transfer" && tx.fromAccountId && tx.fromAccountId === tx.toAccountId) {
    errors.push("Origem e destino da transferência devem ser contas diferentes.");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Valida entrada de show antes de persistir.
 */
export function validateGigInput(gig) {
  const errors = [];
  if (!gig || typeof gig !== "object") return { valid: false, errors: ["Dados inválidos."] };
  if (!gig.title || !String(gig.title).trim()) errors.push("Informe o nome do show.");
  if (!gig.date || !/^\d{4}-\d{2}-\d{2}$/.test(gig.date)) errors.push("Data do show inválida.");
  if (gig.feeCents !== undefined && (!Number.isInteger(gig.feeCents) || gig.feeCents < 0)) {
    errors.push("Cachê inválido.");
  }
  if (gig.costsCents !== undefined && (!Number.isInteger(gig.costsCents) || gig.costsCents < 0)) {
    errors.push("Custos inválidos.");
  }
  return { valid: errors.length === 0, errors };
}
