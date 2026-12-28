// Every task has a key: a short code that is its own in every network, and stays the same when the task is
// renamed or moved. Merge nodes use it to point at a task in another network.
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // Without 0, 1, I and O, which look alike.
const LENGTH = 6;

export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(LENGTH)), (v) => LETTERS[v % LETTERS.length]).join('');

export const readKey = (value) => {
  const key = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return key.length === LENGTH && [...key].every((c) => LETTERS.includes(c)) ? key : null;
};

/** The key for a task saved before there were keys. The same place always gives the same key. */
export function keyFor(place) {
  let code = 0xcbf29ce484222325n;
  for (const c of place) code = BigInt.asUintN(64, (code ^ BigInt(c.codePointAt(0))) * 0x100000001b3n);
  code ^= code >> 29n;
  return Array.from({ length: LENGTH }, (_, i) => LETTERS[Number((code >> BigInt(5 * i)) & 31n)]).join('');
}
