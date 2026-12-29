/**
 * Daily Cue sweep: generate suggestions, store the morning brief,
 * email the owner, and send owner-facing gig/meeting reminders.
 * Folded into the existing /api/meetings cron. Never emails clients.
 */

const { isOwnerUser, isPartnerUser } = require("./partnerAccess");
const {
  loadUserBlobs,
  blobsToContext,
  generateAndStore,
  saveDailyBrief,
  listSuggestionRows,
  sendResend,
  ownerInboxEmail,
  wrapOwnerEmailHtml,
  sanitizeFromName,
} = require("./cueInbox");
const { ymdInZone } = require("./cueSuggestions");

async function isOwnerAccount(supabase, userId) {
  try {
    const { data, error } = await supabase.auth.admin.getUserById(userId);
    if (error || !data?.user) return false;
    if (isPartnerUser(data.user)) return false;
    if (isOwnerUser(data.user)) return true;
    return String(data.user.email || "").toLowerCase() === "djrayevents@gmail.com";
  } catch {
    return false;
  }
}

async function ownerUserIds(supabase) {
  const { data, error } = await supabase.from("user_data").select("user_id").eq("key", "djProfile");
  if (error) throw new Error(error.message);
  const ids = [...new Set((data || []).map((r) => r.user_id).filter(Boolean))];
  const owners = [];
  for (const id of ids) {
    if (await isOwnerAccount(supabase, id)) owners.push(id);
  }
  return owners;
}

async function runCueDaily({ supabase }) {
  const owners = await ownerUserIds(supabase);
  const results = [];

  for (const userId of owners) {
    const blobs = await loadUserBlobs(supabase, userId);
    const ctx = blobsToContext(blobs);
    await generateAndStore({ supabase, userId, blobs, personalize: true });
    const rows = await listSuggestionRows(supabase, userId);
    const pending = rows.filter((r) => r.status === "pending" && r.kind !== "daily_brief");
    const brief = await saveDailyBrief({ supabase, userId, blobs, suggestions: pending });

    const { data: authData } = await supabase.auth.admin.getUserById(userId);
    const user = authData?.user || { id: userId };
    const to = await ownerInboxEmail(supabase, user, ctx.profile);
    const fromName = sanitizeFromName(ctx.profile.businessName || ctx.profile.djName || "CuePoint");
    const replyTo = ctx.profile.email || to || "support@cuepointplanning.com";

    let briefEmailed = false;
    if (ctx.settings.dailyBrief && brief && to) {
      const today = brief.date;
      const already = rows.find(
        (r) => r.kind === "daily_brief" && r.dedupe_key === `daily_brief:${today}` && r.payload?.emailedAt
      );
      if (!already) {
        const sent = await sendResend({
          fromName,
          replyTo,
          to,
          subject: brief.subject,
          html: wrapOwnerEmailHtml({ title: "Morning brief", bodyText: brief.text }),
          text: brief.text,
        });
        briefEmailed = !!sent.ok;
        if (sent.ok) {
          await supabase
            .from("cue_suggestions")
            .update({
              payload: { ...brief, emailedAt: new Date().toISOString() },
              updated_at: new Date().toISOString(),
            })
            .eq("user_id", userId)
            .eq("dedupe_key", `daily_brief:${today}`);
        }
      }
    }

    let reminderEmailed = 0;
    const reminderKinds = new Set(["gig_reminder", "meeting_reminder", "rental_reminder"]);
    const reminderOn =
      ctx.settings.gigReminder || ctx.settings.meetingReminder || ctx.settings.rentalReminder;
    if (reminderOn && to) {
      const today = ymdInZone(new Date(), ctx.timeZone);
      const due = pending.filter((r) => reminderKinds.has(r.kind) && r.payload?.date === today);
      const unsent = due.filter((r) => !r.payload?.ownerEmailedAt);
      if (unsent.length) {
        const text = [
          "Cue reminder for today:",
          "",
          ...unsent.map((r) => `• ${r.title}`),
          "",
          "Open CuePoint → Cue to review. These reminders stay in the app until you approve or dismiss them.",
        ].join("\n");
        const sent = await sendResend({
          fromName,
          replyTo,
          to,
          subject: `Cue reminders · ${today}`,
          html: wrapOwnerEmailHtml({ title: "Today's reminders", bodyText: text }),
          text,
        });
        if (sent.ok) {
          reminderEmailed = unsent.length;
          for (const row of unsent) {
            await supabase
              .from("cue_suggestions")
              .update({
                payload: { ...(row.payload || {}), ownerEmailedAt: new Date().toISOString() },
                updated_at: new Date().toISOString(),
              })
              .eq("id", row.id)
              .eq("user_id", userId);
          }
        }
      }
    }

    results.push({
      userId,
      pending: pending.length,
      briefEmailed,
      reminderEmailed,
    });
  }

  return { owners: owners.length, results };
}

module.exports = { runCueDaily, ownerUserIds };
