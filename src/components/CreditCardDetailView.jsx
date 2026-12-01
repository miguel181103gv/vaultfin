import React, { useState, useMemo, useEffect } from "react";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Edit3,
  FileUp,
  Sparkles,
  CheckCircle2,
  Calendar as CalendarIcon,
  Layers,
  KeyRound,
  AlertCircle,
  X,
} from "lucide-react";
import { formatBRL, toCents, fromCents, splitCentsEqually } from "../domain/money";
import {
  addMonths,
  formatDateBR,
  formatMonthLabel,
  getCardInvoiceDate,
  getMonthKey,
  getTodayISO,
  uid,
} from "../domain/dates";
import { detectBankPreset } from "../domain/banks";
import { getCardManualInvoiceCents } from "../domain/financeEngine";
import {
  extractTextFromPdfFile,
  parseInvoiceWithDeepSeek,
  buildTransactionsFromInvoiceItems,
  mapCategoryHintToId,
} from "../domain/invoicePdfParser";
import CreditCardVisual from "./CreditCardVisual";

const DEEPSEEK_KEY_STORAGE = "vaultfin_deepseek_api_key";

export default function CreditCardDetailView({
  card,
  cardIndex = 0,
  data,
  financials,
  selectedMonth,
  hideValues,
  onBack,
  updateState,
  onToast,
}) {
  const todayISO = getTodayISO();
  const bank = detectBankPreset(card);
  const [focusedMonth, setFocusedMonth] = useState(selectedMonth);

  useEffect(() => {
    setFocusedMonth(selectedMonth);
  }, [card?.id, selectedMonth]);

  const bankAccountsOnly = useMemo(
    () => (data.accounts || []).filter((a) => a.type === "checking" || a.type === "savings"),
    [data.accounts]
  );
  const expenseCategories = useMemo(
    () => (data.categories || []).filter((c) => c.type === "expense"),
    [data.categories]
  );
  const catMap = useMemo(
    () => Object.fromEntries((data.categories || []).map((c) => [c.id, c])),
    [data.categories]
  );

  // Painéis ativos
  const [activePanel, setActivePanel] = useState(null); // null | "pdf" | "purchase" | "pay" | "settings"

  // Configurações do cartão
  const [editParentId, setEditParentId] = useState(card?.parentAccountId || bankAccountsOnly[0]?.id || "");
  const [editLimit, setEditLimit] = useState(String(fromCents(card?.limitCents || 0)).replace(".", ","));
  const [editClosing, setEditClosing] = useState(card?.closingDay || 5);
  const [editDue, setEditDue] = useState(card?.dueDay || 12);

  useEffect(() => {
    if (!card) return;
    setEditParentId(card.parentAccountId || bankAccountsOnly[0]?.id || "");
    setEditLimit(String(fromCents(card.limitCents || 0)).replace(".", ","));
    setEditClosing(card.closingDay || 5);
    setEditDue(card.dueDay || 12);
  }, [card, bankAccountsOnly]);

  // Nova compra / parcelamento no cartão
  const [buyDesc, setBuyDesc] = useState("");
  const [buyAmount, setBuyAmount] = useState("");
  const [buyAmountMode, setBuyAmountMode] = useState("installment"); // installment | total
  const [buyInstallments, setBuyInstallments] = useState(1);
  const [buyStartMonth, setBuyStartMonth] = useState(selectedMonth);
  const [buyCategoryId, setBuyCategoryId] = useState(expenseCategories[0]?.id || "");

  // Pagamento de fatura
  const [payFromAccountId, setPayFromAccountId] = useState(bankAccountsOnly[0]?.id || "");
  const [payAmountInput, setPayAmountInput] = useState("");
  const [payDate, setPayDate] = useState(todayISO);

  // Importação de PDF com DeepSeek
  const [deepSeekKey, setDeepSeekKey] = useState(() => {
    try {
      return localStorage.getItem(DEEPSEEK_KEY_STORAGE) || "";
    } catch {
      return "";
    }
  });
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [pdfFileName, setPdfFileName] = useState("");
  const [pdfRawText, setPdfRawText] = useState("");
  const [pdfTargetMonth, setPdfTargetMonth] = useState(selectedMonth);
  const [pdfAnalyzing, setPdfAnalyzing] = useState(false);
  const [pdfSourceUsed, setPdfSourceUsed] = useState(null); // "deepseek" | "local"
  const [pdfError, setPdfError] = useState("");
  const [pdfPreviewItems, setPdfPreviewItems] = useState([]);
  const [pdfGenerateRemaining, setPdfGenerateRemaining] = useState(true);

  if (!card) return null;

  // Lista dos 12 meses a partir de selectedMonth (mês atual + próximos 11 meses)
  const upcomingMonths = useMemo(() => {
    const baseIso = `${selectedMonth}-01`;
    return Array.from({ length: 12 }, (_, idx) => {
      const mKey = addMonths(baseIso, idx).slice(0, 7);
      return {
        monthKey: mKey,
        label: formatMonthLabel(mKey),
        isCurrent: idx === 0,
      };
    });
  }, [selectedMonth]);

  // Transações vinculadas a este cartão agrupadas por mês da fatura
  const cardTransactionsByInvoiceMonth = useMemo(() => {
    const map = {};
    const closing = Number(card.closingDay) || 5;
    const due = Number(card.dueDay) || 12;

    (data.transactions || []).forEach((tx) => {
      if (tx.type !== "expense" || tx.status === "cancelled" || tx.accountId !== card.id) {
        return;
      }
      const invDate = getCardInvoiceDate(tx.date, closing, due);
      const invMonth = getMonthKey(invDate);
      if (!map[invMonth]) map[invMonth] = [];
      map[invMonth].push(tx);
    });

    Object.values(map).forEach((arr) => arr.sort((a, b) => a.date.localeCompare(b.date)));
    return map;
  }, [data.transactions, card]);

  // Totais por mês (manual + lançamentos)
  const getMonthBreakdown = (mKey) => {
    const manualCents = getCardManualInvoiceCents(card, mKey);
    const txs = cardTransactionsByInvoiceMonth[mKey] || [];
    const txsCents = txs.reduce((s, t) => s + (Number(t.amountCents) || 0), 0);
    return {
      manualCents,
      txs,
      txsCents,
      totalCents: manualCents + txsCents,
    };
  };

  const focusedBreakdown = getMonthBreakdown(focusedMonth);
  const unpaidTotal = financials.cardTotalUnpaid[card.id] || 0;
  const limitCents = card.limitCents || 0;
  const availableCents = Math.max(0, limitCents - unpaidTotal);
  const usedPct = limitCents > 0 ? Math.min(100, Math.round((unpaidTotal / limitCents) * 100)) : 0;

  // Salva edição do valor manual da fatura de qualquer mês (atual ou futuro)
  const handleSaveMonthManualInvoice = (mKey, rawInput) => {
    const newCents = Math.max(0, toCents(rawInput));
    const currentManual = getCardManualInvoiceCents(card, mKey);
    if (newCents === currentManual) return;

    updateState(
      (prev) => ({
        ...prev,
        accounts: prev.accounts.map((c) => {
          if (c.id !== card.id) return c;
          const prevMap = { ...(c.monthlyInvoices || {}) };
          if (
            c.initialInvoiceCents > 0 &&
            c.initialInvoiceMonth &&
            prevMap[c.initialInvoiceMonth] === undefined
          ) {
            prevMap[c.initialInvoiceMonth] = c.initialInvoiceCents;
          }
          prevMap[mKey] = newCents;
          return {
            ...c,
            monthlyInvoices: prevMap,
            initialInvoiceCents: mKey === selectedMonth ? newCents : c.initialInvoiceCents || 0,
            initialInvoiceMonth: mKey === selectedMonth ? selectedMonth : c.initialInvoiceMonth,
          };
        }),
      }),
      `Atualizou fatura ${formatMonthLabel(mKey)} de ${card.name} para ${formatBRL(newCents)}`
    );
    onToast?.(`Fatura de ${formatMonthLabel(mKey)} atualizada!`);
  };

  // Salva configurações do cartão
  const handleSaveCardSettings = (e) => {
    e.preventDefault();
    const parentAcc = bankAccountsOnly.find((a) => a.id === editParentId);
    const parentBank = parentAcc ? detectBankPreset(parentAcc) : null;
    updateState(
      (prev) => ({
        ...prev,
        accounts: prev.accounts.map((c) =>
          c.id === card.id
            ? {
                ...c,
                parentAccountId: parentAcc ? parentAcc.id : c.parentAccountId,
                bankId: parentBank ? parentBank.id : c.bankId,
                name: parentAcc ? `Cartão ${parentAcc.name}` : c.name,
                limitCents: toCents(editLimit),
                closingDay: Number(editClosing) || 5,
                dueDay: Number(editDue) || 12,
              }
            : c
        ),
      }),
      `Configurou ${card.name}`
    );
    setActivePanel(null);
    onToast?.("Configurações do cartão salvas!");
  };

  // Adiciona compra à vista ou parcelada diretamente no cartão
  const handleAddCardPurchase = (e) => {
    e.preventDefault();
    const cleanDesc = buyDesc.trim();
    const inputCents = toCents(buyAmount);
    const partsCount = Math.max(1, Math.min(36, Number(buyInstallments) || 1));
    if (!cleanDesc || inputCents <= 0) return;

    const perInstallmentList =
      buyAmountMode === "total" && partsCount > 1
        ? splitCentsEqually(inputCents, partsCount)
        : Array.from({ length: partsCount }, () => inputCents);

    const closing = Number(card.closingDay) || 5;
    const safeDay = closing > 2 ? Math.min(28, closing - 1) : 1;
    const anchorDate = `${buyStartMonth}-${String(safeDay).padStart(2, "0")}`;
    const seriesId = partsCount > 1 ? uid() : null;

    const newTxs = perInstallmentList.map((partCents, idx) => ({
      id: uid(),
      type: "expense",
      expenseKind: partsCount > 1 ? "fixed" : "variable",
      description: cleanDesc,
      amountCents: partCents,
      date: idx === 0 ? anchorDate : addMonths(anchorDate, idx),
      accountId: card.id,
      categoryId: buyCategoryId || expenseCategories[0]?.id || null,
      paymentMethod: "Crédito",
      status: "confirmed",
      reconciled: false,
      seriesId,
      installmentNumber: partsCount > 1 ? idx + 1 : null,
      installmentTotal: partsCount > 1 ? partsCount : null,
      recurrence: "none",
      notes: "",
      splits: [],
      createdAt: Date.now() + idx,
    }));

    updateState(
      (prev) => ({
        ...prev,
        transactions: [...newTxs, ...(prev.transactions || [])],
      }),
      partsCount > 1
        ? `Adicionou parcelamento ${partsCount}x no ${card.name}: ${cleanDesc}`
        : `Adicionou compra no ${card.name}: ${cleanDesc}`
    );

    setBuyDesc("");
    setBuyAmount("");
    setBuyInstallments(1);
    setFocusedMonth(buyStartMonth);
    setActivePanel(null);
    onToast?.(
      partsCount > 1
        ? `Parcelamento em ${partsCount}x adicionado nas faturas!`
        : "Compra adicionada à fatura!"
    );
  };

  // Registrar pagamento da fatura
  const handlePayInvoice = (e) => {
    e.preventDefault();
    const amt = toCents(payAmountInput);
    if (amt <= 0 || !payFromAccountId) return;

    const payTx = {
      id: uid(),
      type: "card_payment",
      description: `Pagamento fatura ${card.name} (${formatMonthLabel(focusedMonth)})`,
      amountCents: amt,
      date: payDate,
      accountId: payFromAccountId,
      toAccountId: card.id,
      categoryId: null,
      paymentMethod: "Pix",
      status: "confirmed",
      reconciled: true,
      notes: "",
      splits: [],
      createdAt: Date.now(),
    };

    updateState(
      (prev) => ({
        ...prev,
        transactions: [payTx, ...(prev.transactions || [])],
      }),
      `Pagou ${formatBRL(amt)} da fatura de ${card.name}`
    );

    setActivePanel(null);
    onToast?.("Pagamento de fatura registrado!");
  };

  // Excluir lançamento/parcela do cartão
  const handleDeleteCardTx = (tx) => {
    if (tx.seriesId) {
      const removeAllFuture = confirm(
        `Remover "${tx.description}" (${tx.installmentNumber}/${tx.installmentTotal}) apenas desta fatura (Cancelar) ou remover esta e todas as parcelas futuras (OK)?`
      );
      if (removeAllFuture) {
        updateState(
          (prev) => ({
            ...prev,
            transactions: (prev.transactions || []).filter(
              (t) => !(t.seriesId === tx.seriesId && t.date >= tx.date)
            ),
          }),
          `Removeu parcelas futuras de "${tx.description}" no ${card.name}`
        );
        onToast?.("Parcelas futuras removidas");
        return;
      }
    }
    updateState(
      (prev) => ({
        ...prev,
        transactions: (prev.transactions || []).filter((t) => t.id !== tx.id),
      }),
      `Removeu "${tx.description}" da fatura de ${card.name}`
    );
    onToast?.("Item removido da fatura");
  };

  // Upload & Análise do PDF da Fatura (DeepSeek AI + fallback local)
  const handleSelectPdfFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfError("");
    setPdfFileName(file.name);
    setPdfAnalyzing(true);
    setPdfPreviewItems([]);

    try {
      const extractedText = await extractTextFromPdfFile(file);
      setPdfRawText(extractedText);

      const result = await parseInvoiceWithDeepSeek({
        invoiceText: extractedText,
        cardName: card.name,
        closingDay: card.closingDay,
        dueDay: card.dueDay,
        defaultMonth: pdfTargetMonth,
        apiKey: deepSeekKey,
      });

      setPdfSourceUsed(result.source);
      const mapped = (result.items || []).map((it, idx) => ({
        id: `pdf_${idx}_${Date.now()}`,
        selected: true,
        date: it.date,
        description: it.description,
        amountInput: String(fromCents(it.amountCents)).replace(".", ","),
        installmentCurrent: it.installmentCurrent || 1,
        installmentTotal: it.installmentTotal || 1,
        categoryId: mapCategoryHintToId(it.categoryHint, expenseCategories),
      }));
      setPdfPreviewItems(mapped);

      if (mapped.length === 0) {
        setPdfError(
          "Nenhuma compra foi identificada automaticamente no PDF. Verifique se o arquivo possui texto selecionável ou configure sua chave DeepSeek."
        );
      }
    } catch (err) {
      setPdfError(err?.message || "Erro ao ler o PDF da fatura.");
    } finally {
      setPdfAnalyzing(false);
    }
  };

  const handleReanalyzeWithDeepSeek = async () => {
    if (!pdfRawText.trim()) return;
    setPdfError("");
    setPdfAnalyzing(true);
    try {
      const result = await parseInvoiceWithDeepSeek({
        invoiceText: pdfRawText,
        cardName: card.name,
        closingDay: card.closingDay,
        dueDay: card.dueDay,
        defaultMonth: pdfTargetMonth,
        apiKey: deepSeekKey,
      });
      setPdfSourceUsed(result.source);
      const mapped = (result.items || []).map((it, idx) => ({
        id: `pdf_${idx}_${Date.now()}`,
        selected: true,
        date: it.date,
        description: it.description,
        amountInput: String(fromCents(it.amountCents)).replace(".", ","),
        installmentCurrent: it.installmentCurrent || 1,
        installmentTotal: it.installmentTotal || 1,
        categoryId: mapCategoryHintToId(it.categoryHint, expenseCategories),
      }));
      setPdfPreviewItems(mapped);
    } catch (err) {
      setPdfError(err?.message || "Erro ao reanalisar com DeepSeek.");
    } finally {
      setPdfAnalyzing(false);
    }
  };

  const handleConfirmPdfImport = () => {
    const chosen = pdfPreviewItems
      .filter((it) => it.selected)
      .map((it) => ({
        date: it.date,
        description: it.description.trim() || "Compra no cartão",
        amountCents: toCents(it.amountInput),
        installmentCurrent: Math.max(1, Number(it.installmentCurrent) || 1),
        installmentTotal: Math.max(1, Number(it.installmentTotal) || 1),
        categoryId: it.categoryId,
      }))
      .filter((it) => it.amountCents > 0);

    if (chosen.length === 0) return;

    const generatedTxs = buildTransactionsFromInvoiceItems(
      card,
      chosen,
      expenseCategories,
      {
        targetInvoiceMonth: pdfTargetMonth,
        generateRemaining: pdfGenerateRemaining,
      }
    );

    updateState(
      (prev) => ({
        ...prev,
        transactions: [...generatedTxs, ...(prev.transactions || [])],
      }),
      `Importou ${chosen.length} item(ns) da fatura PDF (${generatedTxs.length} parcela(s)) no ${card.name}`
    );

    setFocusedMonth(pdfTargetMonth);
    setPdfPreviewItems([]);
    setPdfFileName("");
    setPdfRawText("");
    setActivePanel(null);
    onToast?.(
      `${chosen.length} compra(s) importada(s) (${generatedTxs.length} lançamento(s) na fatura e parcelas)!`
    );
  };

  return (
    <div className="space-y-6">
      {/* Barra superior de navegação e ações */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar
          </button>
          <div>
            <h1 className="text-xl font-bold text-[#18181B] dark:text-[#ECECEF]">
              {card.name}
            </h1>
            <p className="text-xs text-zinc-500">
              {bank.name} • Fecha dia {card.closingDay} • Vence dia {card.dueDay}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPdfTargetMonth(focusedMonth);
              setActivePanel(activePanel === "pdf" ? null : "pdf");
            }}
            className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <FileUp className="w-3.5 h-3.5" />
            Importar PDF da fatura
          </button>
          <button
            type="button"
            onClick={() => {
              setBuyStartMonth(focusedMonth);
              setActivePanel(activePanel === "purchase" ? null : "purchase");
            }}
            className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Compra / Parcelamento
          </button>
          <button
            type="button"
            onClick={() => {
              setPayAmountInput(
                focusedBreakdown.totalCents > 0
                  ? String(fromCents(focusedBreakdown.totalCents)).replace(".", ",")
                  : ""
              );
              setActivePanel(activePanel === "pay" ? null : "pay");
            }}
            className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Pagar fatura
          </button>
          <button
            type="button"
            onClick={() => setActivePanel(activePanel === "settings" ? null : "settings")}
            className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            title="Configurar limite e datas do cartão"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Configurar
          </button>
        </div>
      </div>

      {/* Hero: Cartão Visual + Resumo de Limite e Fatura Focada */}
      <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[14px] p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-5 flex justify-center">
          <CreditCardVisual
            card={card}
            bank={bank}
            index={cardIndex}
            invoiceCents={focusedBreakdown.totalCents}
            hideValues={hideValues}
          />
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
            <div className="p-3.5 rounded-[10px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200/80 dark:border-[#252A36]">
              <span className="text-xs text-zinc-500 block">
                Fatura ({formatMonthLabel(focusedMonth)})
              </span>
              <strong
                style={{ color: bank.primaryColor }}
                className="text-xl font-bold mt-0.5 block"
              >
                {formatBRL(focusedBreakdown.totalCents, hideValues)}
              </strong>
              <span className="text-[11px] text-zinc-500">
                Vence dia {card.dueDay}
              </span>
            </div>

            <div className="p-3.5 rounded-[10px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200/80 dark:border-[#252A36]">
              <span className="text-xs text-zinc-500 block">
                Total comprometido
              </span>
              <strong className="text-xl font-bold text-[#18181B] dark:text-[#ECECEF] mt-0.5 block">
                {formatBRL(unpaidTotal, hideValues)}
              </strong>
              <span className="text-[11px] text-zinc-500">
                Fatura atual + parcelas futuras
              </span>
            </div>

            <div className="p-3.5 rounded-[10px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200/80 dark:border-[#252A36]">
              <span className="text-xs text-zinc-500 block">
                Limite disponível
              </span>
              <strong className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 block">
                {formatBRL(availableCents, hideValues)}
              </strong>
              <span className="text-[11px] text-zinc-500">
                de {formatBRL(limitCents, hideValues)}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-zinc-500 tabular-nums">
              <span>Uso do limite ({usedPct}%)</span>
              <span>Fecha dia {card.closingDay} • Vence dia {card.dueDay}</span>
            </div>
            <div className="w-full h-2.5 bg-stone-200 dark:bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${usedPct}%`,
                  backgroundColor: usedPct > 85 ? "#ef4444" : bank.primaryColor,
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* PAINEL 1: IMPORTAR PDF DA FATURA COM DEEPSEEK AI */}
      {activePanel === "pdf" && (
        <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[14px] p-6 space-y-4 text-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600" />
                Importar Fatura em PDF (Identificação de Compras & Parcelas com DeepSeek)
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Envie o PDF da fatura do {card.name}. O sistema extrai o texto, usa o DeepSeek para identificar cada compra e parcela (ex: 03/10) e preenche automaticamente os próximos meses.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Arquivo PDF da Fatura
              </label>
              <label className="flex items-center justify-between gap-3 min-h-[44px] px-3.5 py-2 rounded-[10px] bg-stone-50 dark:bg-[#1B202C] border border-dashed border-stone-300 dark:border-[#364055] cursor-pointer hover:border-zinc-500 transition">
                <span className="truncate font-medium text-[#18181B] dark:text-[#ECECEF]">
                  {pdfFileName || "Clique para selecionar o PDF da fatura..."}
                </span>
                <span className="px-2.5 py-1 rounded-[8px] bg-[#18181B] text-[#C6F432] font-bold shrink-0">
                  Escolher PDF
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleSelectPdfFile}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Mês desta fatura
              </label>
              <select
                value={pdfTargetMonth}
                onChange={(e) => setPdfTargetMonth(e.target.value)}
                className="w-full min-h-[44px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 font-semibold text-[#18181B] dark:text-[#ECECEF]"
              >
                {upcomingMonths.map((m) => (
                  <option key={m.monthKey} value={m.monthKey}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Configuração opcional da Chave API DeepSeek */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowKeyInput((v) => !v)}
              className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300 hover:underline font-medium"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {deepSeekKey ? "Chave API DeepSeek configurada" : "Configurar chave API DeepSeek (opcional)"}
            </button>

            {pdfSourceUsed && (
              <span
                className={`px-2.5 py-1 rounded-full font-semibold ${
                  pdfSourceUsed === "deepseek"
                    ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-stone-100 dark:bg-[#1B202C] text-zinc-600 dark:text-zinc-300"
                }`}
              >
                {pdfSourceUsed === "deepseek"
                  ? "✓ Formatado com DeepSeek AI"
                  : "Leitura local automática (configure a chave DeepSeek para IA)"}
              </span>
            )}
          </div>

          {showKeyInput && (
            <div className="p-3.5 rounded-[10px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] flex flex-col sm:flex-row gap-2 items-center">
              <input
                type="password"
                value={deepSeekKey}
                onChange={(e) => setDeepSeekKey(e.target.value)}
                placeholder="sk-... (sua chave da API DeepSeek)"
                className="flex-1 w-full min-h-[38px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[8px] px-3 font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.setItem(DEEPSEEK_KEY_STORAGE, deepSeekKey.trim());
                  } catch {}
                  onToast?.("Chave DeepSeek salva neste navegador!");
                  if (pdfRawText) handleReanalyzeWithDeepSeek();
                }}
                className="btn-primary px-3.5 py-2 text-xs shrink-0"
              >
                Salvar chave{pdfRawText ? " e reanalisar" : ""}
              </button>
            </div>
          )}

          {pdfAnalyzing && (
            <div className="py-6 text-center text-zinc-500 font-medium animate-pulse">
              Lendo PDF e identificando compras e parcelamentos...
            </div>
          )}

          {pdfError && (
            <div className="p-3 rounded-[10px] bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{pdfError}</span>
            </div>
          )}

          {/* Tabela de prévia editável dos itens extraídos */}
          {pdfPreviewItems.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-stone-200 dark:border-[#252A36]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-sm text-[#18181B] dark:text-[#ECECEF]">
                  Compras identificadas ({pdfPreviewItems.filter((i) => i.selected).length} selecionadas)
                </span>
                <label className="inline-flex items-center gap-2 text-zinc-700 dark:text-zinc-300 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={pdfGenerateRemaining}
                    onChange={(e) => setPdfGenerateRemaining(e.target.checked)}
                  />
                  Gerar parcelas restantes nos próximos meses automaticamente
                </label>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-stone-200/80 dark:divide-[#252A36] border border-stone-200 dark:border-[#252A36] rounded-[10px]">
                {pdfPreviewItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 bg-white dark:bg-[#14171E]"
                  >
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={(e) => {
                        const copy = [...pdfPreviewItems];
                        copy[idx].selected = e.target.checked;
                        setPdfPreviewItems(copy);
                      }}
                    />
                    <span className="text-zinc-500 tabular-nums shrink-0 w-20">
                      {formatDateBR(item.date)}
                    </span>
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) => {
                        const copy = [...pdfPreviewItems];
                        copy[idx].description = e.target.value;
                        setPdfPreviewItems(copy);
                      }}
                      className="flex-1 min-w-[140px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[8px] px-2.5 py-1 font-medium"
                    />
                    {item.installmentTotal > 1 ? (
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold tabular-nums shrink-0">
                        Parcela {item.installmentCurrent}/{item.installmentTotal}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-[#1B202C] text-zinc-500 shrink-0">
                        À vista
                      </span>
                    )}
                    <select
                      value={item.categoryId || ""}
                      onChange={(e) => {
                        const copy = [...pdfPreviewItems];
                        copy[idx].categoryId = e.target.value;
                        setPdfPreviewItems(copy);
                      }}
                      className="bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[8px] px-2 py-1 max-w-[140px]"
                    >
                      {expenseCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={item.amountInput}
                      onChange={(e) => {
                        const copy = [...pdfPreviewItems];
                        copy[idx].amountInput = e.target.value;
                        setPdfPreviewItems(copy);
                      }}
                      className="w-24 bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[8px] px-2 py-1 text-right font-bold tabular-nums"
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPdfPreviewItems([])}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Limpar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPdfImport}
                  className="btn-primary px-5 py-2 text-xs font-bold"
                >
                  Importar {pdfPreviewItems.filter((i) => i.selected).length} compra(s)
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PAINEL 2: NOVA COMPRA / PARCELAMENTO NO CARTÃO */}
      {activePanel === "purchase" && (
        <form
          onSubmit={handleAddCardPurchase}
          className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[14px] p-6 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#18181B] dark:text-[#ECECEF]">
              Adicionar Compra ou Parcelamento no {card.name}
            </h3>
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              className="p-1 text-zinc-400 hover:text-zinc-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
            <div className="sm:col-span-2">
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Descrição da compra
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Guitarra, Mercado Livre, Tênis..."
                value={buyDesc}
                onChange={(e) => setBuyDesc(e.target.value)}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3"
              />
            </div>

            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Parcelas
              </label>
              <select
                value={buyInstallments}
                onChange={(e) => setBuyInstallments(Number(e.target.value))}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 font-semibold"
              >
                {Array.from({ length: 24 }, (_, idx) => idx + 1).map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "1x (À vista)" : `${n}x parcelado`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                {buyInstallments > 1 && buyAmountMode === "installment"
                  ? "Valor da parcela (R$)"
                  : "Valor total (R$)"}
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder="0,00"
                value={buyAmount}
                onChange={(e) => setBuyAmount(e.target.value)}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 font-bold tabular-nums"
              />
            </div>

            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                1ª fatura em
              </label>
              <select
                value={buyStartMonth}
                onChange={(e) => setBuyStartMonth(e.target.value)}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 font-semibold"
              >
                {upcomingMonths.map((m) => (
                  <option key={m.monthKey} value={m.monthKey}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Categoria
              </label>
              <select
                value={buyCategoryId}
                onChange={(e) => setBuyCategoryId(e.target.value)}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5"
              >
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {buyInstallments > 1 ? (
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="buyAmountMode"
                    checked={buyAmountMode === "installment"}
                    onChange={() => setBuyAmountMode("installment")}
                  />
                  Valor informado é de cada parcela
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="buyAmountMode"
                    checked={buyAmountMode === "total"}
                    onChange={() => setBuyAmountMode("total")}
                  />
                  Dividir valor total em {buyInstallments}x
                </label>
              </div>
            ) : (
              <span className="text-zinc-500">
                Não desconta do saldo da conta agora — entra na fatura do cartão.
              </span>
            )}

            <button type="submit" className="btn-primary px-5 py-2 text-xs font-bold">
              Salvar no cartão
            </button>
          </div>
        </form>
      )}

      {/* PAINEL 3: PAGAR FATURA */}
      {activePanel === "pay" && (
        <form
          onSubmit={handlePayInvoice}
          className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[14px] p-6 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#18181B] dark:text-[#ECECEF]">
              Registrar Pagamento da Fatura — {formatMonthLabel(focusedMonth)}
            </h3>
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              className="p-1 text-zinc-400 hover:text-zinc-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Conta de onde vai sair o dinheiro
              </label>
              <select
                value={payFromAccountId}
                onChange={(e) => setPayFromAccountId(e.target.value)}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 font-semibold"
              >
                {bankAccountsOnly.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Valor pago (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={payAmountInput}
                onChange={(e) => setPayAmountInput(e.target.value)}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 font-bold tabular-nums"
              />
            </div>

            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Data do pagamento
              </label>
              <input
                type="date"
                required
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Cancelar
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-xs font-bold">
              Confirmar pagamento
            </button>
          </div>
        </form>
      )}

      {/* PAINEL 4: CONFIGURAR CARTÃO */}
      {activePanel === "settings" && (
        <form
          onSubmit={handleSaveCardSettings}
          className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[14px] p-6 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#18181B] dark:text-[#ECECEF]">
              Configurações do {card.name}
            </h3>
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              className="p-1 text-zinc-400 hover:text-zinc-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Conta vinculada
              </label>
              <select
                value={editParentId}
                onChange={(e) => setEditParentId(e.target.value)}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 font-semibold"
              >
                {bankAccountsOnly.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Limite Total (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={editLimit}
                onChange={(e) => setEditLimit(e.target.value)}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 font-bold tabular-nums"
              />
            </div>

            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Dia de Fechamento
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={editClosing}
                onChange={(e) => setEditClosing(e.target.value)}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 tabular-nums"
              />
            </div>

            <div>
              <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                Dia de Vencimento
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={editDue}
                onChange={(e) => setEditDue(e.target.value)}
                className="w-full min-h-[40px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActivePanel(null)}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Cancelar
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-xs font-bold">
              Salvar configurações
            </button>
          </div>
        </form>
      )}

      {/* SEÇÃO: FATURAS DO MÊS ATUAL E PRÓXIMOS MESES (EDITÁVEIS) */}
      <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[14px] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-amber-700 dark:text-amber-500" />
              Faturas por Mês (Atual & Próximos Meses)
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Clique em um mês para ver as compras dele ou digite direto o valor previsto de parcelamentos em cada mês.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {upcomingMonths.map((m) => {
            const info = getMonthBreakdown(m.monthKey);
            const isSelected = focusedMonth === m.monthKey;

            return (
              <div
                key={m.monthKey}
                onClick={() => setFocusedMonth(m.monthKey)}
                style={
                  isSelected
                    ? { borderColor: bank.primaryColor }
                    : undefined
                }
                className={`p-3.5 rounded-[12px] border cursor-pointer transition space-y-2.5 ${
                  isSelected
                    ? "bg-stone-50 dark:bg-[#1D2332] border-2 shadow-xs"
                    : "bg-white dark:bg-[#181C26] border-stone-200/90 dark:border-[#252A36] hover:border-stone-300"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-[#18181B] dark:text-[#ECECEF] capitalize">
                    {m.label}
                  </span>
                  {m.isCurrent && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#C6F432] text-[#111606]">
                      Atual
                    </span>
                  )}
                </div>

                <div className="text-lg font-bold tabular-nums text-[#18181B] dark:text-[#ECECEF]">
                  {formatBRL(info.totalCents, hideValues)}
                </div>

                {info.txs.length > 0 && (
                  <div className="text-[11px] text-zinc-500 tabular-nums">
                    {info.txs.length} compra(s): {formatBRL(info.txsCents, hideValues)}
                  </div>
                )}

                <div
                  className="pt-2 border-t border-stone-200/80 dark:border-[#252A36] flex items-center justify-between gap-2 text-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-[11px] text-zinc-500">
                    {info.txs.length > 0 ? "Ajuste (R$):" : "Fatura (R$):"}
                  </span>
                  <input
                    key={`${card.id}_${m.monthKey}_${info.manualCents}`}
                    type="text"
                    inputMode="decimal"
                    defaultValue={
                      info.manualCents > 0
                        ? String(fromCents(info.manualCents)).replace(".", ",")
                        : ""
                    }
                    placeholder="0,00"
                    onBlur={(e) => handleSaveMonthManualInvoice(m.monthKey, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-24 bg-stone-50 dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[8px] px-2 py-1 text-right font-semibold tabular-nums text-[#18181B] dark:text-[#ECECEF]"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SEÇÃO: COMPRAS & PARCELAS DA FATURA FOCADA */}
      <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[14px] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-700 dark:text-amber-500" />
              Compras & Parcelas — {formatMonthLabel(focusedMonth)}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Itens detalhados lançados ou importados nesta fatura (não descontam do saldo da conta até você pagar a fatura).
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setBuyStartMonth(focusedMonth);
              setActivePanel("purchase");
            }}
            className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar item
          </button>
        </div>

        {focusedBreakdown.txs.length === 0 ? (
          <div className="py-8 text-center text-xs text-zinc-500 space-y-2">
            <p>Nenhuma compra detalhada nesta fatura de {formatMonthLabel(focusedMonth)}.</p>
            <p>
              Você pode <strong>importar o PDF da fatura</strong> acima ou adicionar um parcelamento manualmente.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {focusedBreakdown.txs.map((tx) => {
              const cat = catMap[tx.categoryId];
              const catColor = cat?.color || bank.primaryColor;
              return (
                <div
                  key={tx.id}
                  style={{ borderLeftWidth: "3px", borderLeftColor: catColor }}
                  className="p-3 rounded-[10px] bg-stone-50/80 dark:bg-[#1B202C] border border-stone-200/90 dark:border-[#262D3D] flex flex-col justify-between gap-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-[#18181B] dark:text-[#ECECEF] line-clamp-1">
                      {tx.description}
                    </span>
                    <span className="font-bold tabular-nums text-[#18181B] dark:text-[#ECECEF] shrink-0">
                      {formatBRL(tx.amountCents, hideValues)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] text-zinc-500 tabular-nums">
                        {formatDateBR(tx.date).slice(0, 5)}
                      </span>
                      {tx.installmentTotal > 1 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-bold tabular-nums">
                          {tx.installmentNumber}/{tx.installmentTotal}
                        </span>
                      )}
                      {cat && (
                        <span
                          style={{ backgroundColor: `${catColor}1A`, color: catColor }}
                          className="px-1.5 py-0.5 rounded text-[10px] font-semibold truncate max-w-[120px]"
                        >
                          {cat.name}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteCardTx(tx)}
                      title="Excluir item da fatura"
                      className="p-1 rounded text-zinc-400 hover:text-rose-600 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
