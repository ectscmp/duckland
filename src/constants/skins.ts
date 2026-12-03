const BUILTIN_SKINS = [
  {
    slug: "luffy_hat",
    name: "Luffy Hat",
    description: "A straw hat with a red band.",
  },
  {
    slug: "darth_vader",
    name: "Darth Vader",
    description: "A dark helmet with a glossy visor.",
  },
  {
    slug: "santa_hat",
    name: "Santa Hat",
    description: "A red festive hat with a white pom-pom.",
  },
] as const;

export type BuiltinSkin = (typeof BUILTIN_SKINS)[number];

export function skinLabel(slug: string): string {
  const known = BUILTIN_SKINS.find((skin) => skin.slug === slug);
  if (known) {
    return known.name;
  }
  return slug
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function isValidSkinSlug(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9_]{1,40}$/.test(value);
}

export { BUILTIN_SKINS };
