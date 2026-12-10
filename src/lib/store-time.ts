/** The store keeps Jakarta time: UTC+7 all year, with no daylight saving. */
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

export const DAY_MS = 24 * 60 * 60 * 1000;

/** The start of a Jakarta day (`YYYY-MM-DD`), as an instant. */
export function jakartaDayStart(day: string): Date {
  return new Date(`${day}T00:00:00+07:00`);
}

/** The start of the Jakarta day `daysAgo` days before the one `now` falls on. */
export function jakartaDaysAgo(now: Date, daysAgo: number): Date {
  const today = new Date(now.getTime() + JAKARTA_OFFSET_MS).toISOString().slice(0, 10);
  return new Date(jakartaDayStart(today).getTime() - daysAgo * DAY_MS);
}
