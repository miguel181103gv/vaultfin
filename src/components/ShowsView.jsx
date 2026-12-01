import React, { useState, useMemo, useEffect } from "react";
import {
  Calendar as CalendarIcon,
  MapPin,
  Clock,
  FileText,
  Plus,
  Trash2,
  ShieldAlert,
  Check,
  X,
  Undo2,
  Paperclip,
  Printer,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Wallet,
  Users,
} from "lucide-react";
import { formatBRL, toCents, fromCents, computeGigNetCents } from "../domain/money";
import { formatDateBR, getTodayISO, uid } from "../domain/dates";
import { getEffectiveGigStatus } from "../domain/financeEngine";
import { validateGigInput } from "../domain/quickEntry";
import { parseScheduleText, buildGigsFromParsedText } from "../domain/scheduleTextParser";
import { saveLocalAttachment, getLocalAttachment } from "../utils/storage";

const SHORT_MONTHS_UPPER = [
  "JAN", "FEV", "MAR", "ABR", "MAI", "JUN",
  "JUL", "AGO", "SET", "OUT", "NOV", "DEZ",
];

const GIG_STATUS_META = {
  needs_confirmation: {
    label: "Confirmar show",
    dot: "bg-amber-600",
    pill: "bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
  },
  receivable: {
    label: "A receber",
    dot: "bg-amber-500",
    pill: "bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
  },
  confirmed: {
    label: "Confirmado",
    dot: "bg-emerald-600",
    pill: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30",
  },
  tentative: {
    label: "A confirmar",
    dot: "bg-zinc-400",
    pill: "bg-stone-100 dark:bg-[#1D212B] text-zinc-700 dark:text-zinc-300 border-stone-200 dark:border-[#252A36]",
  },
  paid: {
    label: "Recebido",
    dot: "bg-emerald-600",
    pill: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30",
  },
  cancelled: {
    label: "Cancelado",
    dot: "bg-zinc-400",
    pill: "bg-stone-100 dark:bg-[#1D212B] text-zinc-500 border-stone-200 dark:border-[#252A36]",
  },
};

