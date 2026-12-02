import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  FlaskConical,
  HeartPulse,
  LayoutDashboard,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';

const PATIENT_DATA_ENDPOINTS = {
  appointments: '/patients/appointments',
  records: '/patients/medical-records',
  results: '/patients/lab-results',
};

const features = [
  {
    id: 'booking',
    title: 'Đặt lịch khám',
    description: 'Chọn hồ sơ bệnh nhân, bác sĩ và thời gian khám.',
    icon: CalendarPlus,
  },
  {
    id: 'appointments',
    title: 'Lịch khám của tôi',
    description: 'Theo dõi lịch hẹn và trạng thái khám của các hồ sơ.',
    icon: CalendarDays,
  },
  {
    id: 'records',
    title: 'Hồ sơ bệnh án',
    description: 'Tra cứu chẩn đoán và ghi chú sau mỗi lần khám.',
    icon: ClipboardList,
  },
  {
    id: 'results',
    title: 'Kết quả xét nghiệm',
    description: 'Theo dõi chỉ định và xem kết quả đã hoàn tất.',
    icon: FlaskConical,
  },
];

const appointmentStatusLabels = {
  PENDING: 'Chờ khám',
  IN_PROGRESS: 'Đang khám',
  COMPLETED: 'Đã khám',
  CANCELLED: 'Đã hủy',
};

const labStatusLabels = {
  REQUESTED: 'Đã tiếp nhận',
  PROCESSING: 'Đang xử lý',
  COMPLETED: 'Đã có kết quả',
  CANCELLED: 'Đã hủy',
};

const formatDate = (value) => {
  if (!value) return '—';
  const [year, month, day] = String(value).slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : '—';
};

const formatTime = (value) => (value ? String(value).slice(0, 5) : '—');

const statusClass = (status) => {
  if (status === 'COMPLETED') return 'bg-emerald-50 text-emerald-700';
  if (status === 'CANCELLED') return 'bg-red-50 text-red-700';
  if (status === 'IN_PROGRESS' || status === 'PROCESSING') return 'bg-blue-50 text-blue-700';
  return 'bg-amber-50 text-amber-700';
};

const formatResultData = (value) => {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value !== 'string') return JSON.stringify(value, null, 2);

  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
};

const getSafeAttachmentUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, window.location.origin);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

