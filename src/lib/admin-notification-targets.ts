export const NOTIFICATION_GRADES = [
  "primary-1",
  "primary-2",
  "primary-3",
  "primary-4",
  "primary-5",
  "primary-6",
  "preparatory-1",
  "preparatory-2",
  "preparatory-3",
  "secondary-1",
  "secondary-2",
  "secondary-3",
] as const;

export const NOTIFICATION_STATUSES = [
  "pending",
  "active",
  "suspended",
] as const;

export type NotificationGrade =
  | "all"
  | (typeof NOTIFICATION_GRADES)[number];

export type NotificationStatus =
  | "all"
  | (typeof NOTIFICATION_STATUSES)[number];

export type NotificationTarget = {
  grade: NotificationGrade;
  status: NotificationStatus;
};

export function isValidNotificationTarget(
  target: unknown
): target is NotificationTarget {
  if (
    typeof target !== "object" ||
    target === null ||
    Array.isArray(target)
  ) {
    return false;
  }

  const data = target as Record<string, unknown>;

  return (
    Object.keys(data).length === 2 &&
    Object.keys(data).every((key) =>
      ["grade", "status"].includes(key)
    ) &&
    (
      data.grade === "all" ||
      (
        typeof data.grade === "string" &&
        (NOTIFICATION_GRADES as readonly string[]).includes(
          data.grade
        )
      )
    ) &&
    (
      data.status === "all" ||
      (
        typeof data.status === "string" &&
        (NOTIFICATION_STATUSES as readonly string[]).includes(
          data.status
        )
      )
    )
  );
}
