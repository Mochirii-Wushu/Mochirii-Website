export const pages = {
  Route: ["Waypoint", "Region", "Category", "Route notes"],
  Build: ["Loadout", "Weapons and gear", "Inner ways and mystic skills", "Combo sequence"],
  Progression: ["Material or Sheathbound goal", "On hand", "Target"],
  Attempts: ["Reforge or melody", "Attempts since last reset", "Your limit"],
  Practice: ["Deflect or defense drill", "Trials", "Successful attempts", "Latency estimate (ms)", "Stagger notes"],
  Arena: ["Season", "Format (1v1 or 3v3)", "Result", "Review notes"],
  Event: ["Event", "Start (SGT)", "Role", "Preparation and callouts"],
};
export type Page = keyof typeof pages;
export type Note = { page: Page; patch: string; fields: string[]; done: boolean; pinned: boolean };
export const pageNames = Object.keys(pages) as Page[];

export function isNumberField(page: Page, index: number) {
  if (page === "Practice") return index > 0 && index <= 3;
  return (page === "Progression" || page === "Attempts") && index > 0;
}

function safeText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max && !/[\p{Cc}\p{Cf}]/u.test(value);
}

export function validNote(note: Note) {
  return !!note && Object.keys(note).sort().join(",") === "done,fields,page,patch,pinned" &&
    pageNames.includes(note.page) && typeof note.done === "boolean" && typeof note.pinned === "boolean" &&
    safeText(note.patch, 40) && !!note.patch.trim() &&
    Array.isArray(note.fields) && note.fields.length === pages[note.page].length &&
    note.fields.every((value, i) => safeText(value, 180) &&
      (!isNumberField(note.page, i) || /^(?:0|[1-9]\d{0,5})$/u.test(value))) &&
    !!note.fields[0].trim() &&
    (note.page !== "Practice" || Number(note.fields[2]) <= Number(note.fields[1])) &&
    (note.page !== "Arena" || ["1v1", "3v3"].includes(note.fields[1])) &&
    (note.page !== "Event" || (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/u.test(note.fields[1]) &&
      Number.isFinite(Date.parse(note.fields[1] + "+08:00"))));
}

export function importNotes(raw: string): Note[] {
  if (raw.length > 262144) throw Error();
  const book = JSON.parse(raw);
  if (book?.format !== "mochirii-notes-1" || Object.keys(book).length !== 2 ||
    !Array.isArray(book.notes) || !book.notes.length || book.notes.length > 50 ||
    !book.notes.every(validNote)) throw Error();
  return book.notes;
}

export function matchNote(note: Note, query: string) {
  const key = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return key([note.page, note.patch, ...note.fields].join(" ")).includes(key(query.trim()));
}
