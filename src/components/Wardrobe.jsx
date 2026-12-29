import { useEffect, useMemo, useRef, useState } from "react";
import { LIGHT_THEME, BRAND_FONT, BRAND_RADIUS, BRAND_SHADOW, TYPE } from "../brand";
import { useIsPhoneViewport } from "./PhoneApp";
import { colorsFromItem, nameFromHex, normalizeHex } from "../wardrobeColors";
import { suggestWardrobeSwaps } from "../wardrobeHarmony";
import { OUTFIT_SLOTS, WARDROBE_LOCATIONS, isCleanStatus, itemsForSlot, slotForItem } from "../wardrobeSlots";
import { validateWardrobeUpload } from "../wardrobePhotoProcess";
import { cacheWardrobePhoto, deleteWardrobePhoto, resolveWardrobePhotoUrl, uploadWardrobeCutout } from "../wardrobeStorage";
import { requestWardrobeStyleRating } from "../wardrobeStyleApi";
import { blobFromBase64, previewWardrobeProduct, saveWardrobeProductImage } from "../wardrobeImportApi";
import { parseColorInput } from "../wardrobeColors";
import { upsertWardrobeOutfitRow, upsertWardrobePhotoRow } from "../wardrobeCloud";

const PRODUCT_CARD_BG = "#F3F4F6";

const C = LIGHT_THEME;

const SUIT_STATUSES = [
  { label: "Clean & Ready", color: "#16A34A", bg: "#16A34A15" },
  { label: "Drop Off At Cleaners", color: "#6C4DF6", bg: "#6C4DF615" },
  { label: "At the Cleaners", color: "#7C5BF5", bg: "#7C5BF515" },
  { label: "Needs Washing", color: "#EA580C", bg: "#EA580C15" },
  { label: "Dirty", color: "#DC2626", bg: "#DC262615" },
];

const getStatusMeta = (status) => SUIT_STATUSES.find((s) => s.label === status) || SUIT_STATUSES[0];

const fieldStyle = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: 10,
  border: `1px solid ${C.border}`,
  background: C.surface,
  fontSize: 13,
  color: C.text,
  boxSizing: "border-box",
  fontFamily: "inherit",
};

const Btn = ({ children, onClick, variant = "primary", size = "md", style = {}, disabled, type = "button" }) => {
  const base = {
    fontFamily: BRAND_FONT, cursor: disabled ? "not-allowed" : "pointer",
    border: "none", borderRadius: BRAND_RADIUS.pill, fontWeight: 700,
    opacity: disabled ? 0.45 : 1,
    fontSize: size === "sm" ? 12 : 13,
    padding: size === "sm" ? "7px 14px" : "9px 20px",
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
    minHeight: 40,
  };
  const variants = {
    primary: { background: C.accent, color: "#fff" },
    ghost: { background: C.surfaceAlt, color: C.text, border: `1px solid ${C.border}` },
    danger: { background: C.surfaceAlt, color: C.red, border: `1px solid ${C.red}40` },
  };
  return <button type={type} onClick={onClick} disabled={disabled} style={{ ...base, ...variants[variant], ...style }}>{children}</button>;
};

const Card = ({ children, style = {} }) => (
  <div style={{
    background: C.surface, border: `1px solid ${C.border}`, borderRadius: BRAND_RADIUS.card,
    padding: 20, boxShadow: BRAND_SHADOW.quiet, ...style,
  }}>{children}</div>
);

const Modal = ({ title, subtitle, onClose, children }) => (
  <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center", padding: 0 }}>
    <div role="dialog" aria-modal="true" style={{ background: C.surface, borderRadius: "16px 16px 0 0", width: "100%", maxWidth: 560, border: `1px solid ${C.border}`, maxHeight: "94vh", overflowY: "auto" }}>
      <div style={{ padding: "16px 18px 12px", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", gap: 12, position: "sticky", top: 0, background: C.surface, zIndex: 1 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{title}</div>
          {subtitle && <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{subtitle}</div>}
        </div>
        <button type="button" aria-label="Close dialog" onClick={onClose} style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.muted, width: 32, height: 32, borderRadius: 8, cursor: "pointer" }}>×</button>
      </div>
      <div style={{ padding: 18 }}>{children}</div>
    </div>
  </div>
);

const Toast = ({ message, onClose }) => {
  useEffect(() => { const t = setTimeout(onClose, 2500); return () => clearTimeout(t); }, [onClose]);
  return (
    <div style={{ position: "fixed", bottom: 88, left: 16, right: 16, background: C.green, color: "#fff", borderRadius: 12, padding: "12px 16px", fontWeight: 700, fontSize: 14, zIndex: 2000, textAlign: "center" }}>
      {message}
    </div>
  );
};

const useItemPhoto = (item) => {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let alive = true;
    let objectUrl = "";
    resolveWardrobePhotoUrl(item).then((next) => {
      if (!alive) {
        if (next) URL.revokeObjectURL(next);
        return;
      }
      objectUrl = next;
      setUrl(next || "");
    });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [item?.id, item?.photoPath]);
  return url;
};

