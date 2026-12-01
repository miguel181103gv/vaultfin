import React, { useState } from "react";

export const BANK_PRESETS = [
  {
    id: "inter",
    name: "Inter",
    domain: "inter.co",
    keywords: ["inter", "banco inter"],
    primaryColor: "#FF7A00",
    shortLabel: "inter",
  },
  {
    id: "nubank",
    name: "Nubank",
    domain: "nubank.com.br",
    keywords: ["nubank", "nu ", "roxinho", "ultravioleta"],
    primaryColor: "#820AD1",
    shortLabel: "Nu",
  },
  {
    id: "mercadopago",
    name: "Mercado Pago",
    domain: "mercadopago.com.br",
    keywords: ["mercado pago", "mercadopago", "meli"],
    primaryColor: "#009EE3",
    shortLabel: "MP",
  },
  {
    id: "itau",
    name: "Itaú",
    domain: "itau.com.br",
    keywords: ["itau", "itaú", "iti"],
    primaryColor: "#EC7000",
    shortLabel: "itaú",
  },
  {
    id: "bb",
    name: "Banco do Brasil",
    domain: "bb.com.br",
    keywords: ["banco do brasil", "bb ", "ourocard"],
    primaryColor: "#F9DD16",
    shortLabel: "BB",
  },
  {
    id: "bradesco",
    name: "Bradesco",
    domain: "bradesco.com.br",
    keywords: ["bradesco", "next"],
    primaryColor: "#CC092F",
    shortLabel: "Brad",
  },
  {
    id: "santander",
    name: "Santander",
    domain: "santander.com.br",
    keywords: ["santander", "sx", "way"],
    primaryColor: "#EC0000",
    shortLabel: "Sant",
  },
  {
    id: "caixa",
    name: "Caixa",
    domain: "caixa.gov.br",
    keywords: ["caixa", "cef", "tem"],
    primaryColor: "#005CA9",
    shortLabel: "CEF",
  },
  {
    id: "c6",
    name: "C6 Bank",
    domain: "c6bank.com.br",
    keywords: ["c6", "c6 bank"],
    primaryColor: "#18181B",
    shortLabel: "C6",
  },
  {
    id: "picpay",
    name: "PicPay",
    domain: "picpay.com",
    keywords: ["picpay", "pic pay"],
    primaryColor: "#11C76F",
    shortLabel: "Pic",
  },
  {
    id: "btg",
    name: "BTG Pactual",
    domain: "btgpactual.com",
    keywords: ["btg", "pactual"],
    primaryColor: "#001E62",
    shortLabel: "BTG",
  },
  {
    id: "xp",
    name: "XP Investimentos",
    domain: "xpi.com.br",
    keywords: ["xp"],
    primaryColor: "#111111",
    shortLabel: "XP",
  },
  {
    id: "cash",
    name: "Carteira / Dinheiro",
    domain: null,
    keywords: ["carteira", "dinheiro", "espécie", "especie", "cofre"],
    primaryColor: "#10B981",
    shortLabel: "R$",
  },
  {
    id: "other",
    name: "Outro Banco",
    domain: null,
    keywords: [],
    primaryColor: "#4F5D75",
    shortLabel: "BK",
  },
];

export function detectBankPreset(account) {
  if (!account) return BANK_PRESETS[BANK_PRESETS.length - 1];
  if (account.type === "cash") {
    return BANK_PRESETS.find((b) => b.id === "cash");
  }
  if (account.bankId) {
    const byId = BANK_PRESETS.find((b) => b.id === account.bankId);
    if (byId) return byId;
  }
  const lower = (account.name || "").toLowerCase();
  for (const preset of BANK_PRESETS) {
    if (preset.keywords.some((kw) => lower.includes(kw))) {
      return preset;
    }
  }
  return BANK_PRESETS[BANK_PRESETS.length - 1];
}

export function BankLogoBadge({ bank, size = "md" }) {
  const b = bank || BANK_PRESETS[BANK_PRESETS.length - 1];
  const [imgError, setImgError] = useState(false);
  const dims = size === "sm" ? "w-7 h-7 text-[10px]" : "w-10 h-10 text-xs";
  const imgDims = size === "sm" ? "w-5 h-5" : "w-7 h-7";

  const logoUrl = b.domain
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(b.domain)}&sz=128`
    : null;

  if (logoUrl && !imgError) {
    return (
      <div
        style={{ backgroundColor: b.primaryColor }}
        className={`${dims} rounded-xl flex items-center justify-center shrink-0 shadow-xs overflow-hidden p-1`}
      >
        <img
          src={logoUrl}
          alt={b.name}
          onError={() => setImgError(true)}
          className={`${imgDims} object-contain rounded-lg bg-white p-0.5`}
        />
      </div>
    );
  }

  return (
    <div
      style={{
        backgroundColor: b.primaryColor,
        color: b.id === "bb" ? "#1D4ED8" : "#FFFFFF",
      }}
      className={`${dims} rounded-xl flex items-center justify-center shrink-0 shadow-xs font-extrabold select-none`}
    >
      {b.id === "cash" ? (
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-none stroke-current" strokeWidth="2">
          <rect x="2" y="6" width="20" height="12" rx="2" />
          <circle cx="12" cy="12" r="2.5" />
        </svg>
      ) : (
        b.shortLabel
      )}
    </div>
  );
}
