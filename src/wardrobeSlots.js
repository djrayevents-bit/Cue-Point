/** Map wardrobe categories onto outfit-mixer slots. */

export const OUTFIT_SLOTS = [
  { id: "outer", label: "Outer layer" },
  { id: "top", label: "Top" },
  { id: "bottom", label: "Bottom" },
  { id: "shoes", label: "Shoes" },
  { id: "accessory", label: "Accessories" },
];

export const WARDROBE_LOCATIONS = [
  "Closet",
  "Gig bag",
  "Van / Vehicle",
  "At the Cleaners",
  "Other",
];

export const WARDROBE_READY_STATUS = "Clean & Ready";

const CATEGORY_SLOT = {
  "Suit Jacket": "outer",
  Vest: "outer",
  "Dress Shirt": "top",
  Pants: "bottom",
  Shoes: "shoes",
  Tie: "accessory",
  "Bow Tie": "accessory",
  Belt: "accessory",
  Accessories: "accessory",
  "Full Outfit": "top",
  Other: "accessory",
};

export const slotForItem = (item) => {
  if (item?.slot && OUTFIT_SLOTS.some((s) => s.id === item.slot)) return item.slot;
  const cat = String(item?.category || "").trim();
  if (CATEGORY_SLOT[cat]) return CATEGORY_SLOT[cat];
  const name = `${item?.name || ""} ${cat}`.toLowerCase();
  if (/\b(jacket|coat|blazer|tuxedo)\b/.test(name)) return "outer";
  if (/\b(shirt|polo|tee|top)\b/.test(name)) return "top";
  if (/\b(pant|trouser|jean|short)\b/.test(name)) return "bottom";
  if (/\b(shoe|boot|loafer|sneaker)\b/.test(name)) return "shoes";
  return "accessory";
};

export const itemsForSlot = (wardrobe, slot, { includeDirty = false } = {}) =>
  (wardrobe || []).filter((item) => {
    if (slotForItem(item) !== slot) return false;
    if (includeDirty) return true;
    return String(item.status || WARDROBE_READY_STATUS) === WARDROBE_READY_STATUS;
  });

export const isCleanStatus = (status) => String(status || WARDROBE_READY_STATUS) === WARDROBE_READY_STATUS;
