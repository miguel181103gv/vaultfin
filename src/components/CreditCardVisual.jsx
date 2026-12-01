import React from "react";
import { formatBRL } from "../domain/money";

function MetallicChip({ variant = "silver", className = "" }) {
  if (variant === "outline") {
    return (
      <svg
        viewBox="0 0 46 34"
        className={`w-10 h-7 ${className}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect
          x="1.2"
          y="1.2"
          width="43.6"
          height="31.6"
          rx="6"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeOpacity="0.82"
        />
        <path
          d="M15 1.5V32.5M31 1.5V32.5M1.5 11.5H15M31 11.5H44.5M1.5 22.5H15M31 22.5H44.5"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeOpacity="0.68"
        />
        <rect
          x="17.5"
          y="9.5"
          width="11"
          height="15"
          rx="4.5"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeOpacity="0.78"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 46 34"
      className={`w-10 h-7 drop-shadow-xs ${className}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="emvSilverGrad" x1="0" y1="0" x2="46" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4F6F9" />
          <stop offset="35%" stopColor="#D3D9E2" />
          <stop offset="65%" stopColor="#F9FAFB" />
          <stop offset="100%" stopColor="#B8C0CC" />
        </linearGradient>
      </defs>
      <rect x="0.75" y="0.75" width="44.5" height="32.5" rx="5.5" fill="url(#emvSilverGrad)" stroke="#9CA3AF" strokeWidth="0.9" />
      <path
        d="M15.5 1V33M30.5 1V33M1 11.5H15.5M30.5 11.5H45M1 22.5H15.5M30.5 22.5H45"
        stroke="#6B7280"
        strokeWidth="0.9"
        strokeOpacity="0.55"
      />
      <rect x="18" y="9" width="10" height="16" rx="3.5" fill="url(#emvSilverGrad)" stroke="#6B7280" strokeWidth="0.85" strokeOpacity="0.55" />
    </svg>
  );
}

function ContactlessIcon({ className = "w-4 h-4", vertical = false }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} ${vertical ? "-rotate-90" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M8.5 9.5a3.8 3.8 0 0 1 0 5" opacity="0.75" />
      <path d="M11.8 7a7.3 7.3 0 0 1 0 10" opacity="0.88" />
      <path d="M15.2 4.5a10.8 10.8 0 0 1 0 15" />
    </svg>
  );
}

function MastercardMark({ vertical = false }) {
  return (
    <div className={`inline-flex items-center ${vertical ? "flex-col -space-y-2.5" : "-space-x-2.5"}`}>
      <span className="w-6 h-6 rounded-full bg-[#EB001B]/95 shadow-xs" />
      <span className="w-6 h-6 rounded-full bg-[#F79E1B]/90 mix-blend-screen sm:mix-blend-normal" />
    </div>
  );
}

function VisaMark({ className = "text-white", vertical = false }) {
  return (
    <span
      className={`font-black italic tracking-tighter select-none leading-none ${
        vertical ? "[writing-mode:vertical-rl] rotate-180 text-base" : "text-lg"
      } ${className}`}
    >
      VISA
    </span>
  );
}

function BBMonogram() {
  return (
    <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" aria-hidden="true">
      <path
        d="M8 10.5L18 4L28 10.5L23.2 13.6L18 10.2L12.8 13.6L8 10.5Z"
        fill="#003882"
      />
      <path
        d="M8 25.5L18 32L28 25.5L23.2 22.4L18 25.8L12.8 22.4L8 25.5Z"
        fill="#003882"
      />
      <path
        d="M11 18L18 13.5L25 18L18 22.5L11 18Z"
        stroke="#003882"
        strokeWidth="2.8"
      />
      <path d="M10 14L26 22" stroke="#003882" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function MercadoPagoHandshake() {
  return (
    <div className="w-8 h-11 rounded-full border-[1.75px] border-white/85 flex items-center justify-center">
      <svg viewBox="0 0 24 24" className="w-5 h-5 text-white/90" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 12.5 8.5 8c1.1-1.1 2.8-1.1 3.9 0l1.1 1.1" />
        <path d="M20 11.5 15.5 7c-1.1-1.1-2.8-1.1-3.9 0L9 9.6" />
        <path d="M7.5 15.5 11 18c1 .7 2.4.5 3.2-.4l4.3-4.6" />
        <path d="M4 12.5 7.5 15.5" />
      </svg>
    </div>
  );
}

/**
 * Cartão de crédito visual realista com proporção física (1.58:1),
 * efeito translúcido/glass e identidade fiel para Inter, Mercado Pago,
 * Banco do Brasil (Ourocard), Nubank e demais bancos.
 */
export default function CreditCardVisual({
  card,
  bank,
  index = 0,
  invoiceCents = 0,
  hideValues = false,
  onClick,
}) {
  const bankId = bank?.id || "other";
  const last4 = String(1024 + index * 37).slice(-4);
  const limitCents = card?.limitCents || 0;
  const dueDay = card?.dueDay || 12;

  // ========================================================================
  // 1. BANCO INTER (Laranja vibrante + Chip/Contactless + Mastercard + "inter" vertical)
  // ========================================================================
  if (bankId === "inter") {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => e.key === "Enter" && onClick?.()}
        title="Clique para editar fatura ou limite"
        style={{
          background:
            "linear-gradient(135deg, #FF8A14 0%, #FF7A00 52%, #EA6800 100%)",
        }}
        className="relative w-full max-w-[320px] h-[182px] rounded-[14px] p-4 text-white shadow-md hover:-translate-y-0.5 transition-all duration-150 overflow-hidden cursor-pointer select-none border border-white/25"
      >
        {/* Reflexo translúcido diagonal */}
        <div
          className="pointer-events-none absolute -top-16 -left-16 w-52 h-52 rounded-full bg-white/18 blur-2xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(125deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.04) 38%, rgba(255,255,255,0) 60%)",
          }}
          aria-hidden="true"
        />

        {/* Topo: Contactless + Chip à esquerda | Mastercard + Vencimento à direita */}
        <div className="relative z-10 flex items-start justify-between">
          <div className="flex flex-col items-center gap-1 pt-0.5">
            <ContactlessIcon className="w-4 h-4 text-white/95" vertical />
            <MetallicChip />
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <MastercardMark vertical />
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-black/15 backdrop-blur-xs border border-white/20">
              Vence dia {dueDay}
            </span>
          </div>
        </div>

        {/* Palavra "inter" vertical no canto inferior direito */}
        <div
          className="pointer-events-none absolute right-3.5 bottom-3 text-[26px] font-extrabold tracking-tight text-white/95 leading-none [writing-mode:vertical-rl] rotate-180"
          aria-hidden="true"
        >
          inter
        </div>

        {/* Rodapé translúcido com Fatura e Limite */}
        <div className="relative z-10 mt-5 mr-9 rounded-[10px] bg-black/16 backdrop-blur-md border border-white/20 px-3 py-2 flex items-end justify-between gap-2">
          <div>
            <span className="text-[10px] uppercase tracking-wide text-white/80 block leading-none">
              Fatura atual
            </span>
            <span className="text-sm font-bold tabular-nums leading-tight mt-0.5 block">
              {formatBRL(invoiceCents, hideValues)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-white/75 block leading-none">Limite</span>
            <span className="text-[11px] font-semibold tabular-nums leading-tight mt-0.5 block">
              {formatBRL(limitCents, hideValues)}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // ========================================================================
  // 2. MERCADO PAGO (Chumbo fosco + Marca d'água MERCADO PAGO + VISA vertical + Mãos)
  // ========================================================================
  if (bankId === "mercadopago") {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => e.key === "Enter" && onClick?.()}
        title="Clique para editar fatura ou limite"
        style={{
          background:
            "linear-gradient(140deg, #252D3A 0%, #1B212C 55%, #12171F 100%)",
        }}
        className="relative w-full max-w-[320px] h-[182px] rounded-[14px] p-4 text-white shadow-md hover:-translate-y-0.5 transition-all duration-150 overflow-hidden cursor-pointer select-none border border-white/15"
      >
        {/* Marca d'água vertical MERCADO PAGO */}
        <div
          className="pointer-events-none absolute inset-y-0 left-5 flex items-center gap-1 text-[28px] font-black tracking-tighter text-white/[0.06] leading-none"
          aria-hidden="true"
        >
          <span className="[writing-mode:vertical-rl] rotate-180">MERCADO</span>
          <span className="[writing-mode:vertical-rl] rotate-180">PAGO</span>
        </div>

        {/* Reflexo glass sutil */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(120deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.02) 40%, rgba(255,255,255,0) 65%)",
          }}
          aria-hidden="true"
        />

        {/* Topo */}
        <div className="relative z-10 flex items-start justify-between">
          <div className="flex flex-col items-center gap-1">
            <ContactlessIcon className="w-4 h-4 text-white/90" vertical />
            <MetallicChip />
          </div>

          <div className="flex flex-col items-end gap-2">
            <VisaMark vertical className="text-white/95" />
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 backdrop-blur-xs border border-white/15">
              Vence dia {dueDay}
            </span>
          </div>
        </div>

        {/* Ícone oval Mercado Pago no canto inferior direito */}
        <div className="pointer-events-none absolute right-3.5 bottom-3 opacity-90" aria-hidden="true">
          <MercadoPagoHandshake />
        </div>

        {/* Rodapé translúcido */}
        <div className="relative z-10 mt-5 mr-11 rounded-[10px] bg-white/10 backdrop-blur-md border border-white/15 px-3 py-2 flex items-end justify-between gap-2">
          <div>
            <span className="text-[10px] uppercase tracking-wide text-white/70 block leading-none">
              Fatura atual
            </span>
            <span className="text-sm font-bold tabular-nums leading-tight mt-0.5 block">
              {formatBRL(invoiceCents, hideValues)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-white/65 block leading-none">Limite</span>
            <span className="text-[11px] font-semibold tabular-nums leading-tight mt-0.5 block">
              {formatBRL(limitCents, hideValues)}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // ========================================================================
  // 3. BANCO DO BRASIL — OUROCARD FÁCIL (Amarelo BB + Azul #003882 + VISA)
  // ========================================================================
  if (bankId === "bb") {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => e.key === "Enter" && onClick?.()}
        title="Clique para editar fatura ou limite"
        style={{
          background:
            "linear-gradient(135deg, #FFF033 0%, #FCE100 55%, #F2CE00 100%)",
        }}
        className="relative w-full max-w-[320px] h-[182px] rounded-[14px] p-4 text-[#003882] shadow-md hover:-translate-y-0.5 transition-all duration-150 overflow-hidden cursor-pointer select-none border border-[#003882]/15"
      >
        {/* Reflexo translúcido */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(125deg, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.08) 42%, rgba(255,255,255,0) 65%)",
          }}
          aria-hidden="true"
        />

        {/* Topo: Logo BB + ourocard Fácil */}
        <div className="relative z-10 flex items-start justify-between">
          <div className="flex items-center gap-2">
            <BBMonogram />
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#003882]/10 border border-[#003882]/20">
              Vence dia {dueDay}
            </span>
          </div>
          <div className="text-right leading-none">
            <div className="text-base font-black tracking-tight text-[#003882]">
              ourocard
            </div>
            <div className="text-[10px] font-semibold text-[#003882]/75 mt-0.5">
              Fácil
            </div>
          </div>
        </div>

        {/* Meio: Chip + Contactless azul */}
        <div className="relative z-10 flex items-center gap-2 mt-2.5">
          <MetallicChip />
          <ContactlessIcon className="w-4 h-4 text-[#003882]" />
        </div>

        {/* Rodapé translúcido + VISA */}
        <div className="relative z-10 mt-3 flex items-end justify-between gap-2">
          <div className="flex-1 rounded-[10px] bg-white/45 backdrop-blur-md border border-white/60 px-2.5 py-1.5 flex items-end justify-between gap-2">
            <div>
              <span className="text-[10px] uppercase tracking-wide text-[#003882]/75 block leading-none">
                Fatura atual
              </span>
              <span className="text-sm font-extrabold tabular-nums leading-tight mt-0.5 block text-[#002860]">
                {formatBRL(invoiceCents, hideValues)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-[#003882]/70 block leading-none">Limite</span>
              <span className="text-[11px] font-bold tabular-nums leading-tight mt-0.5 block">
                {formatBRL(limitCents, hideValues)}
              </span>
            </div>
          </div>
          <VisaMark className="text-[#003882]/85 drop-shadow-xs pb-1" />
        </div>
      </div>
    );
  }

  // ========================================================================
  // 4. NUBANK (Roxo clássico translúcido + "nu" + Chip + Mastercard)
  // ========================================================================
  if (bankId === "nubank") {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => e.key === "Enter" && onClick?.()}
        title="Clique para editar fatura ou limite"
        style={{
          background:
            "linear-gradient(135deg, #9A2BE2 0%, #820AD1 55%, #5C0599 100%)",
        }}
        className="relative w-full max-w-[320px] h-[182px] rounded-[14px] p-4 text-white shadow-md hover:-translate-y-0.5 transition-all duration-150 overflow-hidden cursor-pointer select-none border border-white/20"
      >
        <div
          className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-fuchsia-300/20 blur-2xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(125deg, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.03) 40%, rgba(255,255,255,0) 65%)",
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-start justify-between">
          <div className="flex items-center gap-2">
            <MetallicChip />
            <ContactlessIcon className="w-4 h-4 text-white/85" />
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <MastercardMark />
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/15 backdrop-blur-xs border border-white/20">
              Vence dia {dueDay}
            </span>
          </div>
        </div>

        <div className="relative z-10 mt-1.5 flex items-center justify-between">
          <span className="text-2xl font-black tracking-tighter text-white/95 leading-none">
            nu
          </span>
          <span className="text-[11px] font-mono tracking-widest text-white/75">
            •••• {last4}
          </span>
        </div>

        <div className="relative z-10 mt-3 rounded-[10px] bg-black/20 backdrop-blur-md border border-white/15 px-3 py-2 flex items-end justify-between gap-2">
          <div>
            <span className="text-[10px] uppercase tracking-wide text-white/75 block leading-none">
              Fatura atual
            </span>
            <span className="text-sm font-bold tabular-nums leading-tight mt-0.5 block">
              {formatBRL(invoiceCents, hideValues)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-white/70 block leading-none">Limite</span>
            <span className="text-[11px] font-semibold tabular-nums leading-tight mt-0.5 block">
              {formatBRL(limitCents, hideValues)}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // ========================================================================
  // 5. GLASSMORPHISM TRANSLÚCIDO (Inspirado no cartão dark glass enviado —
  //    usado para Itaú, C6, Santander, Bradesco, Caixa, PicPay, BTG, XP e Outros)
  // ========================================================================
  const accentGlow = bank?.primaryColor || "#F59E0B";
  const secondGlow =
    bankId === "picpay"
      ? "#38BDF8"
      : bankId === "santander" || bankId === "bradesco"
      ? "#FB7185"
      : bankId === "caixa" || bankId === "btg"
      ? "#60A5FA"
      : "#A855F7";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.key === "Enter" && onClick?.()}
      title="Clique para editar fatura ou limite"
      style={{
        background:
          "linear-gradient(135deg, #1E2130 0%, #161824 55%, #11121C 100%)",
      }}
      className="relative w-full max-w-[320px] h-[182px] rounded-[14px] p-4 text-white shadow-md hover:-translate-y-0.5 transition-all duration-150 overflow-hidden cursor-pointer select-none border border-white/20"
    >
      {/* Fitas luminosas desfocadas sob o vidro (efeito translúcido) */}
      <div
        className="pointer-events-none absolute -top-8 left-6 w-40 h-28 rounded-full blur-2xl opacity-65 -rotate-12"
        style={{ backgroundColor: accentGlow }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-10 right-2 w-44 h-28 rounded-full blur-2xl opacity-55 rotate-12"
        style={{ backgroundColor: secondGlow }}
        aria-hidden="true"
      />

      {/* Camada de vidro translúcido + brilho diagonal */}
      <div
        className="pointer-events-none absolute inset-0 backdrop-blur-[2px]"
        style={{
          background:
            "linear-gradient(122deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.04) 36%, rgba(15,18,28,0.22) 70%, rgba(255,255,255,0.06) 100%)",
        }}
        aria-hidden="true"
      />

      {/* Topo: Nome do Banco + Chip outline + Contactless (igual referência glass) */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-extrabold uppercase tracking-wider text-white truncate">
            {card?.name || bank?.name || "Cartão"}
          </div>
          <div className="text-[10px] font-semibold tracking-widest text-white/65 uppercase mt-0.5">
            Vence dia {dueDay}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 text-white/85">
          <ContactlessIcon className="w-4 h-4" />
          <MetallicChip variant="outline" />
        </div>
      </div>

      {/* Número mascarado estilo cartão real */}
      <div className="relative z-10 mt-3 text-[13px] tracking-[0.18em] font-mono font-semibold text-white/90 drop-shadow-xs">
        •••• •••• •••• {last4}
      </div>

      {/* Rodapé translúcido com Fatura atual + Limite */}
      <div className="relative z-10 mt-3.5 rounded-[10px] bg-black/28 backdrop-blur-md border border-white/15 px-3 py-1.5 flex items-end justify-between gap-2">
        <div>
          <span className="text-[10px] uppercase tracking-wide text-white/70 block leading-none">
            Fatura atual
          </span>
          <span className="text-sm font-bold tabular-nums leading-tight mt-0.5 block">
            {formatBRL(invoiceCents, hideValues)}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[10px] text-white/65 block leading-none">Limite</span>
          <span className="text-[11px] font-semibold tabular-nums leading-tight mt-0.5 block">
            {formatBRL(limitCents, hideValues)}
          </span>
        </div>
      </div>
    </div>
  );
}
