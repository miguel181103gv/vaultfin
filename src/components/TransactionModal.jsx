import React, { useState, useMemo } from "react";
import { X, Split, Paperclip, Repeat, RotateCcw, Sparkles } from "lucide-react";
import { toCents, fromCents, formatBRL } from "../domain/money";
import { getTodayISO } from "../domain/dates";
import { generateSeriesTransactions, applySeriesEdit } from "../domain/financeEngine";
import { parseQuickEntry, validateTransactionInput } from "../domain/quickEntry";
import { saveLocalAttachment } from "../utils/storage";

export default function TransactionModal({
  data,
  editingTx,
  initialType = "expense",
  initialRecurrence = "none",
  lastTx,
  onClose,
  updateState,
  onToast,
}) {
  const [type, setType] = useState(editingTx?.type || initialType);
  const [amountInput, setAmountInput] = useState(
    editingTx ? String(fromCents(editingTx.amountCents)).replace(".", ",") : ""
  );
  const [description, setDescription] = useState(editingTx?.description || "");
  const [date, setDate] = useState(editingTx?.date || getTodayISO());
  const [quickText, setQuickText] = useState("");
  const [validationError, setValidationError] = useState("");

  const nonCardAccounts = useMemo(
    () => (data.accounts || []).filter((a) => a.type !== "credit_card"),
    [data.accounts]
  );
  const cardAccounts = useMemo(
    () => (data.accounts || []).filter((a) => a.type === "credit_card"),
    [data.accounts]
  );

  const [accountId, setAccountId] = useState(
    editingTx?.accountId || nonCardAccounts[0]?.id || data.accounts[0]?.id || ""
  );
  const [fromAccountId, setFromAccountId] = useState(
    editingTx?.fromAccountId || nonCardAccounts[0]?.id || ""
  );
  const [toAccountId, setToAccountId] = useState(
    editingTx?.toAccountId ||
      (initialType === "card_payment" ? cardAccounts[0]?.id : nonCardAccounts[1]?.id) ||
      nonCardAccounts[0]?.id ||
      ""
  );
  const [categoryId, setCategoryId] = useState(
    editingTx?.categoryId ||
      data.categories.find((c) => c.type === (editingTx?.type || initialType))?.id ||
      data.categories[0]?.id ||
      ""
  );
  const [paymentMethod, setPaymentMethod] = useState(editingTx?.paymentMethod || "Pix");
  const [status, setStatus] = useState(
    editingTx?.status || (initialRecurrence !== "none" ? "pending" : "confirmed")
  );
  const [notes, setNotes] = useState(editingTx?.notes || "");

  // Parcelas e Recorrência
  const [installments, setInstallments] = useState(1);
  const [recurrence, setRecurrence] = useState(initialRecurrence); // none | weekly | monthly | yearly
  const [recurrenceCount, setRecurrenceCount] = useState(12);
  const [editScope, setEditScope] = useState("one"); // one | future | all

  // Split
  const [useSplit, setUseSplit] = useState((editingTx?.splits?.length || 0) > 0);
  const [splits, setSplits] = useState(
    editingTx?.splits?.length > 0
      ? editingTx.splits.map((s) => ({
          categoryId: s.categoryId,
          amountInput: String(fromCents(s.amountCents)).replace(".", ","),
        }))
      : [
          { categoryId: data.categories.find((c) => c.type === "expense")?.id || "", amountInput: "" },
          { categoryId: data.categories.filter((c) => c.type === "expense")[1]?.id || "", amountInput: "" },
        ]
  );

  const [attachmentFile, setAttachmentFile] = useState(null);

  const quickPreview = useMemo(
    () => parseQuickEntry(quickText, data.categories, data.rules),
    [quickText, data.categories, data.rules]
  );

  const applyQuickText = () => {
    if (!quickPreview) return;
    setType(quickPreview.type);
    setAmountInput(String(fromCents(quickPreview.amountCents)).replace(".", ","));
    setDescription(quickPreview.description);
    setPaymentMethod(quickPreview.paymentMethod);
    if (quickPreview.categoryId) setCategoryId(quickPreview.categoryId);
    if (quickPreview.paymentMethod === "Crédito" && cardAccounts[0]) {
      setAccountId(cardAccounts[0].id);
    }
    setQuickText("");
    setValidationError("");
  };

  // Repetir último lançamento
  const handleRepeatLast = () => {
    if (!lastTx) return;
    setType(lastTx.type);
    setAmountInput(String(fromCents(lastTx.amountCents)).replace(".", ","));
    setDescription(lastTx.description || "");
    setDate(getTodayISO());
    if (lastTx.accountId) setAccountId(lastTx.accountId);
    if (lastTx.categoryId) setCategoryId(lastTx.categoryId);
    if (lastTx.paymentMethod) setPaymentMethod(lastTx.paymentMethod);
  };

  // Sugere categoria pelo histórico ou regras ao digitar
  const handleDescriptionChange = (val) => {
    setDescription(val);
    if (editingTx || (type !== "expense" && type !== "income")) return;
    const upper = val.toUpperCase().trim();
    if (upper.length < 3) return;

    const rule = (data.rules || []).find(
      (r) => r.keyword && upper.includes(r.keyword.toUpperCase())
    );
    if (rule) {
      setCategoryId(rule.categoryId);
      return;
    }

    const prevMatch = (data.transactions || []).find(
      (t) =>
        t.type === type &&
        t.categoryId &&
        t.description?.toUpperCase().includes(upper)
    );
    if (prevMatch) {
      setCategoryId(prevMatch.categoryId);
    }
  };

  const handleFilePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setAttachmentFile({ name: file.name, dataUrl: reader.result });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const amountCents = toCents(amountInput);
    const validation = validateTransactionInput({
      type,
      amountCents,
      date,
      fromAccountId: type === "transfer" ? fromAccountId : null,
      toAccountId: type === "transfer" ? toAccountId : null,
    });
    if (!validation.valid) {
      setValidationError(validation.errors[0]);
      return;
    }
    setValidationError("");

    const finalDesc =
      description.trim() ||
      (type === "transfer"
        ? "Transferência entre contas"
        : type === "card_payment"
        ? "Pagamento de fatura"
        : data.categories.find((c) => c.id === categoryId)?.name || "Lançamento");

    const cleanSplits =
      useSplit && type === "expense"
        ? splits
            .map((s) => ({ categoryId: s.categoryId, amountCents: toCents(s.amountInput) }))
            .filter((s) => s.categoryId && s.amountCents > 0)
        : [];

    if (editingTx) {
      const patch = {
        type,
        description: finalDesc,
        amountCents,
        date,
        accountId: type === "transfer" ? null : accountId,
        fromAccountId: type === "transfer" ? fromAccountId : null,
        toAccountId: type === "transfer" || type === "card_payment" ? toAccountId : null,
        categoryId: type === "income" || type === "expense" ? categoryId : null,
        paymentMethod,
        status,
        notes,
        splits: cleanSplits,
        hasAttachment: attachmentFile ? true : editingTx.hasAttachment,
      };

      if (attachmentFile) {
        await saveLocalAttachment(editingTx.id, attachmentFile.dataUrl, attachmentFile.name);
      }

      updateState(
        (prev) => ({
          ...prev,
          transactions: applySeriesEdit(prev.transactions, editingTx, patch, editScope),
        }),
        `Editou: "${finalDesc}" (${formatBRL(amountCents)})`
      );
      onToast?.("Lançamento atualizado");
      onClose();
      return;
    }

    const baseTx = {
      type,
      description: finalDesc,
      amountCents,
      date,
      accountId: type === "transfer" ? null : accountId,
      fromAccountId: type === "transfer" ? fromAccountId : null,
      toAccountId: type === "transfer" || type === "card_payment" ? toAccountId : null,
      categoryId: type === "income" || type === "expense" ? categoryId : null,
      paymentMethod,
      status,
      reconciled: false,
      notes,
      splits: cleanSplits,
      hasAttachment: Boolean(attachmentFile),
    };

    const created = generateSeriesTransactions(baseTx, {
      installments: Number(installments) || 1,
      recurrence,
      recurrenceCount: Number(recurrenceCount) || 12,
    });

    if (attachmentFile && created[0]) {
      await saveLocalAttachment(created[0].id, attachmentFile.dataUrl, attachmentFile.name);
    }

    updateState(
      (prev) => ({
        ...prev,
        transactions: [...created, ...prev.transactions],
      }),
      `Adicionou: "${finalDesc}" (${formatBRL(amountCents)})`
    );
    onToast?.("Lançamento salvo", created[0]);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={editingTx ? "Editar lançamento" : "Novo lançamento"}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-t-[12px] sm:rounded-[10px] max-w-lg w-full p-5 shadow-xl max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[#18181B] dark:text-[#ECECEF]">
              {editingTx ? "Editar lançamento" : "Registrar lançamento"}
            </h2>
            {!editingTx && lastTx && (
              <button
                type="button"
                onClick={handleRepeatLast}
                className="btn-secondary px-2 py-1 text-xs"
              >
                <RotateCcw className="w-3 h-3" strokeWidth={1.5} />
                Repetir último
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[10px] text-zinc-500 hover:text-[#18181B] dark:hover:text-[#ECECEF] hover:bg-stone-100 dark:hover:bg-[#232836]"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Entrada rápida por texto local */}
        {!editingTx && (
          <div className="mb-3.5">
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-700 dark:text-amber-500 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
                <input
                  type="text"
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && quickPreview) {
                      e.preventDefault();
                      applyQuickText();
                    }
                  }}
                  placeholder='Texto rápido: "pix 35 almoço" ou "recebi 800 cachê"'
                  className="input-base w-full pl-8 pr-3 py-2 text-xs"
                />
              </div>
              {quickPreview && (
                <button
                  type="button"
                  onClick={applyQuickText}
                  className="btn-accent px-3 py-2 text-xs shrink-0"
                >
                  Preencher
                </button>
              )}
            </div>
            {quickPreview && (
              <div className="text-xs text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] mt-1 px-1 tabular-nums">
                {quickPreview.type === "income" ? "Receita" : "Despesa"} •{" "}
                <strong>{formatBRL(quickPreview.amountCents)}</strong> • {quickPreview.paymentMethod} •{" "}
                {quickPreview.description}
              </div>
            )}
          </div>
        )}

        {/* Tipo */}
        <div className="grid grid-cols-4 gap-1 bg-[#EEEDE8] dark:bg-[#1D212B] p-1 rounded-[10px] mb-4 text-xs border border-stone-200 dark:border-[#252A36]">
          {[
            { id: "expense", label: "Despesa" },
            { id: "income", label: "Receita" },
            { id: "transfer", label: "Transf." },
            { id: "card_payment", label: "Fatura" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setType(opt.id);
                if (opt.id === "card_payment" && cardAccounts[0]) {
                  setToAccountId(cardAccounts[0].id);
                }
                if (opt.id === "income" || opt.id === "expense") {
                  const firstCat = data.categories.find((c) => c.type === opt.id);
                  if (firstCat) setCategoryId(firstCat.id);
                }
              }}
              className={`min-h-[34px] rounded-md font-medium transition-colors ${
                type === opt.id
                  ? "bg-white dark:bg-[#14171E] text-[#18181B] dark:text-[#ECECEF] border border-stone-200 dark:border-[#252A36]"
                  : "text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] hover:text-[#18181B] dark:hover:text-[#ECECEF]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {validationError && (
          <div className="mb-3 px-3 py-2 rounded-[10px] bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
            {validationError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {/* VALOR PRIMEIRO */}
          <div className="surface-subtle p-3.5">
            <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
              Valor (R$)
            </label>
            <div className="flex items-center gap-2">
              <span className="text-lg font-medium text-zinc-500">R$</span>
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0,00"
                className="w-full bg-transparent text-[28px] leading-tight font-semibold tabular-nums text-[#18181B] dark:text-[#ECECEF] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                Descrição
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => handleDescriptionChange(e.target.value)}
                placeholder="Ex: Mercado, Gasolina, Cachê..."
                className="input-base w-full min-h-[38px] px-3"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                Data
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="input-base w-full min-h-[38px] px-3 tabular-nums"
              />
            </div>
          </div>

          {/* Contas conforme tipo */}
          {(type === "expense" || type === "income") && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                  Conta / Cartão
                </label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="input-base w-full min-h-[38px] px-3"
                >
                  {(type === "income" ? nonCardAccounts : data.accounts).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.type === "credit_card" ? `${a.name} (Cartão)` : a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                  Forma
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="input-base w-full min-h-[38px] px-3"
                >
                  <option value="Pix">Pix</option>
                  <option value="Crédito">Cartão de Crédito</option>
                  <option value="Débito">Cartão de Débito</option>
                  <option value="Dinheiro">Dinheiro</option>
                  <option value="Boleto">Boleto / Transferência</option>
                </select>
              </div>
            </div>
          )}

          {type === "transfer" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                  Conta origem
                </label>
                <select
                  value={fromAccountId}
                  onChange={(e) => setFromAccountId(e.target.value)}
                  className="input-base w-full min-h-[38px] px-3"
                >
                  {nonCardAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                  Conta destino
                </label>
                <select
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="input-base w-full min-h-[38px] px-3"
                >
                  {nonCardAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {type === "card_payment" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                  Pagar com conta
                </label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="input-base w-full min-h-[38px] px-3"
                >
                  {nonCardAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                  Fatura do cartão
                </label>
                <select
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="input-base w-full min-h-[38px] px-3"
                >
                  {cardAccounts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Categoria + Split */}
          {(type === "expense" || type === "income") && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
                  Categoria
                </label>
                {type === "expense" && (
                  <button
                    type="button"
                    onClick={() => setUseSplit(!useSplit)}
                    className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                  >
                    <Split className="w-3 h-3" strokeWidth={1.5} />
                    {useSplit ? "Categoria única" : "Dividir (Split)"}
                  </button>
                )}
              </div>

              {!useSplit ? (
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="input-base w-full min-h-[38px] px-3"
                >
                  {data.categories
                    .filter((c) => c.type === type)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              ) : (
                <div className="space-y-2 surface-subtle p-3">
                  {splits.map((sp, idx) => (
                    <div key={idx} className="flex gap-2">
                      <select
                        value={sp.categoryId}
                        onChange={(e) => {
                          const copy = [...splits];
                          copy[idx].categoryId = e.target.value;
                          setSplits(copy);
                        }}
                        className="input-base flex-1 px-2.5 py-1.5"
                      >
                        {data.categories
                          .filter((c) => c.type === "expense")
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0,00"
                        value={sp.amountInput}
                        onChange={(e) => {
                          const copy = [...splits];
                          copy[idx].amountInput = e.target.value;
                          setSplits(copy);
                        }}
                        className="input-base w-24 px-2.5 py-1.5 tabular-nums"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setSplits([
                        ...splits,
                        { categoryId: data.categories.find((c) => c.type === "expense")?.id || "", amountInput: "" },
                      ])
                    }
                    className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    + Adicionar divisão
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Status + Recorrência / Parcelas */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="input-base w-full min-h-[38px] px-3"
              >
                <option value="confirmed">Realizado (pago/recebido)</option>
                <option value="pending">Previsto / pendente</option>
                <option value="cancelled">Cancelado</option>
              </select>
            </div>

            {!editingTx ? (
              <div>
                <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                  Parcelas (x)
                </label>
                <input
                  type="number"
                  min={1}
                  max={48}
                  value={installments}
                  onChange={(e) => {
                    setInstallments(Number(e.target.value) || 1);
                    if (Number(e.target.value) > 1) setRecurrence("none");
                  }}
                  className="input-base w-full min-h-[38px] px-3 tabular-nums"
                />
              </div>
            ) : editingTx.seriesId ? (
              <div>
                <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                  Aplicar edição em
                </label>
                <select
                  value={editScope}
                  onChange={(e) => setEditScope(e.target.value)}
                  className="input-base w-full min-h-[38px] px-3"
                >
                  <option value="one">Só este lançamento</option>
                  <option value="future">Este e os próximos</option>
                  <option value="all">Todos da série</option>
                </select>
              </div>
            ) : (
              <div />
            )}
          </div>

          {!editingTx && installments <= 1 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] flex items-center gap-1 mb-1">
                  <Repeat className="w-3 h-3 text-zinc-500" strokeWidth={1.5} />
                  Recorrência
                </label>
                <select
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value)}
                  className="input-base w-full min-h-[38px] px-3"
                >
                  <option value="none">Não repetir</option>
                  <option value="monthly">Mensal (aluguel, internet...)</option>
                  <option value="weekly">Semanal</option>
                  <option value="yearly">Anual</option>
                </select>
              </div>
              {recurrence !== "none" && (
                <div>
                  <label className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] block mb-1">
                    Repetições
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={36}
                    value={recurrenceCount}
                    onChange={(e) => setRecurrenceCount(Number(e.target.value) || 12)}
                    className="input-base w-full min-h-[38px] px-3 tabular-nums"
                  />
                </div>
              )}
            </div>
          )}

          {/* Notas + Comprovante Local */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Observação opcional..."
              className="input-base w-full min-h-[38px] px-3"
            />
            <label className="btn-secondary min-h-[38px] px-3 cursor-pointer">
              <Paperclip className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.5} />
              <span className="truncate">
                {attachmentFile ? attachmentFile.name : "Anexar comprovante"}
              </span>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={handleFilePick}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-stone-200 dark:border-[#252A36]">
            <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-xs">
              Cancelar
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-xs">
              Salvar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
