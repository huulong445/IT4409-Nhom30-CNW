import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";

export default function Barcode({ value, label }) {
  const barcodeRef = useRef(null);

  useEffect(() => {
    if (!barcodeRef.current) return;
    JsBarcode(barcodeRef.current, String(value), {
      format: "CODE128",
      displayValue: true,
      font: "Arial",
      fontSize: 12,
      height: 44,
      margin: 4,
      background: "#ffffff",
      lineColor: "#111827",
    });
  }, [value]);

  return (
    <div className="barcode-container" aria-label={label}>
      <svg ref={barcodeRef} role="img" />
    </div>
  );
}
