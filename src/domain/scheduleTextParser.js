import { toCents } from "./money.js";
import { getTodayISO, uid } from "./dates.js";

function stripAccents(str = "") {
  return String(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Extrai cachê explícito (apenas quando houver R$, cachê ou valor) para evitar
 * confundir horários (8h, 17h, 20h) ou números de endereço com valores.
 */
export function extractExplicitFeeCents(text = "") {
  if (!text || typeof text !== "string") return 0;
  const match = text.match(
    /(?:cach[eê]|valor|r\$)\s*[:=]?\s*(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i
  );
  if (match && match[1]) {
    return toCents(match[1]);
  }
  return 0;
}

/**
 * Faz o parse de uma agenda colada em texto livre no formato:
 *
 * Dezembro de 2026
 * - 02/12 (Quarta-feira): Inauguração clínica (solo) – 8h
 * - 04/12 (Sexta-feira): Toninho
 * Janeiro de 2027
 * - 01/01 (Sexta-feira): Fazenda Angico / Sabrina (trio)
 *
 * Retorna lista de objetos { date, title, feeCents }.
 */
export function parseScheduleText(rawText = "", options = {}) {
  if (!rawText || typeof rawText !== "string") return [];

  const todayISO = options.todayISO || getTodayISO();
  const defaultFeeCents = Math.max(0, Math.trunc(Number(options.defaultFeeCents) || 0));
  const todayYear = Number(todayISO.slice(0, 4)) || new Date().getFullYear();
  const todayMonth = Number(todayISO.slice(5, 7)) || 1;

  let contextYear = null;
  const results = [];

  const lines = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // 1. Verifica se é cabeçalho de Mês/Ano (ex: "Dezembro de 2026", "Janeiro 2027", "Abril/2027")
    const normalized = stripAccents(line).toLowerCase();
    const headerMatch = normalized.match(
      /^(?:[-•*#\s]*)?(janeiro|jan|fevereiro|fev|marco|mar|abril|abr|maio|mai|junho|jun|julho|jul|agosto|ago|setembro|set|outubro|out|novembro|nov|dezembro|dez)(?:\s+de|\s*[/\-])?\s*(\d{4})\b/i
    );
    if (headerMatch && !/^\d{1,2}\/\d{1,2}/.test(line.replace(/^[-•*–—\s]+/, ""))) {
      const parsedYear = Number(headerMatch[2]);
      if (parsedYear >= 2000 && parsedYear <= 2100) {
        contextYear = parsedYear;
      }
      continue;
    }

    // 2. Verifica se é linha de show começando com data: "- 02/12 (Quarta-feira): Nome"
    const cleaned = line.replace(/^[-•*–—]+\s*/, "").trim();
    const dateMatch = cleaned.match(
      /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:\([^)]*\))?\s*[:\-–—]?\s*(.+)$/
    );
    if (!dateMatch) continue;

    const day = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const explicitYearRaw = dateMatch[3];
    let titleRaw = (dateMatch[4] || "").trim();

    if (day < 1 || day > 31 || month < 1 || month > 12 || !titleRaw) continue;

    let year;
    if (explicitYearRaw) {
      const yr = Number(explicitYearRaw);
      year = yr < 100 ? 2000 + yr : yr;
    } else if (contextYear !== null) {
      year = contextYear;
    } else {
      year = month < todayMonth ? todayYear + 1 : todayYear;
    }

    // Remove ponto final solto no fim da linha (ex: "– 13h.")
    titleRaw = titleRaw.replace(/\.\s*$/, "").trim();

    const extractedFee = extractExplicitFeeCents(titleRaw);
    const feeCents = extractedFee > 0 ? extractedFee : defaultFeeCents;

    const dateISO = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

    results.push({
      date: dateISO,
      title: titleRaw,
      feeCents,
    });
  }

  return results;
}

/**
 * Converte itens parseados em objetos de show no formato do VaultFin,
 * opcionalmente ignorando duplicados (mesma data + mesmo título).
 */
export function buildGigsFromParsedText(existingGigs = [], parsedItems = [], options = {}) {
  const skipDuplicates = options.skipDuplicates !== false;
  const existingKeys = new Set(
    (existingGigs || [])
      .filter((g) => g.status !== "cancelled")
      .map((g) => `${g.date}__${stripAccents(g.title || "").toLowerCase().trim()}`)
  );

  const addedGigs = [];
  let skipped = 0;

  parsedItems.forEach((item, idx) => {
    const key = `${item.date}__${stripAccents(item.title || "").toLowerCase().trim()}`;
    if (skipDuplicates && existingKeys.has(key)) {
      skipped += 1;
      return;
    }
    existingKeys.add(key);
    addedGigs.push({
      id: uid(),
      googleEventId: null,
      title: item.title,
      format: "",
      location: "",
      time: "",
      contractor: "",
      date: item.date,
      feeCents: Math.max(0, Math.trunc(Number(item.feeCents) || 0)),
      depositCents: 0,
      costsCents: 0,
      splitCount: 1,
      myShareCents: null,
      status: "scheduled",
      confirmation: "confirmed",
      manualOverride: true,
      needsValuePrompt: (Number(item.feeCents) || 0) === 0,
      notes: "",
      transactionId: null,
      hasAttachment: false,
      createdAt: Date.now() + idx,
    });
  });

  return {
    gigs: [...(existingGigs || []), ...addedGigs],
    addedCount: addedGigs.length,
    skippedCount: skipped,
  };
}
