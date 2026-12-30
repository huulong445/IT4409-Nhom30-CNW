import { useState } from "react";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  HeartPulse,
  Phone,
  MapPin,
  LogIn,
  UserPlus,
  LogOut,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import PatientTabs from "../components/PatientTabs";
import PatientNotificationModal from "../components/PatientNotificationModal";
import usePatientNotifications from "../hooks/usePatientNotifications";

export default function PatientLayout() {
  const { user, logout, authChecking } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [notificationOpen, setNotificationOpen] = useState(false);
  const isPatient = String(user?.role || "").toUpperCase() === "PATIENT";
  const {
    events,
    loading: notificationsLoading,
    error: notificationsError,
    hasUnread,
    notice,
    dismissNotice,
    markAsSeen,
  } = usePatientNotifications(isPatient ? user?.user_id : null);
  const patientHomeRoutes = [
    "/patient",
    "/patient/appointments",
    "/patient/records",
    "/patient/lab-results",
  ];
  const showTabsInLayout =
    !authChecking &&
    user?.role === "PATIENT" &&
    !patientHomeRoutes.includes(location.pathname);

  const handleLogout = async () => {
    const result = await logout();
    if (!result.success) {
      window.alert(result.message);
      return;
    }
    navigate("/login?role=patient", { replace: true });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800">
      <header className="bg-[#004282] text-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/patient"
              className="flex min-w-0 items-center gap-3 group"
              title="Về Cổng Bệnh Nhân"
            >
              <div className="bg-white/15 rounded-xl p-2 group-hover:scale-105 transition-transform">
                <HeartPulse size={28} />
              </div>

              <div className="min-w-0">
                <h1 className="truncate font-bold text-base md:text-xl group-hover:text-blue-100 transition">
                  BỆNH VIỆN BÁCH KHOA
                </h1>
                <p className="text-blue-100 text-xs md:text-sm">
                  Cổng thông tin dành cho người bệnh
                </p>
              </div>
            </Link>

            {authChecking ? (
              <span className="text-xs text-blue-100">Đang xác minh...</span>
            ) : user ? (
              <div className="flex items-center gap-2.5">
                <Link
                  to="/"
                  className="inline-flex items-center rounded-lg px-3 py-2 text-sm font-medium text-blue-100 transition hover:bg-white/10 hover:text-white"
                >
                  Trang chủ
                </Link>
                {isPatient && (
                  <button
                    type="button"
                    onClick={() => {
                      setNotificationOpen(true);
                      markAsSeen();
                    }}
                    className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-blue-100 transition hover:bg-white/10 hover:text-white"
                    title="Thông báo của tôi"
                    aria-label="Mở thông báo của tôi"
                  >
                    <Bell size={20} />
                    {hasUnread && (
                      <span
                        aria-label="Có thông báo mới"
                        className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-[#004282] bg-red-500"
                      />
                    )}
                  </button>
                )}
                <Link
                  to="/patient/profile"
                  className="flex items-center gap-2 bg-white/15 px-3 py-1.5 rounded-xl border border-white/20 hover:bg-white/20 transition"
                  title="Mở hồ sơ cá nhân"
                >
                  {user.avatar ? (
                    <img
                      src={user.avatar}
                      alt={user.fullName || user.username}
                      className="w-7 h-7 rounded-full object-cover border border-white/40"
                    />
                  ) : (
                    <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/40 bg-white/20 font-bold">
                      {(user.fullName || user.username || "?").charAt(0)}
                    </span>
                  )}
                  <div className="text-left hidden sm:block">
                    <div className="text-xs font-bold text-white leading-tight">
                      {user.fullName}
                    </div>
                    <div className="text-[10px] text-blue-200">
                      {user.role === "PATIENT"
                        ? user.patientId || "Bệnh nhân"
                        : user.departmentName || user.role}
                    </div>
                  </div>
                </Link>

                <button
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600/80 hover:bg-red-600 text-white text-xs font-semibold transition"
                  title="Đăng xuất"
                >
                  <LogOut size={15} />
                  <span className="hidden md:inline">Đăng xuất</span>
                </button>
              </div>
            ) : (
              <>
                <Link
                  to="/login?role=patient"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-white/30 text-sm font-semibold hover:bg-white/10 transition"
                >
                  <LogIn size={17} />
                  Đăng nhập
                </Link>

                <Link
                  to="/patient/register"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-white text-[#004282] rounded-lg text-sm font-semibold hover:bg-blue-50 transition"
                >
                  <UserPlus size={17} />
                  Đăng ký
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {showTabsInLayout && (
        <div className="mx-auto w-full max-w-7xl px-4 py-4">
          <PatientTabs />
        </div>
      )}

      <main className="flex-1 w-full">
        <Outlet />
      </main>

      {isPatient && notice && !notificationOpen && (
        <aside role="status" className="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-sm rounded-xl border border-blue-200 bg-white p-4 shadow-lg sm:left-auto sm:right-6">
          <strong className="text-sm text-blue-900">{notice.title}</strong>
          <div className="mt-2 flex gap-5 text-sm">
            <button type="button" className="font-semibold text-blue-700" onClick={() => {
              setNotificationOpen(true);
              markAsSeen();
            }}>Xem thông báo</button>
            <button type="button" className="text-slate-600" onClick={dismissNotice}>Đóng</button>
          </div>
        </aside>
      )}
      {isPatient && (
        <PatientNotificationModal
          isOpen={notificationOpen}
          onClose={() => setNotificationOpen(false)}
          events={events}
          loading={notificationsLoading}
          error={notificationsError}
        />
      )}

      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 py-6 text-sm text-slate-500 flex flex-col md:flex-row justify-between gap-3">
          <span>© 2026 - Hệ thống quản lý khám chữa bệnh</span>

          <div className="flex flex-wrap gap-4">
            <span className="flex items-center gap-1">
              <MapPin size={15} />
              Hà Nội, Việt Nam
            </span>
            <span className="flex items-center gap-1">
              <Phone size={15} />
              Trung tâm hỗ trợ
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
