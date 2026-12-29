import {
  addClientBusiness,
  anonymizeClientForPrivacyRequest,
  applyClientContactEdits,
  applyCsvMapping,
  buildClientTimeline,
  clientBusinessIds,
  clientContactChanged,
  exportClientCsv,
  exportClientJson,
  filterClientsByBusiness,
  findDuplicateClientGroups,
  guessCsvMapping,
  importClientsFromPreview,
  liveEmailForOpenRecord,
  mergeClients,
  namesSimilar,
  parseCsv,
  parseVcard,
  previewImportRows,
  stampClientBusinesses,
  suggestClientsForPerson,
} from "./clientDirectory.js";
import { DJ_RAY_BUSINESS_ID, RENTALS_BUSINESS_ID } from "./businesses.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const djClient = stampClientBusinesses({ id: 1, name: "Ada Lovelace", email: "ada@example.com", phone: "4015550100", businessId: DJ_RAY_BUSINESS_ID });
assert(clientBusinessIds({ id: 2, name: "Legacy" })[0] === DJ_RAY_BUSINESS_ID, "legacy clients default to DJ Ray");
const both = addClientBusiness(djClient, RENTALS_BUSINESS_ID);
assert(clientBusinessIds(both).includes(DJ_RAY_BUSINESS_ID) && clientBusinessIds(both).includes(RENTALS_BUSINESS_ID), "client can belong to both businesses");
assert(filterClientsByBusiness([djClient, both], RENTALS_BUSINESS_ID).length === 1, "rentals view shows shared clients");
assert(filterClientsByBusiness([djClient], RENTALS_BUSINESS_ID).length === 0, "DJ-only clients stay hidden in rentals view");

assert(namesSimilar("Ada Lovelace", "ada lovelace"), "exact names match");
assert(namesSimilar("Jon Smith", "John Smith"), "similar names match");
const suggested = suggestClientsForPerson({ name: "Ada Lovelace", email: "ada@example.com" }, [djClient]);
assert(suggested.uniqueEmailMatch?.id === 1, "email suggestion finds the existing client");

const store = {
  clients: [djClient],
  events: [
    { id: 10, name: "Wedding", client: "Ada Lovelace", clientId: 1, clientEmail: "ada@example.com", date: "2099-06-01", status: "Confirmed", businessId: DJ_RAY_BUSINESS_ID, portalMessages: [{ id: "m1", sender: "client", text: "Hello", createdAt: "2099-01-02T00:00:00.000Z" }] },
    { id: 11, name: "Past gig", client: "Ada Lovelace", clientId: 1, clientEmail: "old@example.com", date: "2020-06-01", status: "Completed", businessId: DJ_RAY_BUSINESS_ID },
  ],
  rentals: [{ id: 20, eventName: "Uplights", client: "Ada Lovelace", clientId: 1, email: "ada@example.com", startDate: "2099-07-01", status: "Upcoming", businessId: RENTALS_BUSINESS_ID, handoffs: { checkout: { savedAt: "2099-07-01T12:00:00.000Z", signature: { signerName: "Ada", signedAt: "2099-07-01T12:05:00.000Z" } } } }],
  invoices: [
    { id: "INV-1", client: "Ada Lovelace", clientId: 1, email: "ada@example.com", status: "Unpaid", issued: "2099-01-01", businessId: DJ_RAY_BUSINESS_ID },
    { id: "INV-2", client: "Ada Lovelace", clientId: 1, email: "ada@example.com", status: "Paid", issued: "2020-01-01", businessId: DJ_RAY_BUSINESS_ID },
  ],
  contracts: [
    { id: "C-1", client: "Ada Lovelace", clientId: 1, email: "ada@example.com", status: "Awaiting Signature", businessId: DJ_RAY_BUSINESS_ID },
    { id: "C-2", client: "Ada Lovelace", clientId: 1, email: "ada@example.com", status: "Signed", signed: "yes", businessId: DJ_RAY_BUSINESS_ID },
  ],
  meetings: [{ id: "mt1", clientName: "Ada Lovelace", clientEmail: "ada@example.com", date: "2099-05-01", businessId: DJ_RAY_BUSINESS_ID }],
  leads: [],
  emailSendLog: [{ to: "ada@example.com", subject: "Hello", at: "2099-01-03T00:00:00.000Z" }],
};

const edited = { ...djClient, name: "Ada Byron", email: "ada.byron@example.com", phone: "4015550199" };
assert(clientContactChanged(djClient, edited), "contact edits are detected");
const applied = applyClientContactEdits(edited, djClient, store, "2026-12-29");
assert(applied.events.find((e) => e.id === 10).clientEmail === "ada.byron@example.com", "upcoming events get the new email");
assert(applied.events.find((e) => e.id === 10).name === "Wedding", "event titles stay intact");
assert(applied.events.find((e) => e.id === 11).clientEmail === "old@example.com", "past events keep the old email");
assert(applied.invoices.find((i) => i.id === "INV-1").email === "ada.byron@example.com", "unpaid invoices get the new email");
assert(applied.invoices.find((i) => i.id === "INV-2").email === "ada@example.com", "paid invoices stay as they were");
assert(applied.contracts.find((c) => c.id === "C-1").email === "ada.byron@example.com", "unsigned contracts get the new email");
assert(applied.contracts.find((c) => c.id === "C-2").email === "ada@example.com", "signed contracts stay as they were");
assert(applied.rentals[0].email === "ada.byron@example.com", "open rentals get the new email");
assert(applied.meetings[0].clientId === 1, "open meetings link by client id");

