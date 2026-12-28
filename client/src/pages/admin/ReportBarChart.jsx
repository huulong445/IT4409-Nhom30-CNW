export default function ReportBarChart({ title, description, bars, loading, formatCount }) {
  const maxValue = Math.max(0, ...(bars ?? []).map(bar => bar.value));
  let message;

  if (loading) message = "Đang tải dữ liệu...";
  else if (!bars) message = "Chưa tải được dữ liệu.";
  else if (maxValue === 0) message = "Không có số liệu để hiển thị.";

  return (
    <section className="min-w-0 rounded-2xl border bg-white p-4 shadow-sm sm:p-5">
      <h2 className="font-bold text-slate-800">{title}</h2>
      {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      {message ? (
        <p className="mt-4 text-sm text-slate-500">{message}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {bars.map(({ id, label, value }) => (
            <li key={id}>
              <div className="mb-1 flex justify-between gap-3 text-sm">
                <span className="min-w-0 break-words text-slate-700">{label}</span>
                <span className="shrink-0 font-semibold tabular-nums text-slate-900">
                  {formatCount(value)}
                </span>
              </div>
              <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[#004282]"
                  style={{ width: `${value / maxValue * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
