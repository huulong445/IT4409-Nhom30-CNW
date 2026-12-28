import { localDate, isPastSlot, hasOpenSlot, sessionLabel, getDateChoices } from "./bookingTime";
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Info,
  MapPin,
  RefreshCw,
  Search,
  Stethoscope,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import api from "../../services/api";

const MAX_REASON_LENGTH = 500;
const initialPatientForm = {
  full_name: "",
  dob: "",
  gender: "OTHER",
  address: "",
  identity_card: "",
  phone: "",
};

const bookingMethods = [
  {
    id: "specialty",
    label: "Theo chuyên khoa",
    description: "Chọn khoa phù hợp với nhu cầu khám.",
    icon: Stethoscope,
  },
  {
    id: "doctor",
    label: "Theo bác sĩ",
    description: "Chọn bác sĩ mà bạn muốn đặt khám.",
    icon: UserRound,
  },
  {
    id: "room",
    label: "Theo phòng khám",
    description: "Chọn phòng khám và xem các ca còn trống.",
    icon: Building2,
  },
];

const steps = [
  "Thông tin bệnh nhân",
  "Phương thức / Chuyên khoa",
  "Chọn ngày & giờ khám",
  "Triệu chứng & Xác nhận",
];

const formatDate = (value, options = {}) => {
  if (!value) return "Chưa chọn";
  return new Date(`${value}T12:00:00`).toLocaleDateString("vi-VN", options);
};

const formatTime = (value) => (value ? String(value).slice(0, 5) : "—");

const getRoomLocation = (room) => {
  const location = [room.building_name];
  if (room.floor_number) location.push(`Tầng ${room.floor_number}`);
  if (room.room_number) location.push(`Phòng ${room.room_number}`);
  return location.filter(Boolean).join(" · ");
};

const getOptionSearchText = (method, option) => {
  if (method === "specialty") {
    return `${option.department_name} ${option.description || ""}`;
  }
  if (method === "doctor") {
    return `${option.doctor_name} ${option.title || ""} ${option.department_name}`;
  }
  return `${option.room_name} ${option.room_number} ${option.building_name} ${option.department_name}`;
};

