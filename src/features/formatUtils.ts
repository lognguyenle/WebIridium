const SECONDS_MS = 1_000;
const MINUTES_MS = 60 * SECONDS_MS;
const HOURS_MS = 60 * MINUTES_MS;
const DAYS_MS = 24 * HOURS_MS;

/**
 * Given a time span in milliseconds, returns a string
 * saying "[that amount of time] ago"
 *
 * @param ms - how many milliseconds (should be greater than 0)
 * @returns string in the format "[TIME] ago" or "Just now"
 */
export const timeToAgoText = (ms: number) => {
  const days = Math.floor(ms / DAYS_MS);
  const hours = Math.floor((ms % DAYS_MS) / HOURS_MS);
  const minutes = Math.floor((ms % HOURS_MS) / MINUTES_MS);

  const chunks = [];

  if (days === 1) {
    chunks.push("1 day");
  } else if (days > 0) {
    chunks.push(`${days} days`);
  }

  if (hours === 1) {
    chunks.push("1 hour");
  } else if (hours > 0) {
    chunks.push(`${hours} hours`);
  }

  if (minutes === 1) {
    chunks.push("1 minute");
  } else if (minutes > 0) {
    chunks.push(`${minutes} minutes`);
  }

  if (chunks.length === 0) {
    return "Just now";
  } else {
    chunks.push("ago");
    return chunks.join(" ");
  }
};

const ROUNDED_AGO_UNITS: [name: string, ms: number][] = [
  ["year", 365 * DAYS_MS],
  ["month", 30 * DAYS_MS],
  ["week", 7 * DAYS_MS],
  ["day", DAYS_MS],
  ["hour", HOURS_MS],
  ["minute", MINUTES_MS],
];

/**
 * Like {@link timeToAgoText}, but keeps only the largest whole unit, rounded
 * down: "2 days ago" rather than "2 days 5 hours 3 minutes ago".
 *
 * @param ms - how many milliseconds ago
 * @returns string in the format "[N] [unit] ago" or "Just now"
 */
export const timeToRoundedAgoText = (ms: number) => {
  for (const [name, unitMs] of ROUNDED_AGO_UNITS) {
    const count = Math.floor(ms / unitMs);
    if (count >= 1) return `${count} ${name}${count === 1 ? "" : "s"} ago`;
  }
  return "Just now";
};

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * Prettifies a date in the format of "2020-1" into "Jan 2020"
 */
export const biomodelsDateToEnglish = (date: string): string => {
  const match = /(\d+)-(\d+)?/.exec(date);
  if (match) {
    if (match[2] === undefined) {
      return match[1];
    } else {
      return `${MONTHS[+match[2] - 1]} ${match[1]}`;
    }
  } else {
    return date;
  }
};

export const timestampToNumericDate = (timestamp: number): string =>
  new Date(timestamp).toLocaleString();

/**
 * Converts an arbitrary error into a string to be read by users.
 */
export const errorToDisplayString = (err: unknown): string => {
  if (err instanceof Error) {
    return err.message;
  } else if (err instanceof DOMException) {
    return err.message;
  } else if (typeof err === "string") {
    return err;
  } else {
    return "an unknown error occurred";
  }
};
