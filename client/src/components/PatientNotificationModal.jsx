import { Link } from "react-router-dom";
import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  BellRing,
  CalendarPlus,
  ClipboardCheck,
  FlaskConical,
  LoaderCircle,
  X,
} from "lucide-react";

const EVENT_CONFIG = {
  APPOINTMENT_REGISTERED: {
    icon: CalendarPlus,
    iconClass: "bg-blue-50 text-blue-700",
  },
  YOUR_TURN: {
    icon: BellRing,
    iconClass: "bg-amber-50 text-amber-700",
  },
  LAB_RESULT: {
    icon: FlaskConical,
    iconClass: "bg-violet-50 text-violet-700",
  },
  MEDICAL_RESULT: {
    icon: ClipboardCheck,
    iconClass: "bg-emerald-50 text-emerald-700",
  },
};

const formatEventTime = (value) => {
  if (!value) return "Thời gian chưa xác định";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Thời gian chưa xác định";

  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
};

export default function PatientNotificationModal({
  isOpen,
  onClose,
  events,
  loading,
  error,
}) {
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const eventCountLabel = useMemo(
    () => `${events.length} sự kiện`,
    [events.length],
  );

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-start justify-end bg-slate-950/30 p-3 sm:p-5"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="patient-notification-title"
        className="mt-16 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div>
            <h2
              id="patient-notification-title"
              className="font-bold text-slate-900"
            >
              Thông báo của bạn
            </h2>
            <p className="text-xs text-slate-500">{eventCountLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thông báo"
            className="min-h-[44px] min-w-[44px] rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="mx-auto" size={20} />
          </button>
        </header>

        <div className="max-h-[min(70vh,520px)] overflow-y-auto p-3">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-600">
              <LoaderCircle className="animate-spin" size={18} />
              Đang tải thông báo...
            </div>
          )}

          {!loading && error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {!loading && !error && events.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-500">
              Chưa có thông báo nào.
            </div>
          )}

          {!loading &&
            events.map((event) => {
              const config = EVENT_CONFIG[event.type];
              if (!config) return null;
              const Icon = config.icon;

              return (
                <article
                  key={event.notification_id}
                  className="flex gap-3 rounded-xl p-3 hover:bg-slate-50"
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${config.iconClass}`}
                  >
                    <Icon size={19} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {event.title}
                    </h3>
                    <p className="mt-1 text-sm leading-5 text-slate-600">
                      {event.message}
                    </p>
                    <time className="mt-1 block text-xs text-slate-400">
                      {formatEventTime(event.reference_time)}
                    </time>
                    <Link
                      className="mt-2 inline-block text-sm font-medium text-blue-700 hover:underline"
                      onClick={onClose}
                      to={event.type === "MEDICAL_RESULT"
                        ? `/patient/results/${event.reference_id}`
                        : event.type === "LAB_RESULT"
                          ? "/patient/lab-results"
                          : "/patient/appointments"}
                    >
                      {event.type === "MEDICAL_RESULT" ? "Xem kết quả khám"
                        : event.type === "LAB_RESULT" ? "Xem kết quả xét nghiệm"
                          : "Xem lịch hẹn"}
                    </Link>
                  </div>
                </article>
              );
            })}
        </div>
      </section>
    </div>,
    document.body,
  );
}
