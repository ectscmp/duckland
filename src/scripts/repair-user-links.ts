import "dotenv/config";
import mongoose from "mongoose";
import attemptDatabaseConnection from "../database/connect.js";
import { Duck } from "../models/duck.js";
import { Skin } from "../models/skin.js";
import { User } from "../models/user.js";
import {
  enforceUserSkinLimits,
  normalizeDuckSkin,
  normalizeNotes,
  normalizeUserInventory,
} from "../services/skinInventoryService.js";
import { syncUserDuckLists } from "../services/userService.js";

const apply = process.argv.includes("--apply");

interface RawUser {
  _id: mongoose.Types.ObjectId;
  skins?: unknown;
  active_ducks?: unknown;
  pending_ducks?: unknown;
}

interface RawDuck {
  _id: mongoose.Types.ObjectId;
  owner?: unknown;
  approved?: unknown;
  notes?: unknown;
  skin_equiped?: unknown;
}

async function main(): Promise<void> {
  await attemptDatabaseConnection();

  if (mongoose.connection.readyState !== 1) {
    console.error("No database connection. Set MONGO_CONNECTION_URI and DB_NAME.");
    process.exitCode = 1;
    return;
  }

  console.log(
    `User/skin repair (${apply ? "apply" : "dry run"}) on database "${mongoose.connection.name}"`,
  );

  const skinDocs = await Skin.find().select("_id name").lean();
  const skinsById = new Map(
    skinDocs.map((skin) => [String(skin._id), skin]),
  );

  const rawUsers = (await User.collection
    .find(
      {},
      {
        projection: {
          skins: 1,
          active_ducks: 1,
          pending_ducks: 1,
        },
      },
    )
    .toArray()) as unknown as RawUser[];

  const rawDucks = (await Duck.collection
    .find(
      {},
      {
        projection: {
          owner: 1,
          approved: 1,
          notes: 1,
          skin_equiped: 1,
        },
      },
    )
    .toArray()) as unknown as RawDuck[];

  let usersNeedingRepair = 0;
  let invalidUserInventoryRefs = 0;

  for (const user of rawUsers) {
    const normalized = normalizeUserInventory(user.skins);
    const next = normalized
      .filter((entry) => {
        const exists = skinsById.has(String(entry.skin_id));
        if (!exists) {
          invalidUserInventoryRefs += 1;
        }
        return exists;
      })
      .map((entry) => ({
        skin_id: entry.skin_id,
        name: skinsById.get(String(entry.skin_id))!.name,
        quantity: entry.quantity,
      }));

    const changed =
      !Array.isArray(user.skins) ||
      JSON.stringify(user.skins ?? []) !== JSON.stringify(next);

    if (changed) {
      usersNeedingRepair += 1;
      if (apply) {
        await User.collection.updateOne(
          { _id: user._id },
          { $set: { skins: next } },
        );
      }
    }
  }

  let ducksNeedingRepair = 0;
  let missingSkinRefs = 0;
  let unownedDucks = 0;

  for (const duck of rawDucks) {
    if (!duck.owner) {
      unownedDucks += 1;
    }

    const current = normalizeDuckSkin(duck.skin_equiped);
    let next: { skin_id: mongoose.Types.ObjectId; name: string } | null = null;

    if (current) {
      const skin = skinsById.get(String(current.skin_id));
      if (skin) {
        next = {
          skin_id: current.skin_id,
          name: skin.name,
        };
      } else {
        missingSkinRefs += 1;
      }
    }

    const notes = duck.notes;
    const nextNotes = normalizeNotes(notes);

    const rawEquipped = duck.skin_equiped;
    const wasArray = Array.isArray(rawEquipped);
    const hasEquippedField = Object.prototype.hasOwnProperty.call(
      duck,
      "skin_equiped",
    );
    const hasNotesObject = Boolean(
      notes && typeof notes === "object" && !Array.isArray(notes),
    );
    const notesHasSkinsKey =
      hasNotesObject &&
      Object.prototype.hasOwnProperty.call(notes, "skins");

    const changed =
      !hasEquippedField ||
      wasArray ||
      !hasNotesObject ||
      notesHasSkinsKey ||
      JSON.stringify(rawEquipped ?? null) !== JSON.stringify(next) ||
      JSON.stringify(notes ?? {}) !== JSON.stringify(nextNotes);

    if (!changed) {
      continue;
    }

    ducksNeedingRepair += 1;
    if (apply) {
      await Duck.collection.updateOne(
        { _id: duck._id },
        { $set: { skin_equiped: next, notes: nextNotes } },
      );
    }
  }

  let limitRepairs = 0;

  if (apply) {
    for (const user of rawUsers) {
      limitRepairs += await enforceUserSkinLimits(user._id);
      await syncUserDuckLists(user._id);
    }
  }

  console.log("");
  console.log(`Users checked:               ${rawUsers.length}`);
  console.log(`Users needing repair:        ${usersNeedingRepair}`);
  console.log(`Invalid user inventory refs: ${invalidUserInventoryRefs}`);
  console.log(`Ducks checked:               ${rawDucks.length}`);
  console.log(`Ducks needing repair:        ${ducksNeedingRepair}`);
  console.log(`Missing skin refs:           ${missingSkinRefs}`);
  console.log(`Unowned ducks:               ${unownedDucks}`);
  console.log(`Duck limit repairs:          ${limitRepairs}`);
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
