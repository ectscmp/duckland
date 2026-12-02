export const DEFAULT_SKINS = [
  "luffy_hat",
  "darth_vader",
  "santa_hat",
] as const;

export type DefaultSkinId = (typeof DEFAULT_SKINS)[number];

const SKIN_LABELS: Record<string, string> = {
  luffy_hat: "Luffy Hat",
  darth_vader: "Darth Vader",
  santa_hat: "Santa Hat",
};

export function defaultSkinMap(): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  for (const id of DEFAULT_SKINS) {
    map[id] = false;
  }
  return map;
}

export function skinLabel(id: string): string {
  const known = SKIN_LABELS[id];
  if (known) {
    return known;
  }
  return id
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function isValidSkinId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9_]{1,40}$/.test(value);
}
