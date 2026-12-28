import { extractEquipmentTagId } from "./nfcScan.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(extractEquipmentTagId("https://cuepointplanning.com/t/abcdefghjk") === "abcdefghjk", "https tag url");
assert(extractEquipmentTagId("cuepoint://t/abcdefghjk") === "abcdefghjk", "legacy app scheme");
assert(extractEquipmentTagId("#/equipment-tag/abcdefghjk/work") === "abcdefghjk", "in-app hash");
assert(extractEquipmentTagId("not a tag") == null, "unrelated text");

console.log("nfcScan tests passed");
