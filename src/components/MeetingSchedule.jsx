import React, { useEffect, useMemo, useState } from "react";
import { BRAND_ACCENT, BRAND_FONT, BRAND_RADIUS, BRAND_SHADOW, LIGHT_THEME, TYPE } from "../brand";
import { formatDisplayTime, DEFAULT_TIME_FORMAT } from "../timeFormat";
import { supabase } from "../supabase";
import CuePointLogo from "./CuePointLogo";
import { FormConsent, PublicLegalFooter, SkipToMain, useDocumentTitle } from "./PublicLegal";
import {
  getBrowserTimeZone,
  groupSlotsForClient,
  sameZone,
  wallTimeToUtc,
  formatInZone,
} from "../meetingTime";
import {
  BOTH_BUSINESSES_ID,
  businessLabelForAvailability,
  isDateBlockedForBusiness,
  overrideForDate,
} from "../availability";
import { DJ_RAY_BUSINESS_ID } from "../businesses";
import {
  DEFAULT_WEEKLY_HOURS,
  DEFAULT_MEETING_SETTINGS,
  FORM_FIELD_TYPES,
  slugifyMeetingType,
  normalizeMeetingTypes,
  blankMeetingType,
  blankFormField,
  MEETING_QUESTION_PRESETS,
  isPresetQuestion,
  setPresetQuestion,
  weeklyHoursForType,
  settingsForType,
  describeWeeklyHours,
  cloneWeeklyHours,
  MEETING_LOCATIONS,
  meetingLocation,
  meetingLocationLabel,
} from "../meetingTypes";

export {
  DEFAULT_MEETING_SETTINGS,
  slugifyMeetingType,
  normalizeMeetingTypes,
  blankMeetingType,
  blankFormField,
};

const C = LIGHT_THEME;

function meetingStatusLabel(status) {
  const s = String(status || "scheduled");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const COMMON_TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Phoenix",
  "America/Anchorage",
  "Pacific/Honolulu",
  "America/Toronto",
  "America/Vancouver",
  "Europe/London",
  "UTC",
];

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const btnBase = {
  fontFamily: BRAND_FONT,
  cursor: "pointer",
  borderRadius: BRAND_RADIUS.pill,
  fontWeight: 700,
  fontSize: 13,
  padding: "9px 16px",
  border: "none",
};

const Btn = ({ children, onClick, variant = "primary", size = "md", disabled, style }) => {
  const sizes = { sm: { padding: "6px 12px", fontSize: 12 }, md: {}, lg: { padding: "12px 20px", fontSize: 14 } };
  const variants = {
    primary: { background: C.accent, color: "#fff", boxShadow: BRAND_SHADOW.glow },
    ghost: { background: C.surfaceAlt, color: C.text, border: `1px solid ${C.border}` },
    danger: { background: C.surfaceAlt, color: C.red, border: `1px solid ${C.red}40` },
  };
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{
        ...btnBase,
        ...sizes[size],
        ...variants[variant],
        opacity: disabled ? 0.45 : 1,
        cursor: disabled ? "not-allowed" : "pointer",
        ...style,
      }}
    >
      {children}
    </button>
  );
};

const Card = ({ children, style }) => (
  <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: BRAND_RADIUS.card, padding: 20, boxShadow: BRAND_SHADOW.quiet, ...style }}>
    {children}
  </div>
);

