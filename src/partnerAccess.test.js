import {
  isPartnerUser,
  ownerEventFromPartnerRequest,
  partnerRequestBusinessId,
  snapshotFromOwnerEvent,
  userRole,
} from "./partnerAccess.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(userRole({ app_metadata: { role: "partner" }, role: "authenticated" }) === "partner", "role comes from app_metadata");
assert(userRole({ role: "partner" }) === "", "top-level role is ignored");
assert(isPartnerUser({ app_metadata: { role: "partner" } }), "partner metadata is recognized");
assert(!isPartnerUser({ user_metadata: { role: "partner" } }), "user_metadata cannot grant partner role");

assert(partnerRequestBusinessId({ event_type: "Rental" }) === "biz_rentals", "rental submissions default to Rentals & Productions");
assert(partnerRequestBusinessId({ event_type: "Production" }) === "biz_rentals", "production submissions default to Rentals & Productions");
assert(partnerRequestBusinessId({ event_type: "Wedding" }) === "biz_dj_ray", "DJ event submissions stay on DJ Ray Events");

const rentalEvent = ownerEventFromPartnerRequest({ id: "abc", event_name: "Uplights", event_type: "Rental" });
assert(rentalEvent.businessId === "biz_rentals", "converted rental keeps Rentals business");
assert(rentalEvent.id === "evt_partner_abc", "converted id is stable");

const wedding = ownerEventFromPartnerRequest({ id: "def", event_name: "Smith", event_type: "Wedding" });
assert(wedding.businessId === "biz_dj_ray", "converted wedding uses DJ Ray Events");

const ownerEvent = {
  id: 44,
  name: "Chen Wedding",
  client: "Ava Chen",
  clientEmail: "ava@example.com",
  clientPhone: "4015550100",
  notes: "Do not share this",
  date: "2026-08-15",
};
const hidden = snapshotFromOwnerEvent(ownerEvent);
assert(hidden.client_email === "", "partner snapshot hides client email by default");
assert(hidden.client_phone === "", "partner snapshot hides client phone by default");
assert(hidden.notes === "", "partner snapshot hides internal notes by default");
assert(hidden.client_name === "Ava Chen", "partner snapshot still includes client name");
const shared = snapshotFromOwnerEvent(ownerEvent, { shareClientEmail: true, shareClientPhone: true, shareInternalNotes: true });
assert(shared.client_email === "ava@example.com", "owner can opt in to share email");
assert(shared.notes === "Do not share this", "owner can opt in to share notes");

console.log("partnerAccess tests passed");
