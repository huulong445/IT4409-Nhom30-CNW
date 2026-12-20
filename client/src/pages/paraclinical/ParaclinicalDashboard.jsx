import { useCallback, useEffect, useState } from "react";
import {
  FlaskConical,
  Search,
  Play,
  PlusCircle,
  Save,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  XCircle,
  AlertTriangle,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import api from "../../services/api";
import LabResultFields, { validateLabResult } from "./LabResultFields";

const DEFAULT_RESULT_JSON = "{}";

const validId = (value) =>
  /^[1-9]\d*$/.test(String(value).trim()) &&
  Number.isSafeInteger(Number(value));

const todayStr = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};

export default function ParaclinicalDashboard() {
  const { user } = useAuth();
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [todayRequests, setTodayRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [requestsError, setRequestsError] = useState("");
  const [labRequestId, setLabRequestId] = useState("");
  const labTechId = user?.staff_id ? String(user.staff_id) : "";
  const [resultId, setResultId] = useState("");
  const [resultJson, setResultJson] = useState(DEFAULT_RESULT_JSON);
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [isCritical, setIsCritical] = useState(false);

  const [fetchedResult, setFetchedResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const parseJsonObject = (raw) => {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(
        'result_data phải là một JSON object (ví dụ: {"conclusion": "..."}).',
      );
    }
    return validateLabResult(parsed);
  };

  // Do not carry an old result into a different lab request.
  const selectRequest = (next) => {
    if (busy || next === labRequestId) return;
    setLabRequestId(next);
    setResultId("");
    setResultJson(DEFAULT_RESULT_JSON);
    setFetchedResult(null);
    setAttachmentUrl("");
    setIsCritical(false);
    setError("");
    setNotice("");
  };

  const fetchTodayRequests = useCallback(async () => {
    const res = await api.get("/labtechnician/lab/requests/today", {
      params: { date: selectedDate },
    });
    if (!res.data?.success || !Array.isArray(res.data.data)) {
      throw new Error(
        res.data?.message || "Phản hồi danh sách chỉ định không hợp lệ.",
      );
    }
    return res.data.data;
  }, [selectedDate]);

  const loadTodayRequests = async () => {
    setLoadingRequests(true);
    setRequestsError("");
    try {
      setTodayRequests(await fetchTodayRequests());
    } catch (err) {
      setRequestsError(
        err.response?.data?.message ||
          err.message ||
          "Không thể tải chỉ định hôm nay.",
      );
    } finally {
      setLoadingRequests(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetchTodayRequests()
      .then((requests) => {
        if (!cancelled) setTodayRequests(requests);
      })
      .catch((err) => {
        if (!cancelled) {
          setRequestsError(
            err.response?.data?.message ||
              err.message ||
              "Không thể tải chỉ định hôm nay.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingRequests(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fetchTodayRequests]);

  const refreshTodayRequests = async () => {
    await loadTodayRequests();
  };

  // 1. PUT /api/v1/labtechnician/lab/status
  const handleStartProcessing = async () => {
    setError("");
    setNotice("");
    if (!validId(labRequestId)) {
      setError(
        "Vui lòng nhập mã chỉ định (lab_request_id) là số nguyên dương.",
      );
      return;
    }
    setBusy(true);
    try {
      const res = await api.put("/labtechnician/lab/status", {
        lab_request_id: Number(labRequestId),
      });
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Không chuyển được trạng thái.");
      }
      setNotice(
        res.data.message ||
          `Đã chuyển chỉ định #${labRequestId} sang trạng thái PROCESSING.`,
      );
      await refreshTodayRequests();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Lỗi cập nhật trạng thái.",
      );
    } finally {
      setBusy(false);
    }
  };

  // 2. GET /api/v1/labtechnician/lab/process?lab_request_id=...
  const handleGetResult = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setFetchedResult(null);
    if (!validId(labRequestId)) {
      setError(
        "Vui lòng nhập mã chỉ định (lab_request_id) là số nguyên dương.",
      );
      return;
    }
    setBusy(true);
    try {
      const res = await api.get("/labtechnician/lab/process", {
        params: { lab_request_id: Number(labRequestId) },
      });
      if (!res.data?.success || !res.data?.data) {
        throw new Error(
          res.data?.message || "Không tìm thấy kết quả xét nghiệm.",
        );
      }
      const data = res.data.data;
      const parsedData =
        typeof data.result_data === "string"
          ? JSON.parse(data.result_data)
          : data.result_data;
      if (
        !parsedData ||
        typeof parsedData !== "object" ||
        Array.isArray(parsedData)
      ) {
        throw new Error("Không thể đọc dữ liệu kết quả hiện tại.");
      }
      setFetchedResult(data);
      setResultId(String(data.result_id || ""));
      setAttachmentUrl(data.attachment_url || "");
      setIsCritical(Boolean(data.is_critical));
      setResultJson(JSON.stringify(parsedData));
      setNotice(
        `Đã tải kết quả #${data.result_id} cho chỉ định #${labRequestId}.`,
      );
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Không thể tra cứu kết quả.",
      );
    } finally {
      setBusy(false);
    }
  };

  // 3. POST /api/v1/labtechnician/lab/process
  const handleCreateResult = async (event) => {
    event.preventDefault();
    if (busy || resultId) return;
    setError("");
    setNotice("");
    if (!validId(labRequestId)) {
      setError("Vui lòng nhập lab_request_id là số nguyên dương.");
      return;
    }
    if (!validId(labTechId)) {
      setError("Tài khoản technician chưa được liên kết với hồ sơ nhân viên.");
      return;
    }
    let resultDataObj;
    try {
      resultDataObj = parseJsonObject(resultJson);
    } catch (jsonErr) {
      setError(jsonErr.message || "Dữ liệu kết quả không hợp lệ.");
      return;
    }

    setBusy(true);
    try {
      const res = await api.post("/labtechnician/lab/process", {
        lab_request_id: Number(labRequestId),
        result_data: resultDataObj,
        attachment_url: attachmentUrl.trim() || null,
        is_critical: isCritical,
      });
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Không thể nhập kết quả.");
      }
      setResultId(String(res.data.result_id || ""));
      setNotice(
        res.data.message ||
          `Đã nhập kết quả xét nghiệm thành công! Mã kết quả (result_id): ${res.data.result_id}.`,
      );
      await refreshTodayRequests();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Lỗi nhập kết quả xét nghiệm.",
      );
    } finally {
      setBusy(false);
    }
  };

  // 4. PUT /api/v1/labtechnician/lab/process?result_id=...
  const handleUpdateResult = async () => {
    if (busy) return;
    setError("");
    setNotice("");
    if (!validId(resultId)) {
      setError("Vui lòng nhập result_id hợp lệ để cập nhật kết quả.");
      return;
    }
    let resultDataObj;
    try {
      resultDataObj = parseJsonObject(resultJson);
    } catch (jsonErr) {
      setError(jsonErr.message || "Dữ liệu kết quả không hợp lệ.");
      return;
    }

    setBusy(true);
    try {
      const res = await api.put(
        "/labtechnician/lab/process",
        {
          result_data: resultDataObj,
          attachment_url: attachmentUrl.trim() || null,
          is_critical: isCritical,
        },
        { params: { result_id: Number(resultId) } },
      );
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Không thể cập nhật kết quả.");
      }
      setNotice(`Đã cập nhật kết quả xét nghiệm #${resultId} thành công!`);
      await refreshTodayRequests();
    } catch (err) {
      setError(
        err.response?.data?.message || err.message || "Lỗi cập nhật kết quả.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRejectSample = async () => {
    setError("");
    setNotice("");
    if (!validId(labRequestId)) {
      setError("Vui lòng chọn hoặc nhập mã chỉ định cần từ chối mẫu.");
      return;
    }
    const reason = window.prompt(
      "Nhập lý do từ chối mẫu (VD: Bệnh nhân chưa nhịn ăn, mẫu vỡ hồng cầu, chống chỉ định cản quang):",
    );
    if (!reason || !reason.trim()) return;

    setBusy(true);
    try {
      const res = await api.put("/labtechnician/lab/reject", {
        lab_request_id: Number(labRequestId),
        reject_reason: reason.trim(),
      });
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Không thể từ chối mẫu.");
      }
      setNotice(res.data.message || "Đã từ chối mẫu và thông báo bác sĩ.");
      await refreshTodayRequests();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Lỗi từ chối mẫu.");
    } finally {
      setBusy(false);
    }
  };

  const selectedRequestObj = todayRequests.find(
    (r) => String(r.lab_request_id) === String(labRequestId),
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
          <FlaskConical className="text-purple-700" /> Tiếp nhận & trả kết quả
          cận lâm sàng
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Quản lý quy trình xét nghiệm: Tiếp nhận mẫu, Tra cứu, Nhập mới và Cập
          nhật kết quả.
        </p>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
          <div>
            <h2 className="font-bold text-slate-800">Danh sách chỉ định cận lâm sàng</h2>
            <p className="mt-1 text-xs text-slate-500">
              {todayRequests.length} chỉ định trong ngày {selectedDate} (Ưu tiên KHẨN lên đầu)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
            />
            <button
              type="button"
              disabled={loadingRequests}
              onClick={refreshTodayRequests}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                size={15}
                className={loadingRequests ? "animate-spin" : ""}
              />
              Tải lại
            </button>
          </div>
        </div>
        {requestsError && (
          <div
            role="alert"
            className="m-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            <span>{requestsError}</span>
            <button
              type="button"
              onClick={refreshTodayRequests}
              className="shrink-0 font-semibold underline"
            >
              Thử lại
            </button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Mã chỉ định</th>
                <th className="px-4 py-3">Bệnh nhân</th>
                <th className="px-4 py-3">Nội dung chỉ định</th>
                <th className="px-4 py-3">Bác sĩ chỉ định</th>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {todayRequests.map((request) => (
                <tr key={request.lab_request_id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono">
                    #{request.lab_request_id}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800">
                      {request.patient_name}
                    </div>
                    <div className="text-xs text-slate-500">
                      Mã BN: #{request.patient_id} · NS: {request.patient_dob || "—"}
                    </div>
                    {request.patient_allergies && (
                      <div className="text-[11px] font-semibold text-red-600">
                        Dị ứng: {request.patient_allergies}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {request.priority === "URGENT" && (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                          KHẨN
                        </span>
                      )}
                      {Boolean(request.is_critical) && (
                        <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          NGUY KỊCH
                        </span>
                      )}
                      <span>{request.test_type}</span>
                    </div>
                    {request.preparation_note && (
                      <div className="text-[11px] text-amber-700 mt-0.5">
                        Lưu ý: {request.preparation_note}
                      </div>
                    )}
                    {request.reject_reason && request.status === "SAMPLE_REJECTED" && (
                      <div className="text-[11px] text-rose-700 mt-0.5">
                        Lý do từ chối: {request.reject_reason}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">{request.doctor_name || "—"}</td>
                  <td className="px-4 py-3 text-xs">
                    {request.created_at
                      ? new Date(request.created_at).toLocaleTimeString("vi-VN")
                      : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-medium ${
                        request.status === "REQUESTED"
                          ? "bg-amber-50 text-amber-800"
                          : request.status === "PROCESSING"
                            ? "bg-blue-50 text-blue-800"
                            : request.status === "COMPLETED"
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {{
                        REQUESTED: "Chờ tiếp nhận",
                        SAMPLE_COLLECTED: "Đã lấy mẫu",
                        PROCESSING: "Đang xử lý",
                        COMPLETED: "Đã hoàn thành",
                        SAMPLE_REJECTED: "Mẫu bị từ chối",
                        CANCELLED: "Đã hủy",
                      }[request.status] || request.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() =>
                        setLabRequestId(String(request.lab_request_id))
                      }
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      Chọn
                    </button>
                  </td>
                </tr>
              ))}
              {loadingRequests && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    Đang tải chỉ định hôm nay...
                  </td>
                </tr>
              )}
              {!loadingRequests &&
                !requestsError &&
                todayRequests.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Hôm nay chưa có chỉ định nào.
                    </td>
                  </tr>
                )}
            </tbody>
          </table>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
        >
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Bước 1 & 2: Tra cứu kết quả hoặc tiếp nhận xử lý chỉ định */}
      <form
        onSubmit={handleGetResult}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-sm"
      >
        <h2 className="font-bold text-slate-800 text-base">
          1. Tiếp nhận chỉ định & Tra cứu kết quả theo mã chỉ định
        </h2>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
          <label className="flex-1 text-sm font-semibold text-slate-700">
            Mã chỉ định xét nghiệm
            <input
              type="number"
              min="1"
              value={labRequestId}
              disabled={busy}
              onChange={(e) => selectRequest(e.target.value)}
              placeholder="Nhập mã chỉ định"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-sm"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={handleStartProcessing}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-purple-700 hover:bg-purple-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Play size={16} /> Tiếp nhận mẫu
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleRejectSample}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 px-4 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50"
          >
            <XCircle size={16} /> Từ chối mẫu
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#004282] hover:bg-[#003366] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Search size={16} /> Xem kết quả
          </button>
        </div>

        {selectedRequestObj && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
            <strong>Đối chiếu 2 định danh (BR6):</strong> Họ tên:{" "}
            <span className="font-bold">{selectedRequestObj.patient_name}</span> · Ngày sinh:{" "}
            <span className="font-bold">{selectedRequestObj.patient_dob || "—"}</span> · Mã BN:{" "}
            <span className="font-bold">#{selectedRequestObj.patient_id}</span>
            {selectedRequestObj.patient_allergies && (
              <span className="ml-2 font-bold text-red-700">
                · Dị ứng: {selectedRequestObj.patient_allergies}
              </span>
            )}
          </div>
        )}

        {fetchedResult && (
          <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 text-xs space-y-2">
            <div className="grid gap-2 sm:grid-cols-3 text-slate-700">
              <div>
                <strong>Mã kết quả:</strong> #{fetchedResult.result_id}
              </div>
              <div>
                <strong>KTV:</strong>{" "}
                {fetchedResult.lab_tech_name || `#${fetchedResult.lab_tech_id}`}
              </div>
              <div>
                <strong>Hoàn thành:</strong>{" "}
                {fetchedResult.completed_at
                  ? new Date(fetchedResult.completed_at).toLocaleString("vi-VN")
                  : "—"}
              </div>
            </div>
            {fetchedResult.attachment_url && (
              <div>
                <strong>Tệp đính kèm:</strong>{" "}
                <a
                  href={fetchedResult.attachment_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-700 underline"
                >
                  {fetchedResult.attachment_url}
                </a>
              </div>
            )}
          </div>
        )}
      </form>

      {/* Bước 3 & 4: Nhập mới (POST) hoặc Cập nhật (PUT) kết quả xét nghiệm */}
      <form
        onSubmit={handleCreateResult}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-sm"
      >
        <h2 className="font-bold text-slate-800 text-base">
          2. Phiếu kết quả cận lâm sàng
        </h2>

        <div className="grid gap-4 sm:grid-cols-3">
          <label className="text-sm font-semibold text-slate-700">
            Mã kỹ thuật viên
            <input
              type="number"
              value={labTechId}
              disabled
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-sm"
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Mã kết quả (tự động)
            <input
              type="number"
              min="1"
              value={resultId}
              disabled
              placeholder="Tự điền khi có kết quả"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-sm"
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Đường dẫn tệp đính kèm (nếu có)
            <input
              type="text"
              value={attachmentUrl}
              disabled={busy}
              onChange={(e) => setAttachmentUrl(e.target.value)}
              placeholder="https://..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-sm"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-800 cursor-pointer">
          <input
            type="checkbox"
            checked={isCritical}
            disabled={busy}
            onChange={(e) => setIsCritical(e.target.checked)}
          />
          <AlertTriangle size={16} />
          Đánh dấu KẾT QUẢ NGUY KỊCH (Critical Value — đẩy ưu tiên báo bác sĩ ngay theo BR7)
        </label>

        <LabResultFields
          key={labRequestId}
          value={resultJson}
          onChange={setResultJson}
          disabled={busy}
        />

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={busy || Boolean(resultId)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <PlusCircle size={16} /> Lưu kết quả mới
          </button>
          <button
            type="button"
            disabled={busy || !resultId}
            onClick={handleUpdateResult}
            className="inline-flex items-center gap-2 rounded-lg bg-[#004282] hover:bg-[#003366] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Save size={16} /> Lưu thay đổi
          </button>
        </div>
      </form>
    </div>
  );
}
