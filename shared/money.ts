/**
 * Money is always a whole number of minor units (paisa, cents).
 *
 * 0.1 + 0.2 is 0.30000000000000004 in JavaScript, so a decimal number is never
 * stored, sent over the API or added up anywhere in this app. Decimals exist
 * only as text: what the user typed, and what we show her.
 */
export const CURRENCIES = ["PKR", "EUR", "USD", "GBP"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** One billion units. Sums stay far below Number.MAX_SAFE_INTEGER. */
export const MAX_AMOUNT_MINOR = 100_000_000_000;

const EASTERN_DIGITS: Record<string, string> = {};
for (let i = 0; i < 10; i++) {
  EASTERN_DIGITS[String.fromCharCode(0x06f0 + i)] = String(i); // Urdu / Persian
  EASTERN_DIGITS[String.fromCharCode(0x0660 + i)] = String(i); // Arabic
}

/**
 * Turns typed text into minor units, or null when it is not a clear amount.
 *
 * Accepts 1500, 1,500, 1,50,000 (lakh grouping), 12.50, 12,50 (Finnish style)
 * and Urdu digits. Anything ambiguous, such as 1.500, is refused instead of
 * guessed, because guessing wrong is a factor of a thousand.
 */
export function parseAmount(text: string): number | null {
  const s = text
    .replace(/[۰-۹٠-٩]/g, (d) => EASTERN_DIGITS[d] ?? d)
    .replace(/٫/g, ".")
    .replace(/٬/g, ",")
    .replace(/[\s\u00a0\u202f]/g, "");

  let match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(s);
  if (!match) {
    const grouped = /^(\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.(\d{1,2}))?$/.exec(s);
    if (!grouped) return null;
    match = grouped;
  }
  const whole = match[1]!.replace(/,/g, "").replace(/^0+(?=\d)/, "");
  if (whole.length > 10) return null;
  const minor = Number(whole) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return minor > 0 && minor <= MAX_AMOUNT_MINOR ? minor : null;
}

/** Minor units to a plain decimal string, using integer arithmetic only. */
export function toDecimalString(minor: number): string {
  const abs = Math.abs(minor);
  const cents = abs % 100;
  return `${minor < 0 ? "-" : ""}${(abs - cents) / 100}.${String(cents).padStart(2, "0")}`;
}

export function formatMoney(minor: number, currency: Currency, locale: "en" | "ur" = "en"): string {
  return new Intl.NumberFormat(locale === "ur" ? "ur-PK" : currency === "PKR" ? "en-PK" : "en-GB", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
    // A decimal string keeps full precision, a float would not.
  }).format(toDecimalString(minor) as unknown as number);
}

/** Adds amounts and fails loudly if a total could no longer be exact. */
export function sumMinor(amounts: Iterable<number>): number {
  let total = 0;
  for (const a of amounts) total += a;
  if (!Number.isSafeInteger(total)) throw new RangeError("Total is not an exact integer");
  return total;
}
