import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  CreditCard,
  MapPin,
  Pencil,
  Phone,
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
  phone: "",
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

const validateForm = (form) => {
  const errors = {};
  const fullName = form.full_name.trim();
  const address = form.address.trim();
  const identityCard = form.identity_card.trim();
  const phone = form.phone.trim();

  if (!fullName) {
    errors.full_name = "Vui lòng nhập họ tên.";
  } else if (fullName.length > 100) {
    errors.full_name = "Họ tên không được vượt quá 100 ký tự.";
  }

  const parsedDob =
    /^\d{4}-\d{2}-\d{2}$/.test(form.dob)
      ? new Date(`${form.dob}T00:00:00.000Z`)
      : null;

  if (!form.dob) {
    errors.dob = "Vui lòng nhập ngày sinh.";
  } else if (
    !parsedDob ||
    Number.isNaN(parsedDob.getTime()) ||
    parsedDob.toISOString().slice(0, 10) !== form.dob ||
    form.dob > localDate()
  ) {
    errors.dob = "Ngày sinh không hợp lệ.";
  }

  if (!["MALE", "FEMALE", "OTHER"].includes(form.gender)) {
    errors.gender = "Vui lòng chọn giới tính.";
  }

  if (!address) {
    errors.address = "Vui lòng nhập địa chỉ.";
  } else if (address.length > 500) {
    errors.address = "Địa chỉ không được vượt quá 500 ký tự.";
  }

  if (!identityCard) {
    errors.identity_card = "Vui lòng nhập CCCD/VNeID.";
  } else if (!/^\d{12}$/.test(identityCard)) {
    errors.identity_card = "CCCD/VNeID phải gồm đúng 12 chữ số.";
  }

  if (phone && !/^\d{9,11}$/.test(phone)) {
    errors.phone = "Số điện thoại phải gồm 9-11 chữ số.";
  }

  return errors;
};

const inputClass = (hasError) =>
  `mt-1 w-full rounded-lg border px-3 py-2 ${
    hasError ? "border-red-400 bg-red-50" : "border-slate-300"
  }`;

const FieldError = ({ id, message }) =>
  message ? (
    <span id={id} className="mt-1 block text-xs text-red-600">
      {message}
    </span>
  ) : null;

const InfoValue = ({ value }) =>
  value ? (
    <span className="font-semibold text-slate-800">{value}</span>
  ) : (
    <span className="font-medium text-slate-400">Chưa cập nhật</span>
  );

const PatientProfileCard = ({
  patient,
  label,
  subtitle,
  accountPhone,
  onEdit,
}) => (
  <article className="relative rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    {onEdit && (
      <button
        type="button"
        onClick={() => onEdit(patient)}
        className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#004282] shadow-sm hover:bg-blue-50"
        aria-label={`Chỉnh sửa hồ sơ ${patient.full_name}`}
      >
        <Pencil size={14} /> Chỉnh sửa
      </button>
    )}
    <div className="mb-5 flex items-center gap-3">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#004282]">
        <UserRound size={23} />
      </div>
      <div>
        <h2 className="text-lg font-bold text-slate-900">{label}</h2>
        <p className="text-xs text-slate-500">{subtitle}</p>
      </div>
    </div>
    <div className="space-y-4">
      <div>
        <p className="text-xl font-bold text-slate-900">{patient.full_name}</p>
        <p className="mt-1 text-xs text-slate-500">
          Mã hồ sơ: {patient.patient_id}
        </p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="flex items-center gap-1 text-xs text-slate-500">
            <CalendarDays size={14} /> Ngày sinh
          </dt>
          <dd className="mt-1">
            <InfoValue value={patient.dob ? formatDate(patient.dob) : null} />
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs text-slate-500">Giới tính</dt>
          <dd className="mt-1">
            <InfoValue
              value={patient.gender ? genderLabel(patient.gender) : null}
            />
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
          <dt className="flex items-center gap-1 text-xs text-slate-500">
            <CreditCard size={14} /> CCCD/VNeID
          </dt>
          <dd className="mt-1">
            <InfoValue value={patient.identity_card} />
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
          <dt className="flex items-center gap-1 text-xs text-slate-500">
            <MapPin size={14} /> Địa chỉ
          </dt>
          <dd className="mt-1">
            <InfoValue value={patient.address} />
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
          <dt className="flex items-center gap-1 text-xs text-slate-500">
            <Phone size={14} /> Số điện thoại
          </dt>
          <dd className="mt-1">
            <InfoValue value={patient.phone || accountPhone} />
          </dd>
        </div>
      </dl>
    </div>
  </article>
);

