import { useCallback, useEffect, useState, useRef } from "react";
import api from "../services/api";

const SEEN_STORAGE_PREFIX = "patient-notifications-seen:";
const POLLING_INTERVAL_MS = 8_000;

const getReferenceTime = (event) => {
  const value = event?.reference_time || event?.created_at;
  const timestamp = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(timestamp) ? timestamp : 0;
};

const buildRegistrationEvents = (appointments) =>
  appointments
    .filter(
      (appointment) =>
        appointment?.appointment_id && appointment?.created_at,
    )
    .map((appointment) => ({
      notification_id: `registration:${appointment.appointment_id}`,
      type: "APPOINTMENT_REGISTERED",
      title: "Đăng ký khám thành công",
      message: `Bạn đã đăng ký khám ${
        appointment.doctor_name ? `với ${appointment.doctor_name}` : ""
      }${appointment.appointment_date ? ` vào ngày ${appointment.appointment_date}` : ""}.`,
      reference_time: appointment.created_at,
    }));

const getSeenIds = (storageKey) => {
  try {
    const value = localStorage.getItem(storageKey);
    if (value === null) return null;
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const saveSeenIds = (storageKey, eventIds) => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(eventIds));
  } catch {
    // The unread marker can still work in memory when storage is unavailable.
  }
};

export default function usePatientNotifications(userId) {
  const storageKey = userId ? SEEN_STORAGE_PREFIX + userId : null;
  const memory = useRef(null);
  const [feed, setFeed] = useState(null);
  const [dismissed, setDismissed] = useState(null);
  const current = feed?.key === storageKey ? feed : null;

  useEffect(() => {
    if (!storageKey) return;
    const controller = new AbortController();
    const { signal } = controller;
    let busy = false;
    let registrations = [];
    let lastRegistrationFetch = 0;
    let clinical = [];


    const refresh = async () => {
      if (busy || signal.aborted || document.hidden) return;
      busy = true;
      try {
        const updateRegistrations = Date.now() - lastRegistrationFetch >= 30_000;
        const [alerts, appointments] = await Promise.allSettled([
          api.get("/patients/notifications", { params: { limit: 50 }, signal, timeout: 10000 }),
          updateRegistrations
            ? api.get("/patients/appointments", { signal, timeout: 8000 })
            : null,
        ]);
        if (signal.aborted) return;
        const data = alerts.value?.data;
        const valid = data?.success && Array.isArray(data.data);
        if (valid) {
          clinical = data.data.filter((item) =>
            ["YOUR_TURN", "LAB_RESULT", "MEDICAL_RESULT"].includes(item?.type),
          );
        }
        const bookings = appointments.value?.data;
        if (bookings?.success && Array.isArray(bookings.data)) {
          registrations = buildRegistrationEvents(bookings.data);
          lastRegistrationFetch = Date.now();
        }
        const stored = getSeenIds(storageKey);
        const seen = new Set(stored ?? (memory.current?.key === storageKey ? memory.current.ids : []));
        const events = [...clinical, ...registrations].sort((a, b) =>
          Number(b.type === "YOUR_TURN") - Number(a.type === "YOUR_TURN") ||
          getReferenceTime(b) - getReferenceTime(a),
        );
        setFeed({
          key: storageKey,
          events,
          seen,
          error: valid ? "" : "Chưa cập nhật được thông báo. Hệ thống sẽ tự thử lại.",
        });
      } finally {
        busy = false;
      }
    };

    const timer = window.setInterval(refresh, POLLING_INTERVAL_MS);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    refresh();
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [storageKey]);

  const markAsSeen = useCallback(() => {
    if (!current) return;
    const ids = current.events.map((event) => event.notification_id);
    memory.current = { key: storageKey, ids };
    saveSeenIds(storageKey, ids);
    setFeed((prev) => prev?.key === storageKey
      ? { ...prev, seen: new Set(ids) }
      : prev);
  }, [current, storageKey]);

  const unread = current?.events.filter((event) =>
    !current.seen.has(event.notification_id),
  ) || [];
  const notice = unread.find((item) => item.type !== "APPOINTMENT_REGISTERED");
  const noticeKey = notice && storageKey + ":" + notice.notification_id;
  return {
    events: current?.events || [],
    loading: Boolean(storageKey && !current),
    error: current?.error || "",
    hasUnread: unread.length > 0,
    notice: noticeKey === dismissed ? null : notice,
    dismissNotice: () => setDismissed(noticeKey),
    markAsSeen,
  };
}
