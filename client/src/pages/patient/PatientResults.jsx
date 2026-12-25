import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  FlaskConical,
  Pill,
  Search,
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import api from "../../services/api";

const formatDate = (value) => {
  if (!value) return "—";
  const [year, month, day] = String(value).slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : "—";
};

const formatDateTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return formatDate(value);
  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const statusMeta = (status) => {
  if (status === "COMPLETED") {
    return { label: "Hoàn thành", className: "bg-emerald-50 text-emerald-700" };
  }
  if (status === "IN_PROGRESS" || status === "PROCESSING") {
    return { label: "Đang điều trị", className: "bg-blue-50 text-blue-700" };
  }
  if (status === "CANCELLED") {
    return { label: "Đã hủy", className: "bg-red-50 text-red-700" };
  }
  return { label: "Chờ xử lý", className: "bg-amber-50 text-amber-700" };
};

const requestStatusLabel = (status) => {
  if (status === "COMPLETED") return "Hoàn thành";
  if (status === "PROCESSING") return "Đang xử lý";
  if (status === "CANCELLED") return "Đã hủy";
  return "Chờ xử lý";
};

const requestStatusClass = (status) => {
  if (status === "COMPLETED") return "bg-emerald-50 text-emerald-700";
  if (status === "PROCESSING") return "bg-blue-50 text-blue-700";
  if (status === "CANCELLED") return "bg-red-50 text-red-700";
  return "bg-amber-50 text-amber-700";
};

