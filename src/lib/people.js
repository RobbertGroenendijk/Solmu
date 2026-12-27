// owner = { name, slack } or null. slack is the address of a Slack profile, or null.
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
  return name ? { name, slack: readProfile(raw.slack) } : null;
}

/** Everyone who owns something in these graphs, once each. A mention with a Slack profile wins. */
export function peopleIn(graphs) {
  const people = new Map();
  for (const node of graphs.flatMap((g) => g.nodes)) {
    for (const { owner } of [node, ...node.tasks]) {
      if (!owner) continue;
      const id = owner.name.toLowerCase();
      if (!people.get(id)?.slack) people.set(id, owner);
    }
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The owner after a new name is entered. A profile belongs to a person, so it never moves to another name. */
export function renamed(owner, name, people) {
  const trimmed = name.trim();
  if (!trimmed) return null;
  if (owner?.name === trimmed) return owner;
  return people.find((p) => p.name.toLowerCase() === trimmed.toLowerCase()) || { name: trimmed, slack: null };
}

export function initials(name) {
  const words = name.split(/\s+/).filter(Boolean);
  return [words[0], words.length > 1 ? words.at(-1) : ''].map((w) => [...w][0] || '').join('').toUpperCase();
}
