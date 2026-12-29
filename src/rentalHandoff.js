/** Rental checkout / check-in handoff helpers. */

export const HANDOFF_KINDS = ["checkout", "checkin"];
export const HANDOFF_CONDITIONS = ["good", "scuffed", "damaged", "missing"];
export const HANDOFF_CONDITION_LABEL = {
  good: "Good",
  scuffed: "Scuffed",
  damaged: "Damaged",
  missing: "Missing",
};
export const CHECKOUT_ACK = "I received the items listed in the condition shown.";
export const CHECKIN_ACK = "I returned the items listed in the condition shown.";
export const MAX_HANDOFF_PHOTOS = 24;
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_STORED_BYTES = 2 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/jpg"];

export const acknowledgmentFor = (kind) =>
  kind === "checkin" ? CHECKIN_ACK : CHECKOUT_ACK;

export const isHandoffKind = (kind) => HANDOFF_KINDS.includes(kind);

export const normalizeCondition = (value) => {
  const raw = String(value || "").trim().toLowerCase();
  return HANDOFF_CONDITIONS.includes(raw) ? raw : "good";
};

export const rentalItemId = (item, index = 0) => {
  if (item?.equipmentId != null && item.equipmentId !== "") return String(item.equipmentId);
  if (item?.id != null && item.id !== "") return String(item.id);
  if (item?.itemId != null && item.itemId !== "") return String(item.itemId);
  return `item-${index}-${String(item?.name || "gear").slice(0, 40)}`;
};

export const rentalHandoffItems = (rental) =>
  (Array.isArray(rental?.items) ? rental.items : []).map((item, index) => ({
    itemId: rentalItemId(item, index),
    name: item?.name || "Gear",
    category: item?.category || "",
    qty: Math.max(1, Number(item?.qty) || 1),
  }));

export const emptyHandoffItem = (item, kind) => ({
  itemId: item.itemId,
  name: item.name,
  category: item.category || "",
  qtyOut: item.qty,
  qtyBack: kind === "checkin" ? item.qty : null,
  condition: "good",
  notes: "",
});

export const emptyHandoff = (rental, kind) => {
  const checkoutItems = kind === "checkin" && Array.isArray(rental?.handoffs?.checkout?.items)
    ? rental.handoffs.checkout.items
    : [];
  const checkoutById = new Map(checkoutItems.map((row) => [String(row.itemId), row]));
  return {
    kind,
    items: rentalHandoffItems(rental).map((item) => {
      const base = emptyHandoffItem(item, kind);
      const prev = checkoutById.get(item.itemId);
      if (kind !== "checkin" || !prev) return base;
      return {
        ...base,
        qtyOut: Math.max(0, Number(prev.qtyOut != null ? prev.qtyOut : item.qty) || 0),
        qtyBack: Math.max(0, Number(prev.qtyOut != null ? prev.qtyOut : item.qty) || 0),
        condition: normalizeCondition(prev.condition),
        notes: String(prev.notes || "").slice(0, 500),
      };
    }),
    photos: [],
    notes: "",
    signature: null,
    receipt: null,
    savedAt: null,
    damageDraftInvoiceId: null,
  };
};

export const getHandoff = (rental, kind) => {
  const stored = rental?.handoffs?.[kind];
  if (!stored || typeof stored !== "object") return emptyHandoff(rental, kind);
  const baseItems = rentalHandoffItems(rental);
  const byId = new Map((Array.isArray(stored.items) ? stored.items : []).map((row) => [String(row.itemId), row]));
  const items = baseItems.map((item) => {
    const prev = byId.get(item.itemId) || {};
    return {
      ...emptyHandoffItem(item, kind),
      ...prev,
      itemId: item.itemId,
      name: item.name,
      category: item.category || prev.category || "",
      qtyOut: Math.max(0, Number(prev.qtyOut != null ? prev.qtyOut : item.qty) || 0),
      qtyBack: kind === "checkin"
        ? Math.max(0, Number(prev.qtyBack != null ? prev.qtyBack : item.qty) || 0)
        : null,
      condition: normalizeCondition(prev.condition),
      notes: String(prev.notes || "").slice(0, 500),
    };
  });
  return {
    ...emptyHandoff(rental, kind),
    ...stored,
    kind,
    items,
    photos: Array.isArray(stored.photos) ? stored.photos : [],
    notes: String(stored.notes || ""),
    signature: stored.signature && typeof stored.signature === "object" ? stored.signature : null,
  };
};

export const isHandoffSigned = (handoff) =>
  !!(handoff?.signature?.signerName && handoff?.signature?.signedAt);

