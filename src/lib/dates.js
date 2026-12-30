// Dates without a time or time zone. They are saved as 2027-01-14, and counted with as a number of days.

const LENGTH = 24 * 60 * 60 * 1000;
const FORMATS = {
  short: { day: 'numeric', month: 'short' },
  long: { weekday: 'short', day: 'numeric', month: 'short' },
  month: { month: 'long', year: 'numeric' },
};

export const toDay = (date) => Date.parse(`${date}T00:00:00Z`) / LENGTH;
export const toDate = (day) => new Date(day * LENGTH).toISOString().slice(0, 10);

/** A date as saved, or null when it is not one. */
export const readDate = (value) => (/^2\d{3}-\d\d-\d\d$/.test(value) && !Number.isNaN(toDay(value)) && toDate(toDay(value)) === value ? value : null);

/** Today where the user is. */
export function today() {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / LENGTH;
}

/** For example 14 Jan, with the year when that is not clear: another year, and more than half a year away. */
export function formatDate(day, style = 'short') {
  const date = new Date(day * LENGTH);
  const year = style !== 'month' && date.getUTCFullYear() !== new Date().getFullYear() && Math.abs(day - today()) > 183 ? { year: 'numeric' } : {};
  return date.toLocaleDateString('en-GB', { ...FORMATS[style], ...year, timeZone: 'UTC' });
}

/** Monday is 0. */
export const weekday = (day) => (day + 3) % 7;
/** The working day that comes a number of working days after a day. In a weekend it counts from the Monday after. */
export function workDay(from, count) {
  const start = weekday(from) > 4 ? from + 7 - weekday(from) : from;
  const i = weekday(start) + count;
  return start - weekday(start) + Math.floor(i / 5) * 7 + (i % 5);
}
/** How many working days there are from one day up to and including another. */
export function workDaysTo(from, to) {
  const before = (day) => Math.floor((day + 3) / 7) * 5 + Math.min(weekday(day), 5); // Working days before it.
  return Math.max(0, before(to + 1) - before(from));
}
