import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from "react";
import {
  CreditCard,
  Plus,
  Search,
  Calendar as CalendarIcon,
  BarChart3,
  Trash2,
  Edit3,
  Undo2,
  Lock,
  LogOut,
  LogIn,
  Split,
  Paperclip,
  CheckSquare,
  Square,
  X,
  RefreshCw,
  LayoutDashboard,
  Receipt,
  Target,
  AlertTriangle,
  PanelLeftClose,
  PanelLeftOpen,
  Music,
  Eye,
  EyeOff,
  Sun,
  Moon,
  MoreHorizontal,
  Settings,
  HandCoins,
  WifiOff,
  Cloud,
  CloudOff,
  Sparkles,
  ArrowRight,
  Command,
  FlaskConical,
  RotateCcw,
  Clock,
  MapPin,
} from "lucide-react";
import { supabase, isSupabaseConfigured } from "./supabase";
import { createInitialState } from "./defaultData";
import { formatBRL, toCents, computeGigNetCents } from "./domain/money";
import {
  getTodayISO,
  getCurrentMonthKey,
  getMonthKey,
  formatDateBR,
  formatMonthLabel,
  uid,
} from "./domain/dates";
import {
  computeFinancialSnapshot,
  getEffectiveStatus,
  getEffectiveGigStatus,
} from "./domain/financeEngine";
import { parseQuickEntry } from "./domain/quickEntry";
import { getLocalAttachment } from "./utils/storage";
import { detectBankPreset } from "./domain/banks";
import BrandMark from "./components/BrandMark";
import CommandPalette from "./components/CommandPalette";
import TransactionModal from "./components/TransactionModal";
import {
  BigMoney,
  CategoryIconBadge,
  InfoTooltip,
  EmptyStateIllustration,
} from "./components/DesignPrimitives";
import {
  MonthlyBalanceAreaChart,
  CategoryDonutChart,
  MonthlyRevenueBarChart,
} from "./components/DashboardCharts";
import { buildSampleMusicianState } from "./dev/sampleData";

const ShowsView = lazy(() => import("./components/ShowsView"));
const DebtsView = lazy(() => import("./components/DebtsView"));
const PlanningAndGoalsView = lazy(() =>
  import("./components/PlanningAndReports").then((m) => ({ default: m.PlanningAndGoalsView }))
);
const CalendarCashflowView = lazy(() =>
  import("./components/PlanningAndReports").then((m) => ({ default: m.CalendarCashflowView }))
);
const ReportsView = lazy(() =>
  import("./components/PlanningAndReports").then((m) => ({ default: m.ReportsView }))
);
const AccountsView = lazy(() =>
  import("./components/AccountsAndSettings").then((m) => ({ default: m.AccountsView }))
);
const SettingsView = lazy(() =>
  import("./components/AccountsAndSettings").then((m) => ({ default: m.SettingsView }))
);

const SHORT_MONTHS_UPPER = [
  "JAN", "FEV", "MAR", "ABR", "MAI", "JUN",
  "JUL", "AGO", "SET", "OUT", "NOV", "DEZ",
];

function ViewSkeleton() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Carregando tela">
      <div className="h-7 w-48 rounded-[10px] bg-[var(--bg-subtle)]" />
      <div className="h-44 w-full rounded-[16px] bg-[var(--bg-surface)]" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="h-52 rounded-[16px] bg-[var(--bg-surface)]" />
        <div className="h-52 rounded-[16px] bg-[var(--bg-surface)]" />
      </div>
    </div>
  );
}

const LOCAL_STORAGE_KEY = "vaultfin_pro_state_v3";
const LEGACY_STORAGE_KEY = "vaultfin_private_state_v1";
const DEV_BACKUP_KEY = "compasso_dev_real_backup";
const IS_DEV = import.meta.env.DEV;

