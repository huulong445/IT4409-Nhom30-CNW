import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const metadata = { finding: "Mô tả / nhận xét", conclusion: "Kết luận", note: "Ghi chú" };
const fieldClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 disabled:bg-slate-50";
const knownFlags = { NORMAL: "Bình thường", HIGH: "Cao", LOW: "Thấp", ABNORMAL: "Bất thường", CRITICAL: "NGUY KỊCH" };
const labels = { wbc: "Bạch cầu (WBC)", rbc: "Hồng cầu (RBC)", hgb: "Hemoglobin (HGB)", plt: "Tiểu cầu (PLT)", glucose_fasting: "Glucose lúc đói", hba1c: "HbA1c", cholesterol_total: "Cholesterol toàn phần", triglyceride: "Triglyceride", hdl_c: "HDL-C", ldl_c: "LDL-C" };
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isMeasurement = (value) => isObject(value) && ["value", "unit", "ref", "flag"].some(key => own(value, key));
const asText = (value) => value == null ? "" : String(value);
const numericIfEntered = (value) => /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(value.trim()) && Number.isFinite(Number(value)) ? Number(value) : value;

export function validateLabResult(data) {
  const rows = Object.entries(data);
  if (!rows.length) throw new Error("Vui lòng nhập ít nhất một chỉ số hoặc nội dung kết quả.");
  for (const [name, value] of rows) {
    const actual = isMeasurement(value) ? value.value : value;
    if (actual === null || actual === undefined || (typeof actual === "string" && !actual.trim())) {
      throw new Error(`Vui lòng nhập giá trị cho ${labels[name] || metadata[name] || name}.`);
    }
  }
  return data;
}

