import { useCallback, useEffect, useState } from "react";
import api from "../services/api";

const SEEN_STORAGE_PREFIX = "patient-notifications-seen:";
const POLLING_INTERVAL_MS = 30_000;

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
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hasUnread, setHasUnread] = useState(false);

  const storageKey = userId
    ? `${SEEN_STORAGE_PREFIX}${userId}`
    : null;

  const loadEvents = useCallback(
    async (showLoading = false) => {
      if (!storageKey) return;
      if (showLoading) setLoading(true);
      setError("");

      try {
        const [notificationResponse, appointmentResponse] = await Promise.all([
          api.get("/patients/notifications", { params: { limit: 50 } }),
          api.get("/patients/appointments"),
        ]);

        if (
          !notificationResponse.data?.success ||
          !Array.isArray(notificationResponse.data.data)
        ) {
          throw new Error(
            notificationResponse.data?.message ||
              "Phản hồi thông báo không hợp lệ.",
          );
        }
        if (
          !appointmentResponse.data?.success ||
          !Array.isArray(appointmentResponse.data.data)
        ) {
          throw new Error(
            appointmentResponse.data?.message ||
              "Phản hồi lịch hẹn không hợp lệ.",
          );
        }

        const notifications = notificationResponse.data.data.filter(
          (event) =>
            event?.type === "YOUR_TURN" ||
            event?.type === "LAB_RESULT" ||
            event?.type === "MEDICAL_RESULT",
        );
        const nextEvents = [
          ...buildRegistrationEvents(appointmentResponse.data.data),
          ...notifications,
        ].sort((a, b) => getReferenceTime(b) - getReferenceTime(a));

        setEvents(nextEvents);

        const seenIds = getSeenIds(storageKey);
        if (seenIds === null) {
          saveSeenIds(
            storageKey,
            nextEvents.map((event) => event.notification_id),
          );
          setHasUnread(false);
        } else {
          const seenSet = new Set(seenIds);
          setHasUnread(
            nextEvents.some(
              (event) => !seenSet.has(event.notification_id),
            ),
          );
        }
      } catch (requestError) {
        setError(
          requestError.response?.data?.message ||
            requestError.message ||
            "Không thể tải thông báo.",
        );
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [storageKey],
  );

  useEffect(() => {
    if (!storageKey) return undefined;

    const initialLoad = window.setTimeout(() => loadEvents(true), 0);
    const interval = window.setInterval(
      () => loadEvents(false),
      POLLING_INTERVAL_MS,
    );
    const refreshOnFocus = () => loadEvents(false);
    window.addEventListener("focus", refreshOnFocus);

    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshOnFocus);
    };
  }, [loadEvents, storageKey]);

  const markAsSeen = useCallback(() => {
    if (!storageKey) return;
    saveSeenIds(
      storageKey,
      events.map((event) => event.notification_id),
    );
    setHasUnread(false);
  }, [events, storageKey]);

  return {
    events,
    loading,
    error,
    hasUnread,
    markAsSeen,
  };
}
