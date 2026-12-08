import { Types } from "mongoose";
import { Duck } from "../models/duck.js";
import { Skin } from "../models/skin.js";
import { User } from "../models/user.js";
import type { duckSkin } from "../interfaces/duckInfo.js";
import type { userSkin } from "../interfaces/userInfo.js";

interface SkinDocLike {
  _id: Types.ObjectId;
  slug?: string;
  name?: string;
  description?: string;
  imagePath?: string;
  imageMimeType?: string;
}

interface SerializedInventoryEntry {
  skin_id: Types.ObjectId;
  name: string;
  quantity: number;
  slug: string;
  description: string;
  imagePath: string;
  imageMimeType: string;
}

interface SerializedEquippedEntry {
  skin_id: Types.ObjectId;
  name: string;
}

interface DuckLike {
  _id: Types.ObjectId;
  skin_equiped?: unknown;
  notes?: unknown;
}

function isObjectIdLike(value: unknown): value is Types.ObjectId {
  return (
    value instanceof Types.ObjectId ||
    Boolean(
      value &&
        typeof value === "object" &&
        typeof (value as { toHexString?: unknown }).toHexString === "function",
    )
  );
}

function entryEntries(raw: unknown): unknown[] {
  if (Array.isArray(raw)) {
    return raw;
  }

  if (raw && typeof raw === "object") {
    return [raw];
  }

  return [];
}

function entryId(raw: unknown): string {
  if (typeof raw === "string") {
    return raw.trim();
  }

  if (isObjectIdLike(raw)) {
    return raw.toHexString();
  }

  if (raw && typeof raw === "object") {
    const entry = raw as Record<string, unknown>;
    return String(
      entry.skin_id ?? entry.skinId ?? entry._id ?? entry.id ?? "",
    ).trim();
  }

  return "";
}

function entryName(raw: unknown): string {
  if (raw && typeof raw === "object") {
    const name = (raw as Record<string, unknown>).name;
    return typeof name === "string" ? name.trim() : "";
  }

  return "";
}

function entryQuantity(raw: unknown): number {
  if (raw && typeof raw === "object") {
    const entry = raw as Record<string, unknown>;
    const value = Number(entry.quantity ?? entry.count ?? entry.qty ?? 1);
    return Number.isFinite(value) ? Math.floor(value) : 1;
  }

  return 1;
}

function normalizeUserInventory(raw: unknown): userSkin[] {
  const byId = new Map<string, userSkin>();

  for (const entry of entryEntries(raw)) {
    const id = entryId(entry);
    if (!Types.ObjectId.isValid(id)) {
      continue;
    }

    const quantity = entryQuantity(entry);
    if (quantity <= 0) {
      continue;
    }

    const name = entryName(entry);
    const existing = byId.get(id);

    if (existing) {
      existing.quantity += quantity;
      if (!existing.name && name) {
        existing.name = name;
      }
    } else {
      byId.set(id, {
        skin_id: new Types.ObjectId(id),
        name,
        quantity,
      });
    }
  }

  return [...byId.values()];
}

function normalizeDuckSkin(raw: unknown): duckSkin | null {
  for (const entry of entryEntries(raw)) {
    const id = entryId(entry);
    if (!Types.ObjectId.isValid(id)) {
      continue;
    }

    return {
      skin_id: new Types.ObjectId(id),
      name: entryName(entry),
    };
  }

  return null;
}

function normalizeNotes(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }

  const notes = { ...(raw as Record<string, unknown>) };
  delete notes.skins;
  return notes;
}

