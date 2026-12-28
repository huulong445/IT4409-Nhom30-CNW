const vietnamDateTimeFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const getVietnamDateTime = (date = new Date()) => {
  const parts = Object.fromEntries(
    vietnamDateTimeFormatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );

  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}:${parts.second}`,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
};

const isPastAppointment = (
  appointmentDate,
  appointmentTime,
  now = new Date(),
) => {
  const vietnamNow = getVietnamDateTime(now);
  if (appointmentDate < vietnamNow.date) return true;
  if (appointmentDate > vietnamNow.date) return false;

  const normalizedTime =
    appointmentTime.length === 5
      ? `${appointmentTime}:00`
      : appointmentTime;
  return normalizedTime <= vietnamNow.time;
};

module.exports = {
  getVietnamDateTime,
  isPastAppointment,
};
