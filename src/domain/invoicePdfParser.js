import { toCents } from "./money.js";
import { addMonths, getCardInvoiceDate, getMonthKey, getTodayISO, uid } from "./dates.js";

const PT_MONTH_ABBR = {
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6,
  jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
};

function stripAccents(str = "") {
  return String(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function guessCategoryHint(desc = "") {
  const s = stripAccents(desc).toLowerCase();
  if (/(ifood|rappi|mercado|supermercado|padaria|restaurante|lanchonete|burger|pizza|cafe|acougue)/.test(s)) {
    return "food";
  }
  if (/(uber|99app|posto|combustivel|gasolina|estacionamento|pedagio|azul|gol|latam)/.test(s)) {
    return "trans";
  }
  if (/(netflix|spotify|youtube|amazon prime|disney|hbo|max|globoplay|cinema|steam|playstation|xbox|meli\+|google one|icloud|apple\.com)/.test(s)) {
    return "leisure";
  }
  if (/(farmacia|drogaria|droga|hospital|clinica|medico|dentista|academia|smartfit|wellhub|gympass)/.test(s)) {
    return "health";
  }
  if (/(guitar|musica|audio|instrumento|cordas|reaper|plugin|thomann|made in brazil)/.test(s)) {
    return "gear";
  }
  if (/(energia|cemig|copasa|agua|internet|vivo|claro|tim|oi|aluguel|condominio)/.test(s)) {
    return "home";
  }
  return "other";
}

export function mapCategoryHintToId(hint, categories = []) {
  const expenseCats = (categories || []).filter((c) => c.type === "expense");
  if (expenseCats.length === 0) return null;

  const idByHint = {
    food: "cat_food",
    home: "cat_home",
    trans: "cat_trans",
    gear: "cat_gear",
    leisure: "cat_leisure",
    health: "cat_health",
  };
  const preferredId = idByHint[hint];
  if (preferredId && expenseCats.some((c) => c.id === preferredId)) {
    return preferredId;
  }
  return expenseCats[0].id;
}

export async function extractTextFromPdfFile(file) {
  if (!file) throw new Error("Nenhum arquivo PDF selecionado.");

  const pdfjsLib = await import("pdfjs-dist");
  const workerMod = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const pagesText = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const items = (textContent.items || []).filter(
      (it) => typeof it.str === "string" && it.str.trim() !== ""
    );

    items.sort((a, b) => {
      const ya = a.transform?.[5] ?? 0;
      const yb = b.transform?.[5] ?? 0;
      if (Math.abs(ya - yb) > 4) return yb - ya;
      const xa = a.transform?.[4] ?? 0;
      const xb = b.transform?.[4] ?? 0;
      return xa - xb;
    });

    const lines = [];
    let currentLine = [];
    let lastY = null;

    for (const item of items) {
      const y = item.transform?.[5] ?? 0;
      if (lastY !== null && Math.abs(y - lastY) > 4) {
        lines.push(currentLine.join(" ").replace(/\s+/g, " ").trim());
        currentLine = [];
      }
      currentLine.push(item.str);
      lastY = y;
    }
    if (currentLine.length > 0) {
      lines.push(currentLine.join(" ").replace(/\s+/g, " ").trim());
    }

    pagesText.push(lines.filter(Boolean).join("\n"));
  }

  return pagesText.join("\n\n");
}

export function parseInvoiceTextLocally(rawText = "", defaultMonth = getTodayISO().slice(0, 7)) {
  if (!rawText || typeof rawText !== "string") return [];

  const [refY, refM] = (defaultMonth || getTodayISO().slice(0, 7)).split("-").map(Number);
  const lines = rawText.replace(/\r\n/g, "\n").split("\n");
  const items = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length < 8) continue;

    const lowerNorm = stripAccents(line).toLowerCase();
    if (
      /(pagamento\s+de\s+fatura|pagamento\s+efetuado|pagamento\s+recebido|saldo\s+anterior|total\s+da\s+fatura|valor\s+total|limite\s+total|limite\s+disponivel|encargos\s+rotativos)/.test(
        lowerNorm
      )
    ) {
      continue;
    }

    const valMatch = line.match(/([+-]?\s*(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2})\s*$/i);
    if (!valMatch) continue;

    const rawVal = valMatch[1].replace(/\s+/g, "");
    if (rawVal.startsWith("-")) continue;
    const amountCents = toCents(rawVal);
    if (amountCents <= 0) continue;

    const beforeVal = line.slice(0, valMatch.index).trim();

    let dateISO = null;
    let restDesc = beforeVal;

    const numDateMatch = beforeVal.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s+(.+)$/);
    if (numDateMatch) {
      const day = Number(numDateMatch[1]);
      const month = Number(numDateMatch[2]);
      const yrRaw = numDateMatch[3];
      if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
        let year = refY;
        if (yrRaw) {
          const yNum = Number(yrRaw);
          year = yNum < 100 ? 2000 + yNum : yNum;
        } else if (month > refM + 1) {
          year = refY - 1;
        }
        dateISO = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        restDesc = numDateMatch[4].trim();
      }
    } else {
      const textDateMatch = stripAccents(beforeVal)
        .toLowerCase()
        .match(/^(\d{1,2})\s+(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b\s*(.+)$/);
      if (textDateMatch) {
        const day = Number(textDateMatch[1]);
        const month = PT_MONTH_ABBR[textDateMatch[2]];
        if (day >= 1 && day <= 31 && month) {
          const year = month > refM + 1 ? refY - 1 : refY;
          dateISO = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          restDesc = beforeVal.slice(textDateMatch[0].length - textDateMatch[3].length).trim();
        }
      }
    }

    if (!dateISO || !restDesc) continue;

    let installmentCurrent = 1;
    let installmentTotal = 1;
    const instMatch = restDesc.match(
      /(?:parc(?:ela)?\.?\s*)?\b(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/i
    );
    if (instMatch) {
      const cur = Number(instMatch[1]);
      const tot = Number(instMatch[2]);
      if (cur >= 1 && tot >= 2 && cur <= tot && tot <= 48) {
        installmentCurrent = cur;
        installmentTotal = tot;
        restDesc = restDesc.replace(instMatch[0], " ").replace(/\s+/g, " ").trim();
      }
    }

    restDesc = restDesc.replace(/[-–—|]+\s*$/, "").trim();
    if (!restDesc) continue;

    items.push({
      date: dateISO,
      description: restDesc.slice(0, 140),
      amountCents,
      installmentCurrent,
      installmentTotal,
      categoryHint: guessCategoryHint(restDesc),
      isCredit: false,
    });
  }

  return items;
}

