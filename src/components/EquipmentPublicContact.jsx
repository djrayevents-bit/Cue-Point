import { useEffect, useState } from "react";
import { BRAND_ACCENT, BRAND_FONT, BRAND_INK, BRAND_RADIUS, LIGHT_THEME as C } from "../brand";
import { supabase } from "../supabase";
import { fetchEquipmentTag } from "../equipmentTagsApi";
import { DEFAULT_PUBLIC_CONTACT, normalizePublicContact } from "../equipmentPublicContact";
import {
  fetchPublicTagContact,
  loadOwnerPublicContact,
  saveOwnerPublicContact,
  saveTagPublicLabel,
} from "../equipmentPublicContactApi";
import {
  applyScanToEvent,
  evaluateScan,
  packProgress,
} from "../equipmentScanSession";
import {
  loadScanSession,
  readUserDataKey,
  writeUserDataKey,
} from "../equipmentScanSessionApi";
import { isPartnerUser } from "../partnerAccess";
import { PublicLegalFooter, SkipToMain, useDocumentTitle } from "./PublicLegal";

const fieldStyle = {
  width: "100%",
  boxSizing: "border-box",
  fontFamily: BRAND_FONT,
  fontSize: 16,
  padding: "12px 14px",
  borderRadius: BRAND_RADIUS.field,
  border: `1px solid ${C.border}`,
  background: C.surfaceAlt,
  color: C.text,
};

function PageShell({ children }) {
  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: BRAND_FONT }}>
      <SkipToMain />
      <main id="main-content" style={{ maxWidth: 520, margin: "0 auto", padding: "28px 18px 48px", display: "flex", flexDirection: "column", gap: 16 }}>
        {children}
      </main>
    </div>
  );
}

