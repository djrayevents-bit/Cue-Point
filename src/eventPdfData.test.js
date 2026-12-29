import {
  COPY_CLIENT,
  COPY_OWNER,
  assertClientCopySafe,
  buildContractModels,
  buildEventInfoModel,
  buildMusicModel,
  buildPacketModels,
  buildTimelineModel,
  clientCopyLeakNeedles,
  contractsForCopy,
  filterContactsForCopy,
} from "./eventPdfData.js";
import { contractBodyForPdf, freezeContractSnapshot } from "./contractSnapshot.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const event = {
  id: 12,
  name: "Garden Wedding",
  client: "Ada Client",
  clientEmail: "ada@example.com",
  clientPhone: "4015550100",
  date: "2026-06-01",
  startTime: "17:00",
  endTime: "22:00",
  setupTime: "15:00",
  type: "Wedding",
  venue: "Rose Hall",
  notes: "INTERNAL_EVENT_NOTE_DO_NOT_SHARE",
  nightOfBrief: "INTERNAL_NIGHT_BRIEF",
  partnerNotes: "PARTNER_ONLY_NOTE",
  totalFee: 2500,
  cost: 400,
  profit: 2100,
  depositAmount: 500,
  assignedStaffIds: ["s1"],
  gearIds: ["g1"],
  contacts: [
    { first: "Ada", last: "Client", email: "ada@example.com", phone: "4015550100", relationship: "Client" },
    { first: "Hidden", last: "Guest", email: "hidden-guest@example.com", phone: "4015550199", relationship: "Planner", showOnPortal: false },
    { first: "Shown", last: "Guest", email: "shown-guest@example.com", phone: "4015550188", relationship: "Parent", showOnPortal: true },
  ],
  venueFull: {
    name: "Rose Hall",
    address: "1 Main",
    city: "Providence",
    contact: "Pat Venue",
    phone: "4015550111",
    notes: "VENUE_INTERNAL_NOTES",
    loadIn: "LOADIN_INTERNAL",
  },
  vendors: [{ name: " florist", company: "Blooms", role: "Florist", phone: "4015550122", notes: "VENDOR_INTERNAL_NOTE" }],
  package: "Gold",
  music: {
    mustPlay: "September",
    doNotPlay: "Chicken Dance",
    firstDance: "At Last",
    lastDance: "Closing Time",
    genres: ["Motown / Soul"],
    notes: "INTERNAL_MUSIC_NOTE",
    sections: [],
  },
};

const staff = [{ id: "s1", name: "Sam Crew", role: "Assistant", email: "sam-staff@example.com", phone: "4015550133", rate: 175, notes: "STAFF_PAY_NOTE" }];
const equipment = [{ id: "g1", name: "QSC K12", category: "Speakers", cost: 80, notes: "GEAR_INTERNAL_NOTE" }];
const timelines = {
  12: [{ id: "m1", time: "18:00", event: "First Dance", note: "Spotlight", tag: "DJ", staffPay: 50, songData: { title: "At Last", artist: "Etta James" }, musicMode: "special" }],
};
const contracts = [
  { id: "c-draft", eventId: 12, name: "Draft agreement", status: "Draft", filledBody: "Draft terms", client: "Ada Client" },
  { id: "c-sent", eventId: 12, name: "Sent agreement", status: "Awaiting Signature", sent: "2026-05-01", filledBody: "Live terms that later changed", client: "Ada Client" },
  {
    id: "c-signed",
    eventId: 12,
    name: "Signed agreement",
    status: "Signed",
    filledBody: "EDITED AFTER SIGNING",
    signedBy: "Ada Client",
    signed: "June 1, 2026",
    signedAt: "June 1, 2026",
    signatureData: "data:image/png;base64,aaa",
    signedSnapshot: {
      filledBody: "ORIGINAL SIGNED TERMS",
      client: "Ada Client",
      signedBy: "Ada Client",
      signedAt: "June 1, 2026",
      signatureData: "data:image/png;base64,aaa",
    },
  },
];

const hidden = filterContactsForCopy(event.contacts, COPY_CLIENT);
assert(hidden[0].email === "ada@example.com", "primary client stays visible on client copy");
assert(hidden[1].email === "" && hidden[1].phone === "", "hidden extra contact email/phone stay off client copy");
assert(hidden[2].email === "shown-guest@example.com", "opted-in extra contact stays visible");

