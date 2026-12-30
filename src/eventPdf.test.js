import {
  buildContractPdfBytes,
  buildEventInfoPdfBytes,
  buildEventPacketPdfBytes,
  buildMusicPdfBytes,
  buildTimelinePdfBytes,
} from "./eventPdf.js";
import { COPY_CLIENT, COPY_OWNER } from "./eventPdfData.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const event = {
  id: 12,
  name: "Garden Wedding",
  client: "Ada Client",
  date: "2026-06-01",
  startTime: "17:00",
  endTime: "22:00",
  venue: "Rose Hall",
  notes: "INTERNAL_EVENT_NOTE_DO_NOT_SHARE",
  contacts: [{ first: "Ada", last: "Client", email: "ada@example.com", phone: "4015550100" }],
  venueFull: { name: "Rose Hall", contact: "Pat Venue" },
  music: { mustPlay: "September", doNotPlay: "Chicken Dance", firstDance: "At Last", genres: ["Pop"] },
};

const profile = {
  businessName: "DJ Ray Events",
  email: "dj@example.com",
  phone: "401-555-0100",
  brandColor: "#6C4DF6",
};

const timelines = {
  12: [{ id: "m1", time: "18:00", event: "First Dance", note: "Spotlight", tag: "DJ", musicMode: "special", songData: { title: "At Last", artist: "Etta James" } }],
};

const contracts = [{
  id: "c1",
  eventId: 12,
  name: "Agreement",
  status: "Signed",
  client: "Ada Client",
  filledBody: "I. Services\nDJ services for the reception.",
  signedBy: "Ada Client",
  signed: "June 1, 2026",
  djSigned: true,
  djSignedBy: "DJ Ray",
}];

const args = { event, profile, timelines, contracts, audience: COPY_OWNER };

const info = await buildEventInfoPdfBytes(args);
assert(info && info.length > 500, "event info PDF bytes are generated");
assert(String.fromCharCode(info[0], info[1], info[2], info[3]) === "%PDF", "event info output is a PDF");

const timeline = await buildTimelinePdfBytes(args);
assert(String.fromCharCode(timeline[0], timeline[1], timeline[2], timeline[3]) === "%PDF", "timeline output is a PDF");

const contract = await buildContractPdfBytes(args);
assert(String.fromCharCode(contract[0], contract[1], contract[2], contract[3]) === "%PDF", "contract output is a PDF");

const music = await buildMusicPdfBytes({ ...args, audience: COPY_CLIENT });
assert(String.fromCharCode(music[0], music[1], music[2], music[3]) === "%PDF", "music output is a PDF");

const packet = await buildEventPacketPdfBytes(args);
assert(packet.length > info.length, "packet is larger than a single info PDF");
assert(String.fromCharCode(packet[0], packet[1], packet[2], packet[3]) === "%PDF", "packet output is a PDF");

const templated = await buildEventInfoPdfBytes({
  ...args,
  detailsTemplate: {
    id: "custom",
    name: "Music first",
    eventTypes: ["all"],
    coupleNamesLarge: true,
    sections: [
      { id: "music", label: "Music", emphasis: "large" },
      { id: "event", label: "Event", emphasis: "normal" },
      { id: "contacts", label: "Contacts", emphasis: "large" },
      { id: "venue", label: "Venue", emphasis: "normal" },
      { id: "package", label: "Package and services", emphasis: "normal" },
      { id: "timeline", label: "Timeline", emphasis: "normal" },
      { id: "notes", label: "Notes", emphasis: "normal" },
    ],
  },
});
assert(String.fromCharCode(templated[0], templated[1], templated[2], templated[3]) === "%PDF", "templated info PDF is generated");
const templatedPacket = await buildEventPacketPdfBytes({
  ...args,
  detailsTemplate: {
    id: "custom",
    sections: [
      { id: "music", label: "Music" },
      { id: "timeline", label: "Timeline" },
      { id: "event", label: "Event" },
    ],
  },
});
assert(String.fromCharCode(templatedPacket[0], templatedPacket[1], templatedPacket[2], templatedPacket[3]) === "%PDF", "templated packet PDF is generated");

console.log("eventPdf.test.js passed");
