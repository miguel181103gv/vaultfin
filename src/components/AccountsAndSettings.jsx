import React, { useState, useEffect } from "react";
import {
  Wallet,
  CreditCard,
  Edit3,
  Trash2,
  Calendar as CalendarIcon,
  RefreshCw,
  ShieldCheck,
  Lock,
  Download,
  Upload,
  FileSpreadsheet,
  Sun,
  Moon,
  History,
  Tag,
  AlertTriangle,
} from "lucide-react";
import { formatBRL, toCents, fromCents } from "../domain/money";
import { BANK_PRESETS, detectBankPreset, BankLogoBadge } from "../domain/banks";
import { uid } from "../domain/dates";
import { deleteCategoryWithReassign } from "../domain/financeEngine";
import {
  encryptBackupJSON,
  decryptBackupJSON,
  parseBankFile,
} from "../utils/storage";
import { createInitialState } from "../defaultData";
import CreditCardVisual from "./CreditCardVisual";
import CreditCardDetailView from "./CreditCardDetailView";

// ============================================================================
// CONTAS & CARTÕES + CONCILIAÇÃO
// ============================================================================
export function AccountsView({
  data,
  financials,
  selectedMonth,
  hideValues,
  initialCardId = null,
  onClearInitialCard,
  updateState,
  onToast,
}) {
  // Formulário Nova Conta Bancária
  const [bankId, setBankId] = useState("inter");
  const [name, setName] = useState("Inter");
  const [accType, setAccType] = useState("checking"); // checking | savings
  const [initialInput, setInitialInput] = useState("");

  // Formulário Novo Cartão de Crédito (escolhe entre as contas bancárias cadastradas)
  const bankAccountsOnly = (data.accounts || []).filter(
    (a) => a.type === "checking" || a.type === "savings"
  );
  const [selectedParentAccId, setSelectedParentAccId] = useState(
    bankAccountsOnly[0]?.id || ""
  );
  const [limitInput, setLimitInput] = useState("");
  const [invoiceInput, setInvoiceInput] = useState("");
  const [closingDay, setClosingDay] = useState(5);
  const [dueDay, setDueDay] = useState(12);

  // Edição de Conta
  const [editingAccId, setEditingAccId] = useState(null);
  const [editBankId, setEditBankId] = useState("other");
  const [editName, setEditName] = useState("");
  const [editInit, setEditInit] = useState("");

  // Edição de Cartão (com labels claras)
  const [editingCardId, setEditingCardId] = useState(null);
  const [editCardParentId, setEditCardParentId] = useState("");
  const [editLimit, setEditLimit] = useState("");
  const [editInvoice, setEditInvoice] = useState("");
  const [editClosing, setEditClosing] = useState(5);
  const [editDue, setEditDue] = useState(12);

  const [bankBalances, setBankBalances] = useState({});
  const [selectedCardId, setSelectedCardId] = useState(initialCardId);

  useEffect(() => {
    if (initialCardId) {
      setSelectedCardId(initialCardId);
      onClearInitialCard?.();
    }
  }, [initialCardId, onClearInitialCard]);

  // Bancos disponíveis para nova conta (exclui Carteira/Dinheiro que já é fixa)
  const selectableBanks = BANK_PRESETS.filter((b) => b.id !== "cash");
  const selectedPreset = selectableBanks.find((b) => b.id === bankId) || selectableBanks[0];

  const handleBankSelect = (newBankId) => {
    setBankId(newBankId);
    const preset = selectableBanks.find((b) => b.id === newBankId);
    if (preset && preset.id !== "other") {
      setName(preset.name);
    } else {
      setName("");
    }
  };

  const addBankAccount = (e) => {
    e.preventDefault();
    const finalName = name.trim() || selectedPreset.name;
    if (!finalName) return;
    const newId = uid();
    updateState(
      (prev) => ({
        ...prev,
        accounts: [
          ...(prev.accounts || []),
          {
            id: newId,
            bankId,
            name: finalName,
            type: accType,
            initialBalanceCents: toCents(initialInput),
            limitCents: 0,
            closingDay: 5,
            dueDay: 12,
          },
        ],
      }),
      `Criou conta: ${finalName}`
    );
    if (!selectedParentAccId) setSelectedParentAccId(newId);
    setInitialInput("");
  };

  const addCreditCard = (e) => {
    e.preventDefault();
    const parentAcc =
      bankAccountsOnly.find((a) => a.id === selectedParentAccId) || bankAccountsOnly[0];
    if (!parentAcc) {
      alert("Cadastre primeiro uma conta bancária (ex: Inter, Nubank) para vincular o cartão.");
      return;
    }
    const parentBank = detectBankPreset(parentAcc);
    updateState(
      (prev) => ({
        ...prev,
        accounts: [
          ...(prev.accounts || []),
          {
            id: uid(),
            bankId: parentBank.id,
            parentAccountId: parentAcc.id,
            name: `Cartão ${parentAcc.name}`,
            type: "credit_card",
            initialBalanceCents: 0,
            initialInvoiceCents: toCents(invoiceInput),
            initialInvoiceMonth: selectedMonth,
            limitCents: toCents(limitInput),
            closingDay: Number(closingDay) || 5,
            dueDay: Number(dueDay) || 12,
          },
        ],
      }),
      `Adicionou cartão: Cartão ${parentAcc.name}`
    );
    setLimitInput("");
    setInvoiceInput("");
  };

  const startEditAcc = (acc) => {
    const detected = detectBankPreset(acc);
    const currentBal = financials.accountBalances[acc.id] ?? (acc.initialBalanceCents || 0);
    setEditingAccId(acc.id);
    setEditBankId(acc.bankId || detected.id);
    setEditName(acc.name);
    setEditInit(String(fromCents(currentBal)).replace(".", ","));
  };

  const applyAccountBalance = (acc, desiredBalanceCents, extraPatch = {}) => {
    const currentBal = financials.accountBalances[acc.id] ?? (acc.initialBalanceCents || 0);
    const currentInit = Number(acc.initialBalanceCents) || 0;
    const txDelta = currentBal - currentInit;
    const nextInitialCents = desiredBalanceCents - txDelta;

    updateState(
      (prev) => {
        const exists = (prev.accounts || []).some((a) => a.id === acc.id);
        const nextAccounts = exists
          ? prev.accounts.map((a) =>
              a.id === acc.id
                ? {
                    ...a,
                    ...extraPatch,
                    initialBalanceCents: nextInitialCents,
                  }
                : a
            )
          : [
              ...(prev.accounts || []),
              {
                ...acc,
                ...extraPatch,
                initialBalanceCents: nextInitialCents,
              },
            ];
        return { ...prev, accounts: nextAccounts };
      },
      `Atualizou saldo de ${extraPatch.name || acc.name} para ${formatBRL(desiredBalanceCents)}`
    );
  };

  const saveEditAcc = (acc) => {
    const desiredCents = toCents(editInit);
    applyAccountBalance(acc, desiredCents, {
      bankId: acc.type === "cash" ? "cash" : editBankId,
      name: acc.type === "cash" ? acc.name : editName.trim() || acc.name,
    });
    setEditingAccId(null);
  };

  const handleApplyRealBankBalance = (acc) => {
    const raw = bankBalances[acc.id];
    if (raw === undefined || String(raw).trim() === "") return;
    const desiredCents = toCents(raw);
    applyAccountBalance(acc, desiredCents);
    setBankBalances((prev) => {
      const next = { ...prev };
      delete next[acc.id];
      return next;
    });
  };

  const startEditCard = (card) => {
    setEditingCardId(card.id);
    setEditCardParentId(card.parentAccountId || bankAccountsOnly[0]?.id || "");
    setEditLimit(String(fromCents(card.limitCents || 0)).replace(".", ","));
    setEditInvoice(String(fromCents(card.initialInvoiceCents || 0)).replace(".", ","));
    setEditClosing(card.closingDay || 5);
    setEditDue(card.dueDay || 12);
  };

  const saveEditCard = (cardId) => {
    const parentAcc = bankAccountsOnly.find((a) => a.id === editCardParentId);
    const parentBank = parentAcc ? detectBankPreset(parentAcc) : null;
    updateState(
      (prev) => ({
        ...prev,
        accounts: prev.accounts.map((c) =>
          c.id === cardId
            ? {
                ...c,
                parentAccountId: parentAcc ? parentAcc.id : c.parentAccountId,
                bankId: parentBank ? parentBank.id : c.bankId,
                name: parentAcc ? `Cartão ${parentAcc.name}` : c.name,
                limitCents: toCents(editLimit),
                initialInvoiceCents: toCents(editInvoice),
                initialInvoiceMonth: selectedMonth,
                closingDay: Number(editClosing) || 5,
                dueDay: Number(editDue) || 12,
              }
            : c
        ),
      }),
      "Editou dados do cartão de crédito"
    );
    setEditingCardId(null);
  };

  const deleteAcc = (acc) => {
    if (acc.type === "cash" || acc.isFixed) return;
    if (!confirm(`Excluir "${acc.name}"?`)) return;
    updateState(
      (prev) => ({ ...prev, accounts: prev.accounts.filter((a) => a.id !== acc.id) }),
      `Excluiu: ${acc.name}`
    );
  };

  // Garante que Carteira / Dinheiro sempre apareça como fixa nas carteiras e nunca nos cartões
  const cashWallet =
    (data.accounts || []).find((a) => a.type === "cash") || {
      id: "acc_cash",
      bankId: "cash",
      name: "Carteira / Dinheiro",
      type: "cash",
      isFixed: true,
      initialBalanceCents: 0,
    };
  const wallets = [
    cashWallet,
    ...(data.accounts || []).filter((a) => a.type !== "credit_card" && a.type !== "cash"),
  ];
  const cards = (data.accounts || []).filter((a) => a.type === "credit_card");

  const selectedCardObj = cards.find((c) => c.id === selectedCardId) || null;
  const selectedCardIndex = selectedCardObj
    ? cards.findIndex((c) => c.id === selectedCardObj.id)
    : 0;

  if (selectedCardObj) {
    return (
      <CreditCardDetailView
        card={selectedCardObj}
        cardIndex={selectedCardIndex}
        data={data}
        financials={financials}
        selectedMonth={selectedMonth}
        hideValues={hideValues}
        onBack={() => setSelectedCardId(null)}
        updateState={updateState}
        onToast={onToast}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#18181B] dark:text-[#ECECEF]">
          Contas, Carteira & Cartões
        </h1>
        <p className="text-xs sm:text-sm text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
          Carteira fixa para dinheiro em espécie, contas bancárias com logo e cartões vinculados às suas contas.
        </p>
      </div>

      <div className="space-y-6">
        {/* COLUNA 1: CARTEIRA FIXA + CONTAS BANCÁRIAS */}
        <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-6  space-y-4">
          <h3 className="font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
            <Wallet className="w-5 h-5 text-amber-700 dark:text-amber-500" />
            Carteira & Contas Bancárias
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {wallets.map((acc) => {
              const bal = financials.accountBalances[acc.id] || 0;
              const reported = bankBalances[acc.id];
              const diff = reported ? toCents(reported) - bal : null;
              const isEd = editingAccId === acc.id;
              const bank = detectBankPreset(acc);
              const isCash = acc.type === "cash";

              return (
                <div
                  key={acc.id}
                  style={{ borderLeftWidth: "4px", borderLeftColor: bank.primaryColor }}
                  className="p-4 rounded-[10px] bg-slate-50/90 dark:bg-zinc-950 border border-stone-200 dark:border-[#252A36] space-y-2.5 transition"
                >
                  {isEd ? (
                    <div className="space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {!isCash && (
                          <div>
                            <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                              Instituição / Banco
                            </label>
                            <select
                              value={editBankId}
                              onChange={(e) => {
                                setEditBankId(e.target.value);
                                const p = selectableBanks.find((x) => x.id === e.target.value);
                                if (p && p.id !== "other") setEditName(p.name);
                              }}
                              className="w-full bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 py-2"
                            >
                              {selectableBanks.map((b) => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        {!isCash && (
                          <div>
                            <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                              Apelido da Conta
                            </label>
                            <input
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 py-2"
                            />
                          </div>
                        )}
                        <div className={isCash ? "sm:col-span-2" : "sm:col-span-2"}>
                          <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                            Saldo Atual (R$)
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editInit}
                            onChange={(e) => setEditInit(e.target.value)}
                            placeholder="0,00"
                            className="w-full bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 py-2 font-bold"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button onClick={() => setEditingAccId(null)} className="px-3 py-1.5 rounded-[10px] bg-slate-200 dark:bg-zinc-800 font-semibold">Cancelar</button>
                        <button onClick={() => saveEditAcc(acc)} className="px-3.5 py-1.5 rounded-[10px] bg-[#18181B] dark:bg-[#ECECEF] text-[#FAFAF9] dark:text-[#111113] font-bold">Salvar</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex justify-between items-center gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <BankLogoBadge bank={bank} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-[#18181B] dark:text-[#ECECEF] truncate">{acc.name}</span>
                            {isCash && (
                              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                                Fixa
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-zinc-500">
                            Inicial: {formatBRL(acc.initialBalanceCents || 0, hideValues)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          style={{ color: bank.primaryColor }}
                          className="text-lg font-semibold tabular-nums"
                        >
                          {formatBRL(bal, hideValues)}
                        </span>
                        <button onClick={() => startEditAcc(acc)} className="p-1.5 text-zinc-500 hover:text-slate-800 dark:hover:text-white" title="Editar saldo inicial">
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {!isCash && (
                          <button onClick={() => deleteAcc(acc)} className="p-1.5 text-zinc-500 hover:text-rose-600" title="Excluir conta">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {!isCash && (
                    <>
                      <div className="pt-2 border-t border-stone-200 dark:border-[#252A36] flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#434B59] dark:text-[#B4BDCD]">Saldo real no banco:</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="0,00"
                            value={reported || ""}
                            onChange={(e) => setBankBalances({ ...bankBalances, [acc.id]: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleApplyRealBankBalance(acc);
                              }
                            }}
                            className="w-28 bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 py-1 text-right tabular-nums"
                          />
                          {reported && String(reported).trim() !== "" && (
                            <button
                              type="button"
                              onClick={() => handleApplyRealBankBalance(acc)}
                              className="px-2.5 py-1 rounded-[8px] bg-[#C6F432] hover:bg-[#B7E820] text-[#111606] font-bold transition shrink-0"
                            >
                              Atualizar
                            </button>
                          )}
                        </div>
                      </div>
                      {diff !== null && (
                        <div className={`text-xs font-semibold ${diff === 0 ? "text-emerald-600" : "text-amber-600"}`}>
                          {diff === 0 ? "✓ Saldo 100% conciliado!" : `Diferença: ${formatBRL(diff, hideValues)} • clique em Atualizar para ajustar`}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Formulário Adicionar Conta Bancária */}
          <form onSubmit={addBankAccount} className="pt-4 border-t border-slate-100 dark:border-zinc-800 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-[#18181B] dark:text-[#ECECEF]">
              <BankLogoBadge bank={selectedPreset} size="sm" />
              <span>Nova Conta Bancária</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Banco
                </label>
                <select
                  value={bankId}
                  onChange={(e) => handleBankSelect(e.target.value)}
                  className="w-full min-h-[42px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 font-semibold text-[#18181B] dark:text-[#ECECEF]"
                >
                  {selectableBanks.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Tipo de Conta
                </label>
                <select
                  value={accType}
                  onChange={(e) => setAccType(e.target.value)}
                  className="w-full min-h-[42px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
                >
                  <option value="checking">Conta Corrente</option>
                  <option value="savings">Poupança / Caixinha</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Nome de exibição
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Inter, Mercado Pago..."
                  className="w-full min-h-[42px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Saldo Inicial (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={initialInput}
                  onChange={(e) => setInitialInput(e.target.value)}
                  placeholder="0,00"
                  className="w-full min-h-[42px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
                />
              </div>
            </div>
            <button
              type="submit"
              style={{ backgroundColor: selectedPreset.primaryColor, color: selectedPreset.id === "bb" ? "#1D4ED8" : "#FFFFFF" }}
              className="w-full min-h-[42px] rounded-[10px] font-bold shadow-xs transition hover:opacity-90"
            >
              + Adicionar Conta {selectedPreset.name}
            </button>
          </form>
        </div>

        {/* SEÇÃO 2: CARTÕES DE CRÉDITO (SEPARADOS COM ESPAÇO, SEM BARRA DE ROLAGEM) */}
        <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[12px] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-amber-700 dark:text-amber-500" />
              Cartões de Crédito (Fatura, Fechamento & Limite)
            </h3>
            <span className="text-xs text-zinc-500">
              {cards.length} cartão(ões) cadastrado(s)
            </span>
          </div>

          {cards.length === 0 ? (
            <p className="text-xs text-zinc-500 py-3">
              Nenhum cartão cadastrado ainda. Escolha uma conta bancária abaixo para adicionar seu cartão.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {cards.map((card, i) => {
                const invMonth = financials.cardInvoiceMonth[card.id] || 0;
                const unpaid = financials.cardTotalUnpaid[card.id] || 0;
                const pct = card.limitCents > 0 ? Math.min(100, Math.round((unpaid / card.limitCents) * 100)) : 0;
                const isEd = editingCardId === card.id;
                const bank = detectBankPreset(card);

                return (
                  <div
                    key={card.id}
                    className="p-5 rounded-[14px] bg-stone-50/80 dark:bg-[#181C26] border border-stone-200/90 dark:border-[#252A36] flex flex-col gap-4"
                  >
                    {/* Cartão Físico Visual com espaço ao redor */}
                    <div className="flex justify-center">
                      <CreditCardVisual
                        card={card}
                        bank={bank}
                        index={i}
                        invoiceCents={invMonth}
                        hideValues={hideValues}
                        onClick={() => setSelectedCardId(card.id)}
                      />
                    </div>

                    {isEd ? (
                      <div className="space-y-3 text-xs pt-2 border-t border-stone-200 dark:border-[#252A36]">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                              Conta do Cartão
                            </label>
                            <select
                              value={editCardParentId}
                              onChange={(e) => setEditCardParentId(e.target.value)}
                              className="w-full bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 py-2 font-semibold"
                            >
                              {bankAccountsOnly.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                              Limite Total do Cartão (R$)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={editLimit}
                              onChange={(e) => setEditLimit(e.target.value)}
                              placeholder="4000,00"
                              className="w-full bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 py-2 font-bold"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                              Dia de Fechamento
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={31}
                              value={editClosing}
                              onChange={(e) => setEditClosing(e.target.value)}
                              placeholder="Ex: 5"
                              className="w-full bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 py-2"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                              Dia de Vencimento
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={31}
                              value={editDue}
                              onChange={(e) => setEditDue(e.target.value)}
                              placeholder="Ex: 12"
                              className="w-full bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 py-2"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                              Valor da Fatura Atual (R$) — {selectedMonth}
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={editInvoice}
                              onChange={(e) => setEditInvoice(e.target.value)}
                              placeholder="0,00"
                              className="w-full bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 py-2 font-bold"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingCardId(null)}
                            className="px-3 py-1.5 rounded-[10px] bg-slate-200 dark:bg-zinc-800 font-semibold"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => saveEditCard(card.id)}
                            className="px-3.5 py-1.5 rounded-[10px] bg-[#18181B] dark:bg-[#ECECEF] text-[#FAFAF9] dark:text-[#111113] font-bold"
                          >
                            Salvar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3 pt-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold text-sm text-[#18181B] dark:text-[#ECECEF] block truncate">
                              {card.name}
                            </span>
                            <span className="text-xs text-[#434B59] dark:text-[#B4BDCD]">
                              Fecha dia {card.closingDay} • Vence dia {card.dueDay}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setSelectedCardId(card.id)}
                              className="px-3 py-1.5 rounded-[8px] bg-[#18181B] dark:bg-[#C6F432] text-[#C6F432] dark:text-[#111606] text-xs font-bold hover:opacity-90 transition"
                            >
                              Abrir fatura
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditCard(card)}
                              className="p-1.5 rounded-[8px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:border-zinc-400"
                              title="Edição rápida"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteAcc(card)}
                              className="p-1.5 rounded-[8px] text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                              title="Excluir cartão"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div>
                          <div className="flex justify-between text-xs text-[#434B59] dark:text-[#B4BDCD] mb-1.5 tabular-nums">
                            <span>Usado: <strong>{formatBRL(unpaid, hideValues)}</strong></span>
                            <span>Disponível: <strong>{formatBRL(Math.max(0, (card.limitCents || 0) - unpaid), hideValues)}</strong></span>
                          </div>
                          <div className="w-full h-2 bg-stone-200 dark:bg-zinc-800 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: pct > 85 ? "#ef4444" : bank.primaryColor,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Formulário Novo Cartão (escolhe entre as contas bancárias cadastradas + labels explícitas) */}
          <form onSubmit={addCreditCard} className="pt-4 border-t border-slate-100 dark:border-zinc-800 space-y-3 text-xs">
            <div className="font-bold text-[#18181B] dark:text-[#ECECEF]">
              Novo Cartão de Crédito (vinculado a uma conta)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Escolha a Conta do Cartão
                </label>
                <select
                  value={selectedParentAccId || bankAccountsOnly[0]?.id || ""}
                  onChange={(e) => setSelectedParentAccId(e.target.value)}
                  className="w-full min-h-[42px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 font-semibold text-[#18181B] dark:text-[#ECECEF]"
                >
                  {bankAccountsOnly.length === 0 ? (
                    <option value="">Cadastre uma conta ao lado primeiro</option>
                  ) : (
                    bankAccountsOnly.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Limite Total do Cartão (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="Ex: 3000,00"
                  value={limitInput}
                  onChange={(e) => setLimitInput(e.target.value)}
                  className="w-full min-h-[42px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Dia de Fechamento da Fatura
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  required
                  placeholder="Ex: 5"
                  value={closingDay}
                  onChange={(e) => setClosingDay(e.target.value)}
                  className="w-full min-h-[42px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Dia de Vencimento da Fatura
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  required
                  placeholder="Ex: 12"
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                  className="w-full min-h-[42px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-xs font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Valor da Fatura Atual (opcional, R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Ex: 850,00 (deixe vazio se estiver zerada)"
                  value={invoiceInput}
                  onChange={(e) => setInvoiceInput(e.target.value)}
                  className="w-full min-h-[42px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[42px] rounded-[10px] bg-[#C6F432] hover:bg-[#B7E820] text-[#111606] font-bold shadow-xs transition"
            >
              + Adicionar Cartão de Crédito
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// CONFIGURAÇÕES: GOOGLE CALENDAR, CATEGORIAS, IMPORTAÇÃO OFX/CSV, BACKUP & PIN
// ============================================================================
export function SettingsView({
  data,
  user,
  updateState,
  onToast,
}) {
  const [newPin, setNewPin] = useState(data.settings?.pinCode || "");
  const [backupPwd, setBackupPwd] = useState("");
  const [newCatName, setNewCatName] = useState("");
  const [newCatType, setNewCatType] = useState("expense");
  const [newCatParentId, setNewCatParentId] = useState("");
  const [newCatColor, setNewCatColor] = useState("#b45309");
  const [deletingCat, setDeletingCat] = useState(null);
  const [reassignCatId, setReassignCatId] = useState("");

  // Importação OFX / CSV
  const [importedRows, setImportedRows] = useState([]);
  const [importTargetAcc, setImportTargetAcc] = useState(
    (data.accounts || []).find((a) => a.type !== "credit_card")?.id || ""
  );

  const handleBankUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseBankFile(String(reader.result), file.name);
      const checked = parsed.map((row) => {
        const isDuplicate = (data.transactions || []).some((existing) => {
          const sameAmt = existing.amountCents === row.amountCents;
          const diffDays = Math.abs(new Date(existing.date) - new Date(row.date)) / 86400000;
          return sameAmt && diffDays <= 2;
        });
        const upper = row.description.toUpperCase();
        const rule = (data.rules || []).find(
          (r) => r.keyword && upper.includes(r.keyword.toUpperCase())
        );
        return {
          ...row,
          isDuplicate,
          selected: !isDuplicate,
          categoryId:
            rule?.categoryId ||
            (row.type === "income" ? "cat_shows" : "cat_food"),
        };
      });
      setImportedRows(checked);
    };
    reader.readAsText(file);
  };

  const confirmImport = () => {
    const toAdd = importedRows
      .filter((r) => r.selected)
      .map((r, i) => ({
        id: uid(),
        type: r.type,
        description: r.description,
        amountCents: r.amountCents,
        date: r.date,
        accountId: importTargetAcc,
        categoryId: r.categoryId,
        paymentMethod: "Extrato",
        status: "confirmed",
        reconciled: true,
        notes: "Importado CSV/OFX",
        splits: [],
        createdAt: Date.now() + i,
      }));
    if (toAdd.length === 0) return;
    updateState(
      (prev) => ({ ...prev, transactions: [...toAdd, ...(prev.transactions || [])] }),
      `Importou ${toAdd.length} lançamentos via extrato`
    );
    setImportedRows([]);
    onToast?.(`${toAdd.length} lançamentos importados!`);
  };

  const handleAddCategory = (e) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    updateState(
      (prev) => ({
        ...prev,
        categories: [
          ...(prev.categories || []),
          {
            id: uid(),
            name: newCatName.trim(),
            type: newCatType,
            budgetCents: 0,
            color: newCatColor,
            icon: "Tag",
            parentId: newCatType === "expense" && newCatParentId ? newCatParentId : null,
          },
        ],
      }),
      `Criou categoria: ${newCatName.trim()}`
    );
    setNewCatName("");
  };

  const handleRequestDeleteCat = (cat) => {
    const inUse = (data.transactions || []).some(
      (t) => t.categoryId === cat.id || (t.splits || []).some((s) => s.categoryId === cat.id)
    );
    const sameTypeOthers = (data.categories || []).filter(
      (c) => c.type === cat.type && c.id !== cat.id
    );
    if (inUse) {
      if (sameTypeOthers.length === 0) {
        alert("Crie outra categoria do mesmo tipo antes de excluir esta (ela está em uso).");
        return;
      }
      setDeletingCat(cat);
      setReassignCatId(sameTypeOthers[0].id);
    } else {
      updateState(
        (prev) => ({ ...prev, categories: prev.categories.filter((c) => c.id !== cat.id) }),
        `Excluiu categoria: ${cat.name}`
      );
    }
  };

  const confirmDeleteWithReassign = () => {
    if (!deletingCat || !reassignCatId) return;
    updateState(
      (prev) => deleteCategoryWithReassign(prev, deletingCat.id, reassignCatId),
      `Excluiu categoria "${deletingCat.name}" e reatribuiu lançamentos`
    );
    setDeletingCat(null);
    onToast?.("Categoria excluída e lançamentos reatribuídos");
  };

  const handleExportJSON = async () => {
    const raw = JSON.stringify(data, null, 2);
    const finalContent = backupPwd ? await encryptBackupJSON(raw, backupPwd) : raw;
    const blob = new Blob([finalContent], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vaultfin-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const handleRestoreBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = String(reader.result);
        const parsed = JSON.parse(raw);
        let restored = parsed;
        if (parsed.encrypted) {
          const pwd = prompt("Backup criptografado. Digite a senha:");
          if (!pwd) return;
          restored = JSON.parse(await decryptBackupJSON(raw, pwd));
        }
        if (restored.accounts && restored.categories) {
          updateState(restored, "Restaurou backup JSON");
          onToast?.("Backup restaurado com sucesso!");
        }
      } catch {
        alert("Erro ao restaurar backup. Verifique o arquivo ou senha.");
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#18181B] dark:text-[#ECECEF]">
            Configurações & Integrações
          </h1>
          <p className="text-xs text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] mt-0.5">
            Categorias, importação bancária, aparência e segurança.
          </p>
        </div>
        {user?.email && (
          <span className="text-xs px-2.5 py-1 rounded-md bg-stone-100 dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
            Conta conectada: {user.email}
          </span>
        )}
      </div>

      {/* 2. CATEGORIAS (COM REATRIBUIÇÃO OBRIGATÓRIA AO EXCLUIR) */}
      <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-6  space-y-4">
        <h3 className="font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
          <Tag className="w-5 h-5 text-amber-700 dark:text-amber-500" />
          Categorias Personalizáveis
        </h3>

        <div className="flex flex-wrap gap-2">
          {(data.categories || []).map((c) => (
            <div
              key={c.id}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] text-xs"
            >
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.color }} />
              <span className="font-semibold text-[#18181B] dark:text-[#ECECEF]">{c.name}</span>
              <span className="text-xs text-zinc-500">({c.type === "income" ? "Rec" : "Desp"})</span>
              <button onClick={() => handleRequestDeleteCat(c)} className="text-zinc-500 hover:text-rose-600">
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
          <input type="text" placeholder="Nova categoria / subcategoria" value={newCatName} onChange={(e) => setNewCatName(e.target.value)} className="min-h-[44px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]" />
          <select value={newCatType} onChange={(e) => setNewCatType(e.target.value)} className="min-h-[44px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]">
            <option value="expense">Despesa</option>
            <option value="income">Receita</option>
          </select>
          <select
            value={newCatParentId}
            onChange={(e) => setNewCatParentId(e.target.value)}
            disabled={newCatType !== "expense"}
            className="min-h-[44px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
          >
            <option value="">Categoria Principal</option>
            {(data.categories || [])
              .filter((c) => c.type === "expense" && !c.parentId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  Sub de: {c.name}
                </option>
              ))}
          </select>
          <input type="color" value={newCatColor} onChange={(e) => setNewCatColor(e.target.value)} className="w-full min-h-[44px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-1" />
          <button type="submit" className="min-h-[44px] rounded-[10px] bg-[#18181B] dark:bg-[#ECECEF] text-[#FAFAF9] dark:text-[#111113] font-bold">
            + Criar
          </button>
        </form>
      </div>

      {/* 3. IMPORTAÇÃO CSV / OFX */}
      <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-6  space-y-4">
        <h3 className="font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5 text-amber-700 dark:text-amber-500" />
          Importar Extrato do Banco (CSV ou OFX)
        </h3>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <select value={importTargetAcc} onChange={(e) => setImportTargetAcc(e.target.value)} className="min-h-[44px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]">
            {(data.accounts || []).filter((a) => a.type !== "credit_card").map((a) => (
              <option key={a.id} value={a.id}>Conta destino: {a.name}</option>
            ))}
          </select>
          <label className="min-h-[44px] inline-flex items-center gap-2 bg-[#C6F432] hover:bg-[#B7E820] text-[#111606] font-bold px-4 rounded-[10px] cursor-pointer">
            <Upload className="w-4 h-4" />
            Selecionar .OFX ou .CSV
            <input type="file" accept=".ofx,.csv" onChange={handleBankUpload} className="hidden" />
          </label>
        </div>

        {importedRows.length > 0 && (
          <div className="space-y-3">
            <div className="max-h-56 overflow-y-auto border border-stone-200 dark:border-[#252A36] rounded-[10px] divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
              {importedRows.map((r, idx) => (
                <div key={idx} className="p-2.5 flex justify-between items-center bg-[#EEEDE8] dark:bg-[#1D212B]">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={r.selected}
                      onChange={(e) => {
                        const cp = [...importedRows];
                        cp[idx].selected = e.target.checked;
                        setImportedRows(cp);
                      }}
                    />
                    <span className="font-semibold text-[#18181B] dark:text-[#ECECEF]">{r.description}</span>
                    <span className="text-zinc-500">{r.date}</span>
                    {r.isDuplicate && <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">Duplicado</span>}
                  </label>
                  <span className={`font-bold tabular-nums ${r.type === "income" ? "text-emerald-600" : "text-rose-600"}`}>
                    {formatBRL(r.amountCents)}
                  </span>
                </div>
              ))}
            </div>
            <button onClick={confirmImport} className="px-4 py-2 rounded-[10px] bg-[#18181B] dark:bg-[#ECECEF] text-[#FAFAF9] dark:text-[#111113] text-xs font-bold">
              Confirmar Importação ({importedRows.filter((r) => r.selected).length})
            </button>
          </div>
        )}
      </div>

      {/* 4. APARÊNCIA, PIN, BACKUP CRIPTOGRAFADO & LIMPEZA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-6  space-y-4">
          <h3 className="font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
            <Lock className="w-5 h-5 text-amber-700 dark:text-amber-500" />
            Aparência & Bloqueio por PIN
          </h3>

          <div className="flex items-center justify-between p-3 rounded-[10px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] text-xs">
            <span className="font-semibold text-[#18181B] dark:text-[#ECECEF]">Tema do Aplicativo</span>
            <button
              onClick={() =>
                updateState((prev) => ({
                  ...prev,
                  settings: {
                    ...prev.settings,
                    theme: prev.settings?.theme === "dark" ? "light" : "dark",
                  },
                }))
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[#18181B] dark:bg-[#ECECEF] text-[#FAFAF9] dark:text-[#111113] font-bold"
            >
              {data.settings?.theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {data.settings?.theme === "dark" ? "Mudar para Claro" : "Mudar para Escuro"}
            </button>
          </div>

          <div className="flex gap-2 text-xs">
            <input
              type="password"
              inputMode="numeric"
              placeholder="Definir PIN (deixe vazio p/ remover)"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              className="flex-1 min-h-[44px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
            />
            <button
              onClick={() => {
                updateState(
                  (prev) => ({ ...prev, settings: { ...prev.settings, pinCode: newPin.trim() } }),
                  newPin.trim() ? "Ativou PIN" : "Removeu PIN"
                );
                onToast?.(newPin.trim() ? "PIN ativado!" : "PIN removido!");
              }}
              className="px-4 rounded-[10px] bg-slate-900 dark:bg-[#14171E] dark:bg-[#ECECEF] text-[#FAFAF9] dark:text-[#111113] font-bold"
            >
              Salvar PIN
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-6  space-y-4">
          <h3 className="font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-700 dark:text-amber-500" />
            Backup (JSON AES-256) & Reset
          </h3>

          <input
            type="password"
            placeholder="Senha opcional para criptografar backup"
            value={backupPwd}
            onChange={(e) => setBackupPwd(e.target.value)}
            className="w-full min-h-[44px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-xs text-[#18181B] dark:text-[#ECECEF]"
          />

          <div className="flex flex-wrap gap-2 text-xs">
            <button onClick={handleExportJSON} className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[10px] bg-[#18181B] dark:bg-[#ECECEF] text-[#FAFAF9] dark:text-[#111113] font-bold">
              <Download className="w-3.5 h-3.5" /> Backup JSON
            </button>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[10px] bg-slate-100 dark:bg-zinc-800 text-[#18181B] dark:text-[#ECECEF] font-bold cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Restaurar JSON
              <input type="file" accept=".json" onChange={handleRestoreBackup} className="hidden" />
            </label>
            <button
              onClick={() => {
                if (confirm("Zerar todos os dados e começar do zero?")) {
                  updateState(createInitialState(), "Zerou todos os dados");
                  onToast?.("Todos os dados foram zerados");
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[10px] bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 font-bold"
            >
              Zerar tudo
            </button>
          </div>
        </div>
      </div>

      {/* Modal Reatribuição de Categoria */}
      {deletingCat && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              Categoria em uso: "{deletingCat.name}"
            </h3>
            <p className="text-xs text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
              Para excluir esta categoria sem perder histórico, escolha para qual categoria os lançamentos existentes serão movidos:
            </p>
            <select
              value={reassignCatId}
              onChange={(e) => setReassignCatId(e.target.value)}
              className="w-full min-h-[44px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-xs text-[#18181B] dark:text-[#ECECEF]"
            >
              {(data.categories || [])
                .filter((c) => c.type === deletingCat.type && c.id !== deletingCat.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeletingCat(null)} className="px-4 py-2 rounded-[10px] bg-slate-100 dark:bg-zinc-800 text-xs font-semibold">Cancelar</button>
              <button onClick={confirmDeleteWithReassign} className="px-4 py-2 rounded-[10px] bg-rose-600 text-white text-xs font-bold">Mover e Excluir</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
