/** Where a dashboard calendar reminder should open. */

export function calendarReminderOpenTarget(reminder) {
  if (!reminder) return null;
  if (reminder.kind === "charging") return { type: "section", section: "equipment" };
  if (reminder.kind === "wardrobe") return { type: "section", section: "wardrobe" };
  if (reminder.kind === "notifications") {
    return { type: "section", section: reminder.label?.includes("invoice") ? "financials" : "templates" };
  }
  if (reminder.kind === "custom") {
    if (reminder.eventId != null && reminder.eventId !== "") {
      return { type: "event", eventId: String(reminder.eventId) };
    }
    if (reminder.todoId != null && reminder.todoId !== "") {
      return { type: "todo", todoId: reminder.todoId };
    }
    return null;
  }
  if (reminder.kind === "todo") {
    if (reminder.eventId != null && reminder.eventId !== "") {
      return { type: "event", eventId: String(reminder.eventId) };
    }
    if (reminder.leadId != null && reminder.leadId !== "") {
      return { type: "lead", leadId: String(reminder.leadId) };
    }
    return { type: "section", section: "leads" };
  }
  return null;
}
