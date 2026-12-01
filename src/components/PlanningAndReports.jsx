import React, { useState, useMemo } from "react";
import {
  Target,
  Calendar as CalendarIcon,
  BarChart3,
  Plus,
  Trash2,
  Calculator,
  Download,
  Printer,
  AlertTriangle,
  Sparkles,
  TrendingUp,
  TrendingDown,
  Repeat,
  CheckCircle2,
  Circle,
  Receipt,
  Utensils,
  Home,
  Car,
  Fuel,
  Guitar,
  Music,
  Tv,
  HeartPulse,
  ShoppingBag,
  Coffee,
  Gamepad2,
  GraduationCap,
  Plane,
  Smartphone,
  Shirt,
  Zap,
  Wifi,
  Dumbbell,
  Gift,
  CreditCard,
  Wallet,
  Wrench,
  Tag,
} from "lucide-react";

const BUDGET_ICON_OPTIONS = [
  { id: "Utensils", label: "Alimentação", Icon: Utensils },
  { id: "Home", label: "Moradia", Icon: Home },
  { id: "Car", label: "Transporte", Icon: Car },
  { id: "Fuel", label: "Combustível", Icon: Fuel },
  { id: "Guitar", label: "Música", Icon: Guitar },
  { id: "Music", label: "Shows", Icon: Music },
  { id: "Tv", label: "Streaming", Icon: Tv },
  { id: "HeartPulse", label: "Saúde", Icon: HeartPulse },
  { id: "Dumbbell", label: "Academia", Icon: Dumbbell },
  { id: "ShoppingBag", label: "Compras", Icon: ShoppingBag },
  { id: "Coffee", label: "Lanches", Icon: Coffee },
  { id: "Gamepad2", label: "Jogos", Icon: Gamepad2 },
  { id: "GraduationCap", label: "Estudos", Icon: GraduationCap },
  { id: "Plane", label: "Viagem", Icon: Plane },
  { id: "Smartphone", label: "Celular", Icon: Smartphone },
  { id: "Wifi", label: "Internet", Icon: Wifi },
  { id: "Zap", label: "Energia", Icon: Zap },
  { id: "Shirt", label: "Roupas", Icon: Shirt },
  { id: "Wrench", label: "Manutenção", Icon: Wrench },
  { id: "Gift", label: "Presentes", Icon: Gift },
  { id: "CreditCard", label: "Cartão", Icon: CreditCard },
  { id: "Wallet", label: "Geral", Icon: Wallet },
  { id: "Tag", label: "Outro", Icon: Tag },
];

const BUDGET_COLOR_OPTIONS = [
  "#059669",
  "#d97706",
  "#ea580c",
  "#be123c",
  "#0284c7",
  "#7c3aed",
  "#0d9488",
  "#475569",
];

function BudgetCategoryIcon({ iconName, className = "w-4 h-4" }) {
  const found = BUDGET_ICON_OPTIONS.find((item) => item.id === iconName);
  const IconComp = found ? found.Icon : Tag;
  return <IconComp className={className} strokeWidth={1.75} />;
}
import { formatBRL, toCents, fromCents } from "../domain/money";
import { formatMonthLabel, getMonthKey, formatDateBR, getTodayISO, uid } from "../domain/dates";
import { generateSeriesTransactions } from "../domain/financeEngine";

