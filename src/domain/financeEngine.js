import { splitCentsEqually, computeGigNetCents } from "./money.js";
import {
  getTodayISO,
  getMonthKey,
  addDays,
  addMonths,
  addYears,
  getCardInvoiceDate,
  uid,
} from "./dates.js";

const SHORT_MONTHS = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

/**
 * Status de uma transação considerando atraso automático:
 * Previsto com data passada -> "overdue" (Atrasado)
 */
export function getEffectiveStatus(tx, todayISO = getTodayISO()) {
  if (tx.status === "cancelled") return "cancelled";
  if (tx.status === "confirmed") return "confirmed";
  if (tx.status === "pending" && tx.date && tx.date < todayISO) {
    return "overdue";
  }
  return tx.status || "pending";
}

/**
 * Status efetivo de um show no pipeline:
 * - cancelled -> Cancelado
 * - paid -> Recebido
 * - receivable -> A receber (já aconteceu, falta cair)
 * - scheduled + data < hoje -> needs_confirmation (passou, falta confirmar se aconteceu/quanto recebeu)
 * - scheduled + confirmation === "maybe" -> tentative (a confirmar)
 * - scheduled + confirmation === "confirmed" -> confirmed (confirmado)
 */
export function getEffectiveGigStatus(gig, todayISO = getTodayISO()) {
  if (!gig) return "confirmed";
  if (gig.status === "cancelled") return "cancelled";
  if (gig.status === "paid") return "paid";
  if (gig.status === "receivable") return "receivable";
  if (gig.date && gig.date < todayISO) return "needs_confirmation";
  if (gig.confirmation === "maybe") return "tentative";
  return "confirmed";
}

/**
 * Gera lançamentos parcelados ou recorrentes (mensal, semanal, anual)
 */
export function generateSeriesTransactions(baseTx, options = {}) {
  const {
    installments = 1,
    recurrence = "none", // none | weekly | monthly | yearly
    recurrenceCount = 12,
  } = options;

  const seriesId = uid();

  if (installments > 1) {
    const parts = splitCentsEqually(baseTx.amountCents, installments);
    return parts.map((partCents, idx) => ({
      ...baseTx,
      id: uid(),
      amountCents: partCents,
      date: idx === 0 ? baseTx.date : addMonths(baseTx.date, idx),
      status: idx === 0 ? baseTx.status : "pending",
      seriesId,
      installmentNumber: idx + 1,
      installmentTotal: installments,
      recurrence: "none",
      createdAt: Date.now() + idx,
    }));
  }

  if (recurrence && recurrence !== "none") {
    const count = Math.max(2, Math.min(36, recurrenceCount));
    const list = [];
    for (let i = 0; i < count; i++) {
      let nextDate = baseTx.date;
      if (i > 0) {
        if (recurrence === "weekly") nextDate = addDays(baseTx.date, i * 7);
        else if (recurrence === "monthly") nextDate = addMonths(baseTx.date, i);
        else if (recurrence === "yearly") nextDate = addYears(baseTx.date, i);
      }
      list.push({
        ...baseTx,
        id: uid(),
        date: nextDate,
        status: i === 0 ? baseTx.status : "pending",
        seriesId,
        recurrence,
        installmentNumber: null,
        installmentTotal: null,
        createdAt: Date.now() + i,
      });
    }
    return list;
  }

  return [
    {
      ...baseTx,
      id: baseTx.id || uid(),
      createdAt: baseTx.createdAt || Date.now(),
    },
  ];
}

/**
 * Edita uma transação em série conforme escopo: "one" | "future" | "all"
 */
export function applySeriesEdit(transactions, targetTx, patch, scope = "one") {
  if (!targetTx.seriesId || scope === "one") {
    return transactions.map((t) => (t.id === targetTx.id ? { ...t, ...patch } : t));
  }
  return transactions.map((t) => {
    if (t.seriesId !== targetTx.seriesId) return t;
    if (scope === "future" && t.date < targetTx.date) return t;
    const { date, ...restPatch } = patch;
    return {
      ...t,
      ...restPatch,
      date: t.id === targetTx.id && date ? date : t.date,
    };
  });
}