const PhotoThumb = ({ item, size = 64 }) => {
  const url = useItemPhoto(item);
  const colors = colorsFromItem(item);
  const bg = colors[0]?.hex || "#E5E7EB";
  return (
    <div style={{
      width: size, height: size, borderRadius: 12, overflow: "hidden", flexShrink: 0,
      background: PRODUCT_CARD_BG,
      border: `1px solid ${C.border}`, display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      {url ? <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : (
        <span style={{ width: 18, height: 18, borderRadius: 9, background: bg, border: `1px solid ${C.border}` }} />
      )}
    </div>
  );
};

const ColorEditor = ({ colors, onChange }) => {
  const list = colors?.length ? colors : [{ hex: "#1B2A4A", name: "Navy" }];
  const update = (index, patch) => {
    const next = list.map((c, i) => (i === index ? { ...c, ...patch } : c));
    onChange(next);
  };
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: C.muted, marginBottom: 8 }}>Colors</div>
      {list.map((c, i) => (
        <div key={`${c.hex}-${i}`} style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "center" }}>
          <input type="color" value={normalizeHex(c.hex) || "#1B2A4A"} onChange={(e) => update(i, { hex: e.target.value.toUpperCase(), name: nameFromHex(e.target.value) })} style={{ width: 44, height: 40, border: "none", background: "transparent" }} />
          <input value={c.name || ""} onChange={(e) => update(i, { name: e.target.value })} placeholder="Color name" style={{ ...fieldStyle, flex: 1 }} />
        </div>
      ))}
      {list.length < 3 && (
        <Btn size="sm" variant="ghost" onClick={() => onChange([...list, { hex: "#D2B48C", name: "Tan" }])}>Add color</Btn>
      )}
    </div>
  );
};

