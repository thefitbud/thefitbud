/** The fields of "Join your coach" (TR-02a) and what is wrong with them. */
export type InviteForm = {
  name: string;
  /** Digits only, ten at most. */
  mobile: string;
  email: string;
  password: string;
};

export type InviteFormErrors = Partial<Record<keyof InviteForm | "agreements", string>>;

/** Ten digits of an Indian mobile number, however it was typed or filled in. */
export function mobileDigits(text: string): string {
  const digits = text.replace(/\D/g, "");
  const local =
    (digits.length === 12 && digits.startsWith("91")) ||
    (digits.length === 11 && digits.startsWith("0"))
      ? digits.slice(-10)
      : digits;
  return local.slice(0, 10);
}

/** "98201 45632" */
export function mobileText(digits: string): string {
  return digits.length <= 5 ? digits : `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** What a new account needs. The number may stay empty; half a number may not. */
export function inviteFormErrors(form: InviteForm): InviteFormErrors {
  const errors: InviteFormErrors = {};
  if (!form.name.trim()) errors.name = "Enter your name.";
  if (form.mobile.length > 0 && form.mobile.length < 10) {
    errors.mobile = "Enter all 10 digits, or leave this empty.";
  }
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) {
    errors.email = "Enter the email your coach invited.";
  }
  if (form.password.trim().length < 8) errors.password = "Use at least 8 characters.";
  return errors;
}

/** "Rahul" of "Rahul Verma"; null until the coach's name is known. */
export function coachFirstName(name: string | null): string | null {
  return name?.trim().split(/\s+/)[0] || null;
}