export default function ShowsView({
  data,
  financials,
  selectedMonth,
  hideValues,
  initialSelectedGigId = null,
  onClearInitialGig,
  updateState,
  onToast,
}) {
  const todayISO = getTodayISO();
  const [filterTab, setFilterTab] = useState("active"); // active | pending_action | confirmed | tentative | paid
  const [showAddForm, setShowAddForm] = useState(false);
  const [showImportText, setShowImportText] = useState(false);
  const [importTextRaw, setImportTextRaw] = useState("");
  const [importDefaultFee, setImportDefaultFee] = useState("");
  const [importReplaceAll, setImportReplaceAll] = useState(false);

  // Novo show manual
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState("");
  const [date, setDate] = useState(todayISO);
  const [time, setTime] = useState("21:00");
  const [location, setLocation] = useState("");
  const [contractor, setContractor] = useState("");
  const [feeInput, setFeeInput] = useState("");
  const [confirmation, setConfirmation] = useState("confirmed");
  const [formError, setFormError] = useState("");

  // Painel lateral de detalhe do show
  const [drawerGigId, setDrawerGigId] = useState(initialSelectedGigId);
  const [drawerDraft, setDrawerDraft] = useState(null);
  const [drawerAttachment, setDrawerAttachment] = useState(null);
  const [printingGig, setPrintingGig] = useState(null);

  // Modal rápido de recebimento
  const [confirmingGig, setConfirmingGig] = useState(null);
  const [receivedInput, setReceivedInput] = useState("");
  const [receivedAccountId, setReceivedAccountId] = useState(
    (data.accounts || []).find((a) => a.type !== "credit_card")?.id || ""
  );
  const [confirmMode, setConfirmMode] = useState("paid"); // paid | receivable
  const [confirmError, setConfirmError] = useState("");

  const gigs = data.gigs || [];

  useEffect(() => {
    if (initialSelectedGigId) {
      setDrawerGigId(initialSelectedGigId);
      onClearInitialGig?.();
    }
  }, [initialSelectedGigId, onClearInitialGig]);

  const activeGigForDrawer = useMemo(
    () => gigs.find((g) => g.id === drawerGigId) || null,
    [gigs, drawerGigId]
  );

  useEffect(() => {
    if (!activeGigForDrawer) {
      setDrawerDraft(null);
      setDrawerAttachment(null);
      return;
    }
    setDrawerDraft({
      title: activeGigForDrawer.title || "",
      format: activeGigForDrawer.format || "",
      date: activeGigForDrawer.date || todayISO,
      time: activeGigForDrawer.time || "",
      location: activeGigForDrawer.location || "",
      contractor: activeGigForDrawer.contractor || "",
      feeInput: activeGigForDrawer.feeCents
        ? String(fromCents(activeGigForDrawer.feeCents)).replace(".", ",")
        : "",
      depositInput: activeGigForDrawer.depositCents
        ? String(fromCents(activeGigForDrawer.depositCents)).replace(".", ",")
        : "",
      costsInput: activeGigForDrawer.costsCents
        ? String(fromCents(activeGigForDrawer.costsCents)).replace(".", ",")
        : "",
      splitCount: activeGigForDrawer.splitCount || 1,
      status: activeGigForDrawer.status || "scheduled",
      confirmation: activeGigForDrawer.confirmation || "confirmed",
      notes: activeGigForDrawer.notes || "",
    });
    if (activeGigForDrawer.hasAttachment) {
      getLocalAttachment(`gig_${activeGigForDrawer.id}`).then((att) =>
        setDrawerAttachment(att)
      );
    } else {
      setDrawerAttachment(null);
    }
  }, [activeGigForDrawer, todayISO]);

  const nonCancelledGigs = useMemo(
    () => gigs.filter((g) => g.status !== "cancelled" && g.date >= todayISO),
    [gigs, todayISO]
  );

  const counts = useMemo(() => {
    let pendingAction = 0;
    let confirmed = 0;
    let tentative = 0;
    let paid = 0;
    let active = 0;
    nonCancelledGigs.forEach((g) => {
      const st = getEffectiveGigStatus(g, todayISO);
      if (st === "needs_confirmation" || st === "receivable") pendingAction += 1;
      if (st === "confirmed") confirmed += 1;
      if (st === "tentative") tentative += 1;
      if (st === "paid") paid += 1;
      if (st !== "paid") active += 1;
    });
    return { active, pendingAction, confirmed, tentative, paid };
  }, [nonCancelledGigs, todayISO]);

  const filteredGigs = useMemo(() => {
    return nonCancelledGigs
      .filter((g) => {
        const st = getEffectiveGigStatus(g, todayISO);
        if (filterTab === "pending_action") {
          return st === "needs_confirmation" || st === "receivable" || (st !== "paid" && (g.feeCents || 0) <= 0);
        }
        if (filterTab === "confirmed") return st === "confirmed";
        if (filterTab === "tentative") return st === "tentative";
        if (filterTab === "paid") return st === "paid";
        return st !== "paid";
      })
      .sort((a, b) =>
        filterTab === "paid"
          ? b.date.localeCompare(a.date)
          : a.date.localeCompare(b.date)
      );
  }, [nonCancelledGigs, filterTab, todayISO]);

  // Resumo por contratante (histórico)
  const contractorStats = useMemo(() => {
    const map = {};
    nonCancelledGigs.forEach((g) => {
      const name = (g.contractor || "").trim();
      if (!name) return;
      if (!map[name]) {
        map[name] = { name, count: 0, totalCents: 0, pendingCount: 0 };
      }
      map[name].count += 1;
      map[name].totalCents += Number(g.feeCents) || 0;
      if (g.status === "receivable") map[name].pendingCount += 1;
    });
    return Object.values(map)
      .sort((a, b) => b.totalCents - a.totalCents)
      .slice(0, 4);
  }, [nonCancelledGigs]);

  const handleAddGig = (e) => {
    e.preventDefault();
    const feeCents = toCents(feeInput);
    const candidate = {
      title: title.trim(),
      date,
      feeCents,
      costsCents: 0,
    };
    const validation = validateGigInput(candidate);
    if (!validation.valid) {
      setFormError(validation.errors[0]);
      return;
    }
    setFormError("");

    const newGig = {
      id: uid(),
      googleEventId: null,
      title: title.trim(),
      format: format.trim(),
      date,
      time,
      location: location.trim(),
      contractor: contractor.trim(),
      feeCents,
      depositCents: 0,
      costsCents: 0,
      splitCount: 1,
      myShareCents: null,
      status: "scheduled",
      confirmation,
      manualOverride: true,
      needsValuePrompt: feeCents === 0,
      notes: "",
      transactionId: null,
      hasAttachment: false,
      createdAt: Date.now(),
    };
    updateState(
      (prev) => ({ ...prev, gigs: [newGig, ...(prev.gigs || [])] }),
      `Adicionou show: ${newGig.title}`
    );
    setTitle("");
    setFormat("");
    setLocation("");
    setContractor("");
    setFeeInput("");
    setShowAddForm(false);
    onToast?.("Show adicionado à agenda");
  };

  const openConfirmGigModal = (gig, mode = "paid") => {
    const { remainingCents, myGrossCents } = computeGigNetCents(gig);
    const defaultVal = remainingCents > 0 ? remainingCents : myGrossCents;
    setConfirmingGig(gig);
    setConfirmMode(mode);
    setConfirmError("");
    setReceivedInput(defaultVal > 0 ? String(fromCents(defaultVal)).replace(".", ",") : "");
  };

  const handleConfirmGigSubmit = (e) => {
    e.preventDefault();
    if (!confirmingGig) return;
    const realFeeCents = toCents(receivedInput);
    if (confirmMode === "paid" && realFeeCents <= 0) {
      setConfirmError("Informe o valor recebido pelo show.");
      return;
    }

    const txId = confirmMode === "paid" ? uid() : null;
    const showsCat =
      (data.categories || []).find((c) => c.id === "cat_shows" || c.type === "income")?.id || null;

    updateState(
      (prev) => {
        const nextGigs = (prev.gigs || []).map((g) =>
          g.id === confirmingGig.id
            ? {
                ...g,
                feeCents:
                  realFeeCents > 0 && (g.splitCount || 1) === 1
                    ? realFeeCents
                    : g.feeCents || realFeeCents,
                status: confirmMode,
                confirmation: "confirmed",
                manualOverride: true,
                needsValuePrompt: false,
                transactionId: txId || g.transactionId,
              }
            : g
        );

        let nextTxs = prev.transactions || [];
        if (confirmMode === "paid") {
          nextTxs = [
            {
              id: txId,
              type: "income",
              description: `Cachê: ${confirmingGig.title}`,
              amountCents: realFeeCents,
              date: getTodayISO(),
              accountId: receivedAccountId,
              categoryId: showsCat,
              paymentMethod: "Pix",
              status: "confirmed",
              reconciled: false,
              notes: [confirmingGig.format, confirmingGig.location, confirmingGig.contractor]
                .filter(Boolean)
                .join(" • "),
              splits: [],
              createdAt: Date.now(),
            },
            ...nextTxs,
          ];
        }

        return { ...prev, gigs: nextGigs, transactions: nextTxs };
      },
      confirmMode === "paid"
        ? `Recebeu cachê do show "${confirmingGig.title}" (${formatBRL(realFeeCents)})`
        : `Marcou show "${confirmingGig.title}" como A receber`
    );

    setConfirmingGig(null);
    onToast?.(
      confirmMode === "paid"
        ? "Cachê registrado no caixa"
        : "Show movido para A receber"
    );
  };

  const handleMarkReceivableQuick = (gig) => {
    updateState(
      (prev) => ({
        ...prev,
        gigs: (prev.gigs || []).map((g) =>
          g.id === gig.id
            ? { ...g, status: "receivable", confirmation: "confirmed", manualOverride: true }
            : g
        ),
      }),
      `Marcou show "${gig.title}" como A receber`
    );
    onToast?.(`"${gig.title}" marcado como A receber`);
  };

  const handleUndoReceived = (gig) => {
    updateState(
      (prev) => ({
        ...prev,
        gigs: (prev.gigs || []).map((g) =>
          g.id === gig.id ? { ...g, status: "scheduled", transactionId: null } : g
        ),
        transactions: gig.transactionId
          ? (prev.transactions || []).filter((t) => t.id !== gig.transactionId)
          : prev.transactions || [],
      }),
      `Desfez recebimento do show "${gig.title}"`
    );
    onToast?.(`Recebimento de "${gig.title}" desfeito`);
  };

  const handleCancelGig = (gig) => {
    if (!confirm(`Cancelar o show "${gig.title}" e removê-lo da projeção?`)) return;
    updateState(
      (prev) => ({
        ...prev,
        gigs: (prev.gigs || []).map((g) =>
          g.id === gig.id
            ? { ...g, status: "cancelled", needsCancelConfirm: false, manualOverride: true }
            : g
        ),
      }),
      `Cancelou show: ${gig.title}`
    );
    if (drawerGigId === gig.id) setDrawerGigId(null);
    onToast?.(`Show "${gig.title}" cancelado`);
  };

  const handleSaveDrawer = (e) => {
    e.preventDefault();
    if (!activeGigForDrawer || !drawerDraft) return;
    const feeCents = toCents(drawerDraft.feeInput);
    const depositCents = toCents(drawerDraft.depositInput);
    const costsCents = toCents(drawerDraft.costsInput);
    const splitCount = Math.max(1, Math.min(20, Number(drawerDraft.splitCount) || 1));

    const validation = validateGigInput({
      title: drawerDraft.title,
      date: drawerDraft.date,
      feeCents,
      costsCents,
    });
    if (!validation.valid) {
      onToast?.(validation.errors[0]);
      return;
    }

    updateState(
      (prev) => ({
        ...prev,
        gigs: (prev.gigs || []).map((g) =>
          g.id === activeGigForDrawer.id
            ? {
                ...g,
                title: drawerDraft.title.trim(),
                format: drawerDraft.format.trim(),
                date: drawerDraft.date,
                time: drawerDraft.time,
                location: drawerDraft.location.trim(),
                contractor: drawerDraft.contractor.trim(),
                feeCents,
                depositCents,
                costsCents,
                splitCount,
                status: drawerDraft.status,
                confirmation: drawerDraft.confirmation,
                notes: drawerDraft.notes,
                manualOverride: true,
                needsValuePrompt: feeCents === 0,
              }
            : g
        ),
      }),
      `Atualizou show: ${drawerDraft.title.trim()}`
    );
    onToast?.("Show atualizado");
    setDrawerGigId(null);
  };

  const handleDrawerAttachment = (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeGigForDrawer) return;
    const reader = new FileReader();
    reader.onload = async () => {
      await saveLocalAttachment(`gig_${activeGigForDrawer.id}`, reader.result, file.name);
      setDrawerAttachment({ dataUrl: reader.result, fileName: file.name });
      updateState((prev) => ({
        ...prev,
        gigs: (prev.gigs || []).map((g) =>
          g.id === activeGigForDrawer.id ? { ...g, hasAttachment: true } : g
        ),
      }));
      onToast?.("Anexo salvo localmente");
    };
    reader.readAsDataURL(file);
  };

  const drawerLiveCalc = useMemo(() => {
    if (!drawerDraft) return null;
    return computeGigNetCents({
      feeCents: toCents(drawerDraft.feeInput),
      depositCents: toCents(drawerDraft.depositInput),
      costsCents: toCents(drawerDraft.costsInput),
      splitCount: Math.max(1, Number(drawerDraft.splitCount) || 1),
    });
  }, [drawerDraft]);

  const parsedTextPreview = useMemo(() => {
    if (!importTextRaw.trim()) return [];
    return parseScheduleText(importTextRaw, {
      todayISO,
      defaultFeeCents: toCents(importDefaultFee),
    });
  }, [importTextRaw, importDefaultFee, todayISO]);

  const handleImportTextSubmit = (e) => {
    e.preventDefault();
    if (parsedTextPreview.length === 0) return;

    let addedCount = 0;
    let skippedCount = 0;

    updateState(
      (prev) => {
        const baseGigs = importReplaceAll ? [] : prev.gigs || [];
        const res = buildGigsFromParsedText(baseGigs, parsedTextPreview, {
          skipDuplicates: !importReplaceAll,
        });
        addedCount = res.addedCount;
        skippedCount = res.skippedCount;
        return {
          ...prev,
          gigs: res.gigs,
        };
      },
      `Importou ${parsedTextPreview.length} show(s) por texto`
    );

    setImportTextRaw("");
    setImportDefaultFee("");
    setImportReplaceAll(false);
    setShowImportText(false);
    onToast?.(
      skippedCount > 0
        ? `${addedCount} show(s) importado(s) (${skippedCount} já existiam)`
        : `${addedCount} show(s) importado(s) com sucesso!`
    );
  };

  const handleClearAllGigs = () => {
    if ((data.gigs || []).length === 0) return;
    if (!confirm("Remover todos os shows cadastrados? Você poderá importar ou cadastrar de novo depois.")) {
      return;
    }
    updateState(
      (prev) => ({
        ...prev,
        gigs: [],
      }),
      "Removeu todos os shows cadastrados"
    );
    onToast?.("Todos os shows foram removidos.");
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#18181B] dark:text-[#ECECEF]">
            Shows
          </h1>
          <p className="text-xs text-zinc-600 dark:text-[#909BAE] mt-0.5">
            Cole sua agenda em texto ou adicione shows manualmente — sem precisar conectar o Google Calendar.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(data.gigs || []).length > 0 && (
            <button
              type="button"
              onClick={handleClearAllGigs}
              className="btn-secondary px-3 py-2 text-xs text-rose-700 dark:text-rose-400 hover:border-rose-300"
              title="Remover todos os shows cadastrados"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              Limpar shows
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowImportText((v) => !v);
              if (!showImportText) setShowAddForm(false);
            }}
            className="btn-secondary px-3.5 py-2 text-xs"
          >
            <FileText className="w-3.5 h-3.5" strokeWidth={1.5} />
            Importar por texto
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAddForm((v) => !v);
              if (!showAddForm) setShowImportText(false);
            }}
            className="btn-primary px-3.5 py-2 text-xs"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
            Adicionar show
          </button>
        </div>
      </div>

      {/* Painel Importar Agenda por Texto */}
      {showImportText && (
        <form onSubmit={handleImportTextSubmit} className="surface-card p-5 space-y-4 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#18181B] dark:text-[#ECECEF]">
                Importar agenda por texto
              </h2>
              <p className="text-xs text-zinc-500 dark:text-[#909BAE] mt-0.5">
                Cole sua lista de shows com mês/ano e datas (ex: <code>Dezembro de 2026</code> e linhas <code>- 02/12 (Quarta-feira): Nome do show</code>).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowImportText(false)}
              className="text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 p-1"
              aria-label="Fechar importação"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          <textarea
            rows={7}
            value={importTextRaw}
            onChange={(e) => setImportTextRaw(e.target.value)}
            placeholder={"Dezembro de 2026\n- 02/12 (Quarta-feira): Inauguração clínica (solo) – 8h\n- 04/12 (Sexta-feira): Toninho\nJaneiro de 2027\n- 01/01 (Sexta-feira): Fazenda Angico / Sabrina (trio)"}
            className="input-base w-full p-3 font-mono text-xs leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <label className="text-zinc-600 dark:text-[#909BAE] font-medium">
                  Cachê padrão (opcional):
                </label>
                <div className="flex items-center gap-1 input-base px-2.5 py-1.5 w-28">
                  <span className="text-zinc-500">R$</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={importDefaultFee}
                    onChange={(e) => setImportDefaultFee(e.target.value)}
                    className="w-full bg-transparent font-semibold tabular-nums focus:outline-none"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={importReplaceAll}
                  onChange={(e) => setImportReplaceAll(e.target.checked)}
                />
                Substituir shows já cadastrados
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowImportText(false)}
                className="btn-secondary px-3.5 py-2 text-xs"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={parsedTextPreview.length === 0}
                className="btn-primary px-4 py-2 text-xs disabled:opacity-40"
              >
                Importar {parsedTextPreview.length > 0 ? `${parsedTextPreview.length} show(s)` : "shows"}
              </button>
            </div>
          </div>

          {parsedTextPreview.length > 0 && (
            <div className="surface-subtle p-3 space-y-2">
              <div className="font-semibold text-[#18181B] dark:text-[#ECECEF]">
                Prévia detectada ({parsedTextPreview.length} show{parsedTextPreview.length === 1 ? "" : "s"})
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-stone-200/80 dark:divide-[#252A36]">
                {parsedTextPreview.map((item, idx) => (
                  <div key={`${item.date}_${idx}`} className="py-1.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-200 shrink-0">
                        {formatDateBR(item.date)}
                      </span>
                      <span className="truncate text-[#18181B] dark:text-[#ECECEF]">
                        {item.title}
                      </span>
                    </div>
                    <span className="tabular-nums font-medium shrink-0 text-emerald-700 dark:text-emerald-400">
                      {item.feeCents > 0 ? formatBRL(item.feeCents, hideValues) : "Sem valor"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      )}

      {/* Faixa de Métricas Unificada (Editorial) */}
      <div className="surface-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-stone-200 dark:divide-[#2E2E34]">
        <div className="p-4">
          <div className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
            Confirmado ({selectedMonth})
          </div>
          <div className="text-xl font-semibold tabular-nums text-[#18181B] dark:text-[#ECECEF] mt-1">
            {formatBRL(financials.gigsConfirmedProjectedMonthCents + financials.gigsReceivableMonthCents, hideValues)}
          </div>
          <div className="text-xs text-zinc-500 dark:text-[#586171] dark:text-[#909BAE] mt-0.5 tabular-nums">
            Já recebido: {formatBRL(financials.gigsRealizedMonthCents, hideValues)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
            A confirmar ({selectedMonth})
          </div>
          <div className="text-xl font-semibold tabular-nums text-zinc-700 dark:text-zinc-300 mt-1">
            {formatBRL(financials.gigsMaybeProjectedMonthCents, hideValues)}
          </div>
          <div className="text-xs text-zinc-500 dark:text-[#586171] dark:text-[#909BAE] mt-0.5">
            {data.settings?.includeMaybeGigs ? "Incluído na projeção" : "Fora da projeção conservadora"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
            A receber
          </div>
          <div className="text-xl font-semibold tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            {formatBRL(financials.gigsReceivableCents, hideValues)}
          </div>
          <div className="text-xs text-zinc-500 dark:text-[#586171] dark:text-[#909BAE] mt-0.5">
            {financials.gigsReceivableCount} show(s) aguardando cair
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
            Passaram sem confirmação
          </div>
          <div className="text-xl font-semibold tabular-nums text-[#18181B] dark:text-[#ECECEF] mt-1">
            {financials.gigsNeedingConfirmation.length}
          </div>
          <div className="text-xs text-zinc-500 dark:text-[#586171] dark:text-[#909BAE] mt-0.5">
            {financials.gigsMissingValueCount > 0
              ? `${financials.gigsMissingValueCount} show(s) sem cachê`
              : "Todos com cachê informado"}
          </div>
        </div>
      </div>

      {/* Fila "Confirmar shows" (shows cuja data já passou) */}
      {financials.gigsNeedingConfirmation.length > 0 && (
        <div className="surface-card border-amber-300/80 dark:border-amber-500/30 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#18181B] dark:text-[#ECECEF]">
              <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400" strokeWidth={1.5} />
              <span>
                {financials.gigsNeedingConfirmation.length} show(s) já passaram — aconteceu? Quanto recebeu?
              </span>
            </div>
          </div>
          <div className="divide-y divide-stone-200 dark:divide-[#2E2E34]">
            {financials.gigsNeedingConfirmation.slice(0, 5).map((g) => (
              <div
                key={g.id}
                className="py-2.5 first:pt-1 last:pb-0 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setDrawerGigId(g.id)}
                  className="text-left min-w-0 hover:underline"
                >
                  <span className="font-medium text-[#18181B] dark:text-[#ECECEF]">{g.title}</span>
                  <span className="text-zinc-500 ml-2 tabular-nums">
                    {formatDateBR(g.date)}
                    {g.feeCents > 0 ? ` • ${formatBRL(g.feeCents, hideValues)}` : " • sem valor"}
                  </span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openConfirmGigModal(g, "paid")}
                    className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-medium"
                  >
                    Já caiu
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMarkReceivableQuick(g)}
                    className="btn-secondary px-2.5 py-1 text-xs"
                  >
                    Falta receber
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCancelGig(g)}
                    className="px-2 py-1 rounded-md text-zinc-500 hover:text-rose-700 dark:hover:text-rose-400"
                    title="Não aconteceu / Cancelar"
                  >
                    Cancelou
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Formulário Novo Show */}
      {showAddForm && (
        <form onSubmit={handleAddGig} className="surface-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#18181B] dark:text-[#ECECEF]">
              Novo show
            </span>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
              aria-label="Fechar formulário"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
          {formError && (
            <div className="text-xs text-rose-700 dark:text-rose-400">{formError}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-xs">
            <input
              type="text"
              required
              placeholder="Nome do show (ex: Chácara Eldorado)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input-base sm:col-span-3 px-3 py-2"
            />
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="input-base px-3 py-2 tabular-nums"
            />
            <input
              type="text"
              inputMode="decimal"
              placeholder="Cachê (R$)"
              value={feeInput}
              onChange={(e) => setFeeInput(e.target.value)}
              className="input-base px-3 py-2 tabular-nums font-medium"
            />
            <button type="submit" className="btn-primary px-3 py-2 text-xs">
              Salvar show
            </button>
          </div>
        </form>
      )}

      {/* Filtros em chips do Pipeline */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "active", label: `Ativos (${counts.active})` },
            { id: "pending_action", label: `Pendências (${counts.pendingAction})` },
            { id: "confirmed", label: `Confirmados (${counts.confirmed})` },
            { id: "tentative", label: `A confirmar (${counts.tentative})` },
            { id: "paid", label: `Recebidos (${counts.paid})` },
          ].map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className="filter-chip"
                style={{
                  backgroundColor: active ? "#0F1115" : "var(--bg-surface)",
                  color: active ? "#C6F432" : "var(--ink-secondary)",
                  boxShadow: active ? "none" : "var(--shadow-card)",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <span className="text-xs text-[var(--ink-secondary)]">
          Clique em um show para editar nome, data ou cachê
        </span>
      </div>

      {/* Grid Compacto de Shows (Cartões-Ingresso em múltiplas colunas) */}
      {filteredGigs.length === 0 ? (
        <div className="stage-card py-12 px-6 text-center space-y-2">
          <p className="text-sm font-medium text-[#18181B] dark:text-[#ECECEF]">
            Nenhum show neste filtro
          </p>
          <p className="text-xs text-zinc-500 dark:text-[#909BAE]">
            Cole sua agenda por texto ou cadastre um show manualmente.
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowImportText(true)}
              className="btn-primary px-3.5 py-2 text-xs"
            >
              <FileText className="w-3.5 h-3.5" strokeWidth={1.5} />
              Importar por texto
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="btn-secondary px-3.5 py-2 text-xs"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
              Adicionar show
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredGigs.map((gig) => {
            const eff = getEffectiveGigStatus(gig, todayISO);
            const calc = computeGigNetCents(gig);
            const dayNum = gig.date ? gig.date.slice(8, 10) : "--";
            const monthIdx = gig.date ? Number(gig.date.slice(5, 7)) - 1 : 0;
            const monthAbbr = SHORT_MONTHS_UPPER[monthIdx] || "---";

            const chip = {
              confirmed: { label: "Confirmado", bg: "var(--income-bg)", ink: "var(--income-ink)" },
              paid: { label: "Recebido", bg: "var(--accent-subtle)", ink: "var(--accent-subtle-ink)" },
              receivable: { label: "A receber", bg: "var(--warning-bg)", ink: "var(--warning-ink)" },
              needs_confirmation: { label: "Confirmar", bg: "var(--warning-bg)", ink: "var(--warning-ink)" },
              tentative: { label: "A confirmar", bg: "var(--bg-subtle)", ink: "var(--ink-secondary)" },
            }[eff] || { label: "Confirmado", bg: "var(--income-bg)", ink: "var(--income-ink)" };

            return (
              <div
                key={gig.id}
                role="button"
                tabIndex={0}
                onClick={() => setDrawerGigId(gig.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setDrawerGigId(gig.id);
                  }
                }}
                className="stage-card relative w-full text-left flex items-stretch overflow-hidden hover:-translate-y-0.5 transition-all duration-150 group cursor-pointer"
              >
                {/* Canhoto esquerdo do ingresso: Dia + Mês */}
                <div className="w-[62px] shrink-0 bg-[#0F1115] text-[#F3F5F8] flex flex-col items-center justify-center py-3 px-1.5">
                  <span className="text-[22px] leading-none font-bold tabular-nums">
                    {dayNum}
                  </span>
                  <span className="text-[11px] font-bold tracking-wider text-[#C6F432] mt-1">
                    {monthAbbr}
                  </span>
                </div>

                {/* Picote vertical de ingresso */}
                <div
                  className="relative w-0 border-l-2 border-dashed border-[var(--bg-canvas)] self-stretch"
                  aria-hidden="true"
                >
                  <span className="absolute -top-2 -left-[7px] w-3.5 h-3.5 rounded-full bg-[var(--bg-canvas)]" />
                  <span className="absolute -bottom-2 -left-[7px] w-3.5 h-3.5 rounded-full bg-[var(--bg-canvas)]" />
                </div>

                {/* Corpo enxuto do ingresso: Nome + Cachê + Status/Ação */}
                <div className="flex-1 min-w-0 px-3.5 py-3 flex items-center justify-between gap-2.5">
                  <div className="min-w-0 space-y-1.5">
                    <div className="text-sm font-bold text-[var(--ink-primary)] leading-snug line-clamp-2 group-hover:underline">
                      {gig.title}
                    </div>
                    <div onClick={(e) => e.stopPropagation()}>
                      {eff === "paid" ? (
                        <button
                          type="button"
                          onClick={() => handleUndoReceived(gig)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors"
                          title="Desfazer recebimento"
                        >
                          <Undo2 className="w-3 h-3" strokeWidth={1.75} />
                          Desfazer
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openConfirmGigModal(gig, "paid")}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          Receber
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-1.5">
                    <div
                      className={`text-sm font-bold tabular-nums ${
                        calc.myGrossCents > 0
                          ? "text-[var(--income)]"
                          : "text-amber-700 dark:text-amber-400"
                      }`}
                    >
                      {calc.myGrossCents > 0
                        ? formatBRL(calc.myGrossCents, hideValues)
                        : "Sem valor"}
                    </div>
                    <span
                      className="inline-block px-2 py-0.5 rounded-[8px] text-[11px] font-semibold"
                      style={{ backgroundColor: chip.bg, color: chip.ink }}
                    >
                      {chip.label}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* PAINEL LATERAL DO SHOW (ENTIDADE COMPLETA) */}
      {activeGigForDrawer && drawerDraft && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex justify-end"
          onClick={() => setDrawerGigId(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Detalhes do show ${activeGigForDrawer.title}`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#14171E] border-l border-stone-200 dark:border-[#252A36] h-full flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-stone-200 dark:border-[#252A36] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[#18181B] dark:text-[#ECECEF] truncate">
                  {activeGigForDrawer.title}
                </h2>
                <p className="text-xs text-zinc-500">
                  "Show cadastrado"
                  {activeGigForDrawer.manualOverride ? " • editado no app" : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerGigId(null)}
                aria-label="Fechar painel"
                className="p-1.5 rounded-[10px] text-zinc-500 hover:text-[#18181B] dark:hover:text-[#ECECEF] hover:bg-stone-100 dark:hover:bg-[#232836]"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <form onSubmit={handleSaveDrawer} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* Resumo financeiro do músico */}
              {drawerLiveCalc && (
                <div className="surface-subtle p-3.5 flex items-center justify-between gap-2 tabular-nums">
                  <div>
                    <div className="text-xs text-zinc-500 uppercase">Meu cachê</div>
                    <div className="text-base font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {formatBRL(drawerLiveCalc.myGrossCents, hideValues)}
                    </div>
                  </div>
                  <span className="text-xs font-medium px-2.5 py-1 rounded-md bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] text-zinc-600 dark:text-zinc-300">
                    {drawerDraft.status === "paid"
                      ? "Recebido"
                      : drawerDraft.status === "receivable"
                      ? "A receber"
                      : drawerDraft.status === "cancelled"
                      ? "Cancelado"
                      : "Agendado"}
                  </span>
                </div>
              )}

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-[#909BAE] mb-1">
                    Nome do show
                  </label>
                  <input
                    type="text"
                    required
                    value={drawerDraft.title}
                    onChange={(e) => setDrawerDraft({ ...drawerDraft, title: e.target.value })}
                    className="input-base w-full px-3 py-2.5"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-[#909BAE] mb-1">
                    Data
                  </label>
                  <input
                    type="date"
                    required
                    value={drawerDraft.date}
                    onChange={(e) => setDrawerDraft({ ...drawerDraft, date: e.target.value })}
                    className="input-base w-full px-3 py-2.5 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-[#909BAE] mb-1">
                    Cachê (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={drawerDraft.feeInput}
                    onChange={(e) => setDrawerDraft({ ...drawerDraft, feeInput: e.target.value })}
                    className="input-base w-full px-3 py-2.5 tabular-nums font-semibold"
                  />
                </div>
              </div>

              {/* Ações secundárias */}
              <div className="pt-2 border-t border-stone-200 dark:border-[#252A36] flex flex-wrap gap-2">
                {activeGigForDrawer.status !== "paid" ? (
                  <button
                    type="button"
                    onClick={() => openConfirmGigModal(activeGigForDrawer, "paid")}
                    className="px-3 py-1.5 rounded-[10px] bg-emerald-700 hover:bg-emerald-800 text-white font-medium inline-flex items-center gap-1.5"
                  >
                    <Wallet className="w-3.5 h-3.5" strokeWidth={1.5} />
                    Registrar recebimento
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleUndoReceived(activeGigForDrawer)}
                    className="btn-secondary px-3 py-1.5"
                  >
                    <Undo2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    Desfazer recebimento
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleCancelGig(activeGigForDrawer)}
                  className="px-3 py-1.5 rounded-[10px] text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 font-medium inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Cancelar
                </button>
              </div>

              <div className="pt-3 border-t border-stone-200 dark:border-[#252A36] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerGigId(null)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Fechar
                </button>
                <button type="submit" className="btn-primary px-5 py-2 text-xs">
                  Salvar alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Recebimento */}
      {confirmingGig && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setConfirmingGig(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] max-w-md w-full p-5 shadow-xl"
          >
            <h3 className="text-base font-semibold text-[#18181B] dark:text-[#ECECEF]">
              Receber cachê — {confirmingGig.title}
            </h3>
            <p className="text-xs text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] mt-1 mb-4">
              O valor informado entra como receita realizada na conta escolhida.
            </p>
            {confirmError && (
              <p className="text-xs text-rose-700 dark:text-rose-400 mb-3">{confirmError}</p>
            )}
            <form onSubmit={handleConfirmGigSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] mb-1">
                  Valor recebido (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  autoFocus
                  value={receivedInput}
                  onChange={(e) => setReceivedInput(e.target.value)}
                  placeholder="800,00"
                  className="input-base w-full px-3 py-2.5 text-base font-semibold tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-600 dark:text-[#586171] dark:text-[#909BAE] mb-1">
                  Conta de destino
                </label>
                <select
                  value={receivedAccountId}
                  onChange={(e) => setReceivedAccountId(e.target.value)}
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
              <div className="flex justify-end gap-2 pt-3 border-t border-stone-200 dark:border-[#252A36]">
                <button
                  type="button"
                  onClick={() => setConfirmingGig(null)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Cancelar
                </button>
                <button type="submit" className="btn-primary px-5 py-2 text-xs">
                  Confirmar recebimento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Recibo / Proposta para impressão / PDF */}
      {printingGig && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setPrintingGig(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white text-zinc-900 border border-stone-200 rounded-[10px] max-w-lg w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between border-b border-stone-200 pb-3">
              <div>
                <div className="text-xs uppercase tracking-wider text-zinc-500 font-medium">
                  {printingGig.status === "paid" ? "Recibo de Apresentação Musical" : "Proposta de Apresentação Musical"}
                </div>
                <h3 className="text-lg font-semibold mt-0.5">{printingGig.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPrintingGig(null)}
                className="no-print p-1 text-zinc-500 hover:text-zinc-900"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-zinc-500 block">Data e horário</span>
                <strong className="tabular-nums">
                  {formatDateBR(printingGig.date)} {printingGig.time ? `às ${printingGig.time}` : ""}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 block">Formato</span>
                <strong>{printingGig.format || "Apresentação musical"}</strong>
              </div>
              <div>
                <span className="text-zinc-500 block">Local</span>
                <strong>{printingGig.location || "A combinar"}</strong>
              </div>
              <div>
                <span className="text-zinc-500 block">Contratante</span>
                <strong>{printingGig.contractor || "—"}</strong>
              </div>
            </div>

            <div className="p-3.5 rounded-[10px] bg-stone-50 border border-stone-200 space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-zinc-600">Valor do cachê</span>
                <strong className="text-sm">{formatBRL(printingGig.live?.grossCents || printingGig.feeCents || 0)}</strong>
              </div>
              {(printingGig.live?.depositCents || 0) > 0 && (
                <div className="flex justify-between text-zinc-600">
                  <span>Sinal</span>
                  <span>{formatBRL(printingGig.live.depositCents)}</span>
                </div>
              )}
            </div>

            {printingGig.notes && (
              <div className="text-xs text-zinc-600">
                <span className="font-medium text-zinc-900 block mb-0.5">Observações</span>
                <p className="whitespace-pre-line">{printingGig.notes}</p>
              </div>
            )}

            <div className="no-print flex justify-end gap-2 pt-3 border-t border-stone-200">
              <button
                type="button"
                onClick={() => setPrintingGig(null)}
                className="px-4 py-2 rounded-[10px] border border-stone-200 text-xs font-medium"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-[10px] bg-[#18181B] text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" strokeWidth={1.5} />
                Imprimir / Salvar PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