export const validateHandoffUpload = (file) => {
  if (!file) return "Choose a photo first.";
  const type = String(file.type || "").toLowerCase();
  if (type && !ALLOWED_IMAGE_TYPES.includes(type) && !type.startsWith("image/")) {
    return "Use a JPEG, PNG, or WebP photo.";
  }
  if (file.size > MAX_UPLOAD_BYTES) return "Photos must be 8 MB or smaller.";
  return "";
};

export const formatHandoffStamp = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

export const conditionSummary = (handoff) =>
  (handoff?.items || [])
    .map((item) => {
      const qty = handoff.kind === "checkin" ? item.qtyBack : item.qtyOut;
      const note = item.notes ? ` — ${item.notes}` : "";
      return `${item.name} × ${qty}: ${HANDOFF_CONDITION_LABEL[normalizeCondition(item.condition)]}${note}`;
    })
    .join("\n");

export const compareHandoffs = (checkout, checkin) => {
  const outItems = Array.isArray(checkout?.items) ? checkout.items : [];
  const inItems = Array.isArray(checkin?.items) ? checkin.items : [];
  const inById = new Map(inItems.map((row) => [String(row.itemId), row]));
  return outItems.map((out) => {
    const inn = inById.get(String(out.itemId)) || {};
    const qtyOut = Math.max(0, Number(out.qtyOut) || 0);
    const qtyBack = Math.max(0, Number(inn.qtyBack) || 0);
    const outCond = normalizeCondition(out.condition);
    const inCond = normalizeCondition(inn.condition || out.condition);
    const qtyShort = Math.max(0, qtyOut - qtyBack);
    const missing = inCond === "missing" || qtyShort > 0;
    const damaged = inCond === "damaged" || (inCond === "scuffed" && outCond === "good");
    const changed = qtyShort > 0 || outCond !== inCond || String(out.notes || "") !== String(inn.notes || "");
    return {
      itemId: out.itemId,
      name: out.name || inn.name || "Gear",
      qtyOut,
      qtyBack,
      qtyShort,
      outCondition: outCond,
      inCondition: inCond,
      outNotes: out.notes || "",
      inNotes: inn.notes || "",
      missing,
      damaged: inCond === "damaged",
      worse: damaged || missing || inCond === "scuffed" && outCond === "good",
      changed,
    };
  });
};

export const handoffHasIssues = (diffs) =>
  (diffs || []).some((row) => row.missing || row.damaged || row.inCondition === "scuffed" && row.outCondition === "good");

export const lateDays = (rental, returnedAt = new Date()) => {
  const end = rental?.endDate || rental?.startDate;
  if (!end) return 0;
  const due = new Date(`${String(end).slice(0, 10)}T23:59:59`);
  if (Number.isNaN(due.getTime())) return 0;
  const when = returnedAt instanceof Date ? returnedAt : new Date(returnedAt);
  if (Number.isNaN(when.getTime()) || when <= due) return 0;
  return Math.max(1, Math.ceil((when - due) / 86400000));
};

export const applyHandoffSignature = (handoff, { signerName, signatureData, signaturePath, signedAt, signedVia }) => {
  if (isHandoffSigned(handoff)) {
    return { ok: false, error: "This handoff is already signed.", handoff };
  }
  const name = String(signerName || "").trim().slice(0, 200);
  if (!name) return { ok: false, error: "Type the renter's name.", handoff };
  if (!signatureData && !signaturePath) {
    return { ok: false, error: "Add a signature.", handoff };
  }
  const kind = handoff?.kind === "checkin" ? "checkin" : "checkout";
  const when = signedAt || new Date().toISOString();
  return {
    ok: true,
    handoff: {
      ...handoff,
      kind,
      signature: {
        signerName: name,
        signedAt: when,
        acknowledgment: acknowledgmentFor(kind),
        signatureData: signatureData || null,
        signaturePath: signaturePath || null,
        signedVia: signedVia === "portal" ? "portal" : "owner_phone",
      },
    },
  };
};

export const buildHandoffReceipt = ({ rental, handoff, checkout, photoUrls = {} }) => {
  const kind = handoff?.kind === "checkin" ? "checkin" : "checkout";
  const diffs = kind === "checkin" ? compareHandoffs(checkout, handoff) : [];
  return {
    kind,
    title: kind === "checkin" ? "Return receipt" : "Checkout receipt",
    rentalName: rental?.eventName || rental?.name || rental?.client || "Gear rental",
    renter: rental?.client || "",
    savedAt: new Date().toISOString(),
    items: handoff?.items || [],
    photos: (handoff?.photos || []).map((photo) => ({
      id: photo.id,
      itemId: photo.itemId || null,
      takenAt: photo.takenAt,
      url: photoUrls[photo.id] || photo.previewUrl || "",
    })),
    notes: handoff?.notes || "",
    signature: handoff?.signature || null,
    differences: diffs,
    acknowledgment: handoff?.signature?.acknowledgment || acknowledgmentFor(kind),
  };
};

