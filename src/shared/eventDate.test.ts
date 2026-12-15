import { describe, expect, it } from "vitest";
import { eventDateIso, parseEventDate } from "./eventDate";

describe("event dates", () => {
  it.each([
    ["6 September 2021", "2021-09-06"],
    ["9 – 13 September 2024", "2024-09-09/2024-09-13"],
    ["08–12 March 2021", "2021-03-08/2021-03-12"],
    ["16-21 March 2025", "2025-03-16/2025-03-21"],
    ["28 January – 1 February 2024", "2024-01-28/2024-02-01"],
    ["31 August – 03 September 2021", "2021-08-31/2021-09-03"],
    ["2024-09-09/2024-09-13", "2024-09-09/2024-09-13"],
  ])("reads %s", (text, expected) => {
    const date = parseEventDate(text);
    expect(date && eventDateIso(date)).toBe(expected);
  });

  it.each([
    "September 2024",
    "Fall 2024",
    "13 – 9 September 2024",
    "31 February 2024",
    "28 December 2024 – 2 January 2025",
    "9 – 13 Sept",
    "",
  ])("leaves %j unread", (text) => {
    expect(parseEventDate(text)).toBeUndefined();
  });
});
