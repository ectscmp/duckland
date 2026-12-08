import type { Types } from "mongoose";
import { Duck } from "../models/duck.js";
import { User } from "../models/user.js";
import {
  getSkinDocsByIds,
  normalizeDuckSkin,
  normalizeNotes,
  normalizeUserInventory,
  serializeEquippedSkin,
  serializeInventory,
} from "./skinInventoryService.js";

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
  const notes = normalizeNotes(currentNotes);

  await Duck.updateOne(
    { _id: duckId },
    { $set: { skin_equiped: null, notes } },
  );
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
          .select("displayName email skins")
          .lean();

  const usersById = new Map(users.map((user) => [String(user._id), user]));
  const inventoryByUser = new Map<string, ReturnType<typeof normalizeUserInventory>>();
  const skinIds = new Set<string>();

  for (const user of users) {
    const inventory = normalizeUserInventory(
      (user as { skins?: unknown }).skins,
    );
    inventoryByUser.set(String(user._id), inventory);

    for (const entry of inventory) {
      skinIds.add(String(entry.skin_id));
    }
  }

  for (const duck of ducks) {
    const entry = normalizeDuckSkin(duck.skin_equiped);
    if (entry) {
      skinIds.add(String(entry.skin_id));
    }
  }

  const skinsById = await getSkinDocsByIds([...skinIds]);

  return ducks.map((duck) => {
    const ownerId = duck.owner ? String(duck.owner._id || duck.owner) : "";
    const owner = usersById.get(ownerId);
    const inventory = inventoryByUser.get(ownerId) ?? [];

    const equipped = serializeEquippedSkin(
      normalizeDuckSkin(duck.skin_equiped),
      skinsById,
    );
    const available = serializeInventory(inventory, skinsById);

    const notes = normalizeNotes(duck.notes);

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
      skin_equiped: equipped,
      available_skins: available,
    };
  });
}

async function getDuckSkinState(
  duckId: Types.ObjectId | string,
): Promise<{ skin_equiped: any; available_skins: any[] }> {
  const duck = await Duck.findById(duckId)
    .select("_id owner notes skin_equiped")
    .lean();
  if (!duck) {
    return { skin_equiped: null, available_skins: [] };
  }

  const [decorated] = await decorateDucksWithOwnersAndSkins([duck]);
  return {
    skin_equiped: decorated?.skin_equiped ?? null,
    available_skins: decorated?.available_skins || [],
  };
}

export {
  normalizePersonName,
  ensureUserFromAccount,
  claimOrphanDucksForUser,
  syncUserDuckLists,
  clearDuckSkins,
  setDuckOwner,
  decorateDucksWithOwnersAndSkins,
  getDuckSkinState,
};
