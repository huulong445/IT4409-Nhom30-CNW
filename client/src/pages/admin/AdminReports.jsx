import { useEffect, useState } from "react";
import { FileSpreadsheet, AlertCircle } from "lucide-react";
import api from "../../services/api";

const DEFAULT_FILTER = { from: "", to: "", threshold: "100" };
const ROLE_LABEL = { ADMIN: "Quản trị viên", DOCTOR: "Bác sĩ", LAB_TECH: "Kỹ thuật viên", RECEPTIONIST: "Lễ tân", PATIENT: "Bệnh nhân" };
const fmt = value => value == null ? "—" : Number(value).toLocaleString("vi-VN");
const inputClass = "mt-1 min-h-[44px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base";

function ReportTable({ title, columns, rows, rowKey, loading }) {
  return (
    <section className="min-w-0 rounded-2xl border bg-white p-5 shadow-sm">
      <h2 className="mb-4 font-bold text-slate-800">{title}</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
            <tr>{columns.map(col => <th scope="col" key={col.label} className="whitespace-nowrap px-3 py-3">{col.label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Array.isArray(rows) && rows.length > 0 ? rows.map(row => (
              <tr key={rowKey(row)} className="hover:bg-slate-50">
                {columns.map(col => <td key={col.label} className="px-3 py-3 text-slate-700">{col.value(row)}</td>)}
              </tr>
            )) : <tr><td colSpan={columns.length} className="px-3 py-6 text-center text-slate-500">{loading ? "Đang tải dữ liệu..." : Array.isArray(rows) ? "Không có dữ liệu trong phạm vi đã chọn." : "Chưa tải được dữ liệu."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function AdminReports() {
  const [draft, setDraft] = useState({ ...DEFAULT_FILTER });
  const [applied, setApplied] = useState({ ...DEFAULT_FILTER });
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const period = {};
    if (applied.from) period.from = applied.from;
    if (applied.to) period.to = applied.to;
    const threshold = Number(applied.threshold);
    setLoading(true);
    setError("");
    setData({});
    const requests = [
      ["overview", "/admin/statistics/overview", { ...period, threshold }, "tổng quan"],
      ["doctors", "/admin/statistics/doctors", period, "bác sĩ"],
      ["staff", "/admin/statistics/staff", {}, "nhân viên"],
      ["stock", "/admin/statistics/low-stock", { threshold }, "tồn kho"],
    ];
    Promise.allSettled(requests.map(async ([, endpoint, params]) => {
      const { data: body } = await api.get(endpoint, { params, signal });
      if (!body?.success || body.data == null) throw new Error(body?.message || "Dữ liệu không hợp lệ");
      return body.data;
    })).then(results => {
      if (signal.aborted) return;
      const next = {};
      const errors = [];
      results.forEach((result, i) => {
        const [key, , , label] = requests[i];
        if (result.status === "fulfilled") next[key] = result.value;
        else errors.push(`${label}: ${result.reason?.response?.data?.message || result.reason?.message || "Không tải được"}`);
      });
      setData(next);
      setError(errors.join("; "));
      setLoading(false);
    });
    return () => controller.abort();
  }, [applied]);

  function applyFilters(event) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setFormError("Từ ngày không được sau đến ngày.");
      return;
    }
    if (!/^\d+$/.test(draft.threshold) || Number(draft.threshold) > 2147483647) {
      setFormError("Ngưỡng tồn kho phải là số nguyên từ 0 đến 2147483647.");
      return;
    }
    setFormError("");
    setApplied({ ...draft, threshold: String(Number(draft.threshold)) });
  }

  function resetFilters() {
    setDraft({ ...DEFAULT_FILTER });
    setApplied({ ...DEFAULT_FILTER });
    setFormError("");
  }

  const visits = data.overview?.visits;
  const staff = data.staff ?? data.overview?.staff;
  const medicines = data.overview?.medicines;
  const metrics = [
    ["Tổng lịch hẹn", visits?.total_appointments], ["Đã khám", visits?.completed_visits],
    ["Chờ khám", visits?.pending], ["Đang khám", visits?.in_progress], ["Đã hủy", visits?.cancelled],
    ["Tổng nhân viên", staff?.total], ["Danh mục thuốc", medicines?.total],
    ["Thuốc dưới ngưỡng", medicines?.low_stock], ["Thuốc hết hàng", medicines?.out_of_stock],
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><FileSpreadsheet className="text-[#004282]" /> Thống kê & viện phí</h1>
        <p className="mt-1 text-sm text-slate-500">Báo cáo lượt khám, nhân sự và kho thuốc từ dữ liệu thực tế.</p>
      </div>
      <form onSubmit={applyFilters} className="rounded-2xl border bg-white p-5 shadow-sm">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <label className="text-sm font-medium text-slate-700">Từ ngày<input type="date" value={draft.from} onChange={e => setDraft(v => ({ ...v, from: e.target.value }))} className={inputClass} /></label>
          <label className="text-sm font-medium text-slate-700">Đến ngày<input type="date" value={draft.to} onChange={e => setDraft(v => ({ ...v, to: e.target.value }))} className={inputClass} /></label>
          <label className="text-sm font-medium text-slate-700">Ngưỡng tồn kho<input type="number" min="0" max="2147483647" step="1" required value={draft.threshold} onChange={e => setDraft(v => ({ ...v, threshold: e.target.value }))} className={inputClass} /></label>
        </div>
        {formError && <p role="alert" className="mt-3 text-sm text-red-700">{formError}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="submit" disabled={loading} className="min-h-[44px] rounded-lg bg-[#004282] px-4 py-2 text-base font-semibold text-white disabled:opacity-50">{loading ? "Đang tải..." : "Áp dụng / Làm mới"}</button>
          <button type="button" onClick={resetFilters} className="min-h-[44px] rounded-lg border px-4 py-2 text-base font-semibold text-slate-700">Đặt lại</button>
          <p className="text-xs text-slate-500">Ngày áp dụng cho lịch hẹn; nhân sự và tồn kho là số liệu hiện tại.</p>
        </div>
      </form>
      {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertCircle size={18} className="shrink-0" />{error}</div>}
      <p className="text-sm text-slate-600">Phạm vi lịch hẹn: {applied.from || "Không giới hạn"} – {applied.to || "Không giới hạn"}. Ngưỡng tồn kho: {fmt(applied.threshold)}.</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {metrics.map(([label, value]) => <div key={label} className="rounded-xl border bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-[#004282]">{fmt(value)}</p></div>)}
      </div>
      <ReportTable title="Thống kê lượt khám theo bác sĩ" rows={data.doctors} rowKey={r => r.doctor_id} loading={loading} columns={[
        { label: "Bác sĩ", value: r => r.doctor_name }, { label: "Khoa/phòng", value: r => r.department_name },
        { label: "Tổng lịch hẹn", value: r => fmt(r.total_appointments) }, { label: "Đã khám", value: r => fmt(r.completed_visits) },
      ]} />
      <div className="grid gap-4 lg:grid-cols-2">
        <ReportTable title="Nhân viên theo vai trò" rows={staff?.by_role} rowKey={r => r.role} loading={loading} columns={[
          { label: "Vai trò", value: r => ROLE_LABEL[r.role] || r.role }, { label: "Số nhân viên", value: r => fmt(r.total) },
        ]} />
        <ReportTable title="Nhân viên theo khoa/phòng" rows={staff?.by_department} rowKey={r => r.department_id} loading={loading} columns={[
          { label: "Khoa/phòng", value: r => r.department_name }, { label: "Số nhân viên", value: r => fmt(r.total) },
        ]} />
      </div>
      <ReportTable title="Cảnh báo tồn kho thuốc" rows={data.stock} rowKey={r => r.med_id} loading={loading} columns={[
        { label: "Tên thuốc", value: r => r.name }, { label: "Đơn vị", value: r => r.unit },
        { label: "Tồn kho", value: r => fmt(r.quantity) }, { label: "Thiếu so với ngưỡng", value: r => fmt(r.shortage) },
        { label: "Trạng thái", value: r => <span className={`whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold ${r.stock_status === "OUT_OF_STOCK" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>{r.stock_status === "OUT_OF_STOCK" ? "Hết hàng" : "Dưới ngưỡng"}</span> },
      ]} />
      <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">Chưa có API thống kê doanh thu hoặc chi trả BHYT trong phiên bản backend này.</p>
    </div>
  );
}
