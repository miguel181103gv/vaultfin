// Toda aritmética monetária é feita em CENTAVOS (inteiros) para evitar erro de ponto flutuante.

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function toCents(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value * 100);
  }
  if (typeof value === "string") {
    const cleaned = value
      .replace(/[R$\s]/g, "")
      .replace(/\.(?=\d{3}(?:[,.]|$))/g, "")
      .replace(",", ".");
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return 0;
    return Math.round(parsed * 100);
  }
  return 0;
}

export function fromCents(cents) {
  const safe = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  return safe / 100;
}

export function formatBRL(cents, hideValues = false) {
  if (hideValues) return "R$ •••••";
  return brlFormatter.format(fromCents(cents));
}

export function formatSignedBRL(cents, hideValues = false) {
  if (hideValues) return "R$ •••••";
  const safe = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  if (safe > 0) return `+${brlFormatter.format(fromCents(safe))}`;
  if (safe < 0) return `−${brlFormatter.format(fromCents(Math.abs(safe)))}`;
  return brlFormatter.format(0);
}

export function splitCentsEqually(totalCents, parts) {
  const n = Math.max(1, Math.trunc(parts));
  const base = Math.trunc(totalCents / n);
  const remainder = totalCents - base * n;
  const result = [];
  for (let i = 0; i < n; i++) {
    result.push(i === 0 ? base + remainder : base);
  }
  return result;
}

/**
 * Calcula minha parte bruta e lucro líquido de um show em centavos inteiros.
 * Respeita rateio (splitCount) e custos diretos (costsCents).
 */
export function computeGigNetCents(gig) {
  if (!gig) return { grossCents: 0, myGrossCents: 0, costsCents: 0, netCents: 0, remainingCents: 0 };
  const grossCents = Math.max(0, Math.trunc(Number(gig.feeCents) || 0));
  const splitCount = Math.max(1, Math.trunc(Number(gig.splitCount) || 1));
  const myGrossCents =
    Number.isFinite(gig.myShareCents) && gig.myShareCents > 0
      ? Math.trunc(gig.myShareCents)
      : splitCentsEqually(grossCents, splitCount)[0];
  const costsCents = Math.max(0, Math.trunc(Number(gig.costsCents) || 0));
  const depositCents = Math.max(0, Math.trunc(Number(gig.depositCents) || 0));
  const netCents = myGrossCents - costsCents;
  const remainingCents = Math.max(0, myGrossCents - depositCents);
  return { grossCents, myGrossCents, costsCents, netCents, remainingCents };
}