function parseInventoryPayload(
  raw: unknown,
):
  | { ok: true; entries: userSkin[] }
  | { ok: false; error: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, error: "skins must be an array." };
  }

  const byId = new Map<string, userSkin>();

  for (const entry of raw) {
    const id = entryId(entry);
    if (!Types.ObjectId.isValid(id)) {
      return { ok: false, error: "One or more skin ids are invalid." };
    }

    const rawQuantity =
      entry && typeof entry === "object"
        ? Number(
            (entry as Record<string, unknown>).quantity ??
              (entry as Record<string, unknown>).count ??
              (entry as Record<string, unknown>).qty ??
              1,
          )
        : 1;

    if (!Number.isInteger(rawQuantity) || rawQuantity < 0) {
      return {
        ok: false,
        error: "Skin quantities must be zero or a positive whole number.",
      };
    }

    const quantity = rawQuantity;
    if (quantity === 0) {
      continue;
    }

    const name = entryName(entry);
    const existing = byId.get(id);

    if (existing) {
      existing.quantity += quantity;
      if (!existing.name && name) {
        existing.name = name;
      }
    } else {
      byId.set(id, {
        skin_id: new Types.ObjectId(id),
        name,
        quantity,
      });
    }
  }

  return { ok: true, entries: [...byId.values()] };
}

async function getSkinDocsByIds(
  ids: Array<Types.ObjectId | string>,
): Promise<Map<string, SkinDocLike>> {
  const unique = [
    ...new Set(ids.map((id) => String(id))),
  ].filter((id) => Types.ObjectId.isValid(id));

  if (unique.length === 0) {
    return new Map();
  }

  const docs = await Skin.find({ _id: { $in: unique } })
    .select("_id slug name description imagePath imageMimeType")
    .lean();

  return new Map(
    docs.map((skin) => [String(skin._id), skin as SkinDocLike]),
  );
}

