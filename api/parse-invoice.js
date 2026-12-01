// Vercel Serverless Function — Formata e identifica compras e parcelamentos
// de faturas de cartão de crédito usando DeepSeek AI (deepseek-chat).

const SYSTEM_PROMPT = `Você é um analista financeiro especialista em faturas de cartão de crédito brasileiras (Nubank, Inter, Mercado Pago, Banco do Brasil / Ourocard, Itaú, Santander, Bradesco, C6, etc.).
Analise o texto extraído de uma fatura de cartão de crédito e extraia TODAS as compras e lançamentos do período.

Regras obrigatórias:
1. Retorne APENAS um objeto JSON válido com a estrutura:
{
  "invoiceTotalCents": number | null,
  "dueDate": "YYYY-MM-DD" | null,
  "items": [
    {
      "date": "YYYY-MM-DD",
      "description": "Nome limpo do estabelecimento ou compra",
      "amountCents": number,
      "installmentCurrent": number,
      "installmentTotal": number,
      "categoryHint": "food" | "home" | "trans" | "gear" | "leisure" | "health" | "other",
      "isCredit": boolean
    }
  ]
}
2. Todos os valores monetários devem ser inteiros em CENTAVOS (ex: R$ 129,90 -> 12990). Nunca use float.
3. Identifique parcelamentos no texto (ex: "03/10", "3/10", "PARC 02/06", "2 DE 5"). Se for compra à vista, use installmentCurrent: 1 e installmentTotal: 1.
4. Limpe códigos inúteis da descrição, mantendo o nome claro da loja/serviço.
5. Marque "isCredit": true APENAS para pagamentos da fatura anterior, créditos na fatura ou estornos/devoluções.
6. Se o texto da fatura mostrar apenas DD/MM sem o ano, infira o ano correto com base no mês/ano de referência informado no prompt.`;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const invoiceText = String(body.invoiceText || "").trim();
    const cardName = String(body.cardName || "Cartão de Crédito").trim();
    const defaultMonth = String(body.defaultMonth || "").trim();
    const apiKey = String(body.apiKey || process.env.DEEPSEEK_API_KEY || "").trim();

    if (!invoiceText) {
      return res.status(400).json({ error: "Texto da fatura vazio." });
    }

    if (!apiKey) {
      return res.status(422).json({
        error: "DEEPSEEK_KEY_MISSING",
        message: "Chave da API DeepSeek não configurada.",
      });
    }

    const truncatedText = invoiceText.slice(0, 32000);
    const userPrompt = `Cartão: ${cardName}\nMês/Ano de referência da fatura: ${defaultMonth || "atual"}\n\nTexto extraído do PDF da fatura:\n---\n${truncatedText}\n---`;

    const dsResponse = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    if (!dsResponse.ok) {
      const errText = await dsResponse.text().catch(() => "");
      return res.status(dsResponse.status).json({
        error: `Erro na API DeepSeek (${dsResponse.status}): ${errText.slice(0, 200)}`,
      });
    }

    const dsJson = await dsResponse.json();
    const content = dsJson?.choices?.[0]?.message?.content || "{}";
    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch {
      return res.status(502).json({ error: "DeepSeek retornou resposta fora do formato JSON." });
    }

    const items = Array.isArray(parsed.items)
      ? parsed.items
          .map((item) => ({
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(item.date || ""))
              ? String(item.date)
              : `${defaultMonth || "2026-12"}-01`,
            description: String(item.description || "Compra no cartão").trim().slice(0, 140),
            amountCents: Math.max(0, Math.trunc(Number(item.amountCents) || 0)),
            installmentCurrent: Math.max(1, Math.trunc(Number(item.installmentCurrent) || 1)),
            installmentTotal: Math.max(1, Math.trunc(Number(item.installmentTotal) || 1)),
            categoryHint: String(item.categoryHint || "other"),
            isCredit: Boolean(item.isCredit),
          }))
          .filter((it) => it.amountCents > 0 && !it.isCredit)
      : [];

    return res.status(200).json({
      source: "deepseek",
      invoiceTotalCents:
        parsed.invoiceTotalCents != null
          ? Math.max(0, Math.trunc(Number(parsed.invoiceTotalCents) || 0))
          : null,
      dueDate: parsed.dueDate || null,
      items,
    });
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Erro interno ao processar fatura com DeepSeek.",
    });
  }
}