// Migra automaticamente dados de versões anteriores para v5 (limpa shows antigos do Google Calendar uma única vez)
function migrateState(raw) {
  if (!raw || typeof raw !== "object") return createInitialState();
  const base = createInitialState();

  if ((raw.version === 3 || raw.version === 4 || raw.version === 5) && raw.settings) {
    const isUpgradingFromLegacyCalendar = (raw.version || 0) < 5;
    const nextGigs = isUpgradingFromLegacyCalendar
      ? []
      : (raw.gigs || []).map((g) => ({
          ...g,
          format: g.format || "",
          splitCount: g.splitCount || 1,
        }));

    return {
      ...base,
      ...raw,
      version: 5,
      gigs: nextGigs,
      debts: raw.debts || [],
      settings: {
        ...base.settings,
        ...raw.settings,
        proLaboreCents: raw.settings.proLaboreCents ?? 0,
        appCreatedDate: raw.settings.appCreatedDate || getTodayISO(),
      },
      updatedAt: isUpgradingFromLegacyCalendar ? Date.now() : raw.updatedAt || Date.now(),
    };
  }

  const migratedAccounts = (raw.accounts || []).map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type || "checking",
    initialBalanceCents:
      a.initialBalanceCents !== undefined
        ? a.initialBalanceCents
        : toCents(a.initialBalance || 0),
    limitCents: 0,
    closingDay: 5,
    dueDay: 12,
  }));

  (raw.cards || []).forEach((c) => {
    migratedAccounts.push({
      id: c.id,
      name: c.name,
      type: "credit_card",
      initialBalanceCents: 0,
      limitCents: c.limitCents !== undefined ? c.limitCents : toCents(c.limit || 0),
      closingDay: c.closingDay || 5,
      dueDay: c.dueDay || 12,
    });
  });

  const migratedCategories = (raw.categories || base.categories).map((c) => ({
    ...c,
    budgetCents: c.budgetCents !== undefined ? c.budgetCents : toCents(c.budget || 0),
    icon: c.icon || "Tag",
    parentId: c.parentId || null,
  }));

  const migratedTxs = (raw.transactions || []).map((t) => ({
    ...t,
    amountCents: t.amountCents !== undefined ? t.amountCents : toCents(t.amount || 0),
    accountId: t.cardId || t.accountId || null,
    toAccountId: t.type === "card_payment" ? t.cardId : t.toAccountId || null,
    splits: (t.splits || []).map((s) => ({
      categoryId: s.categoryId,
      amountCents: s.amountCents !== undefined ? s.amountCents : toCents(s.amount || 0),
    })),
  }));

  return {
    ...base,
    version: 5,
    accounts: migratedAccounts.length > 0 ? migratedAccounts : base.accounts,
    categories: migratedCategories,
    transactions: migratedTxs,
    gigs: [],
    goals: raw.goals || [],
    debts: raw.debts || [],
    rules: raw.rules || base.rules,
    auditLog: raw.auditLog || [],
    settings: {
      ...base.settings,
      pinCode: raw.pinCode || "",
      appCreatedDate: raw.settings?.appCreatedDate || getTodayISO(),
      onboardingDone: migratedTxs.length > 0,
    },
    updatedAt: raw.updatedAt || Date.now(),
  };
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState("local");
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [syncErrorMsg, setSyncErrorMsg] = useState("");
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  // Modo de dados de exemplo (somente em dev, 100% reversível)
  const [sampleModeActive, setSampleModeActive] = useState(() => {
    if (!IS_DEV) return false;
    try {
      return Boolean(sessionStorage.getItem(DEV_BACKUP_KEY));
    } catch {
      return false;
    }
  });

  // Estado financeiro principal
  const [data, setData] = useState(() => {
    try {
      const savedV3 = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (savedV3) return migrateState(JSON.parse(savedV3));
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacy) return migrateState(JSON.parse(legacy));
      return createInitialState();
    } catch {
      return createInitialState();
    }
  });

  // PIN Lock
  const [isLocked, setIsLocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState(false);

  // Navegação e UI
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      return p.get("tab") || "dashboard";
    } catch {
      return "dashboard";
    }
  });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [moreDrawerOpen, setMoreDrawerOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentMonthKey());
  const [selectedGigIdToOpen, setSelectedGigIdToOpen] = useState(null);
  const [selectedCardIdToOpen, setSelectedCardIdToOpen] = useState(null);
  const [detailTx, setDetailTx] = useState(null);

  // Filtros de Lançamentos + entrada rápida inline
  const [searchTerm, setSearchTerm] = useState("");
  const [quickEntryInput, setQuickEntryInput] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterType, setFilterType] = useState("all"); // all | income | expense
  const [filterAccount, setFilterAccount] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [sortOrder, setSortOrder] = useState("date_desc");
  const txSearchInputRef = useRef(null);

  // Modais, Paleta & Toast
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txInitialType, setTxInitialType] = useState("expense");
  const [txInitialRecurrence, setTxInitialRecurrence] = useState("none");
  const [editingTx, setEditingTx] = useState(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [viewingAttachment, setViewingAttachment] = useState(null);
  const [toast, setToast] = useState(null);
  const [undoTx, setUndoTx] = useState(null);
  const toastTimerRef = useRef(null);
  const pendingKeyRef = useRef({ key: null, time: 0 });

  const hideValues = Boolean(data.settings?.hideValues);
  const isDark = data.settings?.theme === "dark";

  // Aplica tema escuro/claro no HTML
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add("dark");
    else root.classList.remove("dark");
  }, [isDark]);

  // Monitora conexão online/offline
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  // Verifica PIN na abertura
  useEffect(() => {
    if (data.settings?.pinCode) {
      setIsLocked(true);
    }
  }, []);

  const showToast = useCallback((message, undoableTx = null) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(message);
    setUndoTx(undoableTx);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      setUndoTx(null);
    }, 6500);
  }, []);

  const openNewTxModal = useCallback((type = "expense", recurrence = "none") => {
    setEditingTx(null);
    setTxInitialType(type);
    setTxInitialRecurrence(recurrence);
    setTxModalOpen(true);
  }, []);

  // Atalhos de teclado: Ctrl+K, N, /, G+D/L/S/A/C
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
        return;
      }
      if (e.key === "Escape") {
        setCmdOpen(false);
        setViewingAttachment(null);
        setMoreDrawerOpen(false);
        setDetailTx(null);
        return;
      }

      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) {
        return;
      }
      if (txModalOpen || cmdOpen || isLocked) return;

      const key = e.key.toLowerCase();
      const now = Date.now();

      if (pendingKeyRef.current.key === "g" && now - pendingKeyRef.current.time < 900) {
        pendingKeyRef.current = { key: null, time: 0 };
        if (key === "d") setActiveTab("dashboard");
        else if (key === "l") setActiveTab("transactions");
        else if (key === "s") setActiveTab("shows");
        else if (key === "a") setActiveTab("accounts");
        else if (key === "c") setActiveTab("settings");
        return;
      }

      if (key === "g") {
        pendingKeyRef.current = { key: "g", time: now };
        return;
      }
      if (key === "n") {
        e.preventDefault();
        openNewTxModal("expense");
        return;
      }
      if (key === "/") {
        e.preventDefault();
        setActiveTab("transactions");
        setTimeout(() => txSearchInputRef.current?.focus(), 40);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [txModalOpen, cmdOpen, isLocked, openNewTxModal]);

  // Persistência central (Local + Supabase user_finance)
  const syncToCloud = useCallback(
    async (stamped) => {
      if (!user || !supabase || sampleModeActive) return;
      if (!navigator.onLine) {
        setSyncStatus("local");
        return;
      }
      setSyncStatus("syncing");
      setSyncErrorMsg("");
      const { error } = await supabase.from("user_finance").upsert({
        user_id: user.id,
        payload: stamped,
        updated_at: new Date().toISOString(),
      });
      if (error) {
        setSyncStatus("error");
        setSyncErrorMsg(error.message || "Falha ao salvar na nuvem");
      } else {
        setSyncStatus("synced");
        setLastSyncedAt(Date.now());
      }
    },
    [user, sampleModeActive]
  );

  const updateState = useCallback(
    (updater, auditMessage = null) => {
      setData((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        const stamped = {
          ...next,
          version: 5,
          auditLog: auditMessage
            ? [
                { id: uid(), message: auditMessage, timestamp: Date.now() },
                ...(next.auditLog || []).slice(0, 49),
              ]
            : next.auditLog || [],
          updatedAt: Date.now(),
        };

        try {
          if (!sampleModeActive) {
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(stamped));
          }
        } catch {}

        if (user && supabase && !sampleModeActive) {
          syncToCloud(stamped);
        }
        return stamped;
      });
    },
    [user, syncToCloud, sampleModeActive]
  );

  // Alternar dados de exemplo (DEV ONLY, reversível, nunca sobrescreve nuvem)
  const handleToggleSampleData = () => {
    if (!IS_DEV) return;
    if (sampleModeActive) {
      try {
        const saved = sessionStorage.getItem(DEV_BACKUP_KEY);
        sessionStorage.removeItem(DEV_BACKUP_KEY);
        setSampleModeActive(false);
        if (saved) {
          setData(migrateState(JSON.parse(saved)));
        } else {
          const fromLocal = localStorage.getItem(LOCAL_STORAGE_KEY);
          setData(fromLocal ? migrateState(JSON.parse(fromLocal)) : createInitialState());
        }
        showToast("Seus dados reais foram restaurados");
      } catch {
        setSampleModeActive(false);
      }
    } else {
      try {
        sessionStorage.setItem(DEV_BACKUP_KEY, JSON.stringify(data));
      } catch {}
      const sample = buildSampleMusicianState(getTodayISO());
      sample.settings.theme = data.settings?.theme || "light";
      setSampleModeActive(true);
      setSelectedMonth(getCurrentMonthKey());
      setData(sample);
      showToast("Dados de exemplo carregados (3 meses • reversível)");
    }
  };

  // Reenvia dados pendentes quando conexão volta
  useEffect(() => {
    if (isOnline && user && supabase && !sampleModeActive && (syncStatus === "error" || syncStatus === "local")) {
      syncToCloud(data);
    }
  }, [isOnline]);

  // 1. Auth Supabase (login simples e permanente, sem escopos extras)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    const captureSession = (session) => {
      setUser(session?.user ?? null);
      setAuthLoading(false);
      setSyncStatus(session?.user ? "syncing" : "local");
    };

    supabase.auth.getSession().then(({ data: { session } }) => captureSession(session));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => captureSession(session));

    return () => subscription.unsubscribe();
  }, []);

  // 2. Sync em tempo real com Supabase (tabela user_finance)
  useEffect(() => {
    if (!user || !supabase || sampleModeActive) return;
    let isMounted = true;

    async function loadCloud() {
      const { data: row, error } = await supabase
        .from("user_finance")
        .select("payload")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!isMounted) return;
      if (error) {
        setSyncStatus("error");
        setSyncErrorMsg(error.message || "Falha ao carregar dados da nuvem");
        return;
      }

      if (row?.payload) {
        const wasLegacy = (row.payload.version || 0) < 5;
        const remote = migrateState(row.payload);
        setData((prev) => {
          if (wasLegacy || (remote.updatedAt || 0) >= (prev.updatedAt || 0)) {
            try {
              localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(remote));
            } catch {}
            return remote;
          }
          return prev;
        });
        if (wasLegacy) {
          await supabase.from("user_finance").upsert({
            user_id: user.id,
            payload: remote,
            updated_at: new Date().toISOString(),
          });
        }
        setSyncStatus("synced");
        setLastSyncedAt(Date.now());
      } else {
        const stamped = { ...data, updatedAt: Date.now() };
        const { error: upsertErr } = await supabase.from("user_finance").upsert({
          user_id: user.id,
          payload: stamped,
          updated_at: new Date().toISOString(),
        });
        if (upsertErr) {
          setSyncStatus("error");
          setSyncErrorMsg(upsertErr.message);
        } else {
          setSyncStatus("synced");
          setLastSyncedAt(Date.now());
        }
      }
    }

    loadCloud();

    const channel = supabase
      .channel(`finance_v3_${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_finance",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          if (!payload.new?.payload) return;
          const remote = migrateState(payload.new.payload);
          setData((prev) => {
            if ((remote.updatedAt || 0) > (prev.updatedAt || 0)) {
              try {
                localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(remote));
              } catch {}
              return remote;
            }
            return prev;
          });
          setSyncStatus("synced");
          setLastSyncedAt(Date.now());
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      supabase.removeChannel(channel);
    };
  }, [user, sampleModeActive]);

  // Login Google simples e permanente (sem escopo sensível e sem prompt: "consent")
  const handleGoogleLogin = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) showToast("Erro ao entrar com Google: " + error.message);
  };

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setLastSyncedAt(null);
  };

  // Motor Financeiro (regras intactas)
  const todayISO = getTodayISO();
  const financials = useMemo(
    () => computeFinancialSnapshot(data, selectedMonth, todayISO),
    [data, selectedMonth, todayISO]
  );

  const overdueTxs = useMemo(
    () =>
      (data.transactions || [])
        .filter((t) => getEffectiveStatus(t, todayISO) === "overdue")
        .sort((a, b) => a.date.localeCompare(b.date)),
    [data.transactions, todayISO]
  );

  const dueSoonTxs = useMemo(
    () =>
      (data.transactions || [])
        .filter((t) => {
          const st = getEffectiveStatus(t, todayISO);
          return t.type === "expense" && st === "pending" && t.date >= todayISO;
        })
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 3),
    [data.transactions, todayISO]
  );

  const receivableGigs = useMemo(
    () =>
      (data.gigs || [])
        .filter((g) => g.status === "receivable")
        .sort((a, b) => a.date.localeCompare(b.date)),
    [data.gigs]
  );

  // Shows para cartões-ingresso no Dashboard (próximos + a receber + últimos recebidos se poucos futuros)
  const ticketShows = useMemo(() => {
    const active = (data.gigs || [])
      .filter((g) => g.status !== "cancelled" && (g.date >= todayISO || g.status === "receivable"))
      .sort((a, b) => a.date.localeCompare(b.date));
    if (active.length >= 4) return active.slice(0, 4);
    const paidThisMonth = (data.gigs || [])
      .filter((g) => g.status === "paid" && getMonthKey(g.date) === selectedMonth)
      .sort((a, b) => b.date.localeCompare(a.date));
    return [...active, ...paidThisMonth].slice(0, 4);
  }, [data.gigs, todayISO, selectedMonth]);

  // Lista filtrada e ordenada de lançamentos
  const filteredTransactions = useMemo(() => {
    const list = (data.transactions || []).filter((tx) => {
      if (getMonthKey(tx.date) !== selectedMonth) return false;
      const effStatus = getEffectiveStatus(tx, todayISO);
      if (filterStatus !== "all" && effStatus !== filterStatus) return false;
      if (filterType !== "all" && tx.type !== filterType) return false;
      if (
        filterAccount !== "all" &&
        tx.accountId !== filterAccount &&
        tx.fromAccountId !== filterAccount &&
        tx.toAccountId !== filterAccount
      ) {
        return false;
      }
      if (filterCategory !== "all" && tx.categoryId !== filterCategory) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const cat = (data.categories || []).find((c) => c.id === tx.categoryId)?.name || "";
        return (
          (tx.description || "").toLowerCase().includes(q) ||
          cat.toLowerCase().includes(q) ||
          (tx.notes || "").toLowerCase().includes(q)
        );
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortOrder === "date_asc") return a.date.localeCompare(b.date);
      if (sortOrder === "amount_desc") return (b.amountCents || 0) - (a.amountCents || 0);
      if (sortOrder === "amount_asc") return (a.amountCents || 0) - (b.amountCents || 0);
      return b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [
    data.transactions,
    data.categories,
    selectedMonth,
    todayISO,
    filterStatus,
    filterType,
    filterAccount,
    filterCategory,
    searchTerm,
    sortOrder,
  ]);

  const inlineQuickPreview = useMemo(
    () => parseQuickEntry(quickEntryInput, data.categories, data.rules),
    [quickEntryInput, data.categories, data.rules]
  );

  const handleInlineQuickSubmit = (e) => {
    e.preventDefault();
    if (!inlineQuickPreview) return;
    const nonCard = (data.accounts || []).find((a) => a.type !== "credit_card");
    const card = (data.accounts || []).find((a) => a.type === "credit_card");
    const accId =
      inlineQuickPreview.paymentMethod === "Crédito" && card
        ? card.id
        : nonCard?.id || data.accounts?.[0]?.id || null;

    const newTx = {
      id: uid(),
      type: inlineQuickPreview.type,
      description: inlineQuickPreview.description,
      amountCents: inlineQuickPreview.amountCents,
      date: todayISO,
      accountId: accId,
      fromAccountId: null,
      toAccountId: null,
      categoryId: inlineQuickPreview.categoryId,
      paymentMethod: inlineQuickPreview.paymentMethod,
      status: "confirmed",
      reconciled: false,
      notes: "",
      splits: [],
      hasAttachment: false,
      createdAt: Date.now(),
    };

    updateState(
      (prev) => ({ ...prev, transactions: [newTx, ...(prev.transactions || [])] }),
      `Lançamento rápido: "${newTx.description}" (${formatBRL(newTx.amountCents)})`
    );
    setQuickEntryInput("");
    showToast(`Registrado: ${newTx.description} (${formatBRL(newTx.amountCents)})`, newTx);
  };

  const handleDeleteTx = (tx) => {
    if (!confirm(`Excluir "${tx.description}" (${formatBRL(tx.amountCents)})?`)) return;
    updateState(
      (prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== tx.id),
      }),
      `Excluiu: "${tx.description}"`
    );
    if (detailTx?.id === tx.id) setDetailTx(null);
    showToast(`Excluído: ${tx.description}`, tx);
  };

  const handleUndo = () => {
    if (!undoTx) return;
    const item = undoTx;
    setUndoTx(null);
    setToast(null);
    updateState((prev) => {
      const exists = prev.transactions.some((t) => t.id === item.id);
      if (exists) {
        return { ...prev, transactions: prev.transactions.filter((t) => t.id !== item.id) };
      }
      return { ...prev, transactions: [item, ...prev.transactions] };
    });
  };

  const toggleTxStatus = (tx) => {
    const next = tx.status === "confirmed" ? "pending" : "confirmed";
    updateState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) =>
        t.id === tx.id ? { ...t, status: next } : t
      ),
    }));
    if (detailTx?.id === tx.id) setDetailTx({ ...tx, status: next });
    showToast(next === "confirmed" ? `"${tx.description}" pago` : `"${tx.description}" voltou para previsto`);
  };

  const toggleReconciled = (tx) => {
    updateState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) =>
        t.id === tx.id ? { ...t, reconciled: !t.reconciled } : t
      ),
    }));
  };

  const handleQuickGigReceivable = (gig) => {
    updateState(
      (prev) => ({
        ...prev,
        gigs: (prev.gigs || []).map((g) =>
          g.id === gig.id
            ? { ...g, status: "receivable", confirmation: "confirmed", manualOverride: true }
            : g
        ),
      }),
      `Show "${gig.title}" marcado como A receber`
    );
    showToast(`"${gig.title}" movido para A receber`);
  };

  const handleQuickGigPaid = (gig) => {
    const calc = computeGigNetCents(gig);
    const amountCents = calc.remainingCents > 0 ? calc.remainingCents : calc.myGrossCents;
    if (amountCents <= 0) {
      setSelectedGigIdToOpen(gig.id);
      setActiveTab("shows");
      return;
    }
    const txId = uid();
    const accId = (data.accounts || []).find((a) => a.type !== "credit_card")?.id || null;
    const showsCat =
      (data.categories || []).find((c) => c.id === "cat_shows" || c.type === "income")?.id || null;
    const tx = {
      id: txId,
      type: "income",
      description: `Cachê: ${gig.title}`,
      amountCents,
      date: todayISO,
      accountId: accId,
      categoryId: showsCat,
      paymentMethod: "Pix",
      status: "confirmed",
      reconciled: false,
      notes: [gig.format, gig.location].filter(Boolean).join(" • "),
      splits: [],
      createdAt: Date.now(),
    };
    updateState(
      (prev) => ({
        ...prev,
        gigs: (prev.gigs || []).map((g) =>
          g.id === gig.id
            ? { ...g, status: "paid", confirmation: "confirmed", manualOverride: true, transactionId: txId }
            : g
        ),
        transactions: [tx, ...(prev.transactions || [])],
      }),
      `Recebeu cachê: "${gig.title}" (${formatBRL(amountCents)})`
    );
    showToast(`Cachê de "${gig.title}" registrado (${formatBRL(amountCents)})`, tx);
  };

  const handleOpenAttachment = async (tx) => {
    const file = await getLocalAttachment(tx.id);
    if (file) setViewingAttachment({ ...file, title: tx.description });
    else showToast("Comprovante salvo apenas no dispositivo de origem.");
  };

  // Tela de PIN
  if (isLocked) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-4">
        <div className="stage-card w-full max-w-sm p-6 text-center">
          <div className="w-12 h-12 rounded-[10px] bg-[#0F1115] text-[#C6F432] flex items-center justify-center mx-auto mb-4">
            <Lock className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <h1 className="text-lg font-bold text-[var(--ink-primary)] mb-1">
            Compasso bloqueado
          </h1>
          <p className="text-sm text-[var(--ink-secondary)] mb-5">
            Digite seu PIN para abrir o caixa.
          </p>
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value);
              setPinError(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (pinInput === data.settings?.pinCode) {
                  setIsLocked(false);
                  setPinInput("");
                } else setPinError(true);
              }
            }}
            placeholder="••••"
            className="input-stage w-full text-center text-2xl tracking-[0.5em] py-3 mb-3"
          />
          {pinError && <p className="text-xs text-[var(--expense)] mb-3">PIN incorreto.</p>}
          <button
            type="button"
            onClick={() => {
              if (pinInput === data.settings?.pinCode) {
                setIsLocked(false);
                setPinInput("");
              } else setPinError(true);
            }}
            className="btn-lime w-full min-h-[44px] text-sm"
          >
            Desbloquear
          </button>
        </div>
      </div>
    );
  }

  const showsPendingBadge =
    financials.gigsNeedingConfirmation.length + financials.gigsReceivableCount;

  const navItems = [
    { id: "dashboard", label: "Início", icon: LayoutDashboard },
    { id: "transactions", label: "Lançamentos", icon: Receipt, badge: financials.overdueCount || null },
    { id: "shows", label: "Shows", icon: Music, badge: showsPendingBadge || null },
    { id: "calendar", label: "Calendário", icon: CalendarIcon },
    { id: "planning", label: "Planejamento", icon: Target },
    { id: "reports", label: "Relatórios", icon: BarChart3 },
    {
      id: "debts",
      label: "Dívidas",
      icon: HandCoins,
      badge: (data.debts || []).filter((d) => (d.paidCents || 0) < (d.totalCents || 0)).length || null,
    },
    { id: "accounts", label: "Contas", icon: CreditCard },
    { id: "settings", label: "Configurações", icon: Settings },
  ];

  const syncBadge = (() => {
    if (sampleModeActive) return { text: "Modo exemplo", tone: "lime", icon: FlaskConical };
    if (!isOnline) return { text: "Offline", tone: "neutral", icon: WifiOff };
    if (!user || !isSupabaseConfigured) return { text: "Salvo local", tone: "neutral", icon: CloudOff };
    if (syncStatus === "syncing") return { text: "Salvando...", tone: "neutral", icon: RefreshCw, spin: true };
    if (syncStatus === "error") return { text: "Erro no sync", tone: "error", icon: AlertTriangle };
    const timeStr = lastSyncedAt
      ? new Date(lastSyncedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
      : null;
    return { text: timeStr ? `Salvo ${timeStr}` : "Sincronizado", tone: "ok", icon: Cloud };
  })();

  const userShortName =
    user?.user_metadata?.full_name?.split(" ")[0] ||
    user?.email?.split("@")[0] ||
    "Conta";

  const monthHealthMeta = {
    positive: {
      label: "No azul",
      bg: "var(--income-bg)",
      ink: "var(--income-ink)",
      dot: "var(--income)",
    },
    tight: {
      label: "Apertado",
      bg: "var(--warning-bg)",
      ink: "var(--warning-ink)",
      dot: "var(--warning)",
    },
    negative: {
      label: "No vermelho",
      bg: "var(--expense-bg)",
      ink: "var(--expense-ink)",
      dot: "var(--expense)",
    },
    empty: {
      label: "Sem previsão",
      bg: "var(--bg-subtle)",
      ink: "var(--ink-secondary)",
      dot: "var(--ink-muted)",
    },
  }[financials.monthHealthStatus];

  const actionCount =
    financials.gigsNeedingConfirmation.length +
    overdueTxs.length +
    receivableGigs.length +
    dueSoonTxs.length +
    (syncStatus === "error" ? 1 : 0);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] flex pb-24 lg:pb-0 transition-colors duration-200">
      {/* SIDEBAR ESCURA DE CAMARIM (#0F1115) — DESKTOP */}
      <aside
        className={`hidden lg:flex sticky top-0 h-screen bg-[#0F1115] text-[#E8EBF0] flex-col transition-all duration-200 no-print shrink-0 ${
          sidebarOpen ? "w-60" : "w-[72px]"
        }`}
      >
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <BrandMark className="w-9 h-9 shrink-0" />
              {sidebarOpen && (
                <div className="min-w-0">
                  <div className="font-bold text-[15px] leading-tight tracking-tight text-[#F3F5F8] truncate">
                    Compasso
                  </div>
                  <div className="text-xs text-[#9AA3B2] leading-tight truncate">
                    Caixa & Palco
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-label={sidebarOpen ? "Recolher menu lateral" : "Expandir menu lateral"}
              className="p-1.5 rounded-[10px] text-[#9AA3B2] hover:text-[#F3F5F8] hover:bg-[#181C23] transition-colors"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <PanelLeftOpen className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => openNewTxModal("expense")}
            className="mt-5 btn-lime w-full min-h-[42px] px-3.5 text-sm"
            title="Novo lançamento (atalho N)"
          >
            <Plus className="w-4 h-4 shrink-0" strokeWidth={2.2} />
            {sidebarOpen && <span className="flex-1 text-left">Registrar</span>}
            {sidebarOpen && (
              <kbd className="text-xs font-semibold opacity-70 px-1.5 py-0.5 rounded bg-[#111606]/10">
                N
              </kbd>
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1" aria-label="Navegação principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative w-full min-h-[40px] flex items-center justify-between px-3 rounded-[10px] text-sm font-medium transition-colors duration-150 ${
                  active
                    ? "bg-[#181C23] text-[#F3F5F8]"
                    : "text-[#9AA3B2] hover:bg-[#181C23]/60 hover:text-[#E8EBF0]"
                }`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#C6F432]"
                    aria-hidden="true"
                  />
                )}
                <div className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      active ? "text-[#C6F432]" : "text-[#9AA3B2]"
                    }`}
                    strokeWidth={1.75}
                  />
                  {sidebarOpen && <span className="truncate">{item.label}</span>}
                </div>
                {sidebarOpen && item.badge ? (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-[8px] bg-[#C6F432] text-[#111606] tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#232833] space-y-2">
          {/* Botão DEV ONLY para carregar/restaurar dados de exemplo */}
          {IS_DEV && (
            <button
              type="button"
              onClick={handleToggleSampleData}
              className={`w-full min-h-[38px] flex items-center justify-center gap-2 px-3 rounded-[10px] text-xs font-semibold transition-colors ${
                sampleModeActive
                  ? "bg-[#C6F432]/15 text-[#C6F432] hover:bg-[#C6F432]/25"
                  : "bg-[#181C23] text-[#C9D1DF] hover:bg-[#222834]"
              }`}
              title={sampleModeActive ? "Voltar para seus dados reais" : "Carregar 3 meses realistas de exemplo"}
            >
              {sampleModeActive ? (
                <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              ) : (
                <FlaskConical className="w-3.5 h-3.5 shrink-0 text-[#C6F432]" strokeWidth={1.75} />
              )}
              {sidebarOpen && (
                <span className="truncate">
                  {sampleModeActive ? "Restaurar meus dados" : "Carregar dados de exemplo"}
                </span>
              )}
            </button>
          )}

          {isSupabaseConfigured && !authLoading && (
            user ? (
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] bg-[#181C23] text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-[8px] bg-[#C6F432] text-[#111606] text-xs font-bold flex items-center justify-center shrink-0 uppercase">
                    {userShortName.slice(0, 1)}
                  </span>
                  {sidebarOpen && (
                    <span className="truncate font-semibold text-[#E8EBF0]">
                      {userShortName}
                    </span>
                  )}
                </div>
                {sidebarOpen && (
                  <button
                    type="button"
                    onClick={handleLogout}
                    title="Sair da conta"
                    aria-label="Sair da conta"
                    className="p-1.5 rounded-[8px] text-[#9AA3B2] hover:text-[#F3F5F8] hover:bg-[#232833]"
                  >
                    <LogOut className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGoogleLogin}
                className="w-full min-h-[38px] flex items-center justify-center gap-2 px-3 rounded-[10px] bg-[#181C23] hover:bg-[#222834] text-[#E8EBF0] text-xs font-semibold transition-colors"
              >
                <LogIn className="w-4 h-4 shrink-0 text-[#C6F432]" strokeWidth={1.75} />
                {sidebarOpen && <span>Conectar Google</span>}
              </button>
            )
          )}
        </div>
      </aside>

      {/* ÁREA PRINCIPAL */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* BARRA SUPERIOR LIMPA */}
        <header className="sticky top-0 z-30 h-16 bg-[var(--bg-canvas)]/90 backdrop-blur-md px-4 lg:px-8 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5">
            <div className="lg:hidden">
              <BrandMark className="w-8 h-8" />
            </div>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Mês de referência"
              className="bg-[var(--bg-surface)] text-[var(--ink-primary)] rounded-[10px] px-3 py-2 text-sm font-semibold tabular-nums cursor-pointer"
              style={{ boxShadow: "var(--shadow-card)" }}
            />
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="hidden md:inline-flex items-center gap-2.5 px-3.5 py-2 rounded-[10px] bg-[var(--bg-surface)] text-sm text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors"
              style={{ boxShadow: "var(--shadow-card)" }}
              aria-label="Abrir busca global e comandos"
            >
              <Search className="w-4 h-4" strokeWidth={1.75} />
              <span>Buscar show, lançamento...</span>
              <kbd className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-xs font-medium text-[var(--ink-secondary)]">
                <Command className="w-3 h-3" />K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Botão DEV no mobile */}
            {IS_DEV && (
              <button
                type="button"
                onClick={handleToggleSampleData}
                className={`lg:hidden inline-flex items-center gap-1.5 px-2.5 py-2 rounded-[10px] text-xs font-semibold ${
                  sampleModeActive
                    ? "bg-[#C6F432] text-[#111606]"
                    : "bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                }`}
                style={{ boxShadow: "var(--shadow-card)" }}
              >
                {sampleModeActive ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Real</span>
                  </>
                ) : (
                  <>
                    <FlaskConical className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Exemplo</span>
                  </>
                )}
              </button>
            )}

            {/* Status de sincronização */}
            {(() => {
              const SyncIcon = syncBadge.icon;
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (syncStatus === "error" && user && supabase) syncToCloud(data);
                    else if (!user && isSupabaseConfigured && !sampleModeActive) handleGoogleLogin();
                  }}
                  title={syncErrorMsg || syncBadge.text}
                  className="hidden sm:inline-flex items-center gap-2 px-3 py-2 rounded-[10px] text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor:
                      syncBadge.tone === "lime"
                        ? "var(--accent-subtle)"
                        : syncBadge.tone === "error"
                        ? "var(--expense-bg)"
                        : "var(--bg-surface)",
                    color:
                      syncBadge.tone === "lime"
                        ? "var(--accent-subtle-ink)"
                        : syncBadge.tone === "error"
                        ? "var(--expense-ink)"
                        : "var(--ink-secondary)",
                    boxShadow: "var(--shadow-card)",
                  }}
                >
                  <SyncIcon
                    className={`w-3.5 h-3.5 ${syncBadge.spin ? "animate-spin" : ""}`}
                    style={{
                      color:
                        syncBadge.tone === "ok"
                          ? "var(--income)"
                          : syncBadge.tone === "error"
                          ? "var(--expense)"
                          : undefined,
                    }}
                    strokeWidth={1.75}
                  />
                  <span className="tabular-nums">{syncBadge.text}</span>
                </button>
              );
            })()}

            <button
              type="button"
              onClick={() =>
                updateState((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, hideValues: !prev.settings?.hideValues },
                }))
              }
              title={hideValues ? "Mostrar valores" : "Ocultar valores"}
              aria-label={hideValues ? "Mostrar valores" : "Ocultar valores"}
              className="p-2.5 rounded-[10px] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors"
              style={{ boxShadow: "var(--shadow-card)" }}
            >
              {hideValues ? <EyeOff className="w-4 h-4" strokeWidth={1.75} /> : <Eye className="w-4 h-4" strokeWidth={1.75} />}
            </button>

            <button
              type="button"
              onClick={() =>
                updateState((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, theme: isDark ? "light" : "dark" },
                }))
              }
              title={isDark ? "Ativar tema claro" : "Ativar tema escuro"}
              aria-label={isDark ? "Ativar tema claro" : "Ativar tema escuro"}
              className="p-2.5 rounded-[10px] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors"
              style={{ boxShadow: "var(--shadow-card)" }}
            >
              {isDark ? <Sun className="w-4 h-4" strokeWidth={1.75} /> : <Moon className="w-4 h-4" strokeWidth={1.75} />}
            </button>

            {data.settings?.pinCode && (
              <button
                type="button"
                onClick={() => setIsLocked(true)}
                className="p-2.5 rounded-[10px] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                style={{ boxShadow: "var(--shadow-card)" }}
                title="Bloquear com PIN"
                aria-label="Bloquear com PIN"
              >
                <Lock className="w-4 h-4" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </header>

        {/* CONTEÚDO PRINCIPAL */}
        <main className="flex-1 max-w-[1220px] w-full mx-auto px-4 lg:px-8 pt-2 pb-10">
          {/* ABA 1: DASHBOARD ("CAMARIM & PALCO") */}
          {activeTab === "dashboard" && (
            <div className="space-y-6">
              {/* Cabeçalho limpo */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
                  {formatMonthLabel(selectedMonth)}
                </h1>
                {IS_DEV && !sampleModeActive && financials.monthHealthStatus === "empty" && (
                  <button
                    type="button"
                    onClick={handleToggleSampleData}
                    className="btn-ghost-surface px-3.5 py-2 text-xs"
                  >
                    <FlaskConical className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Carregar dados de exemplo
                  </button>
                )}
              </div>

              {/* 1. HERO: SOBRA PROJETADA + GRÁFICO DE ÁREA ASSINATURA */}
              <section className="stage-card p-6 sm:p-7 space-y-6">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-[var(--ink-secondary)]">
                        Sobra projetada do mês
                      </span>
                      <InfoTooltip text="Entradas realizadas e previstas + shows confirmados e a receber do mês, descontando todas as despesas pagas e previstas." />
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[10px] text-xs font-semibold"
                        style={{ backgroundColor: monthHealthMeta.bg, color: monthHealthMeta.ink }}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: monthHealthMeta.dot }}
                        />
                        {monthHealthMeta.label}
                      </span>
                    </div>

                    <div>
                      <BigMoney
                        cents={financials.monthProjectedSurplusCents}
                        hideValues={hideValues}
                        signed
                        animate
                        size="hero"
                        className={
                          financials.monthHealthStatus === "negative"
                            ? "text-[var(--expense)]"
                            : financials.monthHealthStatus === "positive"
                            ? "text-[var(--ink-primary)]"
                            : "text-[var(--ink-primary)]"
                        }
                      />
                    </div>
                  </div>

                  {/* Três números de contexto (hierarquia secundária clara) */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4 pt-4 lg:pt-0 border-t lg:border-t-0 border-[var(--divider)]">
                    <div>
                      <div className="text-xs font-medium text-[var(--ink-secondary)]">
                        Entradas + shows
                      </div>
                      <div className="text-base sm:text-lg font-bold tabular-nums text-[var(--income)] mt-0.5 whitespace-nowrap">
                        +{formatBRL(financials.monthProjectedIncomeCents, hideValues)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-medium text-[var(--ink-secondary)]">
                        Saídas previstas
                      </div>
                      <div className="text-base sm:text-lg font-bold tabular-nums text-[var(--expense)] mt-0.5 whitespace-nowrap">
                        −{formatBRL(financials.monthProjectedExpenseCents, hideValues)}
                      </div>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <div className="text-xs font-medium text-[var(--ink-secondary)]">
                        Em caixa hoje
                      </div>
                      <div className="text-base sm:text-lg font-bold tabular-nums text-[var(--ink-primary)] mt-0.5 whitespace-nowrap">
                        {formatBRL(financials.totalCurrentBalanceCents, hideValues)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Elemento-assinatura: Gráfico de área acumulado (Realizado sólido vs Projetado tracejado) */}
                <div className="pt-2 border-t border-[var(--divider)]">
                  <MonthlyBalanceAreaChart
                    data={data}
                    selectedMonth={selectedMonth}
                    todayISO={todayISO}
                    hideValues={hideValues}
                    onRegisterAction={() => openNewTxModal("expense")}
                  />
                </div>
              </section>

              {/* 2. FAIXA HORIZONTAL DE CONTAS & CARTÕES */}
              <section aria-label="Contas e cartões">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    Contas e cartões
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab("accounts")}
                    className="text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] inline-flex items-center gap-1 transition-colors"
                  >
                    Gerenciar
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>

                <div className="flex gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible">
                  {(data.accounts || []).map((acc) => {
                    const bank = detectBankPreset(acc);
                    const isCard = acc.type === "credit_card";
                    const bal = isCard
                      ? financials.cardInvoiceMonth[acc.id] || 0
                      : financials.accountBalances[acc.id] || 0;
                    const limitCents = acc.limitCents || 0;
                    const usedPct =
                      isCard && limitCents > 0
                        ? Math.min(100, Math.round(((financials.cardTotalUnpaid[acc.id] || 0) / limitCents) * 100))
                        : 0;

                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => {
                          setSelectedCardIdToOpen(isCard ? acc.id : null);
                          setActiveTab("accounts");
                        }}
                        className="stage-card min-w-[210px] sm:min-w-0 p-4 text-left hover:-translate-y-0.5 transition-all duration-150"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: bank.primaryColor }}
                              aria-hidden="true"
                            />
                            <span className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                              {acc.name}
                            </span>
                          </span>
                          <span className="text-xs font-medium text-[var(--ink-secondary)] shrink-0">
                            {isCard
                              ? "Fatura"
                              : acc.type === "savings"
                              ? "Reserva"
                              : acc.type === "cash"
                              ? "Espécie"
                              : "Conta"}
                          </span>
                        </div>

                        <div className="mt-2.5">
                          <BigMoney
                            cents={bal}
                            hideValues={hideValues}
                            size="md"
                            className={
                              isCard && bal > 0
                                ? "text-[var(--expense)]"
                                : bal < 0
                                ? "text-[var(--expense)]"
                                : "text-[var(--ink-primary)]"
                            }
                          />
                        </div>

                        {isCard && limitCents > 0 ? (
                          <div className="mt-2.5 space-y-1">
                            <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${usedPct}%`,
                                  backgroundColor:
                                    usedPct >= 80 ? "var(--expense)" : bank.primaryColor,
                                }}
                              />
                            </div>
                            <div className="text-xs text-[var(--ink-secondary)] tabular-nums">
                              {usedPct}% do limite • vence dia {acc.dueDay || 12}
                            </div>
                          </div>
                        ) : (
                          <div className="mt-2 text-xs text-[var(--ink-secondary)] tabular-nums">
                            {acc.type === "savings" && financials.reserveCoverageMonths !== null
                              ? `Cobre ${String(financials.reserveCoverageMonths).replace(".", ",")} meses`
                              : "Saldo disponível"}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 3. PRÓXIMOS SHOWS (CARTÕES-INGRESSO) + PRECISA DA SUA AÇÃO */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Esquerda (7 cols): Próximos shows como cartões tipo ingresso */}
                <section className="lg:col-span-7 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-[var(--ink-primary)]">
                      Próximos shows
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab("shows")}
                      className="text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] inline-flex items-center gap-1"
                    >
                      Ver agenda completa
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>

                  {ticketShows.length === 0 ? (
                    <div className="stage-card">
                      <EmptyStateIllustration
                        variant="shows"
                        title="Nenhum show na agenda"
                        description="Cole sua agenda em texto ou cadastre um show manualmente para acompanhar os cachês."
                        actionLabel="Abrir Shows"
                        onAction={() => setActiveTab("shows")}
                      />
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {ticketShows.map((g) => {
                        const eff = getEffectiveGigStatus(g, todayISO);
                        const dayNum = g.date ? g.date.slice(8, 10) : "--";
                        const monthIdx = g.date ? Number(g.date.slice(5, 7)) - 1 : 0;
                        const monthAbbr = SHORT_MONTHS_UPPER[monthIdx] || "---";
                        const calc = computeGigNetCents(g);
                        const chip = {
                          confirmed: { label: "Confirmado", bg: "var(--income-bg)", ink: "var(--income-ink)" },
                          paid: { label: "Recebido", bg: "var(--accent-subtle)", ink: "var(--accent-subtle-ink)" },
                          receivable: { label: "A receber", bg: "var(--warning-bg)", ink: "var(--warning-ink)" },
                          needs_confirmation: { label: "Confirmar", bg: "var(--warning-bg)", ink: "var(--warning-ink)" },
                          tentative: { label: "A confirmar", bg: "var(--bg-subtle)", ink: "var(--ink-secondary)" },
                        }[eff] || { label: "Agendado", bg: "var(--bg-subtle)", ink: "var(--ink-secondary)" };

                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => {
                              setSelectedGigIdToOpen(g.id);
                              setActiveTab("shows");
                            }}
                            className="stage-card relative w-full text-left flex items-stretch overflow-hidden hover:-translate-y-0.5 transition-all duration-150 group"
                          >
                            {/* Canhoto esquerdo do ingresso: Dia grande + Mês abreviado */}
                            <div className="w-[74px] sm:w-[82px] shrink-0 bg-[#0F1115] text-[#F3F5F8] flex flex-col items-center justify-center py-4 px-2">
                              <span className="text-[26px] leading-none font-bold tabular-nums">
                                {dayNum}
                              </span>
                              <span className="text-xs font-bold tracking-wider text-[#C6F432] mt-1">
                                {monthAbbr}
                              </span>
                            </div>

                            {/* Picote vertical sutil de ingresso */}
                            <div className="relative w-0 border-l-2 border-dashed border-[var(--bg-canvas)] self-stretch" aria-hidden="true">
                              <span className="absolute -top-2 -left-[7px] w-3.5 h-3.5 rounded-full bg-[var(--bg-canvas)]" />
                              <span className="absolute -bottom-2 -left-[7px] w-3.5 h-3.5 rounded-full bg-[var(--bg-canvas)]" />
                            </div>

                            {/* Conteúdo do ingresso */}
                            <div className="flex-1 min-w-0 px-4 py-3.5 flex items-center justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm sm:text-[15px] font-bold text-[var(--ink-primary)] truncate group-hover:underline">
                                    {g.title}
                                  </span>
                                  {g.format && (
                                    <span className="text-xs font-medium px-2 py-0.5 rounded-[8px] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                                      {g.format}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-secondary)]">
                                  {g.time && (
                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                      <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                                      {g.time}
                                    </span>
                                  )}
                                  {g.location && (
                                    <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                                      <MapPin className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                                      {g.location}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="text-right shrink-0 space-y-1.5">
                                <div className="text-sm sm:text-base font-bold tabular-nums text-[var(--income)]">
                                  {calc.myGrossCents > 0
                                    ? formatBRL(calc.myGrossCents, hideValues)
                                    : "Sem valor"}
                                </div>
                                <span
                                  className="inline-block px-2.5 py-0.5 rounded-[8px] text-xs font-semibold"
                                  style={{ backgroundColor: chip.bg, color: chip.ink }}
                                >
                                  {chip.label}
                                </span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Direita (5 cols): Precisa da sua ação */}
                <section className="lg:col-span-5 stage-card p-5 flex flex-col">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-base font-bold text-[var(--ink-primary)] flex items-center gap-2">
                      Precisa da sua ação
                      {actionCount > 0 && (
                        <span className="px-2 py-0.5 rounded-[8px] bg-[#C6F432] text-[#111606] text-xs font-bold tabular-nums">
                          {actionCount}
                        </span>
                      )}
                    </h2>
                  </div>

                  {actionCount === 0 ? (
                    <div className="flex-1 flex items-center justify-center">
                      <EmptyStateIllustration
                        variant="inbox"
                        title="Tudo em dia"
                        description="Shows passados para confirmar, contas vencendo e alertas de sincronização aparecem aqui."
                        actionLabel="Adicionar conta fixa"
                        onAction={() => openNewTxModal("expense", "monthly")}
                      />
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--divider)]">
                      {syncStatus === "error" && (
                        <div className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--expense)]">
                              Erro ao sincronizar nuvem
                            </div>
                            <div className="text-xs text-[var(--ink-secondary)] truncate">
                              {syncErrorMsg || "Verifique sua conexão"}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => syncToCloud(data)}
                            className="btn-ghost-surface px-3 py-1.5 text-xs shrink-0"
                          >
                            Tentar
                          </button>
                        </div>
                      )}

                      {financials.gigsNeedingConfirmation.slice(0, 3).map((g) => (
                        <div key={g.id} className="py-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedGigIdToOpen(g.id);
                                setActiveTab("shows");
                              }}
                              className="text-sm font-semibold text-[var(--ink-primary)] hover:underline truncate text-left"
                            >
                              {g.title}
                            </button>
                            <span className="text-xs text-[var(--ink-secondary)] tabular-nums shrink-0">
                              {formatDateBR(g.date)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[var(--warning-ink)]">
                              Show passou — já recebeu?
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleQuickGigPaid(g)}
                                className="btn-lime px-2.5 py-1 text-xs"
                              >
                                Recebi
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuickGigReceivable(g)}
                                className="btn-ghost-surface px-2.5 py-1 text-xs"
                              >
                                A receber
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}

                      {overdueTxs.slice(0, 3).map((t) => (
                        <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                              {t.description}
                            </div>
                            <div className="text-xs font-medium text-[var(--expense)] tabular-nums">
                              Venceu em {formatDateBR(t.date)} • −{formatBRL(t.amountCents, hideValues)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleTxStatus(t)}
                            className="btn-ghost-surface px-3 py-1.5 text-xs shrink-0"
                          >
                            Pagar
                          </button>
                        </div>
                      ))}

                      {receivableGigs.slice(0, 2).map((g) => (
                        <div key={`rec_${g.id}`} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedGigIdToOpen(g.id);
                                setActiveTab("shows");
                              }}
                              className="text-sm font-semibold text-[var(--ink-primary)] hover:underline truncate block text-left"
                            >
                              {g.title}
                            </button>
                            <div className="text-xs font-medium text-[var(--warning-ink)] tabular-nums">
                              A receber • {formatBRL(computeGigNetCents(g).remainingCents, hideValues)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleQuickGigPaid(g)}
                            className="btn-lime px-3 py-1.5 text-xs shrink-0"
                          >
                            Confirmar
                          </button>
                        </div>
                      ))}

                      {dueSoonTxs.slice(0, 2).map((t) => (
                        <div key={`due_${t.id}`} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                              {t.description}
                            </div>
                            <div className="text-xs text-[var(--ink-secondary)] tabular-nums">
                              Vence em {formatDateBR(t.date)} • −{formatBRL(t.amountCents, hideValues)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleTxStatus(t)}
                            className="btn-ghost-surface px-3 py-1.5 text-xs shrink-0"
                          >
                            Pagar
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* 4. ANALÍTICO: GASTOS POR CATEGORIA (ROSCA) + EVOLUÇÃO DE RECEITA (BARRAS 6-12M) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-5 stage-card p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-[var(--ink-primary)]">
                      Gastos por categoria
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab("planning")}
                      className="text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    >
                      Limites
                    </button>
                  </div>
                  <CategoryDonutChart
                    breakdown={financials.categoryBreakdownMonth}
                    categories={data.categories}
                    totalExpenseCents={financials.monthProjectedExpenseCents}
                    hideValues={hideValues}
                    onRegisterExpense={() => openNewTxModal("expense")}
                  />
                </section>

                <section className="lg:col-span-7 stage-card p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-[var(--ink-primary)]">
                      Evolução de receita
                    </h2>
                    {financials.incomeAvg3 > 0 && (
                      <span className="text-xs font-medium text-[var(--ink-secondary)] tabular-nums">
                        Média 3m: <strong className="text-[var(--ink-primary)]">{formatBRL(financials.incomeAvg3, hideValues)}</strong>
                      </span>
                    )}
                  </div>
                  <MonthlyRevenueBarChart
                    series={financials.monthlyRevenue12m}
                    selectedMonth={selectedMonth}
                    hideValues={hideValues}
                    onAddShow={() => setActiveTab("shows")}
                  />
                </section>
              </div>
            </div>
          )}

          {/* ABA 2: LANÇAMENTOS (CHIPS + TABELA DENSA ~44PX + PAINEL LATERAL) */}
          {activeTab === "transactions" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
                    Lançamentos
                  </h1>
                  <p className="text-sm text-[var(--ink-secondary)]">
                    {formatMonthLabel(selectedMonth)} • {filteredTransactions.length} registro(s)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openNewTxModal("expense")}
                  className="btn-lime px-4 py-2.5 text-sm"
                >
                  <Plus className="w-4 h-4" strokeWidth={2} />
                  Registrar
                </button>
              </div>

              {/* Entrada rápida por texto */}
              <form onSubmit={handleInlineQuickSubmit} className="stage-card p-3.5 space-y-2">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Sparkles
                      className="w-4 h-4 text-[var(--ink-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2"
                      strokeWidth={1.75}
                    />
                    <input
                      type="text"
                      value={quickEntryInput}
                      onChange={(e) => setQuickEntryInput(e.target.value)}
                      placeholder='Digite rápido: "pix 35 almoço" ou "recebi 800 cachê" e pressione Enter'
                      className="input-stage w-full pl-10 pr-3.5 py-2.5"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!inlineQuickPreview}
                    className="btn-lime px-4 py-2.5 text-sm shrink-0"
                  >
                    Lançar
                  </button>
                </div>
                {inlineQuickPreview && (
                  <div className="text-xs text-[var(--ink-secondary)] px-1 tabular-nums">
                    Pronto para salvar:{" "}
                    <strong style={{ color: inlineQuickPreview.type === "income" ? "var(--income)" : "var(--expense)" }}>
                      {inlineQuickPreview.type === "income" ? "+" : "−"}
                      {formatBRL(inlineQuickPreview.amountCents)}
                    </strong>{" "}
                    • {inlineQuickPreview.description} • {inlineQuickPreview.paymentMethod}
                  </div>
                )}
              </form>

              {/* Filtros em chips + busca */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: "all", label: "Todos" },
                    { id: "confirmed", label: "Realizados" },
                    { id: "pending", label: "Previstos" },
                    { id: "overdue", label: "Atrasados" },
                  ].map((chip) => {
                    const active = filterStatus === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setFilterStatus(chip.id)}
                        className="filter-chip"
                        style={{
                          backgroundColor: active ? "#0F1115" : "var(--bg-surface)",
                          color: active ? "#C6F432" : "var(--ink-secondary)",
                          boxShadow: active ? "none" : "var(--shadow-card)",
                        }}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                  <span className="w-px h-5 bg-[var(--divider)] mx-1 hidden sm:inline-block" />
                  {[
                    { id: "all", label: "Tudo" },
                    { id: "income", label: "Entradas" },
                    { id: "expense", label: "Saídas" },
                  ].map((chip) => {
                    const active = filterType === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setFilterType(chip.id)}
                        className="filter-chip"
                        style={{
                          backgroundColor: active ? "var(--accent-subtle)" : "var(--bg-surface)",
                          color: active ? "var(--accent-subtle-ink)" : "var(--ink-secondary)",
                          boxShadow: active ? "none" : "var(--shadow-card)",
                        }}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-56">
                    <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                    <input
                      ref={txSearchInputRef}
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Filtrar ( / )"
                      className="input-stage bg-[var(--bg-surface)] w-full pl-9 pr-3 py-2 text-sm"
                    />
                  </div>
                  <select
                    value={filterAccount}
                    onChange={(e) => setFilterAccount(e.target.value)}
                    aria-label="Filtrar por conta"
                    className="input-stage bg-[var(--bg-surface)] px-3 py-2 text-sm"
                  >
                    <option value="all">Todas contas</option>
                    {(data.accounts || []).map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                  <select
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    aria-label="Filtrar por categoria"
                    className="input-stage bg-[var(--bg-surface)] px-3 py-2 text-sm"
                  >
                    <option value="all">Categorias</option>
                    {(data.categories || []).map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <select
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    aria-label="Ordenar lançamentos"
                    className="input-stage bg-[var(--bg-surface)] px-3 py-2 text-sm"
                  >
                    <option value="date_desc">Mais recentes</option>
                    <option value="date_asc">Mais antigos</option>
                    <option value="amount_desc">Maior valor</option>
                    <option value="amount_asc">Menor valor</option>
                  </select>
                </div>
              </div>

              {/* Tabela densa (~44px por linha) */}
              <div className="stage-card overflow-hidden">
                {filteredTransactions.length === 0 ? (
                  <EmptyStateIllustration
                    variant="chart"
                    title={`Nenhum lançamento em ${formatMonthLabel(selectedMonth)}`}
                    description="Use a entrada rápida acima ou clique abaixo para registrar uma receita ou despesa."
                    actionLabel="Registrar lançamento"
                    onAction={() => openNewTxModal("expense")}
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--divider)] text-xs font-semibold text-[var(--ink-secondary)]">
                          <th scope="col" className="py-3 pl-4 pr-2 w-10" aria-label="Conciliado" />
                          <th scope="col" className="py-3 px-2 w-28">Data</th>
                          <th scope="col" className="py-3 px-3">Descrição</th>
                          <th scope="col" className="py-3 px-3 hidden md:table-cell">Categoria</th>
                          <th scope="col" className="py-3 px-3 hidden sm:table-cell">Conta</th>
                          <th scope="col" className="py-3 px-3">Status</th>
                          <th scope="col" className="py-3 px-4 text-right">Valor</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--divider)] text-sm">
                        {filteredTransactions.map((tx) => {
                          const eff = getEffectiveStatus(tx, todayISO);
                          const cat = (data.categories || []).find((c) => c.id === tx.categoryId);
                          const acc = (data.accounts || []).find((a) => a.id === tx.accountId);
                          const bank = acc ? detectBankPreset(acc) : null;
                          const stBadge = {
                            confirmed: { label: "Realizado", bg: "var(--income-bg)", ink: "var(--income-ink)" },
                            overdue: { label: "Atrasado", bg: "var(--expense-bg)", ink: "var(--expense-ink)" },
                            cancelled: { label: "Cancelado", bg: "var(--bg-subtle)", ink: "var(--ink-secondary)" },
                            pending: { label: "Previsto", bg: "var(--warning-bg)", ink: "var(--warning-ink)" },
                          }[eff];

                          return (
                            <tr
                              key={tx.id}
                              onClick={() => setDetailTx(tx)}
                              className="h-[46px] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors duration-150"
                            >
                              <td
                                className="py-2 pl-4 pr-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleReconciled(tx)}
                                  title="Marcar como conciliado"
                                  aria-label={`Conciliar ${tx.description}`}
                                  className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                                >
                                  {tx.reconciled ? (
                                    <CheckSquare className="w-4 h-4 text-[var(--income)]" strokeWidth={1.75} />
                                  ) : (
                                    <Square className="w-4 h-4" strokeWidth={1.75} />
                                  )}
                                </button>
                              </td>

                              <td className="py-2 px-2 whitespace-nowrap tabular-nums text-xs font-medium text-[var(--ink-secondary)]">
                                {formatDateBR(tx.date)}
                              </td>

                              <td className="py-2 px-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {cat && <CategoryIconBadge category={cat} size="sm" />}
                                  <div className="min-w-0 flex items-center gap-2 flex-wrap">
                                    <span
                                      className={`font-semibold truncate ${
                                        eff === "cancelled"
                                          ? "line-through text-[var(--ink-muted)]"
                                          : "text-[var(--ink-primary)]"
                                      }`}
                                    >
                                      {tx.description}
                                    </span>
                                    {tx.installmentTotal > 1 && (
                                      <span className="text-xs px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-secondary)] tabular-nums">
                                        {tx.installmentNumber}/{tx.installmentTotal}
                                      </span>
                                    )}
                                    {tx.splits?.length > 0 && (
                                      <span className="text-xs px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-secondary)] inline-flex items-center gap-1">
                                        <Split className="w-3 h-3" strokeWidth={1.75} /> Split
                                      </span>
                                    )}
                                    {tx.hasAttachment && (
                                      <Paperclip className="w-3.5 h-3.5 text-[var(--ink-secondary)]" strokeWidth={1.75} />
                                    )}
                                  </div>
                                </div>
                              </td>

                              <td className="py-2 px-3 hidden md:table-cell text-xs text-[var(--ink-secondary)] truncate max-w-[160px]">
                                {cat?.name || (tx.type === "transfer" ? "Transferência" : "Fatura")}
                              </td>

                              <td className="py-2 px-3 hidden sm:table-cell whitespace-nowrap text-xs font-medium text-[var(--ink-primary)]">
                                {acc ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <span
                                      className="w-2 h-2 rounded-full"
                                      style={{ backgroundColor: bank?.primaryColor || "#64748B" }}
                                    />
                                    {acc.name}
                                  </span>
                                ) : (
                                  <span className="text-[var(--ink-muted)]">Sem conta</span>
                                )}
                              </td>

                              <td
                                className="py-2 px-3 whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleTxStatus(tx)}
                                  className="px-2.5 py-1 rounded-[8px] text-xs font-semibold"
                                  style={{ backgroundColor: stBadge.bg, color: stBadge.ink }}
                                >
                                  {stBadge.label}
                                </button>
                              </td>

                              <td className="py-2 px-4 text-right whitespace-nowrap tabular-nums font-bold">
                                <span
                                  style={{
                                    color:
                                      tx.type === "income"
                                        ? "var(--income)"
                                        : tx.type === "expense"
                                        ? "var(--expense)"
                                        : "var(--ink-primary)",
                                  }}
                                >
                                  {tx.type === "income" ? "+" : tx.type === "expense" ? "−" : ""}
                                  {formatBRL(tx.amountCents, hideValues)}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* DEMAIS ABAS (CODE-SPLIT) */}
          <Suspense fallback={<ViewSkeleton />}>
            {activeTab === "shows" && (
              <ShowsView
                data={data}
                financials={financials}
                selectedMonth={selectedMonth}
                hideValues={hideValues}
                initialSelectedGigId={selectedGigIdToOpen}
                onClearInitialGig={() => setSelectedGigIdToOpen(null)}
                updateState={updateState}
                onToast={showToast}
              />
            )}

            {activeTab === "calendar" && (
              <CalendarCashflowView
                data={data}
                selectedMonth={selectedMonth}
                hideValues={hideValues}
              />
            )}

            {activeTab === "planning" && (
              <PlanningAndGoalsView
                data={data}
                financials={financials}
                selectedMonth={selectedMonth}
                hideValues={hideValues}
                updateState={updateState}
              />
            )}

            {activeTab === "reports" && (
              <ReportsView
                data={data}
                financials={financials}
                selectedMonth={selectedMonth}
                hideValues={hideValues}
              />
            )}

            {activeTab === "debts" && (
              <DebtsView
                data={data}
                hideValues={hideValues}
                updateState={updateState}
                onToast={showToast}
              />
            )}

            {activeTab === "accounts" && (
              <AccountsView
                data={data}
                financials={financials}
                selectedMonth={selectedMonth}
                hideValues={hideValues}
                initialCardId={selectedCardIdToOpen}
                onClearInitialCard={() => setSelectedCardIdToOpen(null)}
                updateState={updateState}
                onToast={showToast}
              />
            )}

            {activeTab === "settings" && (
              <SettingsView
                data={data}
                user={user}
                updateState={updateState}
                onToast={showToast}
              />
            )}
          </Suspense>
        </main>
      </div>

      {/* PAINEL LATERAL DE DETALHES DO LANÇAMENTO */}
      {detailTx && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex justify-end"
          onClick={() => setDetailTx(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Detalhes de ${detailTx.description}`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[var(--bg-surface)] h-full flex flex-col p-6 justify-between"
            style={{ boxShadow: "var(--shadow-popover)" }}
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                    {detailTx.type === "income"
                      ? "Receita"
                      : detailTx.type === "expense"
                      ? "Despesa"
                      : detailTx.type === "transfer"
                      ? "Transferência"
                      : "Pagamento de fatura"}
                  </span>
                  <h2 className="text-lg font-bold text-[var(--ink-primary)] mt-0.5">
                    {detailTx.description}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailTx(null)}
                  aria-label="Fechar detalhes"
                  className="p-2 rounded-[10px] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              <div className="stage-subtle p-4">
                <BigMoney
                  cents={detailTx.type === "expense" ? -detailTx.amountCents : detailTx.amountCents}
                  hideValues={hideValues}
                  signed={detailTx.type === "income" || detailTx.type === "expense"}
                  size="lg"
                  className={
                    detailTx.type === "income"
                      ? "text-[var(--income)]"
                      : detailTx.type === "expense"
                      ? "text-[var(--expense)]"
                      : "text-[var(--ink-primary)]"
                  }
                />
              </div>

              <dl className="divide-y divide-[var(--divider)] text-sm">
                <div className="py-3 flex justify-between">
                  <dt className="text-[var(--ink-secondary)]">Data</dt>
                  <dd className="font-semibold tabular-nums">{formatDateBR(detailTx.date)}</dd>
                </div>
                <div className="py-3 flex justify-between">
                  <dt className="text-[var(--ink-secondary)]">Forma</dt>
                  <dd className="font-semibold">{detailTx.paymentMethod || "Pix"}</dd>
                </div>
                <div className="py-3 flex justify-between">
                  <dt className="text-[var(--ink-secondary)]">Categoria</dt>
                  <dd className="font-semibold">
                    {(data.categories || []).find((c) => c.id === detailTx.categoryId)?.name || "—"}
                  </dd>
                </div>
                <div className="py-3 flex justify-between">
                  <dt className="text-[var(--ink-secondary)]">Conta</dt>
                  <dd className="font-semibold">
                    {(data.accounts || []).find((a) => a.id === detailTx.accountId)?.name || "—"}
                  </dd>
                </div>
                {detailTx.notes && (
                  <div className="py-3">
                    <dt className="text-[var(--ink-secondary)] mb-1">Observações</dt>
                    <dd className="text-[var(--ink-primary)]">{detailTx.notes}</dd>
                  </div>
                )}
              </dl>

              {detailTx.hasAttachment && (
                <button
                  type="button"
                  onClick={() => handleOpenAttachment(detailTx)}
                  className="btn-ghost-surface w-full py-2.5 text-sm"
                >
                  <Paperclip className="w-4 h-4" strokeWidth={1.75} />
                  Ver comprovante anexado
                </button>
              )}
            </div>

            <div className="pt-4 border-t border-[var(--divider)] flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => toggleTxStatus(detailTx)}
                className="btn-lime flex-1 py-2.5 text-sm"
              >
                {detailTx.status === "confirmed" ? "Marcar previsto" : "Marcar realizado"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = detailTx;
                  setDetailTx(null);
                  setEditingTx(target);
                  setTxModalOpen(true);
                }}
                className="btn-ghost-surface px-4 py-2.5 text-sm"
              >
                <Edit3 className="w-4 h-4" strokeWidth={1.75} />
                Editar
              </button>
              <button
                type="button"
                onClick={() => handleDeleteTx(detailTx)}
                aria-label="Excluir lançamento"
                className="p-2.5 rounded-[10px] text-[var(--expense)] hover:bg-[var(--expense-bg)]"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NAVEGAÇÃO INFERIOR MOBILE (390px) — 5 ITENS + BOTÃO CENTRAL LIMA */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0F1115] text-[#9AA3B2] border-t border-[#232833] px-2 pb-safe no-print"
        aria-label="Navegação mobile"
      >
        <div className="grid grid-cols-5 items-center h-[68px]">
          <button
            type="button"
            onClick={() => {
              setActiveTab("dashboard");
              setMoreDrawerOpen(false);
            }}
            className={`flex flex-col items-center justify-center gap-1 text-xs font-semibold ${
              activeTab === "dashboard" ? "text-[#C6F432]" : "text-[#9AA3B2]"
            }`}
          >
            <LayoutDashboard className="w-5 h-5" strokeWidth={1.75} />
            <span>Início</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("transactions");
              setMoreDrawerOpen(false);
            }}
            className={`flex flex-col items-center justify-center gap-1 text-xs font-semibold ${
              activeTab === "transactions" ? "text-[#C6F432]" : "text-[#9AA3B2]"
            }`}
          >
            <Receipt className="w-5 h-5" strokeWidth={1.75} />
            <span>Lançam.</span>
          </button>

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => openNewTxModal("expense")}
              aria-label="Novo lançamento"
              className="-mt-6 w-14 h-14 rounded-[16px] bg-[#C6F432] hover:bg-[#B7E820] text-[#111606] flex items-center justify-center shadow-lg active:scale-95 transition-transform"
            >
              <Plus className="w-7 h-7" strokeWidth={2.4} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab("shows");
              setMoreDrawerOpen(false);
            }}
            className={`flex flex-col items-center justify-center gap-1 text-xs font-semibold ${
              activeTab === "shows" ? "text-[#C6F432]" : "text-[#9AA3B2]"
            }`}
          >
            <Music className="w-5 h-5" strokeWidth={1.75} />
            <span>Shows</span>
          </button>

          <button
            type="button"
            onClick={() => setMoreDrawerOpen(!moreDrawerOpen)}
            className={`flex flex-col items-center justify-center gap-1 text-xs font-semibold ${
              moreDrawerOpen ? "text-[#C6F432]" : "text-[#9AA3B2]"
            }`}
          >
            <MoreHorizontal className="w-5 h-5" strokeWidth={1.75} />
            <span>Mais</span>
          </button>
        </div>
      </nav>

      {/* MENU "MAIS" NO MOBILE */}
      {moreDrawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/55 flex items-end"
          onClick={() => setMoreDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-[var(--bg-surface)] rounded-t-[16px] p-5 space-y-2"
          >
            <div className="flex justify-between items-center mb-2">
              <span className="font-bold text-base text-[var(--ink-primary)]">Mais telas</span>
              <button
                type="button"
                onClick={() => setMoreDrawerOpen(false)}
                aria-label="Fechar menu"
                className="p-2 rounded-[10px] text-[var(--ink-secondary)]"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>
            {[
              { id: "calendar", label: "Calendário mensal", icon: CalendarIcon },
              { id: "planning", label: "Planejamento & Orçamento", icon: Target },
              { id: "reports", label: "Relatórios & Exportação", icon: BarChart3 },
              { id: "debts", label: "Dívidas (fora das despesas)", icon: HandCoins },
              { id: "accounts", label: "Contas & Cartões", icon: CreditCard },
              { id: "settings", label: "Configurações & Google Calendar", icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMoreDrawerOpen(false);
                  }}
                  className="w-full min-h-[46px] flex items-center gap-3 px-3.5 rounded-[10px] hover:bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--ink-primary)]"
                >
                  <Icon className="w-5 h-5 text-[var(--ink-secondary)]" strokeWidth={1.75} />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TOAST COM DESFAZER */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-24 lg:bottom-6 right-4 left-4 sm:left-auto z-50 bg-[#0F1115] text-[#F3F5F8] px-4 py-3 rounded-[10px] flex items-center justify-between gap-4"
          style={{ boxShadow: "var(--shadow-popover)" }}
        >
          <span className="text-sm font-medium">{toast}</span>
          {undoTx && (
            <button
              type="button"
              onClick={handleUndo}
              className="btn-lime px-3 py-1.5 text-xs shrink-0"
            >
              <Undo2 className="w-3.5 h-3.5" strokeWidth={2} />
              Desfazer
            </button>
          )}
        </div>
      )}

      {/* PALETA DE COMANDOS (CTRL+K) */}
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        data={data}
        hideValues={hideValues}
        isDark={isDark}
        onNavigate={(tab) => setActiveTab(tab)}
        onNewTx={(t) => openNewTxModal(t)}
        onToggleTheme={() =>
          updateState((prev) => ({
            ...prev,
            settings: { ...prev.settings, theme: isDark ? "light" : "dark" },
          }))
        }
        onToggleHideValues={() =>
          updateState((prev) => ({
            ...prev,
            settings: { ...prev.settings, hideValues: !prev.settings?.hideValues },
          }))
        }
        onOpenGig={(g) => {
          setSelectedGigIdToOpen(g.id);
          setActiveTab("shows");
        }}
        onEditTx={(tx) => {
          setEditingTx(tx);
          setTxModalOpen(true);
        }}
      />

      {/* MODAL DE LANÇAMENTO */}
      {txModalOpen && (
        <TransactionModal
          data={data}
          editingTx={editingTx}
          initialType={txInitialType}
          initialRecurrence={txInitialRecurrence}
          lastTx={data.transactions?.[0] || null}
          onClose={() => setTxModalOpen(false)}
          updateState={updateState}
          onToast={showToast}
        />
      )}

      {/* MODAL ANEXO LOCAL */}
      {viewingAttachment && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setViewingAttachment(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="stage-card max-w-lg w-full p-5"
          >
            <div className="flex justify-between items-center mb-3">
              <span className="font-bold text-sm">{viewingAttachment.title}</span>
              <button
                type="button"
                onClick={() => setViewingAttachment(null)}
                aria-label="Fechar comprovante"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>
            {viewingAttachment.dataUrl.startsWith("data:image") ? (
              <img
                src={viewingAttachment.dataUrl}
                alt="Comprovante"
                className="max-h-[70vh] mx-auto rounded-[10px]"
              />
            ) : (
              <iframe
                src={viewingAttachment.dataUrl}
                title="Comprovante"
                className="w-full h-[65vh] rounded-[10px]"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