/**
 * Calcula todos os saldos, projeções realistas, faturas, orçamentos,
 * médias de renda, pró-labore, reserva de segurança, séries 12m e insights locais.
 */
/**
 * Retorna o valor manual/planejado da fatura de um cartão para um mês específico (YYYY-MM).
 * Suporta tanto card.monthlyInvoices["YYYY-MM"] quanto o campo legado initialInvoiceCents.
 */
export function getCardManualInvoiceCents(acc, monthKey) {
  if (!acc || acc.type !== "credit_card") return 0;
  if (acc.monthlyInvoices && Object.prototype.hasOwnProperty.call(acc.monthlyInvoices, monthKey)) {
    return Math.max(0, Math.trunc(Number(acc.monthlyInvoices[monthKey]) || 0));
  }
  const initInv = Math.max(0, Math.trunc(Number(acc.initialInvoiceCents) || 0));
  if (!acc.initialInvoiceMonth || acc.initialInvoiceMonth === monthKey) {
    return initInv;
  }
  return 0;
}

export function computeFinancialSnapshot(state, selectedMonth, todayISO = getTodayISO()) {
  const accounts = state.accounts || [];
  const categories = state.categories || [];
  const transactions = state.transactions || [];
  const gigs = state.gigs || [];
  const includeMaybeGigs = Boolean(state.settings?.includeMaybeGigs);
  const reserveMonths = Number(state.settings?.reserveMonths) || 6;
  const proLaboreCents = Math.max(0, Math.trunc(Number(state.settings?.proLaboreCents) || 0));

  const accountBalances = {};
  const accountProjected = {};
  const cardInvoiceMonth = {};
  const cardPaidMonth = {};
  const cardTotalUnpaid = {};

  const currentMonthKeyForCards = getMonthKey(todayISO);
  accounts.forEach((acc) => {
    const init = Number(acc.initialBalanceCents) || 0;
    if (acc.type === "credit_card") {
      let manualUnpaidTotal = 0;
      const seenManualMonths = new Set();
      if (acc.monthlyInvoices && typeof acc.monthlyInvoices === "object") {
        Object.entries(acc.monthlyInvoices).forEach(([mKey, val]) => {
          seenManualMonths.add(mKey);
          if (mKey >= currentMonthKeyForCards) {
            manualUnpaidTotal += Math.max(0, Math.trunc(Number(val) || 0));
          }
        });
      }
      const initInv = Math.max(0, Math.trunc(Number(acc.initialInvoiceCents) || 0));
      if (initInv > 0) {
        const initMonth = acc.initialInvoiceMonth || selectedMonth;
        if (!seenManualMonths.has(initMonth) && initMonth >= currentMonthKeyForCards) {
          manualUnpaidTotal += initInv;
        }
      }
      cardInvoiceMonth[acc.id] = getCardManualInvoiceCents(acc, selectedMonth);
      cardPaidMonth[acc.id] = 0;
      cardTotalUnpaid[acc.id] = manualUnpaidTotal;
    } else {
      accountBalances[acc.id] = init;
      accountProjected[acc.id] = init;
    }
  });

  const accMap = Object.fromEntries(accounts.map((a) => [a.id, a]));

  let monthIncomeConfirmed = 0;
  let monthIncomePending = 0;
  let monthExpenseConfirmed = 0;
  let monthExpensePending = 0;
  let monthSavedCents = 0;
  let overdueCount = 0;
  let pendingCount = 0;
  let unreconciledCount = 0;

  const categorySpentMonth = {};
  const categorySpentPrevMonth = {};
  categories.forEach((c) => {
    categorySpentMonth[c.id] = 0;
    categorySpentPrevMonth[c.id] = 0;
  });

  const [selY, selM] = selectedMonth.split("-").map(Number);
  const prevMonthDate = new Date(selY, selM - 2, 1);
  const prevMonthKey = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, "0")}`;

  // 1. Processa transações
  transactions.forEach((tx) => {
    const effStatus = getEffectiveStatus(tx, todayISO);
    if (effStatus === "cancelled") return;

    const amt = Number(tx.amountCents) || 0;
    const txMonth = getMonthKey(tx.date);
    const isConfirmed = effStatus === "confirmed";

    if (effStatus === "overdue") overdueCount += 1;
    if (txMonth === selectedMonth) {
      if (!isConfirmed) pendingCount += 1;
      if (!tx.reconciled) unreconciledCount += 1;
    }

    // RECEITA
    if (tx.type === "income") {
      if (tx.accountId && accountBalances[tx.accountId] !== undefined) {
        if (isConfirmed) accountBalances[tx.accountId] += amt;
        if (txMonth <= selectedMonth) accountProjected[tx.accountId] += amt;
      }
      if (txMonth === selectedMonth) {
        if (isConfirmed) monthIncomeConfirmed += amt;
        else monthIncomePending += amt;
      }
    }

    // DESPESA
    if (tx.type === "expense") {
      const acc = accMap[tx.accountId];
      const isCreditCard = acc && acc.type === "credit_card";

      if (isCreditCard) {
        const invoiceDate = getCardInvoiceDate(tx.date, acc.closingDay || 5, acc.dueDay || 12);
        const invoiceMonth = getMonthKey(invoiceDate);
        cardTotalUnpaid[acc.id] = (cardTotalUnpaid[acc.id] || 0) + amt;
        if (invoiceMonth === selectedMonth) {
          cardInvoiceMonth[acc.id] = (cardInvoiceMonth[acc.id] || 0) + amt;
        }
        if (txMonth === selectedMonth) {
          if (isConfirmed) monthExpenseConfirmed += amt;
          else monthExpensePending += amt;
          addCategorySpent(categorySpentMonth, tx, amt);
        } else if (txMonth === prevMonthKey) {
          addCategorySpent(categorySpentPrevMonth, tx, amt);
        }
      } else {
        if (tx.accountId && accountBalances[tx.accountId] !== undefined) {
          if (isConfirmed) accountBalances[tx.accountId] -= amt;
          if (txMonth <= selectedMonth) accountProjected[tx.accountId] -= amt;
        }
        if (txMonth === selectedMonth) {
          if (isConfirmed) monthExpenseConfirmed += amt;
          else monthExpensePending += amt;
          addCategorySpent(categorySpentMonth, tx, amt);
        } else if (txMonth === prevMonthKey) {
          addCategorySpent(categorySpentPrevMonth, tx, amt);
        }
      }
    }

    // TRANSFERÊNCIA (não entra em receita nem despesa)
    if (tx.type === "transfer") {
      if (tx.fromAccountId && accountBalances[tx.fromAccountId] !== undefined) {
        if (isConfirmed) accountBalances[tx.fromAccountId] -= amt;
        if (txMonth <= selectedMonth) accountProjected[tx.fromAccountId] -= amt;
      }
      if (tx.toAccountId && accountBalances[tx.toAccountId] !== undefined) {
        if (isConfirmed) accountBalances[tx.toAccountId] += amt;
        if (txMonth <= selectedMonth) accountProjected[tx.toAccountId] += amt;

        const destAcc = accMap[tx.toAccountId];
        if (destAcc?.type === "savings" && txMonth === selectedMonth && isConfirmed) {
          monthSavedCents += amt;
        }
      }
    }

    // PAGAMENTO DE FATURA (reduz conta e abate cartão sem duplicar despesa)
    if (tx.type === "card_payment") {
      if (tx.accountId && accountBalances[tx.accountId] !== undefined) {
        if (isConfirmed) accountBalances[tx.accountId] -= amt;
        if (txMonth <= selectedMonth) accountProjected[tx.accountId] -= amt;
      }
      if (tx.toAccountId && cardTotalUnpaid[tx.toAccountId] !== undefined) {
        if (isConfirmed) {
          cardTotalUnpaid[tx.toAccountId] = Math.max(0, cardTotalUnpaid[tx.toAccountId] - amt);
        }
        if (txMonth === selectedMonth) {
          cardPaidMonth[tx.toAccountId] = (cardPaidMonth[tx.toAccountId] || 0) + amt;
        }
      }
    }
  });

  // 2. Shows — distingue confirmados, a confirmar, passaram sem confirmação, a receber e recebidos
  let gigsProjectedMonthCents = 0;
  let gigsConfirmedProjectedMonthCents = 0;
  let gigsMaybeProjectedMonthCents = 0;
  let gigsRealizedMonthCents = 0;
  let gigsReceivableCents = 0;
  let gigsReceivableMonthCents = 0;
  let gigsReceivableCount = 0;
  let gigsMissingValueCount = 0;
  const gigsNeedingConfirmation = [];

  gigs.forEach((g) => {
    const effGig = getEffectiveGigStatus(g, todayISO);
    if (effGig === "cancelled") return;

    const gMonth = getMonthKey(g.date);
    const { myGrossCents, netCents, remainingCents } = computeGigNetCents(g);
    const safeNet = Math.max(0, netCents);

    if (effGig === "paid") {
      if (gMonth === selectedMonth) gigsRealizedMonthCents += myGrossCents;
      return;
    }

    if ((Number(g.feeCents) || 0) <= 0 && g.date >= todayISO) {
      gigsMissingValueCount += 1;
    }

    if (effGig === "receivable") {
      gigsReceivableCents += remainingCents;
      gigsReceivableCount += 1;
      if (gMonth === selectedMonth) {
        gigsReceivableMonthCents += remainingCents;
        gigsProjectedMonthCents += remainingCents;
      }
      return;
    }

    if (effGig === "needs_confirmation") {
      const appCreatedDate = state.settings?.appCreatedDate || null;
      if (!appCreatedDate || g.date >= appCreatedDate) {
        gigsNeedingConfirmation.push(g);
      }
      // Show anterior ao início do app é ignorado na fila; shows a partir da criação exigem confirmação.
      return;
    }

    if (effGig === "tentative") {
      if (gMonth === selectedMonth) {
        gigsMaybeProjectedMonthCents += safeNet;
        if (includeMaybeGigs) {
          gigsProjectedMonthCents += safeNet;
        }
      }
      return;
    }

    // effGig === "confirmed"
    if (gMonth === selectedMonth) {
      gigsConfirmedProjectedMonthCents += safeNet;
      gigsProjectedMonthCents += safeNet;
    }
  });

  gigsNeedingConfirmation.sort((a, b) => a.date.localeCompare(b.date));

  const totalCurrentBalanceCents = Object.values(accountBalances).reduce((a, b) => a + b, 0);
  const totalOpenInvoicesMonthCents = Object.values(cardInvoiceMonth).reduce((a, b) => a + b, 0);
  const totalUnpaidInvoicesMonthCents = Object.keys(cardInvoiceMonth).reduce(
    (sum, cardId) => sum + Math.max(0, (cardInvoiceMonth[cardId] || 0) - (cardPaidMonth[cardId] || 0)),
    0
  );

  // Saldo projetado até o fim do mês selecionado =
  // saldo projetado das contas (inclui receitas e despesas confirmadas + pendentes até o mês)
  // + shows confirmados/a receber do mês - faturas ainda em aberto do mês
  const totalProjectedBalanceCents =
    Object.values(accountProjected).reduce((a, b) => a + b, 0) +
    gigsProjectedMonthCents -
    totalUnpaidInvoicesMonthCents;

  // Médias de renda (3, 6 e 12 meses) + média de despesas fixas para reserva de segurança
  const incomeAvg3 = computeMonthlyAverage(transactions, "income", selectedMonth, 3);
  const incomeAvg6 = computeMonthlyAverage(transactions, "income", selectedMonth, 6);
  const incomeAvg12 = computeMonthlyAverage(transactions, "income", selectedMonth, 12);
  const avgMonthlyExpense = computeMonthlyAverage(transactions, "expense", selectedMonth, 3);
  const recurringMonthlyExpense = transactions
    .filter((t) => t.type === "expense" && t.recurrence === "monthly" && getMonthKey(t.date) === selectedMonth)
    .reduce((sum, t) => sum + (Number(t.amountCents) || 0), 0);

  const baseReserveExpense = recurringMonthlyExpense > 0 ? recurringMonthlyExpense : avgMonthlyExpense;
  const suggestedReserveCents = baseReserveExpense * reserveMonths;
  const reserveCoverageMonths =
    baseReserveExpense > 0
      ? Math.round((Math.max(0, totalCurrentBalanceCents) / baseReserveExpense) * 10) / 10
      : null;

  // Fluxo do mês ("Este mês fecha?")
  const monthProjectedIncomeCents =
    monthIncomeConfirmed + monthIncomePending + gigsProjectedMonthCents;
  const monthProjectedExpenseCents = monthExpenseConfirmed + monthExpensePending;
  const monthProjectedSurplusCents = monthProjectedIncomeCents - monthProjectedExpenseCents;

  let monthHealthStatus = "empty";
  if (monthProjectedIncomeCents > 0 || monthProjectedExpenseCents > 0) {
    if (monthProjectedSurplusCents < 0) {
      monthHealthStatus = "negative";
    } else if (
      monthProjectedExpenseCents > 0 &&
      monthProjectedSurplusCents < Math.round(monthProjectedExpenseCents * 0.15)
    ) {
      monthHealthStatus = "tight";
    } else {
      monthHealthStatus = "positive";
    }
  }

  // Comprometimento e taxa poupada: nunca inventa número sem base real!
  const committedRatio =
    monthProjectedIncomeCents > 0
      ? Math.min(100, Math.round((monthProjectedExpenseCents / monthProjectedIncomeCents) * 100))
      : null;

  const savingsRate =
    monthIncomeConfirmed > 0
      ? Math.round(((monthIncomeConfirmed - monthExpenseConfirmed) / monthIncomeConfirmed) * 100)
      : null;

  const proLaboreGapCents =
    proLaboreCents > 0 ? monthProjectedIncomeCents - proLaboreCents : null;

  // Receita e despesa por mês (últimos 12 meses até selectedMonth)
  const monthlyRevenue12m = computeMonthlySeries(transactions, selectedMonth, 12);

  // Gastos por categoria ordenados
  const categoryBreakdownMonth = categories
    .filter((c) => c.type === "expense")
    .map((c) => {
      const spentCents = categorySpentMonth[c.id] || 0;
      return {
        id: c.id,
        name: c.name,
        color: c.color || "#71717a",
        spentCents,
        pct:
          monthProjectedExpenseCents > 0
            ? Math.round((spentCents / monthProjectedExpenseCents) * 100)
            : 0,
      };
    })
    .filter((c) => c.spentCents > 0)
    .sort((a, b) => b.spentCents - a.spentCents);

  // Insights determinísticos sem IA
  const insights = buildLocalInsights({
    categories,
    categorySpentMonth,
    categorySpentPrevMonth,
    gigs,
    monthlyRevenue12m,
    reserveCoverageMonths,
    proLaboreCents,
    proLaboreGapCents,
  });

  return {
    accountBalances,
    accountProjected,
    cardInvoiceMonth,
    cardPaidMonth,
    cardTotalUnpaid,
    totalCurrentBalanceCents,
    totalProjectedBalanceCents,
    totalOpenInvoicesMonthCents,
    totalUnpaidInvoicesMonthCents,
    monthIncomeConfirmed,
    monthIncomePending,
    monthExpenseConfirmed,
    monthExpensePending,
    monthProjectedIncomeCents,
    monthProjectedExpenseCents,
    monthProjectedSurplusCents,
    monthHealthStatus,
    monthSavedCents,
    gigsProjectedMonthCents,
    gigsConfirmedProjectedMonthCents,
    gigsMaybeProjectedMonthCents,
    gigsRealizedMonthCents,
    gigsReceivableCents,
    gigsReceivableMonthCents,
    gigsReceivableCount,
    gigsNeedingConfirmation,
    gigsMissingValueCount,
    overdueCount,
    pendingCount,
    unreconciledCount,
    categorySpentMonth,
    categoryBreakdownMonth,
    committedRatio,
    savingsRate,
    incomeAvg3,
    incomeAvg6,
    incomeAvg12,
    suggestedReserveCents,
    baseReserveExpense,
    reserveCoverageMonths,
    proLaboreCents,
    proLaboreGapCents,
    monthlyRevenue12m,
    insights,
  };
}

function addCategorySpent(map, tx, totalCents) {
  if (tx.splits && tx.splits.length > 0) {
    tx.splits.forEach((sp) => {
      map[sp.categoryId] = (map[sp.categoryId] || 0) + (Number(sp.amountCents) || 0);
    });
  } else if (tx.categoryId) {
    map[tx.categoryId] = (map[tx.categoryId] || 0) + totalCents;
  }
}

export function computeMonthlyAverage(transactions, type, refMonthKey, countMonths) {
  const [y, m] = refMonthKey.split("-").map(Number);
  const validMonths = new Set();
  for (let i = 0; i < countMonths; i++) {
    const dt = new Date(y, m - 1 - i, 1);
    validMonths.add(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`);
  }
  let total = 0;
  transactions.forEach((tx) => {
    if (tx.type === type && tx.status === "confirmed" && validMonths.has(getMonthKey(tx.date))) {
      total += Number(tx.amountCents) || 0;
    }
  });
  return Math.round(total / countMonths);
}

