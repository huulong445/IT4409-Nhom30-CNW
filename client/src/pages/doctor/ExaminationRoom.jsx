import LabResultView from "../../components/LabResultView";
import Barcode from "../../components/Barcode";
import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";

const ICD10_CATALOG = [
  { code: "I10", name: "Bệnh tăng huyết áp vô căn (nguyên phát)" },
  { code: "I20.0", name: "Cơn đau thắt ngực không ổn định" },
  { code: "I25.1", name: "Bệnh tim do xơ vữa động mạch" },
  { code: "E11.9", name: "Đái tháo đường type 2 không có biến chứng" },
  { code: "E78.0", name: "Tăng cholesterol máu thuần túy" },
  { code: "K29.7", name: "Viêm dạ dày, không đặc hiệu" },
  { code: "J00", name: "Viêm mũi họng cấp (Cảm thường)" },
  { code: "J45.9", name: "Hen phế quản, không xác định" },
  { code: "M54.5", name: "Đau thắt lưng dưới" },
  { code: "R42", name: "Chóng mặt và hoa mắt" },
];

import {
  ArrowLeft,
  Save,
  Printer,
  Pill,
  FlaskConical,
  AlertTriangle,
  CheckCircle2,
  Activity,
  FileText,
  Plus,
  Trash2,
  Clock,
  ShieldCheck,
  Stethoscope,
  Eye,
} from "lucide-react";

const EMPTY_MED = {
  med_id: null,
  unit_price: null,
  name: "",
  quantity: 1,
  unit: "",
  frequency: "",
  duration: "",
};

const EMPTY_VITALS = {
  bpSystolic: "",
  bpDiastolic: "",
  heartRate: "",
  respiratoryRate: "",
  temperature: "",
  spo2: "",
  weight: "",
  height: "",
};

const DISPOSITION_OPTIONS = [
  { value: "OUTPATIENT", label: "Điều trị ngoại trú (Kê đơn & về)" },
  { value: "PROCEDURE", label: "Thủ thuật / Tiểu phẫu tại chỗ" },
  { value: "ADMIT", label: "Chỉ định nhập viện nội trú" },
  { value: "TRANSFER", label: "Chuyển tuyến" },
  { value: "FOLLOW_UP", label: "Chưa kết luận — Theo dõi / Hẹn khám lại" },
  { value: "NO_DISEASE", label: "Không phát hiện bệnh / Tư vấn" },
];

const formatCurrency = (amount) =>
  `${Number(amount).toLocaleString("vi-VN")} ₫`;

const numberToVietnameseWords = (amount) => {
  const value = Math.round(Number(amount));
  if (!Number.isSafeInteger(value) || value < 0) return "Không xác định";
  if (value === 0) return "Không đồng";

  const digits = [
    "không",
    "một",
    "hai",
    "ba",
    "bốn",
    "năm",
    "sáu",
    "bảy",
    "tám",
    "chín",
  ];
  const scales = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ"];
  const readGroup = (group, hasHigherGroup) => {
    const hundreds = Math.floor(group / 100);
    const tens = Math.floor((group % 100) / 10);
    const units = group % 10;
    const words = [];

    if (hundreds > 0 || hasHigherGroup) {
      words.push(digits[hundreds], "trăm");
    }
    if (tens === 0) {
      if (units > 0 && (hundreds > 0 || hasHigherGroup)) words.push("lẻ");
    } else if (tens === 1) {
      words.push("mười");
    } else {
      words.push(digits[tens], "mươi");
    }
    if (units > 0) {
      if (tens > 1 && units === 1) words.push("mốt");
      else if (tens > 0 && units === 5) words.push("lăm");
      else words.push(digits[units]);
    }
    return words.join(" ");
  };

  const groups = [];
  let remainder = value;
  while (remainder > 0) {
    groups.push(remainder % 1000);
    remainder = Math.floor(remainder / 1000);
  }

  const highestGroup = groups.length - 1;
  const words = [];
  for (let index = highestGroup; index >= 0; index -= 1) {
    if (groups[index] === 0) continue;
    words.push(readGroup(groups[index], index < highestGroup));
    if (scales[index]) words.push(scales[index]);
  }
  const result = `${words.join(" ")} đồng`;
  return result.charAt(0).toLocaleUpperCase("vi-VN") + result.slice(1);
};

const formatInvoiceDate = (value) => {
  const [year, month, day] = String(value || "")
    .slice(0, 10)
    .split("-");
  if (!year || !month || !day) return "Ngày lập hóa đơn";
  return `Ngày ${Number(day)} tháng ${Number(month)} năm ${year}`;
};

const paymentMethodLabels = {
  CASH: "Tiền mặt",
  BANK_TRANSFER: "Chuyển khoản",
  CARD: "Thẻ",
  OTHER: "Khác",
};

const VITAL_LABELS = {
  bpSystolic: "Huyết áp tâm thu",
  bpDiastolic: "Huyết áp tâm trương",
  heartRate: "Nhịp tim",
  respiratoryRate: "Nhịp thở (lần/phút)",
  temperature: "Nhiệt độ",
  spo2: "SpO₂",
  weight: "Cân nặng",
  height: "Chiều cao",
};