const getPatientAge = (dob) => {
  if (!dob) return null;
  const birthDate = new Date(`${String(dob).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  if (
    today.getMonth() < birthDate.getMonth() ||
    (today.getMonth() === birthDate.getMonth() &&
      today.getDate() < birthDate.getDate())
  ) {
    age--;
  }
  return age;
};

export default function PatientBooking({ mode = "patient" }) {
  const { user } = useAuth();
  const isWalkIn = mode === "walkin";
  const isPatientUser = Boolean(
    user && String(user.role).toUpperCase() === "PATIENT",
  );
  const isReceptionistUser = Boolean(
    user && String(user.role).toUpperCase() === "RECEPTIONIST",
  );
  const canLoadBooking = isWalkIn ? isReceptionistUser : isPatientUser;
  const [step, setStep] = useState(1);
  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [patientForm, setPatientForm] = useState(initialPatientForm);
  const [showPatientForm, setShowPatientForm] = useState(false);
  const [options, setOptions] = useState({
    departments: [],
    doctors: [],
    rooms: [],
  });
  const [method, setMethod] = useState("");
  const [selectedOptionId, setSelectedOptionId] = useState("");
  const [search, setSearch] = useState("");
  const [appointmentDate, setAppointmentDate] = useState(localDate());
  const [availability, setAvailability] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [patientReason, setPatientReason] = useState("");
  const [loadingPatients, setLoadingPatients] = useState(true);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [loadingAvailability, setLoadingAvailability] = useState(false);
  const [savingPatient, setSavingPatient] = useState(false);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [walkInSearch, setWalkInSearch] = useState("");
  const [searchingPatients, setSearchingPatients] = useState(false);

  const selectedPatient = useMemo(
    () =>
      patients.find(
        (patient) => String(patient.patient_id) === selectedPatientId,
      ) || null,
    [patients, selectedPatientId],
  );

  const optionList = useMemo(() => {
    if (method === "specialty") return options.departments;
    if (method === "doctor") return options.doctors;
    if (method === "room") return options.rooms;
    return [];
  }, [method, options]);

  const selectedOption = useMemo(
    () =>
      optionList.find((option) => {
        const optionId =
          method === "specialty"
            ? option.department_id
            : method === "doctor"
              ? option.doctor_id
              : option.room_id;
        return String(optionId) === selectedOptionId;
      }) || null,
    [method, optionList, selectedOptionId],
  );

  const filteredOptions = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("vi");
    if (!query) return optionList;
    return optionList.filter((option) =>
      getOptionSearchText(method, option)
        .toLocaleLowerCase("vi")
        .includes(query),
    );
  }, [method, optionList, search]);

  const [now, setNow] = useState(() => new Date());
  const [findNext, setFindNext] = useState(false);
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const today = localDate(now);
  const dateChoices = useMemo(() => getDateChoices(today), [today]);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = setInterval(tick, 10000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", tick);
    };
  }, []);

  useEffect(() => {
    if (booking || success) return;
    if (appointmentDate < today || (selectedSlot && isPastSlot(appointmentDate, selectedSlot.time, now))) {
      if (appointmentDate < today) setAppointmentDate(today);
      setSelectedSlot(null);
      if (step === 4) setStep(3);
      if (step >= 3) setError("Khung giờ đã qua. Vui lòng chọn lại giờ khám.");
    }
  }, [appointmentDate, today, selectedSlot, now, step, booking, success]);

  const groupedAvailability = useMemo(() => {
    const groups = new Map();
    for (const shift of availability) {
      const key = `${shift.room_id}:${shift.doctor_id}`;
      if (!groups.has(key)) {
        groups.set(key, {
          doctor_id: shift.doctor_id,
          doctor_name: shift.doctor_name,
          doctor_title: shift.doctor_title,
          consultation_fee: shift.consultation_fee,
          department_name: shift.department_name,
          room_id: shift.room_id,
          room_name: shift.room_name,
          room_number: shift.room_number,
          building_name: shift.building_name,
          shifts: [],
        });
      }
      groups.get(key).shifts.push(shift);
    }
    return Array.from(groups.values());
  }, [availability]);

  const selectedMethod = bookingMethods.find((item) => item.id === method);
  const selectedCount = [
    Boolean(selectedPatient),
    Boolean(selectedMethod && selectedOption),
    Boolean(selectedSlot),
    Boolean(patientReason.trim()),
  ].filter(Boolean).length;

  useEffect(() => {
    if (isWalkIn) {
      setLoadingPatients(false);
      return undefined;
    }
    if (!isPatientUser) return undefined;
    let cancelled = false;
    const loadPatients = async () => {
      try {
        const response = await api.get("/patients");
        if (!response.data?.success || !Array.isArray(response.data.data)) {
          throw new Error(
            response.data?.message || "Phản hồi danh sách hồ sơ không hợp lệ",
          );
        }
        if (cancelled) return;
        setPatients(response.data.data);
        setSelectedPatientId((current) =>
          response.data.data.some(
            (patient) => String(patient.patient_id) === current,
          )
            ? current
            : String(response.data.data[0]?.patient_id || ""),
        );
      } catch (requestError) {
        if (!cancelled) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              "Không thể tải hồ sơ bệnh nhân",
          );
        }
      } finally {
        if (!cancelled) setLoadingPatients(false);
      }
    };
    loadPatients();
    return () => {
      cancelled = true;
    };
  }, [isPatientUser, isWalkIn]);

  useEffect(() => {
    if (!canLoadBooking) return undefined;
    let cancelled = false;
    const loadOptions = async () => {
      try {
        const response = await api.get(
          isWalkIn ? "/reception/options" : "/patients/booking-options",
        );
        const data = response.data?.data;
        if (
          !response.data?.success ||
          !Array.isArray(data?.departments) ||
          !Array.isArray(data?.doctors) ||
          !Array.isArray(data?.rooms)
        ) {
          throw new Error(
            response.data?.message || "Phản hồi danh mục đặt lịch không hợp lệ",
          );
        }
        if (!cancelled) setOptions(data);
      } catch (requestError) {
        if (!cancelled) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              "Không thể tải danh mục khoa, bác sĩ và phòng khám",
          );
        }
      } finally {
        if (!cancelled) setLoadingOptions(false);
      }
    };
    loadOptions();
    return () => {
      cancelled = true;
    };
  }, [canLoadBooking, isWalkIn]);

  useEffect(() => {
    if (step !== 3) setFindNext(false);
    if (step !== 3 || !canLoadBooking || !method || !selectedOption) {
      return undefined;
    }
    let cancelled = false;
    const params = { date: appointmentDate };
    if (method === "specialty") {
      params.department_id = selectedOption.department_id;
    } else if (method === "doctor") {
      params.doctor_id = selectedOption.doctor_id;
    } else {
      params.room_id = selectedOption.room_id;
    }

    const loadAvailability = async () => {
      setLoadingAvailability(true);
      setNotice("");
      try {
        const dates = findNext ? dateChoices.filter(d => d > appointmentDate) : [appointmentDate];
        for (const date of dates) {
          const response = await api.get("/patients/availability", {
            params: { ...params, date },
          });
          if (cancelled) return;
          const shifts = response.data?.data;
          if (!response.data?.success || !Array.isArray(shifts)) {
            throw new Error("Phản hồi lịch trống không hợp lệ");
          }
          if (!findNext) {
            setAvailability(shifts);
            return;
          }
          if (hasOpenSlot(shifts, date)) {
            setSelectedSlot(null);
            setAvailability([]);
            setAppointmentDate(date);
            setFindNext(false);
            return;
          }
        }
        setNotice("Không còn giờ trống trong các ngày tiếp theo đang hiển thị.");
      } catch (requestError) {
        if (!cancelled) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              "Không thể tải lịch khám còn trống",
          );
        }
      } finally {
        if (!cancelled) setLoadingAvailability(false);
      }
    };
    loadAvailability();
    return () => {
      cancelled = true;
    };
  }, [appointmentDate, canLoadBooking, method, selectedOption, step, dateChoices, findNext, retry]);

  const searchWalkInPatients = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSearchingPatients(true);
    try {
      const response = await api.get("/reception/patients/search", {
        params: { q: walkInSearch.trim() },
      });
      if (!response.data?.success || !Array.isArray(response.data.data)) {
        throw new Error(
          response.data?.message || "Phản hồi tra cứu bệnh nhân không hợp lệ",
        );
      }
      setPatients(response.data.data);
      setSelectedPatientId("");
      if (!response.data.data.length) {
        setError(
          "Không tìm thấy hồ sơ phù hợp. Bạn có thể tạo hồ sơ bệnh nhân vãng lai mới.",
        );
      }
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          "Không thể tra cứu bệnh nhân",
      );
    } finally {
      setSearchingPatients(false);
    }
  };

  const createPatient = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSavingPatient(true);
    try {
      const payload = isWalkIn
        ? patientForm
        : {
            full_name: patientForm.full_name,
            dob: patientForm.dob,
            gender: patientForm.gender,
            address: patientForm.address,
            identity_card: patientForm.identity_card,
          };
      const response = await api.post(
        isWalkIn ? "/reception/patients" : "/patients",
        payload,
      );
      if (!response.data?.success || !response.data?.data?.patient_id) {
        throw new Error(
          response.data?.message || "Không tạo được hồ sơ bệnh nhân",
        );
      }
      const newPatient = response.data.data;
      setPatients((current) => [newPatient, ...current]);
      setSelectedPatientId(String(newPatient.patient_id));
      setPatientForm(initialPatientForm);
      setShowPatientForm(false);
      setSuccess(
        `Đã tạo hồ sơ ${newPatient.full_name}. Hồ sơ mới đã được chọn.`,
      );
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          "Không thể tạo hồ sơ bệnh nhân",
      );
    } finally {
      setSavingPatient(false);
    }
  };

  const createAppointment = async () => {
    if (selectedSlot && isPastSlot(appointmentDate, selectedSlot.time)) {
      setSelectedSlot(null);
      setStep(3);
      setError("Khung giờ đã qua. Vui lòng chọn lại giờ khám.");
      return;
    }
    setError("");
    setSuccess("");
    if (
      !selectedPatient ||
      !selectedSlot ||
      !selectedOption ||
      !patientReason.trim()
    ) {
      setError(
        "Vui lòng kiểm tra người khám, phương thức, giờ khám và lý do khám.",
      );
      return;
    }
    if (patientReason.trim().length > MAX_REASON_LENGTH) {
      setError(`Lý do khám không được vượt quá ${MAX_REASON_LENGTH} ký tự.`);
      return;
    }

    setBooking(true);
    try {
      const response = await api.post(
        isWalkIn ? "/reception/walk-in" : "/patients/appointments",
        isWalkIn
          ? {
              patient_id: selectedPatient.patient_id,
              department_id: selectedOption.department_id,
              doctor_id: selectedSlot.doctor_id,
              room_id: selectedSlot.room_id,
              appointment_date: appointmentDate,
              appointment_time: selectedSlot.time,
              reason: patientReason.trim(),
            }
          : {
              patient_id: selectedPatient.patient_id,
              doctor_id: selectedSlot.doctor_id,
              room_id: selectedSlot.room_id,
              appointment_date: appointmentDate,
              appointment_time: selectedSlot.time,
              patient_reason: patientReason.trim(),
            },
      );
      if (!response.data?.success || !response.data?.data?.appointment_id) {
        throw new Error(response.data?.message || "Không tạo được lịch hẹn");
      }
      setSuccess(
        isWalkIn
          ? `Tạo lượt khám vãng lai thành công. Mã lịch hẹn: ${response.data.data.appointment_id}.${response.data.data.queue_number ? ` Số thứ tự: #${response.data.data.queue_number}.` : ""}`
          : `Đặt lịch thành công. Mã lịch hẹn: ${response.data.data.appointment_id}.${response.data.data.queue_number ? ` Số thứ tự dự kiến: #${response.data.data.queue_number}.` : ""}`,
      );
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          "Không thể đặt lịch khám",
      );
    } finally {
      setBooking(false);
    }
  };

  const resetBooking = () => {
    setStep(1);
    setMethod("");
    setSelectedOptionId("");
    setAppointmentDate(dateChoices[0] || localDate());
    setAvailability([]);
    setSelectedSlot(null);
    setPatientReason("");
    setSearch("");
    setError("");
    setSuccess("");
  };

  const continueToNextStep = () => {
    setError("");
    setSuccess("");
    if (step === 2) {
      setAvailability([]);
      setLoadingAvailability(true);
    }
    setStep((current) => Math.min(current + 1, 4));
  };

  const selectMethod = (nextMethod) => {
    setMethod(nextMethod);
    setSelectedOptionId("");
    setSelectedSlot(null);
    setAvailability([]);
    setLoadingAvailability(false);
    setSearch("");
    setError("");
    setSuccess("");
  };

  if (!user) {
    return (
      <Navigate
        to={
          isWalkIn
            ? "/login?role=receptionist&redirect=/receptionist"
            : "/login?role=patient&redirect=/patient/booking"
        }
        replace
      />
    );
  }
  if (isWalkIn ? !isReceptionistUser : !isPatientUser) {
    return (
      <div className="mx-auto max-w-2xl p-8 text-amber-800">
        Chức năng này dành cho tài khoản {isWalkIn ? "tiếp tân" : "bệnh nhân"}.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 md:py-8">
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-blue-50 p-2.5 text-[#004282]">
              <CalendarDays size={22} />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900">
                Đặt lịch khám
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Hoàn tất các bước để chọn lịch khám phù hợp.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={isWalkIn ? "/receptionist" : "/patient"}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
            >
              Thoát
            </Link>
            <button
              type="button"
              onClick={resetBooking}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw size={15} />
              Làm mới
            </button>
          </div>
        </div>

        <nav
          aria-label="Tiến trình đặt lịch"
          className="overflow-x-auto rounded-xl border border-slate-200 bg-white px-3 py-4 shadow-sm"
        >
          <ol className="flex min-w-[680px] items-center justify-between gap-2">
            {steps.map((label, index) => {
              const stepNumber = index + 1;
              const complete = stepNumber < step;
              const active = stepNumber === step;
              return (
                <li
                  key={label}
                  className="flex flex-1 items-center last:flex-none"
                >
                  <button
                    type="button"
                    disabled={stepNumber > step}
                    onClick={() => {
                      setError("");
                      setSuccess("");
                      setStep(stepNumber);
                    }}
                    aria-current={active ? "step" : undefined}
                    className={`flex items-center gap-2 whitespace-nowrap text-left text-sm ${
                      active || complete
                        ? "font-semibold text-[#004282]"
                        : "text-slate-500"
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        complete || active
                          ? "bg-[#004282] text-white"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {complete ? <Check size={15} /> : stepNumber}
                    </span>
                    <span>{label}</span>
                  </button>
                  {stepNumber < steps.length && (
                    <span
                      aria-hidden="true"
                      className={`mx-3 h-px flex-1 ${
                        complete ? "bg-[#004282]" : "bg-slate-200"
                      }`}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </header>

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,1fr)_320px] lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          {error && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              {error}
            </div>
          )}
          {success && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800"
            >
              <CheckCircle2 className="mt-0.5 shrink-0" size={17} />
              <span>{success}</span>
            </div>
          )}

          <section className="min-h-[480px] rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            {step === 1 && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-[#004282]">
                        1
                      </span>
                      <h2 className="text-lg font-bold text-slate-900">
                        {isWalkIn
                          ? "Thông tin bệnh nhân"
                          : "Chọn người cần khám"}
                      </h2>
                    </div>
                    <p className="mt-1 pl-8 text-sm text-slate-500">
                      {isWalkIn
                        ? "Tra cứu hồ sơ bằng SĐT hoặc CCCD, hoặc tạo hồ sơ bệnh nhân vãng lai mới."
                        : "Chọn hồ sơ bản thân hoặc người thân đã được liên kết với tài khoản."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPatientForm((visible) => !visible);
                      setError("");
                      setSuccess("");
                    }}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#004282] px-3 py-2 text-sm font-semibold text-white hover:bg-[#003466]"
                  >
                    <UserPlus size={16} />
                    {showPatientForm
                      ? "Đóng"
                      : isWalkIn
                        ? "Tạo hồ sơ mới"
                        : "Thêm thành viên"}
                  </button>
                </div>

                {isWalkIn && !showPatientForm && (
                  <form
                    onSubmit={searchWalkInPatients}
                    className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row"
                  >
                    <label className="relative flex-1">
                      <Search
                        size={16}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        required
                        minLength={2}
                        value={walkInSearch}
                        onChange={(event) =>
                          setWalkInSearch(event.target.value)
                        }
                        placeholder="Nhập SĐT hoặc CCCD..."
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={searchingPatients}
                      className="rounded-lg bg-[#004282] px-4 py-2 text-sm font-semibold text-white hover:bg-[#003466] disabled:opacity-60"
                    >
                      {searchingPatients ? "Đang tìm..." : "Tra cứu"}
                    </button>
                  </form>
                )}

                {loadingPatients ? (
                  <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">
                    Đang tải hồ sơ bệnh nhân...
                  </p>
                ) : patients.length ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {patients.map((patient) => {
                      const selected =
                        String(patient.patient_id) === selectedPatientId;
                      const age = getPatientAge(patient.dob);
                      return (
                        <button
                          key={patient.patient_id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            setSelectedPatientId(String(patient.patient_id));
                            setError("");
                            setSuccess("");
                          }}
                          className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                            selected
                              ? "border-[#004282] bg-blue-50/60 ring-1 ring-[#004282]"
                              : "border-slate-200 hover:border-blue-300 hover:bg-slate-50"
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                              selected
                                ? "bg-[#004282] text-white"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {selected ? (
                              <Check size={17} />
                            ) : (
                              <UserRound size={17} />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="font-semibold text-slate-900">
                              {patient.full_name}
                            </span>
                            <span className="mt-1 block text-xs text-slate-500">
                              Mã hồ sơ: {patient.patient_id}
                              {age !== null ? ` · ${age} tuổi` : ""}
                            </span>
                            <span className="mt-1 block text-xs text-slate-500">
                              {patient.dob
                                ? `Ngày sinh ${formatDate(String(patient.dob).slice(0, 10))}`
                                : "Hồ sơ bệnh nhân"}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : isWalkIn && !patients.length ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                    Nhập SĐT hoặc CCCD để tra cứu hồ sơ, hoặc tạo hồ sơ bệnh
                    nhân vãng lai mới.
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                    Tài khoản chưa có hồ sơ bệnh nhân. Hãy thêm hồ sơ để tiếp
                    tục đặt lịch.
                  </div>
                )}

                {showPatientForm && (
                  <form
                    onSubmit={createPatient}
                    className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2"
                  >
                    <label className="text-sm font-medium text-slate-700">
                      Họ tên *
                      <input
                        required
                        maxLength={100}
                        value={patientForm.full_name}
                        onChange={(event) =>
                          setPatientForm({
                            ...patientForm,
                            full_name: event.target.value,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </label>
                    {isWalkIn && (
                      <label className="text-sm font-medium text-slate-700">
                        Số điện thoại *
                        <input
                          required
                          pattern="[0-9]{9,11}"
                          inputMode="tel"
                          maxLength={11}
                          value={patientForm.phone}
                          onChange={(event) =>
                            setPatientForm({
                              ...patientForm,
                              phone: event.target.value,
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                        />
                      </label>
                    )}
                    <label className="text-sm font-medium text-slate-700">
                      Ngày sinh *
                      <input
                        required
                        type="date"
                        max={localDate()}
                        value={patientForm.dob}
                        onChange={(event) =>
                          setPatientForm({
                            ...patientForm,
                            dob: event.target.value,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </label>
                    <label className="text-sm font-medium text-slate-700">
                      Giới tính *
                      <select
                        value={patientForm.gender}
                        onChange={(event) =>
                          setPatientForm({
                            ...patientForm,
                            gender: event.target.value,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      >
                        <option value="MALE">Nam</option>
                        <option value="FEMALE">Nữ</option>
                        <option value="OTHER">Khác</option>
                      </select>
                    </label>
                    <label className="text-sm font-medium text-slate-700">
                      Địa chỉ *
                      <input
                        maxLength={500}
                        required
                        value={patientForm.address}
                        onChange={(event) =>
                          setPatientForm({
                            ...patientForm,
                            address: event.target.value,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </label>
                    <label className="text-sm font-medium text-slate-700">
                      CCCD/VNeID *
                      <input
                        required
                        inputMode="numeric"
                        pattern="[0-9]{12}"
                        minLength={12}
                        maxLength={12}
                        title="CCCD phải gồm đúng 12 chữ số"
                        value={patientForm.identity_card}
                        onChange={(event) =>
                          setPatientForm({
                            ...patientForm,
                            identity_card: event.target.value,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </label>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={savingPatient}
                        className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        {savingPatient ? "Đang lưu..." : "Lưu hồ sơ"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-[#004282]">
                      2
                    </span>
                    <h2 className="text-lg font-bold text-slate-900">
                      Chọn hình thức đặt lịch
                    </h2>
                  </div>
                  <p className="mt-1 pl-8 text-sm text-slate-500">
                    {selectedPatient
                      ? `Đặt lịch khám cho: ${selectedPatient.full_name}`
                      : "Chọn phương thức và đối tượng khám phù hợp."}
                  </p>
                </div>

                <div>
                  <h3 className="mb-2 text-sm font-semibold text-slate-800">
                    Hình thức đặt lịch
                  </h3>
                  <div className="grid gap-3 md:grid-cols-3">
                    {bookingMethods.map(
                      ({ id, label, description, icon: Icon }) => {
                        const active = method === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => selectMethod(id)}
                            className={`rounded-xl border p-4 text-left transition ${
                              active
                                ? "border-[#004282] bg-blue-50/60 ring-1 ring-[#004282]"
                                : "border-slate-200 hover:border-blue-300 hover:bg-slate-50"
                            }`}
                          >
                            <span className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2 font-semibold text-slate-900">
                                <span
                                  className={`rounded-lg p-2 ${
                                    active
                                      ? "bg-[#004282] text-white"
                                      : "bg-blue-50 text-[#004282]"
                                  }`}
                                >
                                  <Icon size={17} />
                                </span>
                                {label}
                              </span>
                              {active && (
                                <CheckCircle2
                                  size={17}
                                  className="text-[#004282]"
                                />
                              )}
                            </span>
                            <span className="mt-2 block text-xs text-slate-500">
                              {description}
                            </span>
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>

                {method && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold text-slate-800">
                        {method === "specialty"
                          ? "Chọn chuyên khoa"
                          : method === "doctor"
                            ? "Chọn bác sĩ"
                            : "Chọn phòng khám"}
                      </h3>
                      <label className="relative w-full sm:max-w-xs">
                        <Search
                          size={16}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                          value={search}
                          onChange={(event) => setSearch(event.target.value)}
                          placeholder={
                            method === "specialty"
                              ? "Tìm chuyên khoa..."
                              : method === "doctor"
                                ? "Tìm bác sĩ..."
                                : "Tìm phòng khám..."
                          }
                          className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
                        />
                      </label>
                    </div>

                    {loadingOptions ? (
                      <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">
                        Đang tải danh sách...
                      </p>
                    ) : filteredOptions.length ? (
                      <div className="grid max-h-[360px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
                        {filteredOptions.map((option) => {
                          const optionId =
                            method === "specialty"
                              ? option.department_id
                              : method === "doctor"
                                ? option.doctor_id
                                : option.room_id;
                          const active = String(optionId) === selectedOptionId;
                          return (
                            <button
                              key={optionId}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                setSelectedOptionId(String(optionId));
                                setSelectedSlot(null);
                                setAvailability([]);
                                setLoadingAvailability(true);
                                setError("");
                                setSuccess("");
                              }}
                              className={`min-h-[86px] rounded-xl border p-3 text-left transition ${
                                active
                                  ? "border-[#004282] bg-blue-50/60"
                                  : "border-slate-200 hover:border-blue-300 hover:bg-slate-50"
                              }`}
                            >
                              <span className="flex items-start justify-between gap-2">
                                <span className="font-semibold text-slate-800">
                                  {method === "specialty"
                                    ? option.department_name
                                    : method === "doctor"
                                      ? option.doctor_name
                                      : option.room_name}
                                </span>
                                {active ? (
                                  <Check
                                    size={16}
                                    className="shrink-0 text-[#004282]"
                                  />
                                ) : (
                                  <ArrowRight
                                    size={15}
                                    className="mt-0.5 shrink-0 text-slate-400"
                                  />
                                )}
                              </span>
                              {method === "specialty" && (
                                <span className="mt-1 line-clamp-2 block text-xs text-slate-500">
                                  {option.description ||
                                    "Thông tin chuyên khoa chưa được cập nhật."}
                                </span>
                              )}
                              {method === "doctor" && (
                                <span className="mt-1 block text-xs text-slate-500">
                                  {[option.title, option.department_name]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              )}
                              {method === "room" && (
                                <>
                                  <span className="mt-1 block text-xs text-slate-500">
                                    {option.department_name}
                                  </span>
                                  <span className="mt-1 block text-xs text-slate-500">
                                    {getRoomLocation(option)}
                                  </span>
                                </>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
                        {search
                          ? "Không tìm thấy lựa chọn phù hợp."
                          : "Hiện chưa có lựa chọn khả dụng."}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-[#004282]">
                      3
                    </span>
                    <h2 className="text-lg font-bold text-slate-900">
                      Chọn ngày và giờ khám
                    </h2>
                  </div>
                  <p className="mt-1 pl-8 text-sm text-slate-500">
                    {selectedPatient?.full_name || "Người khám"}
                    {selectedOption
                      ? ` · ${
                          method === "specialty"
                            ? `Chuyên khoa: ${selectedOption.department_name}`
                            : method === "doctor"
                              ? `Bác sĩ: ${selectedOption.doctor_name}`
                              : `Phòng khám: ${selectedOption.room_name}`
                        }`
                      : ""}
                  </p>
                </div>

                <div>
                  <h3 className="mb-2 text-sm font-semibold text-slate-800">
                    Chọn ngày khám
                  </h3>
                  <div className="flex gap-2 overflow-x-auto pb-2">
                    {dateChoices.map((date, index) => {
                      const active = date === appointmentDate;
                      return (
                        <button
                          key={date}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setFindNext(false);
                            setRetry(n => n + 1);
                            setAppointmentDate(date);
                            setSelectedSlot(null);
                            setAvailability([]);
                            setLoadingAvailability(true);
                            setError("");
                            setSuccess("");
                          }}
                          className={`min-w-[82px] rounded-xl border px-3 py-2 text-center transition ${
                            active
                              ? "border-[#004282] bg-[#004282] text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:border-blue-300"
                          }`}
                        >
                          <span className="block text-xs">
                            {index === 0
                              ? "Hôm nay"
                              : index === 1
                                ? "Ngày mai"
                                : new Date(
                                    `${date}T12:00:00`,
                                  ).toLocaleDateString("vi-VN", {
                                    weekday: "short",
                                  })}
                          </span>
                          <span className="mt-0.5 block text-sm font-bold">
                            {formatDate(date, {
                              day: "2-digit",
                              month: "2-digit",
                            })}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-800">
                      Giờ khám còn trống
                    </h3>
                    {loadingAvailability && (
                      <span className="inline-flex items-center gap-2 text-xs text-slate-500">
                        <RefreshCw size={13} className="animate-spin" />
                        Đang cập nhật
                      </span>
                    )}
                  </div>

                  {!selectedOption ? (
                    <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                      Vui lòng quay lại bước Phương thức và chọn khoa, bác sĩ
                      hoặc phòng khám.
                    </div>
                  ) : loadingAvailability ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
                      Đang tìm khung giờ còn trống...
                    </div>
                  ) : !hasOpenSlot(availability, appointmentDate, now) ? (
                    <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
                      <CalendarDays
                        className="mx-auto text-slate-400"
                        size={24}
                      />
                      <p className="mt-2 text-sm font-medium text-slate-700">
                        {error ? "Vui lòng tải lại lịch khám." : notice ||
                          (!availability.length ? "Chưa có ca khám trong ngày này" :
                          "Không còn khung giờ có thể đặt trong ngày này")}
                      </p>
                      {!isWalkIn && appointmentDate < dateChoices[6] && !notice && !error && (
                        <button type="button" className="mt-3 rounded-lg bg-[#004282] px-4 py-2 text-sm text-white"
                          onClick={() => {
                            setSelectedSlot(null);
                            setError("");
                            setRetry(n => n + 1);
                            setFindNext(true);
                          }}>
                          Tìm ngày gần nhất còn giờ trống
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1">
                      {groupedAvailability.map((group) => {
                        const roomLocation = getRoomLocation(group);
                        return (
                          <article
                            key={`${group.room_id}:${group.doctor_id}`}
                            className="overflow-hidden rounded-xl border border-slate-200"
                          >
                            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                              <div className="flex items-start gap-2 text-sm font-semibold text-slate-800">
                                <MapPin
                                  size={16}
                                  className="mt-0.5 shrink-0 text-[#004282]"
                                />
                                <span>
                                  {group.department_name}
                                  {roomLocation ? ` · ${roomLocation}` : ""}
                                </span>
                              </div>
                              <p className="mt-1 pl-6 text-xs text-slate-600">
                                {group.room_name}
                                {group.doctor_title
                                  ? ` · ${group.doctor_title}`
                                  : " · Bác sĩ"}{" "}
                                {group.doctor_name}
                                {group.consultation_fee != null && (
                                  <span className="ml-1 font-semibold text-emerald-700">
                                    · Phí khám{" "}
                                    {Number(
                                      group.consultation_fee,
                                    ).toLocaleString("vi-VN")}
                                    đ
                                  </span>
                                )}
                              </p>
                            </div>
                            <div className="space-y-4 p-4">
                              {["Buổi sáng", "Buổi chiều", "Buổi tối"].map((period) => {
                                const periodShifts = group.shifts.filter(
                                  shift => sessionLabel(shift.start_time) === period,
                                );
                                if (!periodShifts.length) return null;
                                const slots = periodShifts.flatMap((shift) =>
                                  (shift.available_slots || [])
                                    .map((slot) => ({
                                      ...shift,
                                      time:
                                        typeof slot === "string"
                                          ? slot
                                          : slot.time,
                                      remaining:
                                        typeof slot === "string"
                                          ? null
                                          : slot.remaining,
                                      predicted_queue_number:
                                        typeof slot === "string"
                                          ? null
                                          : slot.predicted_queue_number,
                                      is_past:
                                        typeof slot === "string"
                                          ? false
                                          : Boolean(slot.is_past || slot.disabled),
                                    }))
                                    .filter(
                                      (slot) =>
                                        slot.remaining === null ||
                                        Number(slot.remaining) > 0,
                                    ),
                                );
                                return (
                                  <div key={period}>
                                    <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-700">
                                      <Activity
                                        size={14}
                                        className="text-emerald-700"
                                      />
                                      {period}
                                    </h4>
                                    {slots.length ? (
                                      <div className="flex flex-wrap gap-2">
                                        {slots.map((slot) => {
                                          const past =
                                            slot.is_past ||
                                            isPastSlot(appointmentDate, slot.time);
                                          const active =
                                            selectedSlot?.doctor_id ===
                                              slot.doctor_id &&
                                            selectedSlot?.room_id ===
                                              slot.room_id &&
                                            selectedSlot?.time === slot.time;
                                          return (
                                            <button
                                              key={`${slot.shift_id}:${slot.time}`}
                                              type="button"
                                              aria-pressed={active}
                                              aria-disabled={past}
                                              disabled={past}
                                              onClick={() => {
                                                if (past) return;
                                                setSelectedSlot(slot);
                                                setError("");
                                                setSuccess("");
                                              }}
                                              className={`min-h-[44px] min-w-[76px] rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                                                past
                                                  ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
                                                  : active
                                                  ? "border-[#004282] bg-[#004282] text-white"
                                                  : "border-slate-200 text-slate-700 hover:border-blue-400 hover:bg-blue-50"
                                              }`}
                                            >
                                              <span>
                                                {formatTime(slot.time)}
                                              </span>
                                              {slot.remaining && (
                                                <span className="block text-[10px] font-medium opacity-80">
                                                  Còn {slot.remaining} · STT #
                                                  {slot.predicted_queue_number}
                                                </span>
                                              )}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    ) : (
                                      <p className="text-xs text-slate-500">
                                        Ca này đã kín giờ.
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-[#004282]">
                      4
                    </span>
                    <h2 className="text-lg font-bold text-slate-900">
                      Triệu chứng / Lý do khám
                    </h2>
                  </div>
                  <p className="mt-1 pl-8 text-sm text-slate-500">
                    Mô tả ngắn tình trạng sức khỏe để bác sĩ chuẩn bị trước buổi
                    khám.
                  </p>
                </div>

                <label className="block text-sm font-medium text-slate-700">
                  Triệu chứng hoặc lý do cần khám
                  <span className="ml-1 text-red-600">*</span>
                  <textarea
                    required
                    maxLength={MAX_REASON_LENGTH}
                    rows={6}
                    value={patientReason}
                    onChange={(event) => {
                      setPatientReason(event.target.value);
                      setError("");
                      setSuccess("");
                    }}
                    placeholder="Ví dụ: đau đầu kéo dài 3 ngày, sốt nhẹ hoặc tái khám theo hẹn..."
                    className="mt-2 w-full resize-y rounded-xl border border-slate-300 px-3 py-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#004282] focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                  <span className="mt-1 flex items-center justify-between gap-3 text-xs text-slate-500">
                    <span>
                      Nội dung sẽ được lưu cùng lịch hẹn để bác sĩ tham khảo.
                    </span>
                    <span className="shrink-0">
                      {patientReason.length}/{MAX_REASON_LENGTH} ký tự
                    </span>
                  </span>
                </label>

                <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                  <div className="flex items-start gap-2 text-sm text-blue-900">
                    <Info size={17} className="mt-0.5 shrink-0" />
                    <p>
                      Vui lòng kiểm tra lại người khám, bác sĩ, phòng và thời
                      gian ở bảng thông tin đặt lịch trước khi xác nhận.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setSuccess("");
                    if (step === 4) {
                      setSelectedSlot(null);
                      setAvailability([]);
                      setLoadingAvailability(true);
                    }
                    setStep((current) => Math.max(current - 1, 1));
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft size={16} />
                  Quay lại
                </button>
              )}
            </div>
            {step < 4 ? (
              <button
                type="button"
                disabled={
                  (step === 1 && (!selectedPatient || loadingPatients)) ||
                  (step === 2 &&
                    (!selectedMethod || !selectedOption || loadingOptions)) ||
                  (step === 3 && (!selectedSlot || loadingAvailability))
                }
                onClick={continueToNextStep}
                className="inline-flex items-center gap-2 rounded-lg bg-[#004282] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#003466] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Tiếp theo
                <ArrowRight size={16} />
              </button>
            ) : (
              <button
                type="button"
                disabled={booking || Boolean(success) || !patientReason.trim()}
                onClick={createAppointment}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {booking ? (
                  <RefreshCw size={16} className="animate-spin" />
                ) : (
                  <Check size={17} />
                )}
                {booking
                  ? "Đang đặt lịch..."
                  : success
                    ? "Đã xác nhận"
                    : "Xác nhận đặt lịch"}
              </button>
            )}
          </div>
        </div>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <h2 className="font-bold text-slate-900">Thông tin đặt lịch</h2>
              <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">
                {selectedCount}/4
              </span>
            </div>

            <dl className="divide-y divide-slate-100">
              <div className="flex gap-3 py-3 text-sm">
                <dt className="flex w-[42%] shrink-0 items-center gap-2 text-slate-500">
                  <UserRound size={15} className="text-[#004282]" />
                  Người khám
                </dt>
                <dd className="min-w-0 font-semibold text-slate-800">
                  {selectedPatient?.full_name || "Chưa chọn"}
                </dd>
              </div>
              <div className="flex gap-3 py-3 text-sm">
                <dt className="flex w-[42%] shrink-0 items-center gap-2 text-slate-500">
                  <Users size={15} className="text-[#004282]" />
                  Phương thức
                </dt>
                <dd className="min-w-0 font-semibold text-slate-800">
                  {selectedMethod?.label || "Chưa chọn"}
                </dd>
              </div>
              {selectedOption && (
                <div className="flex gap-3 py-3 text-sm">
                  <dt className="flex w-[42%] shrink-0 items-center gap-2 text-slate-500">
                    <Stethoscope size={15} className="text-[#004282]" />
                    Chuyên khoa
                  </dt>
                  <dd className="min-w-0 font-semibold text-slate-800">
                    {selectedOption.department_name}
                  </dd>
                </div>
              )}
              {selectedSlot && (
                <>
                  <div className="flex gap-3 py-3 text-sm">
                    <dt className="flex w-[42%] shrink-0 items-center gap-2 text-slate-500">
                      <Stethoscope size={15} className="text-[#004282]" />
                      Bác sĩ
                    </dt>
                    <dd className="min-w-0 font-semibold text-slate-800">
                      {selectedSlot.doctor_title
                        ? `${selectedSlot.doctor_title} `
                        : ""}
                      {selectedSlot.doctor_name}
                    </dd>
                  </div>
                  <div className="flex gap-3 py-3 text-sm">
                    <dt className="flex w-[42%] shrink-0 items-center gap-2 text-slate-500">
                      <Building2 size={15} className="text-[#004282]" />
                      Phòng khám
                    </dt>
                    <dd className="min-w-0 font-semibold text-slate-800">
                      {selectedSlot.room_name}
                      <span className="mt-1 block text-xs font-normal text-slate-500">
                        {getRoomLocation(selectedSlot)}
                      </span>
                    </dd>
                  </div>
                </>
              )}
              <div className="flex gap-3 py-3 text-sm">
                <dt className="flex w-[42%] shrink-0 items-center gap-2 text-slate-500">
                  <CalendarDays size={15} className="text-[#004282]" />
                  Ngày khám
                </dt>
                <dd className="font-semibold text-slate-800">
                  {selectedSlot ? formatDate(appointmentDate) : "Chưa chọn"}
                </dd>
              </div>
              <div className="flex gap-3 py-3 text-sm">
                <dt className="flex w-[42%] shrink-0 items-center gap-2 text-slate-500">
                  <Clock3 size={15} className="text-[#004282]" />
                  Giờ khám
                </dt>
                <dd className="font-semibold text-slate-800">
                  {selectedSlot ? formatTime(selectedSlot.time) : "Chưa chọn"}
                </dd>
              </div>
              <div className="flex gap-3 py-3 text-sm">
                <dt className="flex w-[42%] shrink-0 items-center gap-2 text-slate-500">
                  <Activity size={15} className="text-[#004282]" />
                  Phí dự kiến
                </dt>
                <dd className="font-semibold text-emerald-700">
                  {selectedSlot?.consultation_fee != null
                    ? `${Number(selectedSlot.consultation_fee).toLocaleString(
                        "vi-VN",
                      )}đ`
                    : "Chưa có dữ liệu"}
                </dd>
              </div>
            </dl>

            {step === 4 && !patientReason.trim() && (
              <p className="mt-1 rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
                Vui lòng nhập triệu chứng hoặc lý do khám.
              </p>
            )}
            {success && (
              <p className="mt-2 rounded-lg bg-emerald-50 p-2.5 text-xs font-medium text-emerald-800">
                Lịch hẹn đã được ghi nhận.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="flex items-center gap-2 font-bold text-slate-900">
              <Info size={17} className="text-[#004282]" />
              Lưu ý quan trọng
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-relaxed text-slate-600">
              <li>Vui lòng có mặt trước giờ hẹn ít nhất 15 phút.</li>
              <li>Mang theo CCCD/VNeID và thẻ BHYT (nếu có).</li>
              <li>
                Thông tin triệu chứng sẽ được gửi cho bác sĩ để tham khảo trước
                buổi khám.
              </li>
              <li>
                Khung giờ được xác nhận sau khi hệ thống ghi nhận đặt lịch thành
                công.
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
