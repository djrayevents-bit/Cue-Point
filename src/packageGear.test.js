import {
  assignGearIdsToEquipment,
  packageForEvent,
  packageGearIds,
  withPackageGear,
} from "./packageGear.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const packages = [
  { id: "gold", name: "Gold Package", equipmentIds: [10, 11] },
  { id: 2, name: "Silver Package", equipmentIds: ["20"] },
];

assert(packageGearIds(packages[0]).join(",") === "10,11", "package gear ids stringify");
assert(packageForEvent({ packageId: "gold" }, packages)?.name === "Gold Package", "match package by id");
assert(packageForEvent({ package: "Silver Package" }, packages)?.id === 2, "match package by name");

const packed = withPackageGear({ id: 1, packageId: "gold", gearIds: [11, 99] }, packages);
assert(packed.gearIds.map(String).join(",") === "11,99,10", "withPackageGear appends missing package gear");

const untouched = withPackageGear({ id: 2, gearIds: [5] }, packages);
assert(untouched.gearIds.join(",") === "5", "events without a package keep existing gear");

const assigned = assignGearIdsToEquipment(
  [{ id: 10, assignedEventIds: [] }, { id: 11, assignedEventIds: [1] }, { id: 12, assignedEventIds: [] }],
  1,
  ["10", "11"]
);
assert(assigned[0].assignedEventIds.includes(1), "assigns package gear onto equipment");
assert(assigned[1].assignedEventIds.filter((id) => String(id) === "1").length === 1, "does not duplicate assignment");
assert((assigned[2].assignedEventIds || []).length === 0, "leaves unrelated equipment alone");

console.log("packageGear tests passed");
