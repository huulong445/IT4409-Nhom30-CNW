import React, { useEffect, useState } from "react";
import api from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import StaffLeavePanel from "../../components/StaffLeavePanel";

const ReceptionistSchedule = () => {
  const { user } = useAuth();
  const [shifts, setShifts] = useState([]);
  const [message, setMessage] = useState("Đang tải lịch trực…");
  useEffect(() => {
    const controller = new AbortController();
    api.get("/leave-requests/schedules", { signal: controller.signal })
      .then(({ data }) => {
        setShifts(data.data);
        setMessage(data.data.length ? "" : "Chưa có ca trực được phân công.");
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage("Không tải được lịch trực. Vui lòng tải lại trang.");
      });
    return () => controller.abort();
  }, [user?.user_id]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Lịch Trực Quầy Tiếp Đón
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Nhân viên: <strong className="text-slate-700">{user?.name || user?.username}</strong>
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        {message && <p role="status">{message}</p>}
        {shifts.map(s => (
          <div key={s.staff_shift_id} className="flex flex-wrap gap-3 border-b py-3 text-sm">
            <strong>{s.work_date.split("-").reverse().join("/")}</strong>
            <span>{s.shift_name} · {s.start_time.slice(0,5)} – {s.end_time.slice(0,5)}</span>
            <span>{s.room_name}</span>
          </div>
        ))}
      </section>
      <StaffLeavePanel user={user} shifts={shifts} />
    </div>
  );
};

export default ReceptionistSchedule;
