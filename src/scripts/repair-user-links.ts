import "dotenv/config";
import mongoose from "mongoose";
import type { Types } from "mongoose";
import attemptDatabaseConnection from "../database/connect.js";
import { Duck } from "../models/duck.js";
import { Skin } from "../models/skin.js";
import { User } from "../models/user.js";
import { syncUserDuckLists } from "../services/userService.js";

const apply = process.argv.includes("--apply");

interface SkinNote {
  skinId: Types.ObjectId | string;
  name: string;
}

function noteSkinId(note: unknown): string {
  if (typeof note === "string") {
    return note;
  }

  if (!note || typeof note !== "object") {
    return "";
  }

  const entry = note as { skinId?: unknown; _id?: unknown };
  if (entry.skinId != null) {
    return String(entry.skinId);
  }

  if (entry._id != null) {
    return String(entry._id);
  }

  return "";
}

function noteSkinName(note: unknown): string | null {
  if (!note || typeof note !== "object") {
    return null;
  }

  const name = (note as { name?: unknown }).name;
  return typeof name === "string" ? name : null;
}

function sameNotes(current: unknown[], cleaned: SkinNote[]): boolean {
  if (current.length !== cleaned.length) {
    return false;
  }

  return current.every((entry, index) => {
    const next = cleaned[index];
    if (!next) {
      return false;
    }

    return (
      noteSkinName(entry) === next.name &&
      noteSkinId(entry) === String(next.skinId)
    );
  });
}

function sameIds(current: unknown, expected: string[]): boolean {
  const currentIds = Array.isArray(current) ? current.map(String) : [];
  if (currentIds.length !== expected.length) {
    return false;
  }

  currentIds.sort();
  const expectedIds = [...expected].sort();
  return currentIds.every((id, index) => id === expectedIds[index]);
}

function existingNotes(notes: unknown): Record<string, unknown> {
  return notes && typeof notes === "object" && !Array.isArray(notes)
    ? { ...(notes as Record<string, unknown>) }
    : {};
}

async function main(): Promise<void> {
  await attemptDatabaseConnection();

  if (mongoose.connection.readyState !== 1) {
    console.error("No database connection. Set MONGO_CONNECTION_URI and DB_NAME.");
    process.exitCode = 1;
    return;
  }

  console.log(
    `User link repair (${apply ? "apply" : "dry run"}) on database "${mongoose.connection.name}"`,
  );

  const skinDocs = await Skin.find().select("_id name").lean();
  const skinsById = new Map(
    skinDocs.map((skin) => [
      String(skin._id),
      { _id: skin._id, name: skin.name },
    ]),
  );

  const users = await User.find()
    .select("_id skins active_ducks pending_ducks")
    .lean();
  const ducks = await Duck.find()
    .select("_id owner approved notes")
    .lean();

  const ducksByOwner = new Map<string, typeof ducks>();
  for (const duck of ducks) {
    if (!duck.owner) {
      continue;
    }

    const ownerId = String(duck.owner);
    const owned = ducksByOwner.get(ownerId);
    if (owned) {
      owned.push(duck);
    } else {
      ducksByOwner.set(ownerId, [duck]);
    }
  }

  const inventories = new Map<string, Set<string>>();
  let usersNeedingRepair = 0;
  let invalidUserInventoryRefs = 0;

  for (const user of users) {
    const userId = String(user._id);
    const rawSkins = Array.isArray(user.skins) ? user.skins : [];
    const validSkins: Types.ObjectId[] = [];

    for (const skinId of rawSkins) {
      const key = String(skinId);
      if (!skinsById.has(key)) {
        invalidUserInventoryRefs += 1;
        continue;
      }

      validSkins.push(skinId as Types.ObjectId);
    }

    inventories.set(userId, new Set(validSkins.map(String)));

    const owned = ducksByOwner.get(userId) ?? [];
    const expectedActive = owned
      .filter((duck) => duck.approved)
      .map((duck) => String(duck._id));
    const expectedPending = owned
      .filter((duck) => !duck.approved)
      .map((duck) => String(duck._id));

    const listsChanged =
      !sameIds(user.active_ducks, expectedActive) ||
      !sameIds(user.pending_ducks, expectedPending);
    const inventoryChanged = validSkins.length !== rawSkins.length;

    if (listsChanged || inventoryChanged) {
      usersNeedingRepair += 1;
    }

    if (apply) {
      if (inventoryChanged) {
        await User.updateOne(
          { _id: user._id },
          { $set: { skins: validSkins } },
        );
      }

      await syncUserDuckLists(user._id);
    }
  }

  let ducksNeedingRepair = 0;
  let missingSkinRefs = 0;
  let unownedDucks = 0;

  for (const duck of ducks) {
    const ownerId = duck.owner ? String(duck.owner) : "";
    if (!ownerId) {
      unownedDucks += 1;
    }

    const inventory = ownerId
      ? (inventories.get(ownerId) ?? new Set<string>())
      : null;
    const currentSkins = Array.isArray(duck.notes?.skins)
      ? duck.notes.skins
      : null;
    const cleaned: SkinNote[] = [];

    for (const entry of currentSkins ?? []) {
      const skinId = noteSkinId(entry);
      const skin = skinId ? skinsById.get(skinId) : undefined;
      if (!skin) {
        missingSkinRefs += 1;
        continue;
      }

      if (inventory && !inventory.has(skinId)) {
        continue;
      }

      cleaned.push({ skinId: skin._id, name: skin.name });
    }

    const changed =
      currentSkins === null || !sameNotes(currentSkins, cleaned);

    if (!changed) {
      continue;
    }

    ducksNeedingRepair += 1;
    if (apply) {
      await Duck.updateOne(
        { _id: duck._id },
        {
          $set: {
            notes: { ...existingNotes(duck.notes), skins: cleaned },
          },
        },
      );
    }
  }

  console.log("");
  console.log(`Users checked:               ${users.length}`);
  console.log(`Users needing repair:        ${usersNeedingRepair}`);
  console.log(`Ducks checked:               ${ducks.length}`);
  console.log(`Ducks needing repair:        ${ducksNeedingRepair}`);
  console.log(`Missing skin refs:           ${missingSkinRefs}`);
  console.log(`Invalid user inventory refs: ${invalidUserInventoryRefs}`);
  console.log(`Unowned ducks:               ${unownedDucks}`);
  console.log("");

  if (!apply) {
    console.log("No changes written. Re-run with --apply to repair.");
  } else {
    console.log("Repair complete.");
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
