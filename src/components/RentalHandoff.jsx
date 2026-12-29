import React, { useEffect, useMemo, useState } from "react";
import { BRAND_FONT } from "../brand";
import SignaturePad from "./SignaturePad";
import {
  HANDOFF_CONDITION_LABEL,
  HANDOFF_CONDITIONS,
  MAX_HANDOFF_PHOTOS,
  acknowledgmentFor,
  applyHandoffSignature,
  buildDamageDraftInvoice,
  buildHandoffReceipt,
  compareHandoffs,
  formatHandoffStamp,
  getHandoff,
  handoffHasIssues,
  isHandoffSigned,
  lateDays,
  receiptEmailHtml,
  withHandoff,
} from "../rentalHandoff";
import {
  compressHandoffPhoto,
  deleteHandoffPhoto,
  resolveHandoffPhotoUrl,
  uploadHandoffBlob,
  dataUrlToBlob,
} from "../rentalHandoffStorage";

const FONT = BRAND_FONT;

function PhotoThumb({ photo, C, onRemove, locked }) {
  const [url, setUrl] = useState(photo.previewUrl || photo.dataUrl || "");
  useEffect(() => {
    let alive = true;
    resolveHandoffPhotoUrl(photo).then((next) => {
      if (alive && next) setUrl(next);
    });
    return () => { alive = false; };
  }, [photo]);
  return (
    <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", border: `1px solid ${C.border}`, background: C.surfaceAlt }}>
      {url ? (
        <img src={url} alt="" style={{ width: "100%", height: 112, objectFit: "cover", display: "block" }} />
      ) : (
        <div style={{ height: 112, display: "grid", placeItems: "center", color: C.muted, fontSize: 12 }}>Photo</div>
      )}
      <div style={{ padding: "6px 8px", fontSize: 11, color: C.muted, fontWeight: 600 }}>
        {formatHandoffStamp(photo.takenAt)}
        {photo.itemId ? "" : " · Whole load"}
      </div>
      {!locked && onRemove && (
        <button
          type="button"
          onClick={onRemove}
          style={{
            position: "absolute", top: 6, right: 6, border: "none", borderRadius: 8,
            background: "rgba(22,22,26,0.72)", color: "#fff", fontSize: 11, fontWeight: 700,
            padding: "6px 8px", cursor: "pointer", minHeight: 32,
          }}
        >
          Remove
        </button>
      )}
    </div>
  );
}

