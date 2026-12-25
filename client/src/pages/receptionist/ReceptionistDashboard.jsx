import React, { useCallback, useEffect, useState } from "react";
import api from "../../services/api";
import {
  ClipboardList,
  UserPlus,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RefreshCw,
  XCircle,
  Users,
  Stethoscope,
} from "lucide-react";

const todayStr = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};

const STATUS_META = {
  BOOKED: { label: "Chờ check-in", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  PENDING: { label: "Chờ check-in", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  CHECKED_IN: { label: "Đã check-in", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  IN_PROGRESS: { label: "Đang khám", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  WAITING_LAB: { label: "Đang chờ CLS", cls: "bg-purple-50 text-purple-700 border-purple-200" },
  LAB_READY: { label: "Đủ KQ CLS", cls: "bg-teal-50 text-teal-700 border-teal-200" },
  COMPLETED: { label: "Hoàn thành", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  CANCELLED: { label: "Đã hủy", cls: "bg-slate-100 text-slate-500 border-slate-200" },
  NO_SHOW: { label: "Vắng mặt", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  LEFT_EARLY: { label: "Bỏ về", cls: "bg-orange-50 text-orange-700 border-orange-200" },
};

const VISIT_TYPE_LABELS = {
  BOOKED: "Đặt hẹn",
  WALK_IN: "Vãng lai",
  FOLLOW_UP: "Tái khám",
};

const PRIORITY_OPTIONS = [
  { value: 0, label: "Thường (Vãng lai)" },
  { value: 2, label: "Ưu tiên" },
];

export default function ReceptionistDashboard() {
  const [activeTab, setActiveTab] = useState("checkin");
  const [date, setDate] = useState(todayStr);
  const [appointments, setAppointments] = useState([]);
  const [clinics, setClinics] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Walk-in state
  const [patientQuery, setPatientQuery] = useState("");
  const [foundPatients, setFoundPatients] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [showNewPatientForm, setShowNewPatientForm] = useState(false);
  const [newPatient, setNewPatient] = useState({
    full_name: "",
    dob: "",
    gender: "MALE",
    phone: "",
    identity_card: "",
    address: "",
    allergies: "",
    medical_history: "",
    guardian_name: "",
    guardian_phone: "",
    guardian_relation: "",
    is_temporary: false,
  });

  const [walkInForm, setWalkInForm] = useState({
    shiftKey: "",
    priority_level: 0,
    reason: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [aptRes, clinicRes] = await Promise.all([
        api.get("/receptionist/appointments", {
          params: { date, search: search.trim() || undefined, status: statusFilter || undefined },
        }),
        api.get("/receptionist/today-clinics", { params: { date } }),
      ]);
      setAppointments(aptRes.data?.data || []);
      setClinics(clinicRes.data?.data || []);
    } catch (err) {
      setError(err.response?.data?.message || "Không thể tải dữ liệu quầy tiếp đón.");
    } finally {
      setLoading(false);
    }
  }, [date, search, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSearchPatients = async (e) => {
    if (e) e.preventDefault();
    setError("");
    try {
      const res = await api.get("/receptionist/patients/search", {
        params: { q: patientQuery.trim() },
      });
      setFoundPatients(res.data?.data || []);
    } catch (err) {
      setError(err.response?.data?.message || "Lỗi tìm kiếm hồ sơ bệnh nhân.");
    }
  };

  const handleCreatePatient = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      const res = await api.post("/receptionist/patients", newPatient);
      if (res.data?.success && res.data?.data) {
        setSelectedPatient(res.data.data);
        setShowNewPatientForm(false);
        setNotice(res.data.message || "Tạo hồ sơ bệnh nhân thành công.");
        setNewPatient({
          full_name: "",
          dob: "",
          gender: "MALE",
          phone: "",
          identity_card: "",
          address: "",
          allergies: "",
          medical_history: "",
          guardian_name: "",
          guardian_phone: "",
          guardian_relation: "",
          is_temporary: false,
        });
      }
    } catch (err) {
      setError(err.response?.data?.message || "Không thể tạo hồ sơ bệnh nhân.");
    }
  };

  const handleRegisterWalkIn = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!selectedPatient?.patient_id) {
      setError("Vui lòng tìm và chọn hồ sơ bệnh nhân (hoặc tạo hồ sơ mới).");
      return;
    }
    const chosen = clinics.find((c) => `${c.doctor_id}-${c.room_id}` === walkInForm.shiftKey);
    if (!chosen) {
      setError("Vui lòng chọn phòng khám & bác sĩ đang trực.");
      return;
    }

    try {
      const res = await api.post("/receptionist/appointments/walk-in", {
        patient_id: selectedPatient.patient_id,
        doctor_id: chosen.doctor_id,
        room_id: chosen.room_id,
        priority_level: Number(walkInForm.priority_level),
        reason: walkInForm.reason.trim() || "Khám vãng lai",
        appointment_date: date,
      });
      setNotice(res.data?.message || "Đăng ký khám vãng lai thành công.");
      setSelectedPatient(null);
      setWalkInForm({ shiftKey: "", priority_level: 0, reason: "" });
      await loadData();
      setActiveTab("queue");
    } catch (err) {
      setError(err.response?.data?.message || "Không thể đăng ký khám vãng lai.");
    }
  };

  const handleCheckIn = async (apt, forceLate = false, priorityOverride = null) => {
    setError("");
    setNotice("");
    try {
      const res = await api.post(`/receptionist/appointments/${apt.appointment_id}/check-in`, {
        force_late_as_walkin: forceLate,
        ...(priorityOverride !== null ? { priority_level: priorityOverride } : {}),
      });
      setNotice(res.data?.message || "Check-in thành công — đã đẩy vào hàng đợi bác sĩ.");
      await loadData();
    } catch (err) {
      if (err.response?.data?.code === "LATE_CHECKIN_CONFIRM_WALKIN") {
        const ok = window.confirm(
          `${err.response.data.message}\n\nBấm OK để chuyển sang luồng vãng lai và cấp số thứ tự ngay.`,
        );
        if (ok) {
          await handleCheckIn(apt, true, priorityOverride);
        }
        return;
      }
      setError(err.response?.data?.message || "Check-in thất bại.");
    }
  };

  const handleMarkNoShow = async (apt) => {
    if (!window.confirm(`Đánh dấu vắng mặt (No-show) cho ${apt.patient_name}?`)) return;
    setError("");
    setNotice("");
    try {
      const res = await api.patch(`/receptionist/appointments/${apt.appointment_id}/no-show`, {});
      setNotice(res.data?.message || "Đã đánh dấu vắng mặt.");
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || "Không thể đánh dấu vắng mặt.");
    }
  };

  const handleCancelDesk = async (apt) => {
    const reason = window.prompt("Nhập lý do hủy lịch tại quầy:", "Bệnh nhân yêu cầu hủy");
    if (reason === null) return;
    setError("");
    setNotice("");
    try {
      const res = await api.patch(`/receptionist/appointments/${apt.appointment_id}/cancel`, { reason });
      setNotice(res.data?.message || "Đã hủy lịch hẹn.");
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || "Không thể hủy lịch hẹn.");
    }
  };

  const bookedPending = appointments.filter((a) => ["BOOKED", "PENDING"].includes(a.status));
  const stats = {
    total: appointments.length,
    waitingCheckin: bookedPending.length,
    checkedIn: appointments.filter((a) => a.status === "CHECKED_IN").length,
    inExam: appointments.filter((a) => ["IN_PROGRESS", "WAITING_LAB", "LAB_READY"].includes(a.status)).length,
    completed: appointments.filter((a) => a.status === "COMPLETED").length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-[#004282]" />
            Quầy Tiếp Đón & Điều Phối Khám Bệnh
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Check-in lịch hẹn trước (Luồng A) và tiếp nhận bệnh nhân vãng lai / đối tượng ưu tiên (Luồng B). Lượt khám chỉ vào hàng đợi bác sĩ sau khi check-in.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
          />
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Làm mới
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: "Tổng lượt trong ngày", val: stats.total, color: "text-slate-900" },
          { label: "Hẹn trước chờ Check-in", val: stats.waitingCheckin, color: "text-amber-600" },
          { label: "Đã cấp STT chờ khám", val: stats.checkedIn, color: "text-blue-600" },
          { label: "Đang khám / CLS", val: stats.inExam, color: "text-indigo-600" },
          { label: "Hoàn thành", val: stats.completed, color: "text-emerald-600" },
        ].map((item) => (
          <div key={item.label} className="bg-white p-4 rounded-xl border border-slate-200">
            <div className="text-xs text-slate-500">{item.label}</div>
            <div className={`text-2xl font-bold mt-1 ${item.color}`}>{item.val}</div>
          </div>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-700 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {[
          { id: "checkin", label: `Check-in lịch hẹn (${stats.waitingCheckin})`, icon: Clock },
          { id: "walkin", label: "Đăng ký Vãng lai / Ưu tiên", icon: UserPlus },
          { id: "queue", label: `Hàng đợi tổng quan (${stats.total})`, icon: Users },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition ${active
                  ? "bg-[#004282] text-white shadow-sm"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CHECK-IN LỊCH HẸN TRƯỚC */}
      {activeTab === "checkin" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Quét/nhập mã hẹn (APT-...), họ tên, CCCD, SĐT..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-600 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Mã hẹn / Giờ</th>
                  <th className="px-3 py-2.5">Bệnh nhân</th>
                  <th className="px-3 py-2.5">Khoa / Phòng / Bác sĩ</th>
                  <th className="px-3 py-2.5">Loại</th>
                  <th className="px-3 py-2.5">Lý do</th>
                  <th className="px-3 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookedPending.map((apt) => (
                  <tr key={apt.appointment_id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-3">
                      <div className="font-bold text-[#004282]">{apt.booking_code || `#${apt.appointment_id}`}</div>
                      <div className="text-xs text-slate-500">{apt.appointment_time || "—"}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-900">{apt.patient_name}</div>
                      <div className="text-xs text-slate-500">
                        {apt.patient_dob || "—"} · CCCD: {apt.identity_card || "Chưa có"} · {apt.patient_phone || "—"}
                      </div>
                      {apt.allergies && (
                        <div className="text-xs text-red-600 font-medium mt-0.5">Dị ứng: {apt.allergies}</div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-800">{apt.department_name}</div>
                      <div className="text-xs text-slate-500">
                        {apt.room_number} ({apt.room_name}) · {apt.doctor_name}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-blue-50 text-blue-700">
                        {VISIT_TYPE_LABELS[apt.visit_type] || apt.visit_type}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 max-w-[200px] truncate">
                      {apt.reason || "—"}
                    </td>
                    <td className="px-3 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleCheckIn(apt, false, null)}
                        className="px-3 py-1.5 rounded-lg bg-[#004282] text-white text-xs font-semibold hover:bg-blue-900"
                      >
                        Check-in & Cấp STT
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCheckIn(apt, false, 2)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold hover:bg-amber-100"
                        title="Check-in diện ưu tiên (cao tuổi/thai phụ/trẻ nhỏ/khuyết tật)"
                      >
                        Ưu tiên
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMarkNoShow(apt)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100"
                      >
                        Vắng mặt
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelDesk(apt)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold hover:bg-slate-200"
                      >
                        Hủy
                      </button>
                    </td>
                  </tr>
                ))}
                {!bookedPending.length && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      Không có lịch hẹn chờ check-in trong ngày {date}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ĐĂNG KÝ VÃNG LAI / ƯU TIÊN */}
      {activeTab === "walkin" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">1. Xác minh / Tạo hồ sơ bệnh nhân (BR1)</h2>
              <button
                type="button"
                onClick={() => setShowNewPatientForm((v) => !v)}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-50 text-[#004282] hover:bg-blue-100"
              >
                {showNewPatientForm ? "Đóng form tạo mới" : "+ Tạo hồ sơ mới"}
              </button>
            </div>

            {!showNewPatientForm ? (
              <>
                <form onSubmit={handleSearchPatients} className="flex gap-2">
                  <input
                    type="text"
                    value={patientQuery}
                    onChange={(e) => setPatientQuery(e.target.value)}
                    placeholder="Tìm theo CCCD, SĐT, họ tên hoặc mã BN..."
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                  <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#004282] text-white">
                    Tìm hồ sơ
                  </button>
                </form>

                {selectedPatient && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm">
                    <div className="font-bold text-emerald-900">
                      Đã chọn: {selectedPatient.full_name} (Mã BN #{selectedPatient.patient_id})
                      {selectedPatient.is_temporary ? " [HỒ SƠ TẠM]" : ""}
                    </div>
                    <div className="text-xs text-emerald-800 mt-1">
                      NS: {selectedPatient.dob} · SĐT: {selectedPatient.phone || "—"} · CCCD: {selectedPatient.identity_card || "—"}
                    </div>
                    {selectedPatient.allergies && (
                      <div className="text-xs text-red-700 font-semibold mt-1">
                        Dị ứng: {selectedPatient.allergies}
                      </div>
                    )}
                  </div>
                )}

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {foundPatients.map((p) => (
                    <button
                      type="button"
                      key={p.patient_id}
                      onClick={() => setSelectedPatient(p)}
                      className={`w-full text-left p-3 hover:bg-blue-50/60 transition ${selectedPatient?.patient_id === p.patient_id ? "bg-blue-50" : ""
                        }`}
                    >
                      <div className="font-semibold text-sm text-slate-900">
                        {p.full_name} <span className="text-xs text-slate-500">(#{p.patient_id})</span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {p.dob} · {p.gender} · CCCD: {p.identity_card || "—"} · SĐT: {p.phone || "—"}
                      </div>
                    </button>
                  ))}
                  {!foundPatients.length && (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Nhập thông tin và bấm "Tìm hồ sơ" để tránh tạo trùng bệnh nhân.
                    </div>
                  )}
                </div>
              </>
            ) : (
              <form onSubmit={handleCreatePatient} className="space-y-3 text-sm">
                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newPatient.is_temporary}
                    onChange={(e) => setNewPatient({ ...newPatient, is_temporary: e.target.checked })}
                  />
                  Hồ sơ tạm (bệnh nhân không mang giấy tờ — bổ sung định danh sau)
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required={!newPatient.is_temporary}
                    placeholder="Họ và tên *"
                    value={newPatient.full_name}
                    onChange={(e) => setNewPatient({ ...newPatient, full_name: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <input
                    type="date"
                    required={!newPatient.is_temporary}
                    value={newPatient.dob}
                    onChange={(e) => setNewPatient({ ...newPatient, dob: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <select
                    value={newPatient.gender}
                    onChange={(e) => setNewPatient({ ...newPatient, gender: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="MALE">Nam</option>
                    <option value="FEMALE">Nữ</option>
                    <option value="OTHER">Khác</option>
                  </select>
                  <input
                    placeholder="Số điện thoại"
                    value={newPatient.phone}
                    onChange={(e) => setNewPatient({ ...newPatient, phone: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <input
                    placeholder="Số CCCD / VNeID"
                    value={newPatient.identity_card}
                    onChange={(e) => setNewPatient({ ...newPatient, identity_card: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <input
                    placeholder="Địa chỉ"
                    value={newPatient.address}
                    onChange={(e) => setNewPatient({ ...newPatient, address: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <input
                    placeholder="Tiền sử dị ứng (nếu có)"
                    value={newPatient.allergies}
                    onChange={(e) => setNewPatient({ ...newPatient, allergies: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg sm:col-span-2"
                  />
                  <input
                    placeholder="Người giám hộ (trẻ em / người cao tuổi)"
                    value={newPatient.guardian_name}
                    onChange={(e) => setNewPatient({ ...newPatient, guardian_name: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <input
                    placeholder="SĐT người giám hộ"
                    value={newPatient.guardian_phone}
                    onChange={(e) => setNewPatient({ ...newPatient, guardian_phone: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-[#004282] text-white font-semibold hover:bg-blue-900">
                  Lưu hồ sơ bệnh nhân
                </button>
              </form>
            )}
          </div>

          <form onSubmit={handleRegisterWalkIn} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Stethoscope className="w-5 h-5 text-[#004282]" />
              2. Chọn phòng khám, mức ưu tiên & Cấp STT
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phòng khám & Bác sĩ đang trực ({date}) *
              </label>
              <select
                required
                value={walkInForm.shiftKey}
                onChange={(e) => setWalkInForm({ ...walkInForm, shiftKey: e.target.value })}
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
              >
                <option value="">-- Chọn phòng khám --</option>
                {clinics.map((c) => (
                  <option
                    key={`${c.staff_shift_id}`}
                    value={`${c.doctor_id}-${c.room_id}`}
                    disabled={c.is_full && Number(walkInForm.priority_level) < 2}
                  >
                    [{c.department_name}] {c.room_number} - {c.room_name} · BS {c.doctor_name} ({c.shift_name} {c.start_time}-{c.end_time}) — {c.current_patients}/{c.max_patients} BN {c.is_full ? "(HẾT SỐ)" : ""}
                  </option>
                ))}
              </select>
              {!clinics.length && (
                <p className="text-xs text-amber-600 mt-1">
                  Chưa có ca trực bác sĩ nào trong ngày {date}. Quản trị viên (Admin) cần phân ca trước.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mức độ ưu tiên (Ưu tiên &gt; Đủ KQ CLS &gt; Giờ hẹn &gt; Giờ đến)
              </label>
              <select
                value={walkInForm.priority_level}
                onChange={(e) => setWalkInForm({ ...walkInForm, priority_level: Number(e.target.value) })}
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lý do khám / Triệu chứng sơ bộ *
              </label>
              <textarea
                rows={3}
                required
                value={walkInForm.reason}
                onChange={(e) => setWalkInForm({ ...walkInForm, reason: e.target.value })}
                placeholder="Ví dụ: Sốt cao 2 ngày, ho khan, đau họng..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl font-bold text-sm text-white shadow-sm bg-[#004282] hover:bg-blue-900 flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" /> Đăng ký & Cấp số thứ tự
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: HÀNG ĐỢI TỔNG QUAN */}
      {activeTab === "queue" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên, mã hẹn, CCCD..."
              className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-slate-300 rounded-xl"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
            >
              <option value="">Tất cả trạng thái</option>
              {Object.entries(STATUS_META).map(([k, v]) =>
                k === "PENDING" ? null : (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ),
              )}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-600 uppercase">
                <tr>
                  <th className="px-3 py-2.5">STT</th>
                  <th className="px-3 py-2.5">Mã / Luồng</th>
                  <th className="px-3 py-2.5">Bệnh nhân</th>
                  <th className="px-3 py-2.5">Phòng / Bác sĩ</th>
                  <th className="px-3 py-2.5">Trạng thái</th>
                  <th className="px-3 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {appointments.map((apt) => {
                  const st = STATUS_META[apt.status] || { label: apt.status, cls: "bg-slate-100" };
                  return (
                    <tr key={apt.appointment_id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-3 font-bold text-slate-800">
                        {apt.queue_number ? `#${String(apt.queue_number).padStart(2, "0")}` : "—"}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-[#004282]">{apt.booking_code}</div>
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                            {VISIT_TYPE_LABELS[apt.visit_type] || apt.visit_type}
                          </span>
                          {Number(apt.priority_level) === 2 && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                              ƯU TIÊN
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-900">{apt.patient_name}</div>
                        <div className="text-xs text-slate-500">
                          {apt.appointment_time || "—"} · {apt.patient_phone || "—"}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium">{apt.room_number} · {apt.department_name}</div>
                        <div className="text-xs text-slate-500">{apt.doctor_name}</div>
                      </td>
                      <td className="px-3 py-3">
                        <span className={`px-2.5 py-1 text-xs font-semibold rounded-full border ${st.cls}`}>
                          {st.label}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {["BOOKED", "PENDING", "NO_SHOW"].includes(apt.status) && (
                          <button
                            type="button"
                            onClick={() => handleCheckIn(apt, false, null)}
                            className="px-2.5 py-1 rounded-lg bg-[#004282] text-white text-xs font-semibold mr-1"
                          >
                            Check-in
                          </button>
                        )}
                        {["BOOKED", "PENDING", "CHECKED_IN"].includes(apt.status) && (
                          <button
                            type="button"
                            onClick={() => handleCancelDesk(apt)}
                            className="px-2 py-1 rounded-lg text-slate-500 hover:bg-slate-100 text-xs"
                            title="Hủy lượt"
                          >
                            <XCircle className="w-4 h-4 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!appointments.length && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      Không có lượt khám nào phù hợp bộ lọc.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