export function EquipmentTagPublicPage({ id }) {
  const [contact, setContact] = useState(null);
  const [missing, setMissing] = useState(false);
  const [ownerReady, setOwnerReady] = useState(false);
  const [scanView, setScanView] = useState(null);
  const [pendingAdd, setPendingAdd] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const next = await fetchPublicTagContact(id);
        if (cancelled) return;
        if (!next) setMissing(true);
        else setContact(next);
      } catch {
        if (!cancelled) setContact({ ...DEFAULT_PUBLIC_CONTACT, itemLabel: "" });
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user || isPartnerUser(user)) {
        if (!cancelled) setOwnerReady(false);
        return;
      }
      try {
        const tag = await fetchEquipmentTag(id, { owner: true });
        if (cancelled) return;
        const isOwner = Boolean(tag && Object.prototype.hasOwnProperty.call(tag, "note"));
        setOwnerReady(isOwner);
        if (!isOwner) return;
        const scan = await loadScanSession(user.id);
        if (!scan || cancelled) return;
        const [events, equipment, rentals] = await Promise.all([
          readUserDataKey(user.id, "events"),
          readUserDataKey(user.id, "equipment"),
          readUserDataKey(user.id, "rentals"),
        ]);
        const eventList = Array.isArray(events) ? events : [];
        const gear = Array.isArray(equipment) ? equipment : [];
        const event = eventList.find((row) => String(row.id) === String(scan.eventId));
        const item = gear.find((row) => String(row.id) === String(tag.equipmentId || ""));
        const verdict = evaluateScan({
          item,
          event,
          events: eventList,
          rentals: Array.isArray(rentals) ? rentals : [],
          session: scan,
        });
        if (!verdict.ok) {
          setScanView({
            session: scan,
            event,
            progress: event ? packProgress(event, gear, scan.mode) : null,
            message: verdict.code === "unknown_item"
              ? "That tag is not assigned to a piece of gear."
              : "This scan session is no longer active.",
          });
          return;
        }
        if (verdict.warnings.length) {
          setPendingAdd({ userId: user.id, tag, item, event, eventList, gear, scan, verdict });
          setScanView({
            session: scan,
            event,
            item,
            progress: packProgress(event, gear, scan.mode),
            warnings: verdict.warnings,
            reservedElsewhere: verdict.reservedElsewhere,
            message: verdict.duplicate
              ? `${item.name} is already checked off.`
              : `${item.name} needs a decision before it is checked off.`,
          });
          return;
        }
        const nextEvent = applyScanToEvent(event, item.id, scan.mode);
        const nextEvents = eventList.map((row) => (String(row.id) === String(event.id) ? nextEvent : row));
        await writeUserDataKey(user.id, "events", nextEvents);
        if (!cancelled) {
          setScanView({
            session: scan,
            event: nextEvent,
            item,
            progress: packProgress(nextEvent, gear, scan.mode),
            message: `${item.name} checked off.`,
          });
        }
      } catch {
        if (!cancelled) setOwnerReady(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  async function addAnyway() {
    if (!pendingAdd) return;
    const { userId, item, event, eventList, gear, scan } = pendingAdd;
    const nextEvent = applyScanToEvent(event, item.id, scan.mode, { addToList: pendingAdd.verdict.notOnList });
    const nextEvents = eventList.map((row) => (String(row.id) === String(event.id) ? nextEvent : row));
    await writeUserDataKey(userId, "events", nextEvents);
    setPendingAdd(null);
    setScanView({
      session: scan,
      event: nextEvent,
      item,
      progress: packProgress(nextEvent, gear, scan.mode),
      message: `${item.name} checked off.`,
    });
  }

  const shown = contact || DEFAULT_PUBLIC_CONTACT;
  useDocumentTitle(missing ? "Equipment tag — Cue-Point" : `${shown.businessName} equipment tag`);

  return (
    <PageShell>
      {scanView ? (
        <section style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 18, padding: 16 }}>
          <p style={{ margin: 0, letterSpacing: "0.12em", textTransform: "uppercase", fontSize: 12, fontWeight: 800, color: C.muted }}>Scan session</p>
          <h1 style={{ margin: "6px 0 8px", fontSize: 28 }}>{scanView.event?.name || "Event scan"}</h1>
          {scanView.progress ? (
            <p style={{ margin: "0 0 8px", fontWeight: 800, fontSize: 20 }}>
              {scanView.progress.packed}/{scanView.progress.total} {scanView.session?.mode === "toHome" ? "returned" : "packed"}
            </p>
          ) : null}
          <p style={{ margin: 0, lineHeight: 1.5 }}>{scanView.message}</p>
          {scanView.warnings?.length ? (
            <div style={{ marginTop: 10, color: C.orange, fontSize: 14, lineHeight: 1.45 }}>
              {scanView.warnings.includes("not_on_list") ? <div>This item is not on the event list.</div> : null}
              {scanView.warnings.includes("duplicate") ? <div>This item was already scanned.</div> : null}
              {scanView.warnings.includes("reserved_elsewhere") ? <div>This item is reserved somewhere else today.</div> : null}
            </div>
          ) : null}
          {pendingAdd ? (
            <button type="button" onClick={addAnyway} style={{ marginTop: 12, background: BRAND_ACCENT, color: "#fff", border: "none", borderRadius: 999, minHeight: 44, padding: "10px 16px", fontWeight: 800, fontFamily: BRAND_FONT }}>
              Add anyway
            </button>
          ) : null}
          {scanView.progress?.missing?.length ? (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontWeight: 800, marginBottom: 6 }}>Still missing</div>
              {scanView.progress.missing.map((item) => (
                <div key={item.id} style={{ fontSize: 14, padding: "4px 0" }}>{item.name}</div>
              ))}
            </div>
          ) : null}
          <p style={{ margin: "12px 0 0", color: C.muted, fontSize: 14 }}>Back to CuePoint to keep scanning, or tap the next tag.</p>
        </section>
      ) : null}

      <section style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 22, padding: 22, textAlign: "center" }}>
        {missing ? <h1 style={{ margin: 0, fontSize: 28 }}>This tag is not registered</h1> : null}
        {!missing && !contact ? <p style={{ color: C.muted }}>Loading…</p> : null}
        {!missing && contact ? (
          <>
            {shown.logoUrl ? (
              <img src={shown.logoUrl} alt={`${shown.businessName} logo`} style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 16, margin: "0 auto 12px", display: "block" }} />
            ) : null}
            <p style={{ margin: 0, letterSpacing: "0.14em", textTransform: "uppercase", fontSize: 12, fontWeight: 800, color: C.muted }}>This equipment belongs to</p>
            <h1 style={{ margin: "8px 0 10px", fontSize: 32, lineHeight: 1.15 }}>{shown.businessName}</h1>
            {shown.itemLabel ? <p style={{ margin: "0 0 10px", fontWeight: 700 }}>{shown.itemLabel}</p> : null}
            <p style={{ margin: "0 0 16px", color: C.muted, fontSize: 16, lineHeight: 1.5 }}>{shown.message}</p>
            {shown.phone ? <p style={{ margin: "0 0 8px" }}><a href={`tel:${shown.phone}`} style={{ color: BRAND_ACCENT, fontWeight: 800, textDecoration: "none" }}>{shown.phone}</a></p> : null}
            {shown.email ? <p style={{ margin: 0 }}><a href={`mailto:${shown.email}`} style={{ color: BRAND_ACCENT, fontWeight: 800, textDecoration: "none" }}>{shown.email}</a></p> : null}
            {!shown.phone && !shown.email ? <p style={{ margin: 0, color: C.muted }}>Contact details will be added here.</p> : null}
          </>
        ) : null}
      </section>

      {ownerReady ? (
        <a href={`#/equipment-tag/${id}/work`} style={{ color: BRAND_ACCENT, fontWeight: 800, textAlign: "center" }}>
          Owner? Manage this item
        </a>
      ) : (
        <a href={`#/equipment-tag/${id}/work`} style={{ color: C.muted, fontWeight: 700, textAlign: "center", fontSize: 13 }}>
          Owner? Manage this item
        </a>
      )}
      <PublicLegalFooter businessName={shown.businessName} email={shown.email} phone={shown.phone} extra="Equipment tag" />
    </PageShell>
  );
}