const Toast = ({ message, onClose }) => {
  useEffect(() => {
    const t = setTimeout(onClose, 2400);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div style={{ position: "fixed", bottom: 28, left: "50%", transform: "translateX(-50%)", zIndex: 2000, background: C.text, color: "#fff", padding: "12px 18px", borderRadius: 12, fontSize: 13, fontWeight: 600, boxShadow: "0 8px 28px rgba(0,0,0,0.2)" }}>
      {message}
    </div>
  );
};

const addMinutes = (timeHHMM, mins) => {
  const [h, m] = timeHHMM.split(":").map(Number);
  const total = h * 60 + m + mins;
  const nh = Math.floor(total / 60) % 24;
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
};

const timeToMins = (t) => {
  const [h, m] = (t || "00:00").split(":").map(Number);
  return h * 60 + m;
};

const dateStr = (d) => {
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return `${y}-${mo}-${da}`;
};

const isBlockedDate = (blockedDates, ds, businessId = DJ_RAY_BUSINESS_ID) =>
  isDateBlockedForBusiness(blockedDates, ds, businessId);

const getDateOverride = (settings, ds, businessId = DJ_RAY_BUSINESS_ID) =>
  overrideForDate(settings?.dateOverrides, ds, businessId);

/** Resolve bookable windows for a date (weekly hours + date overrides). */
const getWindowsForDate = (settings, ds) => {
  const override = getDateOverride(settings, ds, settings?.availabilityBusinessId || DJ_RAY_BUSINESS_ID);
  if (override) {
    if (override.type === "unavailable") return [];
    if (override.type === "custom") return Array.isArray(override.hours) ? override.hours : [];
  }
  const d = new Date(ds + "T12:00:00");
  const day = d.getDay();
  const weekly = settings.weeklyHours || DEFAULT_WEEKLY_HOURS;
  return weekly[day] || weekly[String(day)] || [];
};

const slotsForDate = (date, settings, busyMeetings = [], bookedEventDates = [], durationOverride) => {
  const ds = typeof date === "string" ? date : dateStr(date);
  if ((bookedEventDates || []).includes(ds)) return [];

  const windows = getWindowsForDate(settings, ds);
  const duration = Number(durationOverride) || Number(settings.durationMins) || 30;
  const buffer = Number(settings.bufferMins) || 0;
  if (!windows.length) return [];

  const slots = [];
  for (const win of windows) {
    if (!win?.start || !win?.end) continue;
    let cursor = win.start;
    while (timeToMins(cursor) + duration <= timeToMins(win.end)) {
      const end = addMinutes(cursor, duration);
      const overlaps = (busyMeetings || []).some(
        (m) => m.date === ds && m.status !== "cancelled" && m.startTime < end && m.endTime > cursor
      );
      if (!overlaps) slots.push({ startTime: cursor, endTime: end });
      cursor = addMinutes(end, buffer);
    }
  }
  return slots;
};

const formatOverrideLabel = (ds) => {
  try {
    return new Date(ds + "T12:00:00").toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return ds;
  }
};

const googleCalendarUrlForMeeting = (meeting, djName) => {
  if (meeting.googleCalendarUrl) return meeting.googleCalendarUrl;
  const startStamp = `${meeting.date.replace(/-/g, "")}T${meeting.startTime.replace(":", "")}00`;
  const endStamp = `${meeting.date.replace(/-/g, "")}T${meeting.endTime.replace(":", "")}00`;
  const details = [
    `Scheduled via CuePoint Planning with ${djName}.`,
    meeting.notes ? `Notes: ${meeting.notes}` : "",
    "Open this event in Google Calendar and click Add Google Meet video conferencing.",
  ].filter(Boolean).join("\n");
  return (
    `https://calendar.google.com/calendar/render?action=TEMPLATE` +
    `&text=${encodeURIComponent(meeting.title || "Meeting")}` +
    `&dates=${startStamp}/${endStamp}` +
    `&details=${encodeURIComponent(details)}` +
    (meeting.clientEmail ? `&add=${encodeURIComponent(meeting.clientEmail)}` : "")
  );
};

const scheduleHandleFromProfile = (profile) =>
  String(profile?.bookingHandle || profile?.subdomain || profile?.djName || profile?.businessName || "dj")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "dj";

/** DJ-facing Meeting Schedule section */
export function MeetingSchedule({
  meetings = [],
  setMeetings,
  meetingSettings,
  setMeetingSettings,
  profile,
  setProfile,
  timeFormat = DEFAULT_TIME_FORMAT,
  events = [],
  onOpenEventDetail,
  blockedDates = [],
  setBlockedDates,
  businesses = [],
  activeBusinessId = DJ_RAY_BUSINESS_ID,
}) {
  const settingsBusinessId = !activeBusinessId || activeBusinessId === "all" ? DJ_RAY_BUSINESS_ID : activeBusinessId;
  const settings = { ...DEFAULT_MEETING_SETTINGS, ...(meetingSettings || {}), availabilityBusinessId: settingsBusinessId };
  const meetingTypes = useMemo(() => normalizeMeetingTypes(settings), [meetingSettings]);
  const hasUpcomingMeetings = useMemo(() => {
    const today = dateStr(new Date());
    return (meetings || []).some((m) => m && m.status !== "cancelled" && m.date >= today);
  }, [meetings]);
  const [tab, setTab] = useState(() => (hasUpcomingMeetings ? "Meetings" : "Meeting Types"));
  const [toast, setToast] = useState(null);
  const [selectedMeeting, setSelectedMeeting] = useState(null);
  const [meetLinkDraft, setMeetLinkDraft] = useState("");
  const [handleDraft, setHandleDraft] = useState(() => scheduleHandleFromProfile(profile));
  const [editingTypeId, setEditingTypeId] = useState(null); // null = meeting-types hub
  const [typeCardHov, setTypeCardHov] = useState(null);
  const [overrideForm, setOverrideForm] = useState({
    date: "",
    type: "unavailable",
    hours: [{ start: "10:00", end: "12:00" }],
    note: "",
    businessId: DJ_RAY_BUSINESS_ID,
  });
  const handle = scheduleHandleFromProfile(profile);

  useEffect(() => {
    if (!hasUpcomingMeetings && tab === "Meetings") setTab("Meeting Types");
  }, [hasUpcomingMeetings]); // eslint-disable-line react-hooks/exhaustive-deps
  const [googleStatus, setGoogleStatus] = useState({ configured: false, connected: false, email: "" });
  const [zoomStatus, setZoomStatus] = useState({ configured: false, connected: false, email: "", personalLink: "" });
  const [googleBusy, setGoogleBusy] = useState(false);

  const refreshGoogleStatus = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const res = await fetch("/api/meetings?google=status", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.ok) setGoogleStatus(await res.json());
      const zoomRes = await fetch("/api/meetings?zoom=status", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (zoomRes.ok) setZoomStatus(await zoomRes.json());
    } catch {}
  };

  useEffect(() => { refreshGoogleStatus(); }, []);

  useEffect(() => {
    const q = new URLSearchParams((window.location.hash.split("?")[1] || ""));
    if (q.get("google") === "connected") {
      setToast("Google Calendar connected — new bookings get Meet links automatically");
      refreshGoogleStatus();
      window.history.replaceState({}, "", `${window.location.pathname}#meetings`);
    } else if (q.get("google") === "error") {
      setToast(q.get("msg") || "Google connect failed");
      window.history.replaceState({}, "", `${window.location.pathname}#meetings`);
    } else if (q.get("zoom") === "connected") {
      setToast("Zoom connected — Zoom meetings get a link automatically");
      refreshGoogleStatus();
      window.history.replaceState({}, "", `${window.location.pathname}#meetings`);
    } else if (q.get("zoom") === "error") {
      setToast(q.get("msg") || "Zoom connect failed");
      window.history.replaceState({}, "", `${window.location.pathname}#meetings`);
    }
  }, []);

  const connectGoogle = async () => {
    setGoogleBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setToast("Sign in required to connect Google");
        return;
      }
      const res = await fetch("/api/meetings?google=connect&redirect=0", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const json = await res.json();
      if (!res.ok || !json.url) throw new Error(json.error || "Could not start Google connect");
      window.location.href = json.url;
    } catch (e) {
      setToast(e.message || "Google connect failed");
    } finally {
      setGoogleBusy(false);
    }
  };

  const connectZoom = async () => {
    setGoogleBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setToast("Sign in required to connect Zoom");
        return;
      }
      const res = await fetch("/api/meetings?zoom=connect&redirect=0", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const json = await res.json();
      if (!res.ok || !json.url) throw new Error(json.error || "Could not start Zoom connect");
      window.location.href = json.url;
    } catch (e) {
      setToast(e.message || "Zoom connect failed");
    } finally {
      setGoogleBusy(false);
    }
  };

  const saveZoomLink = async (link) => {
    setSetting("zoomPersonalLink", link);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      await fetch("/api/meetings?zoom=link", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ link }),
      });
    } catch { /* local settings still update */ }
  };

  const disconnectGoogle = async () => {
    setGoogleBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      await fetch("/api/meetings?google=1", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${session?.access_token || ""}` },
      });
      setGoogleStatus((s) => ({ ...s, connected: false, email: "" }));
      setToast("Google Calendar disconnected");
    } catch {
      setToast("Could not disconnect Google");
    } finally {
      setGoogleBusy(false);
    }
  };

  const shareUrl = `${window.location.origin}${window.location.pathname}#/schedule/${handle}`;
  const typeShareUrl = (slug) => `${shareUrl}/${slug}`;

  const setMeetingTypes = (nextTypes) => {
    const list = typeof nextTypes === "function" ? nextTypes(meetingTypes) : nextTypes;
    setMeetingSettings((prev) => ({
      ...DEFAULT_MEETING_SETTINGS,
      ...(prev || {}),
      meetingTypes: normalizeMeetingTypes({ ...(prev || {}), meetingTypes: list }),
    }));
  };

  const editingType = meetingTypes.find((t) => String(t.id) === String(editingTypeId)) || null;
  const hoursForEditor = weeklyHoursForType(settings, editingType);

  const updateEditingType = (patch) => {
    if (!editingType) return;
    setMeetingTypes((prev) =>
      prev.map((t) => {
        if (String(t.id) !== String(editingType.id)) return t;
        const next = { ...t, ...patch };
        if (patch.title != null && (!patch.slug || patch.slug === t.slug)) {
          // keep existing slug unless user edits slug field
        }
        if (patch.slug != null) next.slug = slugifyMeetingType(patch.slug);
        return next;
      })
    );
  };

  const openMeetingType = (id) => {
    setEditingTypeId(id);
    setTab("Meeting Types");
  };

  const addMeetingType = () => {
    const t = blankMeetingType(settings);
    setMeetingTypes((prev) => [...prev, t]);
    openMeetingType(t.id);
    setToast("New meeting type — set hours, booking page, and questions");
  };

  const duplicateMeetingType = (t) => {
    const copy = {
      ...t,
      id: `mt-${Date.now()}`,
      title: `${t.title} (copy)`,
      slug: slugifyMeetingType(`${t.slug}-copy`),
      formFields: (t.formFields || []).map((f) => ({ ...f, id: `ff-${Date.now()}-${Math.floor(Math.random() * 999)}` })),
      ...(t.weeklyHours ? { weeklyHours: cloneWeeklyHours(t.weeklyHours) } : {}),
    };
    setMeetingTypes((prev) => [...prev, copy]);
    openMeetingType(copy.id);
    setToast("Meeting type duplicated");
  };

  const deleteMeetingType = (t) => {
    if (meetingTypes.length <= 1) {
      setToast("Keep at least one meeting type");
      return;
    }
    if (!window.confirm(`Delete “${t.title}”? Existing bookings stay, but this link stops working.`)) return;
    setMeetingTypes((prev) => prev.filter((x) => String(x.id) !== String(t.id)));
    if (String(editingTypeId) === String(t.id)) setEditingTypeId(null);
    setToast("Meeting type deleted");
  };

  useEffect(() => {
    setHandleDraft(scheduleHandleFromProfile(profile));
  }, [profile?.bookingHandle, profile?.subdomain, profile?.djName, profile?.businessName]);

  // Persist migrated default meeting type so public booking links see meetingTypes
  useEffect(() => {
    if (Array.isArray(meetingSettings?.meetingTypes) && meetingSettings.meetingTypes.length > 0) return;
    setMeetingSettings((prev) => {
      if (Array.isArray(prev?.meetingTypes) && prev.meetingTypes.length > 0) return prev;
      return {
        ...DEFAULT_MEETING_SETTINGS,
        ...(prev || {}),
        meetingTypes: normalizeMeetingTypes(prev || {}),
      };
    });
  }, [meetingSettings?.meetingTypes, setMeetingSettings]);

  const timezoneOptions = useMemo(() => {
    const current = settings.timezone || "America/New_York";
    return COMMON_TIMEZONES.includes(current) ? COMMON_TIMEZONES : [current, ...COMMON_TIMEZONES];
  }, [settings.timezone]);

  const dateOverrides = useMemo(() => {
    return [...(settings.dateOverrides || [])]
      .filter((o) => o?.date)
      .filter((o) => settingsBusinessId === "all" || !activeBusinessId || activeBusinessId === "all" || (o.businessId || DJ_RAY_BUSINESS_ID) === settingsBusinessId || o.businessId === BOTH_BUSINESSES_ID)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [settings.dateOverrides, settingsBusinessId, activeBusinessId]);

  const upcomingOverrides = useMemo(() => {
    const today = dateStr(new Date());
    const fromSettings = dateOverrides.filter((o) => o.date >= today);
    const covered = new Set(fromSettings.map((o) => o.date));
    const fromCalendar = (blockedDates || [])
      .map((b) => (typeof b === "string" ? { date: b, note: "", businessId: DJ_RAY_BUSINESS_ID } : b))
      .filter((b) => b?.date && b.date >= today && (!b.recurrence || b.recurrence === "none") && isDateBlockedForBusiness([b], b.date, settingsBusinessId) && !covered.has(`${b.date}|${b.businessId || DJ_RAY_BUSINESS_ID}`))
      .map((b) => ({
        date: b.date,
        type: "unavailable",
        hours: [],
        note: b.note || "Blocked on calendar",
        businessId: b.businessId || DJ_RAY_BUSINESS_ID,
        fromCalendar: true,
      }));
    return [...fromSettings, ...fromCalendar].sort((a, b) => a.date.localeCompare(b.date));
  }, [dateOverrides, blockedDates, settingsBusinessId]);

  const upcoming = useMemo(() => {
    const today = dateStr(new Date());
    return [...(meetings || [])]
      .filter((m) => m.status !== "cancelled" && m.date >= today)
      .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`));
  }, [meetings]);

  const past = useMemo(() => {
    const today = dateStr(new Date());
    return [...(meetings || [])]
      .filter((m) => m.date < today || m.status === "cancelled")
      .sort((a, b) => `${b.date}${b.startTime}`.localeCompare(`${a.date}${a.startTime}`));
  }, [meetings]);

  const setSetting = (key, value) => {
    setMeetingSettings((prev) => ({ ...DEFAULT_MEETING_SETTINGS, ...(prev || {}), [key]: value }));
  };

  const setDayHours = (dayIdx, ranges) => {
    if (!editingType) return;
    const nextHours = cloneWeeklyHours(weeklyHoursForType(settings, editingType));
    nextHours[dayIdx] = ranges;
    setMeetingTypes((prev) =>
      prev.map((t) => (String(t.id) === String(editingType.id) ? { ...t, weeklyHours: nextHours } : t))
    );
  };

  const syncBlockedFromOverride = (ds, note, remove = false) => {
    if (!setBlockedDates) return;
    setBlockedDates((prev) => {
      const list = prev || [];
      const withoutExact = list.filter((b) => {
        const e = typeof b === "string" ? { date: b } : b;
        return e.date !== ds || (e.recurrence && e.recurrence !== "none");
      });
      if (remove) return withoutExact;
      if (list.some((b) => {
        const e = typeof b === "string" ? { date: b } : b;
        return e.date === ds && (!e.recurrence || e.recurrence === "none");
      })) return prev;
      return [...withoutExact, { date: ds, businessId: overrideForm.businessId || settingsBusinessId, ...(note ? { note } : {}) }];
    });
  };

  const saveDateOverride = () => {
    const ds = overrideForm.date;
    if (!ds) {
      setToast("Pick a date first");
      return;
    }
    if (overrideForm.type === "custom") {
      const hours = (overrideForm.hours || []).filter((h) => h.start && h.end && timeToMins(h.end) > timeToMins(h.start));
      if (!hours.length) {
        setToast("Add at least one valid time window");
        return;
      }
    }
    const entry = {
      date: ds,
      type: overrideForm.type === "custom" ? "custom" : "unavailable",
      hours: overrideForm.type === "custom"
        ? (overrideForm.hours || []).filter((h) => h.start && h.end)
        : [],
      note: (overrideForm.note || "").trim(),
      businessId: overrideForm.businessId || settingsBusinessId,
    };
    const prev = settings.dateOverrides || [];
    const next = [...prev.filter((o) => !(o.date === ds && (o.businessId || DJ_RAY_BUSINESS_ID) === entry.businessId)), entry].sort((a, b) => a.date.localeCompare(b.date));
    setSetting("dateOverrides", next);
    if (entry.type === "unavailable") syncBlockedFromOverride(ds, entry.note);
    else syncBlockedFromOverride(ds, "", true);
    setOverrideForm({ date: "", type: "unavailable", hours: [{ start: "10:00", end: "12:00" }], note: "" });
    setToast(entry.type === "unavailable" ? "Day blocked off" : "Special hours saved");
  };

  const editDateOverride = (o) => {
    setOverrideForm({
      date: o.date,
      type: o.type === "custom" ? "custom" : "unavailable",
      hours: o.hours?.length ? o.hours.map((h) => ({ ...h })) : [{ start: "10:00", end: "12:00" }],
      note: o.note || "",
      businessId: o.businessId || DJ_RAY_BUSINESS_ID,
    });
    setTab("Date Overrides");
  };

  const removeDateOverride = (ds) => {
    const existing = (settings.dateOverrides || []).find((o) => o.date === ds);
    setSetting("dateOverrides", (settings.dateOverrides || []).filter((o) => !(o.date === ds && (o.businessId || DJ_RAY_BUSINESS_ID) === (existing?.businessId || DJ_RAY_BUSINESS_ID))));
    if (!existing || existing.type === "unavailable") syncBlockedFromOverride(ds, "", true);
    setToast("Override removed");
  };

  const copyTypeLink = async (t) => {
    const url = typeShareUrl(t.slug);
    try {
      await navigator.clipboard.writeText(url);
      setToast(`${t.title} link copied`);
    } catch {
      setToast(url);
    }
  };

  const cancelMeeting = async (m) => {
    setMeetings((prev) =>
      (prev || []).map((x) => (String(x.id) === String(m.id) ? { ...x, status: "cancelled" } : x))
    );
    if (m.joinToken) {
      try {
        await fetch("/api/meetings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ meetingId: m.id, token: m.joinToken, status: "cancelled" }),
        });
      } catch {}
    }
    setToast("Meeting cancelled — client notified by email");
    setSelectedMeeting(null);
  };

  const deleteMeeting = async (m) => {
    if (!window.confirm(`Permanently delete meeting with ${m.clientName || "this client"}? This cannot be undone.`)) return;
    setMeetings((prev) => (prev || []).filter((x) => String(x.id) !== String(m.id)));
    if (m.joinToken) {
      try {
        await fetch("/api/meetings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ meetingId: m.id, token: m.joinToken, action: "delete" }),
        });
      } catch {}
    }
    setToast("Meeting deleted");
    setSelectedMeeting(null);
  };

  const linkMeetingToEvent = (m, eventId) => {
    const id = eventId ? String(eventId) : null;
    setMeetings((prev) =>
      (prev || []).map((x) => (String(x.id) === String(m.id) ? { ...x, eventId: id || null } : x))
    );
    setSelectedMeeting((s) => (s && String(s.id) === String(m.id) ? { ...s, eventId: id || null } : s));
    if (m.joinToken) {
      fetch("/api/meetings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId: m.id, token: m.joinToken, eventId: id }),
      }).catch(() => {});
    }
    const ev = id ? (events || []).find((e) => String(e.id) === id) : null;
    setToast(ev ? `Linked to ${ev.name || ev.client || "event"}` : "Event link cleared");
  };

  const eventLabel = (ev) => {
    if (!ev) return "";
    const name = ev.name || ev.client || "Event";
    return ev.date ? `${name} · ${ev.date}` : name;
  };

  const linkedEventFor = (m) =>
    m?.eventId != null ? (events || []).find((e) => String(e.id) === String(m.eventId)) : null;

  const eventOptions = useMemo(() => {
    const today = dateStr(new Date());
    return [...(events || [])]
      .filter((e) => e && e.id != null)
      .sort((a, b) => {
        const ad = a.date || "";
        const bd = b.date || "";
        if (ad >= today && bd < today) return -1;
        if (bd >= today && ad < today) return 1;
        return bd.localeCompare(ad) || String(a.name || "").localeCompare(String(b.name || ""));
      });
  }, [events]);

  const saveBookingHandle = () => {
    const cleaned = String(handleDraft || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    if (!cleaned) {
      setToast("Handle must include letters or numbers");
      return;
    }
    if (typeof setProfile === "function") {
      setProfile((p) => ({ ...(p || {}), bookingHandle: cleaned }));
      setToast("Scheduling handle saved");
    } else {
      setToast("Could not save handle — open Account & Brand");
    }
  };

  const saveMeetLink = (m, link) => {
    const trimmed = (link || "").trim();
    setMeetings((prev) =>
      (prev || []).map((x) => (String(x.id) === String(m.id) ? { ...x, meetLink: trimmed } : x))
    );
    if (m.joinToken) {
      fetch("/api/meetings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId: m.id, token: m.joinToken, meetLink: trimmed }),
      }).catch(() => {});
    }
    setToast(trimmed ? "Google Meet link saved" : "Meet link cleared");
    setSelectedMeeting((s) => (s && String(s.id) === String(m.id) ? { ...s, meetLink: trimmed } : s));
  };

  const openCreateMeet = async (m) => {
    if (!m?.joinToken) {
      setToast("This meeting can’t get a Meet link yet");
      return;
    }
    const place = m.location || meetingLocation({ title: m.meetingTypeTitle });
    if (place === "zoom" && !zoomStatus.connected && !(settings.zoomPersonalLink || zoomStatus.personalLink)) {
      connectZoom();
      return;
    }
    if (place !== "zoom" && !googleStatus.connected) {
      connectGoogle();
      return;
    }
    setGoogleBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/meetings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          meetingId: m.id,
          token: m.joinToken,
          action: "createMeet",
          location: m.location || meetingLocation({ title: m.meetingTypeTitle }),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || (!json.meetLink && !json.meeting?.googleEventId)) {
        throw new Error(json.error || "Could not add this meeting to your calendar");
      }
      setMeetings((prev) => (prev || []).map((x) => (
        String(x.id) === String(m.id)
          ? { ...x, meetLink: json.meetLink, googleEventId: json.meeting?.googleEventId || x.googleEventId, googleCalendarUrl: json.meeting?.googleCalendarUrl || x.googleCalendarUrl }
          : x
      )));
      setSelectedMeeting((s) => (s && String(s.id) === String(m.id) ? { ...s, meetLink: json.meetLink } : s));
      setMeetLinkDraft(json.meetLink);
      setToast(json.meetLink ? "On your Google Calendar, with a Meet link" : "Added to your Google Calendar");
    } catch (e) {
      setToast(e.message || "Google Meet could not be created");
    } finally {
      setGoogleBusy(false);
    }
  };

  const joinPageUrl = (m) =>
    `${window.location.origin}${window.location.pathname}#/m/${m.id}/${m.joinToken}`;

  const inputStyle = {
    width: "100%",
    background: C.surfaceAlt,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: "10px 12px",
    color: C.text,
    fontSize: 13,
    fontFamily: BRAND_FONT,
    outline: "none",
    boxSizing: "border-box",
  };

  return (
    <div>
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 22, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ ...TYPE.pageTitle, marginBottom: 4, color: C.text }}>Scheduling</h2>
          <p style={{ color: C.muted, fontSize: 13, maxWidth: 520, lineHeight: 1.5 }}>
            Open a meeting type to set its hours and booking page. Clients pick a slot and both of you get a confirmation email + calendar invite
            {googleStatus.connected ? ", with Google Meet added automatically." : ". Connect Google in Meeting Types → Shared booking settings."}
          </p>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 20 }}>
        {[
          ["Upcoming", upcoming.length, C.accent],
          ["With Meet link", upcoming.filter((m) => m.meetLink).length, C.green],
          ["Meeting types", meetingTypes.filter((t) => t.enabled).length, C.purple],
          ["Status", settings.enabled !== false ? "Live" : "Paused", settings.enabled !== false ? C.green : C.orange],
        ].map(([label, val, color]) => (
          <Card key={label} style={{ padding: "14px 16px" }}>
            <div style={{ fontSize: 11, color: C.muted, fontWeight: 700, textTransform: label === "Status" ? "none" : "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>{label}</div>
            <div style={{ fontSize: 22, fontWeight: 900, color }}>{val}</div>
          </Card>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
        {["Meetings", "Meeting Types", "Date Overrides"].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            style={{
              padding: "7px 16px",
              borderRadius: 999,
              border: `1.5px solid ${tab === t ? C.accent : C.border}`,
              background: tab === t ? C.accent + "18" : C.surfaceAlt,
              color: tab === t ? C.accent : C.muted,
              fontWeight: 700,
              fontSize: 13,
              cursor: "pointer",
              fontFamily: BRAND_FONT,
            }}
          >
            {t}
            {t === "Date Overrides" && upcomingOverrides.length > 0 ? ` (${upcomingOverrides.length})` : ""}
            {t === "Meeting Types" ? ` (${meetingTypes.length})` : ""}
          </button>
        ))}
      </div>

      {tab === "Meeting Types" && (
        <div style={{ display: "grid", gap: 18 }}>
          {!editingType ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
                <div style={{ minWidth: 240, flex: 1 }}>
                  <h3 style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.02em", margin: "0 0 4px", color: C.text, fontFamily: BRAND_FONT }}>Meeting types</h3>
                  <p style={{ color: C.muted, fontSize: 13, lineHeight: 1.55, maxWidth: 520, margin: 0, fontFamily: BRAND_FONT }}>
                    Each type has its own hours, questions, and booking page — open a card to manage it.
                  </p>
                </div>
                <Btn onClick={addMeetingType}>+ New meeting type</Btn>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
                {meetingTypes.map((t) => {
                  const hovered = typeCardHov === t.id;
                  const hoursLabel = describeWeeklyHours(weeklyHoursForType(settings, t));
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => openMeetingType(t.id)}
                      onMouseEnter={() => setTypeCardHov(t.id)}
                      onMouseLeave={() => setTypeCardHov(null)}
                      style={{
                        textAlign: "left", cursor: "pointer", fontFamily: BRAND_FONT, position: "relative", overflow: "hidden",
                        background: C.surfaceAlt, border: `1px solid ${hovered ? C.accent + "40" : C.border}`,
                        borderRadius: BRAND_RADIUS.card, padding: "20px 20px 16px",
                        boxShadow: hovered ? "0 8px 24px rgba(22,22,26,0.06)" : "0 1px 3px rgba(22,22,26,0.04)",
                        transition: "box-shadow 0.15s, border-color 0.15s, transform 0.15s",
                        transform: hovered ? "translateY(-1px)" : "none",
                        display: "flex", flexDirection: "column", minHeight: 200,
                      }}
                    >
                      <div style={{
                        position: "absolute", top: -36, right: -36, width: 120, height: 120, borderRadius: "50%",
                        background: C.accent + "14", pointerEvents: "none",
                      }} />
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14, position: "relative", gap: 8 }}>
                        <div style={{
                          width: 40, height: 40, borderRadius: "50%", background: C.accent + "18", color: C.accent,
                          display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 14,
                        }}>{(t.title || "M").slice(0, 1).toUpperCase()}</div>
                        <span style={{
                          fontSize: 10, fontWeight: 800, letterSpacing: "0.06em",
                          color: t.enabled ? C.accent : C.orange,
                          background: t.enabled ? C.accent + "14" : C.orange + "18",
                          padding: "4px 10px", borderRadius: BRAND_RADIUS.pill, fontFamily: BRAND_FONT,
                        }}>{t.enabled ? "LIVE" : "PAUSED"}</span>
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 16, color: C.text, letterSpacing: "-0.01em", marginBottom: 6, position: "relative", fontFamily: BRAND_FONT }}>{t.title}</div>
                      <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, marginBottom: 14, flex: 1, position: "relative", fontFamily: BRAND_FONT }}>
                        {t.durationMins} min · {meetingLocationLabel(t)} · {hoursLabel}
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14, position: "relative" }}>
                        <span style={{
                          fontSize: 11, fontWeight: 600, color: C.muted, background: C.surface,
                          border: `1px solid ${C.border}`, borderRadius: 8, padding: "3px 8px",
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%", fontFamily: BRAND_FONT,
                        }}>{`#/schedule/${handle}/${t.slug || "meet"}`}</span>
                        <span style={{
                          fontSize: 11, fontWeight: 600, color: C.muted, background: C.surface,
                          border: `1px solid ${C.border}`, borderRadius: 8, padding: "3px 8px", fontFamily: BRAND_FONT,
                        }}>{(t.formFields || []).length} question{(t.formFields || []).length === 1 ? "" : "s"}</span>
                      </div>
                      <div style={{
                        display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700,
                        color: C.accent, position: "relative", fontFamily: BRAND_FONT,
                      }}>
                        Open type <span aria-hidden>→</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <Card>
                <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>Shared booking settings</div>
                <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55, marginBottom: 16 }}>
                  The handle is shared across every meeting type. Each type still has its own booking page link.
                </div>
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Link handle</div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <span style={{ fontSize: 12, color: C.muted }}>#/schedule/</span>
                    <input
                      value={handleDraft}
                      onChange={(e) => setHandleDraft(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ""))}
                      style={{ ...inputStyle, maxWidth: 220 }}
                      placeholder="yourname"
                    />
                    <Btn size="sm" variant="ghost" onClick={saveBookingHandle}>Save handle</Btn>
                  </div>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", fontSize: 13, marginBottom: 16 }}>
                  <input
                    type="checkbox"
                    checked={settings.enabled !== false}
                    onChange={(e) => setSetting("enabled", e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: C.accent }}
                  />
                  All booking links are active
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
                  <div style={{ padding: 14, borderRadius: 12, border: `1px solid ${C.border}`, background: C.surfaceAlt }}>
                    <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 6 }}>Google Calendar + Meet</div>
                    <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.55, marginBottom: 12 }}>
                      Connect Google so Google Meet bookings create a calendar event and a Meet link.
                    </div>
                    {!googleStatus.configured ? (
                      <div style={{ fontSize: 12, color: C.muted }}>
                        Not configured on this server yet.
                      </div>
                    ) : googleStatus.connected ? (
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                        <span style={{ fontSize: 12, color: C.green, fontWeight: 700 }}>Connected{googleStatus.email ? ` · ${googleStatus.email}` : ""}</span>
                        <Btn size="sm" variant="ghost" disabled={googleBusy} onClick={disconnectGoogle}>Disconnect</Btn>
                      </div>
                    ) : (
                      <Btn size="sm" disabled={googleBusy} onClick={connectGoogle}>{googleBusy ? "Opening Google…" : "Connect Google Calendar"}</Btn>
                    )}
                  </div>
                  <div style={{ padding: 14, borderRadius: 12, border: `1px solid ${C.border}`, background: C.surfaceAlt }}>
                    <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 6 }}>Zoom</div>
                    <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.55, marginBottom: 12 }}>
                      Types set to Zoom get a link when someone books.
                    </div>
                    {zoomStatus.connected ? (
                      <div style={{ fontSize: 12, color: C.green, fontWeight: 700, marginBottom: 10 }}>Connected{zoomStatus.email ? ` · ${zoomStatus.email}` : ""}</div>
                    ) : (
                      <Btn size="sm" disabled={googleBusy} onClick={connectZoom} style={{ marginBottom: 10 }}>{googleBusy ? "Opening Zoom…" : "Connect Zoom"}</Btn>
                    )}
                    <input
                      value={settings.zoomPersonalLink || zoomStatus.personalLink || ""}
                      onChange={(e) => setSetting("zoomPersonalLink", e.target.value)}
                      onBlur={(e) => saveZoomLink(e.target.value.trim())}
                      placeholder="https://zoom.us/j/…"
                      style={inputStyle}
                    />
                  </div>
                </div>
              </Card>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setEditingTypeId(null)}
                style={{ background: "none", border: "none", color: C.muted, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: BRAND_FONT, padding: 0, width: "fit-content" }}
              >
                ← Meeting types
              </button>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4, flexWrap: "wrap" }}>
                    <h3 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.03em", margin: 0, color: C.text, fontFamily: BRAND_FONT }}>{editingType.title}</h3>
                    <span style={{
                      fontSize: 10, fontWeight: 800, letterSpacing: "0.06em",
                      color: editingType.enabled ? C.accent : C.orange,
                      background: editingType.enabled ? C.accent + "14" : C.orange + "18",
                      padding: "4px 10px", borderRadius: BRAND_RADIUS.pill,
                    }}>{editingType.enabled ? "LIVE" : "PAUSED"}</span>
                  </div>
                  <p style={{ color: C.muted, fontSize: 13, margin: 0, fontFamily: BRAND_FONT }}>
                    {editingType.durationMins} min · {meetingLocationLabel(editingType)} · {describeWeeklyHours(hoursForEditor)}
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Btn size="sm" variant="ghost" onClick={() => duplicateMeetingType(editingType)}>Duplicate</Btn>
                  <Btn size="sm" variant="danger" onClick={() => deleteMeetingType(editingType)}>Delete</Btn>
                </div>
              </div>

              <Card>
                <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>Booking page</div>
                <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55, marginBottom: 14 }}>
                  This meeting type’s public page. Clients land here to pick a time for “{editingType.title}”.
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
                  <code style={{
                    flex: 1, minWidth: 200, fontSize: 12, padding: "10px 12px", borderRadius: 10,
                    background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>{typeShareUrl(editingType.slug)}</code>
                  <Btn size="sm" variant="ghost" onClick={() => copyTypeLink(editingType)}>Copy link</Btn>
                  <Btn size="sm" variant="ghost" onClick={() => window.open(typeShareUrl(editingType.slug), "_blank", "noopener,noreferrer")}>Open</Btn>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>URL slug</div>
                    <input
                      value={editingType.slug}
                      onChange={(e) => updateEditingType({ slug: e.target.value })}
                      style={inputStyle}
                      placeholder="consultation"
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Status</div>
                    <select
                      value={editingType.enabled ? "live" : "paused"}
                      onChange={(e) => updateEditingType({ enabled: e.target.value === "live" })}
                      style={inputStyle}
                    >
                      <option value="live">Live on booking page</option>
                      <option value="paused">Paused</option>
                    </select>
                  </div>
                </div>
              </Card>

              <Card>
                <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>Hours</div>
                <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.55, marginBottom: 14 }}>
                  Weekly windows for this meeting type only. Date overrides still apply to every type.
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 10, marginBottom: 16 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Buffer</div>
                    <select value={settings.bufferMins} onChange={(e) => setSetting("bufferMins", Number(e.target.value))} style={inputStyle}>
                      {[0, 5, 10, 15, 30].map((n) => <option key={n} value={n}>{n} min</option>)}
                    </select>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Book up to</div>
                    <select value={settings.daysAhead} onChange={(e) => setSetting("daysAhead", Number(e.target.value))} style={inputStyle}>
                      {[14, 21, 30, 45, 60].map((n) => <option key={n} value={n}>{n} days</option>)}
                    </select>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Timezone</div>
                    <select value={settings.timezone || "America/New_York"} onChange={(e) => setSetting("timezone", e.target.value)} style={inputStyle}>
                      {timezoneOptions.map((tz) => <option key={tz} value={tz}>{tz.replace(/_/g, " ")}</option>)}
                    </select>
                  </div>
                </div>
                {DAY_LABELS.map((label, dayIdx) => {
                  const ranges = hoursForEditor[dayIdx] || [];
                  return (
                    <div key={label} style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 12, alignItems: "start", padding: "12px 0", borderTop: `1px solid ${C.border}` }}>
                      <div style={{ fontWeight: 800, fontSize: 13, paddingTop: 8 }}>{label}</div>
                      <div>
                        {ranges.length === 0 ? (
                          <div style={{ fontSize: 12, color: C.muted, marginBottom: 8 }}>Unavailable</div>
                        ) : (
                          ranges.map((r, i) => (
                            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
                              <input type="time" value={r.start} onChange={(e) => {
                                const next = ranges.map((x, xi) => (xi === i ? { ...x, start: e.target.value } : x));
                                setDayHours(dayIdx, next);
                              }} style={{ ...inputStyle, width: 130 }} />
                              <span style={{ color: C.muted }}>to</span>
                              <input type="time" value={r.end} onChange={(e) => {
                                const next = ranges.map((x, xi) => (xi === i ? { ...x, end: e.target.value } : x));
                                setDayHours(dayIdx, next);
                              }} style={{ ...inputStyle, width: 130 }} />
                              <Btn size="sm" variant="ghost" onClick={() => setDayHours(dayIdx, ranges.filter((_, xi) => xi !== i))}>Remove</Btn>
                            </div>
                          ))
                        )}
                        <Btn size="sm" variant="ghost" onClick={() => setDayHours(dayIdx, [...ranges, { start: "10:00", end: "12:00" }])}>+ Add window</Btn>
                      </div>
                    </div>
                  );
                })}
              </Card>

              <Card>
                <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 16 }}>Type details</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 14 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Title</div>
                    <input value={editingType.title} onChange={(e) => updateEditingType({ title: e.target.value })} style={inputStyle} />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Duration</div>
                    <select
                      value={editingType.durationMins}
                      onChange={(e) => updateEditingType({ durationMins: Number(e.target.value) })}
                      style={inputStyle}
                    >
                      {[15, 20, 30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n} minutes</option>)}
                    </select>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, letterSpacing: "0.06em", marginBottom: 6 }}>Where</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {MEETING_LOCATIONS.map((opt) => {
                        const on = meetingLocation(editingType) === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateEditingType({ location: opt.id })}
                            style={{
                              border: `1px solid ${on ? C.accent : C.border}`,
                              background: on ? C.accent + "14" : C.surface,
                              color: on ? C.accent : C.muted,
                              borderRadius: 999, padding: "8px 12px", fontWeight: 700, fontSize: 12,
                              cursor: "pointer", fontFamily: BRAND_FONT,
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Description (shown on booking page)</div>
                  <textarea
                    value={editingType.description}
                    onChange={(e) => updateEditingType({ description: e.target.value })}
                    rows={2}
                    style={{ ...inputStyle, resize: "vertical" }}
                    placeholder="What this meeting is for…"
                  />
                </div>

                <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 10, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14 }}>Questions for this meeting</div>
                      <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>Name, email, phone, and notes are always asked.</div>
                    </div>
                    <Btn
                      size="sm"
                      variant="ghost"
                      onClick={() => updateEditingType({ formFields: [...(editingType.formFields || []), blankFormField()] })}
                    >
                      + Your own question
                    </Btn>
                  </div>

                  <div style={{ display: "grid", gap: 8, marginBottom: 14 }}>
                    {MEETING_QUESTION_PRESETS.map((preset) => {
                      const on = (editingType.formFields || []).some((f) => f.id === preset.id);
                      const field = (editingType.formFields || []).find((f) => f.id === preset.id);
                      return (
                        <div key={preset.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 12, border: `1px solid ${on ? C.accent : C.border}`, background: on ? C.accent + "0C" : "#fff" }}>
                          <button
                            type="button"
                            onClick={() => updateEditingType({ formFields: setPresetQuestion(editingType.formFields, preset, !on) })}
                            style={{
                              width: 22, height: 22, borderRadius: 6, flexShrink: 0, cursor: "pointer",
                              border: `1.5px solid ${on ? C.accent : C.border}`,
                              background: on ? C.accent : "#fff", color: "#fff", fontWeight: 900, fontSize: 14,
                            }}
                          >
                            {on ? "✓" : ""}
                          </button>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 800, fontSize: 14 }}>{preset.label}</div>
                            <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{FORM_FIELD_TYPES.find((ft) => ft.id === preset.type)?.label || preset.type}</div>
                          </div>
                          {on && (
                            <button
                              type="button"
                              onClick={() => updateEditingType({ formFields: setPresetQuestion(editingType.formFields, preset, true, !field?.required) })}
                              style={{
                                border: "none", background: field?.required ? C.accent + "18" : C.surfaceAlt,
                                color: field?.required ? C.accent : C.muted, borderRadius: 999, padding: "6px 10px",
                                fontWeight: 800, fontSize: 11, cursor: "pointer", fontFamily: BRAND_FONT,
                              }}
                            >
                              {field?.required ? "Required" : "Optional"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {(editingType.formFields || []).filter((f) => !isPresetQuestion(f)).length === 0 ? (
                    <div style={{ padding: "16px", borderRadius: 10, background: C.surfaceAlt, border: `1px dashed ${C.border}`, fontSize: 13, color: C.muted }}>
                      No custom questions yet. Checked questions above are already asked for this type.
                    </div>
                  ) : (
                    <div style={{ display: "grid", gap: 12 }}>
                      {(editingType.formFields || []).map((field, fi) => isPresetQuestion(field) ? null : (
                        <div key={field.id} style={{ padding: 14, borderRadius: 12, border: `1px solid ${C.border}`, background: C.surfaceAlt }}>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginBottom: 10 }}>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, marginBottom: 4 }}>Label</div>
                              <input
                                value={field.label}
                                onChange={(e) => {
                                  const next = [...editingType.formFields];
                                  next[fi] = { ...field, label: e.target.value };
                                  updateEditingType({ formFields: next });
                                }}
                                style={inputStyle}
                              />
                            </div>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, marginBottom: 4 }}>Type</div>
                              <select
                                value={field.type}
                                onChange={(e) => {
                                  const next = [...editingType.formFields];
                                  next[fi] = { ...field, type: e.target.value };
                                  updateEditingType({ formFields: next });
                                }}
                                style={inputStyle}
                              >
                                {FORM_FIELD_TYPES.map((ft) => <option key={ft.id} value={ft.id}>{ft.label}</option>)}
                              </select>
                            </div>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, marginBottom: 4 }}>Required</div>
                              <select
                                value={field.required ? "yes" : "no"}
                                onChange={(e) => {
                                  const next = [...editingType.formFields];
                                  next[fi] = { ...field, required: e.target.value === "yes" };
                                  updateEditingType({ formFields: next });
                                }}
                                style={inputStyle}
                              >
                                <option value="no">Optional</option>
                                <option value="yes">Required</option>
                              </select>
                            </div>
                          </div>
                          {field.type === "select" && (
                            <div style={{ marginBottom: 10 }}>
                              <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, marginBottom: 4 }}>Options (one per line)</div>
                              <textarea
                                value={(field.options || []).join("\n")}
                                onChange={(e) => {
                                  const next = [...editingType.formFields];
                                  next[fi] = {
                                    ...field,
                                    options: e.target.value.split("\n").map((o) => o.trim()).filter(Boolean),
                                  };
                                  updateEditingType({ formFields: next });
                                }}
                                rows={3}
                                style={{ ...inputStyle, resize: "vertical" }}
                                placeholder={"Wedding\nCorporate\nOther"}
                              />
                            </div>
                          )}
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                            <input
                              value={field.placeholder || ""}
                              onChange={(e) => {
                                const next = [...editingType.formFields];
                                next[fi] = { ...field, placeholder: e.target.value };
                                updateEditingType({ formFields: next });
                              }}
                              placeholder="Placeholder (optional)"
                              style={{ ...inputStyle, flex: 1, minWidth: 160 }}
                            />
                            <Btn
                              size="sm"
                              variant="danger"
                              onClick={() => updateEditingType({ formFields: editingType.formFields.filter((_, i) => i !== fi) })}
                            >
                              Remove
                            </Btn>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {tab === "Date Overrides" && (
        <div style={{ display: "grid", gap: 16 }}>
          <Card>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>Date overrides</div>
            <div style={{ fontSize: 12, color: C.muted, marginBottom: 16, lineHeight: 1.55 }}>
              Block a special day or set custom hours for one business, or both. Days blocked on the Calendar also show here and stay in sync. DJ Ray Events can be off while Rentals & Productions stays open.
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Date</div>
                <input
                  type="date"
                  value={overrideForm.date}
                  min={dateStr(new Date())}
                  onChange={(e) => setOverrideForm((f) => ({ ...f, date: e.target.value }))}
                  style={inputStyle}
                />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Override type</div>
                <select
                  value={overrideForm.type}
                  onChange={(e) => setOverrideForm((f) => ({ ...f, type: e.target.value }))}
                  style={inputStyle}
                >
                  <option value="unavailable">Block entire day</option>
                  <option value="custom">Custom hours</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Applies to</div>
                <select
                  value={overrideForm.businessId || DJ_RAY_BUSINESS_ID}
                  onChange={(e) => setOverrideForm((f) => ({ ...f, businessId: e.target.value }))}
                  style={inputStyle}
                >
                  {(businesses || []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  <option value={BOTH_BUSINESSES_ID}>Both businesses</option>
                </select>
              </div>
            </div>

            {overrideForm.type === "custom" && (
              <div style={{ marginBottom: 12, padding: 12, background: C.surfaceAlt, borderRadius: 10, border: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 10 }}>Hours for this date</div>
                {(overrideForm.hours || []).map((r, i) => (
                  <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
                    <input
                      type="time"
                      value={r.start}
                      onChange={(e) => setOverrideForm((f) => ({
                        ...f,
                        hours: f.hours.map((x, xi) => (xi === i ? { ...x, start: e.target.value } : x)),
                      }))}
                      style={{ ...inputStyle, width: 130 }}
                    />
                    <span style={{ color: C.muted }}>to</span>
                    <input
                      type="time"
                      value={r.end}
                      onChange={(e) => setOverrideForm((f) => ({
                        ...f,
                        hours: f.hours.map((x, xi) => (xi === i ? { ...x, end: e.target.value } : x)),
                      }))}
                      style={{ ...inputStyle, width: 130 }}
                    />
                    <Btn
                      size="sm"
                      variant="ghost"
                      onClick={() => setOverrideForm((f) => ({
                        ...f,
                        hours: f.hours.filter((_, xi) => xi !== i),
                      }))}
                    >
                      Remove
                    </Btn>
                  </div>
                ))}
                <Btn
                  size="sm"
                  variant="ghost"
                  onClick={() => setOverrideForm((f) => ({
                    ...f,
                    hours: [...(f.hours || []), { start: "14:00", end: "17:00" }],
                  }))}
                >
                  + Add window
                </Btn>
              </div>
            )}

            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Note (optional)</div>
              <input
                value={overrideForm.note}
                onChange={(e) => setOverrideForm((f) => ({ ...f, note: e.target.value }))}
                placeholder="e.g. Vacation, early day, wedding load-in"
                style={inputStyle}
              />
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: upcomingOverrides.length ? 18 : 0 }}>
              <Btn onClick={saveDateOverride}>{overrideForm.date && (settings.dateOverrides || []).some((o) => o.date === overrideForm.date) ? "Update override" : "Add override"}</Btn>
              {overrideForm.date && (
                <Btn
                  variant="ghost"
                  onClick={() => setOverrideForm({ date: "", type: "unavailable", hours: [{ start: "10:00", end: "12:00" }], note: "" })}
                >
                  Clear form
                </Btn>
              )}
            </div>

            {upcomingOverrides.length > 0 && (
              <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>
                  Upcoming overrides ({upcomingOverrides.length})
                </div>
                <div style={{ display: "grid", gap: 8 }}>
                  {upcomingOverrides.map((o) => (
                    <div
                      key={o.date + (o.fromCalendar ? "-cal" : "")}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 12,
                        alignItems: "center",
                        flexWrap: "wrap",
                        padding: "12px 14px",
                        borderRadius: 10,
                        border: `1px solid ${o.type === "unavailable" ? C.red + "35" : C.accent + "35"}`,
                        background: o.type === "unavailable" ? C.red + "08" : C.accent + "08",
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <div style={{ fontWeight: 800, fontSize: 13, color: C.text }}>{formatOverrideLabel(o.date)}</div>
                          {o.fromCalendar && (
                            <span style={{ fontSize: 10, fontWeight: 800, color: C.orange, background: C.orange + "18", padding: "2px 8px", borderRadius: 999 }}>Calendar</span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>
                          {o.type === "unavailable"
                            ? "Blocked — no bookings"
                            : `Custom hours: ${(o.hours || []).map((h) => `${formatDisplayTime(h.start, timeFormat)}–${formatDisplayTime(h.end, timeFormat)}`).join(", ") || "—"}`}
                          {` · ${businessLabelForAvailability(o.businessId, businesses)}`}
                          {o.note ? ` · ${o.note}` : ""}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        {!o.fromCalendar && <Btn size="sm" variant="ghost" onClick={() => editDateOverride(o)}>Edit</Btn>}
                        <Btn size="sm" variant="danger" onClick={() => {
                          if (o.fromCalendar) {
                            syncBlockedFromOverride(o.date, "", true);
                            setToast("Calendar block removed");
                          } else {
                            removeDateOverride(o.date);
                          }
                        }}>Remove</Btn>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {upcomingOverrides.length === 0 && (
              <div style={{ marginTop: 8, padding: "14px 16px", borderRadius: 10, background: C.surfaceAlt, border: `1px solid ${C.border}`, fontSize: 13, color: C.muted }}>
                No special days yet. Pick a date above to block it or set custom hours.
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "Meetings" && (
        <div>
          {upcoming.length === 0 ? (
            <Card style={{ textAlign: "center", padding: 48 }}>
              <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 8 }}>No upcoming meetings</div>
              <div style={{ color: C.muted, fontSize: 13, marginBottom: 20, maxWidth: 380, margin: "0 auto 20px" }}>
                Copy a meeting type’s link and send it to a client. When they book, the meeting shows up here.
              </div>
              <Btn onClick={() => setTab("Meeting Types")}>Open Meeting Types</Btn>
            </Card>
          ) : (
            <Card style={{ padding: 0, overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ background: C.surfaceAlt }}>
                    {["When", "Type", "Client", "Status", "Meet", "Actions"].map((h) => (
                      <th key={h} style={{ padding: "10px 16px", textAlign: "left", color: C.muted, fontWeight: 600, fontSize: 11, textTransform: h === "Status" ? "none" : "uppercase" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {upcoming.map((m) => (
                    <tr key={m.id} style={{ borderTop: `1px solid ${C.border}` }}>
                      <td style={{ padding: "12px 16px" }}>
                        <div style={{ fontWeight: 700 }}>{m.date}</div>
                        <div style={{ fontSize: 12, color: C.muted }}>
                          {formatDisplayTime(m.startTime, timeFormat)} – {formatDisplayTime(m.endTime, timeFormat)}
                        </div>
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <div style={{ fontWeight: 700, fontSize: 12 }}>{m.meetingTypeTitle || "Meeting"}</div>
                        <div style={{ fontSize: 11, color: C.muted }}>{m.durationMins || "—"} min</div>
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <div style={{ fontWeight: 700 }}>{m.clientName}</div>
                        <div style={{ fontSize: 12, color: C.muted }}>{m.clientEmail}</div>
                        {linkedEventFor(m) && (
                          <div style={{ fontSize: 11, color: C.accent, fontWeight: 700, marginTop: 4 }}>
                            → {linkedEventFor(m).name || linkedEventFor(m).client || "Event"}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <span style={{ fontSize: 11, fontWeight: 800, color: m.status === "scheduled" ? C.green : C.muted, background: (m.status === "scheduled" ? C.green : C.muted) + "18", padding: "3px 10px", borderRadius: 999 }}>
                          {meetingStatusLabel(m.status)}
                        </span>
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        {m.meetLink ? (
                          <a href={m.meetLink} target="_blank" rel="noreferrer" style={{ color: C.accent, fontWeight: 700, fontSize: 12 }}>Open Meet</a>
                        ) : (
                          <span style={{ color: C.border, fontSize: 12 }}>Not set</span>
                        )}
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <Btn size="sm" variant="ghost" onClick={() => { setSelectedMeeting(m); setMeetLinkDraft(m.meetLink || ""); }}>Manage</Btn>
                          <Btn size="sm" onClick={() => openCreateMeet(m)}>Google Meet</Btn>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {past.length > 0 && (
            <div style={{ marginTop: 24 }}>
              <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10, color: C.muted }}>Past / Cancelled</div>
              <Card style={{ padding: 0 }}>
                {past.slice(0, 20).map((m, i) => {
                  const linked = linkedEventFor(m);
                  return (
                    <div
                      key={m.id}
                      style={{
                        display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center",
                        padding: "12px 16px", borderTop: i ? `1px solid ${C.border}` : "none", fontSize: 13, flexWrap: "wrap",
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div>
                          <span style={{ fontWeight: 700 }}>{m.clientName}</span>
                          <span style={{ color: C.muted }}> · {m.date} · {formatDisplayTime(m.startTime, timeFormat)}</span>
                        </div>
                        {linked && (
                          <div style={{ fontSize: 11, color: C.accent, fontWeight: 700, marginTop: 3 }}>
                            Linked: {linked.name || linked.client || "Event"}
                          </div>
                        )}
                      </div>
                      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                        <span style={{ color: C.muted, fontSize: 12, marginRight: 4 }}>{meetingStatusLabel(m.status)}</span>
                        <Btn size="sm" variant="ghost" onClick={() => { setSelectedMeeting(m); setMeetLinkDraft(m.meetLink || ""); }}>Manage</Btn>
                        <Btn size="sm" variant="danger" onClick={() => deleteMeeting(m)}>Delete</Btn>
                      </div>
                    </div>
                  );
                })}
              </Card>
            </div>
          )}
        </div>
      )}

      {selectedMeeting && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 900, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }} onClick={() => setSelectedMeeting(null)}>
          <div style={{ background: C.surface, borderRadius: 16, width: "100%", maxWidth: 480, border: `1px solid ${C.border}`, padding: 22, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>{selectedMeeting.title || "Meeting"}</div>
              <button type="button" onClick={() => setSelectedMeeting(null)} style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 8, width: 30, height: 30, cursor: "pointer" }}>×</button>
            </div>
            <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.7, marginBottom: 16 }}>
              <div><strong style={{ color: C.text }}>{selectedMeeting.clientName}</strong> · {selectedMeeting.clientEmail}</div>
              <div>{selectedMeeting.date} · {formatDisplayTime(selectedMeeting.startTime, timeFormat)} – {formatDisplayTime(selectedMeeting.endTime, timeFormat)}</div>
              {selectedMeeting.meetingTypeTitle && (
                <div style={{ marginTop: 4 }}>{selectedMeeting.meetingTypeTitle} · {selectedMeeting.durationMins || "—"} min</div>
              )}
              {selectedMeeting.notes && <div style={{ marginTop: 8 }}>Notes: {selectedMeeting.notes}</div>}
              {selectedMeeting.status === "cancelled" && (
                <div style={{ marginTop: 8, color: C.red, fontWeight: 700 }}>Cancelled</div>
              )}
            </div>

            {Array.isArray(selectedMeeting.formAnswers) && selectedMeeting.formAnswers.length > 0 && (
              <div style={{ background: C.surfaceAlt, borderRadius: 12, padding: 14, marginBottom: 14, border: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>Form answers</div>
                {selectedMeeting.formAnswers.map((a, i) => (
                  <div key={i} style={{ fontSize: 13, marginBottom: 6, lineHeight: 1.4 }}>
                    <span style={{ color: C.muted }}>{a.label}: </span>
                    <strong style={{ color: C.text }}>{a.value || "—"}</strong>
                  </div>
                ))}
              </div>
            )}

            <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Link to event</div>
            <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
              <select
                value={selectedMeeting.eventId != null ? String(selectedMeeting.eventId) : ""}
                onChange={(e) => linkMeetingToEvent(selectedMeeting, e.target.value)}
                style={{ ...inputStyle, flex: 1, minWidth: 180 }}
              >
                <option value="">None — not linked</option>
                {eventOptions.map((ev) => (
                  <option key={ev.id} value={String(ev.id)}>{eventLabel(ev)}</option>
                ))}
              </select>
              {selectedMeeting.eventId != null && onOpenEventDetail && (
                <Btn variant="ghost" onClick={() => { setSelectedMeeting(null); onOpenEventDetail(selectedMeeting.eventId); }}>
                  Open event
                </Btn>
              )}
            </div>

            {selectedMeeting.status !== "cancelled" && (
              <>
                <div style={{ background: C.accent + "0C", border: `1px solid ${C.accent}25`, borderRadius: 12, padding: 14, marginBottom: 14, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
                  {googleStatus.connected
                    ? "CuePoint creates the Google Meet and calendar event. New bookings do this on their own."
                    : "Connect Google once. After that, every booking gets a Meet link without pasting one."}
                </div>

                <Btn disabled={googleBusy} onClick={() => openCreateMeet(selectedMeeting)} style={{ width: "100%", marginBottom: 12 }}>
                  {googleBusy ? "Creating Meet…" : googleStatus.connected ? (selectedMeeting.meetLink ? "Meet link ready" : "Create Google Meet") : "Connect Google Meet"}
                </Btn>

                <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Google Meet link</div>
                <input value={meetLinkDraft} onChange={(e) => setMeetLinkDraft(e.target.value)} placeholder="https://meet.google.com/..." style={{ ...inputStyle, marginBottom: 10 }} />
                <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                  <Btn style={{ flex: 1 }} onClick={() => saveMeetLink(selectedMeeting, meetLinkDraft)}>Save Meet Link</Btn>
                  {selectedMeeting.meetLink && (
                    <Btn variant="ghost" onClick={() => window.open(selectedMeeting.meetLink, "_blank")}>Join</Btn>
                  )}
                </div>

                <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Client join page</div>
                <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                  <input readOnly value={joinPageUrl(selectedMeeting)} style={{ ...inputStyle, flex: 1, fontSize: 12 }} />
                  <Btn variant="ghost" onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(joinPageUrl(selectedMeeting));
                      setToast("Join page link copied");
                    } catch {}
                  }}>Copy</Btn>
                </div>
              </>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {selectedMeeting.status !== "cancelled" && (
                <Btn variant="danger" style={{ width: "100%" }} onClick={() => cancelMeeting(selectedMeeting)}>Cancel Meeting</Btn>
              )}
              <Btn
                variant="danger"
                style={{ width: "100%", background: C.surfaceAlt, color: C.red, border: `1px solid ${C.red}40` }}
                onClick={() => deleteMeeting(selectedMeeting)}
              >
                Delete permanently
              </Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Public customer booking page: #/schedule/{handle} */
export function StandaloneMeetingSchedulePage({ handle, typeSlug: typeSlugProp = null }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState(null);
  const [selectedTypeId, setSelectedTypeId] = useState(null);
  const [selectedDateKey, setSelectedDateKey] = useState("");
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [step, setStep] = useState("pick"); // pick | details
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [form, setForm] = useState({ name: "", email: "", phone: "", notes: "" });
  const [customAnswers, setCustomAnswers] = useState({});
  const [submitted, setSubmitted] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formConsent, setFormConsent] = useState(false);
  useDocumentTitle("Schedule a meeting — Cue-Point");
  const clientTz = useMemo(() => getBrowserTimeZone(), []);
  const [isNarrow, setIsNarrow] = useState(() => typeof window !== "undefined" && window.innerWidth < 820);
  useEffect(() => {
    const onResize = () => setIsNarrow(window.innerWidth < 820);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/meetings?handle=${encodeURIComponent(handle)}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load scheduler");
        if (!cancelled) {
          setData(json);
          setLoading(false);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e.message || "Unable to load scheduler");
          setLoading(false);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [handle]);

  const brand = data?.djProfile?.brandColor || BRAND_ACCENT;
  const djName = data?.djProfile?.businessName || data?.djProfile?.djName || "Your DJ";
  const settings = { ...DEFAULT_MEETING_SETTINGS, ...(data?.settings || {}) };
  const djTz = settings.timezone || "America/New_York";
  const meetingTypes = useMemo(
    () => normalizeMeetingTypes(data?.settings || {}).filter((t) => t.enabled),
    [data]
  );

  useEffect(() => {
    if (!meetingTypes.length) return;
    if (typeSlugProp) {
      const match = meetingTypes.find((t) => t.slug === typeSlugProp || t.id === typeSlugProp);
      if (match) {
        setSelectedTypeId(match.id);
        return;
      }
    }
    if (meetingTypes.length === 1) setSelectedTypeId(meetingTypes[0].id);
  }, [meetingTypes, typeSlugProp]);

  const selectedType = meetingTypes.find((t) => String(t.id) === String(selectedTypeId)) || null;
  const durationMins = selectedType?.durationMins || Number(settings.durationMins) || 30;

  const flatSlots = useMemo(() => {
    if (!data || !selectedType) return [];
    const out = [];
    const start = new Date();
    start.setHours(12, 0, 0, 0);
    const days = Number(settings.daysAhead) || 30;
    for (let i = 0; i < days; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const ds = dateStr(d);
      if (isBlockedDate(data.blockedDates, ds, DJ_RAY_BUSINESS_ID)) continue;
      const slots = slotsForDate(ds, settingsForType(settings, selectedType), data.meetings, data.bookedEventDates, durationMins);
      for (const s of slots) out.push({ date: ds, ...s });
    }
    return out;
  }, [data, settings, selectedType, durationMins]);

  const daysForClient = useMemo(
    () => groupSlotsForClient(flatSlots, djTz, clientTz),
    [flatSlots, djTz, clientTz]
  );

  useEffect(() => {
    if (!daysForClient.length) return;
    if (selectedDateKey && daysForClient.some((d) => d.dateKey === selectedDateKey)) return;
    setSelectedDateKey(daysForClient[0].dateKey);
    setSelectedSlot(null);
  }, [daysForClient, selectedDateKey]);

  useEffect(() => {
    setSelectedDateKey("");
    setSelectedSlot(null);
    setCustomAnswers({});
    setStep("pick");
  }, [selectedTypeId]);

  useEffect(() => {
    if (!selectedDateKey) return;
    try {
      const d = new Date(`${selectedDateKey}T12:00:00`);
      setCalMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    } catch { /* ignore */ }
  }, [selectedDateKey]);

  const selectedDay = daysForClient.find((d) => d.dateKey === selectedDateKey) || null;
  const openDateSet = useMemo(() => new Set(daysForClient.map((d) => d.dateKey)), [daysForClient]);

  const calendarCells = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDow; i += 1) cells.push({ empty: true, key: `e-${i}` });
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      cells.push({
        key: iso,
        day,
        iso,
        open: openDateSet.has(iso),
        selected: selectedDateKey === iso,
      });
    }
    return cells;
  }, [calMonth, openDateSet, selectedDateKey]);

  const locationLabel = meetingLocationLabel(selectedType);
  const headerMeta = `${durationMins} min · ${locationLabel}`;
  const tzNice = (clientTz || djTz || "America/New_York").replace(/_/g, " ");

  const validateCustom = () => {
    const fields = selectedType?.formFields || [];
    for (const f of fields) {
      if (!f.required) continue;
      const v = String(customAnswers[f.id] ?? "").trim();
      if (!v) return `Please fill in “${f.label}”`;
    }
    return "";
  };

  const book = async () => {
    if (!form.name.trim() || !form.email.trim() || !selectedSlot || !selectedType) return;
    if (!formConsent) {
      setError("Please agree to the Privacy Policy and Terms of Service.");
      return;
    }
    const customErr = validateCustom();
    if (customErr) {
      setError(customErr);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const formAnswers = (selectedType.formFields || []).map((f) => ({
        id: f.id,
        label: f.label,
        value: String(customAnswers[f.id] ?? "").trim(),
      }));
      const res = await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handle,
          meetingTypeId: selectedType.id,
          typeSlug: selectedType.slug,
          clientName: form.name.trim(),
          clientEmail: form.email.trim(),
          clientPhone: form.phone.trim(),
          date: selectedSlot.date,
          startTime: selectedSlot.startTime,
          notes: form.notes.trim(),
          title: selectedType.title,
          formAnswers,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Booking failed");
      setSubmitted(json);
    } catch (e) {
      setError(e.message || "Booking failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F5F5F7", fontFamily: BRAND_FONT, color: "#71717A" }}>
        Loading schedule…
      </div>
    );
  }

  if (error && !data) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F5F5F7", fontFamily: BRAND_FONT, padding: 24 }}>
        <div style={{ textAlign: "center", maxWidth: 400 }}>
          <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 8, color: "#1A1A2E" }}>Scheduler unavailable</div>
          <div style={{ color: "#71717A", fontSize: 14 }}>{error}</div>
        </div>
      </div>
    );
  }

  const inputStyle = {
    width: "100%",
    background: "#F4F4F8",
    border: "none",
    borderRadius: 14,
    padding: "14px 14px",
    color: "#1A1A2E",
    fontSize: 15,
    fontFamily: BRAND_FONT,
    outline: "none",
    boxSizing: "border-box",
  };

  const labelStyle = {
    fontSize: 11, fontWeight: 800, color: "#71717A", textTransform: "uppercase",
    letterSpacing: "0.08em", display: "block", marginBottom: 8,
  };

  const dayParts = (dateKey) => {
    try {
      const d = new Date(`${dateKey}T12:00:00`);
      return {
        weekday: d.toLocaleDateString("en-US", { weekday: "short" }),
        month: d.toLocaleDateString("en-US", { month: "short" }),
        day: String(d.getDate()),
      };
    } catch {
      return { weekday: "—", month: "", day: "" };
    }
  };

  const renderCustomField = (field) => {
    const value = customAnswers[field.id] ?? "";
    const setVal = (v) => setCustomAnswers((prev) => ({ ...prev, [field.id]: v }));
    const fieldId = `meet-field-${field.id}`;
    if (field.type === "textarea") {
      return <textarea id={fieldId} value={value} onChange={(e) => setVal(e.target.value)} rows={3} placeholder={field.placeholder || ""} style={{ ...inputStyle, resize: "vertical", minHeight: 88 }} />;
    }
    if (field.type === "select") {
      return (
        <select id={fieldId} value={value} onChange={(e) => setVal(e.target.value)} style={inputStyle}>
          <option value="">Select…</option>
          {(field.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    }
    const type = field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "email" ? "email" : field.type === "phone" ? "tel" : "text";
    return <input id={fieldId} type={type} value={value} onChange={(e) => setVal(e.target.value)} placeholder={field.placeholder || ""} style={inputStyle} />;
  };

  const showTypePicker = !selectedType && meetingTypes.length > 1;
  const pageTitle = selectedType?.title || settings.title || "Book a Meeting";
  const pageDesc = selectedType?.description
    || settings.description
    || `Pick a time that works for you. You'll join via ${locationLabel}. Times shown in ${tzNice}.`;

  const initials = (djName || "DJ").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const monthLabel = calMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const slotEndLabel = (slot) => {
    try {
      const startUtc = wallTimeToUtc(slot.date, slot.startTime, djTz);
      const endUtc = new Date(startUtc.getTime() + durationMins * 60000);
      const startTxt = formatInZone(startUtc, clientTz, { hour: "numeric", minute: "2-digit" });
      const endTxt = formatInZone(endUtc, clientTz, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
      return `${startTxt} – ${endTxt}`;
    } catch {
      return slot.clientLabel;
    }
  };

  const longDateLabel = (iso) => {
    try {
      return new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", {
        weekday: "long", month: "long", day: "numeric", year: "numeric",
      });
    } catch {
      return iso;
    }
  };

  const HeaderBar = () => (
    <div style={{
      background: brand,
      color: "#fff",
      padding: "14px 20px",
      paddingTop: "max(14px, env(safe-area-inset-top))",
    }}
    >
      <div style={{
        maxWidth: 920, margin: "0 auto", display: "flex", alignItems: "center",
        justifyContent: "space-between", gap: 16, flexWrap: "wrap",
      }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          {data?.djProfile?.logoPhoto ? (
            <img src={data.djProfile.logoPhoto} alt={`${djName} logo`} style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover", border: "2px solid rgba(255,255,255,0.3)" }} />
          ) : (
            <div style={{
              width: 40, height: 40, borderRadius: "50%", background: "rgba(255,255,255,0.18)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontWeight: 900, fontSize: 13, flexShrink: 0,
            }}
            >
              {initials}
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 16, letterSpacing: "-0.02em" }}>{djName}</div>
            <div style={{ fontSize: 12, opacity: 0.85, marginTop: 1 }}>Schedule through CuePoint</div>
          </div>
        </div>
        {selectedType && (
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            background: "rgba(255,255,255,0.14)", borderRadius: 999, padding: "7px 12px",
            fontSize: 12, fontWeight: 800, flexShrink: 0,
          }}
          >
            <span aria-hidden>⏱</span>
            {headerMeta}
          </div>
        )}
      </div>
    </div>
  );

  const Footer = () => (
    <PublicLegalFooter
      businessName={djName}
      email={data?.djProfile?.email}
      phone={data?.djProfile?.phone}
      extra="Meeting scheduling"
    />
  );

  return (
    <div style={{
      minHeight: "100vh", fontFamily: BRAND_FONT, background: "#F3F4F8",
      overflowX: "hidden",
    }}
    >
      <SkipToMain />
      <HeaderBar />

      <main id="main-content" style={{ maxWidth: 920, margin: "0 auto", padding: "28px 16px 20px", boxSizing: "border-box", width: "100%" }}>
        {error && data && (
          <div role="alert" aria-live="polite" style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#DC2626", borderRadius: 14, padding: "12px 14px", marginBottom: 16, fontSize: 13 }}>{error}</div>
        )}

        {submitted ? (
          <div style={{ background: "#fff", borderRadius: 20, border: "1px solid #E4E4E8", padding: 28, textAlign: "center", boxShadow: "0 8px 28px rgba(22,22,26,0.06)", maxWidth: 520, margin: "0 auto" }}>
            <div style={{
              width: 64, height: 64, borderRadius: "50%", background: brand + "18", border: `2px solid ${brand}`,
              margin: "0 auto 16px", display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 28, color: brand, fontWeight: 900,
            }}
            >✓</div>
            <div style={{ fontSize: 22, fontWeight: 900, marginBottom: 8, color: "#1A1A2E" }}>You're booked!</div>
            <div style={{ fontSize: 14, color: "#71717A", lineHeight: 1.7, marginBottom: 18 }}>
              {formatInZone(
                wallTimeToUtc(submitted.meeting.date, submitted.meeting.startTime, submitted.meeting.timezone || djTz),
                clientTz,
                { weekday: "short", month: "short", day: "numeric", timeZoneName: "short" }
              )}
              <br />with {submitted.djName}
              {submitted.meeting.title ? ` · ${submitted.meeting.title}` : ""}
            </div>
            <div style={{ background: "#F9F9FB", borderRadius: 14, padding: 16, textAlign: "left", fontSize: 13, color: "#71717A", lineHeight: 1.65, marginBottom: 16 }}>
              Check your email for confirmation + calendar invite.
              {submitted.meeting.location === "phone"
                ? " This one is a phone call."
                : submitted.meeting.meetLink
                  ? ` Your ${submitted.meeting.location === "zoom" ? "Zoom" : "Google Meet"} link is ready.`
                  : ` ${submitted.djName} will share how to join on your meeting page.`}
            </div>
            {submitted.meeting.meetLink && (
              <a href={submitted.meeting.meetLink} target="_blank" rel="noreferrer" style={{ display: "inline-block", background: brand, color: "#fff", textDecoration: "none", fontWeight: 700, borderRadius: 12, padding: "12px 20px", marginBottom: 12, marginRight: 8 }}>
                Join {submitted.meeting.location === "zoom" ? "Zoom" : submitted.meeting.location === "phone" ? "call" : "Google Meet"}
              </a>
            )}
            <a href={`#/m/${submitted.meeting.id}/${submitted.meeting.joinToken}`} style={{ display: "inline-block", background: submitted.meeting.meetLink ? "#fff" : brand, color: submitted.meeting.meetLink ? brand : "#fff", border: submitted.meeting.meetLink ? `1.5px solid ${brand}` : "none", textDecoration: "none", fontWeight: 700, borderRadius: 12, padding: "12px 20px", marginBottom: 12 }}>
              Open meeting page
            </a>
            <div>
              <a href={submitted.meeting.googleCalendarUrl} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: brand, fontWeight: 700 }}>Add to Google Calendar</a>
            </div>
          </div>
        ) : showTypePicker ? (
          <>
            <div style={{ textAlign: "center", marginBottom: 22 }}>
              <h1 style={{ fontSize: 32, fontWeight: 900, color: "#16161A", letterSpacing: "-0.03em", margin: "0 0 8px" }}>Choose a meeting</h1>
              <p style={{ fontSize: 15, color: "#6B7280", margin: 0, lineHeight: 1.55 }}>Pick the type of meeting you’d like to book.</p>
            </div>
            <div style={{ display: "grid", gap: 12, maxWidth: 560, margin: "0 auto" }}>
              {meetingTypes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTypeId(t.id)}
                  style={{
                    textAlign: "left", background: "#fff", border: "1px solid #E4E4E8", borderRadius: 18,
                    padding: "18px 16px", cursor: "pointer", fontFamily: BRAND_FONT,
                    boxShadow: "0 4px 16px rgba(22,22,26,0.04)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
                    <div>
                      <div style={{ fontWeight: 900, fontSize: 17, color: "#1A1A2E", marginBottom: 4 }}>{t.title}</div>
                      {t.description && <div style={{ fontSize: 13, color: "#71717A", lineHeight: 1.5 }}>{t.description}</div>}
                    </div>
                    <div style={{
                      flexShrink: 0, background: brand + "14", color: brand, fontWeight: 800, fontSize: 12,
                      borderRadius: 999, padding: "6px 10px",
                    }}
                    >
                      {t.durationMins} min
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </>
        ) : !selectedType ? (
          <div style={{ background: "#fff", borderRadius: 16, padding: 24, textAlign: "center", color: "#71717A" }}>
            No meeting types are available right now.
          </div>
        ) : step === "details" && selectedSlot ? (
          <>
            <button
              type="button"
              onClick={() => setStep("pick")}
              style={{
                background: "none", border: "none", color: brand, fontWeight: 800, fontSize: 14,
                cursor: "pointer", fontFamily: BRAND_FONT, padding: 0, marginBottom: 14,
              }}
            >
              ‹ Change time
            </button>
            <h1 style={{ fontSize: 32, fontWeight: 900, color: "#16161A", letterSpacing: "-0.03em", margin: "0 0 22px" }}>
              Your details
            </h1>
            <div style={{
              display: "grid",
              gridTemplateColumns: isNarrow ? "1fr" : "1.15fr 0.85fr",
              gap: 18,
              alignItems: "start",
            }}
            >
              <div style={{
                background: "#fff", borderRadius: 20, border: "1px solid #E8E8EE",
                padding: "22px 20px", boxShadow: "0 8px 28px rgba(22,22,26,0.05)",
              }}
              >
                <div style={{ display: "grid", gap: 16 }}>
                  <div>
                    <label htmlFor="meet-name" style={labelStyle}>Name</label>
                    <input id="meet-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} style={{ ...inputStyle, background: "#fff", border: "1px solid #E4E4E8" }} placeholder="Full name" autoComplete="name" />
                  </div>
                  <div>
                    <label htmlFor="meet-email" style={labelStyle}>Email</label>
                    <input id="meet-email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} style={{ ...inputStyle, background: "#fff", border: "1px solid #E4E4E8" }} placeholder="you@email.com" autoComplete="email" />
                  </div>
                  <div>
                    <label htmlFor="meet-phone" style={labelStyle}>Phone (optional)</label>
                    <input id="meet-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} style={{ ...inputStyle, background: "#fff", border: "1px solid #E4E4E8" }} placeholder="(555) 555-5555" autoComplete="tel" />
                  </div>
                  {(selectedType.formFields || []).map((field) => (
                    <div key={field.id}>
                      <label htmlFor={`meet-field-${field.id}`} style={labelStyle}>{field.label}{field.required ? " *" : ""}</label>
                      {renderCustomField(field)}
                    </div>
                  ))}
                  <div>
                    <label htmlFor="meet-notes" style={labelStyle}>What&apos;s the call about?</label>
                    <textarea
                      id="meet-notes"
                      value={form.notes}
                      onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                      rows={4}
                      style={{
                        ...inputStyle, background: "#fff", border: "1px solid #E4E4E8",
                        resize: "vertical", minHeight: 110, lineHeight: 1.5,
                        whiteSpace: "pre-wrap", wordBreak: "break-word",
                      }}
                      placeholder="Event type, date, venue..."
                    />
                  </div>
                  <FormConsent id="meet-consent" checked={formConsent} onChange={setFormConsent} />
                  <button
                    type="button"
                    disabled={saving || !form.name.trim() || !form.email.trim() || !formConsent}
                    onClick={book}
                    style={{
                      background: saving || !form.name.trim() || !form.email.trim() || !formConsent ? "#E4E4E8" : brand,
                      color: saving || !form.name.trim() || !form.email.trim() || !formConsent ? "#3F3F46" : "#fff",
                      border: "none", borderRadius: 14, padding: "15px 18px", fontWeight: 800, fontSize: 15,
                      cursor: saving || !form.name.trim() || !form.email.trim() || !formConsent ? "not-allowed" : "pointer",
                      fontFamily: BRAND_FONT, width: "100%",
                    }}
                  >
                    {saving ? "Booking…" : "Confirm booking"}
                  </button>
                </div>
              </div>

              <div style={{
                background: "#fff", borderRadius: 20, border: "1px solid #E8E8EE",
                padding: "20px 18px", boxShadow: "0 8px 28px rgba(22,22,26,0.05)",
              }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.1em", color: "#8E8E93", marginBottom: 10 }}>MEETING</div>
                <div style={{ fontWeight: 900, fontSize: 18, color: "#16161A", marginBottom: 16, letterSpacing: "-0.02em" }}>
                  Call with {djName}
                </div>
                <div style={{ display: "grid", gap: 12, fontSize: 14, color: "#4B5563" }}>
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <span aria-hidden>📅</span>
                    <span>{longDateLabel(selectedSlot.date)}</span>
                  </div>
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <span aria-hidden>🕒</span>
                    <span>{slotEndLabel(selectedSlot)}</span>
                  </div>
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <span aria-hidden>📹</span>
                    <span>{locationLabel}</span>
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            {meetingTypes.length > 1 && !typeSlugProp && (
              <button
                type="button"
                onClick={() => { setSelectedTypeId(null); setSelectedSlot(null); setSelectedDateKey(""); setStep("pick"); }}
                style={{ background: "none", border: "none", color: brand, fontWeight: 800, fontSize: 13, cursor: "pointer", fontFamily: BRAND_FONT, padding: 0, marginBottom: 10 }}
              >
                ‹ All meeting types
              </button>
            )}
            <div style={{ textAlign: "center", marginBottom: 22 }}>
              <h1 style={{ fontSize: isNarrow ? 28 : 34, fontWeight: 900, color: "#16161A", letterSpacing: "-0.03em", margin: "0 0 10px" }}>
                {pageTitle}
              </h1>
              <p style={{ fontSize: 15, color: "#6B7280", margin: "0 auto", lineHeight: 1.55, maxWidth: 520 }}>
                {pageDesc}
              </p>
            </div>

            <div style={{
              background: "#fff", borderRadius: 22, border: "1px solid #E8E8EE",
              boxShadow: "0 10px 36px rgba(22,22,26,0.06)",
              display: "grid",
              gridTemplateColumns: isNarrow ? "1fr" : "1fr 1fr",
              overflow: "hidden",
            }}
            >
              {/* Calendar */}
              <div style={{ padding: "22px 20px", borderRight: isNarrow ? "none" : "1px solid #EEEFF3", borderBottom: isNarrow ? "1px solid #EEEFF3" : "none" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}
                    style={{
                      width: 36, height: 36, borderRadius: 10, border: "1px solid #E4E4E8",
                      background: "#fff", cursor: "pointer", fontSize: 18, color: "#16161A",
                    }}
                  >
                    ‹
                  </button>
                  <div style={{ fontWeight: 900, fontSize: 16, color: "#16161A" }}>{monthLabel}</div>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}
                    style={{
                      width: 36, height: 36, borderRadius: 10, border: "1px solid #E4E4E8",
                      background: "#fff", cursor: "pointer", fontSize: 18, color: "#16161A",
                    }}
                  >
                    ›
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 6 }}>
                  {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((d) => (
                    <div key={d} style={{ textAlign: "center", fontSize: 10, fontWeight: 800, color: "#9CA3AF", letterSpacing: "0.04em", padding: "4px 0" }}>{d}</div>
                  ))}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
                  {calendarCells.map((cell) => {
                    if (cell.empty) return <div key={cell.key} />;
                    return (
                      <button
                        key={cell.key}
                        type="button"
                        disabled={!cell.open}
                        onClick={() => {
                          if (!cell.open) return;
                          setSelectedDateKey(cell.iso);
                          setSelectedSlot(null);
                          setError("");
                        }}
                        style={{
                          aspectRatio: "1", borderRadius: "50%", border: "none",
                          cursor: cell.open ? "pointer" : "default",
                          background: cell.selected ? brand : "transparent",
                          color: cell.selected ? "#fff" : cell.open ? brand : "#D1D5DB",
                          fontWeight: cell.selected || cell.open ? 800 : 500,
                          fontSize: 14, fontFamily: BRAND_FONT,
                        }}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
                {daysForClient.length === 0 && (
                  <div style={{ fontSize: 13, color: "#71717A", marginTop: 16 }}>
                    No open times in the next {settings.daysAhead} days.
                  </div>
                )}
              </div>

              {/* Times */}
              <div style={{ padding: "22px 20px", display: "flex", flexDirection: "column", minHeight: isNarrow ? 280 : 360 }}>
                {selectedDay ? (
                  <>
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ fontWeight: 900, fontSize: 17, color: "#16161A" }}>
                        {new Date(`${selectedDay.dateKey}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
                      </div>
                      <div style={{ fontSize: 13, color: "#8E8E93", marginTop: 4, fontWeight: 600 }}>
                        {selectedDay.slots.length} open time{selectedDay.slots.length === 1 ? "" : "s"} · {durationMins} min
                      </div>
                    </div>
                    <div style={{
                      display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, flex: 1,
                      alignContent: "start", overflowY: "auto", maxHeight: isNarrow ? 280 : 340,
                    }}
                    >
                      {selectedDay.slots.map((slot) => {
                        const active = selectedSlot?.startTime === slot.startTime && selectedSlot?.date === slot.date;
                        return (
                          <button
                            key={`${slot.date}-${slot.startTime}`}
                            type="button"
                            onClick={() => { setSelectedSlot(slot); setError(""); }}
                            style={{
                              padding: "12px 10px", borderRadius: 12, cursor: "pointer", fontFamily: BRAND_FONT,
                              border: `1.5px solid ${active ? brand : brand + "55"}`,
                              background: active ? brand : "#fff",
                              color: active ? "#fff" : brand,
                              fontWeight: 800, fontSize: 14, textAlign: "center",
                            }}
                          >
                            {slot.clientLabel}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      disabled={!selectedSlot}
                      onClick={() => selectedSlot && setStep("details")}
                      style={{
                        marginTop: 16, width: "100%", border: "none", borderRadius: 14,
                        padding: "15px 16px", fontWeight: 800, fontSize: 15, fontFamily: BRAND_FONT,
                        cursor: selectedSlot ? "pointer" : "not-allowed",
                        background: selectedSlot ? "#1F2937" : "#E5E7EB",
                        color: selectedSlot ? "#fff" : "#9CA3AF",
                      }}
                    >
                      {selectedSlot ? `Continue · ${selectedSlot.clientLabel}` : "Select a time"}
                    </button>
                  </>
                ) : (
                  <div style={{ color: "#8E8E93", fontSize: 14, paddingTop: 24 }}>
                    Select an open day on the calendar.
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        <Footer />
      </main>
    </div>
  );
}


export function StandaloneMeetingJoinPage({ meetingId, token }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [payload, setPayload] = useState(null);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [schedData, setSchedData] = useState(null);
  const [selectedDateKey, setSelectedDateKey] = useState("");
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [saving, setSaving] = useState(false);
  const clientTz = useMemo(() => getBrowserTimeZone(), []);

  const load = async () => {
    try {
      const res = await fetch(`/api/meetings?meetingId=${encodeURIComponent(meetingId)}&token=${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Meeting not found");
      setPayload(json);
      setError("");
      setLoading(false);
    } catch (e) {
      setError(e.message || "Meeting not found");
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [meetingId, token]);

  const openReschedule = async () => {
    if (!payload?.scheduleHandle) {
      setError("Reschedule unavailable");
      return;
    }
    setRescheduleOpen(true);
    setError("");
    try {
      const res = await fetch(`/api/meetings?handle=${encodeURIComponent(payload.scheduleHandle)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not load open times");
      setSchedData(json);
    } catch (e) {
      setError(e.message || "Could not load open times");
    }
  };

  const djTz = payload?.timezone || schedData?.settings?.timezone || "America/New_York";
  const settings = { ...DEFAULT_MEETING_SETTINGS, ...(schedData?.settings || {}) };

  const flatSlots = useMemo(() => {
    if (!schedData) return [];
    const out = [];
    const start = new Date();
    start.setHours(12, 0, 0, 0);
    const days = Number(settings.daysAhead) || 30;
    const durationOverride =
      Number(payload?.meeting?.durationMins) || Number(settings.durationMins) || 30;
    for (let i = 0; i < days; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const ds = dateStr(d);
      if (isBlockedDate(schedData.blockedDates, ds, DJ_RAY_BUSINESS_ID)) continue;
      const slots = slotsForDate(
        ds,
        settingsForType(
          settings,
          (settings.meetingTypes || []).find((t) => String(t.id) === String(payload?.meeting?.meetingTypeId))
            || (settings.meetingTypes || []).find((t) => t.title && t.title === payload?.meeting?.meetingTypeTitle)
        ),
        schedData.meetings,
        schedData.bookedEventDates,
        durationOverride
      );
      for (const s of slots) out.push({ date: ds, ...s });
    }
    return out;
  }, [schedData, settings, payload?.meeting?.durationMins]);

  const daysForClient = useMemo(
    () => groupSlotsForClient(flatSlots, djTz, clientTz),
    [flatSlots, djTz, clientTz]
  );
  const selectedDay = daysForClient.find((d) => d.dateKey === selectedDateKey) || null;

  const confirmReschedule = async () => {
    if (!selectedSlot) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/meetings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meetingId,
          token,
          action: "reschedule",
          date: selectedSlot.date,
          startTime: selectedSlot.startTime,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Reschedule failed");
      setPayload((p) => ({ ...p, meeting: { ...p.meeting, ...json.meeting } }));
      setRescheduleOpen(false);
      setSelectedSlot(null);
      setSelectedDateKey("");
    } catch (e) {
      setError(e.message || "Reschedule failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F5F5F7", fontFamily: BRAND_FONT, color: "#71717A" }}>
        Loading meeting…
      </div>
    );
  }

  if ((error && !payload) || !payload) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F5F5F7", fontFamily: BRAND_FONT, padding: 24 }}>
        <div style={{ textAlign: "center", color: "#71717A" }}>{error || "Meeting not found"}</div>
      </div>
    );
  }

  const m = payload.meeting;
  const brand = payload.djProfile?.brandColor || BRAND_ACCENT;
  const djName = payload.djProfile?.businessName || payload.djProfile?.djName || "Your DJ";
  const whenLabel = formatInZone(
    wallTimeToUtc(m.date, m.startTime, m.timezone || djTz),
    clientTz,
    { weekday: "short", month: "short", day: "numeric", timeZoneName: "short" }
  );

  return (
    <div style={{ minHeight: "100vh", background: "#F5F5F7", fontFamily: BRAND_FONT, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ width: "100%", maxWidth: 520, background: "#fff", borderRadius: 18, border: "1px solid #E4E4E8", padding: 28, textAlign: "center" }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: brand, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 10 }}>CuePoint Meeting</div>
        <div style={{ fontSize: 22, fontWeight: 900, color: "#1A1A2E", marginBottom: 8 }}>{m.title || "Meeting"}</div>
        <div style={{ fontSize: 14, color: "#71717A", lineHeight: 1.7, marginBottom: 20 }}>
          with {djName}<br />
          {whenLabel}
          {m.status === "cancelled" && <div style={{ color: "#DC2626", fontWeight: 700, marginTop: 8 }}>Cancelled</div>}
        </div>

        {error && (
          <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#DC2626", borderRadius: 10, padding: "10px 14px", marginBottom: 12, fontSize: 13 }}>{error}</div>
        )}

        {m.status !== "cancelled" && m.meetLink ? (
          <a href={m.meetLink} target="_blank" rel="noreferrer" style={{ display: "block", background: brand, color: "#fff", textDecoration: "none", fontWeight: 800, borderRadius: 12, padding: "14px 18px", marginBottom: 12 }}>
            Join {m.location === "zoom" ? "Zoom" : m.location === "phone" ? "call" : "Google Meet"}
          </a>
        ) : m.status !== "cancelled" ? (
          <div style={{ background: "#F9F9FB", borderRadius: 12, padding: 16, fontSize: 13, color: "#71717A", lineHeight: 1.65, marginBottom: 12 }}>
            {m.location === "phone"
              ? "This meeting is a phone call. The host will use the number from the booking."
              : m.location === "zoom"
                ? "The Zoom link isn’t attached yet. This page updates once it’s ready."
                : "The Google Meet link isn’t attached yet. This page updates once it’s ready."}
          </div>
        ) : null}

        {m.googleCalendarUrl && m.status !== "cancelled" && (
          <a href={m.googleCalendarUrl} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: brand, fontWeight: 700, display: "inline-block", marginBottom: 14 }}>
            Add to Google Calendar
          </a>
        )}

        {m.status !== "cancelled" && !rescheduleOpen && (
          <div>
            <button type="button" onClick={openReschedule}
              style={{ marginTop: 8, background: "#fff", border: `1.5px solid ${brand}`, color: brand, borderRadius: 10, padding: "10px 16px", fontWeight: 700, cursor: "pointer", fontFamily: BRAND_FONT, fontSize: 13 }}>
              Reschedule
            </button>
          </div>
        )}

        {rescheduleOpen && (
          <div style={{ marginTop: 18, textAlign: "left", borderTop: "1px solid #E4E4E8", paddingTop: 16 }}>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10, color: "#1A1A2E" }}>Pick a new time</div>
            <div style={{ fontSize: 12, color: "#A1A1AA", marginBottom: 10 }}>Times shown in {clientTz.replace(/_/g, " ")}</div>
            {!schedData ? (
              <div style={{ fontSize: 13, color: "#71717A" }}>Loading open times…</div>
            ) : (
              <>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                  {daysForClient.map((day) => (
                    <button key={day.dateKey} type="button" onClick={() => { setSelectedDateKey(day.dateKey); setSelectedSlot(null); }}
                      style={{ padding: "8px 10px", borderRadius: 8, border: `1.5px solid ${selectedDateKey === day.dateKey ? brand : "#E4E4E8"}`, background: selectedDateKey === day.dateKey ? brand + "14" : "#F9F9FB", color: selectedDateKey === day.dateKey ? brand : "#1A1A2E", fontWeight: 700, fontSize: 11, cursor: "pointer", fontFamily: BRAND_FONT }}>
                      {day.label}
                    </button>
                  ))}
                </div>
                {selectedDay && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                    {selectedDay.slots.map((slot) => (
                      <button key={`${slot.date}-${slot.startTime}`} type="button" onClick={() => setSelectedSlot(slot)}
                        style={{ padding: "8px 12px", borderRadius: 8, border: `1.5px solid ${selectedSlot?.startTime === slot.startTime && selectedSlot?.date === slot.date ? brand : "#E4E4E8"}`, background: selectedSlot?.startTime === slot.startTime && selectedSlot?.date === slot.date ? brand + "14" : "#F9F9FB", color: selectedSlot?.startTime === slot.startTime && selectedSlot?.date === slot.date ? brand : "#1A1A2E", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: BRAND_FONT }}>
                        {slot.clientLabel}
                      </button>
                    ))}
                  </div>
                )}
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" disabled={!selectedSlot || saving} onClick={confirmReschedule}
                    style={{ flex: 1, background: !selectedSlot || saving ? "#E4E4E8" : brand, color: !selectedSlot || saving ? "#A1A1AA" : "#fff", border: "none", borderRadius: 10, padding: "11px 14px", fontWeight: 800, cursor: !selectedSlot || saving ? "not-allowed" : "pointer", fontFamily: BRAND_FONT }}>
                    {saving ? "Saving…" : "Confirm new time"}
                  </button>
                  <button type="button" onClick={() => setRescheduleOpen(false)}
                    style={{ background: "#fff", border: "1px solid #E4E4E8", borderRadius: 10, padding: "11px 14px", fontWeight: 700, cursor: "pointer", fontFamily: BRAND_FONT }}>
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <div style={{ marginTop: 22, fontSize: 11, color: "#A1A1AA" }}>Powered by CuePoint Planning</div>
      </div>
    </div>
  );
}


export default MeetingSchedule;