const DEEPSEEK_CLIENT_SYSTEM_PROMPT = `Você é um analista financeiro especialista em faturas de cartão de crédito brasileiras (Nubank, Inter, Mercado Pago, Banco do Brasil / Ourocard, Itaú, Santander, Bradesco, C6, etc.).
Analise o texto extraído de uma fatura de cartão de crédito e extraia TODAS as compras e lançamentos do período.
Retorne APENAS JSON válido no formato:
{
  "invoiceTotalCents": number | null,
  "dueDate": "YYYY-MM-DD" | null,
  "items": [
    {
      "date": "YYYY-MM-DD",
      "description": "Nome limpo da compra",
      "amountCents": number,
      "installmentCurrent": number,
      "installmentTotal": number,
      "categoryHint": "food" | "home" | "trans" | "gear" | "leisure" | "health" | "other",
      "isCredit": boolean
    }
  ]
}
Regras: valores em CENTAVOS inteiros; identifique parcelas XX/YY em installmentCurrent e installmentTotal; ignore pagamentos da fatura anterior e estornos marcando isCredit: true.`;

export async function parseInvoiceWithDeepSeek({
  invoiceText,
  cardName,
  closingDay,
  dueDay,
  defaultMonth,
  apiKey = "",
}) {
  const cleanText = String(invoiceText || "").trim();
  if (!cleanText) {
    throw new Error("Não foi possível extrair texto deste PDF. Verifique se o arquivo não é uma imagem escaneada.");
  }

  try {
    const res = await fetch("/api/parse-invoice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceText: cleanText,
        cardName,
        closingDay,
        dueDay,
        defaultMonth,
        apiKey,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      return {
        source: "deepseek",
        items: data.items || [],
        invoiceTotalCents: data.invoiceTotalCents ?? null,
        dueDate: data.dueDate ?? null,
      };
    }

    if (res.status === 404 && apiKey.trim()) {
      const dsRes = await fetch("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: "deepseek-chat",
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: DEEPSEEK_CLIENT_SYSTEM_PROMPT },
            {
              role: "user",
              content: `Cartão: ${cardName}\nMês/Ano de referência: ${defaultMonth}\n\nTexto:\n${cleanText.slice(0, 32000)}`,
            },
          ],
        }),
      });

      if (dsRes.ok) {
        const dsJson = await dsRes.json();
        const parsed = JSON.parse(dsJson?.choices?.[0]?.message?.content || "{}");
        const items = (parsed.items || [])
          .map((it) => ({
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(it.date || ""))
              ? String(it.date)
              : `${defaultMonth}-01`,
            description: String(it.description || "Compra no cartão").trim(),
            amountCents: Math.max(0, Math.trunc(Number(it.amountCents) || 0)),
            installmentCurrent: Math.max(1, Math.trunc(Number(it.installmentCurrent) || 1)),
            installmentTotal: Math.max(1, Math.trunc(Number(it.installmentTotal) || 1)),
            categoryHint: String(it.categoryHint || "other"),
            isCredit: Boolean(it.isCredit),
          }))
          .filter((it) => it.amountCents > 0 && !it.isCredit);

        return {
          source: "deepseek",
          items,
          invoiceTotalCents: parsed.invoiceTotalCents ?? null,
          dueDate: parsed.dueDate ?? null,
        };
      }
    }
  } catch {
    // Fallback local
  }

  const localItems = parseInvoiceTextLocally(cleanText, defaultMonth);
  return {
    source: "local",
    items: localItems,
    invoiceTotalCents: null,
    dueDate: null,
  };
}

