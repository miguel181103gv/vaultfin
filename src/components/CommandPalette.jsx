import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Search,
  Plus,
  Music,
  Receipt,
  LayoutDashboard,
  Calendar as CalendarIcon,
  Target,
  BarChart3,
  CreditCard,
  Settings,
  RefreshCw,
  Eye,
  Sun,
  Moon,
  X,
} from "lucide-react";
import { formatBRL } from "../domain/money";
import { formatDateBR } from "../domain/dates";

export default function CommandPalette({
  open,
  onClose,
  data,
  hideValues,
  isDark,
  onNavigate,
  onNewTx,
  onToggleTheme,
  onToggleHideValues,
  onOpenGig,
  onEditTx,
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo(
    () => [
      { id: "act_new", label: "Novo lançamento", hint: "N", icon: Plus, run: () => onNewTx("expense") },
      { id: "act_hide", label: hideValues ? "Mostrar valores" : "Ocultar valores", hint: "", icon: Eye, run: onToggleHideValues },
      { id: "act_theme", label: isDark ? "Alternar para tema claro" : "Alternar para tema escuro", hint: "", icon: isDark ? Sun : Moon, run: onToggleTheme },
      { id: "nav_dash", label: "Ir para Início", hint: "G D", icon: LayoutDashboard, run: () => onNavigate("dashboard") },
      { id: "nav_tx", label: "Ir para Lançamentos", hint: "G L", icon: Receipt, run: () => onNavigate("transactions") },
      { id: "nav_shows", label: "Ir para Shows", hint: "G S", icon: Music, run: () => onNavigate("shows") },
      { id: "nav_cal", label: "Ir para Calendário", hint: "", icon: CalendarIcon, run: () => onNavigate("calendar") },
      { id: "nav_plan", label: "Ir para Planejamento & Orçamento", hint: "", icon: Target, run: () => onNavigate("planning") },
      { id: "nav_rep", label: "Ir para Relatórios", hint: "", icon: BarChart3, run: () => onNavigate("reports") },
      { id: "nav_acc", label: "Ir para Contas & Cartões", hint: "G A", icon: CreditCard, run: () => onNavigate("accounts") },
      { id: "nav_set", label: "Ir para Configurações", hint: "G C", icon: Settings, run: () => onNavigate("settings") },
    ],
    [hideValues, isDark, onNavigate, onNewTx, onToggleHideValues, onToggleTheme]
  );

  const q = query.trim().toLowerCase();

  const filteredActions = useMemo(() => {
    if (!q) return actions.slice(0, 8);
    return actions.filter((a) => a.label.toLowerCase().includes(q));
  }, [actions, q]);

  const matchedGigs = useMemo(() => {
    if (!q) return [];
    return (data.gigs || [])
      .filter(
        (g) =>
          g.status !== "cancelled" &&
          ((g.title || "").toLowerCase().includes(q) ||
            (g.location || "").toLowerCase().includes(q) ||
            (g.contractor || "").toLowerCase().includes(q))
      )
      .slice(0, 5);
  }, [data.gigs, q]);

  const matchedTxs = useMemo(() => {
    if (!q) return [];
    return (data.transactions || [])
      .filter((t) => (t.description || "").toLowerCase().includes(q))
      .slice(0, 5);
  }, [data.transactions, q]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de comandos"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-[#14171E] border border-stone-200 dark:border-[#252A36] rounded-[10px] overflow-hidden shadow-xl"
      >
        <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-stone-200 dark:border-[#252A36]">
          <Search className="w-4 h-4 text-zinc-500 shrink-0" strokeWidth={1.5} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && filteredActions[0]) {
                filteredActions[0].run();
                onClose();
              }
            }}
            placeholder="Buscar comando, show ou lançamento..."
            className="w-full bg-transparent text-sm text-[#18181B] dark:text-[#ECECEF] placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar busca"
            className="p-1 rounded text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-2 text-xs">
          {filteredActions.length > 0 && (
            <div>
              <div className="px-2 py-1 text-xs font-medium text-zinc-500">
                Ações e navegação
              </div>
              {filteredActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      act.run();
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-[10px] hover:bg-stone-100 dark:hover:bg-[#232836] text-left transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-[#18181B] dark:text-[#ECECEF] font-medium">
                      <Icon className="w-4 h-4 text-zinc-500" strokeWidth={1.5} />
                      {act.label}
                    </span>
                    {act.hint && (
                      <kbd className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-[#1D212B] border border-stone-200 dark:border-[#252A36] text-xs text-zinc-600 dark:text-[#586171] dark:text-[#909BAE]">
                        {act.hint}
                      </kbd>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {matchedGigs.length > 0 && (
            <div>
              <div className="px-2 py-1 text-xs font-medium text-zinc-500">Shows</div>
              {matchedGigs.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    onOpenGig(g);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-[10px] hover:bg-stone-100 dark:hover:bg-[#232836] text-left"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#18181B] dark:text-[#ECECEF] truncate">
                      {g.title}
                    </div>
                    <div className="text-xs text-zinc-500">
                      {formatDateBR(g.date)} {g.time ? `• ${g.time}` : ""}
                    </div>
                  </div>
                  <span className="tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                    {g.feeCents > 0 ? formatBRL(g.feeCents, hideValues) : "Sem valor"}
                  </span>
                </button>
              ))}
            </div>
          )}

          {matchedTxs.length > 0 && (
            <div>
              <div className="px-2 py-1 text-xs font-medium text-zinc-500">Lançamentos</div>
              {matchedTxs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onEditTx(t);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-[10px] hover:bg-stone-100 dark:hover:bg-[#232836] text-left"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#18181B] dark:text-[#ECECEF] truncate">
                      {t.description}
                    </div>
                    <div className="text-xs text-zinc-500">{formatDateBR(t.date)}</div>
                  </div>
                  <span
                    className={`tabular-nums font-medium ${
                      t.type === "income"
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-rose-700 dark:text-rose-400"
                    }`}
                  >
                    {t.type === "income" ? "+" : "−"}
                    {formatBRL(t.amountCents, hideValues)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredActions.length === 0 && matchedGigs.length === 0 && matchedTxs.length === 0 && (
            <div className="py-6 text-center text-zinc-500">
              Nenhum resultado para "{query}".
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
