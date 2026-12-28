import QRCode from "qrcode";
import jsQR from "jsqr";
import { extractEquipmentTagId } from "./nfcScan";

export async function qrSvgForUrl(url) {
  return QRCode.toString(String(url || ""), {
    type: "svg",
    margin: 1,
    width: 220,
    errorCorrectionLevel: "M",
    color: { dark: "#16161A", light: "#FFFFFF" },
  });
}

export function decodeQrFromImageData(imageData) {
  if (!imageData?.data || !imageData.width || !imageData.height) return "";
  const result = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: "dontInvert" });
  return result?.data ? String(result.data) : "";
}

export function tagIdFromScanPayload(payload) {
  return extractEquipmentTagId(payload);
}

export async function startQrCameraScan({ video, onTagId, onError } = {}) {
  if (!video) throw new Error("Camera preview is missing.");
  if (!navigator.mediaDevices?.getUserMedia) {
    const err = new Error("This browser cannot open the camera. Use the iPhone Camera app on the QR code instead.");
    onError?.(err);
    throw err;
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: "environment" } },
  });
  video.srcObject = stream;
  video.setAttribute("playsinline", "true");
  await video.play();

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let stopped = false;
  let frame = 0;

  const stop = () => {
    stopped = true;
    if (frame) cancelAnimationFrame(frame);
    stream.getTracks().forEach((track) => track.stop());
    try { video.srcObject = null; } catch { /* ignore */ }
  };

  const tick = () => {
    if (stopped) return;
    if (video.readyState >= 2 && video.videoWidth) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const payload = decodeQrFromImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
      const id = tagIdFromScanPayload(payload);
      if (id) {
        stop();
        onTagId?.(id);
        return;
      }
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return stop;
}
