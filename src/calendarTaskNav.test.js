import { calendarReminderOpenTarget } from "./calendarTaskNav.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(calendarReminderOpenTarget({ kind: "charging" }).section === "equipment", "charging opens equipment");
assert(calendarReminderOpenTarget({ kind: "wardrobe" }).section === "wardrobe", "wardrobe opens wardrobe");

const linkedTodo = calendarReminderOpenTarget({ kind: "custom", todoId: 9, eventId: 101 });
assert(linkedTodo.type === "event" && linkedTodo.eventId === "101", "linked custom to-do opens its event");

const loneTodo = calendarReminderOpenTarget({ kind: "custom", todoId: 9 });
assert(loneTodo.type === "todo" && loneTodo.todoId === 9, "unlinked custom to-do opens the task");

const leadTodo = calendarReminderOpenTarget({ kind: "todo", leadId: 44 });
assert(leadTodo.type === "lead" && leadTodo.leadId === "44", "lead to-do opens that lead");

const leadWithEvent = calendarReminderOpenTarget({ kind: "todo", leadId: 44, eventId: 101 });
assert(leadWithEvent.type === "event" && leadWithEvent.eventId === "101", "lead to-do with event opens the event");

assert(calendarReminderOpenTarget({ kind: "todo" }).section === "leads", "lead to-do without id still opens Leads");

console.log("calendarTaskNav tests passed");
