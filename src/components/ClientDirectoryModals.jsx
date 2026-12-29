import { useEffect, useMemo, useState } from "react";
import { BRAND_FONT, LIGHT_THEME as C } from "../brand";
import { DJ_RAY_BUSINESS_ID, RENTALS_BUSINESS_ID } from "../businesses";
import {
  IMPORT_FIELDS,
  applyCsvMapping,
  clientBusinessIds,
  clientBusinessLabel,
  downloadTextFile,
  exportClientCsv,
  exportClientJson,
  findDuplicateClientGroups,
  guessCsvMapping,
  importClientsFromPreview,
  mergeClients,
  mergePreview,
  parseCsv,
  parseVcard,
  previewImportRows,
} from "../clientDirectory";
import { clientDisplayName } from "../contactPrivacy";
import { isNativeApp, pickNativeContact } from "../native";

const overlay = {
  position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)",
  zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
};
const sheet = {
  background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: 22,
  maxWidth: 640, width: "100%", maxHeight: "90vh", overflowY: "auto", fontFamily: BRAND_FONT, color: C.text,
};
const btn = (kind = "primary") => ({
  border: kind === "ghost" ? `1px solid ${C.border}` : "none",
  background: kind === "danger" ? C.red : kind === "ghost" ? C.surfaceAlt : C.accent,
  color: kind === "ghost" ? C.text : "#fff",
  borderRadius: 10, padding: "8px 12px", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: BRAND_FONT,
});
const field = {
  width: "100%", background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 10,
  padding: "9px 12px", color: C.text, fontSize: 13, fontFamily: BRAND_FONT, boxSizing: "border-box",
};

function Shell({ title, subtitle, onClose, children, width = 640 }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div style={overlay} onClick={onClose}>
      <div style={{ ...sheet, maxWidth: width }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>{title}</div>
            {subtitle ? <div style={{ fontSize: 12, color: C.muted, marginTop: 4, lineHeight: 1.45 }}>{subtitle}</div> : null}
          </div>
          <button type="button" aria-label="Close dialog" onClick={onClose} style={{ ...btn("ghost"), width: 32, height: 32, minWidth: 32, padding: 0, flexShrink: 0 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ClientBusinessChecks({ businesses = [], value = [], onChange }) {
  const ids = value.length ? value : [DJ_RAY_BUSINESS_ID];
  const options = (businesses || []).filter((b) => b.id === DJ_RAY_BUSINESS_ID || b.id === RENTALS_BUSINESS_ID);
  const list = options.length ? options : [
    { id: DJ_RAY_BUSINESS_ID, name: "DJ Ray Events" },
    { id: RENTALS_BUSINESS_ID, name: "Rentals & Productions" },
  ];
  const toggle = (id) => {
    const has = ids.includes(id);
    const next = has ? ids.filter((x) => x !== id) : [...ids, id];
    onChange?.(next.length ? next : [id]);
  };
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12, color: C.muted, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}>Businesses</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {list.map((biz) => (
          <label key={biz.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
            <input type="checkbox" checked={ids.includes(biz.id)} onChange={() => toggle(biz.id)} />
            {biz.name}
          </label>
        ))}
      </div>
      <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>A client can belong to DJ Ray Events, Rentals & Productions, or both.</div>
    </div>
  );
}

export function ClientLinkConfirmModal({ person, suggestions = [], businesses = [], defaultBusinessIds = [], onLink, onCreate, onSkip, onClose }) {
  const [picked, setPicked] = useState(suggestions[0]?.id ?? "");
  return (
    <Shell
      title="Link this person to a client?"
      subtitle="Each person should be entered once. Confirm a match, or create a new client."
      onClose={onClose || onSkip}
    >
      <div style={{ fontSize: 13, marginBottom: 12, background: C.surfaceAlt, borderRadius: 10, padding: 12 }}>
        <div style={{ fontWeight: 700 }}>{person?.name || "New person"}</div>
        <div style={{ color: C.muted, marginTop: 4 }}>{[person?.email, person?.phone].filter(Boolean).join(" · ") || "No email or phone"}</div>
      </div>
      {suggestions.length > 0 ? (
        <div style={{ display: "grid", gap: 8, marginBottom: 14 }}>
          {suggestions.map((client) => (
            <label key={client.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, background: C.surfaceAlt, borderRadius: 10, padding: 10 }}>
              <input type="radio" name="client-link" checked={String(picked) === String(client.id)} onChange={() => setPicked(client.id)} />
              <span>
                <strong>{clientDisplayName(client)}</strong>
                <div style={{ color: C.muted }}>{[client.email, client.phone, clientBusinessLabel(client, businesses)].filter(Boolean).join(" · ")}</div>
              </span>
            </label>
          ))}
        </div>
      ) : (
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 14 }}>No existing client looks like this person.</div>
      )}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" style={btn("ghost")} onClick={onSkip}>Keep unlinked</button>
        <button type="button" style={btn("ghost")} onClick={() => onCreate?.(defaultBusinessIds)}>Create client</button>
        <button type="button" style={btn()} disabled={!picked} onClick={() => onLink?.(suggestions.find((c) => String(c.id) === String(picked)))}>Link selected</button>
      </div>
    </Shell>
  );
}

