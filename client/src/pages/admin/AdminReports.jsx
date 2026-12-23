import { useEffect, useState } from "react";
import { FileSpreadsheet, AlertCircle } from "lucide-react";
import api from "../../services/api";
import ReportBarChart from "./ReportBarChart";

const DEFAULT_FILTER = { from: "", to: "", threshold: "100" };
const ROLE_LABEL = { ADMIN: "Quản trị viên", DOCTOR: "Bác sĩ", LAB_TECH: "Kỹ thuật viên", RECEPTIONIST: "Lễ tân", PATIENT: "Bệnh nhân" };
const VISIT_STATUSES = [
  ["completed_visits", "Đã khám"],
  ["pending", "Chờ khám"],
  ["in_progress", "Đang khám"],
  ["cancelled", "Đã hủy"],
];
const DOCTOR_CHART_LIMIT = 8;
const fmt = value => value == null ? "—" : Number(value).toLocaleString("vi-VN");
const formatDate = value => value ? value.split("-").reverse().join("/") : "Không giới hạn";
const inputClass = "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";

function ReportTable({ title, columns, rows, rowKey, loading }) {
  return (
    <section className="min-w-0 rounded-2xl border bg-white p-4 shadow-sm sm:p-5">
      <h2 className="mb-4 font-bold text-slate-800">{title}</h2>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={title}>
        <table className="w-full text-left text-sm">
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

  function loadReports(filters) {
    setLoading(true);
    setError("");
    setData({});
    setApplied(filters);
  }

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
    loadReports({ ...draft, threshold: String(Number(draft.threshold)) });
  }

  function resetFilters() {
    setDraft({ ...DEFAULT_FILTER });
    loadReports({ ...DEFAULT_FILTER });
    setFormError("");
  }

  const visits = data.overview?.visits;
  const staff = data.staff ?? data.overview?.staff;
  const medicines = data.overview?.medicines;
  const visitBars = visits && VISIT_STATUSES.map(([id, label]) => ({ id, label, value: visits[id] }));
  // API trả về danh sách giảm dần theo lượt khám đã hoàn thành.
  const doctorBars = data.doctors?.slice(0, DOCTOR_CHART_LIMIT).map(row => ({
    id: row.doctor_id,
    label: row.department_name ? `${row.doctor_name} · ${row.department_name}` : row.doctor_name,
    value: row.completed_visits,
  }));
  const staffBars = staff?.by_role?.map(row => ({
    id: row.role,
    label: ROLE_LABEL[row.role] || row.role,
    value: row.total,
  }));
  const metrics = [
    ["Tổng lịch hẹn", visits?.total_appointments],
    ...VISIT_STATUSES.map(([id, label]) => [label, visits?.[id]]),
    ["Tổng nhân viên", staff?.total], ["Danh mục thuốc", medicines?.total],
    ["Thuốc dưới ngưỡng", medicines?.low_stock], ["Thuốc hết hàng", medicines?.out_of_stock],
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900 sm:text-2xl"><FileSpreadsheet aria-hidden="true" className="shrink-0 text-[#004282]" /> Thống kê & viện phí</h1>
        <p className="mt-1 text-sm text-slate-500">Báo cáo lượt khám, nhân sự và kho thuốc từ dữ liệu thực tế.</p>
      </div>
      <form onSubmit={applyFilters} aria-label="Bộ lọc thống kê" className="rounded-2xl border bg-white p-4 shadow-sm sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label className="min-w-0 text-sm font-medium text-slate-700">Từ ngày<input type="date" value={draft.from} onChange={e => setDraft(v => ({ ...v, from: e.target.value }))} className={inputClass} /></label>
          <label className="min-w-0 text-sm font-medium text-slate-700">Đến ngày<input type="date" value={draft.to} onChange={e => setDraft(v => ({ ...v, to: e.target.value }))} className={inputClass} /></label>
          <label className="min-w-0 text-sm font-medium text-slate-700">Ngưỡng tồn kho<input type="number" min="0" max="2147483647" step="1" required value={draft.threshold} onChange={e => setDraft(v => ({ ...v, threshold: e.target.value }))} className={inputClass} /></label>
        </div>
        {formError && <p role="alert" className="mt-3 text-sm text-red-700">{formError}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-3">
          <button type="submit" disabled={loading} className="min-h-11 rounded-lg bg-[#004282] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{loading ? "Đang tải..." : "Áp dụng"}</button>
          <button type="button" onClick={resetFilters} className="min-h-11 rounded-lg border px-4 py-2 text-sm font-semibold text-slate-700">Đặt lại</button>
        </div>
        <p className="mt-3 text-xs text-slate-600">Khoảng ngày lọc lịch hẹn. Ngưỡng áp dụng cho tồn kho hiện tại.</p>
      </form>
      {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertCircle size={18} className="shrink-0" />{error}</div>}
      <p role="status" className="text-sm text-slate-600">Phạm vi lịch hẹn: {formatDate(applied.from)} – {formatDate(applied.to)}. Ngưỡng tồn kho: {fmt(applied.threshold)}.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {metrics.map(([label, value]) => <div key={label} className="rounded-xl border bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-[#004282]">{fmt(value)}</p></div>)}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <ReportBarChart title="Lịch hẹn theo trạng thái" bars={visitBars} loading={loading} formatCount={fmt} />
        <ReportBarChart title="Nhân sự theo vai trò" bars={staffBars} loading={loading} formatCount={fmt} />
      </div>
      <ReportBarChart
        title="Lượt khám hoàn thành theo bác sĩ"
        description={data.doctors?.length > DOCTOR_CHART_LIMIT ? `Hiển thị ${DOCTOR_CHART_LIMIT} bác sĩ có số lượt khám cao nhất. Xem đầy đủ trong bảng bên dưới.` : undefined}
        bars={doctorBars}
        loading={loading}
        formatCount={fmt}
      />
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