const WardrobeModal = ({ suit, onClose, onSave, events, categories }) => {
  const [form, setForm] = useState(() => ({
    name: "", category: "", color: "", notes: "", status: "Clean & Ready", assignedEventId: "",
    location: "Closet", lastWorn: "", lastWornEventId: "", colors: [], slot: "",
    ...(suit || {}),
  }));
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [pendingBlob, setPendingBlob] = useState(null);
  const [productUrl, setProductUrl] = useState("");
  const [product, setProduct] = useState(null);
  const [pickedImage, setPickedImage] = useState("");
  const [pickedColor, setPickedColor] = useState("");
  const cameraRef = useRef(null);
  const uploadRef = useRef(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const upcoming = (events || []).filter((e) => e.date >= new Date().toISOString().slice(0, 10)).sort((a, b) => (a.date > b.date ? 1 : -1));
  const cats = categories || [];
  const existingUrl = useItemPhoto(suit);

  const fetchProduct = async () => {
    setPhotoBusy(true);
    setPhotoError("");
    try {
      const result = await previewWardrobeProduct(productUrl.trim());
      setProduct(result);
      setPickedImage(result.images?.[0] || "");
      setPickedColor(result.color || result.colors?.[0] || "");
      if (result.images?.[0]) setPreviewUrl(result.images[0]);
      setPendingBlob(null);
      setForm((f) => ({
        ...f,
        name: f.name || result.name || "",
        brand: result.brand || f.brand || "",
        sourceUrl: result.sourceUrl || productUrl.trim(),
        color: result.color || f.color,
      }));
    } catch (err) {
      setPhotoError(err.message || "Could not read that product link.");
    }
    setPhotoBusy(false);
  };

  const onPickFile = async (file) => {
    const invalid = validateWardrobeUpload(file);
    if (invalid) { setPhotoError(invalid); return; }
    setPhotoBusy(true);
    setPhotoError("");
    try {
      const { processWardrobePhoto } = await import("../wardrobePhotoProcess.js");
      const result = await processWardrobePhoto(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(result.previewUrl);
      setPendingBlob(result.blob);
      setPickedImage("");
      setProduct(null);
      setForm((f) => ({
        ...f,
        colors: result.colors.map(({ hex, name }) => ({ hex, name })),
        color: result.colors[0]?.name || f.color,
      }));
      if (result.warning) setPhotoError(result.warning);
    } catch (err) {
      setPhotoError(err.message || "Could not process that photo.");
    }
    setPhotoBusy(false);
  };

  return (
    <Modal title={suit ? "Edit Item" : "Add Wardrobe Item"} subtitle={suit ? "Update item details" : "Paste a product link or add your own photo"} onClose={onClose}>
      {!suit && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.muted, marginBottom: 8 }}>Product link</div>
          <input value={productUrl} onChange={(e) => setProductUrl(e.target.value)} placeholder="https://shop.example.com/charcoal-blazer" style={{ ...fieldStyle, marginBottom: 8 }} />
          <Btn size="sm" onClick={fetchProduct} disabled={photoBusy || !productUrl.trim()}>{photoBusy ? "Reading page…" : "Fetch product"}</Btn>
          {product && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, color: C.muted, marginBottom: 8 }}>{product.brand ? `${product.brand} · ` : ""}{product.name}</div>
              <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 6 }}>
                {(product.images || []).map((src) => (
                  <button key={src} type="button" onClick={() => { setPickedImage(src); setPreviewUrl(src); }}
                    style={{ border: `2px solid ${pickedImage === src ? C.accent : C.border}`, borderRadius: 12, padding: 0, background: PRODUCT_CARD_BG, width: 72, height: 88, overflow: "hidden", flexShrink: 0 }}>
                    <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                  </button>
                ))}
              </div>
              {(product.colors || []).length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {product.colors.map((c) => (
                    <button key={c} type="button" onClick={() => { setPickedColor(c); set("color", c); }}
                      style={{ padding: "6px 10px", borderRadius: 16, border: `1px solid ${pickedColor === c ? C.accent : C.border}`, background: pickedColor === c ? C.accentDim : C.surface, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                      {c}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.muted, marginBottom: 8 }}>Your photo</div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 10 }}>
          <div style={{ width: 92, height: 112, borderRadius: 14, border: `1px solid ${C.border}`, background: PRODUCT_CARD_BG, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
            {(previewUrl || existingUrl) ? <img src={previewUrl || existingUrl} alt="Item photo" style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <span style={{ fontSize: 11, color: C.muted }}>No photo</span>}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
            <Btn size="sm" onClick={() => cameraRef.current?.click()} disabled={photoBusy}>{photoBusy ? "Working…" : "Take photo"}</Btn>
            <Btn size="sm" variant="ghost" onClick={() => uploadRef.current?.click()} disabled={photoBusy}>Upload photo</Btn>
          </div>
        </div>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onPickFile(file); }} />
        <input ref={uploadRef} type="file" accept="image/jpeg,image/png,image/webp,image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onPickFile(file); }} />
        {photoError && <div style={{ fontSize: 12, color: C.orange, marginBottom: 8 }}>{photoError}</div>}
        <div style={{ fontSize: 12, color: C.muted }}>Your photos get the background removed and sit on a light-gray product card.</div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <div style={{ ...TYPE.label, color: C.muted, marginBottom: 6 }}>Item Name</div>
        <input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Black Tuxedo Jacket" style={fieldStyle} />
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: C.muted, display: "block", marginBottom: 6 }}>Category</label>
        <select value={form.category || ""} onChange={(e) => { set("category", e.target.value); set("slot", slotForItem({ category: e.target.value, name: form.name })); }} style={fieldStyle}>
          <option value="">— Select Category —</option>
          {cats.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: C.muted, display: "block", marginBottom: 6 }}>Outfit slot</label>
        <select value={form.slot || slotForItem(form)} onChange={(e) => set("slot", e.target.value)} style={fieldStyle}>
          {OUTFIT_SLOTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
      <ColorEditor colors={form.colors?.length ? form.colors : colorsFromItem(form)} onChange={(colors) => { set("colors", colors); set("color", colors[0]?.name || form.color); }} />
      <div style={{ marginBottom: 16 }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: C.muted, display: "block", marginBottom: 6 }}>Location</label>
        <select value={form.location || "Closet"} onChange={(e) => set("location", e.target.value)} style={fieldStyle}>
          {WARDROBE_LOCATIONS.map((loc) => <option key={loc} value={loc}>{loc}</option>)}
        </select>
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: C.muted, display: "block", marginBottom: 8 }}>Status</label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {SUIT_STATUSES.map((s) => (
            <div key={s.label} onClick={() => set("status", s.label)}
              style={{ padding: "10px 14px", borderRadius: 10, border: `2px solid ${form.status === s.label ? s.color : C.border}`,
                background: form.status === s.label ? s.bg : C.surface, cursor: "pointer" }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: form.status === s.label ? s.color : C.text }}>{s.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: C.muted, display: "block", marginBottom: 6 }}>Assign to Event</label>
        <select value={form.assignedEventId || ""} onChange={(e) => set("assignedEventId", e.target.value)} style={fieldStyle}>
          <option value="">— Unassigned —</option>
          {upcoming.map((ev) => (
            <option key={ev.id} value={ev.id}>{ev.date} — {ev.name || ev.clientName || "Event"}</option>
          ))}
        </select>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 16 }}>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: C.muted, display: "block", marginBottom: 6 }}>Last worn</label>
          <input type="date" value={form.lastWorn || ""} onChange={(e) => set("lastWorn", e.target.value)} style={fieldStyle} />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: C.muted, display: "block", marginBottom: 6 }}>Worn at</label>
          <select value={form.lastWornEventId || ""} onChange={(e) => set("lastWornEventId", e.target.value)} style={fieldStyle}>
            <option value="">—</option>
            {(events || []).map((ev) => <option key={ev.id} value={ev.id}>{ev.name || ev.client || ev.date}</option>)}
          </select>
        </div>
      </div>
      <div style={{ marginBottom: 20 }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: C.muted, display: "block", marginBottom: 6 }}>Notes</label>
        <textarea value={form.notes || ""} onChange={(e) => set("notes", e.target.value)} rows={3} style={{ ...fieldStyle, resize: "vertical" }} />
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
        <Btn onClick={() => { if (!form.name.trim()) return; onSave(form, pendingBlob, pickedImage ? { imageUrl: pickedImage, colorName: pickedColor } : null); }} disabled={photoBusy}>Save Item</Btn>
      </div>
    </Modal>
  );
};

const DropOffModal = ({ item, onClose, onSave }) => {
  const [date, setDate] = useState(item.dropOffDate || "");
  return (
    <Modal title="Schedule Drop Off" subtitle={`Set the drop-off date for ${item.name}`} onClose={onClose}>
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ ...fieldStyle, marginBottom: 16 }} />
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
        <Btn onClick={() => { onSave(date); onClose(); }} disabled={!date}>Save Drop-Off Date</Btn>
      </div>
    </Modal>
  );
};

const PickupModal = ({ item, onClose, onSave }) => {
  const [date, setDate] = useState(item.pickupDate || "");
  const [time, setTime] = useState(item.pickupTime || "");
  return (
    <Modal title="Set Pickup Date" subtitle={`When will ${item.name} be ready?`} onClose={onClose}>
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ ...fieldStyle, marginBottom: 12 }} />
      <input type="time" value={time} onChange={(e) => setTime(e.target.value)} style={{ ...fieldStyle, marginBottom: 16 }} />
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
        <Btn onClick={() => { onSave(date, time); onClose(); }} disabled={!date}>Set Pickup Reminder</Btn>
      </div>
    </Modal>
  );
};

