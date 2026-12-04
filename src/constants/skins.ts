export function isValidSkinSlug(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9_]{1,40}$/.test(value);
}
