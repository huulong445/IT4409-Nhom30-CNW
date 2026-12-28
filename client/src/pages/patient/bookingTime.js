const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh", hourCycle: "h23",
  hour: "2-digit", minute: "2-digit",
});

export function isPastSlot(date, time, now = new Date()) {
  const today = localDate(now);
  return date < today || (date === today && time.slice(0, 5) <= clock.format(now));
}

export function hasOpenSlot(shifts, date, now = new Date()) {
  return shifts.some(shift => shift.available_slots?.some(slot => {
    const time = typeof slot === "string" ? slot : slot.time;
    return time && !slot.disabled && !slot.is_past &&
      (slot.remaining == null || Number(slot.remaining) > 0) &&
      !isPastSlot(date, time, now);
  }));
}

export function sessionLabel(start) {
  const hour = Number(start.slice(0, 2));
  return hour < 12 ? "Buổi sáng" : hour < 17 ? "Buổi chiều" : "Buổi tối";
}

export function getDateChoices(today) {
  const midnight = Date.parse(today + "T00:00:00+07:00");
  return Array.from({ length: 7 }, (_, i) => localDate(new Date(midnight + i * 86400000)));
}

export const localDate = (date = new Date()) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};
