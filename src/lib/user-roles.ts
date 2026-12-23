/** Every role a user can hold. `admin` is granted only in the database or by a script, never by sign-up. */
export const USER_ROLES = ["customer", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** The role every newly created account gets. */
export const DEFAULT_USER_ROLE: UserRole = "customer";