const ownerContacts = filterContactsForCopy(event.contacts, COPY_OWNER);
assert(ownerContacts[1].email === "hidden-guest@example.com", "owner copy keeps hidden contact details");

const clientContracts = contractsForCopy(contracts, COPY_CLIENT);
assert(clientContracts.every((c) => c.id !== "c-draft"), "client copy omits unsent drafts");
assert(clientContracts.some((c) => c.id === "c-sent"), "client copy includes contracts the owner sent");
assert(contractsForCopy(contracts, COPY_OWNER).length === 3, "owner copy includes drafts");

const frozen = freezeContractSnapshot({ id: "x", filledBody: "Signed text", client: "Ada" }, { signedBy: "Ada", signedAt: "June 1, 2026" });
assert(contractBodyForPdf({ ...frozen, filledBody: "Changed later" }) === "Signed text", "PDF body uses the signed snapshot");

const infoOwner = buildEventInfoModel({ event, staff, equipment, audience: COPY_OWNER });
assert(infoOwner.notes.includes("INTERNAL_EVENT_NOTE"), "owner info includes internal notes");
assert(infoOwner.staff[0].rate.includes("175"), "owner info includes staff pay");
assert(infoOwner.fee.includes("2,500") || infoOwner.fee.includes("2500"), "owner info includes fee");

const infoClient = buildEventInfoModel({ event, staff, equipment, audience: COPY_CLIENT });
const needles = clientCopyLeakNeedles({ event, staff, equipment });
const infoSafe = assertClientCopySafe(infoClient, needles);
assert(infoSafe.ok, `client info leaked: ${infoSafe.leaks.join(", ")}`);
assert(!JSON.stringify(infoClient).includes("hidden-guest@example.com"), "client info omits hidden contact email");
assert(infoClient.staff[0].name === "Sam Crew", "client info can still name crew");
assert(infoClient.staff[0].rate === "", "client info omits staff pay");
assert(infoClient.venueContact === "Pat Venue", "client info keeps venue contact");

const timelineClient = buildTimelineModel({ event, timelines, audience: COPY_CLIENT });
assert(timelineClient.items[0].title === "First Dance", "timeline keeps moment order/title");
assert(timelineClient.items[0].songs.some((s) => /At Last/.test(s)), "timeline includes music cues");
assert(!JSON.stringify(timelineClient).includes("50"), "client timeline omits staff pay");

const musicClient = buildMusicModel({
  event,
  timelines,
  requests: [{ eventId: 12, type: "must_play", song: "September" }],
  questionnaireInstances: [{
    eventId: 12,
    status: "Completed",
    questions: [{ id: 8, q: "First dance song", section: "Music" }],
    answers: { 8: "At Last questionnaire" },
  }],
  audience: COPY_CLIENT,
});
assert(musicClient.mustPlay.includes("September"), "music gathers must-play");
assert(musicClient.doNotPlay.includes("Chicken Dance"), "music gathers do-not-play");
assert(musicClient.firstDance === "At Last", "music includes first dance");
assert(musicClient.questionnaire.some((row) => /At Last questionnaire/.test(row.value)), "music gathers questionnaire answers");
assert(!JSON.stringify(musicClient).includes("INTERNAL_MUSIC_NOTE"), "client music omits internal notes");

const signedModels = buildContractModels({ event, contracts, audience: COPY_CLIENT });
const signed = signedModels.find((c) => c.id === "c-signed");
assert(signed.filledBody === "ORIGINAL SIGNED TERMS", "signed contract PDF uses snapshot text");
assert(signed.watermark === "", "signed contract is not marked draft");
const sent = signedModels.find((c) => c.id === "c-sent");
assert(sent.watermark === "DRAFT / UNSIGNED", "unsigned sent contract is marked draft");
assert(!signedModels.some((c) => c.id === "c-draft"), "unsent draft stays off client contract list");

const packetClient = buildPacketModels({
  event, staff, equipment, timelines, contracts, audience: COPY_CLIENT,
});
const packetSafe = assertClientCopySafe(
  { info: packetClient.info, timeline: packetClient.timeline, music: packetClient.music },
  needles,
);
assert(packetSafe.ok, `client packet leaked: ${packetSafe.leaks.join(", ")}`);

console.log("eventPdfData.test.js passed");
