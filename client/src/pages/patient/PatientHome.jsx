import LabResultView from "../../components/LabResultView";
import Barcode from "../../components/Barcode";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  FlaskConical,
  HeartPulse,
  Printer,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import api from "../../services/api";
import PatientTabs from "../../components/PatientTabs";

const PATIENT_DATA_ENDPOINTS = {
  appointments: "/patients/appointments",
  records: "/patients/medical-records",
  results: "/patients/lab-results",
};

const FEATURE_ROUTES = {
  appointments: '/patient/appointments',
  records: '/patient/records',
  results: '/patient/lab-results',
};

const features = [
  {
    id: "booking",
    title: "Đặt lịch khám",
    description: "Chọn hồ sơ bệnh nhân, bác sĩ và thời gian khám.",
    icon: CalendarPlus,
  },
  {
    id: "appointments",
    title: "Lịch khám của tôi",
    description: "Theo dõi lịch hẹn và trạng thái khám của các hồ sơ.",
    icon: CalendarDays,
  },
  {
    id: "records",
    title: "Hồ sơ bệnh án",
    description: "Tra cứu chẩn đoán và ghi chú sau mỗi lần khám.",
    icon: ClipboardList,
  },
  {
    id: "results",
    title: "Kết quả xét nghiệm",
    description: "Theo dõi chỉ định và xem kết quả đã hoàn tất.",
    icon: FlaskConical,
  },
];

const appointmentStatusLabels = {
  BOOKED: "Đã đặt hẹn (chờ check-in)",
  PENDING: "Chờ check-in",
  CHECKED_IN: "Đã check-in (chờ khám)",
  IN_PROGRESS: "Đang khám",
  WAITING_LAB: "Đang làm CLS",
  LAB_READY: "Đã có KQ CLS",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy",
  NO_SHOW: "Vắng mặt",
  LEFT_EARLY: "Bỏ về giữa chừng",
};

const dispositionLabels = {
  OUTPATIENT: "Điều trị ngoại trú (kê đơn)",
  PROCEDURE: "Thủ thuật / Tiểu phẫu",
  ADMIT: "Nhập viện điều trị nội trú",
  TRANSFER: "Chuyển tuyến",
  FOLLOW_UP: "Hẹn tái khám / theo dõi thêm",
  NO_DISEASE: "Không phát hiện bệnh / Tư vấn",
};

const labStatusLabels = {
  REQUESTED: "Đã tiếp nhận",
  SAMPLE_COLLECTED: "Đã lấy mẫu",
  PROCESSING: "Đang xử lý",
  COMPLETED: "Đã có kết quả",
  SAMPLE_REJECTED: "Cần lấy lại mẫu",
  CANCELLED: "Đã hủy",
};

const formatDate = (value) => {
  if (!value) return "—";
  const [year, month, day] = String(value).slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : "—";
};

const formatTime = (value) => (value ? String(value).slice(0, 5) : "—");

const formatCurrency = (value) =>
  value == null
    ? "Chưa có thông tin giá"
    : `${Number(value).toLocaleString("vi-VN")} ₫`;

const statusClass = (status) => {
  if (status === "COMPLETED") return "bg-emerald-50 text-emerald-700";
  if (status === "CANCELLED") return "bg-red-50 text-red-700";
  if (status === "IN_PROGRESS" || status === "PROCESSING")
    return "bg-blue-50 text-blue-700";
  return "bg-amber-50 text-amber-700";
};

const getSafeAttachmentUrl = (value) => {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value, window.location.origin);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : null;
  } catch {
    return null;
  }
};

