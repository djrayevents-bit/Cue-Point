const { createClient } = require("@supabase/supabase-js");
const { resolvePortalAccess } = require("./_lib/portalTokens");
const { isRateLimited, clientIp } = require("./_lib/rateLimit");
const { applyCors } = require("./_lib/cors");
const { brandingProfileForRecord } = require("./_lib/businesses");
const {
  publicPortalEvent,
  publicPortalContract,
  publicPortalInvoice,
  publicPortalTimeline,
  publicPortalRequest,
  publicQuestionnaireTemplate,
  publicQuestionnaireInstance,
} = require("./_lib/publicProfile");
const {
  sanitizeSignatureData,
  serverSignedAt,
  requestUserAgent,
  validateClientTypedSign,
  applyClientSignature,
  insertContractSignature,
} = require("./_lib/signature");
const { canShowContractOnPortal } = require("./_lib/contractSigning");
const { appendPortalMessage, publicPortalMessage, publicPortalMessages } = require("./_lib/portalMessages");
const { handleCrewPortal, isCrewPortalRequest } = require("./_lib/crewPortal");
const { recordPortalPlanningChanges } = require("./_lib/planningChanges");

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// Clients may only write these keys. contracts/events/invoices removed:
// a portal visitor must never rewrite contracts, the event, or billing.
const ALLOWED_WRITE_KEYS = ["requests", "questionnaireInstances"];

/** Legacy name+client matching removed — IDs only (prevents sibling-event document bleed). */
const recordLinksToEvent = (rec, id) => {
  if (rec?.eventId != null && rec.eventId !== "") return String(rec.eventId) === id;
  if (rec?.linkedEventId != null && rec.linkedEventId !== "") return String(rec.linkedEventId) === id;
  return false;
};

const sameEvent = (rec, id) => recordLinksToEvent(rec, id);

const PUBLIC_DJ_PROFILE_FIELDS = [
  "brandColor",
  "businessName",
  "djName",
  "logoPhoto",
  "bgPhoto",
  "fullName",
  "city",
  "market",
  "location",
  "phone",
  "email",
  "website",
  "venmo",
  "address",
  "paymentTerms",
];

function publicDjProfile(profile) {
  if (!profile || typeof profile !== "object") return {};
  const out = {};
  for (const key of PUBLIC_DJ_PROFILE_FIELDS) {
    if (profile[key] != null && profile[key] !== "") out[key] = profile[key];
  }
  return out;
}

