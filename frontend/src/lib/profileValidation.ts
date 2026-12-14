const USERNAME_REGEX = /^[a-z0-9._]{3,32}$/;
const DOB_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeUsernameInput(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

export function validateUsernameInput(raw: string): string | null {
  const clean = normalizeUsernameInput(raw);
  if (!clean) return "Enter a username.";
  if (!USERNAME_REGEX.test(clean) || !/[a-z0-9]/.test(clean)) {
    return "Username must be 3–32 characters using letters, numbers, dots, or underscores.";
  }
  return null;
}

export function validateDateOfBirthInput(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) return "Enter your date of birth.";
  if (!DOB_REGEX.test(clean)) {
    return "Use YYYY-MM-DD format for date of birth.";
  }
  const [yStr, mStr, dStr] = clean.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day
  ) {
    return "Enter a valid calendar date.";
  }
  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (year < 1900 || parsed > todayUtc) {
    return "Enter a valid date of birth.";
  }
  let age = now.getUTCFullYear() - year;
  if (
    now.getUTCMonth() + 1 < month ||
    (now.getUTCMonth() + 1 === month && now.getUTCDate() < day)
  ) {
    age -= 1;
  }
  if (age < 13) {
    return "You must be at least 13 years old to create an account.";
  }
  return null;
}
