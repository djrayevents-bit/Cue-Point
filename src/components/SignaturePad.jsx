import React, { useEffect, useRef, useState } from "react";
import { BRAND_FONT } from "../brand";

/** Finger / mouse signature pad. Calls onChange with a PNG data URL or "". */
export default function SignaturePad({
  value = "",
  onChange,
  disabled = false,
  height = 160,
  brand = "#6C4DF6",
}) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(!value);

  const paintBlank = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  const resize = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 320;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#16161A";
    ctx.lineWidth = 2.4;
    paintBlank();
    if (value) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, width, height);
      img.src = value;
      setEmpty(false);
    } else {
      setEmpty(true);
    }
  };

  useEffect(() => {
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height]);

  const point = (event) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const src = event.touches ? event.touches[0] : event;
    return { x: src.clientX - rect.left, y: src.clientY - rect.top };
  };

  const start = (event) => {
    if (disabled) return;
    event.preventDefault();
    drawing.current = true;
    const ctx = canvasRef.current.getContext("2d");
    const { x, y } = point(event);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const move = (event) => {
    if (!drawing.current || disabled) return;
    event.preventDefault();
    const ctx = canvasRef.current.getContext("2d");
    const { x, y } = point(event);
    ctx.lineTo(x, y);
    ctx.stroke();
    setEmpty(false);
  };

  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    const canvas = canvasRef.current;
    onChange?.(canvas.toDataURL("image/png"));
  };

  const clear = () => {
    if (disabled) return;
    paintBlank();
    setEmpty(true);
    onChange?.("");
  };

  return (
    <div>
      <canvas
        ref={canvasRef}
        aria-label="Signature pad"
        onMouseDown={start}
        onMouseMove={move}
        onMouseUp={end}
        onMouseLeave={end}
        onTouchStart={start}
        onTouchMove={move}
        onTouchEnd={end}
        style={{
          width: "100%",
          height,
          display: "block",
          borderRadius: 12,
          border: `2px dashed ${empty ? "#E4E4EA" : brand}`,
          background: "#fff",
          touchAction: "none",
          cursor: disabled ? "default" : "crosshair",
        }}
      />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
        <span style={{ fontSize: 12, color: "#6B6B76", fontFamily: BRAND_FONT }}>
          {disabled ? "Signature saved" : "Sign with a finger"}
        </span>
        {!disabled && (
          <button
            type="button"
            onClick={clear}
            style={{
              background: "none", border: "none", color: brand, fontWeight: 700,
              fontSize: 13, cursor: "pointer", fontFamily: BRAND_FONT, minHeight: 44, padding: "0 4px",
            }}
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