assert(liveEmailForOpenRecord(store.events[0], [edited], { kind: "event", today: "2026-12-29" }) === "ada.byron@example.com", "open records prefer the live client email");
assert(liveEmailForOpenRecord(store.invoices[1], [edited], { kind: "invoice" }) === "ada@example.com", "paid invoices keep their stored email");

const timeline = buildClientTimeline(djClient, store, [
  { id: DJ_RAY_BUSINESS_ID, name: "DJ Ray Events", brandColor: "#6C4DF6" },
  { id: RENTALS_BUSINESS_ID, name: "Rentals & Productions", brandColor: "#2563EB" },
]);
assert(timeline.some((row) => row.kind === "event"), "timeline includes events");
assert(timeline.some((row) => row.kind === "rental"), "timeline includes rentals");
assert(timeline.some((row) => row.kind === "meeting"), "timeline includes meetings");
assert(timeline.some((row) => row.kind === "invoice"), "timeline includes invoices");
assert(timeline.some((row) => row.kind === "contract"), "timeline includes contracts");
assert(timeline.some((row) => row.kind === "message"), "timeline includes messages");
assert(timeline.some((row) => row.kind === "handoff"), "timeline includes handoffs");
assert(timeline.some((row) => row.color === "#2563EB"), "rental items keep the rentals color");

const csv = parseCsv('Full Name,Email,Phone\n"Bea, Host",bea@example.com,4015550111\n');
assert(csv.headers[0] === "Full Name" && csv.rows[0].Email === "bea@example.com", "CSV parser reads quoted commas");
const mapping = guessCsvMapping(csv.headers);
assert(mapping["Full Name"] === "name" && mapping.Email === "email", "CSV mapping guesses common headers");
const mapped = applyCsvMapping(csv.rows, mapping);
assert(mapped[0].name === "Bea, Host", "mapped CSV keeps the full name");

const vcards = parseVcard("BEGIN:VCARD\nFN:Cy Young\nEMAIL:cy@example.com\nTEL:4015550122\nEND:VCARD\n");
assert(vcards[0].name === "Cy Young" && vcards[0].email === "cy@example.com", "vCard parser reads name and email");

const preview = previewImportRows(mapped, [djClient]);
assert(!preview[0].duplicate, "new import rows are not treated as duplicates of Ada");
const imported = importClientsFromPreview(preview, { clients: [djClient], businessIds: [DJ_RAY_BUSINESS_ID, RENTALS_BUSINESS_ID] });
assert(imported.created.length === 1 && imported.created[0].businessIds.length === 2, "import can add a client to both businesses");

const dupes = findDuplicateClientGroups([
  djClient,
  { id: 3, name: "Ada Lovelace", email: "other@example.com", phone: "4015550100" },
]);
assert(dupes.length === 1 && dupes[0].length === 2, "same phone finds a duplicate group");

const merged = mergeClients({
  survivor: djClient,
  absorbed: [{ id: 3, name: "Ada Lovelace", email: "other@example.com", phone: "4015550100", businessId: RENTALS_BUSINESS_ID }],
  store: {
    ...store,
    clients: [djClient, { id: 3, name: "Ada Lovelace", email: "other@example.com" }],
    events: [...store.events, { id: 12, name: "Rental consult", client: "Ada Lovelace", clientId: 3, businessId: RENTALS_BUSINESS_ID }],
  },
});
assert(merged.clients.length === 1, "merge keeps one client");
assert(merged.events.find((e) => e.id === 12).clientId === 1, "merge re-links records by surviving client id");
assert(clientBusinessIds(merged.survivor).includes(RENTALS_BUSINESS_ID), "merge unions business membership");

const json = exportClientJson(djClient, store);
assert(json.includes("ada@example.com") && json.includes("Uplights"), "JSON export includes the client and rental");
const csvOut = exportClientCsv(djClient, store);
assert(csvOut.includes("rental") && csvOut.includes("Ada Lovelace"), "CSV export includes linked rows");

const anon = anonymizeClientForPrivacyRequest(djClient, store);
assert(anon.client.email === "" && anon.client.anonymized === true, "privacy request scrubs the client");
assert(anon.invoices.find((i) => i.id === "INV-2").client === "Ada Lovelace", "paid invoices keep the required name");
assert(anon.meetings[0].clientEmail === "", "meetings lose email on anonymize");
assert(anon.note.includes("Paid invoices"), "privacy note explains kept fields");

console.log("clientDirectory tests passed");