export default function PatientFamily() {
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingPatient, setEditingPatient] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [fieldErrors, setFieldErrors] = useState({});
  const [accountPhone, setAccountPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");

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
        try {
          const profileResponse = await api.get("/users/profile");
          if (
            profileResponse.data?.success &&
            profileResponse.data?.data
          ) {
            if (!cancelled) {
              setAccountPhone(profileResponse.data.data.phone || "");
            }
          } else {
            throw new Error(
              profileResponse.data?.message ||
                "Không thể tải số điện thoại tài khoản.",
            );
          }
        } catch (profileError) {
          if (!cancelled) {
            setPhoneError(
              profileError.response?.data?.message ||
                profileError.message ||
                "Không thể tải số điện thoại tài khoản.",
            );
          }
        }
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

  const accountOwner = useMemo(() => {
    if (!patients.length) return null;
    return patients.reduce((oldest, patient) => {
      const oldestTime = new Date(oldest.created_at || 0).getTime();
      const patientTime = new Date(patient.created_at || 0).getTime();
      if (patientTime < oldestTime) return patient;
      if (
        patientTime === oldestTime &&
        Number(patient.patient_id) < Number(oldest.patient_id)
      ) {
        return patient;
      }
      return oldest;
    });
  }, [patients]);
  const relatives = useMemo(
    () =>
      accountOwner
        ? patients.filter(
            (patient) =>
              String(patient.patient_id) !== String(accountOwner.patient_id),
          )
        : [],
    [accountOwner, patients],
  );

  const openForm = () => {
    setError("");
    setSuccess("");
    setFieldErrors({});
    setEditingPatient(null);
    setForm(initialForm);
    setShowForm(true);
  };

  const openEditForm = (patient) => {
    setError("");
    setSuccess("");
    setFieldErrors({});
    setEditingPatient(patient);
    setForm({
      full_name: patient.full_name || "",
      dob: patient.dob ? String(patient.dob).slice(0, 10) : "",
      gender: patient.gender || "OTHER",
      address: patient.address || "",
      identity_card: patient.identity_card || "",
      phone: patient.phone || "",
    });
    setShowForm(true);
  };

  const closeForm = () => {
    if (!saving) {
      setFieldErrors({});
      setShowForm(false);
    }
  };

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const savePatient = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    const errors = validateForm(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const response = editingPatient
        ? await api.patch(`/patients/${editingPatient.patient_id}`, form)
        : await api.post("/patients", form);
      if (!response.data?.success || !response.data?.data?.patient_id) {
        throw new Error(
          response.data?.message ||
            (editingPatient
              ? "Không thể cập nhật hồ sơ người thân."
              : "Không thể tạo hồ sơ người thân."),
        );
      }
      const savedPatient = response.data.data;
      setPatients((current) =>
        editingPatient
          ? current.map((patient) =>
              String(patient.patient_id) ===
              String(savedPatient.patient_id)
                ? savedPatient
                : patient,
            )
          : [savedPatient, ...current],
      );
      setForm(initialForm);
      setEditingPatient(null);
      setShowForm(false);
      setSuccess(
        editingPatient
          ? `Đã cập nhật hồ sơ ${savedPatient.full_name}.`
          : `Đã thêm hồ sơ ${savedPatient.full_name}.`,
      );
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          (editingPatient
            ? "Không thể cập nhật hồ sơ người thân."
            : "Không thể tạo hồ sơ người thân."),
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
      {phoneError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
        >
          {phoneError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 items-start lg:grid-cols-2">
        {loading ? (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
            Đang tải hồ sơ chủ tài khoản...
          </p>
        ) : accountOwner ? (
          <PatientProfileCard
            patient={accountOwner}
            label="Chủ tài khoản"
            subtitle="Hồ sơ chính của tài khoản"
            accountPhone={accountPhone}
            onEdit={openEditForm}
          />
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Chưa có hồ sơ chủ tài khoản. Hãy thêm hồ sơ đầu tiên.
          </div>
        )}

        {loading ? (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
            Đang tải danh sách người thân...
          </p>
        ) : relatives.length ? (
          relatives.map((patient) => (
            <PatientProfileCard
              key={patient.patient_id}
              patient={patient}
              label="Người thân"
              subtitle="Hồ sơ người thân"
              accountPhone={accountPhone}
              onEdit={openEditForm}
            />
          ))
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
                {editingPatient ? "Chỉnh sửa người thân" : "Thêm người thân"}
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
            <form
              onSubmit={savePatient}
              noValidate
              className="grid gap-4 p-5 sm:grid-cols-2"
            >
              <label
                htmlFor="family-full-name"
                className="text-sm font-medium text-slate-700"
              >
                Họ tên <span className="text-red-500">*</span>
                <input
                  id="family-full-name"
                  name="full_name"
                  required
                  maxLength={100}
                  value={form.full_name}
                  onChange={(event) =>
                    updateField("full_name", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.full_name)}
                  aria-describedby={
                    fieldErrors.full_name ? "family-full-name-error" : undefined
                  }
                  className={inputClass(fieldErrors.full_name)}
                />
                <FieldError
                  id="family-full-name-error"
                  message={fieldErrors.full_name}
                />
              </label>
              <label
                htmlFor="family-dob"
                className="text-sm font-medium text-slate-700"
              >
                Ngày sinh <span className="text-red-500">*</span>
                <input
                  id="family-dob"
                  name="dob"
                  required
                  type="date"
                  max={localDate()}
                  value={form.dob}
                  onChange={(event) => updateField("dob", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.dob)}
                  aria-describedby={
                    fieldErrors.dob ? "family-dob-error" : undefined
                  }
                  className={inputClass(fieldErrors.dob)}
                />
                <FieldError
                  id="family-dob-error"
                  message={fieldErrors.dob}
                />
              </label>
              <label
                htmlFor="family-gender"
                className="text-sm font-medium text-slate-700"
              >
                Giới tính <span className="text-red-500">*</span>
                <select
                  id="family-gender"
                  name="gender"
                  value={form.gender}
                  onChange={(event) =>
                    updateField("gender", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.gender)}
                  aria-describedby={
                    fieldErrors.gender ? "family-gender-error" : undefined
                  }
                  className={inputClass(fieldErrors.gender)}
                >
                  <option value="MALE">Nam</option>
                  <option value="FEMALE">Nữ</option>
                  <option value="OTHER">Khác</option>
                </select>
                <FieldError
                  id="family-gender-error"
                  message={fieldErrors.gender}
                />
              </label>
              <label
                htmlFor="family-address"
                className="text-sm font-medium text-slate-700"
              >
                Địa chỉ <span className="text-red-500">*</span>
                <input
                  id="family-address"
                  name="address"
                  maxLength={500}
                  required
                  value={form.address}
                  onChange={(event) =>
                    updateField("address", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.address)}
                  aria-describedby={
                    fieldErrors.address ? "family-address-error" : undefined
                  }
                  className={inputClass(fieldErrors.address)}
                />
                <FieldError
                  id="family-address-error"
                  message={fieldErrors.address}
                />
              </label>
              <label
                htmlFor="family-identity-card"
                className="text-sm font-medium text-slate-700"
              >
                CCCD/VNeID <span className="text-red-500">*</span>
                <input
                  id="family-identity-card"
                  name="identity_card"
                  required
                  inputMode="numeric"
                  pattern="[0-9]{12}"
                  minLength={12}
                  maxLength={12}
                  title="CCCD phải gồm đúng 12 chữ số"
                  value={form.identity_card}
                  onChange={(event) =>
                    updateField("identity_card", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.identity_card)}
                  aria-describedby={
                    fieldErrors.identity_card
                      ? "family-identity-card-error"
                      : undefined
                  }
                  className={inputClass(fieldErrors.identity_card)}
                />
                <FieldError
                  id="family-identity-card-error"
                  message={fieldErrors.identity_card}
                />
              </label>
              <label
                htmlFor="family-phone"
                className="text-sm font-medium text-slate-700"
              >
                Số điện thoại
                <input
                  id="family-phone"
                  name="phone"
                  inputMode="tel"
                  minLength={9}
                  maxLength={11}
                  value={form.phone}
                  onChange={(event) => updateField("phone", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.phone)}
                  aria-describedby={
                    fieldErrors.phone ? "family-phone-error" : undefined
                  }
                  className={inputClass(fieldErrors.phone)}
                />
                <FieldError
                  id="family-phone-error"
                  message={fieldErrors.phone}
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
