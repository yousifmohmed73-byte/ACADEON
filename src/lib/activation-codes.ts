import {
  createHash,
  randomBytes,
} from "node:crypto";

/**
 * ينشئ كود تفعيل عشوائيًا وقويًا.
 * الكود الخام يظهر للمالك مرة واحدة فقط.
 */
export function generateActivationCode(): string {
  const randomPart = randomBytes(18)
    .toString("hex")
    .toUpperCase();

  return [
    "ACD",
    randomPart.slice(0, 6),
    randomPart.slice(6, 12),
    randomPart.slice(12, 18),
    randomPart.slice(18, 24),
    randomPart.slice(24, 30),
    randomPart.slice(30, 36),
  ].join("-");
}

/**
 * يوحّد شكل الكود قبل التحقق منه.
 */
export function normalizeActivationCode(
  value: unknown
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

  if (
    !/^ACD(?:-[A-F0-9]{6}){6}$/.test(normalized)
  ) {
    return null;
  }

  return normalized;
}

/**
 * يحفظ النظام بصمة SHA-256 فقط،
 * ولا يحفظ الكود الأصلي في قاعدة البيانات.
 */
export function hashActivationCode(
  code: string
): string {
  return createHash("sha256")
    .update(code, "utf8")
    .digest("hex");
}

/**
 * يتحقق من صحة مكافآت الكود.
 * يمكن أن يحتوي الكود على رصيد أو مدة أو الاثنين.
 */
export function isValidActivationReward(
  credits: unknown,
  durationDays: unknown
): boolean {
  if (
    typeof credits !== "number" ||
    !Number.isInteger(credits) ||
    credits < 0 ||
    credits > 100000
  ) {
    return false;
  }

  if (
    typeof durationDays !== "number" ||
    !Number.isInteger(durationDays) ||
    durationDays < 0 ||
    durationDays > 3650
  ) {
    return false;
  }

  return credits > 0 || durationDays > 0;
}