export function buildTransactionsFromInvoiceItems(
  card,
  items = [],
  categories = [],
  options = {}
) {
  const targetInvoiceMonth = options.targetInvoiceMonth || getTodayISO().slice(0, 7);
  const generateRemaining = options.generateRemaining !== false;
  const closingDay = Number(card?.closingDay) || 5;
  const dueDay = Number(card?.dueDay) || 12;

  const safePurchaseDay = closingDay > 2 ? Math.min(28, closingDay - 1) : 1;
  const baseCycleDate = `${targetInvoiceMonth}-${String(safePurchaseDay).padStart(2, "0")}`;

  const created = [];

  items.forEach((item, itemIdx) => {
    const amt = Math.max(0, Math.trunc(Number(item.amountCents) || 0));
    if (amt <= 0) return;

    const cur = Math.max(1, Math.trunc(Number(item.installmentCurrent) || 1));
    const tot = Math.max(cur, Math.trunc(Number(item.installmentTotal) || 1));
    const remainingParts = tot > 1 && generateRemaining ? tot - cur + 1 : 1;
    const seriesId = tot > 1 ? uid() : null;
    const categoryId = item.categoryId || mapCategoryHintToId(item.categoryHint, categories);

    let anchorDate = baseCycleDate;
    if (item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
      const invMonthOfOriginal = getMonthKey(
        getCardInvoiceDate(item.date, closingDay, dueDay)
      );
      if (invMonthOfOriginal === targetInvoiceMonth) {
        anchorDate = item.date;
      }
    }

    for (let offset = 0; offset < remainingParts; offset += 1) {
      const instNum = cur + offset;
      const txDate = offset === 0 ? anchorDate : addMonths(anchorDate, offset);
      created.push({
        id: uid(),
        type: "expense",
        expenseKind: tot > 1 ? "fixed" : "variable",
        description: item.description,
        amountCents: amt,
        date: txDate,
        accountId: card.id,
        categoryId,
        paymentMethod: "Crédito",
        status: "confirmed",
        reconciled: false,
        seriesId,
        installmentNumber: tot > 1 ? instNum : null,
        installmentTotal: tot > 1 ? tot : null,
        recurrence: "none",
        notes: "Importado via PDF da fatura",
        splits: [],
        createdAt: Date.now() + itemIdx * 50 + offset,
      });
    }
  });

  return created;
}
