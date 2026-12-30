// Both placeholders refer to the requested calendar date in Vietnam.
const shiftDateCondition = `(ss.work_date = ?
         OR (ss.work_date = DATE_SUB(?, INTERVAL 1 DAY)
             AND sh.end_time < sh.start_time AND sh.end_time > '00:00:00'))`;

const timeToMinutes = (value) => {
  const [hours, minutes] = String(value).slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
};

function slotMinutes(shift, date) {
  const start = timeToMinutes(shift.start_time);
  const end = timeToMinutes(shift.end_time);
  if (start === end) return [];
  // SQL returns only today's shifts and overnight shifts from yesterday.
  const offset = shift.shift_date && shift.shift_date !== date ? 1440 : 0;
  const limit = end < start ? end + 1440 : end;
  const slots = [];
  for (let t = start; t + 15 <= limit; t += 15) {
    if (t >= offset && t < offset + 1440) slots.push(t - offset);
  }
  return slots;
}

function dailySlots(shifts, date) {
  return new Set(shifts.flatMap((shift) => slotMinutes(shift, date)));
}

module.exports = { shiftDateCondition, timeToMinutes, slotMinutes, dailySlots };
