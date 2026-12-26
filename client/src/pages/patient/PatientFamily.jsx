import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  CreditCard,
  Plus,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import api from "../../services/api";

const initialForm = {
  full_name: "",
  dob: "",
  gender: "OTHER",
  address: "",
  identity_card: "",
  insurance_number: "",
};

const formatDate = (value) => {
  if (!value) return "—";
  const [year, month, day] = String(value).slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : "—";
};

const genderLabel = (gender) =>
  gender === "MALE" ? "Nam" : gender === "FEMALE" ? "Nữ" : "Khác";

const localDate = () => {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
};

export default function PatientFamily() {
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(initialForm);

  useEffect(() => {
    let cancelled = false;
    const loadPatients = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await api.get("/patients");
        if (!response.data?.success || !Array.isArray(response.data.data)) {
          throw new Error(
            response.data?.message || "Phản hồi danh sách hồ sơ không hợp lệ.",
          );
        }
        if (!cancelled) setPatients(response.data.data);
      } catch (requestError) {
        if (!cancelled) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              "Không thể tải danh sách người thân.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadPatients();
    return () => {
      cancelled = true;
    };
  }, []);

  const accountOwner = patients[0] || null;
  const relatives = useMemo(
    () => (accountOwner ? patients.slice(1) : []),
    [accountOwner, patients],
  );

  const openForm = () => {
    setError("");
    setSuccess("");
    setShowForm(true);
  };

  const closeForm = () => {
    if (!saving) setShowForm(false);
  };

  const createPatient = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await api.post("/patients", form);
      if (!response.data?.success || !response.data?.data?.patient_id) {
        throw new Error(
          response.data?.message || "Không thể tạo hồ sơ người thân.",
        );
      }
      const newPatient = response.data.data;
      setPatients((current) =>
        current.length
          ? [current[0], newPatient, ...current.slice(1)]
          : [newPatient],
      );
      setForm(initialForm);
      setShowForm(false);
      setSuccess(`Đã thêm hồ sơ ${newPatient.full_name}.`);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          "Không thể tạo hồ sơ người thân.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 md:py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#005baa]">
            <UsersRound size={18} /> Quản lý gia đình
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900 md:text-3xl">
            Người thân
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Quản lý hồ sơ chủ tài khoản và các người thân được tạo trong cùng
            tài khoản.
          </p>
        </div>
        <button
          type="button"
          onClick={openForm}
          className="inline-flex items-center gap-2 rounded-xl bg-[#004282] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#00336a]"
        >
          <Plus size={18} /> Thêm thành viên
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
          {success}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#004282]">
              <UserRound size={23} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Chủ tài khoản</h2>
              <p className="text-xs text-slate-500">Hồ sơ chính của tài khoản</p>
            </div>
          </div>

          {loading ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              Đang tải hồ sơ chủ tài khoản...
            </p>
          ) : accountOwner ? (
            <div className="space-y-4">
              <div>
                <p className="text-xl font-bold text-slate-900">
                  {accountOwner.full_name}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Mã hồ sơ: {accountOwner.patient_id}
                </p>
              </div>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <dt className="flex items-center gap-1 text-xs text-slate-500">
                    <CalendarDays size={14} /> Ngày sinh
                  </dt>
                  <dd className="mt-1 font-semibold text-slate-800">
                    {formatDate(accountOwner.dob)}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <dt className="text-xs text-slate-500">Giới tính</dt>
                  <dd className="mt-1 font-semibold text-slate-800">
                    {genderLabel(accountOwner.gender)}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
                  <dt className="flex items-center gap-1 text-xs text-slate-500">
                    <CreditCard size={14} /> CCCD/VNeID
                  </dt>
                  <dd className="mt-1 font-semibold text-slate-800">
                    {accountOwner.identity_card || "Chưa cập nhật"}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              Chưa có hồ sơ chủ tài khoản. Hãy thêm hồ sơ đầu tiên.
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Người thân</h2>
              <p className="text-xs text-slate-500">
                {relatives.length} hồ sơ người thân
              </p>
            </div>
            <button
              type="button"
              onClick={openForm}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-[#004282] hover:bg-blue-50"
            >
              <Plus size={15} /> Thêm thành viên
            </button>
          </div>

          {loading ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              Đang tải danh sách người thân...
            </p>
          ) : relatives.length ? (
            <div className="space-y-3">
              {relatives.map((patient) => (
                <div
                  key={patient.patient_id}
                  className="flex items-start gap-3 rounded-xl border border-slate-200 p-4"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[#004282]">
                    <UserRound size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900">{patient.full_name}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Mã hồ sơ: {patient.patient_id} · {genderLabel(patient.gender)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Ngày sinh: {formatDate(patient.dob)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center">
              <p className="text-sm text-slate-600">Chưa có người thân nào</p>
              <button
                type="button"
                onClick={openForm}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#004282] px-4 py-2 text-sm font-semibold text-white"
              >
                <Plus size={16} /> Thêm người thân đầu tiên
              </button>
            </div>
          )}
        </section>
      </div>

      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="family-form-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 p-5">
              <h2 id="family-form-title" className="text-lg font-bold text-slate-900">
                Thêm người thân
              </h2>
              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="Đóng"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={createPatient} className="grid gap-4 p-5 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                Họ tên *
                <input
                  required
                  maxLength={100}
                  value={form.full_name}
                  onChange={(event) => setForm({ ...form, full_name: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Ngày sinh *
                <input
                  required
                  type="date"
                  max={localDate()}
                  value={form.dob}
                  onChange={(event) => setForm({ ...form, dob: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Giới tính *
                <select
                  value={form.gender}
                  onChange={(event) => setForm({ ...form, gender: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="MALE">Nam</option>
                  <option value="FEMALE">Nữ</option>
                  <option value="OTHER">Khác</option>
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">
                Địa chỉ *
                <input
                  maxLength={500}
                  required
                  value={form.address}
                  onChange={(event) => setForm({ ...form, address: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                CCCD/VNeID *
                <input
                  required
                  inputMode="numeric"
                  pattern="[0-9]{12}"
                  minLength={12}
                  maxLength={12}
                  title="CCCD phải gồm đúng 12 chữ số"
                  value={form.identity_card}
                  onChange={(event) => setForm({ ...form, identity_card: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Mã BHYT
                <input
                  maxLength={20}
                  value={form.insurance_number}
                  onChange={(event) => setForm({ ...form, insurance_number: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#004282] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {saving ? "Đang lưu..." : "Lưu hồ sơ"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
