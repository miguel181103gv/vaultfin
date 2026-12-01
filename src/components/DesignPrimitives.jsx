import React, { useState, useEffect, useRef } from "react";
import {
  Music,
  Mic,
  Sparkles,
  Utensils,
  Home,
  Car,
  Guitar,
  Tv,
  HeartPulse,
  Fuel,
  Wrench,
  Tag,
  HelpCircle,
} from "lucide-react";
import { fromCents } from "../domain/money";

const ICON_MAP = {
  Music,
  Mic,
  Sparkles,
  Utensils,
  Home,
  Car,
  Guitar,
  Tv,
  HeartPulse,
  Fuel,
  Wrench,
  Tag,
};

/**
 * Contagem animada executada apenas na primeira montagem do componente.
 */
export function useAnimatedCents(targetCents, enabled = true) {
  const safeTarget = Number.isFinite(targetCents) ? Math.trunc(targetCents) : 0;
  const hasAnimatedRef = useRef(false);
  const [displayCents, setDisplayCents] = useState(enabled ? 0 : safeTarget);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (!enabled || prefersReduced || hasAnimatedRef.current) {
      setDisplayCents(safeTarget);
      hasAnimatedRef.current = true;
      return;
    }

    hasAnimatedRef.current = true;
    const duration = 420;
    const start = performance.now();
    let rafId = 0;

    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayCents(Math.round(safeTarget * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplayCents(safeTarget);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [safeTarget, enabled]);

  return displayCents;
}

const intFormatter = new Intl.NumberFormat("pt-BR");

/**
 * Formata valores em centavos com parte inteira forte e centavos menores e mais suaves (ex: R$ 3.346,10).
 */
export function BigMoney({
  cents,
  hideValues = false,
  signed = false,
  animate = false,
  size = "hero", // hero | lg | md
  className = "",
}) {
  const animated = useAnimatedCents(cents, animate && !hideValues);
  const effectiveCents = animate && !hideValues ? animated : Number.isFinite(cents) ? Math.trunc(cents) : 0;

  if (hideValues) {
    return (
      <span className={`tabular-nums tracking-tight ${className}`}>
        R$ •••••
      </span>
    );
  }

  const isNegative = effectiveCents < 0;
  const absCents = Math.abs(effectiveCents);
  const reais = Math.trunc(fromCents(absCents));
  const centPart = String(absCents % 100).padStart(2, "0");
  const signPrefix = isNegative ? "−" : signed && effectiveCents > 0 ? "+" : "";

  const sizeStyles = {
    hero: {
      wrap: "text-[42px] sm:text-[52px] leading-[1.02] font-bold tracking-[-0.03em]",
      currency: "text-[22px] sm:text-[26px] font-semibold mr-1.5 opacity-70",
      cents: "text-[22px] sm:text-[26px] font-semibold opacity-68",
    },
    lg: {
      wrap: "text-[24px] leading-tight font-bold tracking-[-0.02em]",
      currency: "text-[14px] font-semibold mr-1 opacity-70",
      cents: "text-[15px] font-semibold opacity-68",
    },
    md: {
      wrap: "text-[18px] leading-tight font-bold tracking-[-0.015em]",
      currency: "text-[12px] font-semibold mr-0.5 opacity-70",
      cents: "text-[12px] font-semibold opacity-68",
    },
  }[size] || {
    wrap: "text-[24px] font-bold",
    currency: "text-[14px] mr-1 opacity-70",
    cents: "text-[14px] opacity-60",
  };

  return (
    <span className={`inline-flex items-baseline tabular-nums ${sizeStyles.wrap} ${className}`}>
      {signPrefix && <span className="mr-0.5">{signPrefix}</span>}
      <span className={sizeStyles.currency}>R$</span>
      <span>{intFormatter.format(reais)}</span>
      <span className={sizeStyles.cents}>,{centPart}</span>
    </span>
  );
}

/**
 * Ícone de categoria com sua cor própria em container harmonioso (zero emoji).
 */
export function CategoryIconBadge({ category, size = "md" }) {
  const Icon = ICON_MAP[category?.icon] || Tag;
  const color = category?.color || "#4F5D75";
  const boxCls = size === "sm" ? "w-7 h-7" : "w-8 h-8";
  const iconCls = size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4";

  return (
    <span
      className={`${boxCls} rounded-[10px] inline-flex items-center justify-center shrink-0`}
      style={{
        backgroundColor: `${color}1C`,
        color,
      }}
      aria-hidden="true"
    >
      <Icon className={iconCls} strokeWidth={1.75} />
    </span>
  );
}

/**
 * Tooltip discreto para fórmulas (evita poluir o dashboard com explicações longas).
 */
export function InfoTooltip({ text, label = "Como este valor é calculado" }) {
  const [open, setOpen] = useState(false);

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onBlur={() => setOpen(false)}
        aria-label={label}
        className="p-1 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors"
      >
        <HelpCircle className="w-4 h-4" strokeWidth={1.75} />
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-64 p-3 rounded-[10px] bg-[#0F1115] text-[#E8EBF0] text-xs leading-relaxed z-40 pointer-events-none"
          style={{ boxShadow: "var(--shadow-popover)" }}
        >
          {text}
        </span>
      )}
    </span>
  );
}