export function ApplyClientEditsModal({ preview, onApply, onSkip, onClose }) {
  const rows = [
    ["Upcoming events", preview?.events?.length || 0],
    ["Open rentals", preview?.rentals?.length || 0],
    ["Unsigned contracts", preview?.contracts?.length || 0],
    ["Unpaid invoices", preview?.invoices?.length || 0],
    ["Upcoming meetings", preview?.meetings?.length || 0],
  ];
  const total = rows.reduce((sum, [, n]) => sum + n, 0);
  return (
    <Shell
      title="Update linked records?"
      subtitle="Upcoming events and rentals, unsigned contracts, and unpaid invoices can use the new name, email, and phone so messages go to the current address. Past, paid, and signed records stay as they were."
      onClose={onClose || onSkip}
    >
      <div style={{ display: "grid", gap: 6, marginBottom: 16 }}>
        {rows.map(([label, n]) => (
          <div key={label} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, background: C.surfaceAlt, borderRadius: 8, padding: "8px 10px" }}>
            <span>{label}</span><strong>{n}</strong>
          </div>
        ))}
      </div>
      {total === 0 ? <div style={{ fontSize: 13, color: C.muted, marginBottom: 12 }}>No open records need an update.</div> : null}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" style={btn("ghost")} onClick={onSkip}>Keep records as they are</button>
        <button type="button" style={btn()} onClick={onApply} disabled={total === 0}>Update open records</button>
      </div>
    </Shell>
  );
}

