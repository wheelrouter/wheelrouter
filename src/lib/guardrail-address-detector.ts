const MAX_INPUT_LENGTH = 65_536;
const MAX_CANDIDATE_LENGTH = 160;
const MAX_NUMERIC_CANDIDATES = 512;

const STREET_SUFFIX = [
  "Avenue",
  "Ave",
  "Boulevard",
  "Blvd",
  "Circle",
  "Cir",
  "Court",
  "Ct",
  "Drive",
  "Dr",
  "Highway",
  "Hwy",
  "Lane",
  "Ln",
  "Parkway",
  "Pkwy",
  "Place",
  "Pl",
  "Plaza",
  "Plz",
  "Road",
  "Rd",
  "Street",
  "St",
  "Terrace",
  "Ter",
  "Trail",
  "Trl",
  "Way",
].join("|");

const STREET_WORD =
  "(?=[A-Za-z0-9'-]*[A-Za-z])[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*";
const ADDRESS_AT_START = new RegExp(
  `^\\d{1,6}[ \\t]+(?:${STREET_WORD}[ \\t]+){1,5}(?:${STREET_SUFFIX})\\.?(?:[ \\t]+(?:N|S|E|W|NE|NW|SE|SW)\\.?)?(?=$|[^A-Za-z0-9'-])`,
  "i",
);

/**
 * Detects only bounded, clear US-style street addresses and never returns the
 * matched text. Oversized or excessively numeric input blocks closed.
 */
export function containsGuardrailAddress(input: string): boolean {
  if (input.length === 0) return false;
  if (input.length > MAX_INPUT_LENGTH) return true;

  let candidateCount = 0;
  for (let index = 0; index < input.length; index += 1) {
    if (!isAsciiDigit(input[index])) continue;

    const previous = input[index - 1];
    if (previous && (isAsciiLetterOrDigit(previous) || previous === "."))
      continue;
    if (hasVersionPrefix(input, index)) continue;

    candidateCount += 1;
    if (candidateCount > MAX_NUMERIC_CANDIDATES) return true;

    const candidate = input.slice(index, index + MAX_CANDIDATE_LENGTH);
    if (ADDRESS_AT_START.test(candidate)) return true;
  }

  return false;
}

function hasVersionPrefix(input: string, numberIndex: number): boolean {
  const prefix = input.slice(Math.max(0, numberIndex - 16), numberIndex);
  return /(?:^|[^A-Za-z])(?:version|v)[ \t]+$/i.test(prefix);
}

function isAsciiDigit(value: string | undefined): boolean {
  return value !== undefined && value >= "0" && value <= "9";
}

function isAsciiLetterOrDigit(value: string): boolean {
  return (
    isAsciiDigit(value) ||
    (value >= "A" && value <= "Z") ||
    (value >= "a" && value <= "z")
  );
}