/**
 * Estado vazio com ilustração SVG minimalista + texto natural + CTA claro.
 */
export function EmptyStateIllustration({
  variant = "chart", // chart | shows | donut | bars | inbox
  title,
  description,
  actionLabel,
  onAction,
  primaryCta = false,
  secondaryLabel,
  onSecondary,
}) {
  return (
    <div className="py-7 px-4 flex flex-col items-center justify-center text-center">
      <div className="mb-3" aria-hidden="true">
        {variant === "shows" && (
          <svg width="64" height="44" viewBox="0 0 64 44" fill="none">
            <rect x="4" y="6" width="56" height="32" rx="8" fill="var(--bg-subtle)" />
            <line x1="22" y1="10" x2="22" y2="34" stroke="var(--divider)" strokeWidth="1.5" strokeDasharray="3 3" />
            <rect x="10" y="14" width="6" height="6" rx="2" fill="#C6F432" />
            <rect x="10" y="24" width="6" height="3" rx="1.5" fill="var(--ink-muted)" opacity="0.5" />
            <rect x="29" y="15" width="22" height="4" rx="2" fill="var(--ink-muted)" opacity="0.45" />
            <rect x="29" y="23" width="14" height="3" rx="1.5" fill="var(--ink-muted)" opacity="0.28" />
          </svg>
        )}
        {variant === "donut" && (
          <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
            <circle cx="28" cy="28" r="20" stroke="var(--bg-subtle)" strokeWidth="8" />
            <path d="M28 8 A20 20 0 0 1 46.5 20" stroke="#C6F432" strokeWidth="8" strokeLinecap="round" />
            <path d="M46.5 20 A20 20 0 0 1 39 44.5" stroke="var(--ink-muted)" strokeOpacity="0.3" strokeWidth="8" strokeLinecap="round" />
          </svg>
        )}
        {variant === "bars" && (
          <svg width="64" height="44" viewBox="0 0 64 44" fill="none">
            <rect x="8" y="24" width="8" height="14" rx="3" fill="var(--bg-subtle)" />
            <rect x="21" y="16" width="8" height="22" rx="3" fill="var(--bg-subtle)" />
            <rect x="34" y="8" width="8" height="30" rx="3" fill="#C6F432" />
            <rect x="47" y="19" width="8" height="19" rx="3" fill="var(--bg-subtle)" />
          </svg>
        )}
        {variant === "inbox" && (
          <svg width="52" height="44" viewBox="0 0 52 44" fill="none">
            <rect x="6" y="8" width="40" height="28" rx="8" fill="var(--bg-subtle)" />
            <path d="M18 22L23.5 27.5L34.5 16.5" stroke="var(--income)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
        {variant === "chart" && (
          <svg width="72" height="44" viewBox="0 0 72 44" fill="none">
            <path d="M6 34C18 32 24 22 36 22C48 22 54 12 66 10" stroke="var(--income)" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M36 22C48 22 54 12 66 10" stroke="#C6F432" strokeWidth="2.5" strokeDasharray="4 4" strokeLinecap="round" />
            <circle cx="36" cy="22" r="4" fill="var(--income)" />
          </svg>
        )}
      </div>
      <p className="text-sm font-semibold text-[var(--ink-primary)]">{title}</p>
      {description && (
        <p className="text-xs text-[var(--ink-secondary)] mt-1 max-w-[280px] leading-relaxed">
          {description}
        </p>
      )}
      {(actionLabel || secondaryLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-2 mt-3.5">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className={`${primaryCta ? "btn-lime" : "btn-ghost-surface"} px-3.5 py-2 text-xs`}
            >
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondary && (
            <button type="button" onClick={onSecondary} className="btn-ghost-surface px-3.5 py-2 text-xs">
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