export function ClientTimelineList({ items = [], empty = "No history across either business yet." }) {
  if (!items.length) {
    return <div style={{ textAlign: "center", padding: "28px 0", color: C.muted, fontSize: 13 }}>{empty}</div>;
  }
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {items.map((item) => (
        <div key={item.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", background: C.surfaceAlt, borderRadius: 10, padding: "10px 12px" }}>
          <span title={item.businessName} style={{ width: 10, height: 10, borderRadius: "50%", background: item.color, marginTop: 5, flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 13 }}>{item.title}</div>
              <div style={{ fontSize: 11, color: C.muted, whiteSpace: "nowrap" }}>{item.date ? String(item.date).slice(0, 10) : ""}</div>
            </div>
            <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{[item.kind, item.businessName, item.detail].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ClientImportModal({ clients = [], businesses = [], defaultBusinessIds = [], onImport, onClose }) {
  const [step, setStep] = useState("file");
  const [headers, setHeaders] = useState([]);
  const [rows, setRows] = useState([]);
  const [mapping, setMapping] = useState({});
  const [people, setPeople] = useState([]);
  const [preview, setPreview] = useState([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [businessIds, setBusinessIds] = useState(defaultBusinessIds.length ? defaultBusinessIds : [DJ_RAY_BUSINESS_ID]);
  const [error, setError] = useState("");
  const native = isNativeApp();

  const readFile = async (file) => {
    setError("");
    const text = await file.text();
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".vcf") || /BEGIN:VCARD/i.test(text)) {
      const parsed = parseVcard(text);
      setPeople(parsed);
      setPreview(previewImportRows(parsed, clients));
      setStep("preview");
      return;
    }
    const parsed = parseCsv(text);
    if (!parsed.headers.length) {
      setError("That file did not contain any rows.");
      return;
    }
    setHeaders(parsed.headers);
    setRows(parsed.rows);
    setMapping(guessCsvMapping(parsed.headers));
    setStep("map");
  };

  const pickPhone = async () => {
    setError("");
    try {
      const contact = await pickNativeContact();
      if (!contact) return;
      const parsed = [contact];
      setPeople(parsed);
      setPreview(previewImportRows(parsed, clients));
      setStep("preview");
    } catch (err) {
      setError(err?.message || "Could not open the iPhone contact picker. Rebuild the iOS app after this update, or import a .vcf file.");
    }
  };

  return (
    <Shell title="Import contacts" subtitle="CSV and vCard files. Review the mapping, then confirm duplicates before anything is saved." onClose={onClose} width={720}>
      {error ? <div style={{ color: C.red, fontSize: 13, marginBottom: 10 }}>{error}</div> : null}
      {step === "file" && (
        <div>
          <label style={{ ...btn(), display: "inline-block" }}>
            Choose CSV or vCard file
            <input type="file" accept=".csv,.vcf,text/csv,text/vcard" onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} style={{ display: "none" }} />
          </label>
          <div style={{ marginTop: 14, fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
            {native
              ? "You can also pick one contact from this iPhone. CuePoint does not upload your address book."
              : "On the website, import a CSV or .vcf file exported from Contacts. The iPhone contact picker is available in the CuePoint iOS app."}
          </div>
          {native ? (
            <div style={{ marginTop: 12 }}>
              <button type="button" style={btn()} onClick={pickPhone}>Pick from iPhone contacts</button>
            </div>
          ) : null}
        </div>
      )}
      {step === "map" && (
        <div>
          <div style={{ fontSize: 13, marginBottom: 10 }}>Match each column to a client field.</div>
          <div style={{ display: "grid", gap: 8, marginBottom: 14 }}>
            {headers.map((header) => (
              <label key={header} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, alignItems: "center", fontSize: 13 }}>
                <span>{header}</span>
                <select value={mapping[header] || "skip"} onChange={(e) => setMapping((m) => ({ ...m, [header]: e.target.value }))} style={field}>
                  {IMPORT_FIELDS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" style={btn("ghost")} onClick={() => setStep("file")}>Back</button>
            <button type="button" style={btn()} onClick={() => {
              const mapped = applyCsvMapping(rows, mapping);
              setPeople(mapped);
              setPreview(previewImportRows(mapped, clients));
              setStep("preview");
            }}>Preview</button>
          </div>
        </div>
      )}
      {step === "preview" && (
        <div>
          <ClientBusinessChecks businesses={businesses} value={businessIds} onChange={setBusinessIds} />
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 10 }}>
            <input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} />
            Skip rows that match an existing client
          </label>
          <div style={{ maxHeight: 280, overflowY: "auto", display: "grid", gap: 6, marginBottom: 14 }}>
            {preview.map((row) => (
              <div key={row.index} style={{ background: C.surfaceAlt, borderRadius: 8, padding: "8px 10px", fontSize: 13 }}>
                <strong>{row.person.name || "Unnamed"}</strong>
                <div style={{ color: C.muted }}>{[row.person.email, row.person.phone].filter(Boolean).join(" · ")}</div>
                {row.duplicate ? <div style={{ color: C.orange, marginTop: 4 }}>Looks like {clientDisplayName(row.duplicate)} ({(row.reasons || []).join(", ")})</div> : null}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" style={btn("ghost")} onClick={onClose}>Cancel</button>
            <button type="button" style={btn()} onClick={() => {
              const result = importClientsFromPreview(preview, { clients, businessIds, skipDuplicates });
              onImport?.(result);
            }}>Import {preview.filter((row) => !(skipDuplicates && row.duplicate)).length} contact{preview.filter((row) => !(skipDuplicates && row.duplicate)).length === 1 ? "" : "s"}</button>
          </div>
        </div>
      )}
    </Shell>
  );
}

export function ClientDuplicatesModal({ clients = [], store, onMerge, onClose }) {
  const groups = useMemo(() => findDuplicateClientGroups(clients), [clients]);
  const [active, setActive] = useState(null);
  const [keepId, setKeepId] = useState(null);
  const preview = active && keepId
    ? mergePreview(active.find((c) => String(c.id) === String(keepId)), active.filter((c) => String(c.id) !== String(keepId)), store)
    : null;

  return (
    <Shell title="Possible duplicates" subtitle="Same email, phone, or a similar name. Merge keeps one client and re-links records by ID." onClose={onClose} width={720}>
      {!groups.length ? <div style={{ fontSize: 13, color: C.muted }}>No likely duplicates found.</div> : null}
      {!active ? groups.map((group, idx) => (
        <button
          key={idx}
          type="button"
          onClick={() => { setActive(group); setKeepId(group[0].id); }}
          style={{ display: "block", width: "100%", textAlign: "left", background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 10, padding: 12, marginBottom: 8, cursor: "pointer", fontFamily: BRAND_FONT }}
        >
          {group.map((c) => [clientDisplayName(c), c.email, c.phone].filter(Boolean).join(" · ")).join("  |  ")}
        </button>
      )) : (
        <div>
          <div style={{ fontSize: 13, marginBottom: 10 }}>Keep which client?</div>
          {active.map((client) => (
            <label key={client.id} style={{ display: "flex", gap: 8, fontSize: 13, marginBottom: 8 }}>
              <input type="radio" checked={String(keepId) === String(client.id)} onChange={() => setKeepId(client.id)} />
              {clientDisplayName(client)} · {client.email || "no email"} · {client.phone || "no phone"}
            </label>
          ))}
          {preview ? (
            <div style={{ background: C.surfaceAlt, borderRadius: 10, padding: 12, fontSize: 13, margin: "12px 0" }}>
              After merge: {preview.after.events.length} events, {preview.after.rentals.length} rentals, {preview.after.invoices.length} invoices, {preview.after.contracts.length} contracts, {preview.after.meetings.length} meetings will point at {clientDisplayName(preview.survivor)}.
            </div>
          ) : null}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" style={btn("ghost")} onClick={() => setActive(null)}>Back</button>
            <button type="button" style={btn()} onClick={() => {
              const survivor = active.find((c) => String(c.id) === String(keepId));
              const absorbed = active.filter((c) => String(c.id) !== String(keepId));
              onMerge?.(mergeClients({ survivor, absorbed, store }));
            }}>Merge</button>
          </div>
        </div>
      )}
    </Shell>
  );
}

export function ClientPrivacyModal({ client, store, onAnonymize, onClose }) {
  return (
    <Shell
      title={`Privacy for ${clientDisplayName(client)}`}
      subtitle="Export this client's data, or anonymize them for a privacy request."
      onClose={onClose}
    >
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        <button type="button" style={btn()} onClick={() => downloadTextFile(`${clientDisplayName(client) || "client"}.json`, exportClientJson(client, store), "application/json")}>Export JSON</button>
        <button type="button" style={btn("ghost")} onClick={() => downloadTextFile(`${clientDisplayName(client) || "client"}.csv`, exportClientCsv(client, store), "text/csv")}>Export CSV</button>
      </div>
      <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, marginBottom: 14 }}>
        Anonymize uses the same scrub as delete: email and phone are removed from open records and messages stop. Paid invoices and signed contracts keep the required name and are marked anonymized. The client stays on file as archived.
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <button type="button" style={btn("ghost")} onClick={onClose}>Close</button>
        <button type="button" style={btn("danger")} onClick={onAnonymize}>Anonymize client</button>
      </div>
    </Shell>
  );
}

export { clientBusinessIds };
