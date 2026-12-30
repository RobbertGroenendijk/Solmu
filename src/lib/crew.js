// Who works in a department, and how much. It is kept with the department:
//   size      how many people there are, or nothing when that doesn't matter
//   hours     what everyone works in a week, and overtime what comes on top of that when a plan has overtime in it
//   people    those who work something else: [{ id, name, hours, overtime }]. What they leave out is as in the department
// A name is the same person as the owner of a task with that name.
export const USUAL = { hours: 40, overtime: 8 };
export const LIMITS = { size: [1, 999], hours: [1, 100], overtime: [0, 80] };

/** A number of people or hours that was typed or saved, or undefined when it is not one. Hours go by quarters. */
export function readAmount(field, value) {
  const said = typeof value === 'string' ? value.trim().replace(',', '.') : value;
  const number = said === '' || !['string', 'number'].includes(typeof said) ? NaN : Number(said);
  const [least, most] = LIMITS[field];
  if (!(number >= least && number <= most)) return undefined;
  return field === 'size' ? (Number.isInteger(number) ? number : undefined) : Math.round(number * 4) / 4;
}

const amounts = (raw, fields) => Object.fromEntries(fields.map((f) => [f, readAmount(f, raw[f])]).filter(([, v]) => v !== undefined));

/** What is saved with a department about its people. */
export function readCrew(raw) {
  const ids = new Set();
  const people = (Array.isArray(raw.people) ? raw.people : [])
    .filter((p) => p && typeof p.name === 'string' && /^[\w-]+$/.test(p.id) && !ids.has(p.id) && ids.add(p.id))
    .map((p) => ({ id: p.id, name: p.name, ...amounts(p, ['hours', 'overtime']) }));
  return { ...amounts(raw, ['size', 'hours', 'overtime']), ...(people.length ? { people } : {}) };
}

/** One name for the same person, whatever its capitals. */
export const nameKey = (name) => name.trim().toLowerCase();
const personIn = (department, who) => department?.people?.find((p) => p.name.trim() && nameKey(p.name) === who);

/**
 * How many hours a week someone works on what a department does. `who` is their name key, or null for anyone there. People
 * who are in the list of another department work the same hours here.
 */
export function weekOf(all, departmentId, who, withOvertime) {
  const department = all.find((d) => d.id === departmentId);
  const person = who ? personIn(department, who) : null;
  const home = person || !who ? department : all.find((d) => personIn(d, who)) || department;
  const found = person || (who && personIn(home, who)) || {};
  const amount = (field) => found[field] ?? home?.[field] ?? USUAL[field];
  return amount('hours') + (withOvertime ? amount('overtime') : 0);
}

/**
 * Who can do work of a department that has no owner: [{ id, who }], where `who` is null for people without a name. Null means
 * that there is no limit. `owners` are the name keys of those who own work there. They are some of its people, unless they
 * are in the list of another department.
 */
export function crewOf(all, departmentId, owners) {
  const department = all.find((d) => d.id === departmentId);
  if (!department?.size) return null;
  const listed = [...new Set((department.people || []).filter((p) => p.name.trim()).map((p) => nameKey(p.name)))];
  const others = owners.filter((who) => !listed.includes(who) && !all.some((d) => personIn(d, who)));
  const count = Math.max(department.size, listed.length);
  const named = [...listed, ...others].slice(0, count);
  // Those without a name first, because the others may have work of their own.
  return [...Array.from({ length: count - named.length }, (_, i) => ({ id: `${departmentId} ${i}`, who: null })), ...named.map((who) => ({ id: `= ${who}`, who }))];
}
export const workerId = (who) => `= ${who}`;
