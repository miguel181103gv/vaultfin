import React, { useMemo, useState } from "react";
import { formatBRL, computeGigNetCents } from "../domain/money";
import { getMonthKey, formatDateBR } from "../domain/dates";
import { getEffectiveStatus, getEffectiveGigStatus } from "../domain/financeEngine";
import { CategoryIconBadge, EmptyStateIllustration } from "./DesignPrimitives";

/**
 * Gráfico de área assinatura do Dashboard:
 * Saldo acumulado ao longo do mês — linha sólida = realizado, tracejada = projetado (shows + contas).
 */
export function MonthlyBalanceAreaChart({
  data,
  selectedMonth,
  todayISO,
  hideValues,
  onRegisterAction,
}) {
  const [hoverDay, setHoverDay] = useState(null);

  const chartData = useMemo(() => {
    const [year, month] = selectedMonth.split("-").map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const accounts = (data.accounts || []).filter((a) => a.type !== "credit_card");
    const accIds = new Set(accounts.map((a) => a.id));
    const txs = data.transactions || [];
    const gigs = data.gigs || [];
    const includeMaybe = Boolean(data.settings?.includeMaybeGigs);

    // Saldo de abertura no dia 1 do mês selecionado
    let openingBalance = accounts.reduce((sum, a) => sum + (Number(a.initialBalanceCents) || 0), 0);
    txs.forEach((tx) => {
      const eff = getEffectiveStatus(tx, todayISO);
      if (eff === "cancelled") return;
      const m = getMonthKey(tx.date);
      if (m >= selectedMonth) return;
      const amt = Number(tx.amountCents) || 0;
      if (tx.type === "income" && accIds.has(tx.accountId)) openingBalance += amt;
      if ((tx.type === "expense" || tx.type === "card_payment") && accIds.has(tx.accountId)) {
        openingBalance -= amt;
      }
      if (tx.type === "transfer") {
        if (accIds.has(tx.fromAccountId)) openingBalance -= amt;
        if (accIds.has(tx.toAccountId)) openingBalance += amt;
      }
    });

    // Deltas por dia do mês
    const realizedDelta = new Array(daysInMonth + 1).fill(0);
    const projectedDelta = new Array(daysInMonth + 1).fill(0);
    const dayEvents = Array.from({ length: daysInMonth + 1 }, () => []);
    let activityCount = 0;

    txs.forEach((tx) => {
      const eff = getEffectiveStatus(tx, todayISO);
      if (eff === "cancelled") return;
      if (getMonthKey(tx.date) !== selectedMonth) return;
      const day = Math.min(daysInMonth, Math.max(1, Number(tx.date.slice(8, 10)) || 1));
      const amt = Number(tx.amountCents) || 0;

      if (tx.type === "income" && accIds.has(tx.accountId)) {
        activityCount += 1;
        projectedDelta[day] += amt;
        if (eff === "confirmed") realizedDelta[day] += amt;
        dayEvents[day].push({ label: tx.description, amountCents: amt, kind: "in" });
      } else if ((tx.type === "expense" || tx.type === "card_payment") && accIds.has(tx.accountId)) {
        activityCount += 1;
        projectedDelta[day] -= amt;
        if (eff === "confirmed") realizedDelta[day] -= amt;
        dayEvents[day].push({ label: tx.description, amountCents: -amt, kind: "out" });
      }
    });

    gigs.forEach((g) => {
      const eff = getEffectiveGigStatus(g, todayISO);
      if (eff === "cancelled" || eff === "paid") return;
      if (getMonthKey(g.date) !== selectedMonth) return;
      if (eff === "tentative" && !includeMaybe) return;
      if (eff === "needs_confirmation") return;

      const day = Math.min(daysInMonth, Math.max(1, Number(g.date.slice(8, 10)) || 1));
      const calc = computeGigNetCents(g);
      const val = eff === "receivable" ? calc.remainingCents : Math.max(0, calc.netCents);
      if (val > 0) {
        activityCount += 1;
        projectedDelta[day] += val;
        dayEvents[day].push({ label: `Show: ${g.title}`, amountCents: val, kind: "gig" });
      }
    });

    const currentMonthKey = todayISO.slice(0, 7);
    const todayDay =
      selectedMonth < currentMonthKey
        ? daysInMonth
        : selectedMonth > currentMonthKey
        ? 0
        : Math.min(daysInMonth, Number(todayISO.slice(8, 10)) || 1);

    const points = [];
    let runRealized = openingBalance;
    let runProjected = openingBalance;

    for (let d = 1; d <= daysInMonth; d++) {
      runRealized += realizedDelta[d];
      runProjected += projectedDelta[d];
      const iso = `${selectedMonth}-${String(d).padStart(2, "0")}`;
      points.push({
        day: d,
        iso,
        realized: d <= todayDay ? runRealized : null,
        projected: runProjected,
        events: dayEvents[d],
      });
    }

    const allVals = points.flatMap((p) =>
      p.realized !== null ? [p.realized, p.projected] : [p.projected]
    );
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    const span = Math.max(50000, rawMax - rawMin);
    const pad = Math.round(span * 0.18);
    const minVal = rawMin < 0 ? rawMin - pad : Math.max(0, rawMin - pad);
    const maxVal = rawMax + pad;

    return {
      points,
      daysInMonth,
      todayDay,
      minVal,
      maxVal,
      hasData: activityCount > 0 || openingBalance !== 0,
    };
  }, [data.accounts, data.transactions, data.gigs, data.settings?.includeMaybeGigs, selectedMonth, todayISO]);

  if (!chartData.hasData) {
    return (
      <EmptyStateIllustration
        variant="chart"
        title="Curva do mês ainda sem movimento"
        description="Registre seu saldo inicial, uma despesa fixa ou sincronize seus shows para acompanhar o saldo projetado dia a dia."
        actionLabel="Registrar primeiro valor"
        onAction={onRegisterAction}
        primaryCta
      />
    );
  }

  const width = 760;
  const height = 190;
  const padL = 8;
  const padR = 12;
  const padT = 18;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const range = Math.max(1, chartData.maxVal - chartData.minVal);

  const xOf = (day) =>
    padL + ((day - 1) / Math.max(1, chartData.daysInMonth - 1)) * innerW;
  const yOf = (val) => padT + innerH - ((val - chartData.minVal) / range) * innerH;
  const zeroY = yOf(0);

  const realizedPoints = chartData.points.filter((p) => p.realized !== null);
  const projectedPoints =
    chartData.todayDay > 0
      ? chartData.points.filter((p) => p.day >= chartData.todayDay)
      : chartData.points;

  const toLinePath = (pts, key) =>
    pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.day).toFixed(1)},${yOf(p[key]).toFixed(1)}`)
      .join(" ");

  const realizedLine = toLinePath(realizedPoints, "realized");
  const realizedArea =
    realizedPoints.length > 1
      ? `${realizedLine} L${xOf(realizedPoints[realizedPoints.length - 1].day).toFixed(1)},${(
          padT + innerH
        ).toFixed(1)} L${xOf(realizedPoints[0].day).toFixed(1)},${(padT + innerH).toFixed(1)} Z`
      : "";

  // Conecta a curva projetada exatamente no ponto de "hoje" do realizado
  const projectedLine = (() => {
    if (projectedPoints.length === 0) return "";
    const lastReal = realizedPoints[realizedPoints.length - 1];
    const pts = lastReal
      ? [{ day: lastReal.day, val: lastReal.realized }, ...projectedPoints.slice(1).map((p) => ({ day: p.day, val: p.projected }))]
      : projectedPoints.map((p) => ({ day: p.day, val: p.projected }));
    return pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.day).toFixed(1)},${yOf(p.val).toFixed(1)}`)
      .join(" ");
  })();

  const activePoint =
    hoverDay !== null ? chartData.points.find((p) => p.day === hoverDay) : null;

  const xTicks = [1, 8, 15, 22, chartData.daysInMonth];

  return (
    <div className="space-y-2.5">
      {/* Legenda limpa + leitura interativa no hover */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-2 font-medium">
            <span className="w-4 h-[2.5px] rounded-full bg-[var(--income)]" />
            Realizado
          </span>
          <span className="inline-flex items-center gap-2 font-medium">
            <span className="w-4 border-t-2 border-dashed border-[var(--ink-primary)] opacity-75" />
            Projetado (shows + contas)
          </span>
        </div>

        <div className="h-5 flex items-center tabular-nums text-xs">
          {activePoint ? (
            <span className="inline-flex items-center gap-2 text-[var(--ink-primary)] font-medium">
              <span className="text-[var(--ink-secondary)]">{formatDateBR(activePoint.iso)}</span>
              <span>
                {formatBRL(
                  activePoint.realized !== null ? activePoint.realized : activePoint.projected,
                  hideValues
                )}
              </span>
              {activePoint.events.length > 0 && (
                <span className="hidden sm:inline text-[var(--ink-secondary)] truncate max-w-[200px]">
                  • {activePoint.events[0].label}
                  {activePoint.events.length > 1 ? ` +${activePoint.events.length - 1}` : ""}
                </span>
              )}
            </span>
          ) : (
            <span className="text-[var(--ink-muted)]">Passe o mouse para ver o saldo por dia</span>
          )}
        </div>
      </div>

      {/* SVG responsivo */}
      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[180px] sm:h-[200px] overflow-visible select-none"
          role="img"
          aria-label="Gráfico de saldo acumulado do mês: realizado versus projetado"
          onMouseLeave={() => setHoverDay(null)}
        >
          <defs>
            <linearGradient id="compassoRealizedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--income)" stopOpacity="0.24" />
              <stop offset="100%" stopColor="var(--income)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Linha de base zero (quando existe saldo negativo) */}
          {chartData.minVal < 0 && (
            <line
              x1={padL}
              y1={zeroY}
              x2={width - padR}
              y2={zeroY}
              stroke="var(--expense)"
              strokeOpacity="0.4"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {/* Área preenchida do realizado */}
          {realizedArea && <path d={realizedArea} fill="url(#compassoRealizedFill)" />}

          {/* Linha tracejada do projetado */}
          {projectedLine && (
            <path
              d={projectedLine}
              fill="none"
              stroke="var(--ink-primary)"
              strokeOpacity="0.65"
              strokeWidth="2.2"
              strokeDasharray="6 5"
              strokeLinecap="round"
            />
          )}

          {/* Linha sólida do realizado */}
          {realizedLine && (
            <path
              d={realizedLine}
              fill="none"
              stroke="var(--income)"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Marcadores em dias com shows futuros */}
          {chartData.points
            .filter((p) => p.day > chartData.todayDay && p.events.some((e) => e.kind === "gig"))
            .map((p) => (
              <circle
                key={`gigdot_${p.day}`}
                cx={xOf(p.day)}
                cy={yOf(p.projected)}
                r="4"
                fill="#C6F432"
                stroke="#0F1115"
                strokeWidth="1.5"
              />
            ))}

          {/* Ponto atual ("Hoje") */}
          {realizedPoints.length > 0 && (
            <circle
              cx={xOf(realizedPoints[realizedPoints.length - 1].day)}
              cy={yOf(realizedPoints[realizedPoints.length - 1].realized)}
              r="4.5"
              fill="var(--income)"
              stroke="var(--bg-surface)"
              strokeWidth="2"
            />
          )}

          {/* Crosshair no hover */}
          {activePoint && (
            <g>
              <line
                x1={xOf(activePoint.day)}
                y1={padT}
                x2={xOf(activePoint.day)}
                y2={padT + innerH}
                stroke="var(--ink-muted)"
                strokeOpacity="0.45"
                strokeWidth="1"
              />
              <circle
                cx={xOf(activePoint.day)}
                cy={yOf(activePoint.realized !== null ? activePoint.realized : activePoint.projected)}
                r="5.5"
                fill="#C6F432"
                stroke="#0F1115"
                strokeWidth="2"
              />
            </g>
          )}

          {/* Eixo X com dias */}
          {xTicks.map((d) => (
            <text
              key={d}
              x={xOf(d)}
              y={height - 6}
              textAnchor={d === 1 ? "start" : d === chartData.daysInMonth ? "end" : "middle"}
              fill="var(--ink-muted)"
              fontSize="12"
              className="tabular-nums"
            >
              dia {d}
            </text>
          ))}

          {/* Áreas invisíveis de hover por dia */}
          {chartData.points.map((p) => {
            const sliceW = innerW / chartData.daysInMonth;
            return (
              <rect
                key={`hit_${p.day}`}
                x={xOf(p.day) - sliceW / 2}
                y={padT}
                width={Math.max(12, sliceW)}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHoverDay(p.day)}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/**
 * Gráfico de rosca (Donut) de gastos por categoria com legenda colorida e ícones.
 */
export function CategoryDonutChart({
  breakdown = [],
  categories = [],
  totalExpenseCents = 0,
  hideValues = false,
  onRegisterExpense,
}) {
  const [hoveredId, setHoveredId] = useState(null);

  if (!breakdown.length || totalExpenseCents <= 0) {
    return (
      <EmptyStateIllustration
        variant="donut"
        title="Sem gastos neste mês"
        description="Quando você registrar despesas, a distribuição por categoria aparece aqui."
        actionLabel="Registrar despesa"
        onAction={onRegisterExpense}
      />
    );
  }

  const topItems = breakdown.slice(0, 6);
  const othersCents = breakdown.slice(6).reduce((s, x) => s + x.spentCents, 0);
  const slices =
    othersCents > 0
      ? [
          ...topItems,
          {
            id: "_others",
            name: "Outras categorias",
            color: "#64748B",
            spentCents: othersCents,
            pct: Math.max(1, Math.round((othersCents / totalExpenseCents) * 100)),
          },
        ]
      : topItems;

  const radius = 58;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;
  let offsetAcc = 0;

  const hoveredSlice = slices.find((s) => s.id === hoveredId) || null;
  const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative w-40 h-40 shrink-0">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90" role="img" aria-label="Gastos por categoria">
          <circle
            cx="80"
            cy="80"
            r={radius}
            fill="none"
            stroke="var(--bg-subtle)"
            strokeWidth={strokeWidth}
          />
          {slices.map((sl) => {
            const frac = sl.spentCents / Math.max(1, totalExpenseCents);
            const dash = Math.max(2, frac * circumference - 2);
            const dashOffset = -offsetAcc;
            offsetAcc += frac * circumference;
            const isHovered = hoveredId === sl.id;
            return (
              <circle
                key={sl.id}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={sl.color}
                strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
                className="transition-all duration-150 cursor-pointer"
                onMouseEnter={() => setHoveredId(sl.id)}
                onMouseLeave={() => setHoveredId(null)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
          <span className="text-xs text-[var(--ink-secondary)] truncate max-w-[96px]">
            {hoveredSlice ? hoveredSlice.name : "Total gasto"}
          </span>
          <span className="text-sm font-bold tabular-nums text-[var(--ink-primary)] mt-0.5">
            {formatBRL(hoveredSlice ? hoveredSlice.spentCents : totalExpenseCents, hideValues)}
          </span>
        </div>
      </div>

      <div className="w-full space-y-1.5">
        {slices.map((sl) => {
          const catObj = catMap[sl.id] || { color: sl.color, icon: "Tag" };
          return (
            <div
              key={sl.id}
              onMouseEnter={() => setHoveredId(sl.id)}
              onMouseLeave={() => setHoveredId(null)}
              className={`flex items-center justify-between gap-3 px-2 py-1.5 rounded-[10px] transition-colors ${
                hoveredId === sl.id ? "bg-[var(--bg-subtle)]" : ""
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <CategoryIconBadge category={catObj} size="sm" />
                <span className="text-sm font-medium text-[var(--ink-primary)] truncate">
                  {sl.name}
                </span>
              </div>
              <div className="text-right shrink-0 tabular-nums whitespace-nowrap">
                <span className="text-sm font-semibold text-[var(--ink-primary)]">
                  {formatBRL(sl.spentCents, hideValues)}
                </span>
                <span className="text-xs font-medium text-[var(--ink-secondary)] ml-2 inline-block w-8 text-right">
                  {sl.pct}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Gráfico de barras de receita realizada (6 ou 12 meses).
 */
export function MonthlyRevenueBarChart({
  series = [],
  selectedMonth,
  hideValues = false,
  onAddShow,
}) {
  const [range, setRange] = useState(12); // 6 | 12
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const visible = range === 6 ? series.slice(-6) : series;
  const hasAny = visible.some((m) => m.incomeCents > 0);
  const maxVal = Math.max(1, ...visible.map((m) => m.incomeCents));

  if (!hasAny) {
    return (
      <EmptyStateIllustration
        variant="bars"
        title="Histórico de receitas vazio"
        description="Conforme você confirma cachês e entradas, o ritmo dos últimos meses aparece aqui."
        actionLabel="Ir para Shows"
        onAction={onAddShow}
      />
    );
  }

  const active = hoveredIdx !== null ? visible[hoveredIdx] : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[var(--ink-secondary)] tabular-nums">
          {active ? (
            <span>
              <strong className="text-[var(--ink-primary)]">{active.shortLabel}</strong>:{" "}
              <strong className="text-[var(--income)]">{formatBRL(active.incomeCents, hideValues)}</strong>
            </span>
          ) : (
            <span>Passe nas barras para comparar meses fortes e fracos</span>
          )}
        </div>
        <div className="inline-flex p-0.5 rounded-[10px] bg-[var(--bg-subtle)] text-xs">
          {[6, 12].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setRange(n)}
              className={`px-2.5 py-1 rounded-[8px] font-semibold transition-colors ${
                range === n
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                  : "text-[var(--ink-secondary)]"
              }`}
            >
              {n}m
            </button>
          ))}
        </div>
      </div>

      <div className="h-44 flex items-end gap-2 pt-2">
        {visible.map((m, idx) => {
          const pct = m.incomeCents > 0 ? Math.max(8, Math.round((m.incomeCents / maxVal) * 100)) : 4;
          const isCurrent = m.monthKey === selectedMonth;
          const isPeak = m.incomeCents === maxVal && m.incomeCents > 0;
          return (
            <div
              key={m.monthKey}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex-1 h-full flex flex-col items-center justify-end gap-2 cursor-pointer group"
            >
              <div className="w-full flex-1 flex items-end">
                <div
                  style={{ height: `${pct}%` }}
                  className={`w-full rounded-t-[8px] transition-all duration-150 ${
                    m.incomeCents === 0
                      ? "bg-[var(--bg-subtle)]"
                      : isCurrent
                      ? "bg-[#C6F432] ring-1 ring-inset ring-[#111606]/15"
                      : isPeak
                      ? "bg-[var(--income)]"
                      : "bg-[#14171F]/75 dark:bg-[#E8EBF0]/30 group-hover:bg-[#14171F] dark:group-hover:bg-[#E8EBF0]/60"
                  }`}
                />
              </div>
              <span
                className={`text-xs tabular-nums ${
                  isCurrent
                    ? "font-bold text-[var(--ink-primary)]"
                    : "font-medium text-[var(--ink-secondary)]"
                }`}
              >
                {m.shortLabel}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
