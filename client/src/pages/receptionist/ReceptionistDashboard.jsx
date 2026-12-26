import React, { useCallback, useEffect, useState } from "react";
import api from "../../services/api";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Search,
  Stethoscope,
  UserPlus,
} from "lucide-react";

const EMPTY_PATIENT = {
  full_name: "",
  dob: "",
  gender: "MALE",
  address: "",
  identity_card: "",
  phone: "",
};

export default function ReceptionistDashboard() {
  const [options, setOptions] = useState({
    departments: [],
    doctors: [],
    rooms: [],
  });
  const [query, setQuery] = useState("");
  const [patients, setPatients] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newPatient, setNewPatient] = useState(EMPTY_PATIENT);
  const [departmentId, setDepartmentId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [reason, setReason] = useState("");
  const [queueResult, setQueueResult] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const loadOptions = useCallback(async () => {
    try {
      const response = await api.get("/reception/options");
      setOptions(
        response.data?.data || {
          departments: [],
          doctors: [],
          rooms: [],
        },
      );
    } catch (err) {
      setError(
        err.response?.data?.message || "Không thể tải danh mục khoa và bác sĩ.",
      );
    }
  }, []);

  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  const handleSearch = async (event) => {
    event.preventDefault();
    const keyword = query.trim();
    if (!keyword) {
      setError("Nhập CCCD hoặc họ tên để tra cứu.");
      return;
    }
    setError("");
    setNotice("");
    setPatients([]);
    setSelectedPatient(null);
    try {
      const response = await api.get("/reception/patients/search", {
        params: { q: keyword, _: Date.now() },
      });
      setPatients(response.data?.data || []);
      if (!response.data?.data?.length) {
        setNotice("Không tìm thấy hồ sơ. Có thể tạo hồ sơ bệnh nhân mới.");
      }
    } catch (err) {
      setError(err.response?.data?.message || "Không thể tra cứu bệnh nhân.");
    }
  };

  const handleCreatePatient = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const response = await api.post("/reception/patients", newPatient);
      setSelectedPatient(response.data?.data);
      setShowCreate(false);
      setNewPatient(EMPTY_PATIENT);
      setNotice(response.data?.message || "Tạo hồ sơ bệnh nhân thành công.");
    } catch (err) {
      setError(err.response?.data?.message || "Không thể tạo hồ sơ bệnh nhân.");
    } finally {
      setLoading(false);
    }
  };

  const handleDepartmentChange = (value) => {
    setDepartmentId(value);
    setDoctorId("");
    setRoomId("");
  };

  const handleDoctorChange = (value) => {
    setDoctorId(value);
    const firstRoom = options.rooms.find(
      (room) => String(room.department_id) === departmentId,
    );
    setRoomId(firstRoom ? String(firstRoom.room_id) : "");
  };

  const handleWalkIn = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setQueueResult(null);

    if (!selectedPatient?.patient_id) {
      setError("Hãy tra cứu hoặc tạo hồ sơ bệnh nhân trước.");
      return;
    }
    if (!departmentId || !doctorId || !roomId) {
      setError("Hãy chọn khoa, bác sĩ và phòng khám.");
      return;
    }

    setLoading(true);
    try {
      const response = await api.post("/reception/walk-in", {
        patient_id: selectedPatient.patient_id,
        department_id: Number(departmentId),
        doctor_id: Number(doctorId),
        room_id: Number(roomId),
        reason: reason.trim(),
      });
      setQueueResult(response.data?.data);
      setNotice(response.data?.message || "Đã cấp số thứ tự khám.");
    } catch (err) {
      setError(err.response?.data?.message || "Không thể tạo lượt khám.");
    } finally {
      setLoading(false);
    }
  };

  const doctors = options.doctors.filter(
    (doctor) => String(doctor.department_id) === departmentId,
  );
  const rooms = options.rooms.filter(
    (room) => String(room.department_id) === departmentId,
  );

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <ClipboardList className="w-6 h-6 text-[#004282]" />
          Tiếp nhận bệnh nhân vãng lai
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Tra cứu/tạo hồ sơ bệnh nhân và đặt lịch
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-700 flex gap-2">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-slate-900">1. Tra cứu / tạo hồ sơ</h2>
            <button
              type="button"
              onClick={() => setShowCreate((value) => !value)}
              className="text-sm font-semibold text-[#004282]"
            >
              {showCreate ? "Đóng" : "+ Tạo hồ sơ mới"}
            </button>
          </div>

          {!showCreate ? (
            <>
              <form onSubmit={handleSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="CCCD hoặc Họ tên"
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#004282] text-white font-semibold"
                >
                  Tìm
                </button>
              </form>

              <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl divide-y">
                {patients.map((patient) => (
                  <button
                    type="button"
                    key={patient.patient_id}
                    onClick={() => setSelectedPatient(patient)}
                    className={`w-full p-3 text-left hover:bg-blue-50 ${
                      selectedPatient?.patient_id === patient.patient_id
                        ? "bg-blue-100 border-l-4 border-blue-600"
                        : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="font-semibold">
                        {patient.full_name} · #{patient.patient_id}
                      </div>
                      {selectedPatient?.patient_id === patient.patient_id && (
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-blue-600 text-white text-xs font-semibold">
                          Đã chọn
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      {patient.dob} · CCCD: {patient.identity_card || "—"} ·
                      SĐT: {patient.phone || "—"}
                    </div>
                  </button>
                ))}
                {!patients.length && (
                  <p className="p-5 text-sm text-slate-500 text-center">
                    Nhập CCCD hoặc Họ tên để tra cứu.
                  </p>
                )}
              </div>
            </>
          ) : (
            <form onSubmit={handleCreatePatient} className="space-y-3">
              <input
                required
                value={newPatient.full_name}
                onChange={(event) =>
                  setNewPatient({
                    ...newPatient,
                    full_name: event.target.value,
                  })
                }
                placeholder="Họ và tên *"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="date"
                  value={newPatient.dob}
                  onChange={(event) =>
                    setNewPatient({ ...newPatient, dob: event.target.value })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-xl"
                />
                <select
                  value={newPatient.gender}
                  onChange={(event) =>
                    setNewPatient({ ...newPatient, gender: event.target.value })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-xl"
                >
                  <option value="MALE">Nam</option>
                  <option value="FEMALE">Nữ</option>
                  <option value="OTHER">Khác</option>
                </select>
              </div>
              <input
                required
                inputMode="numeric"
                pattern="[0-9]{12}"
                minLength={12}
                maxLength={12}
                title="CCCD phải gồm đúng 12 chữ số"
                value={newPatient.identity_card}
                required
                onChange={(event) =>
                  setNewPatient({
                    ...newPatient,
                    identity_card: event.target.value,
                  })
                }
                placeholder="CCCD (12 chữ số)"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
              <input
                value={newPatient.phone}
                onChange={(event) =>
                  setNewPatient({ ...newPatient, phone: event.target.value })
                }
                placeholder="Số điện thoại"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
              <input
                value={newPatient.address}
                required
                onChange={(event) =>
                  setNewPatient({ ...newPatient, address: event.target.value })
                }
                placeholder="Địa chỉ"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-[#004282] text-white font-semibold"
              >
                <UserPlus className="w-4 h-4 inline mr-2" />
                Lưu hồ sơ
              </button>
            </form>
          )}
        </section>

        <form
          onSubmit={handleWalkIn}
          className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4"
        >
          <h2 className="font-bold text-slate-900 flex gap-2 items-center">
            <Stethoscope className="w-5 h-5 text-[#004282]" />
            2. Đặt lịch
          </h2>

          <label className="block text-sm">
            <span className="font-semibold text-slate-700">Khoa *</span>
            <select
              required
              value={departmentId}
              onChange={(event) => handleDepartmentChange(event.target.value)}
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
            >
              <option value="">-- Chọn khoa --</option>
              {options.departments.map((department) => (
                <option
                  key={department.department_id}
                  value={department.department_id}
                >
                  {department.department_name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-semibold text-slate-700">Bác sĩ *</span>
            <select
              required
              value={doctorId}
              onChange={(event) => handleDoctorChange(event.target.value)}
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
            >
              <option value="">-- Chọn bác sĩ --</option>
              {doctors.map((doctor) => (
                <option key={doctor.doctor_id} value={doctor.doctor_id}>
                  {doctor.doctor_name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-semibold text-slate-700">Phòng khám *</span>
            <select
              required
              value={roomId}
              onChange={(event) => setRoomId(event.target.value)}
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
            >
              <option value="">-- Chọn phòng --</option>
              {rooms.map((room) => (
                <option key={room.room_id} value={room.room_id}>
                  {room.room_number} - {room.room_name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-semibold text-slate-700">
              Lý do khám / triệu chứng *
            </span>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-[#004282] text-white font-bold"
          >
            Cấp số thứ tự & đưa vào hàng đợi
          </button>

          {queueResult && (
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200">
              <div className="text-sm text-blue-800">Số thứ tự khám</div>
              <div className="text-3xl font-bold text-[#004282]">
                #{String(queueResult.queue_number).padStart(2, "0")}
              </div>
              <div className="text-sm text-slate-700 mt-1">
                {queueResult.patient_name} · {queueResult.doctor_name}
              </div>
              {queueResult.appointment_time && (
                <div className="text-xs text-slate-600 mt-1">
                  Khung giờ gần nhất: {String(queueResult.appointment_time).slice(0, 5)}
                </div>
              )}
              <div className="text-xs text-slate-500">
                Trạng thái: {queueResult.status}
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
