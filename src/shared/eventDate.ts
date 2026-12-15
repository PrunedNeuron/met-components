/**
 * An event's date as written ("9 – 13 September 2024", "28 January –
 * 1 February 2024", "6 September 2021", "2024-09-09") read into date
 * parts for the exports. Only the forms below are read; anything else is
 * undefined, and the exports keep the text as written instead. An event
 * date is never a publication date.
 */
export type DateParts = [number, number, number];
export type EventDate = { start: DateParts; end?: DateParts };

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const DASH = "\\s*[-\u2010-\u2015]\\s*";
const MONTH = "([A-Za-z]+)\\.?";

const month = (name: string): number | undefined => {
  const lower = name.toLowerCase();
  if (lower.length < 3) return undefined;
  const index = MONTHS.findIndex((m) => m.startsWith(lower));
  return index >= 0 ? index + 1 : undefined;
};

const valid = ([y, m, d]: DateParts): boolean => {
  if (y < 1000 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
};

const before = (a: DateParts, b: DateParts) =>
  a[0] * 10000 + a[1] * 100 + a[2] < b[0] * 10000 + b[1] * 100 + b[2];

type Form = {
  pattern: RegExp;
  read: (m: RegExpExecArray) => EventDate | undefined;
};

const num = (m: RegExpExecArray, i: number) => Number(m[i]);

/** The forms read, each with how its parts map to start and end. */
const FORMS: Form[] = [
  {
    // 2024-09-09, 2024-09-09/2024-09-13
    pattern: /^(\d{4})-(\d{2})-(\d{2})(?:\/(\d{4})-(\d{2})-(\d{2}))?$/u,
    read: (m) => ({
      start: [num(m, 1), num(m, 2), num(m, 3)],
      ...(m[4] ? { end: [num(m, 4), num(m, 5), num(m, 6)] as DateParts } : {}),
    }),
  },
  {
    // 9 – 13 September 2024
    pattern: new RegExp(
      `^(\\d{1,2})${DASH}(\\d{1,2})\\.? ${MONTH} (\\d{4})$`,
      "u",
    ),
    read: (m) => {
      const mo = month(m[3] as string);
      return mo
        ? { start: [num(m, 4), mo, num(m, 1)], end: [num(m, 4), mo, num(m, 2)] }
        : undefined;
    },
  },
  {
    // 28 January – 1 February 2024
    pattern: new RegExp(
      `^(\\d{1,2})\\.? ${MONTH}${DASH}(\\d{1,2})\\.? ${MONTH} (\\d{4})$`,
      "u",
    ),
    read: (m) => {
      const a = month(m[2] as string);
      const b = month(m[4] as string);
      return a && b
        ? { start: [num(m, 5), a, num(m, 1)], end: [num(m, 5), b, num(m, 3)] }
        : undefined;
    },
  },
  {
    // 6 September 2021
    pattern: new RegExp(`^(\\d{1,2})\\.? ${MONTH} (\\d{4})$`, "u"),
    read: (m) => {
      const mo = month(m[2] as string);
      return mo ? { start: [num(m, 3), mo, num(m, 1)] } : undefined;
    },
  },
];

export function parseEventDate(
  text: string | undefined,
): EventDate | undefined {
  const value = (text ?? "").replace(/\s+/gu, " ").trim();
  if (!value) return undefined;
  for (const form of FORMS) {
    const m = form.pattern.exec(value);
    if (!m) continue;
    const date = form.read(m);
    if (!date || !valid(date.start)) return undefined;
    if (date.end && (!valid(date.end) || !before(date.start, date.end)))
      return undefined;
    return date;
  }
  return undefined;
}

const iso = ([y, m, d]: DateParts) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** biblatex `eventdate` (ISO 8601, a range as start/end). */
export const eventDateIso = (date: EventDate): string =>
  date.end ? `${iso(date.start)}/${iso(date.end)}` : iso(date.start);
