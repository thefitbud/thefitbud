/**
 * What may leave FitBud for the trainer's own AI app (D-AIMCP-7, D-AIMCP-16).
 *
 * Tools build their payloads field by field, so a contact field cannot slip out
 * because REST gained one. This file holds the rest: names, ages, contact
 * questions on custom forms, and contact details people type into free text.
 */

const EMAIL = /[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,4}/gu;
/** "+" and 10 to 15 digits, however they are spaced. */
const INTERNATIONAL_PHONE = /(?<![\w+])\+\d(?:[\s().-]{0,2}\d){9,14}(?!\d)/g;
/** An Indian mobile without "+": 98765 43210, 987-654-3210, 0 or 91 in front. */
const INDIAN_MOBILE =
  /(?<!\d)(?:0|91[\s-]?)?[6-9](?:\d{9}|\d{4}[\s-]\d{5}|\d{2}[\s-]\d{3}[\s-]\d{4}|\d{3}[\s-]\d{3}[\s-]\d{3})(?!\d)/g;

/** Masks email addresses and phone numbers inside text a person typed. */
export function maskContacts(text: string): string {
  return text
    .replace(EMAIL, "[email hidden]")
    .replace(INTERNATIONAL_PHONE, "[phone hidden]")
    .replace(INDIAN_MOBILE, "[phone hidden]");
}

/**
 * Ids, page markers and invite links are ours (or FitBud-built), never free-typed
 * contact text, and must stay exact. inviteUrl holds a path token that phone
 * masking would otherwise corrupt (AI-MCP-V2-10 / D-AIMCPV2-26).
 */
const EXACT_KEY = /^(?:id|nextCursor|inviteUrl)$|Id$/;

/** The last line of defence: runs over every payload before it is sent. */
export function maskPayload(value: unknown, key = ""): unknown {
  if (typeof value === "string") return EXACT_KEY.test(key) ? value : maskContacts(value);
  if (Array.isArray(value)) return value.map((item) => maskPayload(item, key));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [name, maskPayload(item, name)]),
    );
  }
  return value;
}

/** Trainers write their own forms, so a contact question is known by its label. */
const CONTACT_LABEL =
  /\be-?mail|\bphone|\bmobile (?:no\b|number)|^\s*mobile\W*$|whats\s?app|\btelephone|\bemergency contact|\bcontact (?:no\b|number|detail|info|person)|\baddress\b|\bpin\s?code|\bzip\b|\bpostcode|instagram|facebook|\bdate of birth|\bbirth\s?da(?:y|te)|\bd\.?o\.?b\b|\bfull name|\bsurname|\blast name|^\s*(?:your |client )?name\W*$|aadhaar|\bpan (?:card|number)/i;

export function isContactQuestion(label: string): boolean {
  return CONTACT_LABEL.test(label);
}

/** "30-39". An exact age next to a first name says more than coaching needs. */
export function ageBand(age: number | null | undefined): string | null {
  if (age === null || age === undefined) return null;
  if (age < 18) return "under 18";
  if (age < 30) return "18-29";
  if (age >= 80) return "80 or over";
  const decade = Math.floor(age / 10) * 10;
  return `${decade}-${decade + 9}`;
}

const AGE_LABEL = /^\W*(?:(?:your|client|current)\s+)*age\b|\bhow old\b/i;

/** A form's own age question gets the same band as the profile age. */
export function bandAgeAnswer(label: string, answer: string): string {
  const age = /^\s*(\d{1,3})\b/.exec(answer);
  return age && AGE_LABEL.test(label) ? ageBand(Number(age[1]))! : answer;
}

type NameSource = { trainerSetName: string | null; profileName: string | null };

const looksLikeContact = (name: string) => name.includes("@") || maskContacts(name) !== name;
/** "S. Rajan" and "Dr Meera" need the next word too; "S." alone names nobody. */
const LEADING_PART = /^(?:\p{L}\.?|(?:dr|mr|mrs|ms|prof|shri|smt|sri)\.?)$/iu;

function splitName(name: string): { first: string; rest: string } {
  const words = name.trim().split(/\s+/);
  let end = 1;
  while (end < words.length && LEADING_PART.test(words[end - 1]!)) end += 1;
  return { first: words.slice(0, end).join(" "), rest: words.slice(end).join(" ") };
}

/** The name a trainer set for a client, or the client's first name. */
export function shortClientName(source: NameSource, fallback: string): string {
  const own = source.trainerSetName?.trim();
  if (own && !looksLikeContact(own)) return own;
  const profile = source.profileName?.trim();
  if (!profile || looksLikeContact(profile)) return fallback;
  return splitName(profile).first;
}

/** Never a whole last name: at most this many letters of it, and always one fewer than it has. */
const MAX_LAST_NAME_LETTERS = 3;

function sameNames(names: ReadonlyMap<string, string>): string[][] {
  const byName = new Map<string, string[]>();
  for (const [id, name] of names) {
    const key = name.toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), id]);
  }
  return [...byName.values()].filter((ids) => ids.length > 1);
}

/**
 * Names for one trainer's clients. Where two would read the same, the first
 * letters of the last name are added until they differ ("Priya S.", or
 * "Priya Sh." and "Priya Si."), and a number in the order given where that is
 * not enough: a note saved to the wrong Priya is worse than a letter more.
 */
export function clientNames(sources: ReadonlyMap<string, NameSource>): Map<string, string> {
  const names = new Map([...sources].map(([id, source]) => [id, shortClientName(source, "Client")]));
  for (const ids of sameNames(names)) {
    const lastNames = new Map<string, string>();
    for (const id of ids) {
      const source = sources.get(id)!;
      const isTrainerSet = names.get(id) === source.trainerSetName?.trim();
      const rest = isTrainerSet || !source.profileName ? "" : splitName(source.profileName).rest;
      if (rest && !looksLikeContact(rest)) lastNames.set(id, rest.split(" ").at(-1)!.replace(/\.$/, ""));
    }
    for (const [id, lastName] of lastNames) {
      const others = [...lastNames].filter(([other]) => other !== id).map(([, name]) => name.toLowerCase());
      const most = Math.max(1, Math.min(MAX_LAST_NAME_LETTERS, lastName.length - 1));
      const start = (letters: number) => lastName.slice(0, letters).toLowerCase();
      let letters = 1;
      while (letters < most && others.some((other) => other.startsWith(start(letters)))) letters += 1;
      names.set(id, `${names.get(id)} ${lastName.slice(0, letters)}.`);
    }
  }
  for (const ids of sameNames(names)) {
    ids.forEach((id, index) => names.set(id, `${names.get(id)} (${index + 1})`));
  }
  return names;
}
