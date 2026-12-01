// Utilitários de data no fuso America/Sao_Paulo, formato dd/mm/aaaa

export function getTodayISO() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(now); // YYYY-MM-DD
}

export function getCurrentMonthKey() {
  return getTodayISO().slice(0, 7);
}

export function getMonthKey(dateStr) {
  if (!dateStr || dateStr.length < 7) return getCurrentMonthKey();
  return dateStr.slice(0, 7);
}

export function formatDateBR(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return isoDate || "-";
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function formatMonthLabel(monthKey) {
  if (!monthKey) return "";
  const [y, m] = monthKey.split("-");
  const months = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];
  return `${months[Number(m) - 1] || m} de ${y}`;
}

export function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function addMonths(isoDate, monthsToAdd) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const targetMonth = m - 1 + monthsToAdd;
  const dt = new Date(y, targetMonth, 1);
  const maxDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
  const day = Math.min(d || 1, maxDay);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function addYears(isoDate, yearsToAdd) {
  return addMonths(isoDate, yearsToAdd * 12);
}

export function getCardInvoiceDate(purchaseDateISO, closingDay = 5, dueDay = 12) {
  if (!purchaseDateISO) return getTodayISO();
  const [y, m, d] = purchaseDateISO.split("-").map(Number);
  const baseMonthOffset = d >= closingDay ? 1 : 0;
  const dueMonthOffset = dueDay < closingDay ? baseMonthOffset + 1 : baseMonthOffset;
  const dt = new Date(y, m - 1 + dueMonthOffset, 1);
  const maxDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
  const safeDay = Math.min(dueDay, maxDay);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
}

export function uid() {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