export function EquipmentPublicContactEditor() {
  const [contact, setContact] = useState(DEFAULT_PUBLIC_CONTACT);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user || isPartnerUser(session.user)) return;
      try {
        const next = await loadOwnerPublicContact(session.user.id);
        if (!cancelled) setContact(next);
      } catch {
        if (!cancelled) setContact(DEFAULT_PUBLIC_CONTACT);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function save(event) {
    event.preventDefault();
    setError("");
    setStatus("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) throw new Error("Sign in to save the public contact page.");
      const saved = await saveOwnerPublicContact(session.user.id, contact);
      setContact(saved);
      setStatus("Public contact page saved.");
    } catch (err) {
      setError(err.message || "Could not save the public contact page. Apply supabase/equipment-tag-public-contact.sql if the public tables are missing.");
    }
  }

  function setField(key, value) {
    setContact((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <form onSubmit={save} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 18, padding: 16, display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
      <div style={{ fontWeight: 800, fontSize: 18 }}>Public tag contact page</div>
      <p style={{ margin: 0, color: C.muted, fontSize: 14, lineHeight: 1.45 }}>
        Anyone who finds a tagged case sees this page. It never shows pack status or reservations.
      </p>
      <input aria-label="Business name" value={contact.businessName} onChange={(e) => setField("businessName", e.target.value)} placeholder="Business name" style={fieldStyle} />
      <input aria-label="Phone" value={contact.phone} onChange={(e) => setField("phone", e.target.value)} placeholder="Phone" style={fieldStyle} />
      <input aria-label="Email" value={contact.email} onChange={(e) => setField("email", e.target.value)} placeholder="Email" style={fieldStyle} />
      <textarea aria-label="Short message" value={contact.message} onChange={(e) => setField("message", e.target.value)} placeholder="If found, please contact us." style={{ ...fieldStyle, minHeight: 80 }} />
      <input aria-label="Logo URL" value={contact.logoUrl} onChange={(e) => setField("logoUrl", e.target.value)} placeholder="Optional logo URL" style={fieldStyle} />
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
        <input type="checkbox" checked={contact.showItemLabel} onChange={(e) => setField("showItemLabel", e.target.checked)} />
        Show a generic item label on the public page
      </label>
      <button type="submit" style={{ background: BRAND_ACCENT, color: "#fff", border: "none", borderRadius: 999, minHeight: 44, fontWeight: 800, fontFamily: BRAND_FONT }}>
        Save contact page
      </button>
      {status ? <p style={{ margin: 0, color: C.green, fontWeight: 700 }}>{status}</p> : null}
      {error ? <p style={{ margin: 0, color: C.red }}>{error}</p> : null}
    </form>
  );
}

export { saveTagPublicLabel };
