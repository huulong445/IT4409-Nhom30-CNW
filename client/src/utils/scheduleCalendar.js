// Helpers for date manipulation (timezone-safe YYYY-MM-DD) & Google Calendar-style recurrence

export const WEEKDAYS_MON_FIRST = [
  { dow: 1, short: "T2", full: "Thứ Hai" },
  { dow: 2, short: "T3", full: "Thứ Ba" },
  { dow: 3, short: "T4", full: "Thứ Tư" },
  { dow: 4, short: "T5", full: "Thứ Năm" },
  { dow: 5, short: "T6", full: "Thứ Sáu" },
  { dow: 6, short: "T7", full: "Thứ Bảy" },
  { dow: 0, short: "CN", full: "Chủ Nhật" },
];

export const pad2 = (n) => String(n).padStart(2, "0");

export const getTodayYmd = (now = new Date()) =>
  `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;

export const getCurrentTimeHms = (now = new Date()) =>
  `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;

export const normalizeTimeHms = (timeStr = "") => {
  const raw = String(timeStr || "").trim();
  if (!raw) return "";
  return raw.length === 5 ? `${raw}:00` : raw.slice(0, 8);
};

/**
 * Check whether a shift on `workDate` (YYYY-MM-DD) starting at `startTime` (HH:MM or HH:MM:SS)
 * has already started or belongs to a past date.
 * Upcoming shifts on the current day (startTime > current time) return false.
 */
export const isShiftInPast = (workDate, startTime, now = new Date()) => {
  const ymd = workDate ? String(workDate).slice(0, 10) : "";
  if (!ymd) return false;
  const todayYmd = getTodayYmd(now);
  if (ymd < todayYmd) return true;
  if (ymd > todayYmd) return false;
  const normalizedStart = normalizeTimeHms(startTime);
  if (!normalizedStart) return false;
  return normalizedStart <= getCurrentTimeHms(now);
};

export const parseYmd = (ymd) => {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  return { year: y, month: m, day: d };
};

export const toUtcDate = (ymd) => {
  const parsed = parseYmd(ymd);
  if (!parsed) return null;
  return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
};

export const formatUtcDateYmd = (date) =>
  `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;

export const addDaysYmd = (ymd, days) => {
  const dt = toUtcDate(ymd);
  if (!dt) return "";
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDateYmd(dt);
};

export const getMonthRange = (year, monthIndex0) => {
  const first = `${year}-${pad2(monthIndex0 + 1)}-01`;
  const lastDay = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  const last = `${year}-${pad2(monthIndex0 + 1)}-${pad2(lastDay)}`;
  return { from: first, to: last, daysInMonth: lastDay };
};

// Build 6-week (or 5-week) Monday-first grid cells for a given month
export const buildMonthGrid = (year, monthIndex0) => {
  const firstDate = new Date(Date.UTC(year, monthIndex0, 1));
  const firstDow = firstDate.getUTCDay(); // 0=Sun..6=Sat
  const offsetFromMon = (firstDow + 6) % 7; // Mon=0..Sun=6
  const daysInMonth = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((offsetFromMon + daysInMonth) / 7) * 7;

  const gridStart = new Date(Date.UTC(year, monthIndex0, 1 - offsetFromMon));
  const cells = [];
  for (let i = 0; i < totalCells; i += 1) {
    const cellDate = new Date(gridStart);
    cellDate.setUTCDate(gridStart.getUTCDate() + i);
    const ymd = formatUtcDateYmd(cellDate);
    cells.push({
      ymd,
      day: cellDate.getUTCDate(),
      monthIndex0: cellDate.getUTCMonth(),
      year: cellDate.getUTCFullYear(),
      inCurrentMonth:
        cellDate.getUTCFullYear() === year && cellDate.getUTCMonth() === monthIndex0,
    });
  }
  return cells;
};

/**
 * Generate work dates for single / daily / weekly recurrence rules.
 * @returns {string[]} sorted unique YYYY-MM-DD list (capped at maxDates to protect API)
 */
export const generateRecurrenceDates = ({
  recurrenceType,
  workDate,
  startDate,
  endDate,
  interval = 1,
  weekdays = [],
  maxDates = 90,
}) => {
  if (recurrenceType === "SINGLE") {
    return parseYmd(workDate) ? [workDate] : [];
  }

  const start = toUtcDate(startDate);
  const end = toUtcDate(endDate);
  if (!start || !end || start > end) return [];

  const step = Math.max(1, Number(interval) || 1);
  const dates = [];

  if (recurrenceType === "DAILY") {
    const cursor = new Date(start);
    while (cursor <= end && dates.length < maxDates) {
      dates.push(formatUtcDateYmd(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + step);
    }
    return dates;
  }

  if (recurrenceType === "WEEKLY") {
    const allowedDows = new Set(weekdays.map(Number));
    if (allowedDows.size === 0) return [];

    // Align week counting to Monday of startDate's week
    const startDowMon0 = (start.getUTCDay() + 6) % 7;
    const startWeekMon = new Date(start);
    startWeekMon.setUTCDate(start.getUTCDate() - startDowMon0);

    const cursor = new Date(start);
    while (cursor <= end && dates.length < maxDates) {
      const diffDays = Math.round((cursor - startWeekMon) / 86400000);
      const weekIndex = Math.floor(diffDays / 7);
      if (weekIndex % step === 0 && allowedDows.has(cursor.getUTCDay())) {
        dates.push(formatUtcDateYmd(cursor));
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return dates;
  }

  return [];
};

export const getShiftBadgeStyle = (shiftName = "", startTime = "") => {
  const lower = String(shiftName).toLowerCase();
  const hour = Number(String(startTime).slice(0, 2));
  if (lower.includes("đêm") || (!Number.isNaN(hour) && (hour >= 18 || hour < 6))) {
    return {
      wrapper: "bg-indigo-50 border-indigo-200 text-indigo-900 hover:bg-indigo-100",
      dot: "bg-indigo-500",
      timeText: "text-indigo-700",
    };
  }
  if (lower.includes("chiều") || (!Number.isNaN(hour) && hour >= 12)) {
    return {
      wrapper: "bg-amber-50 border-amber-200 text-amber-950 hover:bg-amber-100",
      dot: "bg-amber-500",
      timeText: "text-amber-700",
    };
  }
  return {
    wrapper: "bg-sky-50 border-sky-200 text-sky-950 hover:bg-sky-100",
    dot: "bg-sky-500",
    timeText: "text-sky-700",
  };
};
