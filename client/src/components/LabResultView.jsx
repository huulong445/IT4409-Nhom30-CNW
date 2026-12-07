const labels = {
  wbc: "Bạch cầu (WBC)", rbc: "Hồng cầu (RBC)", hgb: "Hemoglobin (HGB)",
  plt: "Tiểu cầu (PLT)", neutrophil_pct: "Bạch cầu trung tính (%)",
  lymphocyte_pct: "Bạch cầu lympho (%)", glucose_fasting: "Glucose lúc đói",
  hba1c: "HbA1c", cholesterol_total: "Cholesterol toàn phần", triglyceride: "Triglyceride",
  hdl_c: "HDL-C", ldl_c: "LDL-C", heart_rate: "Nhịp tim", fetal_heart_rate: "Nhịp tim thai",
  gestational_age_weeks: "Tuổi thai (tuần)", crl: "Chiều dài đầu mông (CRL)",
  nuchal_translucency: "Độ mờ da gáy", lvef: "Phân suất tống máu (LVEF)",
  troponin_t_hs: "Troponin T hs", rhythm: "Nhịp tim", axis: "Trục điện tim",
  appearance: "Đặc điểm mẫu", wbc_stool: "Bạch cầu trong phân", rbc_stool: "Hồng cầu trong phân",
  rotavirus_antigen: "Kháng nguyên Rotavirus", h_pylori_rapid_test: "Test nhanh H. pylori",
  method: "Phương pháp", finding: "Mô tả / nhận xét", conclusion: "Kết luận", note: "Ghi chú",
  value: "Kết quả", unit: "Đơn vị", ref: "Khoảng tham chiếu", flag: "Đánh dấu",
};
const labelFor = key => Object.hasOwn(labels, key) ? labels[key] : key.replace(/_/g, " ");
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isMeasurement = value => isObject(value) && Object.hasOwn(value, "value");
const metadata = ["finding", "conclusion", "note"];
const flags = {
  NORMAL: ["Bình thường", "bg-emerald-50 text-emerald-700"],
  HIGH: ["Cao", "bg-amber-50 text-amber-800"],
  LOW: ["Thấp", "bg-amber-50 text-amber-800"],
  ABNORMAL: ["Bất thường", "bg-red-50 text-red-700"],
};
function Value({ value }) {
  if (value == null || value === "") return <span className="text-slate-400">—</span>;
  if (Array.isArray(value)) return <ul className="list-disc space-y-1 pl-5">{value.map((v, i) => <li key={i}><Value value={v} /></li>)}</ul>;
  if (isObject(value)) return <dl className="space-y-1">{Object.entries(value).map(([k, v]) => <div key={k}><dt className="font-semibold">{labelFor(k)}</dt><dd className="pl-2"><Value value={v} /></dd></div>)}</dl>;
  return <span className="whitespace-pre-wrap break-words">{typeof value === "boolean" ? (value ? "Có" : "Không") : String(value)}</span>;
}
function Flag({ value }) {
  if (value == null || value === "") return <Value value={null} />;
  const flag = typeof value === "string" && Object.hasOwn(flags, value) ? flags[value] : null;
  return flag ? <span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${flag[1]}`}>{flag[0]}</span> : <Value value={value} />;
}
export default function LabResultView({ data }) {
  let parsed = data;
  if (typeof data === "string") {
    try { parsed = JSON.parse(data); } catch { parsed = data; }
  }
  if (parsed == null || parsed === "" || (isObject(parsed) && !Object.keys(parsed).length)) return <p className="text-sm text-slate-500">Chưa có nội dung kết quả.</p>;
  if (!isObject(parsed)) return <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm"><Value value={parsed} /></div>;
  const entries = Object.entries(parsed);
  const measures = entries.filter(([k, v]) => !metadata.includes(k) && isMeasurement(v));
  const descriptions = entries.filter(([k, v]) => metadata.includes(k) || !isMeasurement(v));
  return (
    <div className="space-y-3 text-sm text-slate-700">
      {measures.length > 0 && <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600"><tr>{["Chỉ số", "Kết quả", "Đơn vị", "Tham chiếu", "Đánh dấu"].map(h => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{measures.map(([key, item]) => {
            const extra = Object.entries(item).filter(([k]) => !["value", "unit", "ref", "flag"].includes(k));
            return <tr key={key} className="align-top"><th scope="row" className="px-3 py-2 font-medium">{labelFor(key)}{extra.length > 0 && <div className="mt-1 text-slate-500"><Value value={Object.fromEntries(extra)} /></div>}</th><td className="px-3 py-2 font-semibold"><Value value={item.value} /></td><td className="px-3 py-2"><Value value={item.unit} /></td><td className="px-3 py-2"><Value value={item.ref} /></td><td className="px-3 py-2"><Flag value={item.flag} /></td></tr>;
          })}</tbody>
        </table>
      </div>}
      {descriptions.length > 0 && <dl className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">{descriptions.map(([key, value]) => <div key={key}><dt className="font-semibold text-slate-800">{labelFor(key)}</dt><dd className="mt-1"><Value value={value} /></dd></div>)}</dl>}
    </div>
  );
}