export function computeMonthlySeries(transactions, refMonthKey, countMonths = 12) {
  const [y, m] = refMonthKey.split("-").map(Number);
  const series = [];
  const byKey = {};

  for (let i = countMonths - 1; i >= 0; i--) {
    const dt = new Date(y, m - 1 - i, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    const item = {
      monthKey: key,
      shortLabel: SHORT_MONTHS[dt.getMonth()],
      incomeCents: 0,
      expenseCents: 0,
    };
    series.push(item);
    byKey[key] = item;
  }

  transactions.forEach((tx) => {
    if (tx.status !== "confirmed") return;
    const bucket = byKey[getMonthKey(tx.date)];
    if (!bucket) return;
    const amt = Number(tx.amountCents) || 0;
    if (tx.type === "income") bucket.incomeCents += amt;
    if (tx.type === "expense") bucket.expenseCents += amt;
  });

  return series;
}

function buildLocalInsights({
  categories,
  categorySpentMonth,
  categorySpentPrevMonth,
  gigs,
  monthlyRevenue12m,
  reserveCoverageMonths,
}) {
  const insights = [];

  // 1. Maior variação de gasto por categoria vs mês anterior
  let biggestJump = null;
  categories
    .filter((c) => c.type === "expense")
    .forEach((c) => {
      const curr = categorySpentMonth[c.id] || 0;
      const prev = categorySpentPrevMonth[c.id] || 0;
      if (prev >= 5000 && curr > prev) {
        const pct = Math.round(((curr - prev) / prev) * 100);
        if (pct >= 15 && (!biggestJump || pct > biggestJump.pct)) {
          biggestJump = { name: c.name, pct };
        }
      }
    });
  if (biggestJump) {
    insights.push({
      id: "cat_jump",
      tone: "warning",
      text: `Gastos com ${biggestJump.name} subiram ${biggestJump.pct}% em relação ao mês passado.`,
    });
  }

  // 2. Sazonalidade nos últimos 12m
  const nonZeroMonths = monthlyRevenue12m.filter((m) => m.incomeCents > 0);
  if (nonZeroMonths.length >= 3) {
    const strongest = nonZeroMonths.reduce((a, b) => (b.incomeCents > a.incomeCents ? b : a));
    insights.push({
      id: "seasonality",
      tone: "neutral",
      text: `Mês mais forte nos últimos 12 meses: ${strongest.shortLabel}/${strongest.monthKey.slice(2, 4)}.`,
    });
  }

  // 3. Cobertura de reserva
  if (reserveCoverageMonths !== null) {
    insights.push({
      id: "reserve",
      tone: reserveCoverageMonths >= 3 ? "positive" : "warning",
      text: `Seu saldo atual cobre ${String(reserveCoverageMonths).replace(".", ",")} mês(es) de despesas base.`,
    });
  }

  // 4. Contratante mais frequente
  const contractorCount = {};
  gigs.forEach((g) => {
    if (g.status !== "cancelled" && g.contractor && g.contractor.trim()) {
      const name = g.contractor.trim();
      contractorCount[name] = (contractorCount[name] || 0) + 1;
    }
  });
  const topContractor = Object.entries(contractorCount).sort((a, b) => b[1] - a[1])[0];
  if (topContractor && topContractor[1] >= 2) {
    insights.push({
      id: "contractor",
      tone: "neutral",
      text: `Contratante mais recorrente: ${topContractor[0]} (${topContractor[1]} shows).`,
    });
  }

  return insights;
}

/**
 * Simulador "E se": recebe lista de shows simulados (cada um com seu próprio valor em centavos)
 */
export function runWhatIfSimulator({
  currentBalanceCents,
  confirmedMonthIncomeCents,
  expectedMonthExpensesCents,
  simulatedShows = [], // [{ label, feeCents }]
}) {
  const simulatedGigsTotal = simulatedShows.reduce(
    (sum, s) => sum + (Number(s.feeCents) || 0),
    0
  );
  const projectedMonthResult =
    confirmedMonthIncomeCents + simulatedGigsTotal - expectedMonthExpensesCents;
  const projectedFinalBalance =
    currentBalanceCents + simulatedGigsTotal - expectedMonthExpensesCents;
  return {
    simulatedGigsTotal,
    projectedMonthResult,
    projectedFinalBalance,
    closesPositive: projectedMonthResult >= 0,
  };
}

/**
 * Reatribui lançamentos ao excluir uma categoria em uso
 */
export function deleteCategoryWithReassign(state, categoryIdToDelete, replacementCategoryId) {
  const updatedTransactions = (state.transactions || []).map((tx) => {
    let nextTx = tx;
    if (tx.categoryId === categoryIdToDelete) {
      nextTx = { ...nextTx, categoryId: replacementCategoryId };
    }
    if (nextTx.splits && nextTx.splits.length > 0) {
      nextTx = {
        ...nextTx,
        splits: nextTx.splits.map((s) =>
          s.categoryId === categoryIdToDelete ? { ...s, categoryId: replacementCategoryId } : s
        ),
      };
    }
    return nextTx;
  });

  const updatedRules = (state.rules || []).map((r) =>
    r.categoryId === categoryIdToDelete ? { ...r, categoryId: replacementCategoryId } : r
  );

  return {
    ...state,
    categories: (state.categories || []).filter((c) => c.id !== categoryIdToDelete),
    transactions: updatedTransactions,
    rules: updatedRules,
  };
}