module.exports = async function handler(req, res) {
  applyCors(req, res, { methods: "POST, OPTIONS", headers: "Content-Type" });
  if (req.method === "OPTIONS") return res.status(200).end();
  // POST body required for token (avoids query/Referer leakage).
  if (req.method === "GET") {
    return res.status(405).json({ error: "Use POST with token in body" });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (isCrewPortalRequest(req)) {
    return handleCrewPortal(req, res, supabase);
  }

  const eventId = req.body?.eventId;
  const token = req.body?.token;
  if (!eventId || !token) return res.status(400).json({ error: "Missing params" });
  const id = String(eventId);

  const ip = clientIp(req);
  if (await isRateLimited(`portal-data:${ip}:${id}`, { limit: 60, windowMs: 60 * 1000 })) {
    return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  }

  // 1. Resolve token -> djUserId (O(1) index; expiry/revoke aware; legacy scan + backfill)
  let access;
  try {
    access = await resolvePortalAccess(supabase, eventId, token);
  } catch (e) {
    console.error("Portal token resolve error:", e);
    return res.status(500).json({ error: "DB error" });
  }
  if (!access?.djUserId) return res.status(401).json({ error: "Invalid token" });
  const djUserId = access.djUserId;

  // 2. Load ONLY this DJ's rows.
  const readKeys = ["djProfile","events","contracts","invoices","requests",
                    "timelines","djTimelines","questionnaireInstances","customQuestionnaires","portalSettings",
                    "pricingPackages","pricingAddOns","businesses"];
  const { data: rows, error } = await supabase
    .from("user_data").select("key, value").eq("user_id", djUserId).in("key", readKeys);
  if (error) return res.status(500).json({ error: "DB error" });

  const blob = {};
  for (const r of (rows || [])) blob[r.key] = r.value;

  /** Public package/add-on fields for Documents — no internal catalog noise. */
  const publicPackages = (Array.isArray(blob.pricingPackages) ? blob.pricingPackages : []).map((p) => ({
    id: p?.id,
    name: p?.name || "",
    price: Number(p?.price) || 0,
    duration: p?.duration || "",
    includes: Array.isArray(p?.includes) ? p.includes : (Array.isArray(p?.features) ? p.features : []),
    includedAddOnIds: Array.isArray(p?.includedAddOnIds) ? p.includedAddOnIds : [],
  }));
  const publicAddOns = (Array.isArray(blob.pricingAddOns) ? blob.pricingAddOns : []).map((a) => ({
    id: a?.id,
    name: a?.name || "",
    price: Number(a?.price) || 0,
  })).filter((a) => a.id != null && a.name);

  const buildPortalLoadPayload = () => {
    const thisEvent = (blob.events || []).find(e => String(e.id) === id) || null;
    const arr = (x) => Array.isArray(x) ? x : [];
    const tl  = blob.djTimelines || blob.timelines || {};
    const contracts = arr(blob.contracts).filter(c => recordLinksToEvent(c, id) && canShowContractOnPortal(c)).map(publicPortalContract).filter(Boolean);
    const invoices = arr(blob.invoices).filter(i => recordLinksToEvent(i, id)).map(publicPortalInvoice).filter(Boolean);
    const questionnaireInstances = arr(blob.questionnaireInstances).filter(q =>
      recordLinksToEvent(q, id)
      && !(q?.kind === "rental" || (q?.rentalId != null && q.rentalId !== ""))
    );
    return {
      // Do not expose internal djUserId to portal clients.
      djProfile: publicDjProfile(brandingProfileForRecord(blob.djProfile, blob.businesses, thisEvent, { events: blob.events })),
      customQuestionnaires: arr(blob.customQuestionnaires).map(publicQuestionnaireTemplate).filter(Boolean),
      events: thisEvent ? [publicPortalEvent(thisEvent)] : [],
      contracts,
      invoices,
      requests: arr(blob.requests).filter(r => sameEvent(r, id)).map(publicPortalRequest).filter(Boolean),
      questionnaireInstances: questionnaireInstances.map(publicQuestionnaireInstance).filter(Boolean),
      djTimelines: { [id]: publicPortalTimeline(tl[id] || tl[Number(id)] || []) },
      messages: publicPortalMessages(thisEvent?.portalMessages),
      pricingPackages: publicPackages,
      pricingAddOns: publicAddOns,
      portalSettings: {
        allowPayments: false,
        allowContract: blob.portalSettings?.allowContract !== false,
        allowQuestionnaire: blob.portalSettings?.allowQuestionnaire !== false,
        allowMusicRequests: blob.portalSettings?.allowMusicRequests !== false,
        allowMustDoNotPlay: blob.portalSettings?.allowMustDoNotPlay !== false,
        allowTimeline: blob.portalSettings?.allowTimeline !== false,
        welcomeMsg: typeof blob.portalSettings?.welcomeMsg === "string" ? blob.portalSettings.welcomeMsg : "",
      },
    };
  };

  // POST body required for token (avoids query/Referer leakage).
  if (req.method === "GET") {
    return res.status(405).json({ error: "Use POST with token in body" });
  }

  if (req.method === "POST") {
    const { action } = req.body || {};

    if (!action || action === "load") {
      return res.status(200).json(buildPortalLoadPayload());
    }

    if (action === "patchEventMusic") {
      const music = req.body?.music;
      if (!music || typeof music !== "object") {
        return res.status(400).json({ error: "Missing music patch" });
      }
      const events = Array.isArray(blob.events) ? blob.events : [];
      const idx = events.findIndex((e) => String(e.id) === id);
      if (idx < 0) return res.status(404).json({ error: "Event not found" });

      const current = events[idx];
      const patch = {};
      if (music.genres != null) patch.genres = music.genres;
      if (music.clientGenres != null) patch.clientGenres = music.clientGenres;
      if (music.playlistUrl != null) patch.playlistUrl = music.playlistUrl;
      if (music.doNotPlay != null) patch.doNotPlay = music.doNotPlay;
      if (music.mustPlay != null) patch.mustPlay = music.mustPlay;
      if (music.templateId != null) patch.templateId = music.templateId;
      if (music.genreLevels != null) patch.genreLevels = music.genreLevels;
      if (music.songNotes != null) patch.songNotes = music.songNotes;
      if (music.songFlags != null) patch.songFlags = music.songFlags;
      if (music.changeRequests != null) patch.changeRequests = music.changeRequests;
      if (music.mustPlayOrder != null) patch.mustPlay = music.mustPlayOrder;
      if (music.doNotPlayOrder != null) patch.doNotPlay = music.doNotPlayOrder;

      const mergedMusic = { ...(current.music || {}), ...patch };
      const updatedEvents = events.map((e, i) =>
        i === idx
          ? {
              ...e,
              music: mergedMusic,
              ...(patch.doNotPlay != null ? { doNotPlay: patch.doNotPlay } : {}),
            }
          : e
      );

      const { error: writeErr } = await supabase.from("user_data").upsert(
        { user_id: djUserId, key: "events", value: updatedEvents, updated_at: new Date().toISOString() },
        { onConflict: "user_id,key" }
      );
      if (writeErr) return res.status(500).json({ error: "Could not save" });
      await recordPortalPlanningChanges(supabase, {
        userId: djUserId,
        eventId: id,
        section: "music",
        before: current.music || {},
        after: mergedMusic,
      });

      return res.status(200).json({ ok: true, music: mergedMusic });
    }

    if (action === "savePortalHeroPhoto") {
      const photo = typeof req.body?.photo === "string" ? req.body.photo : "";
      const clear = req.body?.clear === true;
      if (!clear) {
        const match = photo.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
        if (!match) return res.status(400).json({ error: "Use a JPG, PNG, or WEBP photo." });
        const bytes = Math.floor((match[2].length * 3) / 4);
        if (bytes > 900000) return res.status(400).json({ error: "Photo must be under 900 KB." });
      }
      const events = Array.isArray(blob.events) ? blob.events : [];
      const idx = events.findIndex((e) => String(e.id) === id);
      if (idx < 0) return res.status(404).json({ error: "Event not found" });
      const updatedEvents = events.map((e, i) => (i === idx ? { ...e, portalHeroPhoto: clear ? "" : photo } : e));
      const { error: writeErr } = await supabase.from("user_data").upsert(
        { user_id: djUserId, key: "events", value: updatedEvents, updated_at: new Date().toISOString() },
        { onConflict: "user_id,key" }
      );
      if (writeErr) return res.status(500).json({ error: "Could not save" });
      return res.status(200).json({ ok: true, portalHeroPhoto: clear ? "" : photo });
    }

    if (action === "patchRunSheetSong") {
      const momentId = req.body?.momentId;
      const op = String(req.body?.op || "add");
      const rawSong = req.body?.song;
      const songId = req.body?.songId;
      if (momentId == null || momentId === "") {
        return res.status(400).json({ error: "Missing momentId" });
      }

      const normalizeSong = (song) => {
        if (!song || typeof song !== "object") return null;
        const title = String(song.title || song.song || "").trim();
        if (!title) return null;
        return {
          id: song.id || `song_${Date.now()}`,
          title,
          artist: String(song.artist || "").trim(),
          albumArt: song.albumArt || "",
          link: song.link || song.spotifyUrl || "",
          previewUrl: song.previewUrl || "",
          durationMs: song.durationMs || song.duration || "",
          addedBy: "client",
        };
      };
      const itemMode = (item) => {
        if (item?.musicMode === "playlist" || item?.musicMode === "special" || item?.musicMode === "none") return item.musicMode;
        if (item?.songData?.title) return "special";
        if ((item?.playlistSongs || []).length) return "playlist";
        return "none";
      };
      const sectionsFromItems = (items) => (items || []).flatMap((m) => {
        const mode = itemMode(m);
        if (mode === "none") return [];
        const secId = m.linkedSectionId || `sec_rs_${m.id}`;
        const name = m.event || m.label || "Moment";
        if (mode === "special") {
          return [{
            id: secId, name, type: "special", song: m.songData || null,
            startTime: m.time || "", endTime: "", linkedMomentId: m.id, sourceLimit: 1,
          }];
        }
        return [{
          id: secId, name, type: "playlist", songs: m.playlistSongs || [],
          startTime: m.time || "", linkedMomentId: m.id, songLimit: m.songLimit ?? null,
        }];
      });

      const tlBlob = (blob.djTimelines && typeof blob.djTimelines === "object")
        ? blob.djTimelines
        : ((blob.timelines && typeof blob.timelines === "object") ? blob.timelines : {});
      const items = Array.isArray(tlBlob[id]) ? tlBlob[id] : (Array.isArray(tlBlob[Number(id)]) ? tlBlob[Number(id)] : []);
      const idx = items.findIndex((m) => String(m.id) === String(momentId));
      if (idx < 0) return res.status(404).json({ error: "Run sheet moment not found" });

      const current = items[idx];
      const mode = itemMode(current);
      let nextItem = current;
      if (mode === "special") {
        if (op === "remove") {
          nextItem = { ...current, musicMode: "none", songData: null, linkedSectionId: null };
        } else {
          const song = normalizeSong(rawSong);
          if (!song) return res.status(400).json({ error: "Missing song" });
          nextItem = { ...current, musicMode: "special", songData: song, playlistSongs: [] };
        }
      } else if (op === "reorder") {
        const order = Array.isArray(req.body?.songIds) ? req.body.songIds.map(String) : [];
        const currentSongs = current.playlistSongs || [];
        const byId = new Map(currentSongs.map((sg) => [String(sg.id), sg]));
        const nextSongs = [];
        for (const songKey of order) {
          if (byId.has(songKey)) {
            nextSongs.push(byId.get(songKey));
            byId.delete(songKey);
          }
        }
        for (const leftover of byId.values()) nextSongs.push(leftover);
        nextItem = { ...current, playlistSongs: nextSongs, musicMode: nextSongs.length ? "playlist" : current.musicMode };
      } else if (op === "remove") {
        const nextSongs = (current.playlistSongs || []).filter((sg) => String(sg.id) !== String(songId));
        nextItem = {
          ...current,
          musicMode: nextSongs.length ? "playlist" : "none",
          playlistSongs: nextSongs,
          linkedSectionId: nextSongs.length ? (current.linkedSectionId || `sec_rs_${current.id}`) : null,
        };
      } else {
        const song = normalizeSong(rawSong);
        if (!song) return res.status(400).json({ error: "Missing song" });
        const limit = current.songLimit != null && current.songLimit !== "" ? Number(current.songLimit) : null;
        if (Number.isFinite(limit) && limit > 0 && (current.playlistSongs || []).length >= limit) {
          return res.status(400).json({ error: `This section is limited to ${limit} song${limit === 1 ? "" : "s"}` });
        }
        nextItem = {
          ...current,
          musicMode: "playlist",
          playlistSongs: [...(current.playlistSongs || []), song],
          linkedSectionId: current.linkedSectionId || `sec_rs_${current.id}`,
        };
      }

      const nextItems = items.map((m, i) => (i === idx ? nextItem : m));
      const nextTimelines = { ...tlBlob, [id]: nextItems };

      const { error: tlErr } = await supabase.from("user_data").upsert(
        { user_id: djUserId, key: "djTimelines", value: nextTimelines, updated_at: new Date().toISOString() },
        { onConflict: "user_id,key" }
      );
      if (tlErr) return res.status(500).json({ error: "Could not save" });

      const events = Array.isArray(blob.events) ? blob.events : [];
      const evIdx = events.findIndex((e) => String(e.id) === id);
      let mergedMusic = null;
      if (evIdx >= 0) {
        const currentEv = events[evIdx];
        mergedMusic = { ...(currentEv.music || {}), sections: sectionsFromItems(nextItems) };
        const updatedEvents = events.map((e, i) => (i === evIdx ? { ...e, music: mergedMusic } : e));
        const { error: evErr } = await supabase.from("user_data").upsert(
          { user_id: djUserId, key: "events", value: updatedEvents, updated_at: new Date().toISOString() },
          { onConflict: "user_id,key" }
        );
        if (evErr) return res.status(500).json({ error: "Could not save" });
      }
      await recordPortalPlanningChanges(supabase, {
        userId: djUserId,
        eventId: id,
        section: "timeline",
        before: items,
        after: nextItems,
      });

      return res.status(200).json({ ok: true, items: nextItems, music: mergedMusic, moment: nextItem });
    }

    if (action === "addTimelineComment") {
      const momentId = req.body?.momentId;
      const text = String(req.body?.text || "").trim().slice(0, 500);
      if (momentId == null || momentId === "" || !text) {
        return res.status(400).json({ error: "Missing momentId or text" });
      }
      const tlBlob = (blob.djTimelines && typeof blob.djTimelines === "object")
        ? blob.djTimelines
        : ((blob.timelines && typeof blob.timelines === "object") ? blob.timelines : {});
      const items = Array.isArray(tlBlob[id]) ? tlBlob[id] : (Array.isArray(tlBlob[Number(id)]) ? tlBlob[Number(id)] : []);
      const idx = items.findIndex((m) => String(m.id) === String(momentId));
      if (idx < 0) return res.status(404).json({ error: "Run sheet moment not found" });
      const current = items[idx];
      const comment = {
        id: `cc_${Date.now()}`,
        text,
        at: new Date().toISOString(),
        from: "client",
      };
      const nextItem = {
        ...current,
        clientComments: [...(Array.isArray(current.clientComments) ? current.clientComments : []), comment],
      };
      const nextItems = items.map((m, i) => (i === idx ? nextItem : m));
      const nextTimelines = { ...tlBlob, [id]: nextItems };
      const { error: tlErr } = await supabase.from("user_data").upsert(
        { user_id: djUserId, key: "djTimelines", value: nextTimelines, updated_at: new Date().toISOString() },
        { onConflict: "user_id,key" }
      );
      if (tlErr) return res.status(500).json({ error: "Could not save" });
      return res.status(200).json({ ok: true, items: nextItems, moment: nextItem, comment });
    }

    if (action === "ackTimelineResolutions") {
      const commentIds = new Set((Array.isArray(req.body?.commentIds) ? req.body.commentIds : []).map(String).filter(Boolean));
      if (!commentIds.size) return res.status(400).json({ error: "Missing commentIds" });
      const tlBlob = (blob.djTimelines && typeof blob.djTimelines === "object")
        ? blob.djTimelines
        : ((blob.timelines && typeof blob.timelines === "object") ? blob.timelines : {});
      const items = Array.isArray(tlBlob[id]) ? tlBlob[id] : (Array.isArray(tlBlob[Number(id)]) ? tlBlob[Number(id)] : []);
      const seenAt = new Date().toISOString();
      let changed = false;
      const nextItems = items.map((m) => {
        const comments = Array.isArray(m.clientComments) ? m.clientComments : [];
        if (!comments.length) return m;
        let localChange = false;
        const nextComments = comments.map((c) => {
          const cid = String(c.id || `${m.id}_${c.at}`);
          if (!commentIds.has(cid) || c.seenByClientAt) return c;
          localChange = true;
          return { ...c, seenByClientAt: seenAt };
        });
        if (!localChange) return m;
        changed = true;
        return { ...m, clientComments: nextComments };
      });
      if (!changed) return res.status(200).json({ ok: true, items, unchanged: true });
      const nextTimelines = { ...tlBlob, [id]: nextItems };
      const { error: tlErr } = await supabase.from("user_data").upsert(
        { user_id: djUserId, key: "djTimelines", value: nextTimelines, updated_at: new Date().toISOString() },
        { onConflict: "user_id,key" }
      );
      if (tlErr) return res.status(500).json({ error: "Could not save" });
      return res.status(200).json({ ok: true, items: nextItems });
    }

    if (action === "sendPortalMessage") {
      if (await isRateLimited(`portal-msg:${ip}:${id}`, { limit: 8, windowMs: 60 * 1000 })) {
        return res.status(429).json({ error: "Too many messages. Please wait a moment." });
      }
      const events = Array.isArray(blob.events) ? blob.events : [];
      const idx = events.findIndex((e) => String(e.id) === id);
      if (idx < 0) return res.status(404).json({ error: "Event not found" });
      const appended = appendPortalMessage(events[idx].portalMessages, {
        sender: "client",
        text: req.body?.text,
      });
      if (!appended.ok) return res.status(400).json({ error: appended.error });
      const updatedEvents = events.map((e, i) => (
        i === idx ? { ...e, portalMessages: appended.messages } : e
      ));
      const { error: writeErr } = await supabase.from("user_data").upsert(
        { user_id: djUserId, key: "events", value: updatedEvents, updated_at: new Date().toISOString() },
        { onConflict: "user_id,key" }
      );
      if (writeErr) return res.status(500).json({ error: "Could not save" });
      return res.status(200).json({
        ok: true,
        message: publicPortalMessage(appended.message),
        messages: publicPortalMessages(appended.messages),
      });
    }

    if (action === "signContract") {
      const contractId = req.body?.contractId;
      const signatureCheck = sanitizeSignatureData(req.body?.signatureData);
      if (!signatureCheck.ok) {
        return res.status(400).json({ error: signatureCheck.error });
      }
      const signatureData = signatureCheck.value;
      const signedAt = serverSignedAt();

      if (!contractId) {
        return res.status(400).json({ error: "Missing contractId or signerName" });
      }

      const existing = Array.isArray(blob.contracts) ? blob.contracts : [];

      const idx = existing.findIndex(c => String(c?.id) === String(contractId));
      if (idx < 0) {
        return res.status(404).json({ error: "Contract not found" });
      }

      const current = existing[idx];
      if (!recordLinksToEvent(current, id)) {
        return res.status(403).json({ error: "Contract does not belong to this event" });
      }

      if (current.status === "Signed" && current.signedBy) {
        return res.status(200).json({ ok: true, contract: publicPortalContract(current), alreadySigned: true });
      }

      const typed = validateClientTypedSign(current, req.body || {});
      if (!typed.ok) {
        return res.status(400).json({ error: typed.error, mismatch: !!typed.mismatch });
      }

      const signedAtIso = new Date().toISOString();
      const updated = applyClientSignature(current, {
        signerName: typed.typedName,
        signatureData,
        signedAt,
        audit: {
          ip,
          userAgent: requestUserAgent(req),
          signedAt: signedAtIso,
          nameMismatchConfirmed: !!typed.mismatch,
        },
      });
      const merged = existing.map((c, i) => (i === idx ? updated : c));

      const { error: writeErr } = await supabase.from("user_data").upsert(
        { user_id: djUserId, key: "contracts", value: merged, updated_at: new Date().toISOString() },
        { onConflict: "user_id,key" }
      );
      if (writeErr) return res.status(500).json({ error: "Could not save" });

      await insertContractSignature(supabase, {
        user_id: djUserId,
        contract_id: String(contractId),
        signer_role: "client",
        typed_name: typed.typedName,
        signed_at: signedAtIso,
        ip,
        user_agent: requestUserAgent(req),
        consent_text_version: updated.clientSignature.consentTextVersion,
        snapshot_hash: updated.clientSignature.snapshotHash,
        event_id: id,
      });

      return res.status(200).json({ ok: true, contract: publicPortalContract(updated) });
    }

    const { key, value } = req.body;
    if (!ALLOWED_WRITE_KEYS.includes(key))
      return res.status(403).json({ error: "Write not allowed for key: " + key });

    const dbKey = key === "timelines" ? "djTimelines" : key;
    const { data: cur, error: curErr } = await supabase
      .from("user_data").select("value").eq("user_id", djUserId).eq("key", dbKey).maybeSingle();
    if (curErr) return res.status(500).json({ error: "DB error" });

    let merged;
    if (key === "timelines") {
      const existing = (cur?.value && typeof cur.value === "object") ? cur.value : {};
      const incoming = (value && typeof value === "object") ? (value[id] ?? value) : [];
      merged = { ...existing, [id]: incoming };
    } else {
      const existing = Array.isArray(cur?.value) ? cur.value : [];
      const isRentalQ = (r) => !!(r && (r.kind === "rental" || (r.rentalId != null && r.rentalId !== "")));
      const answerCount = (answers) => Object.entries(answers && typeof answers === "object" ? answers : {})
        .filter(([key, value]) => !String(key).startsWith("__") && String(value?.answer ?? value ?? "").trim()).length;
      // Keep rental questionnaire instances untouched when event portal writes.
      const others = existing.filter(r => isRentalQ(r) || !sameEvent(r, id));
      const previous = existing.filter(r => !isRentalQ(r) && sameEvent(r, id));
      const incoming = (Array.isArray(value) ? value : [])
        .filter(r => !isRentalQ(r) && (sameEvent(r, id) || r?.eventId == null))
        .map(r => ({ ...r, eventId: r?.eventId ?? eventId }));
      const byId = new Map(previous.map((row) => [String(row.id), row]));
      for (const row of incoming) {
        const prev = byId.get(String(row.id));
        if (!prev) {
          byId.set(String(row.id), row);
          continue;
        }
        const prevAnswers = prev.answers && typeof prev.answers === "object" ? prev.answers : {};
        const nextAnswers = row.answers && typeof row.answers === "object" ? row.answers : {};
        const answers = answerCount(nextAnswers) >= answerCount(prevAnswers)
          ? { ...prevAnswers, ...nextAnswers }
          : { ...nextAnswers, ...prevAnswers };
        byId.set(String(row.id), { ...prev, ...row, answers, eventId: row.eventId ?? prev.eventId ?? eventId });
      }
      for (const row of previous) {
        if (!byId.has(String(row.id)) && answerCount(row.answers) > 0) byId.set(String(row.id), row);
      }
      merged = [...others, ...byId.values()];
    }

    const { error: writeErr } = await supabase.from("user_data").upsert(
      { user_id: djUserId, key: dbKey, value: merged, updated_at: new Date().toISOString() },
      { onConflict: "user_id,key" }
    );
    if (writeErr) return res.status(500).json({ error: "Could not save" });
    await recordPortalPlanningChanges(supabase, {
      userId: djUserId,
      eventId: id,
      section: key === "questionnaireInstances" ? "questionnaire" : key,
      before: key === "questionnaireInstances"
        ? (Array.isArray(cur?.value) ? cur.value.filter((r) => sameEvent(r, id)) : [])
        : (cur?.value || null),
      after: key === "questionnaireInstances"
        ? (Array.isArray(merged) ? merged.filter((r) => sameEvent(r, id)) : [])
        : merged,
    });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
