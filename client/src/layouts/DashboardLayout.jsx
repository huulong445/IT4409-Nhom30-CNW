import React, { useState } from "react";
import { Outlet, useLocation, Navigate } from "react-router-dom";
import { Menu } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import Header from "../components/Header";
import Sidebar from "../components/Sidebar";
import Footer from "../components/Footer";

const DashboardLayout = () => {
  const location = useLocation();
  const { user, authChecking } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (authChecking)
    return <div className="p-6">Đang xác minh phiên đăng nhập...</div>;

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const routeRoles = {
    admin: "ADMIN",
    doctor: "DOCTOR",
    paraclinical: "LAB_TECH",
    receptionist: "RECEPTIONIST",
  };
  const roleHomes = {
    ADMIN: "/admin",
    DOCTOR: "/doctor",
    LAB_TECH: "/paraclinical",
    RECEPTIONIST: "/receptionist",
    PATIENT: "/patient",
  };
  const routeRole = routeRoles[location.pathname.split("/")[1]];
  const userRole = String(user.role || "").toUpperCase();

  if (!routeRole || userRole !== routeRole) {
    return <Navigate to={roleHomes[userRole] || "/"} replace />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f6f9]">
      <Header />
      <button
        type="button"
        onClick={() => setMobileMenuOpen(true)}
        className="lg:hidden flex min-h-[44px] items-center gap-2 border-b border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
      >
        <Menu size={20} />
        Menu
      </button>
      <div className="flex-1 flex w-full min-w-0">
        <div className="hidden lg:flex lg:shrink-0">
          <Sidebar />
        </div>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              type="button"
              aria-label="Đóng menu"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute inset-0 bg-slate-950/50"
            />
            <div className="relative h-full w-[min(86vw,320px)] bg-white shadow-2xl">
              <Sidebar mobile onClose={() => setMobileMenuOpen(false)} />
            </div>
          </div>
        )}
        <main className="min-w-0 flex-1 overflow-x-hidden p-4 md:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
      <Footer />
    </div>
  );
};

export default DashboardLayout;
