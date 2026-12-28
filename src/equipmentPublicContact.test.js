import { DEFAULT_PUBLIC_CONTACT, normalizePublicContact, publicContactFromRpc } from "./equipmentPublicContact.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const blank = normalizePublicContact({});
assert(blank.businessName === DEFAULT_PUBLIC_CONTACT.businessName, "placeholder business name");
assert(blank.message === "If found, please contact us.", "placeholder found message");
assert(blank.showItemLabel === false, "item label stays off by default");

const rpc = publicContactFromRpc({
  business_name: "CuePoint Events",
  phone: "555-0100",
  email: "hello@example.com",
  message: "Please call.",
  logo_url: "https://example.com/logo.png",
  item_label: "Speaker",
});
assert(rpc.businessName === "CuePoint Events" && rpc.itemLabel === "Speaker", "rpc fields map to the public page");
assert(!("status" in rpc) && !("reservations" in rpc), "public contact has no private inventory fields");

console.log("equipmentPublicContact tests passed");