const FlatLayCard = ({ item, slot, large, onSwipe }) => {
  const url = useItemPhoto(item);
  const touchX = useRef(null);
  return (
    <div
      onTouchStart={(e) => { touchX.current = e.changedTouches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touchX.current == null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) < 36) return;
        onSwipe(dx < 0 ? 1 : -1);
      }}
      style={{
        background: PRODUCT_CARD_BG, border: `1px solid ${C.border}`, borderRadius: 16,
        minHeight: large ? 168 : 118, padding: 8, display: "flex", flexDirection: "column",
      }}
    >
      <div style={{ fontSize: 10, fontWeight: 800, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>{slot}</div>
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", minHeight: large ? 130 : 80 }}>
        {url ? <img src={url} alt={item?.name || slot} style={{ maxWidth: "100%", maxHeight: large ? 140 : 88, objectFit: "contain" }} /> : (
          <span style={{ fontSize: 12, color: C.muted }}>{item?.name || "Empty"}</span>
        )}
      </div>
      <div style={{ fontSize: 11, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item?.name || "None clean"}</div>
    </div>
  );
};

const OutfitMixer = ({ wardrobe, events, outfits, setOutfits, includeDirty, setIncludeDirty, onAttachEvent, showToast }) => {
  const isPhone = useIsPhoneViewport(768);
  const [picks, setPicks] = useState({});
  const [rating, setRating] = useState(null);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [eventId, setEventId] = useState("");

  const slotItems = useMemo(() => {
    const map = {};
    OUTFIT_SLOTS.forEach((slot) => { map[slot.id] = itemsForSlot(wardrobe, slot.id, { includeDirty }); });
    return map;
  }, [wardrobe, includeDirty]);

  useEffect(() => {
    setPicks((prev) => {
      const next = { ...prev };
      OUTFIT_SLOTS.forEach((slot) => {
        const list = slotItems[slot.id] || [];
        if (!list.length) { delete next[slot.id]; return; }
        if (!list.some((item) => String(item.id) === String(next[slot.id]))) next[slot.id] = list[0].id;
      });
      return next;
    });
  }, [slotItems]);

  const pieces = OUTFIT_SLOTS.map((slot) => {
    const item = (wardrobe || []).find((w) => String(w.id) === String(picks[slot.id]));
    return item ? { slot: slot.id, item } : null;
  }).filter(Boolean);

  const cycle = (slot, dir) => {
    const list = slotItems[slot] || [];
    if (!list.length) return;
    const idx = Math.max(0, list.findIndex((item) => String(item.id) === String(picks[slot])));
    const next = list[(idx + dir + list.length) % list.length];
    setPicks((p) => ({ ...p, [slot]: next.id }));
    setRating(null);
  };

  const shuffle = () => {
    const next = {};
    OUTFIT_SLOTS.forEach((slot) => {
      const list = slotItems[slot.id] || [];
      if (list.length) next[slot.id] = list[Math.floor(Math.random() * list.length)].id;
    });
    setPicks(next);
    setRating(null);
  };

  const piecesFromPicks = (nextPicks) => OUTFIT_SLOTS.map((slot) => {
    const item = (wardrobe || []).find((w) => String(w.id) === String(nextPicks[slot.id]));
    return item ? { slot: slot.id, item } : null;
  }).filter(Boolean);

  const ratePieces = async (nextPieces) => {
    const local = suggestWardrobeSwaps(nextPieces, wardrobe, { includeDirty, limit: 3 });
    setRating({
      score: local.current.score,
      reason: local.current.reason,
      explanation: local.current.reason,
      swaps: local.swaps,
      lookFor: local.lookFor,
      source: "deterministic",
    });
    setRatingBusy(true);
    try {
      const ai = await requestWardrobeStyleRating({
        pieces: nextPieces.map((p) => ({ slot: p.slot, itemId: p.item.id })),
        includeDirty,
      });
      setRating({
        ...ai,
        score: ai.score ?? local.current.score,
        reason: ai.reason || local.current.reason,
      });
    } catch {
      /* keep deterministic result */
    }
    setRatingBusy(false);
  };

  const rate = async () => ratePieces(pieces);

  const saveOutfit = async () => {
    const name = saveName.trim() || `Look ${new Date().toLocaleDateString()}`;
    const outfit = {
      id: Date.now(),
      name,
      slots: { ...picks },
      eventId: eventId || "",
      createdAt: new Date().toISOString(),
    };
    setOutfits((prev) => [outfit, ...(prev || [])]);
    await upsertWardrobeOutfitRow(outfit);
    if (eventId) onAttachEvent(outfit, eventId);
    setSaveName("");
    showToast("Outfit saved");
  };

  const applySwap = (swap) => {
    if (!swap?.slot || swap.toId == null) return;
    const nextPicks = { ...picks, [swap.slot]: swap.toId };
    setPicks(nextPicks);
    ratePieces(piecesFromPicks(nextPicks));
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.muted, fontWeight: 600 }}>
          <input type="checkbox" checked={includeDirty} onChange={(e) => setIncludeDirty(e.target.checked)} />
          Include dirty / at cleaners
        </label>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn size="sm" variant="ghost" onClick={shuffle}>Shuffle</Btn>
          <Btn size="sm" onClick={rate} disabled={!pieces.length || ratingBusy}>{ratingBusy ? "Rating…" : "Rate colors"}</Btn>
        </div>
      </div>

      <Card style={{ padding: 12, marginBottom: 14, background: "#fff" }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: C.muted, marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>Complete the look</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
          {["outer", "top"].map((slotId) => {
            const slot = OUTFIT_SLOTS.find((s) => s.id === slotId);
            const item = (wardrobe || []).find((w) => String(w.id) === String(picks[slotId]));
            return <FlatLayCard key={slotId} item={item} slot={slot?.label || slotId} large onSwipe={(dir) => cycle(slotId, dir)} />;
          })}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1.2fr 0.9fr 0.9fr", gap: 8 }}>
          {["bottom", "shoes", "accessory"].map((slotId) => {
            const slot = OUTFIT_SLOTS.find((s) => s.id === slotId);
            const item = (wardrobe || []).find((w) => String(w.id) === String(picks[slotId]));
            return <FlatLayCard key={slotId} item={item} slot={slot?.label || slotId} onSwipe={(dir) => cycle(slotId, dir)} />;
          })}
        </div>
        <div style={{ fontSize: 12, color: C.muted, textAlign: "center", marginTop: 8 }}>Swipe a card to try another piece.</div>
      </Card>

      {OUTFIT_SLOTS.map((slot) => {
        const list = slotItems[slot.id] || [];
        const current = list.find((item) => String(item.id) === String(picks[slot.id]));
        return (
          <Card key={slot.id} style={{ padding: 12, marginBottom: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Btn size="sm" variant="ghost" onClick={() => cycle(slot.id, -1)} disabled={list.length < 2} style={{ minWidth: 44 }}>‹</Btn>
              <PhotoThumb item={current} size={52} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase" }}>{slot.label}</div>
                <div style={{ fontWeight: 800, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{current?.name || "None clean"}</div>
                <div style={{ fontSize: 12, color: C.muted }}>{current ? `${colorsFromItem(current)[0]?.name || current.color || "No color"} · ${current.status}` : "Add a clean item in this slot"}</div>
              </div>
              <Btn size="sm" variant="ghost" onClick={() => cycle(slot.id, 1)} disabled={list.length < 2} style={{ minWidth: 44 }}>›</Btn>
            </div>
          </Card>
        );
      })}

      {rating && (
        <Card style={{ marginTop: 8, marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
            <div style={{ fontWeight: 800, fontSize: 18 }}>Color rating</div>
            <div style={{ fontWeight: 900, fontSize: 28, color: rating.score >= 8 ? C.green : rating.score >= 6 ? C.accent : C.orange }}>{rating.score}/10</div>
          </div>
          <div style={{ fontSize: 13, color: C.text, lineHeight: 1.5, marginBottom: 8 }}>{rating.explanation || rating.reason}</div>
          {rating.reason && rating.explanation && rating.reason !== rating.explanation && (
            <div style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>{rating.reason}</div>
          )}
          {(rating.swaps || []).length > 0 && (
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: C.muted, marginBottom: 8 }}>Better swaps from your wardrobe</div>
              {rating.swaps.map((swap) => (
                <div key={`${swap.slot}-${swap.toId}`} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", padding: "8px 0", borderTop: `1px solid ${C.border}` }}>
                  <div style={{ fontSize: 13 }}>
                    <strong>{swap.toName}</strong>
                    <div style={{ color: C.muted, fontSize: 12 }}>{swap.reason || `Swap in for ${swap.fromName || swap.slot}`}</div>
                  </div>
                  <Btn size="sm" variant="ghost" onClick={() => applySwap(swap)}>Try</Btn>
                </div>
              ))}
            </div>
          )}
          {rating.lookFor && <div style={{ fontSize: 12, color: C.muted, marginTop: 8 }}>If nothing you own works, look for {rating.lookFor}.</div>}
        </Card>
      )}

      <Card>
        <div style={{ fontWeight: 800, marginBottom: 10 }}>Save this look</div>
        <input value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder="e.g. Saturday wedding navy" style={{ ...fieldStyle, marginBottom: 10 }} />
        <select value={eventId} onChange={(e) => setEventId(e.target.value)} style={{ ...fieldStyle, marginBottom: 10 }}>
          <option value="">— Attach to event (optional) —</option>
          {(events || []).map((ev) => <option key={ev.id} value={ev.id}>{ev.date} — {ev.name || ev.client || "Event"}</option>)}
        </select>
        <Btn onClick={saveOutfit} disabled={!pieces.length}>Save outfit</Btn>
        {(outfits || []).length > 0 && (
          <div style={{ marginTop: 14 }}>
            {(outfits || []).map((outfit) => (
              <div key={outfit.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 0", borderTop: `1px solid ${C.border}` }}>
                <button type="button" onClick={() => { setPicks(outfit.slots || {}); setEventId(outfit.eventId || ""); setRating(null); }} style={{ background: "none", border: "none", textAlign: "left", cursor: "pointer", fontFamily: "inherit" }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{outfit.name}</div>
                  <div style={{ fontSize: 11, color: C.muted }}>{outfit.eventId ? "Attached to an event" : "Saved look"}</div>
                </button>
                <Btn size="sm" variant="danger" onClick={() => setOutfits((prev) => prev.filter((o) => o.id !== outfit.id))}>Delete</Btn>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};

export default function WardrobePage({
  wardrobe, setWardrobe, events, setEvents, wardrobeCategories, wardrobeOutfits, setWardrobeOutfits, syncWardrobeToEvent,
}) {
  const isPhone = useIsPhoneViewport(768);
  const [tab, setTab] = useState("items");
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [activeStatus, setActiveStatus] = useState("All");
  const [activeCategory, setActiveCategory] = useState("All");
  const [dropOffItem, setDropOffItem] = useState(null);
  const [pickupItem, setPickupItem] = useState(null);
  const [toast, setToast] = useState("");
  const [confirmDeleteItem, setConfirmDeleteItem] = useState(null);
  const [includeDirty, setIncludeDirty] = useState(false);
  const cats = wardrobeCategories || ["Suit Jacket", "Dress Shirt", "Pants", "Vest", "Tie", "Bow Tie", "Shoes", "Belt", "Accessories", "Full Outfit", "Other"];
  const showToast = (msg) => { setToast(msg); };
  const updateItem = (id, patch) => setWardrobe((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const statusTabs = ["All", "Clean & Ready", "Drop Off At Cleaners", "At the Cleaners", "Needs Washing", "Dirty"];
  const byStatus = activeStatus === "All" ? wardrobe : wardrobe.filter((s) => s.status === activeStatus);
  const displayed = activeCategory === "All" ? byStatus : byStatus.filter((s) => s.category === activeCategory);

  const getEventName = (id) => {
    const ev = (events || []).find((e) => String(e.id) === String(id));
    if (!ev) return null;
    return `${ev.date} — ${ev.name || ev.client || "Event"}`;
  };

  const persistPhoto = async (itemId, blob, colors) => {
    if (!blob) return {};
    const uploaded = await uploadWardrobeCutout(itemId, blob);
    if (uploaded.uploaded && uploaded.path) {
      await upsertWardrobePhotoRow({
        itemId, path: uploaded.path, mimeType: blob.type, byteSize: blob.size, colors,
      });
    }
    return uploaded.path ? { photoPath: uploaded.path } : { photoCached: true };
  };

  const persistImportedPhoto = async (itemId, imageUrl, retailerColor) => {
    const saved = await saveWardrobeProductImage(itemId, imageUrl);
    let colors = [];
    if (saved.imageBase64) {
      const blob = blobFromBase64(saved.imageBase64, saved.mime);
      await cacheWardrobePhoto(itemId, blob);
      try {
        const { extractColorsFromBlob } = await import("../wardrobePhotoProcess.js");
        colors = await extractColorsFromBlob(blob);
      } catch { /* keep retailer color */ }
    }
    if (retailerColor) {
      const parsed = parseColorInput(retailerColor);
      colors = [{ hex: colors[0]?.hex || parsed?.hex || "#808080", name: retailerColor }, ...colors.filter((c) => c.name !== retailerColor)].slice(0, 3);
    }
    if (saved.uploaded && saved.path) {
      await upsertWardrobePhotoRow({
        itemId, path: saved.path, mimeType: saved.mime, byteSize: saved.bytes, colors,
      });
    }
    return { photoPath: saved.path || "", photoCached: true, colors, color: retailerColor || colors[0]?.name || "" };
  };

  const handleSave = async (form, pendingBlob, pendingImport) => {
    const payload = {
      ...form,
      slot: form.slot || slotForItem(form),
      colors: form.colors?.length ? form.colors : colorsFromItem(form),
    };
    if (editItem) {
      const prevAssigned = editItem.assignedEventId || "";
      const nextAssigned = payload.assignedEventId || "";
      const photoPatch = pendingImport?.imageUrl
        ? await persistImportedPhoto(editItem.id, pendingImport.imageUrl, pendingImport.colorName)
        : await persistPhoto(editItem.id, pendingBlob, payload.colors);
      updateItem(editItem.id, { ...payload, ...photoPatch, colors: photoPatch.colors || payload.colors });
      if (String(prevAssigned) !== String(nextAssigned)) {
        if (prevAssigned) syncWardrobeToEvent(editItem.id, prevAssigned, false, setWardrobe, setEvents);
        if (nextAssigned) syncWardrobeToEvent(editItem.id, nextAssigned, true, setWardrobe, setEvents);
      }
      showToast("Item updated!");
    } else {
      const newId = Date.now();
      const photoPatch = pendingImport?.imageUrl
        ? await persistImportedPhoto(newId, pendingImport.imageUrl, pendingImport.colorName)
        : await persistPhoto(newId, pendingBlob, payload.colors);
      setWardrobe((prev) => [...prev, { ...payload, id: newId, ...photoPatch, colors: photoPatch.colors || payload.colors }]);
      if (payload.assignedEventId) syncWardrobeToEvent(newId, payload.assignedEventId, true, setWardrobe, setEvents);
      showToast("Item added!");
    }
    setEditItem(null);
    setShowModal(false);
  };

  const attachOutfitToEvent = (outfit, eventId) => {
    Object.values(outfit.slots || {}).forEach((itemId) => {
      if (itemId != null) syncWardrobeToEvent(itemId, eventId, true, setWardrobe, setEvents);
    });
  };

  const readyCount = wardrobe.filter((s) => s.status === "Clean & Ready").length;
  const dropOffCount = wardrobe.filter((s) => s.status === "Drop Off At Cleaners").length;
  const cleanerCount = wardrobe.filter((s) => s.status === "At the Cleaners").length;
  const dirtyCount = wardrobe.filter((s) => ["Needs Washing", "Dirty"].includes(s.status)).length;

  return (
    <div>
      {toast && <Toast message={toast} onClose={() => setToast("")} />}
      {confirmDeleteItem && (
        <Modal title="Delete item?" subtitle="This cannot be undone." onClose={() => setConfirmDeleteItem(null)}>
          <div style={{ fontSize: 13, color: C.muted, marginBottom: 16 }}>
            Remove <strong>{confirmDeleteItem.name}</strong> from your wardrobe?
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <Btn variant="ghost" onClick={() => setConfirmDeleteItem(null)}>Cancel</Btn>
            <Btn variant="danger" onClick={async () => {
              const item = confirmDeleteItem;
              setConfirmDeleteItem(null);
              await deleteWardrobePhoto(item);
              setWardrobe((prev) => prev.filter((s) => s.id !== item.id));
              showToast("Item removed.");
            }}>Delete</Btn>
          </div>
        </Modal>
      )}
      {(showModal || editItem) && (
        <WardrobeModal
          suit={editItem}
          events={events}
          categories={cats}
          onClose={() => { setShowModal(false); setEditItem(null); }}
          onSave={handleSave}
        />
      )}
      {dropOffItem && (
        <DropOffModal
          item={dropOffItem}
          onClose={() => setDropOffItem(null)}
          onSave={(date) => {
            updateItem(dropOffItem.id, { status: "Drop Off At Cleaners", dropOffDate: date, location: "At the Cleaners" });
            showToast(`Drop-off scheduled for ${date}`);
          }}
        />
      )}
      {pickupItem && (
        <PickupModal
          item={pickupItem}
          onClose={() => setPickupItem(null)}
          onSave={(date, time) => {
            updateItem(pickupItem.id, { pickupDate: date, pickupTime: time });
            showToast(`Pickup reminder set for ${date}${time ? ` at ${time}` : ""}`);
          }}
        />
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, gap: 12, flexDirection: isPhone ? "column" : "row" }}>
        <div>
          <h2 style={{ fontSize: isPhone ? 26 : 32, fontWeight: 800, letterSpacing: "-0.03em", marginBottom: 4 }}>Wardrobe</h2>
          <p style={{ color: C.muted, fontSize: 13 }}>Track every piece, then mix a virtual look for the next gig</p>
        </div>
        <Btn size="sm" onClick={() => { setEditItem(null); setShowModal(true); }}>+ Add Item</Btn>
      </div>

      <div style={{ display: "flex", gap: 4, background: C.surfaceAlt, borderRadius: 12, padding: 4, marginBottom: 16 }}>
        {[["items", "Items"], ["look", "Virtual look"]].map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} style={{
            flex: 1, padding: "10px 12px", borderRadius: 10, border: "none", cursor: "pointer",
            background: tab === id ? C.surface : "transparent", color: tab === id ? C.accent : C.muted,
            fontWeight: 800, fontSize: 13, fontFamily: BRAND_FONT, minHeight: 44,
          }}>{label}</button>
        ))}
      </div>

      {tab === "look" ? (
        <OutfitMixer
          wardrobe={wardrobe}
          events={events}
          outfits={wardrobeOutfits}
          setOutfits={setWardrobeOutfits}
          includeDirty={includeDirty}
          setIncludeDirty={setIncludeDirty}
          onAttachEvent={attachOutfitToEvent}
          showToast={showToast}
        />
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: isPhone ? "1fr 1fr" : "repeat(4, 1fr)", gap: 10, marginBottom: 16 }}>
            {[
              ["Clean & Ready", readyCount, C.green],
              ["Drop Off Needed", dropOffCount, "#6C4DF6"],
              ["At the Cleaners", cleanerCount, C.purple],
              ["Needs Attention", dirtyCount, C.orange],
            ].map(([label, value, color]) => (
              <div key={label} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: BRAND_RADIUS.card, padding: "12px 14px", borderTop: `4px solid ${color}` }}>
                <div style={{ ...TYPE.label, color: C.muted, marginBottom: 6 }}>{label}</div>
                <div style={{ fontSize: 22, fontWeight: 800 }}>{value}</div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
            {statusTabs.map((t) => {
              const meta = t !== "All" ? getStatusMeta(t) : null;
              const active = activeStatus === t;
              const count = t === "All" ? wardrobe.length : wardrobe.filter((s) => s.status === t).length;
              return (
                <div key={t} onClick={() => setActiveStatus(t)}
                  style={{ padding: "6px 14px", borderRadius: 20, cursor: "pointer", fontSize: 12, fontWeight: 600,
                    background: active ? (meta ? meta.color : C.accent) : C.surface,
                    color: active ? "#fff" : C.muted,
                    border: `1px solid ${active ? "transparent" : C.border}` }}>
                  {t} <span style={{ opacity: 0.8 }}>{count}</span>
                </div>
              );
            })}
          </div>

          {wardrobe.length > 0 && (
            <div style={{ display: "flex", gap: 6, marginBottom: 16, flexWrap: "wrap", padding: "10px 14px", background: C.surfaceAlt, borderRadius: 10, border: `1px solid ${C.border}` }}>
              {["All", ...cats].map((cat) => (
                <div key={cat} onClick={() => setActiveCategory(cat)}
                  style={{ padding: "4px 12px", borderRadius: 20, cursor: "pointer", fontSize: 12, fontWeight: 600,
                    background: activeCategory === cat ? C.accent : C.surface,
                    color: activeCategory === cat ? "#fff" : C.muted,
                    border: `1px solid ${activeCategory === cat ? "transparent" : C.border}` }}>
                  {cat}
                </div>
              ))}
            </div>
          )}

          {wardrobe.length === 0 ? (
            <Card style={{ textAlign: "center", padding: 40 }}>
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>No wardrobe items yet</div>
              <div style={{ color: C.muted, fontSize: 13, marginBottom: 20 }}>Add suits, shirts, and shoes with a photo so you can mix looks before a gig.</div>
              <Btn onClick={() => setShowModal(true)}>+ Add Your First Item</Btn>
            </Card>
          ) : displayed.length === 0 ? (
            <Card style={{ textAlign: "center", padding: 40 }}>
              <div style={{ color: C.muted, fontSize: 14 }}>No items match this filter</div>
            </Card>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: isPhone ? "1fr" : "repeat(auto-fill, minmax(300px, 1fr))", gap: 12 }}>
              {displayed.map((item) => {
                const meta = getStatusMeta(item.status);
                const eventName = item.assignedEventId ? getEventName(item.assignedEventId) : null;
                const wornName = item.lastWornEventId ? getEventName(item.lastWornEventId) : null;
                const colors = colorsFromItem(item);
                return (
                  <Card key={item.id} style={{ padding: 16, position: "relative" }}>
                    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 4, borderRadius: "12px 12px 0 0", background: meta.color }} />
                    <div style={{ display: "flex", gap: 12, marginTop: 4, marginBottom: 10 }}>
                      <PhotoThumb item={item} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                          <div style={{ fontWeight: 800, fontSize: 15 }}>{item.name}</div>
                          <span style={{ fontSize: 11, fontWeight: 700, color: meta.color, background: meta.bg, padding: "4px 10px", borderRadius: 20, whiteSpace: "nowrap", border: `1px solid ${meta.color}33` }}>{meta.label}</span>
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                          {item.category && <span style={{ fontSize: 11, color: C.accent, background: C.accentDim, borderRadius: 6, padding: "2px 8px", fontWeight: 600 }}>{item.category}</span>}
                          {colors.map((c) => (
                            <span key={c.hex + c.name} style={{ fontSize: 11, color: C.muted, display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <span style={{ width: 8, height: 8, borderRadius: 8, background: c.hex, border: `1px solid ${C.border}` }} />
                              {c.name}
                            </span>
                          ))}
                        </div>
                        <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>
                          {item.location || "Closet"}
                          {item.lastWorn ? ` · Last worn ${item.lastWorn}` : ""}
                          {wornName ? ` · ${wornName}` : ""}
                        </div>
                      </div>
                    </div>
                    {eventName && <div style={{ fontSize: 12, color: C.accent, fontWeight: 600, background: C.accentDim, borderRadius: 8, padding: "7px 10px", marginBottom: 10 }}>{eventName}</div>}
                    {item.notes && <div style={{ fontSize: 12, color: C.muted, background: C.surfaceAlt, borderRadius: 8, padding: "8px 10px", marginBottom: 10 }}>{item.notes}</div>}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
                      <Btn size="sm" variant="ghost" onClick={() => { setEditItem(item); setShowModal(true); }}>Edit</Btn>
                      {item.status === "Clean & Ready" && (
                        <>
                          <Btn size="sm" variant="ghost" onClick={() => setDropOffItem(item)}>To Cleaners</Btn>
                          <Btn size="sm" variant="ghost" onClick={() => { updateItem(item.id, { status: "Needs Washing" }); showToast("Marked as needs washing"); }}>Needs Wash</Btn>
                          <Btn size="sm" variant="ghost" onClick={() => { updateItem(item.id, { status: "Dirty" }); showToast("Marked dirty"); }}>Dirty</Btn>
                          <Btn size="sm" variant="ghost" onClick={() => { updateItem(item.id, { lastWorn: new Date().toISOString().slice(0, 10), status: "Dirty" }); showToast("Marked worn — now dirty"); }}>Worn</Btn>
                        </>
                      )}
                      {["Needs Washing", "Dirty"].includes(item.status) && (
                        <>
                          <Btn size="sm" variant="ghost" onClick={() => setDropOffItem(item)}>Send to Cleaners</Btn>
                          {item.status === "Needs Washing" && <Btn size="sm" variant="ghost" onClick={() => { updateItem(item.id, { status: "Dirty" }); }}>Dirty</Btn>}
                          {item.status === "Dirty" && <Btn size="sm" variant="ghost" onClick={() => { updateItem(item.id, { status: "Needs Washing" }); }}>Needs Wash</Btn>}
                          <Btn size="sm" variant="ghost" onClick={() => { updateItem(item.id, { status: "Clean & Ready" }); showToast("Clean & ready"); }}>Clean</Btn>
                        </>
                      )}
                      {item.status === "Drop Off At Cleaners" && (
                        <>
                          <Btn size="sm" onClick={() => { setPickupItem(item); updateItem(item.id, { status: "At the Cleaners", location: "At the Cleaners" }); showToast("Dropped off! Set pickup date."); }}>Dropped Off</Btn>
                          {!item.dropOffDate && <Btn size="sm" variant="ghost" onClick={() => setDropOffItem(item)}>Set Date</Btn>}
                        </>
                      )}
                      {item.status === "At the Cleaners" && (
                        <>
                          {!item.pickupDate && <Btn size="sm" variant="ghost" onClick={() => setPickupItem(item)}>Set Pickup</Btn>}
                          <Btn size="sm" onClick={() => { updateItem(item.id, { status: "Clean & Ready", dropOffDate: null, pickupDate: null, pickupTime: null, location: item.location === "At the Cleaners" ? "Closet" : item.location }); showToast(`${item.name} is clean & ready!`); }}>Picked Up</Btn>
                        </>
                      )}
                      <div style={{ flex: 1 }} />
                      <Btn size="sm" variant="danger" onClick={() => setConfirmDeleteItem(item)}>Delete</Btn>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