// Existing fields keep their keys, value types and extra properties unless edited.
export default function LabResultFields({ value, onChange, disabled }) {
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState("measurement");
  const [addError, setAddError] = useState("");
  let data;
  try { data = JSON.parse(value); } catch { data = null; }
  if (!isObject(data)) return <p role="alert" className="text-sm text-red-700">Không thể đọc dữ liệu kết quả hiện tại.</p>;
  const write = (next) => onChange(JSON.stringify(next));
  const update = (name, next) => write({ ...data, [name]: next });
  const remove = (name) => write(Object.fromEntries(Object.entries(data).filter(([key]) => key !== name)));
  const updatePart = (name, part, next) => update(name, { ...data[name], [part]: next });
  const add = () => {
    const name = newName.trim();
    setAddError("");
    if (!name) return setAddError("Nhập tên chỉ số hoặc nội dung trước khi thêm.");
    if (own(metadata, name) || own(data, name) || ["__proto__", "constructor", "prototype"].includes(name)) return setAddError("Tên trường đã tồn tại hoặc không hợp lệ.");
    update(name, newType === "measurement" ? { value: "", unit: "", ref: "", flag: "" } : "");
    setNewName("");
  };
  const entries = Object.entries(data).filter(([name, item]) => !own(metadata, name) || (item !== null && typeof item === "object"));

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 p-4">
      <div>
        <h3 className="font-bold text-slate-800">Phiếu kết quả xét nghiệm / cận lâm sàng</h3>
        <p className="mt-1 text-xs text-slate-500">Nhập kết quả đã đo. Đơn vị, khoảng tham chiếu và đánh dấu lấy từ phiếu xét nghiệm thực tế; không tự suy ra.</p>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[740px] text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600"><tr>
            {["Chỉ số / nội dung", "Kết quả", "Đơn vị", "Khoảng tham chiếu", "Đánh dấu", ""].map((heading, index) => <th key={index} className="px-3 py-2">{heading}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map(([name, item]) => {
              const measurement = isMeasurement(item);
              const simple = item === null || typeof item !== "object";
              const editableValue = measurement ? item.value : item;
              const scalarEditable = (measurement || simple) && (editableValue == null || typeof editableValue !== "object");
              return <tr key={name}>
                <td className="px-3 py-2 font-medium text-slate-700"><span className="break-all">{labels[name] || name}</span></td>
                <td className="min-w-[160px] px-2 py-2">
                  {scalarEditable ? <input aria-label={`${name}: kết quả`} className={fieldClass} disabled={disabled} value={asText(editableValue)}
                    onChange={e => measurement ? updatePart(name, "value", e.target.value) : update(name, e.target.value)}
                    onBlur={e => { if (measurement && typeof editableValue === "string") { const n = numericIfEntered(e.target.value); if (typeof n === "number") updatePart(name, "value", n); } }} /> : <span className="text-xs text-slate-500">Dữ liệu phức hợp (giữ nguyên)</span>}
                </td>
                <td className="w-28 px-2 py-2">{measurement ? <input aria-label={`${name}: đơn vị`} className={fieldClass} disabled={disabled} value={asText(item.unit)} onChange={e => updatePart(name, "unit", e.target.value)} /> : "—"}</td>
                <td className="w-40 px-2 py-2">{measurement ? <input aria-label={`${name}: tham chiếu`} className={fieldClass} disabled={disabled} value={asText(item.ref)} onChange={e => updatePart(name, "ref", e.target.value)} /> : "—"}</td>
                <td className="w-36 px-2 py-2">{measurement ? <select aria-label={`${name}: đánh dấu`} className={fieldClass} disabled={disabled} value={asText(item.flag)} onChange={e => updatePart(name, "flag", e.target.value)}>
                  <option value="">Chưa đánh dấu</option>
                  {Object.entries(knownFlags).map(([flag, label]) => <option key={flag} value={flag}>{label}</option>)}
                  {item.flag && !own(knownFlags, item.flag) && <option value={item.flag}>{item.flag}</option>}
                </select> : "—"}</td>
                <td className="px-2 py-2"><button type="button" aria-label={`Xóa ${name}`} title={`Xóa ${name}`} disabled={disabled} onClick={() => { if (window.confirm(`Xóa trường ${name} khỏi phiếu kết quả?`)) remove(name); }} className="rounded p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 size={16}/></button></td>
              </tr>;
            })}
            {!entries.length && <tr><td colSpan={6} className="px-3 py-5 text-center text-sm text-slate-500">Chưa có chỉ số. Có thể thêm bên dưới hoặc nhập kết quả mô tả.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-3">
        <label className="min-w-[180px] flex-1 text-xs font-semibold text-slate-600">Tên chỉ số / nội dung
          <input value={newName} onChange={e => setNewName(e.target.value)} disabled={disabled} className={fieldClass + " mt-1"} placeholder="Ví dụ: wbc hoặc Glucose" onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }}/>
        </label>
        <label className="text-xs font-semibold text-slate-600">Kiểu kết quả
          <select className={fieldClass + " mt-1"} value={newType} disabled={disabled} onChange={e => setNewType(e.target.value)}><option value="measurement">Chỉ số xét nghiệm</option><option value="text">Nội dung mô tả</option></select>
        </label>
        <button type="button" disabled={disabled} onClick={add} className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-[#004282] disabled:opacity-50"><Plus size={16}/> Thêm chỉ số</button>
        {addError && <p role="alert" className="w-full text-xs text-red-700">{addError}</p>}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {Object.entries(metadata).map(([name, label]) => {
          const item = data[name];
          return <label key={name} className={"block text-sm font-semibold text-slate-700 " + (name === "note" ? "md:col-span-2" : "")}>{label}
            {item !== null && typeof item === "object" ? <span className="block text-xs text-slate-500">Dữ liệu phức hợp được giữ nguyên.</span> : <textarea className={fieldClass + " mt-1 font-normal"} rows={name === "note" ? 2 : 3} disabled={disabled} value={asText(item)} onChange={e => { if (e.target.value === "") remove(name); else update(name, e.target.value); }} placeholder="Nhập nội dung nếu có"/>}
          </label>;
        })}
      </div>
    </section>
  );
}