const ExaminationRoom = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const initialPatient = location.state?.patient ?? {};
  const [patient, setPatient] = useState(initialPatient);
  const [loadingInProgress, setLoadingInProgress] = useState(
    !location.state?.patient,
  );

  // Tự động tải bệnh nhân đang ở trạng thái IN_PROGRESS khi mở trực tiếp Phòng khám từ menu
  useEffect(() => {
    if (location.state?.patient) {
      setPatient(location.state.patient);
      setLoadingInProgress(false);
      return;
    }

    let cancelled = false;
    setLoadingInProgress(true);
    const now = new Date();
    const today = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");

    api
      .get("/doctor/appointments", { params: { date: today } })
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        const activeIndex = list.findIndex(
          (item) => item.status === "IN_PROGRESS",
        );
        if (activeIndex === -1) {
          setPatient({});
          return;
        }
        const item = list[activeIndex];
        const dob = item.dob ? new Date(item.dob) : null;
        let age = null;
        if (dob && !Number.isNaN(dob.getTime())) {
          age = now.getFullYear() - dob.getFullYear();
          if (
            now.getMonth() < dob.getMonth() ||
            (now.getMonth() === dob.getMonth() && now.getDate() < dob.getDate())
          ) {
            age--;
          }
        }
        setPatient({
          id: item.patient_id,
          appointmentId: item.appointment_id,
          appointmentDate: item.appointment_date
            ? String(item.appointment_date).slice(0, 10)
            : today,
          queueNumber: String(activeIndex + 1).padStart(2, "0"),
          patientId: String(item.patient_id ?? "—"),
          fullName: item.full_name || "Chưa có tên",
          gender:
            item.gender === "MALE"
              ? "Nam"
              : item.gender === "FEMALE"
                ? "Nữ"
                : "Khác",
          age,
          dob: item.dob ? String(item.dob).slice(0, 10) : null,
          phone: "—",
          hasInsurance: Boolean(item.insurance_number),
          insuranceNumber: item.insurance_number || "",
          status: "IN_PROGRESS",
          rawStatus: "IN_PROGRESS",
          timeSlot: item.appointment_time ?? item.time_slot ?? null,
        });
      })
      .catch(() => {
        if (!cancelled) setPatient({});
      })
      .finally(() => {
        if (!cancelled) setLoadingInProgress(false);
      });

    return () => {
      cancelled = true;
    };
  }, [location.state?.patient]);

  // Vital signs state
  const [vitals, setVitals] = useState(EMPTY_VITALS);

  // Calculate BMI
  const heightInMeters = Number(vitals.height) / 100;
  const bmi =
    Number(vitals.weight) > 0 && heightInMeters > 0
      ? (Number(vitals.weight) / (heightInMeters * heightInMeters)).toFixed(1)
      : "—";
  const getBmiStatus = (bmiValue) => {
    if (!Number.isFinite(bmiValue))
      return { label: "Chưa có dữ liệu", color: "text-slate-400" };
    if (bmiValue < 18.5) return { label: "Thiếu cân", color: "text-amber-600" };
    if (bmiValue < 23)
      return {
        label: "Bình thường (Chuẩn IDI & WPRO)",
        color: "text-emerald-600 font-semibold",
      };
    if (bmiValue < 25)
      return { label: "Tiền béo phì", color: "text-amber-600 font-semibold" };
    return { label: "Béo phì", color: "text-red-600 font-bold" };
  };

  // Clinical records
  const [patientNotes, setPatientNotes] = useState(
    patient.allergies && patient.allergies !== "Không có"
      ? `Dị ứng: ${patient.allergies}. Tiền sử: ${patient.medicalHistory || "Không có"}`
      : patient.medicalHistory
        ? `Tiền sử bệnh: ${patient.medicalHistory}`
        : "",
  );
  const [symptoms, setSymptoms] = useState("");
  const [preliminaryDiagnosis, setPreliminaryDiagnosis] = useState("");
  const [examNotes, setExamNotes] = useState("");
  const [selectedIcd, setSelectedIcd] = useState("");
  const [icdCatalog, setIcdCatalog] = useState(ICD10_CATALOG);
  const [diagnosisDetails, setDiagnosisDetails] = useState("");
  const [doctorAdvice, setDoctorAdvice] = useState("");
  const [disposition, setDisposition] = useState("OUTPATIENT");
  const [followUpDate, setFollowUpDate] = useState("");
  const [followUpNote, setFollowUpNote] = useState("");
  const [transferDestination, setTransferDestination] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [patientAllergies, setPatientAllergies] = useState(
    patient.allergies || "",
  );
  const [patientHistory, setPatientHistory] = useState(
    patient.medicalHistory || "",
  );
  const [isRecordLocked, setIsRecordLocked] = useState(false);
  const [prescriptionWarnings, setPrescriptionWarnings] = useState([]);
  const [isCreatingFollowUp, setIsCreatingFollowUp] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/icd10", { params: { limit: 100 } })
      .then((res) => {
        if (
          !cancelled &&
          res.data?.success &&
          Array.isArray(res.data.data) &&
          res.data.data.length
        ) {
          setIcdCatalog(
            res.data.data.map((item) => ({
              code: item.code,
              name: item.name_vi || item.name_en || item.code,
            })),
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Prescriptions draft list
  const [prescriptions, setPrescriptions] = useState([]);

  // Lab orders draft list
  const [labOrders, setLabOrders] = useState([]);
  const [labServices, setLabServices] = useState([]);
  const [labServicesStatus, setLabServicesStatus] = useState("loading");
  const [labServicesError, setLabServicesError] = useState("");

  // Modals
  const [showMedModal, setShowMedModal] = useState(false);
  const [medModalError, setMedModalError] = useState("");
  const [showLabModal, setShowLabModal] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [recordId, setRecordId] = useState(null);
  const [recordLookupState, setRecordLookupState] = useState("idle");
  const [recordRefreshKey, setRecordRefreshKey] = useState(0);
  const [existingLabRequests, setExistingLabRequests] = useState([]);
  const [labListStatus, setLabListStatus] = useState("idle");
  const [labRefreshKey, setLabRefreshKey] = useState(0);
  const [isSendingLabs, setIsSendingLabs] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingPrescription, setIsSavingPrescription] = useState(false);
  const [existingPrescriptions, setExistingPrescriptions] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [medicineListStatus, setMedicineListStatus] = useState("loading");
  const [selectedLabResult, setSelectedLabResult] = useState(null);
  const [loadingLabResultId, setLoadingLabResultId] = useState(null);
  const [recordSearchMode, setRecordSearchMode] = useState("full_name");
  const [recordSearchValue, setRecordSearchValue] = useState("");
  const [recordSearchResults, setRecordSearchResults] = useState([]);
  const [recordSearchLoading, setRecordSearchLoading] = useState(false);
  const [recordSearchError, setRecordSearchError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [invoice, setInvoice] = useState(null);
  const [isIssuingInvoice, setIsIssuingInvoice] = useState(false);
  const invoicePrintTriggered = useRef(false);
  const [medicalReport, setMedicalReport] = useState(null);
  const [isPreparingReport, setIsPreparingReport] = useState(false);
  const reportPrintTriggered = useRef(false);

  // Lịch sử khám
  const [history, setHistory] = useState([]);
  const [historyDetail, setHistoryDetail] = useState(null);
  const [historyDetailState, setHistoryDetailState] = useState("idle"); // idle | loading | ready | error

  // Đơn thuốc đã lưu trên backend
  const [rxListStatus, setRxListStatus] = useState("idle");
  const [rxRefreshKey, setRxRefreshKey] = useState(0);
  const [isSendingRx, setIsSendingRx] = useState(false);

  // Kết quả CLS: { [lab_request_id]: { state, data?, message? } }
  const [labResults, setLabResults] = useState({});

  useEffect(() => {
    if (!invoice) {
      document.body.classList.remove("printing-invoice");
      invoicePrintTriggered.current = false;
      return;
    }

    document.body.classList.add("printing-invoice");
    return () => document.body.classList.remove("printing-invoice");
  }, [invoice]);

  useEffect(() => {
    if (!invoice || invoicePrintTriggered.current) return;

    invoicePrintTriggered.current = true;
    window.print();
  }, [invoice]);

  useEffect(() => {
    if (!medicalReport) {
      document.body.classList.remove("printing-medical-report");
      reportPrintTriggered.current = false;
      return;
    }

    document.body.classList.add("printing-medical-report");
    return () => document.body.classList.remove("printing-medical-report");
  }, [medicalReport]);

  useEffect(() => {
    if (!medicalReport || reportPrintTriggered.current) return;

    reportPrintTriggered.current = true;
    window.print();
  }, [medicalReport]);

  // New medication form inside modal
  const [newMed, setNewMed] = useState({
    med_id: "",
    name: "",
    quantity: 10,
    unit: "",
    unit_price: 0,
    dosage: "",
    note: "",
    frequency: "",
    duration: "",
  });

  useEffect(() => {
    let cancelled = false;
    api
      .get("/doctor/medicines", { params: { page: 1, limit: 100 } })
      .then((res) => {
        if (!res.data?.success || !Array.isArray(res.data?.data)) {
          throw new Error(
            res.data?.message || "Phản hồi danh mục thuốc không hợp lệ.",
          );
        }
        if (cancelled) return;
        const list = res.data.data;
        setMedicines(list);
        setNewMed((current) => {
          if (current.med_id || list.length === 0) return current;
          const first = list[0];
          return {
            ...current,
            med_id: first.med_id,
            name: first.name,
            unit: first.unit,
            unit_price: first.unit_price,
          };
        });
        setMedicineListStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setMedicineListStatus("error");
        setSaveError(
          "Không thể tải danh mục thuốc: " +
            (err.response?.data?.message || err.message),
        );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/lab-services")
      .then((res) => {
        if (!res.data?.success || !Array.isArray(res.data?.data)) {
          throw new Error(
            res.data?.message || "Phản hồi danh mục xét nghiệm không hợp lệ.",
          );
        }
        if (cancelled) return;
        setLabServices(res.data.data);
        setLabServicesStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setLabServicesStatus("error");
        setLabServicesError(err.response?.data?.message || err.message);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleAddMedication = () => {
    setMedModalError("");
    const qty = Number(newMed.quantity);
    const medId = Number(newMed.med_id);
    const medicine = medicines.find((item) => Number(item.med_id) === medId);
    const dosageText = (newMed.dosage || newMed.frequency || "").trim();
    if (!medicine || !Number.isInteger(qty) || qty <= 0 || !dosageText) {
      setMedModalError(
        "Vui lòng chọn thuốc trong danh mục, nhập số lượng > 0 và nhập Liều dùng (dosage).",
      );
      return;
    }
    if (prescriptions.some((item) => Number(item.med_id) === medId)) {
      setMedModalError("Thuốc này đã có trong đơn nháp.");
      return;
    }
    setPrescriptions((current) => [
      ...current,
      {
        ...newMed,
        med_id: Number(medicine.med_id),
        name: medicine.name,
        unit: medicine.unit,
        unit_price: Number(medicine.unit_price),
        quantity: qty,
        dosage: dosageText,
        frequency: dosageText,
        id: Date.now(),
      },
    ]);
    setShowMedModal(false);
    setMedModalError("");
    setSaveError("");
  };

  const handleRemoveMedication = (id) => {
    setPrescriptions(prescriptions.filter((p) => p.id !== id));
  };

  const handleToggleLab = (test) => {
    const alreadySaved = existingLabRequests.some(
      (req) =>
        (req.lab_service_id &&
          Number(req.lab_service_id) === Number(test.lab_service_id)) ||
        String(req.test_type || "")
          .trim()
          .toLowerCase() ===
          String(test.name || "")
            .trim()
            .toLowerCase(),
    );
    if (alreadySaved) {
      setSaveError(
        "Xét nghiệm này đã có chỉ định trên hệ thống. Hãy tải lại danh sách trước khi thêm.",
      );
      return;
    }
    setLabOrders((current) =>
      current.some(
        (item) => Number(item.lab_service_id) === Number(test.lab_service_id),
      )
        ? current.filter(
            (item) =>
              Number(item.lab_service_id) !== Number(test.lab_service_id),
          )
        : [
            ...current,
            {
              ...test,
              id: Number(test.lab_service_id),
              status: "Chưa gửi",
            },
          ],
    );
    setSaveError("");
  };

  const [toastMessage, setToastMessage] = useState("");

  const patientIdForLookup = Number(patient?.id);
  const appointmentIdForLookup = Number(patient?.appointmentId);

  // Tìm bệnh án của đúng lịch hẹn; không được dùng patient_id thay record_id.
  // Đồng thời lấy lịch sử các lần khám trước từ cùng một response.
  useEffect(() => {
    let cancelled = false;
    setRecordLookupState("loading");
    setRecordId(null);
    setExistingLabRequests([]);
    setLabListStatus("idle");
    setHistory([]);
    setHistoryDetail(null);
    setHistoryDetailState("idle");

    if (
      !Number.isInteger(patientIdForLookup) ||
      patientIdForLookup <= 0 ||
      !Number.isInteger(appointmentIdForLookup) ||
      appointmentIdForLookup <= 0
    ) {
      setRecordLookupState("error");
      setSaveError(
        "Thiếu patient_id hoặc appointment_id hợp lệ để xác định bệnh án.",
      );
      return () => {
        cancelled = true;
      };
    }

    api
      .get("/doctor/medical-records/patient", {
        params: { patient_id: patientIdForLookup },
      })
      .then(async (res) => {
        if (!res.data?.success || !Array.isArray(res.data?.data)) {
          throw new Error(
            res.data?.message || "Không thể kiểm tra bệnh án của bệnh nhân.",
          );
        }
        if (cancelled) return;

        const matching = res.data.data.find(
          (record) => Number(record.appointment_id) === appointmentIdForLookup,
        );
        if (matching) {
          const id = Number(matching.record_id);
          if (!Number.isInteger(id) || id <= 0) {
            throw new Error("Bệnh án đã có nhưng record_id không hợp lệ.");
          }
          // Gọi thêm GET /doctor/medical-records?record_id=... để đồng bộ chi tiết mới nhất
          let detail = matching;
          try {
            const detailRes = await api.get("/doctor/medical-records", {
              params: { record_id: id },
            });
            if (detailRes.data?.success && detailRes.data?.data) {
              detail = detailRes.data.data;
            }
          } catch {
            // Dùng dữ liệu từ danh sách nếu không tải được chi tiết
          }
          if (cancelled) return;
          setRecordId(id);
          setSymptoms((prev) => prev || detail.symptoms || "");
          setPreliminaryDiagnosis(
            (prev) => prev || detail.preliminary_diagnosis || "",
          );
          setSelectedIcd((prev) => prev || detail.diagnosis_icd10 || "");
          setPatientNotes((prev) => prev || detail.patient_notes || "");
          setExamNotes(
            (prev) => prev || detail.exam_notes || detail.notes || "",
          );
          setDiagnosisDetails((prev) => prev || detail.diagnosis_details || "");
          setDoctorAdvice((prev) => prev || detail.doctor_advice || "");
          if (detail.disposition) setDisposition(detail.disposition);
          if (detail.follow_up_date)
            setFollowUpDate(String(detail.follow_up_date).slice(0, 10));
          if (detail.follow_up_note) setFollowUpNote(detail.follow_up_note);
          if (detail.transfer_destination)
            setTransferDestination(detail.transfer_destination);
          if (detail.transfer_reason) setTransferReason(detail.transfer_reason);
          if (detail.allergies !== undefined)
            setPatientAllergies(detail.allergies || "");
          if (detail.medical_history !== undefined)
            setPatientHistory(detail.medical_history || "");
          setIsRecordLocked(Boolean(detail.is_locked));
          const savedVitals =
            typeof detail.vital_signs === "string"
              ? JSON.parse(detail.vital_signs)
              : detail.vital_signs;
          setVitals(
            savedVitals &&
              typeof savedVitals === "object" &&
              !Array.isArray(savedVitals)
              ? { ...EMPTY_VITALS, ...savedVitals }
              : EMPTY_VITALS,
          );
        } else {
          setVitals(EMPTY_VITALS);
        }
        setRecordLookupState("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setRecordLookupState("error");
        setSaveError(
          "Không thể kiểm tra bệnh án hiện có: " +
            (err.response?.data?.message || err.message) +
            ". Không thể lưu mới để tránh tạo bản ghi trùng.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [patientIdForLookup, appointmentIdForLookup, recordRefreshKey]);

  // Đọc danh sách chỉ định thật trước khi cho phép gửi chỉ định mới.
  useEffect(() => {
    let cancelled = false;
    if (recordLookupState !== "ready" || !recordId) {
      setExistingLabRequests([]);
      setLabListStatus(recordLookupState === "ready" ? "ready" : "idle");
      return () => {
        cancelled = true;
      };
    }

    setLabListStatus("loading");
    api
      .get("/doctor/lab-requests", { params: { record_id: recordId } })
      .then((res) => {
        if (!res.data?.success || !Array.isArray(res.data?.data)) {
          throw new Error(
            res.data?.message || "Phản hồi danh sách CLS không hợp lệ.",
          );
        }
        if (!cancelled) {
          setExistingLabRequests(res.data.data);
          setLabListStatus("ready");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLabListStatus("error");
          setSaveError(
            "Không thể kiểm tra chỉ định CLS đã có: " +
              (err.response?.data?.message || err.message) +
              ". Nhấn Tải lại chỉ định để thử lại.",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [recordLookupState, recordId, labRefreshKey]);

  // Đọc danh sách đơn thuốc đã lưu của bệnh án.
  useEffect(() => {
    let cancelled = false;
    if (recordLookupState !== "ready" || !recordId) {
      setExistingPrescriptions([]);
      setRxListStatus(recordLookupState === "ready" ? "ready" : "idle");
      return () => {
        cancelled = true;
      };
    }

    setRxListStatus("loading");
    api
      .get("/doctor/prescriptions", { params: { record_id: recordId } })
      .then((res) => {
        if (!res.data?.success || !Array.isArray(res.data?.data)) {
          throw new Error(
            res.data?.message || "Phản hồi đơn thuốc không hợp lệ.",
          );
        }
        if (!cancelled) {
          setExistingPrescriptions(res.data.data);
          setRxListStatus("ready");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 404) {
          setExistingPrescriptions([]);
          setRxListStatus("ready");
          return;
        }
        setRxListStatus("error");
        setSaveError(
          "Không thể kiểm tra đơn thuốc đã có: " +
            (err.response?.data?.message || err.message) +
            ". Nhấn Tải lại đơn thuốc để thử lại.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [recordLookupState, recordId, rxRefreshKey]);

  // Xem chi tiết một lần khám cũ
  const historyRequest = useRef(null);
  const [historyError, setHistoryError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setHistoryError("");
    if (appointmentIdForLookup > 0) {
      api.get("/doctor/visit-history", {
        params: { appointment_id: appointmentIdForLookup },
        signal: controller.signal,
      }).then(({ data }) => {
        if (!controller.signal.aborted) setHistory(data.data);
      }).catch(() => {
        if (!controller.signal.aborted) setHistoryError("Không tải được lịch sử khám.");
      });
    }
    return () => {
      controller.abort();
      historyRequest.current?.abort();
    };
  }, [appointmentIdForLookup, recordRefreshKey]);

  const handleViewHistory = async (id) => {
    historyRequest.current?.abort();
    const controller = new AbortController();
    historyRequest.current = controller;
    setHistoryDetail(null);
    setHistoryDetailState("loading");
    try {
      const res = await api.get("/doctor/visit-history", {
        params: { record_id: id, appointment_id: appointmentIdForLookup },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!res.data?.success || !res.data?.data) {
        throw new Error(
          res.data?.message || "Không lấy được chi tiết bệnh án.",
        );
      }
      setHistoryDetail(res.data.data);
      setHistoryDetailState("ready");
    } catch {
      if (!controller.signal.aborted) setHistoryDetailState("error");
    }
  };

  const handleSendToLab = async () => {
    setSaveSuccess(false);
    setSaveError("");
    const doctorId = Number(user?.staff_id ?? user?.staffId);

    if (!recordId || recordLookupState !== "ready") {
      setSaveError(
        "Cần lưu hoặc tải bệnh án hợp lệ trước khi gửi chỉ định CLS.",
      );
      return;
    }
    if (
      !Number.isInteger(doctorId) ||
      doctorId <= 0 ||
      !Number.isInteger(patientIdForLookup) ||
      patientIdForLookup <= 0
    ) {
      setSaveError(
        "Thiếu staff_id bác sĩ hoặc patient_id; không sử dụng ID giả.",
      );
      return;
    }
    if (labListStatus !== "ready") {
      setSaveError(
        "Chưa kiểm tra được các chỉ định hiện có. Hãy tải lại trước khi gửi.",
      );
      return;
    }
    if (labOrders.length === 0) {
      setSaveError("Chưa chọn xét nghiệm để gửi.");
      return;
    }
    if (
      labOrders.some((lab) =>
        existingLabRequests.some(
          (req) =>
            Number(req.lab_service_id) === Number(lab.lab_service_id) ||
            String(req.test_type || "")
              .trim()
              .toLowerCase() ===
              String(lab.name || "")
                .trim()
                .toLowerCase(),
        ),
      )
    ) {
      setSaveError(
        "Một số xét nghiệm đã có chỉ định. Hãy bỏ lựa chọn trùng trước khi gửi.",
      );
      return;
    }

    setIsSendingLabs(true);
    let sentCount = 0;
    try {
      for (const lab of labOrders) {
        const res = await api.post("/doctor/lab-requests", {
          record_id: recordId,
          patient_id: patientIdForLookup,
          doctor_id: doctorId,
          lab_service_id: Number(lab.lab_service_id),
          test_type: lab.name,
        });
        if (
          !res.data?.success ||
          !Number.isInteger(Number(res.data?.lab_request_id)) ||
          Number(res.data.lab_request_id) <= 0
        ) {
          throw new Error(
            res.data?.message || "Backend không xác nhận ID chỉ định mới.",
          );
        }
        sentCount += 1;
        setExistingLabRequests((current) => [
          ...current,
          {
            lab_request_id: Number(res.data.lab_request_id),
            record_id: recordId,
            lab_service_id: Number(lab.lab_service_id),
            test_type: lab.name,
            status: "REQUESTED",
          },
        ]);
        setLabOrders((current) => current.filter((item) => item.id !== lab.id));
      }
      setLabRefreshKey((value) => value + 1);
      window.dispatchEvent(new CustomEvent("doctor-lab-orders-changed"));
      setToastMessage(`Đã gửi thành công ${sentCount} chỉ định CLS.`);
      setSaveSuccess(true);
    } catch (err) {
      // Kết nối có thể đứt sau khi server đã nhận lệnh; cần tải lại trước khi thử lại.
      setLabListStatus("error");
      if (sentCount > 0) {
        setLabRefreshKey((value) => value + 1);
        window.dispatchEvent(new CustomEvent("doctor-lab-orders-changed"));
      }
      setSaveError(
        `Đã xác nhận ${sentCount} chỉ định được gửi. ` +
          `Chỉ định tiếp theo chưa xác định kết quả: ${err.response?.data?.message || err.message}. ` +
          "Hãy tải lại danh sách CLS trước khi gửi lại để tránh trùng.",
      );
    } finally {
      setIsSendingLabs(false);
    }
  };
  const handleSaveRecord = async () => {
    setSaveError("");
    setSaveSuccess(false);

    if (recordLookupState !== "ready") {
      setSaveError(
        "Chưa kiểm tra được bệnh án hiện có. Không thể lưu khi trạng thái chưa rõ.",
      );
      return;
    }

    const appointmentId = Number(patient?.appointmentId);
    const patientId = Number(patient?.id);
    const doctorId = Number(user?.staff_id ?? user?.staffId);

    if (
      !Number.isInteger(appointmentId) ||
      appointmentId <= 0 ||
      !Number.isInteger(patientId) ||
      patientId <= 0
    ) {
      setSaveError(
        "Thiếu appointment_id hoặc patient_id hợp lệ. " +
          "Vui lòng chọn bệnh nhân từ hàng đợi.",
      );
      return;
    }

    if (!Number.isInteger(doctorId) || doctorId <= 0) {
      setSaveError(
        "Không có staff_id của bác sĩ. Không thể lưu bệnh án " +
          "bằng user_id hoặc ID giả.",
      );
      return;
    }

    const medicalRecord = {
      appointment_id: appointmentId,
      patient_id: patientId,
      doctor_id: doctorId,
      symptoms: symptoms.trim(),
      preliminary_diagnosis: preliminaryDiagnosis.trim() || null,
      diagnosis_icd10: selectedIcd.trim(),
      exam_notes: examNotes.trim() || null,
      diagnosis_details: diagnosisDetails.trim() || null,
      doctor_advice: doctorAdvice.trim() || null,
      vital_signs: vitals,
      patient_notes: patientNotes.trim() || null,
      disposition: disposition || null,
      follow_up_date: followUpDate || null,
      follow_up_note: followUpNote.trim() || null,
      transfer_destination: transferDestination.trim() || null,
      transfer_reason: transferReason.trim() || null,
      allergies: patientAllergies.trim() || null,
      medical_history: patientHistory.trim() || null,
      notes: examNotes.trim(),
    };

    if (
      !medicalRecord.symptoms ||
      !medicalRecord.exam_notes ||
      !medicalRecord.preliminary_diagnosis ||
      !medicalRecord.diagnosis_icd10
    ) {
      setSaveError(
        "Vui lòng nhập triệu chứng, khám lâm sàng, chẩn đoán sơ bộ và mã chẩn đoán ICD-10.",
      );
      return;
    }

    setIsSaving(true);

    try {
      const res = recordId
        ? await api.put(
            "/doctor/medical-records",
            {
              symptoms: medicalRecord.symptoms,
              preliminary_diagnosis: medicalRecord.preliminary_diagnosis,
              diagnosis_icd10: medicalRecord.diagnosis_icd10,
              exam_notes: medicalRecord.exam_notes,
              diagnosis_details: medicalRecord.diagnosis_details,
              doctor_advice: medicalRecord.doctor_advice,
              vital_signs: medicalRecord.vital_signs,
              patient_notes: medicalRecord.patient_notes,
              disposition: medicalRecord.disposition,
              follow_up_date: medicalRecord.follow_up_date,
              follow_up_note: medicalRecord.follow_up_note,
              transfer_destination: medicalRecord.transfer_destination,
              transfer_reason: medicalRecord.transfer_reason,
              allergies: medicalRecord.allergies,
              medical_history: medicalRecord.medical_history,
              notes: medicalRecord.notes,
            },
            { params: { record_id: recordId } },
          )
        : await api.post("/doctor/medical-records", medicalRecord);

      if (!res.data?.success) {
        throw new Error(res.data?.message || "Không thể lưu bệnh án.");
      }

      if (!recordId) {
        const newId = Number(res.data.record_id);
        if (!Number.isInteger(newId) || newId <= 0) {
          throw new Error(
            "Backend báo thành công nhưng không trả record_id. " +
              "Cần kiểm tra lại dữ liệu trước khi thử lưu tiếp.",
          );
        }
        setRecordId(newId);
      }

      const hasDrafts = prescriptions.length > 0 || labOrders.length > 0;
      setToastMessage(
        hasDrafts
          ? "Đã lưu bệnh án thành công. Lưu ý: vẫn còn bản nháp đơn thuốc / chỉ định CLS chưa gửi."
          : "Đã lưu bệnh án thành công.",
      );
      setSaveSuccess(true);
    } catch (err) {
      // Nếu POST thất bại hoặc phản hồi bị mất, không thể chắc bệnh án chưa được tạo.
      // Chặn việc POST lần hai cho đến khi tra cứu lại theo appointment_id.
      if (!recordId) setRecordLookupState("error");
      setSaveError(
        (err.response?.data?.message ||
          err.message ||
          "Không thể lưu bệnh án.") +
          (!recordId ? " Hãy kiểm tra lại bệnh án trước khi thử lưu mới." : ""),
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Tải đơn thuốc đã lưu theo record_id (GET /doctor/prescriptions?record_id=...)
  useEffect(() => {
    if (!recordId) {
      setExistingPrescriptions([]);
      return;
    }
    let cancelled = false;
    api
      .get("/doctor/prescriptions", { params: { record_id: recordId } })
      .then((res) => {
        if (!cancelled && res.data?.success && Array.isArray(res.data?.data)) {
          setExistingPrescriptions(res.data.data);
        }
      })
      .catch(() => {
        if (!cancelled) setExistingPrescriptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [recordId]);

  const handleSavePrescription = async () => {
    setSaveError("");
    setSaveSuccess(false);
    const doctorId = Number(user?.staff_id ?? user?.staffId);
    if (!recordId) {
      setSaveError("Cần lưu bệnh án để có record_id trước khi gửi đơn thuốc.");
      return;
    }
    if (!Number.isInteger(doctorId) || doctorId <= 0) {
      setSaveError("Thiếu staff_id của bác sĩ.");
      return;
    }
    if (prescriptions.length === 0) {
      setSaveError("Chưa có thuốc nào trong đơn nháp.");
      return;
    }
    setIsSavingPrescription(true);
    try {
      const medication_details = prescriptions.map((med) => ({
        med_id: Number(med.med_id),
        quantity: Number(med.quantity),
        unit_price: Number(med.unit_price),
        dosage: String(med.dosage || med.frequency || "").trim(),
        note: String(med.note || "").trim() || null,
      }));
      const res = await api.post("/doctor/prescriptions", {
        record_id: recordId,
        doctor_id: doctorId,
        medication_details,
      });
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Không thể lưu đơn thuốc.");
      }
      setPrescriptions([]);
      setPrescriptionWarnings(
        Array.isArray(res.data.warnings) ? res.data.warnings : [],
      );
      setToastMessage(
        `Đã kê đơn thuốc #${res.data.prescription_id} thành công!` +
          (res.data.warnings?.length
            ? ` (Có ${res.data.warnings.length} cảnh báo an toàn thuốc)`
            : ""),
      );
      setSaveSuccess(true);
      const reloadRes = await api
        .get("/doctor/prescriptions", { params: { record_id: recordId } })
        .catch(() => null);
      if (reloadRes?.data?.success && Array.isArray(reloadRes.data.data)) {
        setExistingPrescriptions(reloadRes.data.data);
      }
    } catch (err) {
      setSaveError(
        err.response?.data?.message ||
          err.message ||
          "Không thể lưu đơn thuốc.",
      );
    } finally {
      setIsSavingPrescription(false);
    }
  };

  const handleDeleteLabRequest = async (labRequestId) => {
    if (!window.confirm(`Xóa chỉ định xét nghiệm #${labRequestId}?`)) return;
    setSaveError("");
    setLoadingLabResultId(labRequestId);
    try {
      const res = await api.delete("/doctor/lab-requests", {
        params: { lab_request_id: labRequestId },
      });
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Không thể xóa chỉ định.");
      }
      setExistingLabRequests((current) =>
        current.filter(
          (item) => Number(item.lab_request_id) !== Number(labRequestId),
        ),
      );
      setToastMessage(`Đã xóa chỉ định xét nghiệm #${labRequestId}.`);
    } catch (err) {
      setSaveError(
        err.response?.data?.message ||
          err.message ||
          "Không thể xóa chỉ định xét nghiệm.",
      );
    } finally {
      setLoadingLabResultId(null);
    }
  };

  const handleViewLabResult = async (labRequestId) => {
    setSaveError("");
    setLoadingLabResultId(labRequestId);
    try {
      const res = await api.get("/doctor/lab-results", {
        params: { lab_request_id: labRequestId },
      });
      if (!res.data?.success || !res.data?.data) {
        throw new Error(
          res.data?.message || "Không lấy được kết quả xét nghiệm.",
        );
      }
      setSelectedLabResult({
        is_completed: Boolean(res.data.is_completed),
        message: res.data.message,
        ...res.data.data,
      });
    } catch (err) {
      setSaveError(
        err.response?.data?.message ||
          err.message ||
          "Không thể xem kết quả xét nghiệm.",
      );
    } finally {
      setLoadingLabResultId(null);
    }
  };

  const handleCompleteAppointment = async (allowPendingLab = false) => {
    const appointmentId = Number(patient?.appointmentId);
    if (!Number.isInteger(appointmentId) || appointmentId <= 0) return;
    setSaveError("");
    try {
      const res = await api.put("/doctor/appointment/status", {
        appointment_id: appointmentId,
        status: "COMPLETED",
        allow_pending_lab: allowPendingLab,
      });
      if (!res.data?.success)
        throw new Error(res.data?.message || "Không thể hoàn tất lịch hẹn.");
      setIsRecordLocked(true);
      setToastMessage(
        "Đã hoàn tất lượt khám và khóa bệnh án theo quy định (BR11 & BR13)!",
      );
      setSaveSuccess(true);
    } catch (err) {
      if (
        err.response?.data?.code === "PENDING_LAB_REQUESTS" &&
        !allowPendingLab
      ) {
        const ok = window.confirm(
          `${err.response.data.message}\n\nBấm OK nếu muốn đóng lượt khám và hẹn bệnh nhân đọc kết quả CLS sau.`,
        );
        if (ok) {
          await handleCompleteAppointment(true);
        }
        return;
      }
      setSaveError(
        err.response?.data?.message ||
          err.message ||
          "Không thể cập nhật trạng thái lịch hẹn.",
      );
    }
  };

  const handleCreateFollowUp = async () => {
    const appointmentId = Number(patient?.appointmentId);
    if (!appointmentId || !followUpDate) {
      setSaveError("Vui lòng chọn ngày tái khám trước khi tạo lịch hẹn.");
      return;
    }
    setSaveError("");
    setIsCreatingFollowUp(true);
    try {
      const res = await api.post(
        `/doctor/appointments/${appointmentId}/follow-up`,
        {
          appointment_date: followUpDate,
          reason: followUpNote.trim() || "Tái khám theo hẹn bác sĩ",
        },
      );
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Không thể tạo lịch tái khám.");
      }
      setToastMessage(
        `Đã tạo lịch hẹn tái khám ${res.data.data?.booking_code || ""} vào ngày ${followUpDate}!`,
      );
      setSaveSuccess(true);
    } catch (err) {
      setSaveError(
        err.response?.data?.message || err.message || "Lỗi tạo lịch tái khám.",
      );
    } finally {
      setIsCreatingFollowUp(false);
    }
  };

  const handlePrintInvoice = async () => {
    setSaveError("");
    if (!recordId || recordLookupState !== "ready") {
      setSaveError("Vui lòng lưu kết quả khám trước khi in hóa đơn.");
      return;
    }
    if (labListStatus !== "ready") {
      setSaveError(
        "Vui lòng tải xong danh sách chỉ định trước khi in hóa đơn.",
      );
      return;
    }
    if (labOrders.length > 0) {
      setSaveError(
        "Vui lòng gửi các chỉ định xét nghiệm đang chọn trước khi in hóa đơn.",
      );
      return;
    }

    setIsIssuingInvoice(true);
    try {
      const res = await api.post(
        `/doctor/appointments/${patient.appointmentId}/invoice`,
      );
      if (!res.data?.success || !res.data?.data) {
        throw new Error(res.data?.message || "Không thể lập hóa đơn.");
      }
      setInvoice(res.data.data);
    } catch (err) {
      setSaveError(
        err.response?.data?.message || err.message || "Không thể lập hóa đơn.",
      );
    } finally {
      setIsIssuingInvoice(false);
    }
  };

  const handlePrintMedicalReport = async () => {
    setSaveError("");
    if (!recordId || recordLookupState !== "ready") {
      setSaveError("Vui lòng lưu kết quả khám trước khi in.");
      return;
    }

    setIsPreparingReport(true);
    try {
      const res = await api.get("/doctor/medical-records/report", {
        params: { record_id: recordId },
      });
      if (!res.data?.success || !res.data?.data) {
        throw new Error(
          res.data?.message || "Không thể tải kết quả khám để in.",
        );
      }
      setMedicalReport(res.data.data);
    } catch (err) {
      setSaveError(
        err.response?.data?.message ||
          err.message ||
          "Không thể tải kết quả khám để in.",
      );
    } finally {
      setIsPreparingReport(false);
    }
  };

  const handleSearchMedicalRecords = async (e) => {
    e.preventDefault();
    const val = recordSearchValue.trim();
    setRecordSearchError("");
    setRecordSearchResults([]);
    if (!val) {
      setRecordSearchError("Vui lòng nhập giá trị cần tra cứu.");
      return;
    }
    setRecordSearchLoading(true);
    try {
      let res;
      if (recordSearchMode === "record_id") {
        res = await api.get("/doctor/medical-records", {
          params: { record_id: val },
        });
        setRecordSearchResults(res.data?.data ? [res.data.data] : []);
      } else if (recordSearchMode === "patient_id") {
        res = await api.get("/doctor/medical-records/patient", {
          params: { patient_id: val },
        });
        setRecordSearchResults(
          Array.isArray(res.data?.data) ? res.data.data : [],
        );
      } else {
        res = await api.get("/doctor/medical-records/patient/name", {
          params: { full_name: val },
        });
        setRecordSearchResults(
          Array.isArray(res.data?.data) ? res.data.data : [],
        );
      }
    } catch (err) {
      setRecordSearchError(
        err.response?.data?.message || err.message || "Không tìm thấy bệnh án.",
      );
    } finally {
      setRecordSearchLoading(false);
    }
  };

  if (medicalReport) {
    const reportVitals = medicalReport.vital_signs || {};
    const vitalEntries = Object.entries(reportVitals).filter(
      ([, value]) => value !== null && value !== undefined && value !== "",
    );
    const heightInMeters = Number(reportVitals.height) / 100;
    const weight = Number(reportVitals.weight);
    const bmi =
      weight > 0 && heightInMeters > 0
        ? (weight / (heightInMeters * heightInMeters)).toFixed(1)
        : null;
    const diagnosis = ICD10_CATALOG.find(
      (item) => item.code === medicalReport.diagnosis_icd10,
    );

    return createPortal(
      <div className="medical-report-preview min-h-screen bg-slate-100 p-4 sm:p-8">
        <div className="no-print mx-auto mb-4 flex max-w-4xl justify-between gap-3">
          <button
            type="button"
            onClick={() => setMedicalReport(null)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
          >
            Quay lại phòng khám
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#004282] px-4 py-2 text-sm font-semibold text-white"
          >
            <Printer className="h-4 w-4" />
            In kết quả khám
          </button>
        </div>

        <article className="medical-report-print mx-auto max-w-4xl space-y-6 bg-white p-8 shadow-lg sm:p-12">
          <header className="border-b-2 border-slate-800 pb-5 text-center">
            <p className="text-sm font-bold uppercase tracking-widest text-slate-600">
              Bệnh viện Đại học Y Dược
            </p>
            <h1 className="mt-3 text-3xl font-bold uppercase text-slate-900">
              Kết quả khám bệnh
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Mã bệnh án: BA-{medicalReport.record_id}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Mã lịch hẹn: #{medicalReport.appointment_id}
            </p>
            <Barcode
              value={`APT-${medicalReport.appointment_id}`}
              label={`Mã vạch lịch hẹn ${medicalReport.appointment_id}`}
            />
          </header>

          <section className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            <p>
              <span className="font-semibold">Bệnh nhân:</span>{" "}
              {medicalReport.patient_name}
            </p>
            <p>
              <span className="font-semibold">Mã bệnh nhân:</span>{" "}
              {medicalReport.patient_id}
            </p>
            <p>
              <span className="font-semibold">Ngày sinh:</span>{" "}
              {medicalReport.patient_dob || "—"}
            </p>
            <p>
              <span className="font-semibold">Giới tính:</span>{" "}
              {medicalReport.patient_gender === "MALE"
                ? "Nam"
                : medicalReport.patient_gender === "FEMALE"
                  ? "Nữ"
                  : "Khác"}
            </p>
            <p>
              <span className="font-semibold">Điện thoại:</span>{" "}
              {medicalReport.patient_phone || "—"}
            </p>
            <p>
              <span className="font-semibold">Ngày khám:</span>{" "}
              {medicalReport.appointment_date || "—"}
            </p>
            <p className="sm:col-span-2">
              <span className="font-semibold">Bác sĩ:</span>{" "}
              {medicalReport.doctor_name}
              {medicalReport.doctor_title
                ? ` - ${medicalReport.doctor_title}`
                : ""}
            </p>
          </section>

          <section>
            <h2 className="mb-3 border-b border-slate-300 pb-2 text-lg font-bold">
              Thông tin khám lâm sàng
            </h2>
            <div className="space-y-2 text-sm">
              <p>
                <span className="font-semibold">Triệu chứng:</span>{" "}
                {medicalReport.symptoms || "—"}
              </p>
              <p>
                <span className="font-semibold">Chẩn đoán:</span>{" "}
                {medicalReport.diagnosis_icd10 || "—"}
                {diagnosis ? ` - ${diagnosis.name}` : ""}
              </p>
              {medicalReport.patient_notes && (
                <p className="whitespace-pre-wrap">
                  <span className="font-semibold">Tiền sử / lưu ý:</span>{" "}
                  {medicalReport.patient_notes}
                </p>
              )}
              {medicalReport.notes && (
                <p className="whitespace-pre-wrap">
                  <span className="font-semibold">Nhận định và hướng dẫn:</span>
                  {"\n"}
                  {medicalReport.notes}
                </p>
              )}
            </div>
          </section>

          <section>
            <h2 className="mb-3 border-b border-slate-300 pb-2 text-lg font-bold">
              Chỉ số sinh tồn
            </h2>
            {vitalEntries.length === 0 && !bmi ? (
              <p className="text-sm text-slate-500">
                Chưa ghi nhận chỉ số sinh tồn.
              </p>
            ) : (
              <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {vitalEntries.map(([key, value]) => (
                  <div key={key} className="border-b border-slate-200 pb-2">
                    <dt className="font-semibold text-slate-600">
                      {VITAL_LABELS[key] || key}
                    </dt>
                    <dd className="mt-1 text-slate-900">{value}</dd>
                  </div>
                ))}
                {bmi && (
                  <div className="border-b border-slate-200 pb-2">
                    <dt className="font-semibold text-slate-600">BMI</dt>
                    <dd className="mt-1 text-slate-900">{bmi}</dd>
                  </div>
                )}
              </dl>
            )}
          </section>

          <section>
            <h2 className="mb-3 border-b border-slate-300 pb-2 text-lg font-bold">
              Chỉ định và kết quả xét nghiệm
            </h2>
            {medicalReport.lab_requests.length === 0 ? (
              <p className="text-sm text-slate-500">
                Không có chỉ định xét nghiệm.
              </p>
            ) : (
              <div className="space-y-4">
                {medicalReport.lab_requests.map((lab) => (
                  <div
                    key={lab.lab_request_id}
                    className="break-inside-avoid rounded-lg border border-slate-300 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="font-semibold">{lab.test_type}</h3>
                      {lab.result_id ? (
                        <span className="text-sm font-semibold text-emerald-700">
                          Đã có kết quả
                        </span>
                      ) : (
                        <span className="text-sm font-semibold text-amber-700">
                          Đã chỉ định — chưa có kết quả
                        </span>
                      )}
                    </div>
                    {lab.result_id && (
                      <div className="mt-3">
                        {lab.completed_at && (
                          <p className="mb-2 text-xs text-slate-500">
                            Thời gian trả kết quả: {lab.completed_at}
                          </p>
                        )}
                        <LabResultView data={lab.result_data} />
                        {lab.attachment_url && (
                          <p className="mt-2 break-all text-xs">
                            Tệp kết quả: {lab.attachment_url}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-3 border-b border-slate-300 pb-2 text-lg font-bold">
              Đơn thuốc
            </h2>
            {medicalReport.prescriptions.length === 0 ? (
              <p className="text-sm text-slate-500">Chưa kê đơn thuốc.</p>
            ) : (
              medicalReport.prescriptions.map((prescription) => (
                <div
                  key={prescription.prescription_id}
                  className="mb-4 break-inside-avoid"
                >
                  <p className="mb-2 text-sm font-semibold">
                    Đơn thuốc #{prescription.prescription_id}
                  </p>
                  {prescription.details.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      Đơn thuốc chưa có chi tiết.
                    </p>
                  ) : (
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-y border-slate-400">
                          <th className="py-2 pr-2">Tên thuốc</th>
                          <th className="px-2 py-2">Số lượng</th>
                          <th className="px-2 py-2">Liều dùng</th>
                          <th className="py-2 pl-2">Ghi chú</th>
                        </tr>
                      </thead>
                      <tbody>
                        {prescription.details.map((detail) => (
                          <tr
                            key={detail.detail_id}
                            className="border-b border-slate-200 align-top"
                          >
                            <td className="py-2 pr-2">
                              {detail.medicine_name}
                            </td>
                            <td className="px-2 py-2">
                              {detail.quantity} {detail.unit}
                            </td>
                            <td className="px-2 py-2">{detail.dosage}</td>
                            <td className="py-2 pl-2">{detail.note || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ))
            )}
          </section>
        </article>
      </div>,
      document.body,
    );
  }

  if (invoice) {
    const paymentMethods = invoice.payment_methods
      ? invoice.payment_methods
          .split(",")
          .map((method) => paymentMethodLabels[method.trim()] || method.trim())
          .join(", ")
      : "Chưa ghi nhận";
    const invoiceDate = formatInvoiceDate(
      invoice.created_at || invoice.appointment_date,
    );

    return createPortal(
      <div className="invoice-preview min-h-screen bg-slate-100 p-4 sm:p-8">
        <div className="no-print mx-auto mb-4 flex max-w-3xl justify-between gap-3">
          <button
            type="button"
            onClick={() => setInvoice(null)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
          >
            Quay lại phòng khám
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#004282] px-4 py-2 text-sm font-semibold text-white"
          >
            <Printer className="h-4 w-4" />
            In hóa đơn
          </button>
        </div>
        <article className="invoice-print mx-auto max-w-4xl bg-white p-8 shadow-lg sm:p-12">
          <header className="border-t-2 border-slate-900 pt-4 text-center">
            <h1 className="text-2xl font-bold uppercase text-slate-900">
              Hóa đơn thanh toán
            </h1>
            <p className="mt-1 text-sm">{invoiceDate}</p>
            <p className="mt-1 text-sm italic">
              Bản in chi tiết chi phí khám và xét nghiệm
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Số hóa đơn: HD-{invoice.invoice_id}
            </p>
          </header>

          <section className="my-5 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
            <p>
              <span className="font-semibold">Họ tên người mua hàng:</span>{" "}
              {invoice.patient_name}
            </p>
            <p>
              <span className="font-semibold">Mã số khách hàng:</span>{" "}
              {invoice.patient_id}
            </p>
            <p>
              <span className="font-semibold">Tên đơn vị:</span> —
            </p>
            <p>
              <span className="font-semibold">Mã đơn vị:</span> —
            </p>
            <p className="sm:col-span-2">
              <span className="font-semibold">Địa chỉ:</span>{" "}
              {invoice.patient_address || "—"}
            </p>
            <p>
              <span className="font-semibold">Mã số thuế:</span> —
            </p>
            <p>
              <span className="font-semibold">Mã hồ sơ:</span>{" "}
              {invoice.patient_id}
            </p>
            <p>
              <span className="font-semibold">CCCD/Hộ chiếu:</span> —
            </p>
            <p>
              <span className="font-semibold">Hình thức thanh toán:</span>{" "}
              {paymentMethods}
            </p>
            <p>
              <span className="font-semibold">Ngày khám:</span>{" "}
              {formatInvoiceDate(invoice.appointment_date)}
            </p>
            <p className="sm:col-span-2">
              <span className="font-semibold">Bác sĩ:</span>{" "}
              {invoice.doctor_title ? `${invoice.doctor_title} ` : ""}
              {invoice.doctor_name}
            </p>
          </section>

          <table className="invoice-table w-full table-fixed border-collapse border border-slate-900 text-left text-[10px] sm:text-xs">
            <colgroup>
              <col style={{ width: "5%" }} />
              <col style={{ width: "28%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "7%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "10%" }} />
            </colgroup>
            <thead>
              <tr className="text-center font-bold">
                {[
                  "STT",
                  "Tên hàng hóa, dịch vụ",
                  "Đơn vị tính",
                  "Số lượng",
                  "Đơn giá",
                  "Thành tiền",
                  "Thuế suất",
                  "Tiền thuế",
                  "Tổng tiền",
                ].map((heading) => (
                  <th
                    key={heading}
                    className="border border-slate-900 px-1 py-2"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td
                  colSpan="9"
                  className="border border-slate-900 px-2 py-1 font-semibold"
                >
                  I. Chi phí khám và xét nghiệm
                </td>
              </tr>
              {invoice.items.map((item, index) => (
                <tr key={item.item_id} className="align-top">
                  <td className="border border-slate-900 px-1 py-2 text-center">
                    {index + 1}
                  </td>
                  <td className="break-words border border-slate-900 px-2 py-2">
                    {item.description}
                  </td>
                  <td className="border border-slate-900 px-1 py-2 text-center">
                    Lần
                  </td>
                  <td className="border border-slate-900 px-1 py-2 text-center">
                    {item.quantity}
                  </td>
                  <td className="border border-slate-900 px-1 py-2 text-right">
                    {formatCurrency(item.unit_price)}
                  </td>
                  <td className="border border-slate-900 px-1 py-2 text-right">
                    {formatCurrency(item.line_total)}
                  </td>
                  <td className="border border-slate-900 px-1 py-2 text-center">
                    —
                  </td>
                  <td className="border border-slate-900 px-1 py-2 text-right">
                    —
                  </td>
                  <td className="border border-slate-900 px-1 py-2 text-right">
                    {formatCurrency(item.line_total)}
                  </td>
                </tr>
              ))}
              <tr>
                <td
                  colSpan="8"
                  className="border border-slate-900 px-2 py-2 text-right font-semibold"
                >
                  CỘNG
                </td>
                <td className="border border-slate-900 px-1 py-2 text-right font-semibold">
                  {formatCurrency(invoice.total_amount)}
                </td>
              </tr>
              <tr>
                <td
                  colSpan="8"
                  className="border border-slate-900 px-2 py-2 text-right font-bold"
                >
                  Tổng cộng (Total)
                </td>
                <td className="border border-slate-900 px-1 py-2 text-right font-bold">
                  {formatCurrency(invoice.total_amount)}
                </td>
              </tr>
            </tbody>
          </table>

          <div className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
            <p>Thuế suất GTGT: Chưa cấu hình</p>
            <p>Tiền thuế GTGT: Chưa xác định</p>
            <p className="sm:col-span-2">
              Số tiền viết bằng chữ:{" "}
              {numberToVietnameseWords(invoice.total_amount)}
            </p>
          </div>
          <p className="mt-2 text-xs italic text-slate-600">
            Hóa đơn gồm phí khám và các chỉ định xét nghiệm, không bao gồm tiền
            thuốc. Thông tin thuế chưa được cấu hình trong hệ thống; bản in này
            không thay thế hóa đơn điện tử có mã.
          </p>
          <div className="mt-10 grid grid-cols-2 gap-8 text-center text-sm">
            <div>
              <p className="font-bold">Người mua hàng</p>
              <p className="mt-1 italic">(Ký, ghi rõ họ tên)</p>
            </div>
            <div>
              <p className="font-bold">Người bán hàng</p>
              <p className="mt-1 italic">(Ký, ghi rõ họ tên)</p>
            </div>
          </div>
        </article>
      </div>,
      document.body,
    );
  }

  if (loadingInProgress) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Đang kiểm tra bệnh nhân đang khám trong phòng...
      </div>
    );
  }

  if (!patient?.id || !patient?.appointmentId) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6">
        <h2 className="font-bold text-amber-900">
          Không có bệnh nhân nào trong phòng khám
        </h2>
        <p className="mt-2 text-sm text-amber-800">
          Hiện chưa có bệnh nhân nào đang khám. Vui lòng chọn một lịch hẹn từ
          hàng đợi khám bệnh.
        </p>
        <button
          type="button"
          onClick={() => navigate("/doctor")}
          className="mt-4 rounded-lg bg-[#004282] px-4 py-2 text-white"
        >
          Quay lại hàng đợi
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {saveError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {saveError}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
        <span>
          {recordLookupState === "loading"
            ? "Đang kiểm tra bệnh án theo lịch hẹn..."
            : recordLookupState === "error"
              ? "Chưa xác minh được bệnh án"
              : recordId
                ? `Đã xác minh bệnh án #${recordId}`
                : "Chưa có bệnh án cho lịch hẹn này"}
        </span>
        <button
          type="button"
          disabled={isSaving || isSendingLabs || isSendingRx}
          onClick={() => {
            setSaveError("");
            setRecordRefreshKey((value) => value + 1);
          }}
          className="rounded-lg border border-blue-200 px-3 py-1 text-blue-700 disabled:opacity-50"
        >
          Kiểm tra lại bệnh án
        </button>
      </div>
      {recordId && (
        <p className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
          Bệnh án hiện tại: #{recordId}
        </p>
      )}
      {/* Toast Saved */}
      {saveSuccess && (
        <div className="fixed top-20 right-8 bg-emerald-600 text-white px-5 py-3 rounded-xl shadow-xl flex items-center gap-3 z-50">
          <CheckCircle2 className="w-5 h-5" />
          <span className="font-semibold">{toastMessage}</span>
        </div>
      )}

      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/doctor")}
            className="p-2 hover:bg-slate-100 rounded-xl transition text-slate-600"
            title="Quay lại danh sách chờ"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Stethoscope className="w-6 h-6 text-[#004282]" />
              {patient.isConclusion || patient.status === "LAB_READY"
                ? `Phòng Khám - Khám Tổng Kết & Đọc KQ: ${patient.queueNumber}`
                : `Phòng Khám Lâm Sàng - Số Thứ Tự: ${patient.queueNumber}`}
            </h2>
            <span className="text-xs text-slate-500">
              Mã hồ sơ:{" "}
              <strong className="text-slate-800">
                {patient.patientId ?? "—"}
              </strong>{" "}
              • Ngày khám: {patient.appointmentDate ?? "Chưa có thông tin"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold shadow-sm transition"
          >
            <Printer className="w-4 h-4 text-slate-500" />
            In phiếu
          </button>
          <button
            type="button"
            onClick={handlePrintInvoice}
            disabled={
              isIssuingInvoice ||
              isSaving ||
              isSendingLabs ||
              labListStatus !== "ready" ||
              !recordId ||
              labOrders.length > 0
            }
            className="flex items-center gap-1.5 rounded-xl border border-blue-200 px-3.5 py-2 text-xs font-semibold text-[#004282] shadow-sm transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            {isIssuingInvoice ? "Đang lập hóa đơn..." : "In hóa đơn"}
          </button>
          <button
            type="button"
            onClick={handlePrintMedicalReport}
            disabled={
              isPreparingReport ||
              isSaving ||
              !recordId ||
              recordLookupState !== "ready"
            }
            className="flex items-center gap-1.5 rounded-xl border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            {isPreparingReport ? "Đang tải kết quả..." : "In kết quả khám"}
          </button>

          {/* Nút gửi bệnh nhân đi làm xét nghiệm (khi có chỉ định CLS và chưa phải ca kết luận) */}
          {labOrders.length > 0 &&
            !patient.isConclusion &&
            patient.status !== "LAB_READY" && (
              <button
                onClick={handleSendToLab}
                disabled={
                  isSendingLabs ||
                  isSaving ||
                  labListStatus !== "ready" ||
                  !recordId
                }
                className="flex items-center gap-1.5 px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold shadow-md transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <FlaskConical className="w-4 h-4" />
                {isSendingLabs
                  ? "Đang gửi chỉ định..."
                  : "Chỉ định & Gửi làm CLS"}
              </button>
            )}

          {/* Nút hoàn tất khám & lưu bệnh án */}
          <button
            onClick={handleSaveRecord}
            disabled={
              isSaving || isSendingLabs || recordLookupState !== "ready"
            }
            className="flex items-center gap-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {isSaving ? "Đang lưu..." : "Lưu bệnh án"}
          </button>
          <button
            type="button"
            onClick={() => handleCompleteAppointment(false)}
            disabled={isSaving || isSendingLabs}
            className="flex items-center gap-1.5 px-4 py-2 bg-[#004282] hover:bg-[#002f5e] text-white rounded-xl text-xs font-bold disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            Hoàn tất lịch hẹn
          </button>
        </div>
      </div>

      {/* Patient Header Banner (Giống thẻ bệnh nhân Isofhcare) */}
      <div className="bg-gradient-to-r from-[#004282] to-[#0066cc] text-white p-5 rounded-2xl shadow-md">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/20 flex items-center justify-center font-bold text-xl text-white">
              {(patient.fullName ?? "?").charAt(0)}
            </div>
            <div>
              <div className="flex items-center gap-3 flex-wrap">
                <h3 className="text-xl font-bold text-white">
                  {patient.fullName}
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/20 text-white">
                  {patient.gender} • {patient.age} tuổi ({patient.dob})
                </span>
                {patient.hasInsurance ? (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500 text-white flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" /> BHYT:{" "}
                    {patient.insuranceNumber}
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-xs bg-amber-400 text-slate-900 font-semibold">
                    Khám theo yêu cầu
                  </span>
                )}
              </div>
              <div className="text-xs text-blue-100 mt-1.5 flex items-center gap-4 flex-wrap">
                <span>
                  Điện thoại: <strong>{patient.phone}</strong>
                </span>
                <span>•</span>
                <span>Địa chỉ: {patient.address}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Thông báo ca khám tổng kết khi đã có đủ kết quả CLS */}
      {(patient.isConclusion || patient.status === "LAB_READY") && (
        <div className="bg-emerald-50 border border-emerald-200 p-3.5 rounded-xl flex items-center justify-between text-xs text-emerald-800">
          <div className="font-medium">
            <strong>
              ✓ Bệnh nhân đã hoàn thành đầy đủ kết quả Cận lâm sàng.
            </strong>{" "}
            Bác sĩ xem các phiếu kết quả chi tiết bên dưới để chẩn đoán xác định
            và kê đơn điều trị.
          </div>
          <span className="font-semibold text-emerald-700 bg-emerald-100/80 px-2.5 py-1 rounded">
            Đã có đủ kết quả
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Sinh hiệu & Khám lâm sàng */}
        <div className="lg:col-span-2 space-y-6">
          {/* Sinh hiệu (Vital Signs) */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wide flex items-center gap-2 mb-4 border-b pb-2">
              <Activity className="w-4 h-4 text-[#004282]" />
              Dấu Hiệu Sinh Tồn (Sinh hiệu)
            </h4>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {/* Huyết áp */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <label className="text-xs text-slate-500 block mb-1 font-medium">
                  Huyết áp (mmHg)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    value={vitals.bpSystolic}
                    onChange={(e) =>
                      setVitals({
                        ...vitals,
                        bpSystolic:
                          e.target.value === "" ? "" : Number(e.target.value),
                      })
                    }
                    className="w-14 p-1.5 text-center font-bold text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#004282]"
                  />
                  <span className="text-slate-400 font-bold">/</span>
                  <input
                    type="number"
                    value={vitals.bpDiastolic}
                    onChange={(e) =>
                      setVitals({
                        ...vitals,
                        bpDiastolic:
                          e.target.value === "" ? "" : Number(e.target.value),
                      })
                    }
                    className="w-14 p-1.5 text-center font-bold text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#004282]"
                  />
                </div>
                <span
                  className={`text-[11px] mt-1 block font-semibold ${vitals.bpSystolic >= 140 ? "text-red-600" : "text-emerald-600"}`}
                >
                  {vitals.bpSystolic === ""
                    ? "Chưa có số đo"
                    : vitals.bpSystolic >= 140
                      ? "Huyết áp cao"
                      : "Đã nhập số đo"}
                </span>
              </div>

              {/* Mạch */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <label className="text-xs text-slate-500 block mb-1 font-medium">
                  Mạch (nhịp/phút)
                </label>
                <input
                  type="number"
                  value={vitals.heartRate}
                  onChange={(e) =>
                    setVitals({
                      ...vitals,
                      heartRate:
                        e.target.value === "" ? "" : Number(e.target.value),
                    })
                  }
                  className="w-full p-1.5 text-center font-bold text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#004282]"
                />
                <span className="text-[11px] text-slate-400 mt-1 block">
                  60 - 100 ck/phút
                </span>
              </div>

              {/* Thân nhiệt */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <label className="text-xs text-slate-500 block mb-1 font-medium">
                  Nhiệt độ (°C)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={vitals.temperature}
                  onChange={(e) =>
                    setVitals({
                      ...vitals,
                      temperature:
                        e.target.value === "" ? "" : Number(e.target.value),
                    })
                  }
                  className="w-full p-1.5 text-center font-bold text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#004282]"
                />
                <span className="text-[11px] text-slate-500 mt-1 block">
                  {vitals.temperature === ""
                    ? "Chưa có số đo"
                    : "Đã nhập số đo"}
                </span>
              </div>

              {/* SpO2 */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <label className="text-xs text-slate-500 block mb-1 font-medium">
                  SpO2 (%)
                </label>
                <input
                  type="number"
                  value={vitals.spo2}
                  onChange={(e) =>
                    setVitals({
                      ...vitals,
                      spo2: e.target.value === "" ? "" : Number(e.target.value),
                    })
                  }
                  className="w-full p-1.5 text-center font-bold text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#004282]"
                />
                <span className="text-[11px] text-slate-500 mt-1 block">
                  {vitals.spo2 === "" ? "Chưa có số đo" : "Đã nhập số đo"}
                </span>
              </div>

              {/* Chiều cao & Cân nặng & BMI */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 col-span-2 sm:col-span-3 md:col-span-4 flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-4">
                  <div>
                    <label className="text-xs text-slate-500 block font-medium">
                      Cân nặng (kg)
                    </label>
                    <input
                      type="number"
                      value={vitals.weight}
                      onChange={(e) =>
                        setVitals({
                          ...vitals,
                          weight:
                            e.target.value === "" ? "" : Number(e.target.value),
                        })
                      }
                      className="w-20 p-1.5 text-center font-bold text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#004282]"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 block font-medium">
                      Chiều cao (cm)
                    </label>
                    <input
                      type="number"
                      value={vitals.height}
                      onChange={(e) =>
                        setVitals({
                          ...vitals,
                          height:
                            e.target.value === "" ? "" : Number(e.target.value),
                        })
                      }
                      className="w-20 p-1.5 text-center font-bold text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#004282]"
                    />
                  </div>
                </div>

                <div className="bg-white px-4 py-2 rounded-xl border border-blue-100 flex items-center gap-3 shadow-sm">
                  <div>
                    <div className="text-xs text-slate-400 font-medium">
                      Chỉ số BMI (Tự động)
                    </div>
                    <div className="text-lg font-black text-[#004282]">
                      {bmi} kg/m²
                    </div>
                  </div>
                  <div className={`text-xs ${getBmiStatus(Number(bmi)).color}`}>
                    {getBmiStatus(Number(bmi)).label}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Quá trình bệnh lý & Khám lâm sàng */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
            <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wide flex items-center gap-2 border-b pb-2">
              <FileText className="w-4 h-4 text-[#004282]" />
              Hỏi Bệnh & Khám Lâm Sàng
            </h4>

            {/* Lưu ý về bệnh nhân (Do bác sĩ điền) */}
            <div>
              <label className="text-xs font-semibold text-slate-700 flex items-center justify-between mb-1">
                <span className="flex items-center gap-1.5 text-amber-800 font-bold">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  Lưu ý về bệnh nhân:
                </span>
                <span className="text-[11px] text-slate-400 font-normal">
                  Bác sĩ ghi chú (tiền sử, dị ứng, chống chỉ định...)
                </span>
              </label>
              <textarea
                rows={2}
                value={patientNotes}
                onChange={(e) => setPatientNotes(e.target.value)}
                placeholder="Nhập lưu ý đặc biệt về bệnh nhân (tiền sử bệnh, dị ứng thuốc, dặn dò lưu ý...)..."
                className="w-full p-2.5 text-sm bg-amber-50/50 border border-amber-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Lý do vào viện & Diễn biến bệnh:{" "}
                <span className="text-red-600">*</span>
              </label>
              <textarea
                rows={2}
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                placeholder="Nhập lý do đến khám, thời gian khởi phát, vị trí đau..."
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#004282]/20 focus:border-[#004282]"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Khám lâm sàng các cơ quan (Tuần hoàn, Hô hấp, Tiêu hóa, Thần
                kinh...): <span className="text-red-600">*</span>
              </label>
              <textarea
                rows={3}
                value={examNotes}
                onChange={(e) => setExamNotes(e.target.value)}
                placeholder="Ghi nhận tiếng tim, rì rào phế nang, sờ nắn bụng..."
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#004282]/20 focus:border-[#004282]"
              />
            </div>

            {/* ICD-10 & Diagnosis */}
            <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-100 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#004282] uppercase tracking-wide">
                  Chẩn Đoán Bệnh & Mã ICD-10 Chính:{" "}
                  <span className="text-red-600">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">Mã ICD-10:</span>
                  <select
                    value={selectedIcd}
                    onChange={(e) => setSelectedIcd(e.target.value)}
                    className="p-1.5 text-xs font-bold bg-white border border-blue-300 rounded-lg text-[#004282] focus:outline-none"
                  >
                    <option value="" disabled>
                      Chọn mã ICD-10
                    </option>
                    {icdCatalog.map((icd) => (
                      <option key={icd.code} value={icd.code}>
                        [{icd.code}] - {icd.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <input
                type="text"
                value={preliminaryDiagnosis}
                onChange={(e) => setPreliminaryDiagnosis(e.target.value)}
                disabled={isRecordLocked}
                placeholder="Chẩn đoán sơ bộ (trước khi có CLS)... *"
                className="w-full p-2 text-xs text-slate-700 bg-white border border-blue-200 rounded-xl"
              />

              <input
                type="text"
                value={diagnosisDetails}
                onChange={(e) => setDiagnosisDetails(e.target.value)}
                disabled={isRecordLocked}
                placeholder="Chi tiết chẩn đoán xác định..."
                className="w-full p-2.5 text-sm font-semibold text-slate-800 bg-white border border-blue-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#004282]/30"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-[11px] font-bold text-red-700 block mb-1">
                    Dị ứng thuốc / thức ăn (lưu hồ sơ BN):
                  </label>
                  <input
                    type="text"
                    value={patientAllergies}
                    onChange={(e) => setPatientAllergies(e.target.value)}
                    disabled={isRecordLocked}
                    placeholder="VD: Penicillin, Paracetamol..."
                    className="w-full p-2 text-xs bg-white border border-red-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">
                    Tiền sử bệnh nền (lưu hồ sơ BN):
                  </label>
                  <input
                    type="text"
                    value={patientHistory}
                    onChange={(e) => setPatientHistory(e.target.value)}
                    disabled={isRecordLocked}
                    placeholder="VD: Tăng huyết áp, ĐTĐ tuýp 2..."
                    className="w-full p-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>

          {prescriptionWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-1.5">
              <div className="text-xs font-bold text-amber-900 uppercase flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Cảnh báo an toàn đơn thuốc ({prescriptionWarnings.length})
              </div>
              {prescriptionWarnings.map((w, i) => (
                <div
                  key={i}
                  className={`text-xs ${w.severity === "CRITICAL" ? "text-red-700 font-bold" : "text-amber-900"}`}
                >
                  • {w.message}
                </div>
              ))}
            </div>
          )}

          {/* Hướng xử trí, Dặn dò & Hẹn tái khám */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
            <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wide flex items-center gap-2 border-b pb-2">
              <Clock className="w-4 h-4 text-[#004282]" />
              Hướng Xử Trí, Lời Dặn & Hẹn Tái Khám (BR13 & BR14)
            </h4>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Hướng xử trí bắt buộc trước khi hoàn tất lượt khám:{" "}
                <span className="text-red-600">*</span>
              </label>
              <select
                value={disposition}
                onChange={(e) => setDisposition(e.target.value)}
                disabled={isRecordLocked}
                className="w-full p-2.5 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl"
              >
                {DISPOSITION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {(disposition === "TRANSFER" || disposition === "ADMIT") && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                <input
                  type="text"
                  value={transferDestination}
                  onChange={(e) => setTransferDestination(e.target.value)}
                  disabled={isRecordLocked}
                  placeholder={
                    disposition === "ADMIT"
                      ? "Khoa nội trú tiếp nhận..."
                      : "Bệnh viện / Tuyến chuyển đến..."
                  }
                  className="p-2 text-xs bg-white border border-amber-300 rounded-lg"
                />
                <input
                  type="text"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  disabled={isRecordLocked}
                  placeholder="Lý do nhập viện / chuyển tuyến..."
                  className="p-2 text-xs bg-white border border-amber-300 rounded-lg"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end p-3 rounded-xl bg-blue-50/50 border border-blue-100">
              <div>
                <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                  Ngày hẹn tái khám:
                </label>
                <input
                  type="date"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                  className="w-full p-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                  Nội dung tái khám:
                </label>
                <input
                  type="text"
                  value={followUpNote}
                  onChange={(e) => setFollowUpNote(e.target.value)}
                  placeholder="VD: Đọc KQ xét nghiệm, kiểm tra HA..."
                  className="w-full p-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="button"
                disabled={!followUpDate || isCreatingFollowUp}
                onClick={handleCreateFollowUp}
                className="px-3 py-2 rounded-lg bg-[#004282] text-white text-xs font-semibold hover:bg-blue-900 disabled:opacity-50"
              >
                {isCreatingFollowUp ? "Đang tạo..." : "Tạo lịch tái khám"}
              </button>
            </div>

            <textarea
              rows={2}
              value={doctorAdvice}
              onChange={(e) => setDoctorAdvice(e.target.value)}
              disabled={isRecordLocked}
              placeholder="Chế độ ăn uống, sinh hoạt, tập luyện, dấu hiệu cần tái khám ngay..."
              className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#004282]/20 focus:border-[#004282]"
            />
          </div>

          {/* Lịch sử khám */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h4 className="text-sm font-bold text-slate-800">
              Lịch sử khám ({history.length})
            </h4>
            {historyError ? <p role="alert">{historyError}</p> : history.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Chưa có lần khám trước.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {history.map((h) => (
                  <li key={h.record_id}>
                    <button
                      type="button"
                      onClick={() => handleViewHistory(h.record_id)}
                      className="w-full rounded-lg border border-slate-100 p-2 text-left text-xs hover:bg-slate-50"
                    >
                      <span className="font-semibold">{h.diagnosis_icd10}</span>
                      <span className="ml-2 text-slate-500">
                        {h.visit_date} · {h.doctor_name}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {historyDetailState === "loading" && (
              <p className="mt-2 text-xs text-slate-500">
                Đang tải chi tiết...
              </p>
            )}
            {historyDetailState === "error" && <p role="alert">Không tải được chi tiết. Hãy chọn lại lần khám.</p>}
            {historyDetailState === "ready" && historyDetail && (
              <PreviousVisit record={historyDetail} close={() => setHistoryDetail(null)} />
            )}
          </div>
        </div>

        {/* Right Column: Chỉ định Cận lâm sàng & Kê đơn thuốc */}
        <div className="space-y-6">
          {/* Cận lâm sàng */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <div className="flex items-center justify-between mb-3 border-b pb-2">
              <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wide flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-purple-600" />
                Cận Lâm Sàng — Bản nháp ({labOrders.length})
              </h4>
              <button
                onClick={() => setShowLabModal(true)}
                className="text-xs text-[#004282] hover:text-[#002f5e] font-bold flex items-center gap-1 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200 transition"
              >
                <Plus className="w-3.5 h-3.5" /> Chỉ định
              </button>
            </div>

            {labOrders.length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center italic">
                Chưa chọn chỉ định mới. Các lựa chọn bên dưới chưa gửi lên hệ
                thống.
              </div>
            ) : (
              <div className="space-y-2.5">
                {labOrders.map((test) => (
                  <div
                    key={test.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-800 leading-snug">
                        {test.name}
                      </span>
                      <button
                        onClick={() => handleToggleLab(test)}
                        className="text-slate-400 hover:text-red-500 transition"
                        title="Xóa chỉ định"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between mt-2 text-[11px] text-slate-500">
                      <span className="font-mono">{test.code}</span>
                      <span className="text-purple-700 font-medium bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                        {test.status}
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] text-amber-700">
                      Bản nháp chưa gửi. Không có phiếu kết quả để xem.
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Chỉ định CLS đã ghi nhận thật từ backend */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-800">
                Chỉ định đã gửi ({existingLabRequests.length})
              </h4>
              <button
                type="button"
                disabled={!recordId || isSendingLabs}
                onClick={() => {
                  setSaveError("");
                  setLabRefreshKey((value) => value + 1);
                }}
                className="rounded-lg border border-blue-200 px-2 py-1 text-xs font-semibold text-blue-700 disabled:opacity-50"
              >
                Tải lại chỉ định
              </button>
            </div>
            {!recordId ? (
              <p className="mt-2 text-xs text-slate-500">
                Cần lưu hoặc tải bệnh án trước.
              </p>
            ) : labListStatus === "loading" ? (
              <p className="mt-2 text-xs text-slate-500">
                Đang tải chỉ định...
              </p>
            ) : labListStatus === "error" ? (
              <p className="mt-2 text-xs text-red-700">
                Không xác minh được chỉ định đã gửi. Hãy tải lại.
              </p>
            ) : existingLabRequests.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Chưa có chỉ định được ghi nhận.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {existingLabRequests.map((req) => (
                  <li
                    key={req.lab_request_id}
                    className="rounded-lg border border-slate-100 p-2 text-xs flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-medium">{req.test_type}</span>
                      <span className="ml-2 text-slate-500">
                        {req.status || "Chưa rõ trạng thái"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {req.status === "REQUESTED" && (
                        <button
                          type="button"
                          disabled={loadingLabResultId === req.lab_request_id}
                          onClick={() =>
                            handleDeleteLabRequest(req.lab_request_id)
                          }
                          className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 size={12} />
                          Xóa
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={loadingLabResultId === req.lab_request_id}
                        onClick={() => handleViewLabResult(req.lab_request_id)}
                        className="inline-flex items-center gap-1 rounded border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                      >
                        <Eye size={12} />
                        {loadingLabResultId === req.lab_request_id
                          ? "..."
                          : "Xem KQ"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {selectedLabResult && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>
                    KQ CLS #{selectedLabResult.lab_request_id}:{" "}
                    {selectedLabResult.test_type}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedLabResult(null)}
                    className="text-slate-500 hover:text-slate-800"
                  >
                    ✕
                  </button>
                </div>
                <p className="text-slate-600">{selectedLabResult.message}</p>
                {selectedLabResult.is_completed && (
                  <LabResultView data={selectedLabResult.result_data} />
                )}
              </div>
            )}
          </div>

          {/* Đơn thuốc điện tử */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b pb-2">
              <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wide flex items-center gap-2">
                <Pill className="w-4 h-4 text-emerald-600" />
                Đơn Thuốc ({prescriptions.length} nháp)
              </h4>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMedModalError("");
                    setShowMedModal(true);
                  }}
                  className="text-xs text-emerald-700 hover:text-emerald-800 font-bold flex items-center gap-1 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 transition"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm thuốc
                </button>
                {prescriptions.length > 0 && (
                  <button
                    type="button"
                    disabled={isSavingPrescription || !recordId}
                    onClick={handleSavePrescription}
                    className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1 px-2.5 py-1 rounded-lg disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {isSavingPrescription ? "Đang gửi..." : "Lưu đơn"}
                  </button>
                )}
              </div>
            </div>

            {!recordId && (
              <p className="text-xs text-amber-700">
                Cần lưu bệnh án để có mã bệnh án trước khi gửi đơn thuốc (POST
                /doctor/prescriptions).
              </p>
            )}
            {prescriptions.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center italic">
                Chưa có thuốc nào trong đơn nháp.
              </div>
            ) : (
              <div className="space-y-3">
                {prescriptions.map((med, index) => (
                  <div
                    key={med.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-900">
                          {index + 1}. {med.name} (ID: {med.med_id})
                        </span>
                        <span className="ml-2 text-slate-500">
                          SL:{" "}
                          <strong>
                            {med.quantity} {med.unit}
                          </strong>{" "}
                          • {Number(med.unit_price).toLocaleString("vi-VN")}đ
                        </span>
                      </div>
                      <button
                        onClick={() => handleRemoveMedication(med.id)}
                        className="text-slate-400 hover:text-red-500 transition"
                        title="Xóa thuốc"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-slate-600 mt-1 italic text-[11px] bg-white p-1.5 rounded border border-slate-100">
                      Liều dùng: {med.dosage || med.frequency}{" "}
                      {med.note ? `(${med.note})` : ""}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {existingPrescriptions.length > 0 && (
              <div className="border-t pt-3 space-y-2">
                <p className="text-xs font-bold text-slate-700">
                  Đơn thuốc đã lưu trên hệ thống ({existingPrescriptions.length}
                  ):
                </p>
                {existingPrescriptions.map((p) => (
                  <div
                    key={p.prescription_id}
                    className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-2.5 text-xs space-y-1"
                  >
                    <div className="font-semibold text-emerald-900">
                      Đơn #{p.prescription_id}
                    </div>
                    {(p.details || []).map((d, idx) => (
                      <div key={d.detail_id ?? idx} className="text-slate-700">
                        • {d.med_name || `Thuốc #${d.med_id}`} × {d.quantity} —{" "}
                        {d.dosage}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODAL: Thêm thuốc mới */}
      {showMedModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-[#004282] text-white p-4 flex items-center justify-between">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Pill className="w-5 h-5" /> Kê Thuốc Mới Vào Đơn
              </h3>
              <button
                onClick={() => setShowMedModal(false)}
                className="text-white/80 hover:text-white font-bold text-lg"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4">
              {medModalError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {medModalError}
                </div>
              )}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Chọn thuốc theo danh mục DB:
                </label>
                <select
                  value={newMed.med_id}
                  onChange={(e) => {
                    const found = medicines.find(
                      (m) => Number(m.med_id) === Number(e.target.value),
                    );
                    if (found) {
                      setNewMed({
                        ...newMed,
                        med_id: found.med_id,
                        name: found.name,
                        unit: found.unit,
                        unit_price: found.unit_price,
                        dosage: "",
                        frequency: "",
                      });
                    }
                  }}
                  disabled={
                    medicineListStatus !== "ready" || medicines.length === 0
                  }
                  className="w-full p-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:border-[#004282]"
                >
                  {medicineListStatus === "loading" && (
                    <option value="">Đang tải danh mục thuốc...</option>
                  )}
                  {medicineListStatus === "error" && (
                    <option value="">Không tải được danh mục thuốc</option>
                  )}
                  {medicineListStatus === "ready" && medicines.length === 0 && (
                    <option value="">Danh mục thuốc trống</option>
                  )}
                  {medicines.map((m) => (
                    <option key={m.med_id} value={m.med_id}>
                      [ID #{m.med_id}] {m.name} (
                      {Number(m.unit_price).toLocaleString("vi-VN")}đ/{m.unit})
                    </option>
                  ))}
                </select>
                {medicineListStatus === "error" && (
                  <p className="mt-1 text-xs text-red-600">
                    Không thể kê thuốc khi chưa tải được danh mục từ máy chủ.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Số lượng:
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={newMed.quantity}
                    onChange={(e) =>
                      setNewMed({
                        ...newMed,
                        quantity:
                          e.target.value === "" ? "" : Number(e.target.value),
                      })
                    }
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Đơn giá từ danh mục:
                  </label>
                  <div className="rounded-xl border border-slate-200 bg-slate-100 p-2.5 text-sm text-slate-700">
                    {newMed.med_id
                      ? `${Number(newMed.unit_price).toLocaleString("vi-VN")}đ/${newMed.unit}`
                      : "Chưa chọn thuốc"}
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Liều dùng (dosage) <span className="text-red-500">*</span>:
                </label>
                <input
                  type="text"
                  value={newMed.dosage}
                  onChange={(e) =>
                    setNewMed({
                      ...newMed,
                      dosage: e.target.value,
                      frequency: e.target.value,
                    })
                  }
                  placeholder="Ví dụ: Sáng 1 viên, Tối 1 viên..."
                  className="w-full p-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Ghi chú (note):
                </label>
                <input
                  type="text"
                  value={newMed.note}
                  onChange={(e) =>
                    setNewMed({ ...newMed, note: e.target.value })
                  }
                  placeholder="Ví dụ: Uống sau khi ăn..."
                  className="w-full p-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Lưu ý / thời gian dùng (không bắt buộc):
                </label>
                <input
                  type="text"
                  value={newMed.duration}
                  onChange={(e) =>
                    setNewMed({ ...newMed, duration: e.target.value })
                  }
                  placeholder="Ví dụ: Trước ăn 30 phút, trong 4 tuần"
                  className="w-full p-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  onClick={() => setShowMedModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Hủy
                </button>
                <button
                  onClick={handleAddMedication}
                  disabled={
                    medicineListStatus !== "ready" || medicines.length === 0
                  }
                  className="px-5 py-2 text-xs font-bold bg-[#004282] hover:bg-[#002f5e] text-white rounded-xl shadow transition disabled:opacity-50"
                >
                  Thêm vào đơn thuốc
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Chỉ định Cận lâm sàng */}
      {showLabModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-[#004282] text-white p-4 flex items-center justify-between">
              <h3 className="font-bold text-base flex items-center gap-2">
                <FlaskConical className="w-5 h-5" /> Chỉ Định Xét Nghiệm & Chẩn
                Đoán Hình Ảnh
              </h3>
              <button
                onClick={() => setShowLabModal(false)}
                className="text-white/80 hover:text-white font-bold text-lg"
              >
                ✕
              </button>
            </div>

            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-3">
              <p className="text-xs text-slate-500 mb-2">
                Giá dịch vụ được lấy từ danh mục đang hoạt động trên hệ thống.
                Việc tích chọn chỉ tạo bản nháp.
              </p>

              {labServicesStatus === "loading" ? (
                <p className="text-xs text-slate-500">
                  Đang tải danh mục xét nghiệm...
                </p>
              ) : labServicesStatus === "error" ? (
                <p className="text-xs text-red-700">
                  Không thể tải danh mục xét nghiệm: {labServicesError}
                </p>
              ) : labServices.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Hiện chưa có dịch vụ xét nghiệm đang hoạt động.
                </p>
              ) : (
                labServices.map((test) => {
                  const isSelected = labOrders.some(
                    (lab) =>
                      Number(lab.lab_service_id) ===
                      Number(test.lab_service_id),
                  );
                  return (
                    <div
                      key={test.lab_service_id}
                      onClick={() => handleToggleLab(test)}
                      className={`p-3 rounded-xl border text-xs flex items-center justify-between cursor-pointer transition ${
                        isSelected
                          ? "bg-blue-50 border-[#004282] shadow-sm"
                          : "bg-slate-50 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="w-4 h-4 text-[#004282] rounded"
                        />
                        <div>
                          <div className="font-semibold text-slate-900">
                            {test.name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Mã: {test.code}
                            {test.description ? ` • ${test.description}` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] font-semibold text-slate-700">
                          {Number(test.unit_price).toLocaleString("vi-VN")}đ
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t flex justify-end">
              <button
                onClick={() => setShowLabModal(false)}
                className="px-5 py-2 text-xs font-bold bg-[#004282] hover:bg-[#002f5e] text-white rounded-xl shadow transition"
              >
                Lưu lựa chọn (chưa gửi)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExaminationRoom;

function PreviousVisit({ record, close }) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const v = record.vital_signs || {};
  const drugs = record.prescriptions.flatMap(p => p.details);
  const bmi = v.weight > 0 && v.height > 0 ? (v.weight / (v.height / 100) ** 2).toFixed(1) : null;
  return (
    <dialog ref={dialog} onCancel={close} aria-labelledby="past-title"
      className="m-auto max-h-[88vh] w-[94vw] max-w-3xl rounded-2xl bg-white text-sm text-slate-800 shadow-xl backdrop:bg-slate-900/50">
      <header className="sticky top-0 z-10 flex items-center justify-between bg-blue-900 p-4 text-white">
        <h2 id="past-title" className="font-bold">Lần khám ngày {record.appointment_date.split("-").reverse().join("/")} · {record.visit_time}</h2>
        <button type="button" onClick={close} className="rounded-lg border px-3 py-1">Đóng</button>
      </header>
      <div className="space-y-4 p-5">
        <p className="rounded-xl bg-blue-50 p-3"><strong>{record.patient_name}</strong> · BS. {record.doctor_name} · {record.department_name} · Phòng {record.room_number}</p>
        <h3 className="font-bold text-blue-900">Sinh hiệu</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Object.entries({ ...v, BMI: bmi }).filter(([,x]) => x != null && x !== "").map(([k,x]) =>
            <p key={k} className="rounded-lg bg-slate-50 p-2">{VITAL_LABELS[k] || k} <strong>{String(x)}</strong></p>)}
          {!Object.keys(v).length && <p>Chưa ghi nhận.</p>}
        </div>
        <dl className="space-y-2">
          {[["Lý do khám",record.patient_notes],["Triệu chứng",record.symptoms],
            ["Khám lâm sàng",record.exam_notes || record.notes],["Chẩn đoán ban đầu",record.preliminary_diagnosis],
            ["Chẩn đoán", [record.diagnosis_icd10,record.diagnosis_details].filter(Boolean).join(" · ")],
            ["Lời dặn",record.doctor_advice]].map(([label,value]) =>
            <div key={label} className="grid gap-1 border-b border-slate-100 pb-2 sm:grid-cols-[10rem_1fr]">
              <dt className="font-semibold">{label}</dt><dd className="whitespace-pre-wrap break-words">{value || "Chưa ghi nhận"}</dd>
            </div>)}
        </dl>
        <h3 className="font-bold text-blue-900">Kết quả cận lâm sàng</h3>
        {!record.lab_requests.length && <p>Không có chỉ định.</p>}
        {record.lab_requests.map(lab => <section key={lab.lab_request_id} className="rounded-xl border p-3">
          <strong>{lab.test_type}</strong>
          {lab.result_data ? <LabResultView data={lab.result_data} /> : <p>Chưa có dữ liệu kết quả.</p>}
        </section>)}
        <h3 className="font-bold text-blue-900">Đơn thuốc</h3>
        {!drugs.length && <p>Không có thuốc được kê.</p>}
        {drugs.map(drug => <p key={drug.detail_id}><strong>{drug.medicine_name}</strong> · {drug.quantity} {drug.unit} · {drug.dosage} {drug.note}</p>)}
      </div>
    </dialog>
  );
}