export const receiptEmailHtml = (receipt, { businessName = "CuePoint" } = {}) => {
  const esc = (s) => String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  const rows = (receipt.items || []).map((item) => {
    const qty = receipt.kind === "checkin" ? item.qtyBack : item.qtyOut;
    return `<tr>
      <td style="padding:8px 0;border-bottom:1px solid #eee">${esc(item.name)}</td>
      <td style="padding:8px 0;border-bottom:1px solid #eee">${esc(qty)}</td>
      <td style="padding:8px 0;border-bottom:1px solid #eee">${esc(HANDOFF_CONDITION_LABEL[normalizeCondition(item.condition)])}</td>
      <td style="padding:8px 0;border-bottom:1px solid #eee">${esc(item.notes || "—")}</td>
    </tr>`;
  }).join("");
  const photos = (receipt.photos || []).map((photo) =>
    `<div style="margin:0 0 8px;font-size:13px;color:#444">${esc(formatHandoffStamp(photo.takenAt))}${photo.itemId ? ` · item ${esc(photo.itemId)}` : " · whole load"}</div>`
  ).join("");
  const sig = receipt.signature || {};
  return `<div style="font-family:system-ui,sans-serif;color:#16161A;line-height:1.5">
    <h2 style="margin:0 0 8px">${esc(receipt.title)}</h2>
    <p style="margin:0 0 16px;color:#555">${esc(businessName)} · ${esc(receipt.rentalName)} · ${esc(receipt.renter)}</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      <thead><tr>
        <th align="left">Item</th><th align="left">Qty</th><th align="left">Condition</th><th align="left">Notes</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${receipt.notes ? `<p><strong>Handoff notes:</strong> ${esc(receipt.notes)}</p>` : ""}
    <h3>Photos</h3>
    ${photos || "<p>No photos attached.</p>"}
    <h3>Renter sign-off</h3>
    <p>${esc(receipt.acknowledgment)}</p>
    <p><strong>${esc(sig.signerName || "")}</strong>${sig.signedAt ? ` · ${esc(formatHandoffStamp(sig.signedAt))}` : ""}</p>
    ${sig.signatureData ? `<img alt="Signature" src="${esc(sig.signatureData)}" style="max-width:280px;border:1px solid #eee;border-radius:8px" />` : ""}
  </div>`;
};

export const buildDamageDraftInvoice = ({ rental, checkout, checkin, makeId, returnedAt }) => {
  const diffs = compareHandoffs(checkout, checkin);
  const lines = [];
  for (const row of diffs) {
    if (row.missing) {
      lines.push({
        description: `Missing / short: ${row.name}`,
        qty: row.qtyShort || 1,
        rate: 0,
        amount: 0,
        category: "Damage / missing",
      });
    }
    if (row.damaged) {
      lines.push({
        description: `Damage: ${row.name}`,
        qty: 1,
        rate: 0,
        amount: 0,
        category: "Damage / missing",
      });
    }
  }
  const daysLate = lateDays(rental, returnedAt || checkin?.signature?.signedAt || new Date());
  if (daysLate > 0) {
    lines.push({
      description: `Late return (${daysLate} day${daysLate === 1 ? "" : "s"})`,
      qty: daysLate,
      rate: 0,
      amount: 0,
      category: "Late fee",
    });
  }
  if (!lines.length) return null;
  const id = typeof makeId === "function" ? makeId() : `INV-DRAFT-${Date.now()}`;
  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return {
    id,
    client: rental?.client || "",
    clientId: rental?.clientId || null,
    email: rental?.email || "",
    businessId: rental?.businessId,
    event: `${rental?.eventName || rental?.name || "Gear rental"} · damage / late draft`,
    eventId: null,
    eventDate: rental?.startDate || "",
    lineItems: lines,
    amount: 0,
    depositAmount: 0,
    depositPaid: 0,
    balancePaid: 0,
    paid: 0,
    terms: "Due on Receipt",
    issued: today,
    due: today,
    notes: "Draft only. Review amounts, then send if you approve. Nothing has been charged.",
    status: "Draft",
    damageApproved: false,
    opens: 0,
    lastOpened: null,
    rentalId: rental?.id,
    draftKind: "handoff-damage",
  };
};

export const withHandoff = (rental, kind, handoff) => {
  const next = {
    ...(rental || {}),
    handoffs: {
      ...(rental?.handoffs || {}),
      [kind]: handoff,
    },
  };
  if (kind === "checkout") next.conditionNotes = conditionSummary(handoff) || rental?.conditionNotes || "";
  if (kind === "checkin") next.returnConditionNotes = conditionSummary(handoff) || rental?.returnConditionNotes || "";
  return next;
};
