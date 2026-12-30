/** Freeze the contract text and parties at signing so later edits cannot rewrite what was signed. */

export function contractIsSigned(contract) {
  if (!contract) return false;
  return contract.status === "Signed" || !!contract.signedBy || !!contract.signed;
}

export function contractWasSent(contract) {
  if (!contract) return false;
  if (contractIsSigned(contract)) return true;
  if (contract.sent) return true;
  const status = String(contract.status || "Draft");
  return status !== "Draft";
}

export function freezeContractSnapshot(contract, extras = {}) {
  if (!contract || typeof contract !== "object") return contract;
  if (contract.signedSnapshot && typeof contract.signedSnapshot === "object" && contract.signedSnapshot.filledBody != null) {
    return contract;
  }
  const filledBody = extras.filledBody != null
    ? extras.filledBody
    : (contract.filledBody || contract.content || "");
  return {
    ...contract,
    signedSnapshot: {
      filledBody,
      name: contract.name || contract.title || "Contract",
      client: extras.client || contract.client || "",
      email: contract.email || contract.clientEmail || "",
      event: contract.event || contract.eventName || "",
      eventDate: contract.eventDate || "",
      value: contract.value ?? contract.total ?? null,
      headerConfig: contract.headerConfig || null,
      signedBy: extras.signedBy || contract.signedBy || null,
      signedAt: extras.signedAt || contract.signedAt || contract.signedDate || contract.signed || null,
      signatureData: extras.signatureData !== undefined ? extras.signatureData : (contract.signatureData || null),
      djSigned: extras.djSigned != null ? extras.djSigned : !!contract.djSigned,
      djSignedBy: extras.djSignedBy || contract.djSignedBy || null,
      djSignedDate: extras.djSignedDate || contract.djSignedDate || null,
      ownerSignature: extras.ownerSignature || contract.ownerSignature || null,
      clientSignature: extras.clientSignature || contract.clientSignature || null,
      snapshotHash: extras.snapshotHash || contract.ownerSignature?.snapshotHash || contract.clientSignature?.snapshotHash || null,
      frozenAt: extras.frozenAt || new Date().toISOString(),
    },
  };
}

export function contractBodyForPdf(contract) {
  const snap = contract?.signedSnapshot;
  if (snap && typeof snap === "object" && snap.filledBody != null && String(snap.filledBody).length) {
    return String(snap.filledBody);
  }
  return String(contract?.filledBody || contract?.content || contract?.name || "");
}

export function contractViewForPdf(contract) {
  if (!contract) return null;
  const snap = contract.signedSnapshot && typeof contract.signedSnapshot === "object"
    ? contract.signedSnapshot
    : null;
  const signed = contractIsSigned(contract);
  return {
    id: contract.id,
    name: (snap?.name || contract.name || contract.title || "Contract"),
    status: contract.status || "Draft",
    signed,
    draft: !signed,
    client: snap?.client || contract.client || "",
    email: snap?.email || contract.email || contract.clientEmail || "",
    event: snap?.event || contract.event || contract.eventName || "",
    eventDate: snap?.eventDate || contract.eventDate || "",
    value: snap?.value ?? contract.value ?? contract.total ?? null,
    filledBody: contractBodyForPdf(contract),
    usedSnapshot: !!(snap && snap.filledBody != null),
    signedBy: snap?.signedBy || contract.signedBy || null,
    signedAt: snap?.signedAt || contract.signedAt || contract.signedDate || contract.signed || null,
    signatureData: snap?.signatureData || contract.signatureData || null,
    djSigned: snap?.djSigned != null ? !!snap.djSigned : !!contract.djSigned,
    djSignedBy: snap?.djSignedBy || contract.djSignedBy || null,
    djSignedDate: snap?.djSignedDate || contract.djSignedDate || null,
    ownerSignature: snap?.ownerSignature || contract.ownerSignature || null,
    clientSignature: snap?.clientSignature || contract.clientSignature || null,
    snapshotHash: snap?.snapshotHash || contract.ownerSignature?.snapshotHash || contract.clientSignature?.snapshotHash || null,
    headerConfig: snap?.headerConfig || contract.headerConfig || null,
    sent: contract.sent || null,
  };
}