export default function PatientResults() {
  const { recordId } = useParams();
  const navigate = useNavigate();
  const [patients, setPatients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [records, setRecords] = useState([]);
  const [labResults, setLabResults] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [quickFilter, setQuickFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("services");
  const [resultFilter, setResultFilter] = useState("ALL");
  const [sortNewest, setSortNewest] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const [patientRes, appointmentRes, recordRes, labRes, prescriptionRes] =
          await Promise.all([
            api.get("/patients"),
            api.get("/patients/appointments"),
            api.get("/patients/medical-records"),
            api.get("/patients/lab-results"),
            api.get("/patients/prescriptions"),
          ]);

        const responses = [
          patientRes,
          appointmentRes,
          recordRes,
          labRes,
          prescriptionRes,
        ];
        if (
          responses.some(
            (response) =>
              !response.data?.success || !Array.isArray(response.data.data),
          )
        ) {
          throw new Error("Một hoặc nhiều API kết quả không trả dữ liệu hợp lệ.");
        }

        if (cancelled) return;
        setPatients(patientRes.data.data);
        setAppointments(appointmentRes.data.data);
        setRecords(recordRes.data.data);
        setLabResults(labRes.data.data);
        setPrescriptions(prescriptionRes.data.data);
        const matchingRecord = recordId
          ? recordRes.data.data.find(
              (record) => String(record.record_id) === String(recordId),
            )
          : null;
        setSelectedPatientId(
          String(
            matchingRecord?.patient_id ||
              patientRes.data.data[0]?.patient_id ||
              "",
          ),
        );
      } catch (requestError) {
        if (!cancelled) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              "Không thể tải kết quả khám bệnh.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [recordId]);

  const appointmentMap = useMemo(
    () =>
      new Map(
        appointments.map((appointment) => [
          String(appointment.appointment_id),
          appointment,
        ]),
      ),
    [appointments],
  );

  const episodes = useMemo(
    () =>
      records.map((record) => {
        const appointment = appointmentMap.get(String(record.appointment_id));
        return {
          ...record,
          status: appointment?.status || "PENDING",
          code: `DT-${record.record_id}`,
          type: "Khám bệnh",
          endDate: record.created_at,
        };
      }),
    [appointmentMap, records],
  );

  const selectedEpisode = useMemo(
    () =>
      recordId
        ? episodes.find(
            (episode) => String(episode.record_id) === String(recordId),
          )
        : null,
    [episodes, recordId],
  );

  const filteredEpisodes = useMemo(() => {
    const query = search.trim().toLowerCase();
    return episodes.filter((episode) => {
      if (
        selectedPatientId &&
        String(episode.patient_id) !== selectedPatientId
      ) {
        return false;
      }
      if (quickFilter === "COMPLETED" && episode.status !== "COMPLETED") {
        return false;
      }
      if (
        quickFilter === "ACTIVE" &&
        episode.status !== "IN_PROGRESS" &&
        episode.status !== "PROCESSING" &&
        episode.status !== "PENDING"
      ) {
        return false;
      }
      if (
        query &&
        !episode.code.toLowerCase().includes(query) &&
        !episode.type.toLowerCase().includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [episodes, quickFilter, search, selectedPatientId]);

  const episodeLabResults = useMemo(() => {
    if (!selectedEpisode) return [];
    const filtered = labResults.filter(
      (item) => String(item.record_id) === String(selectedEpisode.record_id),
    );
    const statusFiltered =
      resultFilter === "ALL"
        ? filtered
        : filtered.filter((item) => item.request_status === resultFilter);
    return statusFiltered.sort((a, b) => {
      const aDate = new Date(a.completed_at || a.requested_at || 0).getTime();
      const bDate = new Date(b.completed_at || b.requested_at || 0).getTime();
      return sortNewest ? bDate - aDate : aDate - bDate;
    });
  }, [labResults, resultFilter, selectedEpisode, sortNewest]);

  const episodePrescriptions = useMemo(() => {
    if (!selectedEpisode) return [];
    return prescriptions.filter(
      (prescription) =>
        String(prescription.record_id) === String(selectedEpisode.record_id),
    );
  }, [prescriptions, selectedEpisode]);

  if (recordId && loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10">
        <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
          Đang tải thông tin đợt điều trị...
        </p>
      </div>
    );
  }

  if (recordId && !loading && !selectedEpisode) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-800">
          Không tìm thấy đợt điều trị này hoặc bạn không có quyền truy cập.
          <button
            type="button"
            onClick={() => navigate("/patient/results")}
            className="ml-3 font-semibold text-[#004282]"
          >
            Quay lại danh sách
          </button>
        </div>
      </div>
    );
  }

  if (recordId && selectedEpisode) {
    const status = statusMeta(selectedEpisode.status);
    const progressStep =
      selectedEpisode.status === "COMPLETED"
        ? 3
        : selectedEpisode.status === "IN_PROGRESS" ||
            selectedEpisode.status === "PROCESSING"
          ? 2
          : 1;
    const progressText =
      progressStep === 3
        ? "Hoàn thành"
        : progressStep === 2
          ? "Đang xử lý"
          : "Chờ xử lý";

    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 md:py-10">
        <div>
          <button
            type="button"
            onClick={() => navigate("/patient/results")}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#004282]"
          >
            <ArrowLeft size={17} /> Quay lại danh sách
          </button>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900 md:text-3xl">
            Thông tin đợt điều trị
          </h1>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900">
                  {selectedEpisode.patient_name}
                </h2>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status.className}`}>
                  {status.label}
                </span>
              </div>
              <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">Mã đợt</dt>
                  <dd className="mt-1 font-semibold text-slate-800">
                    {selectedEpisode.code}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Loại khám</dt>
                  <dd className="mt-1 font-semibold text-slate-800">
                    {selectedEpisode.type}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Ngày vào</dt>
                  <dd className="mt-1 font-semibold text-slate-800">
                    {formatDate(selectedEpisode.appointment_date)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Chẩn đoán chính</dt>
                  <dd className="mt-1 font-semibold text-slate-800">
                    {selectedEpisode.diagnosis_icd10 || "Chưa có chẩn đoán"}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-slate-800">Tiến độ hoàn thành</span>
                <span className="text-xs font-semibold text-[#004282]">{progressText}</span>
              </div>
              <div
                className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressStep * 33}
              >
                <div
                  className="h-full rounded-full bg-[#004282]"
                  style={{ width: `${progressStep * 33}%` }}
                />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] text-slate-500">
                <span>Chờ xử lý</span>
                <span>Đang xử lý</span>
                <span>Hoàn thành</span>
              </div>
            </div>
          </div>
        </section>

        <div className="flex gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2">
          {[
            { id: "services", label: "Dịch vụ / Kết quả", icon: FlaskConical },
            { id: "records", label: "Giấy tờ / Hồ sơ bệnh án", icon: FileText },
            { id: "prescriptions", label: "Đơn thuốc", icon: Pill },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold ${
                activeTab === id
                  ? "bg-[#004282] text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon size={17} /> {label}
            </button>
          ))}
        </div>

        {activeTab === "services" && (
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Dịch vụ / Kết quả</h2>
                <p className="text-xs text-slate-500">Các phiếu chỉ định trong đợt điều trị</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={resultFilter}
                  onChange={(event) => setResultFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="COMPLETED">Hoàn thành</option>
                  <option value="PROCESSING">Đang xử lý</option>
                  <option value="REQUESTED">Chờ xử lý</option>
                  <option value="CANCELLED">Đã hủy</option>
                </select>
                <select
                  value={sortNewest ? "newest" : "oldest"}
                  onChange={(event) => setSortNewest(event.target.value === "newest")}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="newest">Kết quả mới nhất</option>
                  <option value="oldest">Kết quả cũ nhất</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Mã phiếu</th>
                    <th className="px-4 py-3 text-left">Phòng thực hiện</th>
                    <th className="px-4 py-3 text-left">Chỉ định</th>
                    <th className="px-4 py-3 text-left">Có kết quả</th>
                    <th className="px-4 py-3 text-left">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {episodeLabResults.map((item) => (
                    <tr key={item.lab_request_id}>
                      <td className="px-4 py-3 font-semibold text-slate-800">
                        #{item.lab_request_id}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.room_name || "Cận lâm sàng"}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{item.test_type}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.result_id ? "Có" : "Chưa"}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${requestStatusClass(item.request_status)}`}>
                          {requestStatusLabel(item.request_status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!episodeLabResults.length && (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                Chưa có dịch vụ hoặc kết quả phù hợp.
              </p>
            )}
          </section>
        )}

        {activeTab === "records" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">Giấy tờ / Hồ sơ bệnh án</h2>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <dt className="text-xs text-slate-500">Bác sĩ khám</dt>
                <dd className="mt-1 font-semibold text-slate-800">
                  {selectedEpisode.doctor_name || "Chưa có thông tin"}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <dt className="text-xs text-slate-500">Ngày tạo hồ sơ</dt>
                <dd className="mt-1 font-semibold text-slate-800">
                  {formatDateTime(selectedEpisode.created_at)}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
                <dt className="text-xs text-slate-500">Triệu chứng</dt>
                <dd className="mt-1 text-sm text-slate-800">
                  {selectedEpisode.symptoms || "Chưa có thông tin"}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
                <dt className="text-xs text-slate-500">Ghi chú bệnh án</dt>
                <dd className="mt-1 text-sm text-slate-800">
                  {selectedEpisode.notes || "Chưa có ghi chú"}
                </dd>
              </div>
            </dl>
          </section>
        )}

        {activeTab === "prescriptions" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">Đơn thuốc</h2>
            {episodePrescriptions.length ? (
              <div className="mt-4 space-y-4">
                {episodePrescriptions.map((prescription) => (
                  <article
                    key={prescription.prescription_id}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold text-slate-900">
                        Đơn thuốc #{prescription.prescription_id}
                      </h3>
                      <span className="text-xs text-slate-500">
                        {formatDateTime(prescription.created_at)}
                      </span>
                    </div>
                    {prescription.details?.length ? (
                      <div className="mt-3 overflow-x-auto">
                        <table className="min-w-full text-sm">
                          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                            <tr>
                              <th className="px-3 py-2 text-left">Thuốc</th>
                              <th className="px-3 py-2 text-left">Số lượng</th>
                              <th className="px-3 py-2 text-left">Liều dùng</th>
                              <th className="px-3 py-2 text-left">Ghi chú</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {prescription.details.map((detail) => (
                              <tr key={detail.detail_id}>
                                <td className="px-3 py-2 font-medium text-slate-800">
                                  {detail.med_name || `Thuốc #${detail.med_id}`}
                                </td>
                                <td className="px-3 py-2 text-slate-600">
                                  {detail.quantity}
                                </td>
                                <td className="px-3 py-2 text-slate-600">
                                  {detail.dosage || "—"}
                                </td>
                                <td className="px-3 py-2 text-slate-600">
                                  {detail.note || "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-slate-500">
                        Đơn thuốc chưa có chi tiết.
                      </p>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                Chưa có đơn thuốc cho đợt điều trị này.
              </p>
            )}
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 md:py-10">
      <div>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#005baa]">
          <ClipboardList size={18} /> Hồ sơ điều trị
        </div>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900 md:text-3xl">
          Kết quả khám bệnh
        </h1>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="text-sm font-medium text-slate-700">
            Chọn bệnh nhân
            <select
              value={selectedPatientId}
              onChange={(event) => setSelectedPatientId(event.target.value)}
              className="mt-1 block min-w-56 rounded-lg border border-slate-300 px-3 py-2"
            >
              {patients.map((patient) => (
                <option key={patient.patient_id} value={patient.patient_id}>
                  {patient.full_name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            {[
              { id: "ALL", label: "Tất cả" },
              { id: "ACTIVE", label: "Đang điều trị" },
              { id: "COMPLETED", label: "Hoàn thành" },
            ].map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() => setQuickFilter(filter.id)}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                  quickFilter === filter.id
                    ? "bg-[#004282] text-white"
                    : "border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        <label className="relative block">
          <Search
            size={17}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm theo loại hoặc mã đợt..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm"
          />
        </label>

        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Ngày khám</th>
                <th className="px-4 py-3 text-left">Loại / Mã đợt</th>
                <th className="px-4 py-3 text-left">Ngày kết thúc</th>
                <th className="px-4 py-3 text-left">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredEpisodes.map((episode) => {
                const status = statusMeta(episode.status);
                return (
                  <tr key={episode.record_id}>
                    <td className="px-4 py-4 text-slate-700">
                      {formatDate(episode.appointment_date)}
                    </td>
                    <td className="px-4 py-4">
                      <p className="font-semibold text-slate-800">{episode.type}</p>
                      <p className="text-xs text-slate-500">{episode.code}</p>
                    </td>
                    <td className="px-4 py-4 text-slate-700">
                      {formatDate(episode.endDate)}
                    </td>
                    <td className="px-4 py-4">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status.className}`}>
                        {status.label}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/patient/results/${episode.record_id}`)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 px-3 py-2 font-semibold text-[#004282] hover:bg-blue-50"
                      >
                        Kết quả <ChevronRight size={15} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {loading && (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
            Đang tải kết quả khám bệnh...
          </p>
        )}
        {!loading && !filteredEpisodes.length && (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
            Không có đợt điều trị phù hợp.
          </p>
        )}
      </section>
    </div>
  );
}