// ============================================================================
// ORÇAMENTOS, METAS & SIMULADOR "E SE"
// ============================================================================
export function PlanningAndGoalsView({
  data,
  financials,
  selectedMonth,
  hideValues,
  updateState,
}) {
  const todayISO = getTodayISO();
  const expenseCategories = useMemo(
    () => (data.categories || []).filter((c) => c.type === "expense"),
    [data.categories]
  );
  const accounts = data.accounts || [];
  const bankAndCashAccounts = useMemo(
    () => accounts.filter((a) => a.type !== "credit_card"),
    [accounts]
  );
  const creditCardAccounts = useMemo(
    () => accounts.filter((a) => a.type === "credit_card"),
    [accounts]
  );
  const accMap = useMemo(
    () => Object.fromEntries(accounts.map((a) => [a.id, a])),
    [accounts]
  );
  const defaultAccountId =
    bankAndCashAccounts[0]?.id || accounts[0]?.id || "";
  const defaultExpenseCatId = expenseCategories[0]?.id || "";

  // Formulário de Despesas (Fixas & Variáveis)
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [expenseTab, setExpenseTab] = useState("fixed"); // fixed | variable | all
  const [expKind, setExpKind] = useState("fixed"); // fixed | variable
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expDay, setExpDay] = useState(todayISO.slice(8, 10));
  const [expDate, setExpDate] = useState(
    todayISO.startsWith(selectedMonth) ? todayISO : `${selectedMonth}-01`
  );
  const [expCategoryId, setExpCategoryId] = useState(defaultExpenseCatId);
  const [expAccountId, setExpAccountId] = useState(defaultAccountId);
  const [expStatus, setExpStatus] = useState("pending"); // confirmed | pending
  const [expRepeatMonthly, setExpRepeatMonthly] = useState(true);

  // Nova meta
  const [goalName, setGoalName] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalCurrent, setGoalCurrent] = useState("");
  const [goalDeadline, setGoalDeadline] = useState("");

  // Formulário manual para adicionar categoria ao Orçamento Mensal (limite opcional)
  const [showAddBudgetForm, setShowAddBudgetForm] = useState(false);
  const [budgetCatName, setBudgetCatName] = useState("");
  const [budgetCatLimit, setBudgetCatLimit] = useState("");
  const [budgetCatIcon, setBudgetCatIcon] = useState("Utensils");
  const [budgetCatColor, setBudgetCatColor] = useState("#059669");

  const monthExpenses = useMemo(() => {
    const list = (data.transactions || []).filter(
      (tx) =>
        tx.type === "expense" &&
        tx.status !== "cancelled" &&
        getMonthKey(tx.date) === selectedMonth
    );
    const fixed = [];
    const variable = [];
    list.forEach((tx) => {
      const isFixed =
        tx.expenseKind === "fixed" ||
        (tx.recurrence && tx.recurrence !== "none");
      if (isFixed) fixed.push(tx);
      else variable.push(tx);
    });
    fixed.sort((a, b) => a.date.localeCompare(b.date));
    variable.sort((a, b) => b.date.localeCompare(a.date));
    const fixedTotalCents = fixed.reduce((s, t) => s + (Number(t.amountCents) || 0), 0);
    const variableTotalCents = variable.reduce((s, t) => s + (Number(t.amountCents) || 0), 0);
    return {
      fixed,
      variable,
      fixedTotalCents,
      variableTotalCents,
      totalCents: fixedTotalCents + variableTotalCents,
    };
  }, [data.transactions, selectedMonth]);

  const catMap = useMemo(
    () => Object.fromEntries((data.categories || []).map((c) => [c.id, c])),
    [data.categories]
  );

  const openExpenseForm = (kind) => {
    setExpKind(kind);
    setExpStatus(kind === "fixed" ? "pending" : "confirmed");
    setExpDate(todayISO.startsWith(selectedMonth) ? todayISO : `${selectedMonth}-01`);
    setExpCategoryId((prev) => prev || defaultExpenseCatId);
    setExpAccountId((prev) => prev || defaultAccountId);
    setShowExpenseForm(true);
  };

  const handleAddExpense = (e) => {
    e.preventDefault();
    const cleanDesc = expDesc.trim();
    const amountCents = toCents(expAmount);
    if (!cleanDesc || amountCents <= 0) return;

    let finalDate = expDate;
    if (expKind === "fixed") {
      const [y, m] = selectedMonth.split("-").map(Number);
      const maxDay = new Date(y, m, 0).getDate();
      const safeDay = Math.max(1, Math.min(maxDay, Number(expDay) || 1));
      finalDate = `${selectedMonth}-${String(safeDay).padStart(2, "0")}`;
    }

    const chosenAccId = expAccountId || defaultAccountId || null;
    const isLinkedToCard = accMap[chosenAccId]?.type === "credit_card";

    const baseTx = {
      type: "expense",
      expenseKind: expKind,
      description: cleanDesc,
      amountCents,
      date: finalDate,
      accountId: chosenAccId,
      categoryId: expCategoryId || defaultExpenseCatId || null,
      paymentMethod: isLinkedToCard ? "Crédito" : "Pix",
      status: expStatus,
      reconciled: false,
      notes: "",
      splits: [],
    };

    const generated =
      expKind === "fixed" && expRepeatMonthly
        ? generateSeriesTransactions(baseTx, {
            recurrence: "monthly",
            recurrenceCount: 12,
          })
        : generateSeriesTransactions(baseTx, { recurrence: "none" });

    updateState(
      (prev) => ({
        ...prev,
        transactions: [...generated, ...(prev.transactions || [])],
      }),
      `Adicionou despesa ${expKind === "fixed" ? "fixa" : "variável"}: ${cleanDesc} (${formatBRL(amountCents)})`
    );

    setExpDesc("");
    setExpAmount("");
    setShowExpenseForm(false);
  };

  const toggleExpensePaid = (tx) => {
    const nextStatus = tx.status === "confirmed" ? "pending" : "confirmed";
    updateState((prev) => ({
      ...prev,
      transactions: (prev.transactions || []).map((t) =>
        t.id === tx.id ? { ...t, status: nextStatus } : t
      ),
    }));
  };

  const updateExpenseAccount = (tx, newAccountId) => {
    const targetAcc = accMap[newAccountId];
    const isCard = targetAcc?.type === "credit_card";
    updateState((prev) => ({
      ...prev,
      transactions: (prev.transactions || []).map((t) => {
        if (tx.seriesId && t.seriesId === tx.seriesId && t.date >= tx.date) {
          return {
            ...t,
            accountId: newAccountId,
            paymentMethod: isCard ? "Crédito" : t.paymentMethod === "Crédito" ? "Pix" : t.paymentMethod,
          };
        }
        if (t.id === tx.id) {
          return {
            ...t,
            accountId: newAccountId,
            paymentMethod: isCard ? "Crédito" : t.paymentMethod === "Crédito" ? "Pix" : t.paymentMethod,
          };
        }
        return t;
      }),
    }));
  };

  const deleteExpense = (tx) => {
    if (tx.seriesId) {
      const removeSeries = confirm(
        `Excluir "${tx.description}" apenas deste mês (Cancelar) ou remover esta e as próximas parcelas/recorrências (OK)?`
      );
      if (removeSeries) {
        updateState(
          (prev) => ({
            ...prev,
            transactions: (prev.transactions || []).filter(
              (t) => !(t.seriesId === tx.seriesId && t.date >= tx.date)
            ),
          }),
          `Removeu recorrência: ${tx.description}`
        );
        return;
      }
    }
    updateState(
      (prev) => ({
        ...prev,
        transactions: (prev.transactions || []).filter((t) => t.id !== tx.id),
      }),
      `Excluiu despesa: ${tx.description}`
    );
  };

  const updateBudget = (catId, inputVal) => {
    const cents = toCents(inputVal);
    updateState((prev) => ({
      ...prev,
      categories: prev.categories.map((c) =>
        c.id === catId ? { ...c, budgetCents: cents, inBudget: true } : c
      ),
    }));
  };

  const handleAddBudgetCategory = (e) => {
    e.preventDefault();
    const cleanName = budgetCatName.trim();
    const limitCents = toCents(budgetCatLimit);
    if (!cleanName) return;

    updateState(
      (prev) => {
        const existing = (prev.categories || []).find(
          (c) => c.type === "expense" && c.name.trim().toLowerCase() === cleanName.toLowerCase()
        );
        if (existing) {
          return {
            ...prev,
            categories: prev.categories.map((c) =>
              c.id === existing.id
                ? {
                    ...c,
                    budgetCents: limitCents,
                    inBudget: true,
                    icon: budgetCatIcon,
                    color: budgetCatColor,
                  }
                : c
            ),
          };
        }
        return {
          ...prev,
          categories: [
            ...(prev.categories || []),
            {
              id: uid(),
              name: cleanName,
              type: "expense",
              budgetCents: limitCents,
              inBudget: true,
              color: budgetCatColor,
              icon: budgetCatIcon,
              parentId: null,
            },
          ],
        };
      },
      limitCents > 0
        ? `Adicionou categoria ao orçamento: ${cleanName} (${formatBRL(limitCents)})`
        : `Adicionou categoria ao orçamento: ${cleanName}`
    );

    setBudgetCatName("");
    setBudgetCatLimit("");
    setShowAddBudgetForm(false);
  };

  const removeFromBudget = (catId) => {
    updateState(
      (prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === catId ? { ...c, budgetCents: 0, inBudget: false } : c
        ),
      }),
      "Removeu categoria do orçamento mensal"
    );
  };

  const clearAllBudgets = () => {
    if (!confirm("Remover todas as categorias do seu orçamento mensal?")) return;
    updateState(
      (prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.type === "expense" ? { ...c, budgetCents: 0, inBudget: false } : c
        ),
      }),
      "Limpou todo o orçamento mensal"
    );
  };

  const addGoal = (e) => {
    e.preventDefault();
    if (!goalName.trim()) return;
    updateState(
      (prev) => ({
        ...prev,
        goals: [
          ...(prev.goals || []),
          {
            id: uid(),
            name: goalName.trim(),
            targetCents: toCents(goalTarget),
            currentCents: toCents(goalCurrent),
            deadline: goalDeadline,
          },
        ],
      }),
      `Criou meta: ${goalName.trim()}`
    );
    setGoalName("");
    setGoalTarget("");
    setGoalCurrent("");
    setGoalDeadline("");
  };

  const updateGoalCurrent = (goalId, newVal) => {
    updateState((prev) => ({
      ...prev,
      goals: (prev.goals || []).map((g) =>
        g.id === goalId ? { ...g, currentCents: toCents(newVal) } : g
      ),
    }));
  };

  const deleteGoal = (goalId) => {
    updateState((prev) => ({
      ...prev,
      goals: (prev.goals || []).filter((g) => g.id !== goalId),
    }));
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#18181B] dark:text-[#ECECEF]">
          Planejamento & Despesas
        </h1>
        <p className="text-xs text-zinc-600 dark:text-[#909BAE] mt-0.5">
          {formatMonthLabel(selectedMonth)} • Organize suas despesas fixas e variáveis, categorias do orçamento e metas.
        </p>
      </div>

      {/* DESPESAS DO MÊS (MINIMALISTA, COMPACTO & COM CORES POR CATEGORIA) */}
      <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[12px] p-5 space-y-4">
        {/* Cabeçalho + Ações */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
              <Receipt className="w-4 h-4 text-amber-700 dark:text-amber-500" strokeWidth={1.75} />
              Despesas — {formatMonthLabel(selectedMonth)}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openExpenseForm("fixed")}
              className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Fixa
            </button>
            <button
              type="button"
              onClick={() => openExpenseForm("variable")}
              className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Variável
            </button>
          </div>
        </div>

        {/* Faixa Editorial Compacta de Totais + Abas Segmentadas */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-200/80 dark:border-[#252A36]">
          <div className="inline-flex items-center gap-1 p-1 rounded-[10px] bg-stone-100 dark:bg-[#1B202C]">
            {[
              { id: "fixed", label: "Fixas", count: monthExpenses.fixed.length },
              { id: "variable", label: "Variáveis", count: monthExpenses.variable.length },
              { id: "all", label: "Todas", count: monthExpenses.fixed.length + monthExpenses.variable.length },
            ].map((tab) => {
              const active = expenseTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setExpenseTab(tab.id)}
                  className={`px-3 py-1.5 rounded-[8px] text-xs font-semibold transition flex items-center gap-1.5 ${
                    active
                      ? "bg-[#18181B] text-[#C6F432] dark:bg-[#C6F432] dark:text-[#111606] shadow-xs"
                      : "text-zinc-600 dark:text-zinc-300 hover:text-[#18181B] dark:hover:text-white"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full tabular-nums ${
                      active
                        ? "bg-white/15 dark:bg-black/15"
                        : "bg-stone-200/80 dark:bg-white/10 text-zinc-500 dark:text-zinc-400"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
            <div>
              <span className="text-zinc-500 mr-1.5">Fixas</span>
              <strong className="text-[#18181B] dark:text-[#ECECEF]">
                {formatBRL(monthExpenses.fixedTotalCents, hideValues)}
              </strong>
            </div>
            <span className="text-stone-300 dark:text-zinc-700">•</span>
            <div>
              <span className="text-zinc-500 mr-1.5">Variáveis</span>
              <strong className="text-[#18181B] dark:text-[#ECECEF]">
                {formatBRL(monthExpenses.variableTotalCents, hideValues)}
              </strong>
            </div>
            <span className="text-stone-300 dark:text-zinc-700">•</span>
            <div>
              <span className="text-zinc-500 mr-1.5">Total</span>
              <strong className="text-rose-700 dark:text-rose-400 font-bold">
                {formatBRL(monthExpenses.totalCents, hideValues)}
              </strong>
            </div>
          </div>
        </div>

        {/* Formulário para Adicionar Despesa Fixa ou Variável */}
        {showExpenseForm && (
          <form
            onSubmit={handleAddExpense}
            className="p-4 rounded-[10px] bg-stone-50 dark:bg-[#1B202C] border border-stone-200 dark:border-[#252A36] space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-[10px] bg-white dark:bg-[#14171E] p-1 border border-stone-200 dark:border-[#252A36]">
                <button
                  type="button"
                  onClick={() => {
                    setExpKind("fixed");
                    setExpStatus("pending");
                  }}
                  className={`px-3 py-1 rounded-[8px] font-semibold transition ${
                    expKind === "fixed"
                      ? "bg-[#18181B] text-[#C6F432]"
                      : "text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  Despesa Fixa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExpKind("variable");
                    setExpStatus("confirmed");
                  }}
                  className={`px-3 py-1 rounded-[8px] font-semibold transition ${
                    expKind === "variable"
                      ? "bg-[#18181B] text-[#C6F432]"
                      : "text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  Despesa Variável
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowExpenseForm(false)}
                className="text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 font-semibold"
              >
                Fechar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
              <div className="sm:col-span-2">
                <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Descrição
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    expKind === "fixed"
                      ? "Ex: Academia, Internet, Celular..."
                      : "Ex: Mercado, Gasolina, Lanche..."
                  }
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  className="w-full min-h-[38px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
                />
              </div>

              <div>
                <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Valor (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="0,00"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  className="w-full min-h-[38px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 font-bold tabular-nums text-[#18181B] dark:text-[#ECECEF]"
                />
              </div>

              {expKind === "fixed" ? (
                <div>
                  <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                    Dia do venc.
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    required
                    value={expDay}
                    onChange={(e) => setExpDay(e.target.value)}
                    className="w-full min-h-[38px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 tabular-nums text-[#18181B] dark:text-[#ECECEF]"
                  />
                </div>
              ) : (
                <div>
                  <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                    Data
                  </label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full min-h-[38px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 tabular-nums text-[#18181B] dark:text-[#ECECEF]"
                  />
                </div>
              )}

              <div>
                <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Categoria
                </label>
                <select
                  value={expCategoryId}
                  onChange={(e) => setExpCategoryId(e.target.value)}
                  className="w-full min-h-[38px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 text-[#18181B] dark:text-[#ECECEF]"
                >
                  {expenseCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                  Conta ou Cartão
                </label>
                <select
                  value={expAccountId}
                  onChange={(e) => setExpAccountId(e.target.value)}
                  className="w-full min-h-[38px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 text-[#18181B] dark:text-[#ECECEF]"
                >
                  <optgroup label="Contas (desconta do saldo ao pagar)">
                    {bankAndCashAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </optgroup>
                  {creditCardAccounts.length > 0 && (
                    <optgroup label="Cartões de Crédito (não desconta do saldo)">
                      {creditCardAccounts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4">
                {expKind === "fixed" && (
                  <label className="inline-flex items-center gap-2 text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={expRepeatMonthly}
                      onChange={(e) => setExpRepeatMonthly(e.target.checked)}
                    />
                    Repetir todos os meses (12 meses)
                  </label>
                )}

                <label className="inline-flex items-center gap-2 text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={expStatus === "confirmed"}
                    onChange={(e) =>
                      setExpStatus(e.target.checked ? "confirmed" : "pending")
                    }
                  />
                  Já está pago
                </label>

                {accMap[expAccountId]?.type === "credit_card" && (
                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    • Vinculada ao cartão: não desconta do saldo da conta
                  </span>
                )}
              </div>

              <button type="submit" className="btn-primary px-4 py-1.5 text-xs font-bold">
                Salvar despesa
              </button>
            </div>
          </form>
        )}

        {/* Grade Compacta Multi-colunas com Cor por Categoria */}
        {(() => {
          const displayedExpenses =
            expenseTab === "fixed"
              ? monthExpenses.fixed
              : expenseTab === "variable"
              ? monthExpenses.variable
              : [...monthExpenses.fixed, ...monthExpenses.variable].sort((a, b) =>
                  a.date.localeCompare(b.date)
                );

          if (displayedExpenses.length === 0) {
            return (
              <div className="py-6 text-center text-xs text-zinc-500">
                Nenhuma despesa {expenseTab === "fixed" ? "fixa" : expenseTab === "variable" ? "variável" : ""} em{" "}
                {formatMonthLabel(selectedMonth)}.
              </div>
            );
          }

          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {displayedExpenses.map((tx) => {
                const cat = catMap[tx.categoryId];
                const catColor = cat?.color || "#64748B";
                const isPaid = tx.status === "confirmed";
                const isFixed =
                  tx.expenseKind === "fixed" ||
                  (tx.recurrence && tx.recurrence !== "none");

                return (
                  <div
                    key={tx.id}
                    style={{ borderLeftWidth: "3px", borderLeftColor: catColor }}
                    className={`group rounded-[10px] border border-stone-200/90 dark:border-[#262D3D] px-3 py-2.5 flex flex-col justify-between gap-2 transition hover:border-stone-300 dark:hover:border-[#364055] ${
                      isPaid
                        ? "bg-stone-50/70 dark:bg-[#191E2A]/70 opacity-80"
                        : "bg-white dark:bg-[#1E2433]"
                    }`}
                  >
                    {/* Linha superior: Check + Nome + Valor */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => toggleExpensePaid(tx)}
                          title={isPaid ? "Marcar como pendente" : "Marcar como pago"}
                          className="shrink-0 text-zinc-400 hover:text-emerald-600 transition"
                        >
                          {isPaid ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Circle className="w-4 h-4" />
                          )}
                        </button>
                        <span
                          className={`text-xs font-semibold truncate ${
                            isPaid
                              ? "text-zinc-500 line-through"
                              : "text-[#18181B] dark:text-[#ECECEF]"
                          }`}
                          title={tx.description}
                        >
                          {tx.description}
                        </span>
                      </div>

                      <span className="text-xs font-bold tabular-nums text-[#18181B] dark:text-[#ECECEF] shrink-0">
                        {formatBRL(tx.amountCents, hideValues)}
                      </span>
                    </div>

                    {/* Linha inferior: Dia + Categoria + Cartão vinculado + Excluir */}
                    <div className="flex items-center justify-between gap-1.5 pl-6">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="text-[11px] text-zinc-500 tabular-nums shrink-0">
                          {isFixed ? `Dia ${tx.date.slice(8, 10)}` : formatDateBR(tx.date).slice(0, 5)}
                        </span>
                        {cat && (
                          <span
                            style={{
                              backgroundColor: `${catColor}1A`,
                              color: catColor,
                            }}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold truncate max-w-[115px]"
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: catColor }}
                            />
                            <span className="truncate">{cat.name}</span>
                          </span>
                        )}
                        {accMap[tx.accountId]?.type === "credit_card" && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-[#262E40] text-zinc-700 dark:text-zinc-200 text-[10px] font-semibold truncate max-w-[110px]"
                            title="Vinculada ao cartão de crédito (não desconta do saldo)"
                          >
                            <CreditCard className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{accMap[tx.accountId].name}</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {creditCardAccounts.length > 0 && (
                          <select
                            value={tx.accountId || ""}
                            onChange={(e) => updateExpenseAccount(tx, e.target.value)}
                            title="Vincular conta ou cartão de crédito"
                            className="opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 bg-stone-100 dark:bg-[#262E40] text-[10px] font-medium text-zinc-600 dark:text-zinc-300 rounded px-1.5 py-0.5 max-w-[92px] truncate transition cursor-pointer"
                          >
                            {bankAndCashAccounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                            {creditCardAccounts.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteExpense(tx)}
                          title="Excluir despesa"
                          className="p-1 rounded text-zinc-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:text-rose-600 transition shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>

      {/* ORÇAMENTO MENSAL — CATEGORIAS COM LIMITE OPCIONAL */}
      <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-6 space-y-5">
        {(() => {
          const budgetedCats = (data.categories || []).filter(
            (c) => c.type === "expense" && (c.inBudget || (c.budgetCents || 0) > 0)
          );
          const totalBudgetCents = budgetedCats.reduce((sum, c) => sum + (c.budgetCents || 0), 0);
          const totalSpentBudgetedCents = budgetedCats.reduce(
            (sum, c) => sum + (financials.categorySpentMonth[c.id] || 0),
            0
          );
          const leftToSpendCents = Math.max(0, totalBudgetCents - totalSpentBudgetedCents);

          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
                    <Target className="w-5 h-5 text-amber-700 dark:text-amber-500" />
                    Categorias do Orçamento ({formatMonthLabel(selectedMonth)})
                  </h3>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Escolha as categorias que quer acompanhar com ícone e cor. Definir limite mensal é totalmente opcional.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {budgetedCats.length > 0 && (
                    <button
                      type="button"
                      onClick={clearAllBudgets}
                      className="px-3 py-2 rounded-[10px] border border-stone-200 dark:border-[#252A36] text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-rose-600 hover:border-rose-300 transition"
                    >
                      Limpar tudo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAddBudgetForm((v) => !v)}
                    className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar categoria
                  </button>
                </div>
              </div>

              {/* Formulário Manual de Categoria + Seletor de Ícones e Cores (Limite Opcional) */}
              {showAddBudgetForm && (
                <form
                  onSubmit={handleAddBudgetCategory}
                  className="p-4 rounded-[10px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] space-y-4 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                        Nome da categoria
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: Saúde, Mercado, Gasolina, Academia..."
                        value={budgetCatName}
                        onChange={(e) => setBudgetCatName(e.target.value)}
                        className="w-full min-h-[40px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1">
                        Limite mensal (opcional, R$)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="Deixe vazio se não quiser limite"
                        value={budgetCatLimit}
                        onChange={(e) => setBudgetCatLimit(e.target.value)}
                        className="w-full min-h-[40px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 font-bold text-[#18181B] dark:text-[#ECECEF]"
                      />
                    </div>
                  </div>

                  {/* Seletor de Ícones */}
                  <div>
                    <label className="font-semibold text-[#434B59] dark:text-[#B4BDCD] block mb-1.5">
                      Escolha um ícone
                    </label>
                    <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                      {BUDGET_ICON_OPTIONS.map(({ id, label, Icon }) => {
                        const selected = budgetCatIcon === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            title={label}
                            onClick={() => setBudgetCatIcon(id)}
                            style={
                              selected
                                ? { backgroundColor: budgetCatColor, color: "#ffffff", borderColor: budgetCatColor }
                                : undefined
                            }
                            className={`h-9 rounded-[10px] border flex items-center justify-center transition ${
                              selected
                                ? "shadow-xs"
                                : "bg-white dark:bg-[#14171E] border-stone-200 dark:border-[#252A36] text-zinc-600 dark:text-zinc-300 hover:border-zinc-400"
                            }`}
                          >
                            <Icon className="w-4 h-4" strokeWidth={1.75} />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Seletor de Cores + Salvar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#434B59] dark:text-[#B4BDCD]">Cor:</span>
                      <div className="flex items-center gap-1.5">
                        {BUDGET_COLOR_OPTIONS.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => setBudgetCatColor(hex)}
                            style={{ backgroundColor: hex }}
                            className={`w-6 h-6 rounded-full transition ${
                              budgetCatColor === hex
                                ? "ring-2 ring-offset-2 ring-zinc-900 dark:ring-white dark:ring-offset-[#1D212B]"
                                : "opacity-80 hover:opacity-100"
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddBudgetForm(false)}
                        className="px-3 py-2 rounded-[10px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] font-semibold text-zinc-600 dark:text-zinc-300"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="btn-primary px-4 py-2 text-xs font-bold"
                      >
                        Salvar categoria
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {budgetedCats.length === 0 ? (
                <div className="p-8 rounded-[10px] bg-[#EEEDE8]/70 dark:bg-[#1D212B]/60 border border-stone-200 dark:border-[#252A36] text-center space-y-2">
                  <Target className="w-6 h-6 text-zinc-400 mx-auto" strokeWidth={1.5} />
                  <p className="text-sm font-semibold text-[#18181B] dark:text-[#ECECEF]">
                    Nenhuma categoria adicionada ainda
                  </p>
                  <p className="text-xs text-zinc-500 max-w-md mx-auto">
                    Clique em <strong>+ Adicionar categoria</strong> para criar as categorias que você quer acompanhar (com ou sem limite mensal).
                  </p>
                </div>
              ) : (
                <>
                  {/* Card Consolidado */}
                  <div className="p-5 rounded-[10px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] space-y-4">
                    <div className="text-center">
                      <span className="text-xs text-zinc-600 dark:text-[#909BAE] block">
                        Gasto nas categorias acompanhadas
                      </span>
                      <div className="text-3xl font-semibold tabular-nums text-[#18181B] dark:text-[#ECECEF] mt-0.5">
                        {formatBRL(totalSpentBudgetedCents, hideValues)}
                      </div>
                    </div>

                    {totalBudgetCents > 0 && (
                      <>
                        <div className="grid grid-cols-2 gap-4 pt-2">
                          <div>
                            <span className="text-xs text-zinc-600 dark:text-[#909BAE] block">
                              Falta para gastar
                            </span>
                            <span className="text-lg font-semibold tabular-nums text-[#18181B] dark:text-[#ECECEF]">
                              {formatBRL(leftToSpendCents, hideValues)}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-xs text-zinc-600 dark:text-[#909BAE] block">
                              Limite total definido
                            </span>
                            <span className="text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                              {formatBRL(totalBudgetCents, hideValues)}
                            </span>
                          </div>
                        </div>

                        <div className="w-full h-3 bg-slate-200 dark:bg-zinc-800 rounded-full overflow-hidden flex gap-0.5">
                          {budgetedCats.map((cat) => {
                            const spent = financials.categorySpentMonth[cat.id] || 0;
                            const widthPct = totalBudgetCents > 0 ? Math.min(100, (spent / totalBudgetCents) * 100) : 0;
                            if (widthPct <= 0) return null;
                            return (
                              <div
                                key={cat.id}
                                title={`${cat.name}: ${formatBRL(spent, hideValues)}`}
                                style={{
                                  width: `${widthPct}%`,
                                  backgroundColor: cat.color || "#059669",
                                }}
                                className="h-full first:rounded-l-full last:rounded-r-full transition-all"
                              />
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Cards das categorias adicionadas manualmente */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {budgetedCats.map((item) => {
                      const spent = financials.categorySpentMonth[item.id] || 0;
                      const limit = item.budgetCents || 0;
                      const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
                      const is100 = limit > 0 && spent >= limit;
                      const is80 = limit > 0 && !is100 && pct >= 80;

                      return (
                        <div
                          key={item.id}
                          className="p-4 rounded-[10px] bg-slate-50/90 dark:bg-zinc-950 border border-stone-200 dark:border-[#252A36] space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                style={{
                                  backgroundColor: `${item.color || "#059669"}20`,
                                  color: item.color || "#059669",
                                }}
                                className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0"
                              >
                                <BudgetCategoryIcon iconName={item.icon} className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <span className="font-bold text-sm text-[#18181B] dark:text-[#ECECEF] block truncate">
                                  {item.name}
                                </span>
                                <span className="text-xs text-[#434B59] dark:text-[#B4BDCD] tabular-nums">
                                  {limit > 0
                                    ? `Gasto: ${formatBRL(spent, hideValues)} • Falta ${formatBRL(Math.max(0, limit - spent), hideValues)}`
                                    : `Gasto no mês: ${formatBRL(spent, hideValues)} • Sem limite`}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <input
                                type="text"
                                inputMode="decimal"
                                defaultValue={limit > 0 ? String(fromCents(limit)).replace(".", ",") : ""}
                                placeholder="Opcional"
                                onBlur={(e) => updateBudget(item.id, e.target.value)}
                                title="Limite mensal opcional"
                                className="w-24 bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2 py-1 text-right text-xs font-bold tabular-nums text-[#18181B] dark:text-[#ECECEF]"
                              />
                              <button
                                type="button"
                                onClick={() => removeFromBudget(item.id)}
                                title="Remover do orçamento"
                                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {limit > 0 && (
                            <div className="space-y-1">
                              <div className="w-full h-2 bg-slate-200 dark:bg-zinc-800 rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor: is100
                                      ? "#e11d48"
                                      : is80
                                      ? "#d97706"
                                      : item.color || "#059669",
                                  }}
                                />
                              </div>
                              <div className="flex items-center justify-between text-xs tabular-nums">
                                <span className="text-zinc-500">{pct}% utilizado</span>
                                {(is80 || is100) && (
                                  <span
                                    className={`font-semibold ${
                                      is100
                                        ? "text-rose-700 dark:text-rose-400"
                                        : "text-amber-700 dark:text-amber-400"
                                    }`}
                                  >
                                    {is100 ? "Limite atingido" : "Alerta (>80%)"}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          );
        })()}
      </div>

            {/* METAS (Ex: Equipamento, Reserva de Emergência) */}
      <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-6  space-y-4">
        <h3 className="text-base font-bold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-amber-700 dark:text-amber-500" />
          Metas Financeiras
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(data.goals || []).map((g) => {
            const pct =
              g.targetCents > 0
                ? Math.min(100, Math.round((g.currentCents / g.targetCents) * 100))
                : 0;
            return (
              <div
                key={g.id}
                className="p-4 rounded-[10px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-[#18181B] dark:text-[#ECECEF]">
                      {g.name}
                    </div>
                    <div className="text-xs text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
                      Alvo: {formatBRL(g.targetCents, hideValues)}
                      {g.deadline ? ` • Prazo: ${formatDateBR(g.deadline)}` : ""}
                    </div>
                  </div>
                  <button
                    onClick={() => deleteGoal(g.id)}
                    className="p-1.5 text-zinc-500 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#434B59] dark:text-[#B4BDCD]">Guardado (R$):</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    defaultValue={String(fromCents(g.currentCents)).replace(".", ",")}
                    onBlur={(e) => updateGoalCurrent(g.id, e.target.value)}
                    className="w-28 bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-2.5 py-1 text-right font-bold tabular-nums text-[#18181B] dark:text-[#ECECEF]"
                  />
                </div>

                <div className="w-full h-2 bg-slate-200 dark:bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 text-right">
                  {pct}% concluído
                </div>
              </div>
            );
          })}
        </div>

        <form onSubmit={addGoal} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-100 dark:border-zinc-800 text-xs">
          <input
            type="text"
            required
            placeholder="Nome da meta (ex: Guitarra / Reserva)"
            value={goalName}
            onChange={(e) => setGoalName(e.target.value)}
            className="min-h-[44px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
          />
          <input
            type="text"
            inputMode="decimal"
            required
            placeholder="Valor alvo (R$)"
            value={goalTarget}
            onChange={(e) => setGoalTarget(e.target.value)}
            className="min-h-[44px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
          />
          <input
            type="date"
            value={goalDeadline}
            onChange={(e) => setGoalDeadline(e.target.value)}
            className="min-h-[44px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] rounded-[10px] px-3 text-[#18181B] dark:text-[#ECECEF]"
          />
          <button
            type="submit"
            className="min-h-[44px] rounded-[10px] bg-[#C6F432] hover:bg-[#B7E820] text-[#111606] font-bold"
          >
            + Nova Meta
          </button>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// CALENDÁRIO FINANCEIRO (BOLINHAS VERDES E VERMELHAS DIA A DIA)
// ============================================================================
export function CalendarCashflowView({ data, selectedMonth, hideValues }) {
  const todayISO = getTodayISO();
  const [selectedDay, setSelectedDay] = useState(null);

  const [year, month] = selectedMonth.split("-").map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstWeekday = new Date(year, month - 1, 1).getDay(); // 0=Dom

  const eventsByDay = useMemo(() => {
    const map = {};
    (data.transactions || []).forEach((tx) => {
      if (tx.status === "cancelled" || getMonthKey(tx.date) !== selectedMonth) return;
      const d = Number(tx.date.slice(8, 10));
      if (!map[d]) map[d] = { incomes: [], expenses: [], netCents: 0 };
      const amt = Number(tx.amountCents) || 0;
      if (tx.type === "income") {
        map[d].incomes.push(tx);
        map[d].netCents += amt;
      }
      if (tx.type === "expense") {
        map[d].expenses.push(tx);
        map[d].netCents -= amt;
      }
    });
    (data.gigs || []).forEach((g) => {
      if (
        g.status === "cancelled" ||
        g.status === "paid" ||
        !g.date ||
        g.date < todayISO ||
        getMonthKey(g.date) !== selectedMonth
      )
        return;
      const d = Number(g.date.slice(8, 10));
      if (!map[d]) map[d] = { incomes: [], expenses: [], netCents: 0 };
      const amt = Number(g.feeCents) || 0;
      map[d].incomes.push({
        id: g.id,
        description: `Show: ${g.title}`,
        amountCents: amt,
        status: "pending",
      });
      map[d].netCents += amt;
    });
    return map;
  }, [data.transactions, data.gigs, selectedMonth, todayISO]);

  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const activeDayData = selectedDay ? eventsByDay[selectedDay] : null;

  const formatCompactDayTotal = (cents) => {
    if (hideValues) return "•••";
    const absReais = Math.round(Math.abs(cents) / 100);
    if (absReais === 0) return "";
    const prefix = cents > 0 ? "+" : "−";
    if (absReais >= 1000) return `${prefix}${(absReais / 1000).toFixed(1).replace(".", ",")}k`;
    return `${prefix}${absReais}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
            Calendário — {formatMonthLabel(selectedMonth)}
          </h1>
          <p className="text-sm text-[var(--ink-secondary)] mt-0.5">
            Entradas, shows e saídas do mês com total líquido por dia.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--income)]" />
            Entradas / shows
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--expense)]" />
            Saídas
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 stage-card p-5">
          <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-[var(--ink-secondary)] mb-2">
            {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((w) => (
              <div key={w} className="py-1">{w}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {cells.map((day, i) => {
              if (!day) return <div key={`empty_${i}`} className="h-[68px] sm:h-[76px]" />;
              const info = eventsByDay[day];
              const hasIn = info?.incomes?.length > 0;
              const hasOut = info?.expenses?.length > 0;
              const isSel = selectedDay === day;
              const compactTotal = info ? formatCompactDayTotal(info.netCents) : "";

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className={`h-[68px] sm:h-[76px] rounded-[10px] px-1.5 py-2 flex flex-col items-center justify-between transition-all duration-150 ${
                    isSel
                      ? "bg-[#0F1115] text-[#F3F5F8]"
                      : "bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--ink-primary)]"
                  }`}
                >
                  <div className="w-full flex items-center justify-between px-1">
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        isSel ? "text-[#C6F432]" : "text-[var(--ink-primary)]"
                      }`}
                    >
                      {day}
                    </span>
                    <div className="flex items-center gap-1">
                      {hasIn && <span className="w-2 h-2 rounded-full bg-[var(--income)]" />}
                      {hasOut && <span className="w-2 h-2 rounded-full bg-[var(--expense)]" />}
                    </div>
                  </div>

                  <div className="w-full text-center">
                    {compactTotal && (
                      <span
                        className="text-xs font-bold tabular-nums truncate block"
                        style={{
                          color: isSel
                            ? info.netCents >= 0
                              ? "#C6F432"
                              : "#FB7185"
                            : info.netCents >= 0
                            ? "var(--income)"
                            : "var(--expense)",
                        }}
                      >
                        {compactTotal}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 stage-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-base text-[var(--ink-primary)]">
              {selectedDay
                ? `Dia ${String(selectedDay).padStart(2, "0")}/${String(month).padStart(2, "0")}`
                : "Detalhe do dia"}
            </h2>
            {activeDayData && (
              <span
                className="text-sm font-bold tabular-nums"
                style={{
                  color: activeDayData.netCents >= 0 ? "var(--income)" : "var(--expense)",
                }}
              >
                {activeDayData.netCents >= 0 ? "+" : "−"}
                {formatBRL(Math.abs(activeDayData.netCents), hideValues)}
              </span>
            )}
          </div>

          {!selectedDay ? (
            <p className="text-sm text-[var(--ink-secondary)]">
              Selecione qualquer dia do calendário para ver os shows e lançamentos previstos.
            </p>
          ) : !activeDayData ? (
            <p className="text-sm text-[var(--ink-secondary)]">
              Nenhuma movimentação registrada neste dia.
            </p>
          ) : (
            <div className="space-y-2.5 text-sm">
              {activeDayData.incomes.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-[10px] flex justify-between items-center gap-2"
                  style={{ backgroundColor: "var(--income-bg)", color: "var(--income-ink)" }}
                >
                  <span className="font-semibold truncate">{item.description}</span>
                  <span className="font-bold tabular-nums whitespace-nowrap">
                    +{formatBRL(item.amountCents, hideValues)}
                  </span>
                </div>
              ))}
              {activeDayData.expenses.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-[10px] flex justify-between items-center gap-2"
                  style={{ backgroundColor: "var(--expense-bg)", color: "var(--expense-ink)" }}
                >
                  <span className="font-semibold truncate">{item.description}</span>
                  <span className="font-bold tabular-nums whitespace-nowrap">
                    −{formatBRL(item.amountCents, hideValues)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// RELATÓRIOS & ANÁLISES (12 MESES, COMPARATIVO, CATEGORIAS, ASSINATURAS, CSV/PDF)
// ============================================================================
export function ReportsView({ data, financials, selectedMonth, hideValues }) {
  const [chartGranularity, setChartGranularity] = useState("monthly"); // daily | weekly | monthly

  // Evolução últimos 12 meses / semanas / dias conforme seleção
  const last12Months = useMemo(() => {
    const [y, m] = selectedMonth.split("-").map(Number);
    const list = [];

    if (chartGranularity === "daily") {
      const base = new Date();
      for (let i = 11; i >= 0; i--) {
        const dt = new Date(base);
        dt.setDate(base.getDate() - i);
        const iso = dt.toISOString().slice(0, 10);
        let inc = 0;
        let exp = 0;
        (data.transactions || []).forEach((tx) => {
          if (tx.status === "cancelled" || tx.date !== iso) return;
          if (tx.type === "income") inc += Number(tx.amountCents) || 0;
          if (tx.type === "expense") exp += Number(tx.amountCents) || 0;
        });
        list.push({
          key: iso,
          label: `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}`,
          income: inc,
          expense: exp,
        });
      }
    } else if (chartGranularity === "weekly") {
      const base = new Date();
      for (let w = 7; w >= 0; w--) {
        const end = new Date(base);
        end.setDate(base.getDate() - w * 7);
        const start = new Date(end);
        start.setDate(end.getDate() - 6);
        const sIso = start.toISOString().slice(0, 10);
        const eIso = end.toISOString().slice(0, 10);
        let inc = 0;
        let exp = 0;
        (data.transactions || []).forEach((tx) => {
          if (tx.status === "cancelled" || tx.date < sIso || tx.date > eIso) return;
          if (tx.type === "income") inc += Number(tx.amountCents) || 0;
          if (tx.type === "expense") exp += Number(tx.amountCents) || 0;
        });
        list.push({
          key: sIso,
          label: `Sem ${8 - w}`,
          income: inc,
          expense: exp,
        });
      }
    } else {
      for (let i = 11; i >= 0; i--) {
        const dt = new Date(y, m - 1 - i, 1);
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
        let inc = 0;
        let exp = 0;
        (data.transactions || []).forEach((tx) => {
          if (tx.status === "cancelled" || getMonthKey(tx.date) !== key) return;
          if (tx.type === "income") inc += Number(tx.amountCents) || 0;
          if (tx.type === "expense") exp += Number(tx.amountCents) || 0;
        });
        list.push({
          key,
          label: `${String(dt.getMonth() + 1).padStart(2, "0")}/${String(dt.getFullYear()).slice(2)}`,
          income: inc,
          expense: exp,
        });
      }
    }

    const maxVal = Math.max(10000, ...list.map((x) => Math.max(x.income, x.expense)));
    return { list, maxVal };
  }, [data.transactions, selectedMonth, chartGranularity]);

  // Comparativo mês anterior
  const prevMonthStats = last12Months.list[last12Months.list.length - 2] || { income: 0, expense: 0 };
  const currMonthIncome = financials.monthIncomeConfirmed + financials.monthIncomePending;
  const currMonthExpense = financials.monthExpenseConfirmed + financials.monthExpensePending;

  // Despesas por categoria (ordenado)
  const categoryBreakdown = useMemo(() => {
    const total = Math.max(1, currMonthExpense);
    return (data.categories || [])
      .filter((c) => c.type === "expense")
      .map((c) => ({
        ...c,
        spent: financials.categorySpentMonth[c.id] || 0,
        pct: Math.round(((financials.categorySpentMonth[c.id] || 0) / total) * 100),
      }))
      .filter((c) => c.spent > 0)
      .sort((a, b) => b.spent - a.spent);
  }, [data.categories, financials.categorySpentMonth, currMonthExpense]);

  // Maiores gastos do mês e gastos recorrentes (assinaturas)
  const topExpenses = useMemo(() => {
    return (data.transactions || [])
      .filter((t) => t.type === "expense" && t.status !== "cancelled" && getMonthKey(t.date) === selectedMonth)
      .sort((a, b) => b.amountCents - a.amountCents)
      .slice(0, 5);
  }, [data.transactions, selectedMonth]);

  const recurringSubs = useMemo(() => {
    const seen = new Set();
    return (data.transactions || []).filter((t) => {
      if (t.type !== "expense" || !t.recurrence || t.recurrence === "none") return false;
      const key = `${t.description}_${t.amountCents}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [data.transactions]);

  const handleExportCSV = () => {
    const header = "Data;Tipo;Descricao;Valor_BRL;Status;Forma_Pagamento\n";
    const rows = (data.transactions || [])
      .map(
        (t) =>
          `${formatDateBR(t.date)};${t.type};"${(t.description || "").replace(/"/g, "")}";${String(
            fromCents(t.amountCents)
          ).replace(".", ",")};${t.status};${t.paymentMethod || ""}`
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vaultfin-relatorio-${selectedMonth}.csv`;
    a.click();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#18181B] dark:text-[#ECECEF] flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-amber-700 dark:text-amber-500" />
            Relatórios & Análises
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
            Resumo mensal, comparativo, categorias e evolução de 12 meses.
          </p>
        </div>

        <div className="flex gap-2 no-print">
          <button
            onClick={handleExportCSV}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-[10px] bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] text-xs font-semibold text-slate-700 dark:text-zinc-200"
          >
            <Download className="w-4 h-4 text-amber-700 dark:text-amber-500" />
            Exportar CSV
          </button>
          <button
            onClick={() => window.print()}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-[10px] bg-[#C6F432] hover:bg-[#B7E820] text-[#111606] text-xs font-bold"
          >
            <Printer className="w-4 h-4" />
            Salvar PDF
          </button>
        </div>
      </div>

      {/* Comparativo Mês Atual vs Anterior */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-5">
          <span className="text-xs font-bold uppercase text-zinc-500">Receitas (Mês vs Anterior)</span>
          <div className="text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {formatBRL(currMonthIncome, hideValues)}
          </div>
          <span className="text-xs text-[#434B59] dark:text-[#B4BDCD] tabular-nums">
            Mês anterior: {formatBRL(prevMonthStats.income, hideValues)}
          </span>
        </div>

        <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-5">
          <span className="text-xs font-bold uppercase text-zinc-500">Despesas (Mês vs Anterior)</span>
          <div className="text-2xl font-semibold tabular-nums text-rose-600 dark:text-rose-400 mt-1">
            {formatBRL(currMonthExpense, hideValues)}
          </div>
          <span className="text-xs text-[#434B59] dark:text-[#B4BDCD] tabular-nums">
            Mês anterior: {formatBRL(prevMonthStats.expense, hideValues)}
          </span>
        </div>

        <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-5">
          <span className="text-xs font-bold uppercase text-zinc-500">Saldo & % Poupado</span>
          <div className="text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            {formatBRL(currMonthIncome - currMonthExpense, hideValues)}
          </div>
          <span className="text-xs text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
            Taxa poupada:{" "}
            <strong className="text-[#18181B] dark:text-[#ECECEF]">
              {financials.savingsRate !== null ? `${financials.savingsRate}%` : "—"}
            </strong>
          </span>
        </div>
      </div>

      {/* Gráfico Evolução 12 Meses */}
      <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-6 ">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="font-bold text-[#18181B] dark:text-[#ECECEF] text-sm">
            Evolução: Receitas vs Despesas
          </h3>
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-zinc-950 p-1 rounded-full text-xs">
            {[
              { id: "daily", label: "Diário" },
              { id: "weekly", label: "Semanal" },
              { id: "monthly", label: "Mensal" },
            ].map((g) => (
              <button
                key={g.id}
                onClick={() => setChartGranularity(g.id)}
                className={`px-3 py-1 rounded-full font-semibold transition ${
                  chartGranularity === g.id
                    ? "bg-[#18181B] dark:bg-[#ECECEF] text-[#FAFAF9] dark:text-[#111113] shadow-xs"
                    : "text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> Receitas
            </span>
            <span className="inline-flex items-center gap-1 text-rose-600 font-semibold">
              <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" /> Despesas
            </span>
          </div>
        </div>
        <div className="h-48 flex items-end justify-between gap-1.5 sm:gap-2 pt-3 border-b border-slate-100 dark:border-zinc-800">
          {last12Months.list.map((m) => {
            const hInc = Math.round((m.income / last12Months.maxVal) * 150);
            const hExp = Math.round((m.expense / last12Months.maxVal) * 150);
            return (
              <div key={m.key} className="flex-1 flex flex-col items-center">
                <div className="flex items-end gap-0.5 sm:gap-1 h-40">
                  <div
                    title={`${m.label} Receitas: ${formatBRL(m.income, hideValues)}`}
                    style={{ height: `${Math.max(m.income > 0 ? 6 : 0, hInc)}px` }}
                    className="w-2 sm:w-3.5 bg-emerald-500 rounded-t-md"
                  />
                  <div
                    title={`${m.label} Despesas: ${formatBRL(m.expense, hideValues)}`}
                    style={{ height: `${Math.max(m.expense > 0 ? 6 : 0, hExp)}px` }}
                    className="w-2 sm:w-3.5 bg-rose-500 rounded-t-md"
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex justify-between pt-2 text-xs text-zinc-500 font-medium">
          {last12Months.list.map((m) => (
            <span key={m.key} className="flex-1 text-center">{m.label}</span>
          ))}
        </div>
      </div>

      {/* Despesas por Categoria + Maiores Gastos & Assinaturas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-6 ">
          <h3 className="font-bold text-sm text-[#18181B] dark:text-[#ECECEF] mb-4">
            Despesas por Categoria ({formatMonthLabel(selectedMonth)})
          </h3>
          {categoryBreakdown.length === 0 ? (
            <p className="text-xs text-zinc-500">Nenhuma despesa registrada neste mês.</p>
          ) : (
            <div className="space-y-3">
              {categoryBreakdown.map((c) => (
                <div key={c.id} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-[#18181B] dark:text-[#ECECEF]">
                      {c.name}
                    </span>
                    <span className="tabular-nums text-[#434B59] dark:text-[#B4BDCD]">
                      <strong className="text-[#18181B] dark:text-[#ECECEF]">
                        {formatBRL(c.spent, hideValues)}
                      </strong>{" "}
                      ({c.pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${c.pct}%`, backgroundColor: c.color || "#b45309" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-6 ">
            <h3 className="font-bold text-sm text-[#18181B] dark:text-[#ECECEF] mb-3">
              Maiores Gastos do Mês
            </h3>
            {topExpenses.length === 0 ? (
              <p className="text-xs text-zinc-500">Sem gastos registrados neste mês.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {topExpenses.map((t) => (
                  <div key={t.id} className="flex justify-between p-2.5 rounded-[10px] bg-[#EEEDE8] dark:bg-[#1D212B]">
                    <span className="font-semibold text-[#18181B] dark:text-[#ECECEF] truncate pr-2">
                      {t.description} <span className="text-zinc-500 font-normal">({formatDateBR(t.date)})</span>
                    </span>
                    <span className="font-bold tabular-nums text-rose-600">
                      {formatBRL(t.amountCents, hideValues)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] p-6  space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#18181B] dark:text-[#ECECEF] flex items-center gap-1.5">
                <Repeat className="w-4 h-4 text-amber-700 dark:text-amber-500" />
                Assinaturas & Recorrências Ativas
              </h3>
              <span className="text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                {formatBRL(
                  recurringSubs.reduce((s, t) => s + (t.amountCents || 0), 0),
                  hideValues
                )}/mês
              </span>
            </div>
            {recurringSubs.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Nenhuma assinatura cadastrada (marque "Recorrência: Mensal" ao lançar Netflix, Spotify, Internet, etc.).
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {recurringSubs.map((t) => {
                  const low = (t.description || "").toLowerCase();
                  const brandColor = low.includes("netflix")
                    ? "#E50914"
                    : low.includes("spotify")
                    ? "#1DB954"
                    : low.includes("apple") || low.includes("icloud")
                    ? "#18181B"
                    : low.includes("youtube")
                    ? "#FF0000"
                    : low.includes("prime") || low.includes("amazon")
                    ? "#00A8E1"
                    : "#6D28D9";
                  return (
                    <div key={t.id} className="flex items-center justify-between p-2.5 rounded-[10px] bg-[#EEEDE8] dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36]">
                      <div className="flex items-center gap-2.5">
                        <span
                          style={{ backgroundColor: brandColor }}
                          className="w-7 h-7 rounded-[10px] text-white font-semibold text-xs flex items-center justify-center shrink-0"
                        >
                          {(t.description || "A").slice(0, 1).toUpperCase()}
                        </span>
                        <div>
                          <span className="font-bold text-[#18181B] dark:text-[#ECECEF] block">
                            {t.description}
                          </span>
                          <span className="text-xs text-zinc-500">
                            {t.recurrence === "monthly" ? "Mensal" : t.recurrence === "weekly" ? "Semanal" : "Anual"}
                          </span>
                        </div>
                      </div>
                      <span className="font-semibold tabular-nums text-[#18181B] dark:text-[#ECECEF]">
                        {formatBRL(t.amountCents, hideValues)}/mês
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
