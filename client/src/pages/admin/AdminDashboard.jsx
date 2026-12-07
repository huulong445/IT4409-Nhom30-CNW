import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, Users, Building2, UserCheck, AlertCircle, Calendar, Pill } from "lucide-react";
import api from "../../services/api";

const number = (value) => value == null ? "—" : Number(value).toLocaleString("vi-VN");

export default function AdminDashboard() {
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setLoading(true);
    setError("");
    setData({});
    const requests = [
      ["overview", "/admin/statistics/overview", { threshold: 100 }, "thống kê tổng quan"],
      ["users", "/admin/users", {}, "tài khoản"],
      ["departments", "/admin/departments", { limit: 100, page: 1 }, "khoa/phòng"],
      ["schedules", "/admin/schedules", { limit: 20, page: 1 }, "lịch làm việc"],
    ];
    Promise.allSettled(requests.map(async ([, endpoint, params]) => {
      const { data: body } = await api.get(endpoint, { params, signal });
      if (!body?.success || body.data == null) throw new Error(body?.message || "Dữ liệu không hợp lệ");
      return body;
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
  }, [refresh]);

  const overview = data.overview?.data;
  const visits = overview?.visits;
  const medicines = overview?.medicines;
  const users = Array.isArray(data.users?.data) ? data.users.data : undefined;
  const cards = [
    { label: "Tổng lịch hẹn", count: visits?.total_appointments, icon: Calendar, to: "/admin/reports" },
    { label: "Đã khám", count: visits?.completed_visits, icon: UserCheck, to: "/admin/reports" },
    { label: "Chờ khám", count: visits?.pending, icon: Calendar, to: "/admin/reports" },
    { label: "Đang khám", count: visits?.in_progress, icon: Activity, to: "/admin/reports" },
    { label: "Đã hủy", count: visits?.cancelled, icon: Calendar, to: "/admin/reports" },
    { label: "Nhân viên", count: overview?.staff?.total, icon: Users, to: "/admin/staff" },
    { label: "Danh mục thuốc", count: medicines?.total, icon: Pill, to: "/admin/medicines" },
    { label: "Thuốc dưới ngưỡng 100", count: medicines?.low_stock, icon: Pill, to: "/admin/reports" },
    { label: "Thuốc hết hàng", count: medicines?.out_of_stock, icon: AlertCircle, to: "/admin/medicines" },
    { label: "Tài khoản", count: users?.length, icon: Users, to: "/admin/users" },
    { label: "Tài khoản bệnh nhân", count: users?.filter(u => u.role === "PATIENT").length, icon: UserCheck, to: "/admin/patients" },
    { label: "Tài khoản nhân viên", count: users?.filter(u => ["DOCTOR", "LAB_TECH", "RECEPTIONIST", "ADMIN"].includes(u.role)).length, icon: Activity, to: "/admin/staff" },
    { label: "Khoa/phòng", count: data.departments?.pagination?.total ?? data.departments?.data?.length, icon: Building2, to: "/admin/departments" },
    { label: "Ca trực phân công", count: data.schedules?.pagination?.total ?? data.schedules?.data?.length, icon: Calendar, to: "/admin/schedules" },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Activity className="text-[#004282]" /> Tổng quan quản trị
          </h1>
          <p className="mt-1 text-sm text-slate-500">Thống kê toàn bộ lịch hẹn, nhân sự, tài khoản và kho thuốc.</p>
        </div>
        <button type="button" onClick={() => setRefresh(v => v + 1)} disabled={loading} className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold text-[#004282] disabled:opacity-50">
          {loading ? "Đang tải..." : "Làm mới"}
        </button>
      </div>
      {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertCircle size={18} className="shrink-0" />{error}</div>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(card => (
          <Link key={card.label} to={card.to} className="rounded-2xl border bg-white p-5 shadow-sm hover:border-blue-300">
            <card.icon className="text-[#004282]" size={25} />
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">{card.label}</p>
            <p className="mt-2 text-3xl font-bold text-slate-900">{number(card.count)}</p>
          </Link>
        ))}
      </div>
      <section className="rounded-2xl border bg-white p-5">
        <h2 className="font-bold text-slate-800">Báo cáo chi tiết</h2>
        <p className="mt-2 text-sm text-slate-600">Xem lượt khám theo bác sĩ, nhân viên theo khoa/phòng và thuốc dưới ngưỡng tồn kho. Tổng lượt khám hoàn thành được tính theo ngày hẹn khám.</p>
        <Link to="/admin/reports" className="mt-4 inline-block rounded-lg bg-[#004282] px-4 py-2 text-sm font-semibold text-white">Xem thống kê</Link>
      </section>
    </div>
  );
}
