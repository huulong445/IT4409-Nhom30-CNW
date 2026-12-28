import { NavLink } from "react-router-dom";
import {
  CalendarDays,
  ClipboardList,
  FlaskConical,
  LayoutDashboard,
  UsersRound,
} from "lucide-react";

const tabs = [
  {
    to: "/patient",
    label: "Tổng quan",
    icon: LayoutDashboard,
    end: true,
  },
  {
    to: "/patient/appointments",
    label: "Lịch hẹn",
    icon: CalendarDays,
  },
  {
    to: "/patient/records",
    label: "Bệnh án",
    icon: ClipboardList,
  },
  {
    to: "/patient/lab-results",
    label: "Xét nghiệm",
    icon: FlaskConical,
  },
  {
    to: "/patient/results",
    label: "Kết quả",
    icon: ClipboardList,
  },
  {
    to: "/patient/family",
    label: "Người thân",
    icon: UsersRound,
  },
];

export default function PatientTabs() {
  return (
    <nav
      className="flex w-full flex-wrap gap-2"
      aria-label="Các mục thông tin bệnh nhân"
    >
      {tabs.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              isActive
                ? "bg-[#004282] text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-blue-50"
            }`
          }
        >
          <Icon size={17} /> {label}
        </NavLink>
      ))}
    </nav>
  );
}
