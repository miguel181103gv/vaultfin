import test from "node:test";
import assert from "node:assert/strict";
import { toCents, fromCents, splitCentsEqually, computeGigNetCents, formatSignedBRL } from "./money.js";
import {
  computeFinancialSnapshot,
  generateSeriesTransactions,
  applySeriesEdit,
  runWhatIfSimulator,
  deleteCategoryWithReassign,
  getEffectiveGigStatus,
} from "./financeEngine.js";
import {
  parseScheduleText,
  buildGigsFromParsedText,
  extractExplicitFeeCents,
} from "./scheduleTextParser.js";
import { parseQuickEntry, validateTransactionInput, validateGigInput } from "./quickEntry.js";

test("dinheiro em centavos evita erro de float e calcula líquido/rateio de show", () => {
  assert.equal(toCents("1.234,56"), 123456);
  assert.equal(toCents("R$ 800,00"), 80000);
  assert.equal(fromCents(toCents(0.1) + toCents(0.2)), 0.3);
  assert.deepEqual(splitCentsEqually(10000, 3), [3334, 3333, 3333]);

  const net = computeGigNetCents({ feeCents: 100000, splitCount: 2, costsCents: 12000, depositCents: 20000 });
  assert.equal(net.myGrossCents, 50000);
  assert.equal(net.netCents, 38000);
  assert.equal(net.remainingCents, 30000);
  assert.match(formatSignedBRL(5000), /^\+R\$/);
  assert.match(formatSignedBRL(-5000), /^−R\$/);
});







test("taxa poupada é null quando renda realizada é zero (nunca inventa 100%)", () => {
  const state = {
    accounts: [{ id: "a1", name: "Conta", type: "checking", initialBalanceCents: 11910 }],
    categories: [],
    transactions: [],
    gigs: [
      { id: "g1", date: "2026-11-29", feeCents: 322700, costsCents: 0, status: "scheduled", confirmation: "confirmed" },
    ],
    settings: { includeMaybeGigs: false, reserveMonths: 6 },
  };
  const snap = computeFinancialSnapshot(state, "2026-11", "2026-11-27");
  assert.equal(snap.monthIncomeConfirmed, 0);
  assert.equal(snap.savingsRate, null);
});

test("saldo real vs projetado considera despesas previstas, transferências neutras e shows por status", () => {
  const state = {
    accounts: [
      { id: "a1", name: "Conta", type: "checking", initialBalanceCents: 100000 },
      { id: "a2", name: "Reserva", type: "savings", initialBalanceCents: 50000 },
    ],
    categories: [{ id: "c1", name: "Aluguel", type: "expense", budgetCents: 100000 }],
    transactions: [
      { id: "t1", type: "transfer", amountCents: 20000, date: "2026-11-10", fromAccountId: "a1", toAccountId: "a2", status: "confirmed" },
      { id: "t2", type: "expense", amountCents: 30000, date: "2026-11-28", accountId: "a1", categoryId: "c1", status: "pending" },
    ],
    gigs: [
      { id: "g1", date: "2026-11-29", feeCents: 80000, costsCents: 10000, status: "scheduled", confirmation: "confirmed" },
      { id: "g2", date: "2026-11-30", feeCents: 50000, costsCents: 0, status: "scheduled", confirmation: "maybe" },
      { id: "g3", date: "2026-11-20", feeCents: 40000, costsCents: 0, status: "scheduled", confirmation: "confirmed" },
    ],
    settings: { includeMaybeGigs: false, reserveMonths: 6, proLaboreCents: 100000 },
  };

  const snap = computeFinancialSnapshot(state, "2026-11", "2026-11-27");
  // Saldo atual = 1000 - 200 (a1) + 500 + 200 (a2) = 1500,00
  assert.equal(snap.totalCurrentBalanceCents, 150000);
  // Transferência não conta como despesa nem receita
  assert.equal(snap.monthIncomeConfirmed, 0);
  assert.equal(snap.monthExpenseConfirmed, 0);
  // Projetado = 1500 - 300 (despesa pendente) + 700 (show g1 líquido; g2 maybe fora; g3 passou e aguarda confirmação) = 1900,00
  assert.equal(snap.totalProjectedBalanceCents, 190000);
  // Fluxo do mês: +700 (g1) - 300 (t2 pendente) = +400 no azul
  assert.equal(snap.monthProjectedSurplusCents, 40000);
  assert.equal(snap.monthHealthStatus, "positive");
  // Show passado entra na fila de confirmação
  assert.equal(snap.gigsNeedingConfirmation.length, 1);
  assert.equal(snap.gigsNeedingConfirmation[0].id, "g3");
  assert.equal(getEffectiveGigStatus(state.gigs[2], "2026-11-27"), "needs_confirmation");
  assert.equal(getEffectiveGigStatus(state.gigs[1], "2026-11-27"), "tentative");
});