export default function PatientHome() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [profile, setProfile] = useState(null);
  const [profileStatus, setProfileStatus] = useState('idle');
  const [profileError, setProfileError] = useState('');
  const [patientData, setPatientData] = useState({
    appointments: [],
    records: [],
    results: [],
  });
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [dataRefresh, setDataRefresh] = useState(0);

  const isPatient = String(user?.role || '').toUpperCase() === 'PATIENT';
  const isPatientDataTab = Object.hasOwn(PATIENT_DATA_ENDPOINTS, activeTab);

  const loadProfile = useCallback(async () => {
    setProfile(null);
    setProfileError('');

    if (!user) {
      setProfileStatus('guest');
      return;
    }
    if (!isPatient) {
      setProfileStatus('wrong-role');
      return;
    }
    if (!localStorage.getItem('token')) {
      setProfileStatus('demo');
      return;
    }

    setProfileStatus('loading');
    try {
      const response = await api.get('/users/profile');
      if (!response.data?.success || !response.data?.data) {
        throw new Error(response.data?.message || 'Phản hồi API không hợp lệ.');
      }
      const data = response.data.data;
      if (String(data.role || '').toUpperCase() !== 'PATIENT') {
        throw new Error('Tài khoản xác thực không có vai trò PATIENT.');
      }
      setProfile(data);
      setProfileStatus('success');
    } catch (error) {
      setProfileStatus('error');
      setProfileError(
        error.response?.data?.message || error.message || 'Không thể lấy thông tin tài khoản.'
      );
    }
  }, [user?.user_id, user?.id, user?.role, isPatient]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    const endpoint = PATIENT_DATA_ENDPOINTS[activeTab];
    if (!endpoint || !isPatient) return undefined;

    let cancelled = false;
    const loadPatientData = async () => {
      setDataLoading(true);
      setDataError('');
      try {
        const response = await api.get(endpoint);
        if (!response.data?.success || !Array.isArray(response.data.data)) {
          throw new Error(response.data?.message || 'Phản hồi dữ liệu bệnh nhân không hợp lệ.');
        }
        if (!cancelled) {
          setPatientData((current) => ({ ...current, [activeTab]: response.data.data }));
        }
      } catch (error) {
        if (!cancelled) {
          setDataError(
            error.response?.data?.message || error.message || 'Không thể tải dữ liệu bệnh nhân.'
          );
        }
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    };

    loadPatientData();
    return () => {
      cancelled = true;
    };
  }, [activeTab, dataRefresh, isPatient, user?.id, user?.user_id]);

  const retryPatientData = () => setDataRefresh((current) => current + 1);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 md:py-10 space-y-6">
      <div>
        <div className="flex items-center gap-2 text-[#005baa] text-xs font-bold uppercase tracking-wider">
          <HeartPulse size={18} /> Cổng thông tin người bệnh
        </div>
        <h1 className="mt-2 text-2xl md:text-3xl font-extrabold text-slate-900">
          Chăm sóc sức khỏe thuận tiện hơn
        </h1>
        <p className="mt-2 text-sm text-slate-600 max-w-3xl">
          Xem các chức năng dành cho bệnh nhân. Dữ liệu y tế chỉ được hiển thị khi
          backend cung cấp API và tài khoản có quyền truy cập phù hợp.
        </p>
      </div>

      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Các mục thông tin bệnh nhân">
        {[
          { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
          { id: 'appointments', label: 'Lịch hẹn', icon: CalendarDays },
          { id: 'records', label: 'Bệnh án', icon: ClipboardList },
          { id: 'results', label: 'Xét nghiệm', icon: FlaskConical },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            aria-current={activeTab === id ? 'page' : undefined}
            className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === id
                ? 'bg-[#004282] text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-blue-50'
            }`}
          >
            <Icon size={17} /> {label}
          </button>
        ))}
      </nav>

      {activeTab === 'overview' && (
        <>
          <section className="rounded-2xl bg-gradient-to-r from-[#004282] to-[#0872b7] p-6 md:p-9 text-white shadow-lg">
            <div className="flex items-start gap-4">
              <HeartPulse size={44} className="hidden sm:block shrink-0 text-blue-200" />
              <div>
                <p className="text-blue-100 text-sm font-medium">Hệ thống y tế Bách Khoa</p>
                <h2 className="mt-1 text-xl md:text-2xl font-bold">
                  Xin chào, {profile?.username || (isPatient ? user?.username : null) || 'Quý người bệnh'}!
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-blue-100">
                  Đặt lịch khám, theo dõi lịch hẹn và tra cứu thông tin bệnh án, xét nghiệm
                  được liên kết với hồ sơ bệnh nhân thuộc tài khoản của bạn.
                </p>
                <Link
                  to="/patient/booking"
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-[#004282] shadow-sm hover:bg-blue-50"
                >
                  <CalendarPlus size={18} /> Đặt lịch khám <ArrowRight size={17} />
                </Link>
              </div>
            </div>
          </section>

          <div>
            <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-800">
              <Activity size={20} className="text-[#004282]" /> Tiện ích dành cho người bệnh
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {features.map(({ id, title, description, icon: Icon }) => (
                id === 'booking' ? (
                  <Link
                    key={id}
                    to="/patient/booking"
                    className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md"
                  >
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[#004282]">
                      <Icon size={24} />
                    </div>
                    <h4 className="font-bold text-slate-900">{title}</h4>
                    <p className="mt-2 min-h-12 text-xs leading-relaxed text-slate-500">{description}</p>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#005baa]">
                      Đặt khám <ArrowRight size={14} />
                    </span>
                  </Link>
                ) : (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md"
                  >
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[#004282]">
                      <Icon size={24} />
                    </div>
                    <h4 className="font-bold text-slate-900">{title}</h4>
                    <p className="mt-2 min-h-12 text-xs leading-relaxed text-slate-500">{description}</p>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#005baa]">
                      Mở dữ liệu <ArrowRight size={14} />
                    </span>
                  </button>
                )
              ))}
            </div>
          </div>
        </>
      )}

      {isPatientDataTab && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {activeTab === 'appointments'
                  ? 'Lịch hẹn khám bệnh'
                  : activeTab === 'records'
                    ? 'Hồ sơ bệnh án'
                    : 'Chỉ định và kết quả xét nghiệm'}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Dữ liệu từ tất cả hồ sơ bệnh nhân thuộc tài khoản của bạn.
              </p>
            </div>
            <button
              type="button"
              onClick={retryPatientData}
              disabled={dataLoading || !isPatient}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={15} /> Làm mới
            </button>
          </div>

          {!isPatient ? (
            <p role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
              Chức năng này chỉ dành cho tài khoản bệnh nhân.
            </p>
          ) : dataLoading ? (
            <p role="status" className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">
              Đang tải dữ liệu...
            </p>
          ) : dataError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <p>{dataError}</p>
              <button type="button" onClick={retryPatientData} className="mt-2 font-semibold underline">
                Thử tải lại
              </button>
            </div>
          ) : patientData[activeTab].length === 0 ? (
            <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">
              Chưa có dữ liệu để hiển thị.
            </p>
          ) : activeTab === 'appointments' ? (
            <div className="grid gap-3 md:grid-cols-2">
              {patientData.appointments.map((appointment) => (
                <article key={appointment.appointment_id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-slate-900">{appointment.patient_name}</h3>
                      <p className="mt-1 text-xs text-slate-500">Mã lịch hẹn #{appointment.appointment_id}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(appointment.status)}`}>
                      {appointmentStatusLabels[appointment.status] || appointment.status}
                    </span>
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-xs text-slate-500">Ngày, giờ khám</dt>
                      <dd className="mt-1 font-medium text-slate-800">
                        {formatDate(appointment.appointment_date)} · {formatTime(appointment.appointment_time)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Bác sĩ</dt>
                      <dd className="mt-1 font-medium text-slate-800">{appointment.doctor_name}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-xs text-slate-500">Khoa · Phòng</dt>
                      <dd className="mt-1 font-medium text-slate-800">
                        {appointment.department_name || '—'} · {appointment.room_name || '—'}
                      </dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
          ) : activeTab === 'records' ? (
            <div className="space-y-3">
              {patientData.records.map((record) => (
                <article key={record.record_id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">
                        Bệnh án #{record.record_id} · {record.patient_name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatDate(record.appointment_date)} · Bác sĩ {record.doctor_name}
                      </p>
                    </div>
                    {record.diagnosis_icd10 && (
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                        ICD-10: {record.diagnosis_icd10}
                      </span>
                    )}
                  </div>
                  <dl className="mt-4 space-y-3 text-sm">
                    {record.symptoms && (
                      <div>
                        <dt className="font-semibold text-slate-700">Triệu chứng</dt>
                        <dd className="mt-1 whitespace-pre-wrap text-slate-600">{record.symptoms}</dd>
                      </div>
                    )}
                    {record.notes && (
                      <div>
                        <dt className="font-semibold text-slate-700">Kết luận / ghi chú</dt>
                        <dd className="mt-1 whitespace-pre-wrap text-slate-600">{record.notes}</dd>
                      </div>
                    )}
                    {!record.symptoms && !record.notes && !record.diagnosis_icd10 && (
                      <dd className="text-slate-500">Chưa có nội dung bệnh án.</dd>
                    )}
                  </dl>
                </article>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {patientData.results.map((result) => {
                const attachmentUrl = getSafeAttachmentUrl(result.attachment_url);
                const resultData = formatResultData(result.result_data);
                return (
                  <article key={result.lab_request_id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-slate-900">{result.test_type}</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {result.patient_name} · Chỉ định ngày {formatDate(result.requested_at)}
                          {result.doctor_name ? ` · BS. ${result.doctor_name}` : ''}
                        </p>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(result.request_status)}`}>
                        {labStatusLabels[result.request_status] || result.request_status}
                      </span>
                    </div>
                    {result.result_id ? (
                      <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
                        {resultData && (
                          <div>
                            <h4 className="text-sm font-semibold text-slate-700">Kết quả</h4>
                            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                              {resultData}
                            </pre>
                          </div>
                        )}
                        {attachmentUrl && (
                          <a
                            href={attachmentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex text-sm font-semibold text-[#005baa] hover:underline"
                          >
                            Mở tệp kết quả
                          </a>
                        )}
                        {result.completed_at && (
                          <p className="text-xs text-slate-500">Hoàn tất: {formatDate(result.completed_at)}</p>
                        )}
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-slate-500">Chưa có kết quả xét nghiệm.</p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
