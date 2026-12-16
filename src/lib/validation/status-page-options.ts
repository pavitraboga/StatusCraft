// Client-safe: the status page form and the server share these.

export const MAX_STATUS_PAGES_PER_USER = 5;

// 3-40 characters: lowercase letters, digits and single hyphens inside.
// "acme", "acme-api", "team-2" are fine; "-acme", "acme--x", "Acme" are not.
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MIN = 3;
export const SLUG_MAX = 40;

export function isValidSlug(value: string) {
  return value.length >= SLUG_MIN && value.length <= SLUG_MAX && SLUG_PATTERN.test(value);
}

// "Acme Cloud — API!" -> "acme-cloud-api"
export function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // é -> e
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/, "");
}

export type StatusPageField = "title" | "slug" | "description" | "monitorIds";

export type StatusPageFormValues = {
  title: string;
  slug: string;
  description: string;
  monitorIds: string[];
};

export type StatusPageFormState = {
  errors?: Partial<Record<StatusPageField, string[]>>;
  message?: string;
  values?: StatusPageFormValues;
};
