import type { Types } from "mongoose";
import { Duck } from "../models/duck.js";
import { Skin } from "../models/skin.js";
import { User } from "../models/user.js";

interface AccountLike {
  username?: string;
  email?: string;
  name?: string;
  tenantId?: string;
  homeAccountId?: string;
  localAccountId?: string;
}

const CMP_PREFIX = /^CMP\s*-\s*/i;

function normalizePersonName(value: unknown): string {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(CMP_PREFIX, "")
    .trim();
}

function normalizeEmail(account: AccountLike): string {
  return String(account.username || account.email || "")
    .trim()
    .toLowerCase();
}

async function ensureUserFromAccount(account: AccountLike | null | undefined) {
  if (!account) {
    return null;
  }

  const email = normalizeEmail(account);
  if (!email) {
    return null;
  }

  const displayName =
    normalizePersonName(account.name) ||
    normalizePersonName(account.username) ||
    email;

  const update = {
    $set: {
      displayName,
      tenantId: String(account.tenantId || ""),
      accountId: String(account.homeAccountId || account.localAccountId || ""),
    },
    $setOnInsert: {
      active_ducks: [],
      pending_ducks: [],
      skins: [],
    },
  };

  let user;
  try {
    user = await User.findOneAndUpdate({ email }, update, {
      upsert: true,
      returnDocument: "after",
      setDefaultsOnInsert: true,
    });
  } catch (error) {
    // A concurrent login may have created the same user between the lookup and
    // the upsert. Fall back to reading the row that won the race.
    user = await User.findOne({ email });
    if (!user) {
      throw error;
    }
  }

  await claimOrphanDucksForUser(user);
  return user;
}

async function claimOrphanDucksForUser(user: {
  _id: Types.ObjectId;
  displayName: string;
}): Promise<void> {
  const targetName = normalizePersonName(user.displayName);
  if (!targetName) {
    await syncUserDuckLists(user._id);
    return;
  }

  const orphans = await Duck.find({
    $or: [{ owner: { $exists: false } }, { owner: null }],
  })
    .select("assembler approved")
    .lean();

  const matchingIds = orphans
    .filter((duck) => normalizePersonName(duck.assembler) === targetName)
    .map((duck) => duck._id);

  if (matchingIds.length > 0) {
    await Duck.updateMany(
      {
        _id: { $in: matchingIds },
        $or: [{ owner: { $exists: false } }, { owner: null }],
      },
      {
        $set: { owner: user._id },
      },
    );
  }

  await syncUserDuckLists(user._id);
}

async function syncUserDuckLists(
  userId: Types.ObjectId | string,
): Promise<void> {
  const ducks = await Duck.find({ owner: userId })
    .select("_id approved")
    .lean();

  const active: Types.ObjectId[] = [];
  const pending: Types.ObjectId[] = [];

  for (const duck of ducks) {
    if (duck.approved) {
      active.push(duck._id);
    } else {
      pending.push(duck._id);
    }
  }

  await User.updateOne(
    { _id: userId },
    {
      $set: {
        active_ducks: active,
        pending_ducks: pending,
      },
    },
  );
}

async function clearDuckSkins(
  duckId: Types.ObjectId | string,
  currentNotes?: unknown,
): Promise<void> {
  const notes =
    currentNotes && typeof currentNotes === "object"
      ? { ...(currentNotes as Record<string, unknown>), skins: [] }
      : { skins: [] };

  await Duck.updateOne({ _id: duckId }, { $set: { notes } });
}

async function setDuckOwner(
  duckId: Types.ObjectId | string,
  newOwnerId: Types.ObjectId | string | null,
): Promise<void> {
  const duck = await Duck.findById(duckId).select("owner notes").lean();
  if (!duck) {
    return;
  }

  const oldOwnerId = duck.owner ? String(duck.owner) : null;
  const nextOwnerId = newOwnerId ? String(newOwnerId) : null;

  if (oldOwnerId === nextOwnerId) {
    if (nextOwnerId) {
      await syncUserDuckLists(nextOwnerId);
    }
    return;
  }

  if (oldOwnerId) {
    await clearDuckSkins(duckId, duck.notes);
  }

  await Duck.updateOne(
    { _id: duckId },
    { $set: { owner: newOwnerId || null } },
  );

  if (oldOwnerId) {
    await syncUserDuckLists(oldOwnerId);
  }
  if (nextOwnerId) {
    await syncUserDuckLists(nextOwnerId);
  }
}

function noteSkinId(note: unknown): string {
  if (typeof note === "string") {
    return String(note);
  }
  return String((note as any)?.skinId ?? (note as any)?._id ?? "");
}

function duckNoteSkins(duck: any): any[] {
  const skins = duck?.notes?.skins;
  return Array.isArray(skins) ? skins : [];
}

async function decorateDucksWithOwnersAndSkins(
  ducks: any[],
): Promise<any[]> {
  const ownerIds = new Set<string>();
  for (const duck of ducks) {
    if (duck.owner) {
      ownerIds.add(String(duck.owner._id || duck.owner));
    }
  }

  const users =
    ownerIds.size === 0
      ? []
      : await User.find({ _id: { $in: [...ownerIds] } })
          .select("displayName email")
          .lean();

  const usersById = new Map(users.map((user) => [String(user._id), user]));

  const skinIds = new Set<string>();
  for (const duck of ducks) {
    for (const note of duckNoteSkins(duck)) {
      const id = noteSkinId(note);
      if (id) {
        skinIds.add(id);
      }
    }
  }

  const skins =
    skinIds.size === 0
      ? []
      : await Skin.find({ _id: { $in: [...skinIds] } })
          .select("_id slug name description imagePath imageMimeType")
          .lean();
  const skinsById = new Map(skins.map((skin) => [String(skin._id), skin]));

  return ducks.map((duck) => {
    const ownerId = duck.owner ? String(duck.owner._id || duck.owner) : "";
    const owner = usersById.get(ownerId);

    const effectiveSkins = duckNoteSkins(duck)
      .map((note) => {
        const id = noteSkinId(note);
        const skin = skinsById.get(id);

        if (skin) {
          return {
            _id: skin._id,
            slug: skin.slug,
            name: skin.name,
            description: skin.description,
            imagePath: skin.imagePath,
            imageMimeType: skin.imageMimeType,
          };
        }

        if (typeof note === "object" && note?.name) {
          return {
            _id: note.skinId ?? note._id ?? null,
            slug: "",
            name: note.name,
            description: "",
            imagePath: "",
            imageMimeType: "",
          };
        }

        return null;
      })
      .filter(Boolean);

    const notes =
      duck.notes && typeof duck.notes === "object"
        ? { ...duck.notes, skins: duckNoteSkins(duck) }
        : { skins: [] };

    return {
      ...duck,
      notes,
      owner: owner
        ? {
            _id: owner._id,
            displayName: owner.displayName,
            email: owner.email,
          }
        : null,
      skins: effectiveSkins,
    };
  });
}

async function getEffectiveSkinsForDuck(
  duckId: Types.ObjectId | string,
): Promise<any[]> {
  const duck = await Duck.findById(duckId).select("_id owner notes").lean();
  if (!duck) {
    return [];
  }

  const [decorated] = await decorateDucksWithOwnersAndSkins([duck]);
  return decorated?.skins || [];
}

export {
  normalizePersonName,
  ensureUserFromAccount,
  claimOrphanDucksForUser,
  syncUserDuckLists,
  clearDuckSkins,
  setDuckOwner,
  decorateDucksWithOwnersAndSkins,
  getEffectiveSkinsForDuck,
};
