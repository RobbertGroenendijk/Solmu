// owner = { name, slack } or null. slack is the address of a Slack profile, or null.
// With only a profile filled in, the name is empty.
const MEMBER = /^[UW][A-Z0-9]{6,}$/;

/**
 * Reads a pasted Slack profile link, or only a member ID when another profile link is known.
 * Slack uses https://team.slack.com/team/U123 and https://org.enterprise.slack.com/user/@U123.
 */
export function readProfile(text, known = null) {
  const input = String(text ?? '').trim();
  if (MEMBER.test(input)) return known && known.replace(/[^/@]+$/, input);
  let url;
  try { url = new URL(input); } catch { return null; }
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.slack.com')) return null;
  const found = url.pathname.match(/^\/(team\/|user\/@)([^/]+)\/?$/);
  return found && MEMBER.test(found[2]) ? `${url.origin}/${found[1]}${found[2]}` : null;
}

export function readOwner(raw) {
  const name = typeof raw?.name === 'string' ? raw.name.trim() : '';
  const slack = readProfile(raw?.slack);
  return name || slack ? { name, slack } : null;
}

export const displayName = (owner) => owner.name || 'Slack profile';

const EMAIL = /^[^\s@,;:<>"]+@[^\s@,;:<>"]+\.[^\s@,;:<>"]+$/;
export const readEmail = (value) => {
  const email = typeof value === 'string' ? value.trim() : '';
  return EMAIL.test(email) ? email : null;
};

/** Someone a notify node tells: { name, slack, email }. */
export const readRecipient = (raw) => ({ name: readOwner(raw)?.name || '', slack: readProfile(raw?.slack), email: readEmail(raw?.email) });

export const recipientName = (person) => person.name || person.email || (person.slack ? 'Slack profile' : 'New person');

/** Everyone known by name with how to reach them, from owners and from notify nodes. */
export function contactsIn(graphs) {
  const all = (graph) => graph.nodes.flatMap((n) => [...(n.people || []), ...(n.inside ? all(n.inside) : [])]);
  const contacts = new Map(peopleIn(graphs).map((p) => [p.name.toLowerCase(), { email: null, ...p }]));
  for (const { name, slack, email } of graphs.flatMap(all)) {
    if (!name) continue;
    const known = contacts.get(name.toLowerCase());
    contacts.set(name.toLowerCase(), { name: known?.name || name, slack: known?.slack || slack, email: known?.email || email });
  }
  return [...contacts.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Everyone who owns something in these graphs, once each. A mention with a Slack profile wins. */
export function peopleIn(graphs) {
  const people = new Map();
  const all = (graph) => graph.nodes.flatMap((n) => [n, ...(n.inside ? all(n.inside) : [])]);
  for (const { owner } of graphs.flatMap(all)) {
    if (!owner?.name) continue;
    const id = owner.name.toLowerCase();
    if (!people.get(id)?.slack) people.set(id, owner);
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The owner after a new name is entered. A profile belongs to a person, so it never moves to another name. */
export function renamed(owner, name, people) {
  const trimmed = name.trim();
  if (!trimmed) return null;
  if (owner?.name === trimmed) return owner;
  if (owner && !owner.name) return { ...owner, name: trimmed }; // The profile was filled in first.
  return people.find((p) => p.name.toLowerCase() === trimmed.toLowerCase()) || { name: trimmed, slack: null };
}

/** The owner after the Slack field changes. A profile without a name picks up the name used before. */
export function reprofiled(owner, slack, people) {
  if (owner?.name) return { ...owner, slack };
  return slack && (people.find((p) => p.slack === slack) || { name: '', slack });
}

export function initials(name) {
  if (!name.trim()) return '@';
  const words = name.split(/\s+/).filter(Boolean);
  return [words[0], words.length > 1 ? words.at(-1) : ''].map((w) => [...w][0] || '').join('').toUpperCase();
}