function serializeInventory(
  entries: userSkin[],
  skinsById: Map<string, SkinDocLike>,
): SerializedInventoryEntry[] {
  return entries
    .map((entry) => {
      const skin = skinsById.get(String(entry.skin_id));

      return {
        skin_id: entry.skin_id,
        name: skin?.name || entry.name || "Unknown skin",
        quantity: entry.quantity,
        slug: skin?.slug || "",
        description: skin?.description || "",
        imagePath: skin?.imagePath || "",
        imageMimeType: skin?.imageMimeType || "",
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

function serializeEquippedSkin(
  entry: duckSkin | null,
  skinsById: Map<string, SkinDocLike>,
): SerializedEquippedEntry | null {
  if (!entry) {
    return null;
  }

  return {
    skin_id: entry.skin_id,
    name:
      skinsById.get(String(entry.skin_id))?.name ||
      entry.name ||
      "Unknown skin",
  };
}

async function getUserInventory(
  userId: Types.ObjectId | string,
): Promise<SerializedInventoryEntry[]> {
  const user = await User.findById(userId).select("skins").lean();
  if (!user) {
    return [];
  }

  const entries = normalizeUserInventory((user as { skins?: unknown }).skins);
  const skinsById = await getSkinDocsByIds(
    entries.map((entry) => entry.skin_id),
  );

  return serializeInventory(entries, skinsById);
}

async function getUsersInventories(
  userIds: Array<Types.ObjectId | string>,
): Promise<Map<string, SerializedInventoryEntry[]>> {
  const unique = [
    ...new Set(userIds.map((id) => String(id))),
  ].filter((id) => Types.ObjectId.isValid(id));

  const result = new Map<string, SerializedInventoryEntry[]>();
  if (unique.length === 0) {
    return result;
  }

  const users = await User.find({ _id: { $in: unique } })
    .select("_id skins")
    .lean();

  const entriesByUser = new Map<string, userSkin[]>();
  const skinIds = new Set<string>();

  for (const user of users) {
    const entries = normalizeUserInventory((user as { skins?: unknown }).skins);
    entriesByUser.set(String(user._id), entries);

    for (const entry of entries) {
      skinIds.add(String(entry.skin_id));
    }
  }

  const skinsById = await getSkinDocsByIds([...skinIds]);

  for (const [userId, entries] of entriesByUser) {
    result.set(userId, serializeInventory(entries, skinsById));
  }

  return result;
}

async function prepareInventoryEntries(
  entries: userSkin[],
): Promise<{ entries: userSkin[]; missing: string[] }> {
  const skinsById = await getSkinDocsByIds(
    entries.map((entry) => entry.skin_id),
  );

  const missing = entries
    .filter((entry) => !skinsById.has(String(entry.skin_id)))
    .map((entry) => String(entry.skin_id));

  const prepared = entries.map((entry) => ({
    skin_id: entry.skin_id,
    name: skinsById.get(String(entry.skin_id))?.name || entry.name,
    quantity: entry.quantity,
  }));

  return { entries: prepared, missing };
}

function countEquippedBySkin(
  ducks: DuckLike[],
  excludeDuckId?: string,
): Map<string, number> {
  const counts = new Map<string, number>();

  for (const duck of ducks) {
    if (excludeDuckId && String(duck._id) === excludeDuckId) {
      continue;
    }

    const entry = normalizeDuckSkin(duck.skin_equiped);
    if (entry) {
      const id = String(entry.skin_id);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }

  return counts;
}

function sameDuckSkin(
  left: duckSkin | null,
  right: duckSkin | null,
): boolean {
  if (!left || !right) {
    return left === right;
  }

  return (
    String(left.skin_id) === String(right.skin_id) &&
    left.name === right.name
  );
}

async function enforceUserSkinLimits(
  userId: Types.ObjectId | string,
): Promise<number> {
  const user = await User.findById(userId).select("skins").lean();
  if (!user) {
    return 0;
  }

  const inventory = normalizeUserInventory(
    (user as { skins?: unknown }).skins,
  );
  const limits = new Map(
    inventory.map((entry) => [String(entry.skin_id), entry.quantity]),
  );

  const ducks = (await Duck.find({ owner: userId })
    .sort({ date: 1, _id: 1 })
    .select("_id skin_equiped notes")
    .lean()) as unknown as DuckLike[];

  const used = new Map<string, number>();
  const updates: Array<Record<string, unknown>> = [];

  for (const duck of ducks) {
    const current = normalizeDuckSkin(duck.skin_equiped);
    let kept: duckSkin | null = null;

    if (current) {
      const id = String(current.skin_id);
      const limit = limits.get(id) ?? 0;
      const usedCount = used.get(id) ?? 0;

      if (limit > 0 && usedCount < limit) {
        used.set(id, usedCount + 1);
        kept = current;
      }
    }

    const notes = (duck as { notes?: unknown }).notes;
    const hasNotesObject = Boolean(
      notes && typeof notes === "object" && !Array.isArray(notes),
    );
    const notesHasSkinsKey =
      hasNotesObject &&
      Object.prototype.hasOwnProperty.call(notes, "skins");
    const rawEquipped = (duck as { skin_equiped?: unknown }).skin_equiped;
    const hasEquippedField = Object.prototype.hasOwnProperty.call(
      duck,
      "skin_equiped",
    );
    const wasArray = Array.isArray(rawEquipped);

    if (
      sameDuckSkin(current, kept) &&
      !notesHasSkinsKey &&
      hasEquippedField &&
      hasNotesObject &&
      !wasArray
    ) {
      continue;
    }

    const nextNotes = normalizeNotes(notes);

    updates.push({
      updateOne: {
        filter: { _id: duck._id },
        update: {
          $set: {
            skin_equiped: kept,
            notes: nextNotes,
          },
        },
      },
    });
  }

  if (updates.length > 0) {
    await Duck.bulkWrite(updates as never);
  }

  return updates.length;
}

export {
  normalizeUserInventory,
  normalizeDuckSkin,
  normalizeNotes,
  parseInventoryPayload,
  getSkinDocsByIds,
  serializeInventory,
  serializeEquippedSkin,
  getUserInventory,
  getUsersInventories,
  prepareInventoryEntries,
  countEquippedBySkin,
  enforceUserSkinLimits,
  type SerializedInventoryEntry,
  type SerializedEquippedEntry,
};