test("parcelas e edição de série (só este / próximos / todos)", () => {
  const list = generateSeriesTransactions(
    { type: "expense", description: "Pedal", amountCents: 90000, date: "2026-11-10", status: "confirmed" },
    { installments: 3 }
  );
  assert.equal(list.length, 3);
  assert.equal(list[0].amountCents, 30000);
  assert.equal(list[2].date, "2027-01-10");

  const edited = applySeriesEdit(list, list[1], { description: "Pedal Novo" }, "future");
  assert.equal(edited[0].description, "Pedal");
  assert.equal(edited[1].description, "Pedal Novo");
  assert.equal(edited[2].description, "Pedal Novo");
});



test("parser de lançamento rápido por texto e validações de entrada", () => {
  const cats = [
    { id: "cat_food", name: "Alimentação & Mercado", type: "expense" },
    { id: "cat_shows", name: "Cachês & Shows", type: "income" },
  ];
  const rules = [{ id: "r1", keyword: "ALMOÇO", categoryId: "cat_food" }];

  const p1 = parseQuickEntry("pix 35 almoço", cats, rules);
  assert.equal(p1.type, "expense");
  assert.equal(p1.amountCents, 3500);
  assert.equal(p1.paymentMethod, "Pix");
  assert.equal(p1.categoryId, "cat_food");

  const p2 = parseQuickEntry("recebi 800 cachê bar do zé", cats, rules);
  assert.equal(p2.type, "income");
  assert.equal(p2.amountCents, 80000);
  assert.equal(p2.categoryId, "cat_shows");

  assert.equal(validateTransactionInput({ type: "expense", amountCents: 0, date: "2026-11-27" }).valid, false);
  assert.equal(validateTransactionInput({ type: "expense", amountCents: 3500, date: "2026-11-27" }).valid, true);
  assert.equal(validateGigInput({ title: "", date: "2026-11-27" }).valid, false);
  assert.equal(validateGigInput({ title: "Bar X", date: "2026-11-27", feeCents: 50000 }).valid, true);
});

test("simulador E se com valores individuais por show", () => {
  const sim = runWhatIfSimulator({
    currentBalanceCents: 50000,
    confirmedMonthIncomeCents: 100000,
    expectedMonthExpensesCents: 220000,
    simulatedShows: [{ label: "Show 1", feeCents: 80000 }, { label: "Show 2", feeCents: 60000 }],
  });
  assert.equal(sim.simulatedGigsTotal, 140000);
  assert.equal(sim.projectedMonthResult, 20000);
  assert.equal(sim.closesPositive, true);
});

test("excluir categoria em uso reatribui lançamentos", () => {
  const next = deleteCategoryWithReassign(
    {
      categories: [{ id: "c1" }, { id: "c2" }],
      transactions: [{ id: "t1", categoryId: "c1", splits: [] }],
      rules: [{ id: "r1", categoryId: "c1" }],
    },
    "c1",
    "c2"
  );
  assert.equal(next.categories.length, 1);
  assert.equal(next.transactions[0].categoryId, "c2");
  assert.equal(next.rules[0].categoryId, "c2");
});

