import {
  isPartnerUser,
  ownerEventFromPartnerRequest,
  partnerRequestBusinessId,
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

console.log("partnerAccess tests passed");
