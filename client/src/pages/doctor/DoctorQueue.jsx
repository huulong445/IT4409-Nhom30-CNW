import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import api from "../../services/api";
import {
  Search,
  Users,
  Clock,
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  Megaphone,
  AlertTriangle,
} from "lucide-react";

const localDateStr = (d = new Date()) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(d)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};

const VISIT_TYPE_LABELS = {
  BOOKED: "Đặt hẹn",
  WALK_IN: "Vãng lai",
  FOLLOW_UP: "Tái khám",
};

const hasCompletedAllLabs = (item) =>
  item.status === "IN_PROGRESS" &&
  item.labTotal > 0 &&
  item.labCompleted === item.labTotal;

const hasPendingLabs = (item) =>
  item.status === "IN_PROGRESS" &&
  item.labTotal > 0 &&
  item.labCompleted < item.labTotal;

const DoctorQueue = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selectedDate, setSelectedDate] = useState(localDateStr);
  const [queue, setQueue] = useState([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [queueError, setQueueError] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [updatingStatusId, setUpdatingStatusId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  useEffect(() => {
    let cancelled = false;

    const fetchDoctorAppointments = async () => {
      setQueueLoading(true);
      setQueueError("");
      setQueue([]);

      try {
        const res = await api.get("/doctor/appointments", {
          params: { date: selectedDate, _: Date.now() },
        });
        if (!res.data?.success || !Array.isArray(res.data?.data)) {
          throw new Error(res.data?.message || "Phản hồi API không hợp lệ.");
        }

        const today = new Date();
        const mapped = res.data.data.map((item, idx) => {
          const dob = item.dob ? new Date(item.dob) : null;
          let age = null;
          if (dob && !Number.isNaN(dob.getTime())) {
            age = today.getFullYear() - dob.getFullYear();
            if (
              today.getMonth() < dob.getMonth() ||
              (today.getMonth() === dob.getMonth() &&
                today.getDate() < dob.getDate())
            ) {
              age--;
            }
          }

          const rawStatus = item.raw_status || item.status || "PENDING";
          return {
            id: item.patient_id,
            appointmentId: item.appointment_id,
            bookingCode: item.booking_code || `APT-${item.appointment_id}`,
            appointmentDate: item.appointment_date
              ? String(item.appointment_date).slice(0, 10)
              : selectedDate,
            queueNumber: item.queue_number
              ? String(item.queue_number).padStart(2, "0")
              : String(idx + 1).padStart(2, "0"),
            patientId: String(item.patient_id ?? "—"),
            fullName: item.full_name || "Chưa có tên",
            gender:
              item.gender === "MALE"
                ? "Nam"
                : item.gender === "FEMALE"
                  ? "Nữ"
                  : "Khác",
            age,
            dob: item.dob ? String(item.dob).slice(0, 10) : null,
            phone: item.phone || "—",
            visitType: item.visit_type || "BOOKED",
            priorityLevel: Number(item.priority_level || 0),
            calledCount: Number(item.called_count || 0),
            rawStatus,
            status: rawStatus,
            reason: item.reason || "Chưa có thông tin lý do khám",
            allergies: item.allergies || null,
            medicalHistory: item.medical_history || null,
            isTemporary: Boolean(item.is_temporary),
            timeSlot: item.appointment_time ?? null,
            labTotal: Number(item.lab_total || 0),
            labCompleted: Number(item.lab_completed || 0),
            hasCriticalLab: Boolean(item.has_critical_lab),
            recordId: item.record_id || null,
          };
        });

        if (!cancelled) setQueue(mapped);
      } catch (err) {
        if (!cancelled) {
          setQueue([]);
          setQueueError(
            err.response?.data?.message ||
              err.message ||
              "Không thể tải hàng đợi khám bệnh.",
          );
        }
      } finally {
        if (!cancelled) setQueueLoading(false);
      }
    };

    fetchDoctorAppointments();
    return () => {
      cancelled = true;
    };
  }, [user?.user_id, user?.role, selectedDate, refreshKey]);

  useEffect(() => {
    const refreshQueue = () => setRefreshKey((value) => value + 1);
    const intervalId = window.setInterval(refreshQueue, 15000);
    const handleFocus = () => refreshQueue();
    const handleLabOrdersChanged = () => refreshQueue();

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleFocus);
    window.addEventListener("doctor-lab-orders-changed", handleLabOrdersChanged);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleFocus);
      window.removeEventListener("doctor-lab-orders-changed", handleLabOrdersChanged);
    };
  }, []);

  const stats = {
    total: queue.length,
    waiting: queue.filter((q) => q.status === "WAITING").length,
    inProgress: queue.filter((q) => q.status === "IN_PROGRESS").length,
    labReady: queue.filter(hasCompletedAllLabs).length,
    waitingLab: queue.filter(hasPendingLabs).length,
    completed: queue.filter((q) => q.status === "COMPLETED").length,
  };

  const handleCallPatient = async (patient) => {
    setQueueError("");
    setStatusNotice("");
    setUpdatingStatusId(patient.appointmentId);
    try {
      const nextCount = patient.calledCount + 1;
      const shouldMarkNoShow =
        nextCount >= 3 &&
        window.confirm(
          `Đã gọi bệnh nhân "${patient.fullName}" lần thứ ${nextCount}. Đánh dấu bỏ lượt (NO_SHOW)?`,
        );

      const res = await api.post(
        `/doctor/appointments/${patient.appointmentId}/call`,
        {
          mark_no_show: shouldMarkNoShow,
        },
      );
      setStatusNotice(res.data?.message || "Đã gọi bệnh nhân.");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setQueueError(err.response?.data?.message || "Không thể gọi bệnh nhân.");
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleMarkLeftEarly = async (patient) => {
    if (
      !window.confirm(
        `Xác nhận bệnh nhân "${patient.fullName}" tự ý bỏ về giữa chừng?`,
      )
    )
      return;
    setQueueError("");
    setStatusNotice("");
    setUpdatingStatusId(patient.appointmentId);
    try {
      await api.put("/doctor/appointment/status", {
        appointment_id: patient.appointmentId,
        status: "LEFT_EARLY",
        reason: "Bệnh nhân tự ý bỏ về",
      });
      setStatusNotice(`Đã ghi nhận "${patient.fullName}" tự ý bỏ về.`);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setQueueError(
        err.response?.data?.message || "Không thể cập nhật trạng thái.",
      );
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleStartExam = async (patient, isConclusion = false) => {
    if (!patient?.appointmentId || !patient?.id || updatingStatusId !== null)
      return;
    if (["CANCELLED", "NO_SHOW", "LEFT_EARLY"].includes(patient.rawStatus)) {
      setQueueError("Không thể khám lượt đã hủy/vắng mặt/bỏ về.");
      return;
    }

    setQueueError("");
    setStatusNotice("");
    setUpdatingStatusId(patient.appointmentId);

    try {
      let nextStatus = patient.rawStatus;
      if (["CHECKED_IN", "WAITING"].includes(patient.rawStatus)) {
        const res = await api.put("/doctor/appointment/status", {
          appointment_id: patient.appointmentId,
          status: "IN_PROGRESS",
        });
        if (!res.data?.success) {
          throw new Error(res.data?.message || "Không thể bắt đầu khám.");
        }
        nextStatus = "IN_PROGRESS";
      }

      navigate("/doctor/exam", {
        state: {
          patient: {
            ...patient,
            rawStatus: nextStatus,
            status: nextStatus,
            isConclusion,
          },
        },
      });
    } catch (err) {
      setQueueError(
        err.response?.data?.message ||
          err.message ||
          "Không thể bắt đầu khám bệnh.",
      );
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const filteredQueue = queue.filter((item) => {
    if (
      statusFilter === "WAITING" &&
      item.status !== "WAITING" &&
      item.status !== "IN_PROGRESS"
    ) {
      return false;
    }
    if (statusFilter === "LAB_READY" && !hasCompletedAllLabs(item))
      return false;
    if (statusFilter === "WAITING_LAB" && !hasPendingLabs(item))
      return false;
    if (statusFilter === "COMPLETED" && item.status !== "COMPLETED")
      return false;

    const term = searchTerm.toLowerCase().trim();
    if (!term) return true;
    return (
      item.fullName.toLowerCase().includes(term) ||
      item.patientId.toLowerCase().includes(term) ||
      item.bookingCode.toLowerCase().includes(term) ||
      item.queueNumber.toLowerCase().includes(term) ||
      item.phone.includes(term) ||
      (item.reason && item.reason.toLowerCase().includes(term))
    );
  });

  const getStatusBadge = (item) => {
    if (hasCompletedAllLabs(item)) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
          Đủ KQ CLS
        </span>
      );
    }
    if (hasPendingLabs(item)) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
          <FlaskConical className="w-3 h-3" />
          Chờ CLS ({item.labCompleted}/{item.labTotal})
        </span>
      );
    }
    switch (item.status) {
      case "IN_PROGRESS":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse" />
            Đang khám
          </span>
        );
      case "CHECKED_IN":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-sky-50 text-sky-800 border border-sky-200">
            Đã check-in
          </span>
        );
      case "WAITING":
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            Chờ khám
          </span>
        );
      case "WAITING_LAB":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            <FlaskConical className="w-3 h-3" />
            Chờ CLS ({item.labCompleted}/{item.labTotal})
          </span>
        );
      case "LAB_READY":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            Đủ KQ CLS
          </span>
        );
      case "COMPLETED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            Hoàn thành
          </span>
        );
      case "NO_SHOW":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            Vắng mặt
          </span>
        );
      case "LEFT_EARLY":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200">
            Tự ý bỏ về
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-4">
      {queueError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <strong>Thông báo lỗi: </strong>
          {queueError}
        </div>
      )}
      {statusNotice && !queueError && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {statusNotice}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-800">
            Hàng Đợi Khám Bệnh
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-600 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-sm flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="font-semibold text-slate-800 outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            className="text-xs bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-sm hover:bg-slate-50 font-semibold text-[#004282]"
          >
            Tải lại
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            key: "ALL",
            label: "Tổng đã check-in",
            val: stats.total,
            cls: "text-slate-800",
          },
          {
            key: "WAITING",
            label: "Chờ khám",
            val: stats.waiting,
            cls: "text-amber-800",
          },
          {
            key: "IN_PROGRESS_INFO",
            label: "Đang khám",
            val: stats.inProgress,
            cls: "text-blue-800",
          },
          {
            key: "LAB_READY",
            label: "Đủ KQ CLS",
            val: stats.labReady,
            cls: "text-emerald-800",
          },
          {
            key: "WAITING_LAB",
            label: "Đang chờ CLS",
            val: stats.waitingLab,
            cls: "text-purple-800",
          },
          {
            key: "COMPLETED",
            label: "Hoàn thành",
            val: stats.completed,
            cls: "text-slate-700",
          },
        ].map((card) => (
          <div
            key={card.key}
            onClick={() =>
              card.key !== "IN_PROGRESS_INFO" && setStatusFilter(card.key)
            }
            className={`p-3 rounded-xl border bg-white transition ${
              card.key !== "IN_PROGRESS_INFO"
                ? "cursor-pointer hover:border-[#004282]"
                : ""
            } ${statusFilter === card.key ? "border-[#004282] bg-blue-50/40 shadow-sm" : "border-slate-200"}`}
          >
            <div className="text-xs text-slate-500">{card.label}</div>
            <div className={`text-xl font-black mt-1 ${card.cls}`}>
              {card.val}
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col md:flex-row items-center justify-between gap-3 shadow-sm">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Tìm tên, mã BN, mã hẹn, STT..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs overflow-x-auto">
          {[
            { id: "ALL", label: `Tất cả (${stats.total})` },
            {
              id: "WAITING",
              label: `Chờ & Đang khám (${stats.waiting + stats.inProgress})`,
            },
            { id: "LAB_READY", label: `Đủ KQ CLS (${stats.labReady})` },
            { id: "WAITING_LAB", label: `Chờ CLS (${stats.waitingLab})` },
            { id: "COMPLETED", label: `Hoàn thành (${stats.completed})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md font-semibold whitespace-nowrap transition ${
                statusFilter === tab.id
                  ? "bg-white text-[#004282] shadow-sm"
                  : "text-slate-600"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 uppercase font-semibold border-b text-[11px]">
              <tr>
                <th className="py-3 px-3 w-16 text-center">STT</th>
                <th className="py-3 px-3 min-w-[220px]">Bệnh nhân</th>
                <th className="py-3 px-3 min-w-[140px]">Giờ hẹn</th>
                <th className="py-3 px-3 min-w-[220px]">Lý do khám</th>
                <th className="py-3 px-3 text-center">Trạng thái</th>
                <th className="py-3 px-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredQueue.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <Users className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                    {queueLoading
                      ? "Đang tải hàng đợi..."
                      : "Chưa có bệnh nhân nào đã check-in trong ngày này."}
                  </td>
                </tr>
              ) : (
                filteredQueue.map((item) => {
                  const isLabReady = hasCompletedAllLabs(item);
                  const isInProgress = item.status === "IN_PROGRESS";
                  const isInactive = [
                    "CANCELLED",
                    "NO_SHOW",
                    "LEFT_EARLY",
                  ].includes(item.rawStatus);

                  return (
                    <tr
                      key={item.appointmentId}
                      className={`hover:bg-blue-50/30 transition-colors ${
                        item.hasCriticalLab
                          ? "bg-rose-50/70"
                          : isInProgress
                            ? "bg-blue-50/50"
                            : isLabReady
                              ? "bg-emerald-50/40"
                              : isInactive
                                ? "opacity-60 bg-slate-50"
                                : ""
                      }`}
                    >
                      <td className="py-3 px-3 text-center">
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-100 font-extrabold text-sm text-[#004282] border border-slate-200">
                          {item.queueNumber}
                        </span>
                        {item.calledCount > 0 && (
                          <div className="text-[10px] text-amber-700 font-semibold mt-0.5">
                            Gọi x{item.calledCount}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                          {item.fullName}
                          <span className="font-normal text-slate-500">
                            ({item.gender}
                            {item.age !== null ? `, ${item.age}t` : ""})
                          </span>
                          {item.isTemporary && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-100 text-amber-800 font-bold">
                              HỒ SƠ TẠM
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                          {item.bookingCode} • BN#{item.patientId} •{" "}
                          {item.phone}
                        </div>
                        {item.allergies && (
                          <div className="text-[11px] text-red-600 font-bold mt-0.5 flex items-center gap-1">
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            <span>Dị ứng: {item.allergies}</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 space-y-1">
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[11px]">
                            {VISIT_TYPE_LABELS[item.visitType] ||
                              item.visitType}
                          </span>
                          {item.priorityLevel === 2 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                              ƯU TIÊN
                            </span>
                          )}
                        </div>
                        {item.timeSlot && (
                          <div className="text-[11px] text-slate-600 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-blue-600" />
                            {item.timeSlot}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 max-w-xs space-y-1">
                        {item.hasCriticalLab && (
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold">
                            <AlertTriangle className="w-3 h-3" /> KẾT QUẢ CLS
                            NGUY KỊCH
                          </div>
                        )}
                        <p
                          className="text-slate-700 line-clamp-2"
                          title={item.reason}
                        >
                          {item.reason}
                        </p>
                      </td>

                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {getStatusBadge(item)}
                      </td>

                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {item.rawStatus === "CHECKED_IN" && (
                            <button
                              type="button"
                              onClick={() => handleCallPatient(item)}
                              disabled={updatingStatusId === item.appointmentId}
                              className="px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 font-semibold inline-flex items-center gap-1"
                              title="Gọi tên bệnh nhân"
                            >
                              <Megaphone className="w-3 h-3" /> Gọi
                            </button>
                          )}

                          {[
                            "CHECKED_IN",
                            "IN_PROGRESS",
                            "WAITING_LAB",
                            "LAB_READY",
                          ].includes(item.rawStatus) && (
                            <button
                              type="button"
                              onClick={() => handleMarkLeftEarly(item)}
                              disabled={updatingStatusId === item.appointmentId}
                              className="px-2 py-1 rounded-lg border border-slate-200 text-slate-500 hover:text-orange-700 hover:border-orange-300"
                              title="Ghi nhận bệnh nhân tự ý bỏ về"
                            >
                              Bỏ về
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleStartExam(item, isLabReady)}
                            disabled={updatingStatusId !== null || isInactive}
                            className={`px-3 py-1 rounded-lg font-semibold shadow-sm transition disabled:opacity-50 ${
                              isLabReady
                                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                                  : isInProgress
                                    ? "bg-blue-600 hover:bg-blue-700 text-white"
                                  : item.rawStatus === "COMPLETED"
                                    ? "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
                                    : "bg-[#004282] hover:bg-[#002f5e] text-white"
                            }`}
                          >
                            {isLabReady
                              ? "Khám kết luận"
                              : isInProgress
                                ? "Tiếp tục"
                              : item.rawStatus === "COMPLETED"
                                ? "Xem lại"
                                : "Khám"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default DoctorQueue;