function ReceiptSheet({ receipt, C, onClose, onEmail, emailing, emailMsg }) {
  if (!receipt) return null;
  return (
    <div className="print-overlay" style={{ position: "fixed", inset: 0, background: "rgba(15,15,20,0.72)", zIndex: 14000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "16px 12px", overflowY: "auto" }} onClick={onClose}>
      <div className="print-sheet" onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 720, color: "#18181b", fontFamily: FONT, boxShadow: "0 24px 80px rgba(0,0,0,0.35)", marginBottom: 40 }}>
        <div className="no-print" style={{ background: "#f4f4f5", padding: "12px 16px", borderRadius: "16px 16px 0 0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ color: "#71717a", fontSize: 13 }}>{receipt.title}</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={() => window.print()} style={{ border: "none", borderRadius: 999, background: C.accent, color: "#fff", fontWeight: 700, padding: "8px 14px", cursor: "pointer", fontFamily: FONT }}>Print / Save PDF</button>
            {onEmail && (
              <button type="button" onClick={onEmail} disabled={emailing} style={{ border: `1px solid ${C.border}`, borderRadius: 999, background: "#fff", color: C.text, fontWeight: 700, padding: "8px 14px", cursor: "pointer", fontFamily: FONT }}>
                {emailing ? "Sending…" : "Email renter"}
              </button>
            )}
            <button type="button" onClick={onClose} style={{ border: "none", background: "none", color: "#71717a", fontWeight: 700, cursor: "pointer", fontFamily: FONT }}>Close</button>
          </div>
        </div>
        {emailMsg && <div className="no-print" style={{ padding: "8px 16px", fontSize: 13, color: C.muted }}>{emailMsg}</div>}
        <div className="print-page" style={{ padding: "22px 18px 28px" }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: C.accent, marginBottom: 6 }}>Handoff receipt</div>
          <h2 style={{ margin: "0 0 6px", fontSize: 22 }}>{receipt.rentalName}</h2>
          <div style={{ fontSize: 13, color: "#555", marginBottom: 16 }}>{receipt.renter} · {formatHandoffStamp(receipt.savedAt)}</div>
          {(receipt.items || []).map((item) => (
            <div key={item.itemId} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "10px 0", borderBottom: "1px solid #eee", fontSize: 14 }}>
              <div>
                <div style={{ fontWeight: 700 }}>{item.name}</div>
                <div style={{ fontSize: 12, color: "#666" }}>{HANDOFF_CONDITION_LABEL[item.condition] || item.condition}{item.notes ? ` · ${item.notes}` : ""}</div>
              </div>
              <div style={{ fontWeight: 800 }}>×{receipt.kind === "checkin" ? item.qtyBack : item.qtyOut}</div>
            </div>
          ))}
          {(receipt.differences || []).some((row) => row.changed) && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>Checkout vs return</div>
              {receipt.differences.filter((row) => row.changed).map((row) => (
                <div key={row.itemId} style={{ fontSize: 13, padding: "8px 10px", background: "#FEF3C7", borderRadius: 10, marginBottom: 6 }}>
                  {row.name}: out {row.qtyOut} ({HANDOFF_CONDITION_LABEL[row.outCondition]}) → back {row.qtyBack} ({HANDOFF_CONDITION_LABEL[row.inCondition]})
                </div>
              ))}
            </div>
          )}
          <div style={{ marginTop: 16 }}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Photos</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {(receipt.photos || []).map((photo) => (
                <div key={photo.id}>
                  {photo.url ? <img src={photo.url} alt="" style={{ width: "100%", height: 100, objectFit: "cover", borderRadius: 10 }} /> : null}
                  <div style={{ fontSize: 11, color: "#666", marginTop: 4 }}>{formatHandoffStamp(photo.takenAt)}</div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ marginTop: 18 }}>
            <div style={{ fontWeight: 800, marginBottom: 6 }}>Renter sign-off</div>
            <div style={{ fontSize: 13, marginBottom: 8 }}>{receipt.acknowledgment}</div>
            {receipt.signature?.signatureData && (
              <img src={receipt.signature.signatureData} alt="Signature" style={{ maxWidth: 260, border: "1px solid #eee", borderRadius: 8 }} />
            )}
            <div style={{ fontSize: 13, marginTop: 8 }}>
              <strong>{receipt.signature?.signerName}</strong>
              {receipt.signature?.signedAt ? ` · ${formatHandoffStamp(receipt.signature.signedAt)}` : ""}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RentalHandoffPanel({
  rental,
  C,
  isPhone,
  setRentals,
  setInvoices,
  makeInvoiceId,
  sendClientEmail,
  setEmailSendLog,
  businessName,
  onToast,
}) {
  const [kind, setKind] = useState("checkout");
  const checkout = useMemo(() => getHandoff(rental, "checkout"), [rental]);
  const checkin = useMemo(() => getHandoff(rental, "checkin"), [rental]);
  const handoff = kind === "checkin" ? checkin : checkout;
  const locked = isHandoffSigned(handoff);
  const diffs = useMemo(() => compareHandoffs(checkout, checkin), [checkout, checkin]);
  const issues = kind === "checkin" && isHandoffSigned(checkout) && handoffHasIssues(diffs);
  const daysLate = lateDays(rental, checkin.signature?.signedAt || new Date());
  const [photoItemId, setPhotoItemId] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [signerName, setSignerName] = useState(rental.client || "");
  const [signatureData, setSignatureData] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [emailing, setEmailing] = useState(false);
  const [emailMsg, setEmailMsg] = useState("");
  const cameraRef = React.useRef(null);
  const uploadRef = React.useRef(null);

  const saveRental = (nextHandoff) => {
    const next = withHandoff(rental, kind, nextHandoff);
    setRentals((prev) => (prev || []).map((row) => (String(row.id) === String(rental.id) ? next : row)));
    return next;
  };

  const patchHandoff = (patch) => {
    if (locked) return;
    saveRental({ ...handoff, ...patch, savedAt: new Date().toISOString() });
  };

  const patchItem = (itemId, patch) => {
    patchHandoff({
      items: handoff.items.map((item) => (String(item.itemId) === String(itemId) ? { ...item, ...patch } : item)),
    });
  };

  const addFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length || locked) return;
    if ((handoff.photos || []).length + files.length > MAX_HANDOFF_PHOTOS) {
      setErr(`You can attach up to ${MAX_HANDOFF_PHOTOS} photos.`);
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const added = [];
      for (const file of files) {
        const blob = await compressHandoffPhoto(file);
        const photoId = `hp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const uploaded = await uploadHandoffBlob({
          rentalId: rental.id,
          kind,
          photoId,
          blob,
          contentType: "image/jpeg",
        });
        added.push({
          id: photoId,
          itemId: photoItemId || null,
          path: uploaded.path || "",
          previewUrl: uploaded.previewUrl || "",
          dataUrl: uploaded.dataUrl || "",
          mime: "image/jpeg",
          bytes: blob.size,
          takenAt: new Date().toISOString(),
        });
      }
      setRentals((prev) => (prev || []).map((row) => {
        if (String(row.id) !== String(rental.id)) return row;
        const current = getHandoff(row, kind);
        if (isHandoffSigned(current)) return row;
        return withHandoff(row, kind, {
          ...current,
          photos: [...(current.photos || []), ...added],
          savedAt: new Date().toISOString(),
        });
      }));
    } catch (e) {
      setErr(e?.message || "Could not add that photo.");
    } finally {
      setBusy(false);
    }
  };

  const removePhoto = async (photo) => {
    if (locked) return;
    await deleteHandoffPhoto(photo);
    setRentals((prev) => (prev || []).map((row) => {
      if (String(row.id) !== String(rental.id)) return row;
      const current = getHandoff(row, kind);
      if (isHandoffSigned(current)) return row;
      return withHandoff(row, kind, {
        ...current,
        photos: (current.photos || []).filter((item) => item.id !== photo.id),
        savedAt: new Date().toISOString(),
      });
    }));
  };

  const saveHandoff = () => {
    if (locked) return;
    const next = { ...handoff, savedAt: new Date().toISOString() };
    saveRental(next);
    onToast?.(kind === "checkin" ? "Check-in saved on this rental." : "Checkout saved on this rental.");
  };

  const saveSignature = async () => {
    if (locked) return;
    setErr("");
    const applied = applyHandoffSignature(handoff, {
      signerName,
      signatureData,
      signedVia: "owner_phone",
    });
    if (!applied.ok) {
      setErr(applied.error);
      return;
    }
    let next = applied.handoff;
    const blob = dataUrlToBlob(signatureData);
    if (blob) {
      try {
        const uploaded = await uploadHandoffBlob({
          rentalId: rental.id,
          kind,
          photoId: "signature",
          blob,
          contentType: blob.type || "image/png",
        });
        if (uploaded.path) {
          next = {
            ...next,
            signature: { ...next.signature, signaturePath: uploaded.path },
          };
        }
      } catch {
        /* keep data URL on the rental if storage is not migrated yet */
      }
    }
    const photoUrls = {};
    for (const photo of next.photos || []) {
      photoUrls[photo.id] = await resolveHandoffPhotoUrl(photo);
    }
    next = {
      ...next,
      receipt: buildHandoffReceipt({
        rental,
        handoff: next,
        checkout,
        photoUrls,
      }),
    };
    const saved = saveRental(next);
    setReceipt(next.receipt);
    onToast?.("Sign-off saved. Signature is locked.");
    return saved;
  };

  const openReceipt = async () => {
    const photoUrls = {};
    for (const photo of handoff.photos || []) {
      photoUrls[photo.id] = await resolveHandoffPhotoUrl(photo);
    }
    const nextReceipt = handoff.receipt || buildHandoffReceipt({ rental, handoff, checkout, photoUrls });
    if (!handoff.receipt) saveRental({ ...handoff, receipt: nextReceipt });
    setReceipt({ ...nextReceipt, photos: (nextReceipt.photos || []).map((p) => ({ ...p, url: p.url || photoUrls[p.id] || "" })) });
    setEmailMsg("");
  };

  const emailReceipt = async () => {
    if (!rental.email) {
      setEmailMsg("Add an email on the rental first.");
      return;
    }
    setEmailing(true);
    setEmailMsg("");
    const html = receiptEmailHtml(receipt, { businessName });
    const result = await sendClientEmail({
      to: rental.email,
      subject: `${receipt.title} — ${receipt.rentalName}`,
      html,
      context: { rentalId: rental.id, kind: receipt.kind, type: "handoff_receipt" },
      setEmailSendLog,
    });
    setEmailing(false);
    setEmailMsg(result.ok ? "Receipt emailed." : (result.error || "Could not send."));
  };

  const saveDamageDraft = () => {
    const draft = buildDamageDraftInvoice({
      rental,
      checkout,
      checkin,
      makeId: makeInvoiceId,
      returnedAt: checkin.signature?.signedAt || new Date(),
    });
    if (!draft) {
      onToast?.("No damage, missing items, or late return to draft.");
      return;
    }
    setInvoices((prev) => [draft, ...(prev || [])]);
    const next = withHandoff(rental, "checkin", { ...checkin, damageDraftInvoiceId: draft.id });
    setRentals((prev) => (prev || []).map((row) => (String(row.id) === String(rental.id) ? next : row)));
    onToast?.("Draft charge saved. Review amounts in Financials before sending.");
  };

  const field = {
    width: "100%", boxSizing: "border-box", background: C.surfaceAlt, border: `1px solid ${C.border}`,
    borderRadius: 10, padding: "10px 12px", color: C.text, fontSize: 14, fontFamily: FONT, outline: "none",
  };

  return (
    <div style={{ maxWidth: 760 }}>
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        {[
          { id: "checkout", label: "Checkout" },
          { id: "checkin", label: "Check-in" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => { setKind(tab.id); setErr(""); setSignatureData(""); }}
            style={{
              flex: 1, minHeight: 44, borderRadius: 12, cursor: "pointer", fontFamily: FONT, fontWeight: 800, fontSize: 14,
              border: `1px solid ${kind === tab.id ? C.accent : C.border}`,
              background: kind === tab.id ? C.accent + "14" : C.surfaceAlt,
              color: kind === tab.id ? C.accent : C.text,
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 14, padding: isPhone ? 14 : 18, marginBottom: 14 }}>
        <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>
          {kind === "checkin" ? "Check-in · gear coming back" : "Checkout · gear going out"}
        </div>
        <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.45, marginBottom: 12 }}>
          Photograph the load, mark each item, then have the renter sign. Nothing is emailed until you tap send.
        </div>

        <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8 }}>Photos</div>
        <label style={{ display: "block", fontSize: 12, color: C.muted, fontWeight: 700, marginBottom: 6 }}>Attach photos to</label>
        <select value={photoItemId} onChange={(e) => setPhotoItemId(e.target.value)} disabled={locked} style={{ ...field, marginBottom: 10 }}>
          <option value="">Whole load</option>
          {handoff.items.map((item) => (
            <option key={item.itemId} value={item.itemId}>{item.name}</option>
          ))}
        </select>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <button type="button" disabled={locked || busy} onClick={() => cameraRef.current?.click()} style={{ flex: 1, minHeight: 44, border: "none", borderRadius: 12, background: C.accent, color: "#fff", fontWeight: 800, fontFamily: FONT, cursor: "pointer" }}>
            Take photo
          </button>
          <button type="button" disabled={locked || busy} onClick={() => uploadRef.current?.click()} style={{ flex: 1, minHeight: 44, border: `1px solid ${C.border}`, borderRadius: 12, background: C.surface, color: C.text, fontWeight: 800, fontFamily: FONT, cursor: "pointer" }}>
            Upload photos
          </button>
        </div>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        <input ref={uploadRef} type="file" accept="image/jpeg,image/png,image/webp,image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        <div style={{ display: "grid", gridTemplateColumns: isPhone ? "1fr 1fr" : "repeat(3, 1fr)", gap: 8, marginBottom: 8 }}>
          {(handoff.photos || []).map((photo) => (
            <PhotoThumb key={photo.id} photo={photo} C={C} locked={locked} onRemove={() => removePhoto(photo)} />
          ))}
        </div>
        {(handoff.photos || []).length === 0 && (
          <div style={{ fontSize: 13, color: C.muted, marginBottom: 8 }}>No photos yet. Phone camera works here.</div>
        )}
      </div>

      <div style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 14, padding: isPhone ? 14 : 18, marginBottom: 14 }}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>Condition checklist</div>
        {handoff.items.map((item) => {
          const diff = diffs.find((row) => String(row.itemId) === String(item.itemId));
          const highlight = kind === "checkin" && diff?.changed;
          return (
            <div
              key={item.itemId}
              style={{
                border: `1px solid ${highlight ? "#F59E0B" : C.border}`,
                background: highlight ? "#FFFBEB" : C.surface,
                borderRadius: 12, padding: 12, marginBottom: 10,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                <div style={{ fontWeight: 800, fontSize: 14 }}>{item.name}</div>
                {highlight && <span style={{ fontSize: 11, fontWeight: 800, color: "#B45309" }}>Changed</span>}
              </div>
              {kind === "checkin" && diff && (
                <div style={{ fontSize: 12, color: C.muted, marginBottom: 8 }}>
                  Checkout: ×{diff.qtyOut} · {HANDOFF_CONDITION_LABEL[diff.outCondition]}
                  {diff.outNotes ? ` · ${diff.outNotes}` : ""}
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, marginBottom: 4 }}>Qty out</div>
                  <input
                    type="number"
                    min="0"
                    disabled={locked || kind === "checkin"}
                    value={item.qtyOut}
                    onChange={(e) => patchItem(item.itemId, { qtyOut: Math.max(0, Number(e.target.value) || 0) })}
                    style={field}
                  />
                </div>
                {kind === "checkin" && (
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, marginBottom: 4 }}>Qty back</div>
                    <input
                      type="number"
                      min="0"
                      disabled={locked}
                      value={item.qtyBack}
                      onChange={(e) => patchItem(item.itemId, { qtyBack: Math.max(0, Number(e.target.value) || 0) })}
                      style={field}
                    />
                  </div>
                )}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                {HANDOFF_CONDITIONS.map((cond) => {
                  const on = item.condition === cond;
                  return (
                    <button
                      key={cond}
                      type="button"
                      disabled={locked}
                      onClick={() => patchItem(item.itemId, { condition: cond })}
                      style={{
                        minHeight: 40, padding: "8px 10px", borderRadius: 999, cursor: locked ? "default" : "pointer",
                        border: `1px solid ${on ? C.accent : C.border}`,
                        background: on ? C.accent + "18" : C.surfaceAlt,
                        color: on ? C.accent : C.text, fontWeight: 700, fontSize: 12, fontFamily: FONT,
                      }}
                    >
                      {HANDOFF_CONDITION_LABEL[cond]}
                    </button>
                  );
                })}
              </div>
              <textarea
                disabled={locked}
                value={item.notes}
                onChange={(e) => patchItem(item.itemId, { notes: e.target.value.slice(0, 500) })}
                placeholder="Notes for this item"
                rows={2}
                style={{ ...field, resize: "vertical" }}
              />
            </div>
          );
        })}
        <div style={{ fontSize: 12, fontWeight: 700, color: C.muted, marginBottom: 6 }}>Handoff notes</div>
        <textarea
          disabled={locked}
          value={handoff.notes}
          onChange={(e) => patchHandoff({ notes: e.target.value.slice(0, 2000) })}
          rows={3}
          placeholder={kind === "checkin" ? "Anything noticed when the gear came back" : "Anything noticed as the gear goes out"}
          style={{ ...field, resize: "vertical" }}
        />
      </div>

      <div style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 14, padding: isPhone ? 14 : 18, marginBottom: 14 }}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>Renter sign-off</div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 10, lineHeight: 1.45 }}>
          {acknowledgmentFor(kind)} The renter can sign here, or later in their rental portal.
        </div>
        {locked ? (
          <div>
            <div style={{ fontSize: 13, marginBottom: 8 }}>
              Signed by <strong>{handoff.signature.signerName}</strong> · {formatHandoffStamp(handoff.signature.signedAt)}
            </div>
            {handoff.signature.signatureData && (
              <img src={handoff.signature.signatureData} alt="Saved signature" style={{ maxWidth: 260, border: `1px solid ${C.border}`, borderRadius: 8, background: "#fff" }} />
            )}
            <div style={{ fontSize: 12, color: C.muted, marginTop: 8 }}>This signature cannot be changed.</div>
          </div>
        ) : (
          <>
            <label htmlFor="handoff-signer-name" style={{ display: "block", fontSize: 12, fontWeight: 700, color: C.muted, marginBottom: 6 }}>Typed name</label>
            <input id="handoff-signer-name" value={signerName} onChange={(e) => setSignerName(e.target.value)} style={{ ...field, marginBottom: 10 }} />
            <SignaturePad value={signatureData} onChange={setSignatureData} brand={C.accent} />
            <button
              type="button"
              onClick={saveSignature}
              style={{ width: "100%", minHeight: 46, marginTop: 12, border: "none", borderRadius: 12, background: C.accent, color: "#fff", fontWeight: 800, fontFamily: FONT, cursor: "pointer" }}
            >
              Save signature
            </button>
          </>
        )}
      </div>

      {err && <div role="alert" style={{ color: C.red, fontSize: 13, fontWeight: 700, marginBottom: 10 }}>{err}</div>}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {!locked && (
          <button type="button" onClick={saveHandoff} style={{ minHeight: 46, border: `1px solid ${C.border}`, borderRadius: 12, background: C.surface, color: C.text, fontWeight: 800, fontFamily: FONT, cursor: "pointer" }}>
            Save {kind === "checkin" ? "check-in" : "checkout"}
          </button>
        )}
        <button type="button" onClick={openReceipt} style={{ minHeight: 46, border: "none", borderRadius: 12, background: C.accent, color: "#fff", fontWeight: 800, fontFamily: FONT, cursor: "pointer" }}>
          View receipt
        </button>
        {kind === "checkin" && (issues || daysLate > 0) && (
          <button type="button" onClick={saveDamageDraft} style={{ minHeight: 46, border: `1px solid ${C.border}`, borderRadius: 12, background: "#FFFBEB", color: "#92400E", fontWeight: 800, fontFamily: FONT, cursor: "pointer" }}>
            {checkin.damageDraftInvoiceId ? "Draft charge saved" : "Draft damage / late charge"}
          </button>
        )}
      </div>

      {receipt && (
        <ReceiptSheet
          receipt={receipt}
          C={C}
          onClose={() => setReceipt(null)}
          onEmail={emailReceipt}
          emailing={emailing}
          emailMsg={emailMsg}
        />
      )}
    </div>
  );
}
