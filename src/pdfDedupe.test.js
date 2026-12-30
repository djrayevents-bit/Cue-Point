import { dedupePacketModels } from "./pdfDedupe.js";

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const packet = dedupePacketModels({
  info: { notes: "Same note" },
  timeline: { items: [{ title: "Grand entrance", songs: ["Crazy in Love"] }, { title: "Dinner", songs: ["At Last"] }] },
  music: {
    openingAnnouncement: "Crazy in Love",
    firstDance: "At Last",
    mustPlay: ["September"],
    notes: "Same note",
    questionnaire: [
      { label: "First dance song", value: "At Last" },
      { label: "Must play", value: "September" },
      { label: "Genre", value: "Pop" },
    ],
  },
});

assert(packet.timeline.items[0].songs.length === 0, "entrance song stays in music, not timeline");
assert(packet.timeline.items[1].songs.length === 0, "first dance song is not repeated on the timeline");
assert(packet.music.questionnaire.length === 1 && packet.music.questionnaire[0].value === "Pop", "questionnaire answers already in music are dropped");
assert(packet.music.notes === "", "duplicate notes are kept once");

console.log("pdfDedupe.test.js: all passed");
