import { getTodayISO, addMonths, addDays, uid } from "../domain/dates";
import { DEFAULT_CATEGORIES, DEFAULT_RULES } from "../defaultData";

/**
 * Gera 3 meses realistas de dados para um músico (somente em modo DEV, 100% reversível):
 * - 2 contas bancárias (Inter + Nubank Reserva) + Carteira + 1 cartão de crédito (Cartão Inter)
 * - ~8 shows por mês (24 shows nos últimos 3 meses) com formatos, contratantes, custos e status variados
 * - Despesas fixas mensais, gastos variados por categoria, 1 conta atrasada e contas vencendo
 * - Todos os valores estritamente em centavos inteiros.
 */
export function buildSampleMusicianState(todayISO = getTodayISO()) {
  const accounts = [
    {
      id: "acc_inter",
      bankId: "inter",
      name: "Inter",
      type: "checking",
      initialBalanceCents: 185000, // R$ 1.850,00
      limitCents: 0,
      closingDay: 5,
      dueDay: 12,
    },
    {
      id: "acc_nubank",
      bankId: "nubank",
      name: "Reserva Nubank",
      type: "savings",
      initialBalanceCents: 720000, // R$ 7.200,00
      limitCents: 0,
      closingDay: 5,
      dueDay: 12,
    },
    {
      id: "acc_cash",
      bankId: "cash",
      name: "Carteira",
      type: "cash",
      isFixed: true,
      initialBalanceCents: 32000, // R$ 320,00
      limitCents: 0,
      closingDay: 5,
      dueDay: 12,
    },
    {
      id: "acc_card_inter",
      bankId: "inter",
      parentAccountId: "acc_inter",
      name: "Cartão Inter",
      type: "credit_card",
      initialBalanceCents: 0,
      limitCents: 600000, // R$ 6.000,00
      closingDay: 5,
      dueDay: 12,
    },
  ];

  // Paleta categórica harmoniosa (10 tons)
  const categories = DEFAULT_CATEGORIES.map((c) => {
    const budgets = {
      cat_home: 210000,
      cat_food: 110000,
      cat_trans: 55000,
      cat_gear: 45000,
      cat_leisure: 35000,
      cat_health: 28000,
    };
    const palette = {
      cat_shows: "#0F9D58",
      cat_prod: "#0D9488",
      cat_extra: "#0284C7",
      cat_food: "#D97706",
      cat_home: "#4F5D75",
      cat_trans: "#EA580C",
      cat_gear: "#2563EB",
      cat_leisure: "#DB2777",
      cat_health: "#0D9488",
      cat_fuel: "#CA8A04",
      cat_maint: "#E0454A",
      cat_subs: "#9333EA",
    };
    return {
      ...c,
      budgetCents: budgets[c.id] || 0,
      color: palette[c.id] || c.color,
    };
  });

  const transactions = [];
  const gigs = [];

  const curMonthStart = `${todayISO.slice(0, 7)}-01`;
  const monthStarts = [
    addMonths(curMonthStart, -2),
    addMonths(curMonthStart, -1),
    curMonthStart,
  ];

  const showTemplates = [
    { title: "Bar do Zé", format: "Voz e Violão", contractor: "Bar do Zé", location: "Vila Madalena", time: "20:30", fee: 65000, costs: 4500 },
    { title: "Chácara Eldorado", format: "Dupla", contractor: "Eventos Eldorado", location: "Campinas", time: "14:00", fee: 120000, costs: 12000, split: 2 },
    { title: "Pub Old Town", format: "Trio", contractor: "Old Town Music", location: "Pinheiros", time: "21:30", fee: 95000, costs: 8000 },
    { title: "Casamento Sofia e Lucas", format: "Banda", contractor: "Cerimonial Luz", location: "Espaço Jardim", time: "19:00", fee: 180000, costs: 18000 },
    { title: "Botequim Central", format: "Solo", contractor: "Botequim Central", location: "Centro", time: "19:30", fee: 55000, costs: 3500 },
    { title: "Quintal da Praça", format: "Dupla", contractor: "Casa Quintal", location: "Moema", time: "17:00", fee: 85000, costs: 6000 },
    { title: "Confraternização Nexo", format: "Trio", contractor: "Nexo Produtora", location: "Itaim Bibi", time: "20:00", fee: 140000, costs: 10000 },
    { title: "Sarau Casa Branca", format: "Acústico", contractor: "Casa Branca", location: "Perdizes", time: "20:00", fee: 70000, costs: 4000 },
  ];

  const gigDays = [2, 6, 10, 14, 18, 22, 26, 28];

  monthStarts.forEach((mStart, mIdx) => {
    const ym = mStart.slice(0, 7);
    const isCurrentMonth = mIdx === 2;
    const isPrevMonth = mIdx === 1;

    // 1. ~8 shows por mês
    showTemplates.forEach((tpl, idx) => {
      const day = Math.min(28, gigDays[idx]);
      const gDate = `${ym}-${String(day).padStart(2, "0")}`;
      const gigId = `sample_gig_${mIdx}_${idx}`;
      const txId = `sample_tx_gig_${mIdx}_${idx}`;

      if (!isCurrentMonth) {
        // Meses passados: todos pagos e lançados no caixa
        const paidFee = tpl.split === 2 ? Math.round(tpl.fee / 2) : tpl.fee;
        gigs.push({
          id: gigId,
          googleEventId: `gcal_${mIdx}_${idx}`,
          title: tpl.title,
          format: tpl.format,
          location: tpl.location,
          time: tpl.time,
          contractor: tpl.contractor,
          date: gDate,
          feeCents: tpl.fee,
          depositCents: 0,
          costsCents: tpl.costs,
          splitCount: tpl.split || 1,
          status: "paid",
          confirmation: "confirmed",
          manualOverride: true,
          needsValuePrompt: false,
          notes: "Cachê liquidado via Pix.",
          transactionId: txId,
          hasAttachment: false,
          createdAt: Date.now() - (90 - mIdx * 30 - day) * 86400000,
        });
        transactions.push({
          id: txId,
          type: "income",
          description: `Cachê: ${tpl.title}`,
          amountCents: paidFee,
          date: gDate,
          accountId: "acc_inter",
          categoryId: "cat_shows",
          paymentMethod: "Pix",
          status: "confirmed",
          reconciled: true,
          notes: `${tpl.format} • ${tpl.location}`,
          splits: [],
          createdAt: Date.now() - (90 - mIdx * 30 - day) * 86400000,
        });
      } else {
        // Mês atual: mistura realista baseada na data de hoje
        const isPast = gDate < todayISO;
        if (isPast && idx < 4) {
          const paidFee = tpl.split === 2 ? Math.round(tpl.fee / 2) : tpl.fee;
          gigs.push({
            id: gigId,
            googleEventId: `gcal_${mIdx}_${idx}`,
            title: tpl.title,
            format: tpl.format,
            location: tpl.location,
            time: tpl.time,
            contractor: tpl.contractor,
            date: gDate,
            feeCents: tpl.fee,
            depositCents: 0,
            costsCents: tpl.costs,
            splitCount: tpl.split || 1,
            status: "paid",
            confirmation: "confirmed",
            manualOverride: true,
            needsValuePrompt: false,
            notes: "",
            transactionId: txId,
            hasAttachment: false,
            createdAt: Date.now() - 86400000 * 5,
          });
          transactions.push({
            id: txId,
            type: "income",
            description: `Cachê: ${tpl.title}`,
            amountCents: paidFee,
            date: gDate,
            accountId: "acc_inter",
            categoryId: "cat_shows",
            paymentMethod: "Pix",
            status: "confirmed",
            reconciled: idx < 3,
            notes: `${tpl.format} • ${tpl.location}`,
            splits: [],
            createdAt: Date.now() - 86400000 * 5,
          });
        } else if (isPast && idx === 4) {
          // A receber
          gigs.push({
            id: gigId,
            googleEventId: `gcal_${mIdx}_${idx}`,
            title: tpl.title,
            format: tpl.format,
            location: tpl.location,
            time: tpl.time,
            contractor: tpl.contractor,
            date: gDate,
            feeCents: tpl.fee,
            depositCents: 15000,
            costsCents: tpl.costs,
            splitCount: 1,
            status: "receivable",
            confirmation: "confirmed",
            manualOverride: true,
            needsValuePrompt: false,
            notes: "Sinal recebido; restante combinado em 5 dias úteis.",
            transactionId: null,
            hasAttachment: false,
            createdAt: Date.now() - 86400000 * 3,
          });
        } else if (isPast) {
          // Passou e aguarda confirmação na fila "Precisa da sua ação"
          gigs.push({
            id: gigId,
            googleEventId: `gcal_${mIdx}_${idx}`,
            title: tpl.title,
            format: tpl.format,
            location: tpl.location,
            time: tpl.time,
            contractor: tpl.contractor,
            date: gDate,
            feeCents: tpl.fee,
            depositCents: 0,
            costsCents: tpl.costs,
            splitCount: 1,
            status: "scheduled",
            confirmation: "confirmed",
            manualOverride: false,
            needsValuePrompt: false,
            notes: "Sincronizado do Google Calendar.",
            transactionId: null,
            hasAttachment: false,
            createdAt: Date.now() - 86400000 * 2,
          });
        } else {
          // Shows futuros deste mês: maioria confirmado, 1 a confirmar
          gigs.push({
            id: gigId,
            googleEventId: `gcal_${mIdx}_${idx}`,
            title: tpl.title,
            format: tpl.format,
            location: tpl.location,
            time: tpl.time,
            contractor: tpl.contractor,
            date: gDate,
            feeCents: tpl.fee,
            depositCents: idx === 6 ? 40000 : 0,
            costsCents: tpl.costs,
            splitCount: tpl.split || 1,
            status: "scheduled",
            confirmation: idx === 7 ? "maybe" : "confirmed",
            manualOverride: false,
            needsValuePrompt: false,
            notes: "Passagem de som 1h antes.",
            transactionId: null,
            hasAttachment: false,
            createdAt: Date.now() - 86400000,
          });
        }
      }
    });

    // Garante pelo menos 3 shows futuros visíveis mesmo no fim do mês (ex: dia 27)
    if (isCurrentMonth) {
      const futureExtras = [
        { offset: 1, title: "Botequim Vila Nova", format: "Dupla", contractor: "Vila Nova Bar", location: "Jardins", time: "20:00", fee: 90000, costs: 6000, conf: "confirmed" },
        { offset: 3, title: "Espaço Villa Flora", format: "Trio", contractor: "Villa Flora Eventos", location: "Santana", time: "18:30", fee: 135000, costs: 11000, conf: "confirmed" },
        { offset: 6, title: "Sunset Rooftop", format: "Acústico", contractor: "Rooftop Paulista", location: "Bela Vista", time: "17:30", fee: 75000, costs: 5000, conf: "maybe" },
      ];
      futureExtras.forEach((ex, i) => {
        const d = addDays(todayISO, ex.offset);
        if (d.slice(0, 7) === ym || i < 2) {
          gigs.push({
            id: `sample_gig_future_${i}`,
            googleEventId: `gcal_future_${i}`,
            title: ex.title,
            format: ex.format,
            location: ex.location,
            time: ex.time,
            contractor: ex.contractor,
            date: d,
            feeCents: ex.fee,
            depositCents: 0,
            costsCents: ex.costs,
            splitCount: 1,
            status: "scheduled",
            confirmation: ex.conf,
            manualOverride: false,
            needsValuePrompt: false,
            notes: "Confirmado com contratante.",
            transactionId: null,
            hasAttachment: false,
            createdAt: Date.now(),
          });
        }
      });

      // Garante 1 show passado recente na fila de confirmação mesmo se hoje for dia 01
      const hasPastUnconfirmed = gigs.some((g) => g.date < todayISO && g.status === "scheduled");
      if (!hasPastUnconfirmed) {
        gigs.push({
          id: "sample_gig_confirm_recent",
          googleEventId: "gcal_recent_confirm",
          title: "Estação Blues Bar",
          format: "Trio",
          location: "Pinheiros",
          time: "21:00",
          contractor: "Estação Blues",
          date: addDays(todayISO, -2),
          feeCents: 85000,
          depositCents: 0,
          costsCents: 7000,
          splitCount: 1,
          status: "scheduled",
          confirmation: "confirmed",
          manualOverride: false,
          needsValuePrompt: false,
          notes: "Confirmar recebimento do cachê.",
          transactionId: null,
          hasAttachment: false,
          createdAt: Date.now() - 86400000 * 2,
        });
      }
    }

    // 2. Despesas fixas mensais
    const fixedBills = [
      { day: 5, desc: "Aluguel + Condomínio", amount: 165000, cat: "cat_home", acc: "acc_inter", method: "Boleto" },
      { day: 10, desc: "Energia elétrica", amount: 18500, cat: "cat_home", acc: "acc_inter", method: "Pix" },
      { day: 12, desc: "Internet fibra", amount: 11990, cat: "cat_home", acc: "acc_inter", method: "Débito" },
      { day: 15, desc: "Academia", amount: 13900, cat: "cat_health", acc: "acc_card_inter", method: "Crédito" },
      { day: 20, desc: "Spotify + iCloud", amount: 6490, cat: "cat_subs", acc: "acc_card_inter", method: "Crédito" },
    ];

    fixedBills.forEach((b, bIdx) => {
      const d = `${ym}-${String(b.day).padStart(2, "0")}`;
      const isPaid = !isCurrentMonth || d <= todayISO;
      transactions.push({
        id: `sample_fix_${mIdx}_${bIdx}`,
        type: "expense",
        description: b.desc,
        amountCents: b.amount,
        date: d,
        accountId: b.acc,
        categoryId: b.cat,
        paymentMethod: b.method,
        status: isPaid ? "confirmed" : "pending",
        recurrence: "monthly",
        reconciled: !isCurrentMonth,
        notes: "",
        splits: [],
        createdAt: Date.now() - 86400000 * (40 - b.day),
      });
    });

    // 3. Despesas variáveis por categoria (para rosca e comparação mensal)
    const variableExpenses = [
      { day: 4, desc: "Supermercado Pão de Açúcar", amount: 46800, cat: "cat_food", acc: "acc_card_inter", method: "Crédito" },
      { day: 9, desc: "Posto Shell — Gasolina", amount: 24500, cat: "cat_fuel", acc: "acc_inter", method: "Débito" },
      { day: 13, desc: "Almoço com banda", amount: 14200, cat: "cat_food", acc: "acc_inter", method: "Pix" },
      { day: 16, desc: "Jogo de cordas Elixir + cabo P10", amount: 28900, cat: "cat_gear", acc: "acc_card_inter", method: "Crédito" },
      { day: 19, desc: "Uber volta dos shows", amount: 16400, cat: "cat_trans", acc: "acc_card_inter", method: "Crédito" },
      { day: 21, desc: "Hortifruti e mercado", amount: 27400, cat: "cat_food", acc: "acc_inter", method: "Pix" },
      { day: 23, desc: "Jantar e cinema", amount: 18800, cat: "cat_leisure", acc: "acc_card_inter", method: "Crédito" },
      { day: 25, desc: "Farmácia", amount: 9600, cat: "cat_health", acc: "acc_cash", method: "Dinheiro" },
    ];

    variableExpenses.forEach((v, vIdx) => {
      const d = `${ym}-${String(v.day).padStart(2, "0")}`;
      if (isCurrentMonth && d > todayISO) return;
      const variance = isPrevMonth ? -1200 : 0;
      transactions.push({
        id: `sample_var_${mIdx}_${vIdx}`,
        type: "expense",
        description: v.desc,
        amountCents: Math.max(2500, v.amount + variance),
        date: d,
        accountId: v.acc,
        categoryId: v.cat,
        paymentMethod: v.method,
        status: "confirmed",
        reconciled: !isCurrentMonth || vIdx < 4,
        notes: "",
        splits: [],
        createdAt: Date.now() - 86400000 * (30 - v.day),
      });
    });

    // 4. Conta pendente futura + 1 conta atrasada no mês atual (para testar "Precisa da sua ação")
    if (isCurrentMonth) {
      transactions.push({
        id: "sample_overdue_1",
        type: "expense",
        description: "Seguro dos instrumentos",
        amountCents: 16500,
        date: addDays(todayISO, -1),
        accountId: "acc_inter",
        categoryId: "cat_gear",
        paymentMethod: "Boleto",
        status: "pending",
        recurrence: "monthly",
        reconciled: false,
        notes: "Boleto mensal",
        splits: [],
        createdAt: Date.now() - 86400000 * 5,
      });

      transactions.push({
        id: "sample_upcoming_1",
        type: "expense",
        description: "Estúdio de ensaio",
        amountCents: 22000,
        date: addDays(todayISO, 2),
        accountId: "acc_inter",
        categoryId: "cat_gear",
        paymentMethod: "Pix",
        status: "pending",
        reconciled: false,
        notes: "Ensaio pré-casamento",
        splits: [],
        createdAt: Date.now() - 86400000,
      });
    }

    // 5. Transferência mensal para reserva
    if (!isCurrentMonth) {
      transactions.push({
        id: `sample_save_${mIdx}`,
        type: "transfer",
        description: "Aporte Reserva de Emergência",
        amountCents: 60000,
        date: `${ym}-26`,
        fromAccountId: "acc_inter",
        toAccountId: "acc_nubank",
        paymentMethod: "Pix",
        status: "confirmed",
        reconciled: true,
        notes: "",
        splits: [],
        createdAt: Date.now() - 86400000 * 30,
      });
    }
  });

  // Ordena transações da mais recente para a mais antiga
  transactions.sort((a, b) => b.date.localeCompare(a.date));

  return {
    version: 5,
    accounts,
    categories,
    transactions,
    gigs,
    goals: [
      {
        id: "goal_gear",
        name: "Pedaleira Neural DSP Quad Cortex",
        targetCents: 950000,
        currentCents: 420000,
        deadline: addMonths(todayISO, 8),
      },
      {
        id: "goal_reserve",
        name: "Reserva de 6 meses de contas fixas",
        targetCents: 1800000,
        currentCents: 840000,
        deadline: addMonths(todayISO, 12),
      },
    ],
    debts: [],
    rules: DEFAULT_RULES,
    auditLog: [
      { id: uid(), message: "Carregou dados de exemplo (modo desenvolvimento)", timestamp: Date.now() },
    ],
    settings: {
      theme: "light",
      hideValues: false,
      onboardingDone: true,
      googleCalendarId: "agenda_shows_demo@group.calendar.google.com",
      googleCalendarName: "Agenda Shows 2026",
      googleKeywordFilter: "",
      includeMaybeGigs: false,
      reserveMonths: 6,
      proLaboreCents: 450000, // R$ 4.500,00
      appCreatedDate: addMonths(todayISO, -3),
      lastCalendarSyncAt: Date.now() - 15 * 60 * 1000,
      pinCode: "",
    },
    updatedAt: Date.now(),
  };
}
