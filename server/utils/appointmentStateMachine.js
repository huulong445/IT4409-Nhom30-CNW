/**
 * State Machine vòng đời lượt khám (chuẩn thực tế):
 * BOOKED -> CHECKED_IN (tại Tiếp đón) -> IN_PROGRESS <-> (WAITING_LAB -> LAB_READY) -> COMPLETED
 * Không cho phép nhảy cóc từ BOOKED/PENDING sang IN_PROGRESS bỏ qua bước Check-in.
 */

const APPOINTMENT_STATUSES = Object.freeze({
  BOOKED: "BOOKED",
  PENDING: "PENDING",
  CHECKED_IN: "CHECKED_IN",
  IN_PROGRESS: "IN_PROGRESS",
  WAITING_LAB: "WAITING_LAB",
  LAB_READY: "LAB_READY",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
  NO_SHOW: "NO_SHOW",
  LEFT_EARLY: "LEFT_EARLY",
});

const VALID_STATUSES = Object.values(APPOINTMENT_STATUSES);

const ALLOWED_TRANSITIONS = Object.freeze({
  BOOKED: ["CHECKED_IN", "CANCELLED", "NO_SHOW"],
  PENDING: ["CHECKED_IN", "CANCELLED", "NO_SHOW"],
  CHECKED_IN: ["IN_PROGRESS", "CANCELLED", "NO_SHOW", "LEFT_EARLY"],
  IN_PROGRESS: ["WAITING_LAB", "LAB_READY", "COMPLETED", "LEFT_EARLY"],
  WAITING_LAB: ["LAB_READY", "IN_PROGRESS", "COMPLETED", "LEFT_EARLY"],
  LAB_READY: ["IN_PROGRESS", "WAITING_LAB", "COMPLETED", "LEFT_EARLY"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: ["CHECKED_IN"],
  LEFT_EARLY: [],
});

const canTransition = (fromStatus, toStatus) => {
  if (!fromStatus || !toStatus) return false;
  if (fromStatus === toStatus) return true;
  return (ALLOWED_TRANSITIONS[fromStatus] || []).includes(toStatus);
};

module.exports = {
  APPOINTMENT_STATUSES,
  VALID_STATUSES,
  ALLOWED_TRANSITIONS,
  canTransition,
};
