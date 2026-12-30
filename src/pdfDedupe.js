/** Keep each packet detail in one section. */

function norm(value) {
  return String(value || "").trim().toLowerCase();
}

export function dedupePacketModels(packet) {
  if (!packet || typeof packet !== "object") return packet;
  const music = { ...(packet.music || {}) };
  const timeline = { ...(packet.timeline || {}), items: [...(packet.timeline?.items || [])] };
  const info = { ...(packet.info || {}) };

  const musicSongs = new Set(
    [music.firstDance, music.lastDance, music.openingAnnouncement, ...(music.mustPlay || [])]
      .map(norm)
      .filter(Boolean),
  );

  timeline.items = timeline.items.map((item) => {
    const songs = (item.songs || []).filter((song) => !musicSongs.has(norm(song)));
    return { ...item, songs };
  });

  const seenQ = new Set();
  music.questionnaire = (music.questionnaire || []).filter((row) => {
    const value = norm(row.value);
    if (!value) return false;
    if (musicSongs.has(value)) return false;
    const key = `${norm(row.label)}:${value}`;
    if (seenQ.has(key)) return false;
    seenQ.add(key);
    return true;
  });

  if (info.notes && music.notes && norm(info.notes) === norm(music.notes)) {
    music.notes = "";
  }

  return { ...packet, info, timeline, music };
}

export function dedupeMusicAgainstTimeline(music, timelineItems = []) {
  const timelineSongs = new Set();
  for (const item of timelineItems || []) {
    for (const song of item.songs || []) timelineSongs.add(norm(song));
    if (item.song) timelineSongs.add(norm(item.song));
  }
  const questionnaire = (music?.questionnaire || []).filter((row) => !timelineSongs.has(norm(row.value)));
  return { ...music, questionnaire };
}