export default function PatientHome({ initialTab = "overview" }) {
  const { user } = useAuth();
  const [activeTab] = useState(initialTab);
  const [profile, setProfile] = useState(null);
  const [profileStatus, setProfileStatus] = useState("idle");
  const [profileError, setProfileError] = useState("");
  const [patientData, setPatientData] = useState({
    appointments: [],
    records: [],
    results: [],
  });
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");
  const [dataRefresh, setDataRefresh] = useState(0);
  const [printAppointment, setPrintAppointment] = useState(null);
  const [actionNotice, setActionNotice] = useState("");
  const [cancellingId, setCancellingId] = useState(null);
  const [pendingCancellation, setPendingCancellation] = useState(null);
  const ticketPrintTriggered = useRef(false);

  const confirmCancelAppointment = async () => {
    if (!pendingCancellation || cancellingId) return;
    setActionNotice("");
    setDataError("");
    setCancellingId(pendingCancellation.appointment_id);
    try {
      const res = await api.patch(
        `/patients/appointments/${pendingCancellation.appointment_id}/cancel`,
        {
          cancel_reason: "Bệnh nhân hủy lịch",
        },
      );
      setActionNotice(res.data?.message || "Đã hủy lịch hẹn.");
      setPendingCancellation(null);
      setDataRefresh((n) => n + 1);
    } catch (err) {
      setDataError(err.response?.data?.message || "Không thể hủy lịch hẹn.");
    } finally {
      setCancellingId(null);
    }
  };

  const isPatient = String(user?.role || "").toUpperCase() === "PATIENT";
  const isPatientDataTab = Object.hasOwn(PATIENT_DATA_ENDPOINTS, activeTab);

  useEffect(() => {
    if (!printAppointment) {
      document.body.classList.remove("printing-appointment-ticket");
      ticketPrintTriggered.current = false;
      return;
    }

    document.body.classList.add("printing-appointment-ticket");
    return () => document.body.classList.remove("printing-appointment-ticket");
  }, [printAppointment]);

  useEffect(() => {
    if (!printAppointment || ticketPrintTriggered.current) return;

    ticketPrintTriggered.current = true;
    window.print();
  }, [printAppointment]);

  const loadProfile = useCallback(async () => {
    setProfile(null);
    setProfileError("");

    if (!user) {
      setProfileStatus("guest");
      return;
    }
    if (!isPatient) {
      setProfileStatus("wrong-role");
      return;
    }
    if (!localStorage.getItem("token")) {
      setProfileStatus("demo");
      return;
    }

    setProfileStatus("loading");
    try {
      const response = await api.get("/users/profile");
      if (!response.data?.success || !response.data?.data) {
        throw new Error(response.data?.message || "Phản hồi API không hợp lệ.");
      }
      const data = response.data.data;
      if (String(data.role || "").toUpperCase() !== "PATIENT") {
        throw new Error("Tài khoản xác thực không có vai trò PATIENT.");
      }
      setProfile(data);
      setProfileStatus("success");
    } catch (error) {
      setProfileStatus("error");
      setProfileError(
        error.response?.data?.message ||
          error.message ||
          "Không thể lấy thông tin tài khoản.",
      );
    }
  }, [user?.user_id, user?.id, user?.role, isPatient]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    const endpoint = PATIENT_DATA_ENDPOINTS[activeTab];
    if (!endpoint || !isPatient) return undefined;

    let cancelled = false;
    const loadPatientData = async () => {
      setDataLoading(true);
      setDataError("");
      try {
        const response = await api.get(endpoint);
        if (!response.data?.success || !Array.isArray(response.data.data)) {
          throw new Error(
            response.data?.message ||
              "Phản hồi dữ liệu bệnh nhân không hợp lệ.",
          );
        }
        if (!cancelled) {
          setPatientData((current) => ({
            ...current,
            [activeTab]: response.data.data,
          }));
        }
      } catch (error) {
        if (!cancelled) {
          setDataError(
            error.response?.data?.message ||
              error.message ||
              "Không thể tải dữ liệu bệnh nhân.",
          );
        }
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    };

    loadPatientData();
    return () => {
      cancelled = true;
    };
  }, [activeTab, dataRefresh, isPatient, user?.id, user?.user_id]);

  const retryPatientData = () => setDataRefresh((current) => current + 1);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 md:py-10 space-y-6">
      <div>
        <div className="flex items-center gap-2 text-[#005baa] text-xs font-bold uppercase tracking-wider">
          <HeartPulse size={18} /> Cổng thông tin người bệnh
        </div>
        <h1 className="mt-2 text-2xl md:text-3xl font-extrabold text-slate-900">
          Chăm sóc sức khỏe thuận tiện hơn
        </h1>
        <p className="mt-2 text-sm text-slate-600 max-w-3xl">
          Quản lý lịch hẹn, hồ sơ bệnh án, kết quả xét nghiệm và thông tin người
          thân
        </p>
      </div>

      <PatientTabs />

      {activeTab === "overview" && (
        <>
          <section className="rounded-2xl bg-gradient-to-r from-[#004282] to-[#0872b7] p-6 md:p-9 text-white shadow-lg">
            <div className="flex items-start gap-4">
              <HeartPulse
                size={44}
                className="hidden sm:block shrink-0 text-blue-200"
              />
              <div>
                <p className="text-blue-100 text-sm font-medium">
                  Hệ thống y tế Bách Khoa
                </p>
                <h2 className="mt-1 text-xl md:text-2xl font-bold">
                  Xin chào,{" "}
                  {profile?.username ||
                    (isPatient ? user?.username : null) ||
                    "Quý người bệnh"}
                  !
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-blue-100">
                  Đặt lịch khám, theo dõi lịch hẹn và tra cứu thông tin bệnh án,
                  xét nghiệm được liên kết với hồ sơ bệnh nhân thuộc tài khoản
                  của bạn.
                </p>
                <Link
                  to="/patient/booking"
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-[#004282] shadow-sm hover:bg-blue-50"
                >
                  <CalendarPlus size={18} /> Đặt lịch khám{" "}
                  <ArrowRight size={17} />
                </Link>
              </div>
            </div>
          </section>

          <div>
            <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-800">
              <Activity size={20} className="text-[#004282]" /> Tiện ích dành
              cho người bệnh
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {features.map(({ id, title, description, icon: Icon }) =>
                id === "booking" ? (
                  <Link
                    key={id}
                    to="/patient/booking"
                    className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md"
                  >
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[#004282]">
                      <Icon size={24} />
                    </div>
                    <h4 className="font-bold text-slate-900">{title}</h4>
                    <p className="mt-2 min-h-12 text-xs leading-relaxed text-slate-500">
                      {description}
                    </p>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#005baa]">
                      Đặt khám <ArrowRight size={14} />
                    </span>
                  </Link>
                ) : (
                  <Link
                    key={id}
                    to={FEATURE_ROUTES[id]}
                    className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md"
                  >
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[#004282]">
                      <Icon size={24} />
                    </div>
                    <h4 className="font-bold text-slate-900">{title}</h4>
                    <p className="mt-2 min-h-12 text-xs leading-relaxed text-slate-500">
                      {description}
                    </p>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#005baa]">
                      Mở dữ liệu <ArrowRight size={14} />
                    </span>
                  </Link>
                ),
              )}
            </div>
          </div>
        </>
      )}

      {isPatientDataTab && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {activeTab === "appointments"
                  ? "Lịch hẹn khám bệnh"
                  : activeTab === "records"
                    ? "Hồ sơ bệnh án"
                    : "Chỉ định và kết quả xét nghiệm"}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Dữ liệu từ tất cả hồ sơ bệnh nhân thuộc tài khoản của bạn.
              </p>
            </div>
            <button
              type="button"
              onClick={retryPatientData}
              disabled={dataLoading || !isPatient}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={15} /> Làm mới
            </button>
          </div>

          {!isPatient ? (
            <p
              role="alert"
              className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800"
            >
              Chức năng này chỉ dành cho tài khoản bệnh nhân.
            </p>
          ) : dataLoading ? (
            <p
              role="status"
              className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500"
            >
              Đang tải dữ liệu...
            </p>
          ) : dataError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              <p>{dataError}</p>
              <button
                type="button"
                onClick={retryPatientData}
                className="mt-2 font-semibold underline"
              >
                Thử tải lại
              </button>
            </div>
          ) : patientData[activeTab].length === 0 ? (
            <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">
              Chưa có dữ liệu để hiển thị.
            </p>
          ) : activeTab === "appointments" ? (
            <div className="space-y-3">
              {actionNotice && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
                  {actionNotice}
                </div>
              )}
              <div className="grid gap-3 md:grid-cols-2">
                {patientData.appointments.map((appointment) => (
                  <article
                    key={appointment.appointment_id}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-slate-900">
                          {appointment.patient_name}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {appointment.booking_code ||
                            `Mã #${appointment.appointment_id}`}
                          {appointment.queue_number
                            ? ` · STT #${String(appointment.queue_number).padStart(2, "0")}`
                            : ""}
                          {appointment.visit_type === "FOLLOW_UP"
                            ? " · Tái khám"
                            : appointment.visit_type === "WALK_IN"
                              ? " · Vãng lai"
                              : ""}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(appointment.status)}`}
                        >
                          {appointmentStatusLabels[appointment.status] ||
                            appointment.status}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {["BOOKED", "PENDING"].includes(
                            appointment.status,
                          ) && (
                            <button
                              type="button"
                              disabled={
                                cancellingId === appointment.appointment_id
                              }
                              onClick={() =>
                                setPendingCancellation(appointment)
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              Hủy lịch
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setPrintAppointment({
                                ...appointment,
                                printed_on: new Date().toLocaleDateString(
                                  "vi-VN",
                                ),
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 px-2.5 py-1.5 text-xs font-semibold text-[#004282] hover:bg-blue-50"
                          >
                            <Printer size={14} /> In phiếu khám
                          </button>
                        </div>
                      </div>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-xs text-slate-500">
                          Ngày, giờ khám
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {formatDate(appointment.appointment_date)} ·{" "}
                          {formatTime(appointment.appointment_time)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Bác sĩ</dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {appointment.doctor_name}
                        </dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-xs text-slate-500">Khoa · Phòng</dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {appointment.department_name || "—"} ·{" "}
                          {appointment.room_name || "—"}
                        </dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            </div>
          ) : activeTab === "records" ? (
            <div className="space-y-3">
              {patientData.records.map((record) => (
                <article
                  key={record.record_id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">
                        Bệnh án #{record.record_id} · {record.patient_name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatDate(record.appointment_date)} · Bác sĩ{" "}
                        {record.doctor_name}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {record.diagnosis_icd10 && (
                        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                          ICD-10: {record.diagnosis_icd10}
                          {record.diagnosis_name
                            ? ` — ${record.diagnosis_name}`
                            : ""}
                        </span>
                      )}
                      {record.disposition && (
                        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                          {dispositionLabels[record.disposition] ||
                            record.disposition}
                        </span>
                      )}
                    </div>
                  </div>
                  <dl className="mt-4 space-y-3 text-sm">
                    {record.symptoms && (
                      <div>
                        <dt className="font-semibold text-slate-700">
                          Triệu chứng
                        </dt>
                        <dd className="mt-1 whitespace-pre-wrap text-slate-600">
                          {record.symptoms}
                        </dd>
                      </div>
                    )}
                    {record.patient_notes && (
                      <div>
                        <dt className="font-semibold text-slate-700">
                          Lý do khám đã đăng ký
                        </dt>
                        <dd className="mt-1 whitespace-pre-wrap text-slate-600">
                          {record.patient_notes}
                        </dd>
                      </div>
                    )}
                    {record.notes && (
                      <div>
                        <dt className="font-semibold text-slate-700">
                          Kết luận / ghi chú
                        </dt>
                        <dd className="mt-1 whitespace-pre-wrap text-slate-600">
                          {record.notes}
                        </dd>
                      </div>
                    )}
                    {record.follow_up_date && (
                      <div className="rounded-lg bg-blue-50/70 p-2.5 text-xs text-blue-900">
                        <strong>Lịch tái khám dự kiến:</strong>{" "}
                        {formatDate(record.follow_up_date)}
                        {record.follow_up_note
                          ? ` — ${record.follow_up_note}`
                          : ""}
                      </div>
                    )}
                    {!record.symptoms &&
                      !record.patient_notes &&
                      !record.notes &&
                      !record.diagnosis_icd10 && (
                        <dd className="text-slate-500">
                          Chưa có nội dung bệnh án.
                        </dd>
                      )}
                  </dl>
                </article>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {patientData.results.map((result) => {
                const attachmentUrl = getSafeAttachmentUrl(
                  result.attachment_url,
                );
                const resultData = result.result_data;
                return (
                  <article
                    key={result.lab_request_id}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-slate-900">
                          {result.test_type}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {result.patient_name} · Chỉ định ngày{" "}
                          {formatDate(result.requested_at)}
                          {result.doctor_name
                            ? ` · BS. ${result.doctor_name}`
                            : ""}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(result.request_status)}`}
                      >
                        {labStatusLabels[result.request_status] ||
                          result.request_status}
                      </span>
                    </div>
                    {result.result_id ? (
                      <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
                        {resultData && (
                          <div>
                            <h4 className="text-sm font-semibold text-slate-700">
                              Kết quả
                            </h4>
                            <div className="mt-2">
                              <LabResultView data={resultData} />
                            </div>
                          </div>
                        )}
                        {attachmentUrl && (
                          <a
                            href={attachmentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex text-sm font-semibold text-[#005baa] hover:underline"
                          >
                            Mở tệp kết quả
                          </a>
                        )}
                        {result.completed_at && (
                          <p className="text-xs text-slate-500">
                            Hoàn tất: {formatDate(result.completed_at)}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-slate-500">
                        Chưa có kết quả xét nghiệm.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {pendingCancellation &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-appointment-title"
          >
            <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
              <h2
                id="cancel-appointment-title"
                className="text-lg font-bold text-slate-900"
              >
                Xác nhận hủy lịch khám
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Bạn có chắc muốn hủy lịch khám{" "}
                <strong>
                  {pendingCancellation.booking_code ||
                    `#${pendingCancellation.appointment_id}`}
                </strong>
                ?
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={Boolean(cancellingId)}
                  onClick={() => setPendingCancellation(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
                >
                  Không
                </button>
                <button
                  type="button"
                  disabled={Boolean(cancellingId)}
                  onClick={confirmCancelAppointment}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {cancellingId ? "Đang hủy..." : "Xác nhận hủy"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {printAppointment &&
        createPortal(
          <div className="appointment-ticket-preview min-h-screen bg-slate-100 p-4 sm:p-8">
            <div className="no-print mx-auto mb-4 flex max-w-3xl justify-between gap-3">
              <button
                type="button"
                onClick={() => setPrintAppointment(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
              >
                Quay lại lịch khám
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#004282] px-4 py-2 text-sm font-semibold text-white"
              >
                <Printer size={16} /> In phiếu khám
              </button>
            </div>
            <article className="appointment-ticket mx-auto max-w-4xl border border-slate-400 bg-white p-6 shadow-lg sm:p-8">
              <header className="grid grid-cols-[1fr_2fr_1fr] items-start gap-3 border-b border-slate-500 pb-4">
                <div className="text-center">
                  <Barcode
                    value={`APT-${printAppointment.appointment_id}`}
                    label={`Mã vạch lịch hẹn ${printAppointment.appointment_id}`}
                  />
                  <p className="mt-1 text-xs font-semibold">
                    Mã lịch hẹn #{printAppointment.appointment_id}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-xs font-bold uppercase tracking-wide">
                    Bệnh viện Bách Khoa
                  </p>
                  <p className="mt-1 text-xs font-semibold uppercase">
                    {printAppointment.department_name || "Khoa khám bệnh"}
                  </p>
                  <h1 className="mt-2 text-2xl font-bold uppercase text-slate-900">
                    Phiếu khám bệnh
                  </h1>
                  <p className="mt-1 text-xs font-semibold uppercase">
                    Thông tin lịch khám dịch vụ
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-xs font-semibold">Mã y tế</p>
                  <p className="text-sm font-bold">
                    #{printAppointment.patient_id}
                  </p>
                  <Barcode
                    value={`PAT-${printAppointment.patient_id}`}
                    label={`Mã vạch hồ sơ bệnh nhân ${printAppointment.patient_id}`}
                  />
                </div>
              </header>

              <section className="mt-4 space-y-3 text-sm">
                <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                  <p className="sm:col-span-2">
                    <strong>Họ và tên:</strong>{" "}
                    <span className="text-base font-bold uppercase">
                      {printAppointment.patient_name}
                    </span>
                  </p>
                  <p>
                    <strong>Giới tính:</strong>{" "}
                    {printAppointment.patient_gender === "MALE"
                      ? "Nam"
                      : printAppointment.patient_gender === "FEMALE"
                        ? "Nữ"
                        : "Khác"}
                  </p>
                  <p>
                    <strong>Ngày sinh:</strong>{" "}
                    {formatDate(printAppointment.patient_dob)}
                  </p>
                  {printAppointment.patient_address && (
                    <p className="sm:col-span-2">
                      <strong>Địa chỉ:</strong>{" "}
                      {printAppointment.patient_address}
                    </p>
                  )}
                  {printAppointment.patient_phone && (
                    <p>
                      <strong>Điện thoại:</strong>{" "}
                      {printAppointment.patient_phone}
                    </p>
                  )}
                  <p>
                    <strong>Thời gian khám:</strong>{" "}
                    {formatTime(printAppointment.appointment_time)} ·{" "}
                    {formatDate(printAppointment.appointment_date)}
                  </p>
                </div>

                <p className="border-t border-slate-300 pt-2">
                  <strong>Triệu chứng:</strong>{" "}
                  <span className="font-semibold">
                    {printAppointment.patient_reason ||
                      "Không có yêu cầu khám được ghi nhận."}
                  </span>
                </p>
                <p>
                  <strong>Khám tại:</strong>{" "}
                  <span className="text-base font-bold">
                    {printAppointment.department_name
                      ? `${printAppointment.department_name} · `
                      : ""}
                    {printAppointment.room_name || "—"}
                    {printAppointment.room_number
                      ? ` - ${printAppointment.room_number}`
                      : ""}
                  </span>
                </p>
                <p>
                  <strong>Bác sĩ khám:</strong>{" "}
                  {printAppointment.doctor_title
                    ? `${printAppointment.doctor_title} `
                    : ""}
                  {printAppointment.doctor_name}
                </p>
                <p className="text-base">
                  <strong>Tiền khám:</strong>{" "}
                  <span className="font-bold">
                    {formatCurrency(printAppointment.consultation_fee)}
                  </span>
                </p>
              </section>

              <footer className="mt-6 grid grid-cols-2 gap-6 border-t border-slate-300 pt-3 text-xs">
                <div>
                  <p className="font-bold underline">Ghi chú:</p>
                  <p className="mt-1">
                    - Vui lòng kiểm tra lại thông tin trước khi vào khám bệnh.
                  </p>
                  <p className="mt-1">
                    - Đến trước giờ hẹn và mang theo giấy tờ cần thiết.
                  </p>
                </div>
                <div className="text-center">
                  <p>Hà Nội, ngày {printAppointment.printed_on}</p>
                  <p className="mt-1 font-bold uppercase">Người tiếp đón</p>
                  <p className="mt-1 italic">(Ký, ghi rõ họ tên)</p>
                  <div className="h-10" />
                </div>
              </footer>
            </article>
          </div>,
          document.body,
        )}
    </div>
  );
}
