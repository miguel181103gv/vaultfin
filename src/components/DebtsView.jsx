import React, { useState, useMemo } from "react";
import {
  HandCoins,
  Plus,
  Trash2,
  CheckCircle2,
  Undo2,
  Calendar as CalendarIcon,
  PauseCircle,
  PlayCircle,
  Landmark,
  Edit3,
  Info,
} from "lucide-react";
import { formatBRL, toCents, fromCents } from "../domain/money";
import { formatDateBR, getTodayISO, uid } from "../domain/dates";

const STATUS_META = {
  paused: {
    label: "Não pagando agora",
    pill: "bg-stone-100 dark:bg-[#1D212B] text-zinc-700 dark:text-zinc-300 border-stone-200 dark:border-[#252A36]",
  },
  paying: {
    label: "Em acordo / Pagando",
    pill: "bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
  },
  paid: {
    label: "Quitada",
    pill: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30",
  },
};

export default function DebtsView({
  data,
  hideValues,
  updateState,
  onToast,
}) {
  const todayISO = getTodayISO();
  const [showForm, setShowForm] = useState(false);

  // Cadastro de nova dívida
  const [title, setTitle] = useState("");
  const [creditor, setCreditor] = useState("");
  const [categoryLabel, setCategoryLabel] = useState("Cartão / Banco");
  const [statusMode, setStatusMode] = useState("paused"); // paused | paying
  const [totalInput, setTotalInput] = useState("");
  const [paidInput, setPaidInput] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");

  // Edição rápida de valor/observação
  const [editingDebtId, setEditingDebtId] = useState(null);
  const [editTotalInput, setEditTotalInput] = useState("");
  const [editNotes, setEditNotes] = useState("");

  // Modal de amortização / pagamento
  const [payingDebt, setPayingDebt] = useState(null);
  const [payAmountInput, setPayAmountInput] = useState("");
  const [payAccountId, setPayAccountId] = useState(
    (data.accounts || []).find((a) => a.type !== "credit_card")?.id || ""
  );
  const [registerInTransactions, setRegisterInTransactions] = useState(false);

  const debts = data.debts || [];

  const summary = useMemo(() => {
    let totalDebtCents = 0;
    let totalPaidCents = 0;
    let pausedRemainingCents = 0;
    let payingRemainingCents = 0;
    let activeCount = 0;

    debts.forEach((d) => {
      const tot = Number(d.totalCents) || 0;
      const paid = Math.min(tot, Number(d.paidCents) || 0);
      const rem = Math.max(0, tot - paid);
      totalDebtCents += tot;
      totalPaidCents += paid;
      if (rem > 0) {
        activeCount += 1;
        if ((d.status || "paused") === "paused") pausedRemainingCents += rem;
        else payingRemainingCents += rem;
      }
    });

    const remainingCents = Math.max(0, totalDebtCents - totalPaidCents);
    const overallPct =
      totalDebtCents > 0 ? Math.min(100, Math.round((totalPaidCents / totalDebtCents) * 100)) : 0;

    return {
      totalDebtCents,
      totalPaidCents,
      remainingCents,
      pausedRemainingCents,
      payingRemainingCents,
      activeCount,
      overallPct,
    };
  }, [debts]);

  const handleAddDebt = (e) => {
    e.preventDefault();
    const totalCents = toCents(totalInput);
    if (!title.trim() || totalCents <= 0) {
      alert("Informe o nome e o valor da dívida.");
      return;
    }
    const paidCents = Math.min(totalCents, toCents(paidInput));
    const newDebt = {
      id: uid(),
      title: title.trim(),
      creditor: creditor.trim(),
      categoryLabel,
      status: paidCents >= totalCents ? "paid" : statusMode,
      totalCents,
      paidCents,
      dueDate,
      interestNote: notes.trim(),
      payments: [],
      createdAt: Date.now(),
    };

    updateState(
      (prev) => ({
        ...prev,
        debts: [newDebt, ...(prev.debts || [])],
      }),
      `Cadastrou dívida: ${newDebt.title} (${formatBRL(totalCents)})`
    );

    setTitle("");
    setCreditor("");
    setTotalInput("");
    setPaidInput("");
    setDueDate("");
    setNotes("");
    setStatusMode("paused");
    setShowForm(false);
    onToast?.("Dívida registrada (não entra nas despesas do mês)");
  };

  const toggleDebtStatus = (debt) => {
    const remaining = Math.max(0, (debt.totalCents || 0) - (debt.paidCents || 0));
    if (remaining === 0) return;
    const nextStatus = (debt.status || "paused") === "paused" ? "paying" : "paused";
    updateState(
      (prev) => ({
        ...prev,
        debts: (prev.debts || []).map((d) =>
          d.id === debt.id ? { ...d, status: nextStatus } : d
        ),
      }),
      `Alterou status da dívida "${debt.title}"`
    );
  };

  const startEditDebt = (debt) => {
    setEditingDebtId(debt.id);
    setEditTotalInput(String(fromCents(debt.totalCents || 0)).replace(".", ","));
    setEditNotes(debt.interestNote || "");
  };

  const saveEditDebt = (debtId) => {
    const nextTotal = toCents(editTotalInput);
    if (nextTotal <= 0) return;
    updateState(
      (prev) => ({
        ...prev,
        debts: (prev.debts || []).map((d) =>
          d.id === debtId
            ? {
                ...d,
                totalCents: nextTotal,
                interestNote: editNotes.trim(),
              }
            : d
        ),
      }),
      "Atualizou valor da dívida"
    );
    setEditingDebtId(null);
    onToast?.("Dívida atualizada");
  };

  const openPayModal = (debt) => {
    const remaining = Math.max(0, (debt.totalCents || 0) - (debt.paidCents || 0));
    setPayingDebt(debt);
    setPayAmountInput(String(fromCents(remaining)).replace(".", ","));
    setRegisterInTransactions(false);
  };

  const handleConfirmPayment = (e) => {
    e.preventDefault();
    if (!payingDebt) return;
    const payCents = toCents(payAmountInput);
    if (payCents <= 0) return;

    const txId = registerInTransactions ? uid() : null;
    const paymentRecord = {
      id: uid(),
      amountCents: payCents,
      date: todayISO,
      accountId: registerInTransactions ? payAccountId : null,
      transactionId: txId,
    };

    const expenseCat =
      (data.categories || []).find((c) => c.type === "expense")?.id || null;

    updateState(
      (prev) => {
        const nextDebts = (prev.debts || []).map((d) => {
          if (d.id !== payingDebt.id) return d;
          const nextPaid = Math.min(d.totalCents, (d.paidCents || 0) + payCents);
          return {
            ...d,
            paidCents: nextPaid,
            status: nextPaid >= d.totalCents ? "paid" : d.status || "paying",
            payments: [paymentRecord, ...(d.payments || [])],
          };
        });

        let nextTxs = prev.transactions || [];
        if (registerInTransactions && txId) {
          nextTxs = [
            {
              id: txId,
              type: "expense",
              description: `Pagamento Dívida: ${payingDebt.title}`,
              amountCents: payCents,
              date: todayISO,
              accountId: payAccountId,
              categoryId: expenseCat,
              paymentMethod: "Pix",
              status: "confirmed",
              reconciled: false,
              notes: payingDebt.creditor ? `Credor: ${payingDebt.creditor}` : "",
              splits: [],
              createdAt: Date.now(),
            },
            ...nextTxs,
          ];
        }

        return { ...prev, debts: nextDebts, transactions: nextTxs };
      },
      `Abateu ${formatBRL(payCents)} na dívida "${payingDebt.title}"`
    );

    setPayingDebt(null);
    onToast?.(
      registerInTransactions
        ? "Pagamento registrado e descontado da conta"
        : "Valor abatido da dívida (sem mexer nas despesas)"
    );
  };

  const handleUndoLastPayment = (debt) => {
    const lastPay = (debt.payments || [])[0];
    if (!lastPay) return;

    updateState(
      (prev) => ({
        ...prev,
        debts: (prev.debts || []).map((d) => {
          if (d.id !== debt.id) return d;
          const nextPaid = Math.max(0, (d.paidCents || 0) - lastPay.amountCents);
          return {
            ...d,
            paidCents: nextPaid,
            status: nextPaid >= d.totalCents ? "paid" : "paused",
            payments: (d.payments || []).slice(1),
          };
        }),
        transactions: lastPay.transactionId
          ? (prev.transactions || []).filter((t) => t.id !== lastPay.transactionId)
          : prev.transactions || [],
      }),
      `Desfez pagamento de ${formatBRL(lastPay.amountCents)} em "${debt.title}"`
    );
    onToast?.("Último pagamento desfeito");
  };

  const handleDeleteDebt = (debt) => {
    if (!confirm(`Excluir a dívida "${debt.title}"?`)) return;
    updateState(
      (prev) => ({
        ...prev,
        debts: (prev.debts || []).filter((d) => d.id !== debt.id),
      }),
      `Excluiu dívida: ${debt.title}`
    );
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#18181B] dark:text-[#ECECEF]">
            Dívidas & Passivos
          </h1>
          <p className="text-xs text-zinc-600 dark:text-[#909BAE] mt-0.5">
            Controle separado das suas despesas mensais — ideal para acompanhar dívidas em aberto (como cartão atrasado) sem bagunçar o saldo do mês.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
          Nova dívida
        </button>
      </div>

      {/* Aviso informativo claro */}
      <div className="surface-subtle px-4 py-3 flex items-start gap-2.5 text-xs text-zinc-700 dark:text-zinc-300">
        <Info className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" strokeWidth={1.75} />
        <span>
          As dívidas cadastradas aqui <strong>não entram nas despesas do mês, no orçamento nem no saldo projetado</strong>. Elas só descontam da sua conta se você registrar um pagamento e marcar explicitamente essa opção.
        </span>
      </div>

      {/* Resumo Consolidado */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="surface-card p-5">
          <span className="text-xs font-medium text-zinc-500 block">
            Total em aberto
          </span>
          <div className="text-2xl font-semibold tabular-nums text-rose-700 dark:text-rose-400 mt-1">
            {formatBRL(summary.remainingCents, hideValues)}
          </div>
          <span className="text-xs text-zinc-500 mt-1 block">
            {summary.activeCount} dívida(s) ativa(s) • fora das despesas
          </span>
        </div>

        <div className="surface-card p-5">
          <span className="text-xs font-medium text-zinc-500 block">
            Não pagando agora
          </span>
          <div className="text-2xl font-semibold tabular-nums text-[#18181B] dark:text-[#ECECEF] mt-1">
            {formatBRL(summary.pausedRemainingCents, hideValues)}
          </div>
          <span className="text-xs text-zinc-500 mt-1 block">
            Em acompanhamento / aguardando acordo
          </span>
        </div>

        <div className="surface-card p-5 flex flex-col justify-between">
          <div>
            <span className="text-xs font-medium text-zinc-500 block">
              Já abatido / quitado
            </span>
            <div className="text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
              {formatBRL(summary.totalPaidCents, hideValues)}
            </div>
          </div>
          <div className="mt-2 space-y-1">
            <div className="w-full h-1.5 bg-stone-200 dark:bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all"
                style={{ width: `${summary.overallPct}%` }}
              />
            </div>
            <span className="text-xs text-zinc-500 tabular-nums">
              {summary.overallPct}% de {formatBRL(summary.totalDebtCents, hideValues)}
            </span>
          </div>
        </div>
      </div>

      {/* Formulário Nova Dívida */}
      {showForm && (
        <form
          onSubmit={handleAddDebt}
          className="surface-card p-5 space-y-4 text-xs"
        >
          <h3 className="font-semibold text-sm text-[#18181B] dark:text-[#ECECEF]">
            Registrar dívida (fora das despesas mensais)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-medium text-zinc-600 dark:text-[#909BAE] block mb-1">
                Nome da dívida
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Cartão Nubank, Empréstimo..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-base w-full px-3 py-2"
              />
            </div>

            <div>
              <label className="font-medium text-zinc-600 dark:text-[#909BAE] block mb-1">
                Instituição / Credor
              </label>
              <input
                type="text"
                placeholder="Ex: Nubank, Inter, Serasa..."
                value={creditor}
                onChange={(e) => setCreditor(e.target.value)}
                className="input-base w-full px-3 py-2"
              />
            </div>

            <div>
              <label className="font-medium text-zinc-600 dark:text-[#909BAE] block mb-1">
                Situação atual
              </label>
              <select
                value={statusMode}
                onChange={(e) => setStatusMode(e.target.value)}
                className="input-base w-full px-3 py-2"
              >
                <option value="paused">Não estou pagando agora</option>
                <option value="paying">Em acordo / Pagando aos poucos</option>
              </select>
            </div>

            <div>
              <label className="font-medium text-zinc-600 dark:text-[#909BAE] block mb-1">
                Valor atual da dívida (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder="0,00"
                value={totalInput}
                onChange={(e) => setTotalInput(e.target.value)}
                className="input-base w-full px-3 py-2 font-semibold tabular-nums"
              />
            </div>

            <div>
              <label className="font-medium text-zinc-600 dark:text-[#909BAE] block mb-1">
                Valor já pago (opcional, R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={paidInput}
                onChange={(e) => setPaidInput(e.target.value)}
                className="input-base w-full px-3 py-2 tabular-nums"
              />
            </div>

            <div>
              <label className="font-medium text-zinc-600 dark:text-[#909BAE] block mb-1">
                Tipo
              </label>
              <select
                value={categoryLabel}
                onChange={(e) => setCategoryLabel(e.target.value)}
                className="input-base w-full px-3 py-2"
              >
                <option value="Cartão / Banco">Cartão / Banco</option>
                <option value="Empréstimo">Empréstimo</option>
                <option value="Acordo / Negociação">Acordo / Negociação</option>
                <option value="Pessoal / Familiar">Pessoal / Familiar</option>
                <option value="Outro">Outro</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="font-medium text-zinc-600 dark:text-[#909BAE] block mb-1">
                Observação (opcional)
              </label>
              <input
                type="text"
                placeholder="Ex: Aguardando proposta de desconto no app ou Feirão Limpa Nome..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input-base w-full px-3 py-2"
              />
            </div>

            <div>
              <label className="font-medium text-zinc-600 dark:text-[#909BAE] block mb-1">
                Data referência / venc. (opcional)
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="input-base w-full px-3 py-2 tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Cancelar
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-xs">
              Salvar dívida
            </button>
          </div>
        </form>
      )}

      {/* Lista de Dívidas */}
      {debts.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-2">
          <HandCoins className="w-7 h-7 text-zinc-400 mx-auto" strokeWidth={1.5} />
          <h3 className="text-sm font-semibold text-[#18181B] dark:text-[#ECECEF]">
            Nenhuma dívida cadastrada
          </h3>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Cadastre dívidas em aberto (como Nubank ou empréstimos) para manter visibilidade do total sem afetar suas despesas nem o saldo do mês.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {debts.map((debt) => {
            const remaining = Math.max(0, (debt.totalCents || 0) - (debt.paidCents || 0));
            const isPaidOff = remaining === 0;
            const effStatus = isPaidOff ? "paid" : debt.status || "paused";
            const meta = STATUS_META[effStatus] || STATUS_META.paused;
            const pct =
              debt.totalCents > 0
                ? Math.min(100, Math.round(((debt.paidCents || 0) / debt.totalCents) * 100))
                : 0;
            const hasPayments = (debt.payments || []).length > 0;
            const isEditing = editingDebtId === debt.id;

            return (
              <div
                key={debt.id}
                className="surface-card p-5 space-y-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-sm text-[#18181B] dark:text-[#ECECEF] truncate">
                        {debt.title}
                      </h3>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${meta.pill}`}
                      >
                        {meta.label}
                      </span>
                      {!isPaidOff && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-stone-100 dark:bg-[#1D212B] text-zinc-500 border border-stone-200 dark:border-[#252A36]">
                          Fora das despesas
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500 mt-1.5">
                      {debt.creditor && (
                        <span className="inline-flex items-center gap-1">
                          <Landmark className="w-3.5 h-3.5" strokeWidth={1.5} />
                          {debt.creditor}
                        </span>
                      )}
                      {debt.dueDate && (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <CalendarIcon className="w-3.5 h-3.5" strokeWidth={1.5} />
                          {formatDateBR(debt.dueDate)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditDebt(debt)}
                      className="p-1.5 rounded-md text-zinc-400 hover:text-[#18181B] dark:hover:text-white hover:bg-stone-100 dark:hover:bg-[#232836]"
                      title="Atualizar valor ou observação"
                    >
                      <Edit3 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDebt(debt)}
                      className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                      title="Excluir dívida"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="surface-subtle p-3 space-y-2.5 text-xs">
                    <div>
                      <label className="text-zinc-500 block mb-1">Atualizar valor total (R$)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={editTotalInput}
                        onChange={(e) => setEditTotalInput(e.target.value)}
                        className="input-base bg-white dark:bg-[#14171E] w-full px-2.5 py-1.5 font-semibold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-500 block mb-1">Observação</label>
                      <input
                        type="text"
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        className="input-base bg-white dark:bg-[#14171E] w-full px-2.5 py-1.5"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingDebtId(null)}
                        className="btn-secondary px-3 py-1 text-xs"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEditDebt(debt.id)}
                        className="btn-primary px-3 py-1 text-xs"
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                ) : (
                  debt.interestNote && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      {debt.interestNote}
                    </p>
                  )
                )}

                {/* Valores e Progresso */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs tabular-nums">
                    <span className="text-zinc-500">
                      Em aberto:{" "}
                      <strong className={isPaidOff ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}>
                        {formatBRL(remaining, hideValues)}
                      </strong>
                    </span>
                    <span className="text-zinc-500">
                      Total: <strong className="text-[#18181B] dark:text-[#ECECEF]">{formatBRL(debt.totalCents, hideValues)}</strong>
                    </span>
                  </div>

                  <div className="w-full h-2 bg-stone-200 dark:bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isPaidOff ? "bg-emerald-600" : "bg-[#18181B] dark:bg-[#C6F432]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex justify-between text-xs text-zinc-500 tabular-nums">
                    <span>Pago: {formatBRL(debt.paidCents || 0, hideValues)} ({pct}%)</span>
                  </div>
                </div>

                {/* Rodapé de ações */}
                <div className="pt-3 border-t border-stone-200 dark:border-[#252A36] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {!isPaidOff && (
                      <button
                        type="button"
                        onClick={() => toggleDebtStatus(debt)}
                        className="btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1"
                        title="Alternar entre 'Não pagando agora' e 'Em acordo / Pagando'"
                      >
                        {effStatus === "paused" ? (
                          <>
                            <PlayCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
                            Marcar em acordo
                          </>
                        ) : (
                          <>
                            <PauseCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
                            Pausar
                          </>
                        )}
                      </button>
                    )}

                    {hasPayments && (
                      <button
                        type="button"
                        onClick={() => handleUndoLastPayment(debt)}
                        className="btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1"
                      >
                        <Undo2 className="w-3 h-3" strokeWidth={1.5} />
                        Desfazer pagto
                      </button>
                    )}
                  </div>

                  {!isPaidOff ? (
                    <button
                      type="button"
                      onClick={() => openPayModal(debt)}
                      className="btn-primary px-3 py-1.5 text-xs"
                    >
                      Abater / Quitar
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Quitada
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Abater / Registrar Pagamento */}
      {payingDebt && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setPayingDebt(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="surface-card max-w-md w-full p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-[#18181B] dark:text-[#ECECEF]">
                Abater dívida: {payingDebt.title}
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
                Em aberto:{" "}
                <strong>
                  {formatBRL(
                    Math.max(0, (payingDebt.totalCents || 0) - (payingDebt.paidCents || 0)),
                    hideValues
                  )}
                </strong>
              </p>
            </div>

            <form onSubmit={handleConfirmPayment} className="space-y-3 text-xs">
              <div>
                <label className="font-medium text-zinc-600 dark:text-[#909BAE] block mb-1">
                  Valor pago / negociado (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="input-base w-full px-3 py-2.5 text-sm font-semibold tabular-nums"
                />
              </div>

              <label className="flex items-start gap-2 text-zinc-700 dark:text-zinc-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={registerInTransactions}
                  onChange={(e) => setRegisterInTransactions(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Lançar também como despesa e descontar do saldo de uma conta (deixe desmarcado para só abater aqui sem mexer nas despesas do mês)
                </span>
              </label>

              {registerInTransactions && (
                <div>
                  <label className="font-medium text-zinc-600 dark:text-[#909BAE] block mb-1">
                    Conta de saída
                  </label>
                  <select
                    value={payAccountId}
                    onChange={(e) => setPayAccountId(e.target.value)}
                    className="input-base w-full px-3 py-2.5"
                  >
                    {(data.accounts || [])
                      .filter((a) => a.type !== "credit_card")
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setPayingDebt(null)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Cancelar
                </button>
                <button type="submit" className="btn-primary px-5 py-2 text-xs">
                  Confirmar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