test("fila de confirmação de shows ignora datas anteriores a appCreatedDate", () => {
  const state = {
    accounts: [{ id: "a1", name: "Conta", type: "checking", initialBalanceCents: 0 }],
    categories: [],
    transactions: [],
    gigs: [
      { id: "old_2025", date: "2025-11-28", feeCents: 50000, status: "scheduled", confirmation: "confirmed" },
      { id: "after_start", date: "2026-11-28", feeCents: 60000, status: "scheduled", confirmation: "confirmed" },
    ],
    settings: { includeMaybeGigs: false, reserveMonths: 6, appCreatedDate: "2026-11-27" },
  };
  const snap = computeFinancialSnapshot(state, "2026-11", "2026-11-30");
  assert.equal(snap.gigsNeedingConfirmation.length, 1);
  assert.equal(snap.gigsNeedingConfirmation[0].id, "after_start");
});

test("cartão de crédito respeita valor da fatura atual (initialInvoiceCents) no limite e no mês", () => {
  const state = {
    accounts: [
      { id: "a1", name: "Inter", type: "checking", initialBalanceCents: 300000 },
      {
        id: "cc1",
        name: "Cartão Inter",
        type: "credit_card",
        limitCents: 400000,
        initialInvoiceCents: 125000,
        initialInvoiceMonth: "2026-11",
        closingDay: 5,
        dueDay: 12,
      },
    ],
    categories: [],
    transactions: [
      { id: "t1", type: "expense", amountCents: 25000, date: "2026-11-02", accountId: "cc1", status: "confirmed" },
    ],
    gigs: [],
    settings: { includeMaybeGigs: false, reserveMonths: 6 },
  };
  const snap = computeFinancialSnapshot(state, "2026-11", "2026-11-27");
  assert.equal(snap.cardInvoiceMonth["cc1"], 150000);
  assert.equal(snap.cardTotalUnpaid["cc1"], 150000);
  assert.equal(snap.totalOpenInvoicesMonthCents, 150000);
  // Saldo projetado: 3000 - 1500 = 1500
  assert.equal(snap.totalProjectedBalanceCents, 150000);
});

test("parser de agenda por texto lê meses/anos e extrai todas as datas corretamente", () => {
  const sample = `
Dezembro de 2026
- 02/12 (Quarta-feira): Inauguração clínica (solo) – 8h
- 04/12 (Sexta-feira): Toninho
- 05/12 (Sábado): Festa Neo (banda c/ sopro) – Estância Jabuticabeira – 17h
- 05/12 (Sábado): Aeté / Farley – 15h (cadastrado no horário das 20h às 21h na agenda)
- 12/12 (Sábado): Espaço Flamboyant / Milena (quarteto) – 18h
- 16/12 (Quarta-feira): Colégio Heringer / Chácara P. Civil (duo acústico) – 16h30
- 17/12 (Quinta-feira): Casamento Marcella Duarte (duo) – Balaio de Manga
- 18/12 (Sexta-feira): Festa Escola / Joedma (trio) – 20h
Janeiro de 2027
- 01/01 (Sexta-feira): Fazenda Angico / Sabrina (trio)
- 09/01 (Sábado): Casamento Ana Luiza – Green Concept
Abril de 2027
- 03/04 (Sábado): Casamento Francielly (quarteto) – Ibitvila – 13h.
`;

  const parsed = parseScheduleText(sample, { todayISO: "2026-12-01", defaultFeeCents: 40000 });
  assert.equal(parsed.length, 11);
  assert.equal(parsed[0].date, "2026-12-02");
  assert.equal(parsed[0].title, "Inauguração clínica (solo) – 8h");
  assert.equal(parsed[0].feeCents, 40000);
  assert.equal(parsed[1].date, "2026-12-04");
  assert.equal(parsed[1].title, "Toninho");
  assert.equal(parsed[8].date, "2027-01-01");
  assert.equal(parsed[9].date, "2027-01-09");
  assert.equal(parsed[10].date, "2027-04-03");
  assert.equal(parsed[10].title, "Casamento Francielly (quarteto) – Ibitvila – 13h");

  assert.equal(extractExplicitFeeCents("Toninho - R$ 500"), 50000);
  assert.equal(extractExplicitFeeCents("Inauguração clínica (solo) – 8h"), 0);

  const built = buildGigsFromParsedText([], parsed);
  assert.equal(built.addedCount, 11);
  assert.equal(built.skippedCount, 0);

  const dup = buildGigsFromParsedText(built.gigs, parsed);
  assert.equal(dup.addedCount, 0);
  assert.equal(dup.skippedCount, 11);
});
