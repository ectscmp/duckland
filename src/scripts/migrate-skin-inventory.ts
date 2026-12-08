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

const apply = process.argv.includes("--apply");
const dryRun = !apply;

interface RawUser {
  _id: mongoose.Types.ObjectId;
  skins?: unknown;
}

interface RawDuck {
  _id: mongoose.Types.ObjectId;
  notes?: unknown;
  skin_equiped?: unknown;
}

function noteSkinId(note: unknown): string {
  if (typeof note === "string") {
    return note;
  }

  if (note && typeof note === "object") {
    const entry = note as Record<string, unknown>;
    return String(entry.skinId ?? entry.skin_id ?? entry._id ?? "");
  }

  return "";
}

function legacyNotesToEquipped(notes: unknown): unknown | null {
  if (!notes || typeof notes !== "object") {
    return null;
  }

  const skins = (notes as { skins?: unknown }).skins;
  if (!Array.isArray(skins)) {
    return null;
  }

  for (const note of skins) {
    const id = noteSkinId(note);
    if (!id) {
      continue;
    }

    const name =
      note && typeof note === "object"
        ? String((note as { name?: unknown }).name || "")
        : "";

    return { skin_id: id, name };
  }

  return null;
}

async function main(): Promise<void> {
  await attemptDatabaseConnection();

  if (mongoose.connection.readyState !== 1) {
    console.error("No database connection. Set MONGO_CONNECTION_URI and DB_NAME.");
    process.exitCode = 1;
    return;
  }

  console.log(
    `Skin inventory migration (${dryRun ? "dry run" : "apply"}) on database "${mongoose.connection.name}"`,
  );

  const skinDocs = await Skin.find().select("_id name").lean();
  const skinsById = new Map(
    skinDocs.map((skin) => [String(skin._id), skin]),
  );

  const rawUsers = (await User.collection
    .find({}, { projection: { skins: 1 } })
    .toArray()) as unknown as RawUser[];

  let usersUpdated = 0;
  let invalidUserSkinRefs = 0;

  for (const rawUser of rawUsers) {
    const normalized = normalizeUserInventory(rawUser.skins);
    const next = normalized
      .filter((entry) => {
        const exists = skinsById.has(String(entry.skin_id));
        if (!exists) {
          invalidUserSkinRefs += 1;
        }
        return exists;
      })
      .map((entry) => ({
        skin_id: entry.skin_id,
        name: skinsById.get(String(entry.skin_id))!.name,
        quantity: entry.quantity,
      }));

    const changed =
      !Array.isArray(rawUser.skins) ||
      JSON.stringify(rawUser.skins ?? []) !== JSON.stringify(next);

    if (!changed) {
      continue;
    }

    usersUpdated += 1;
    if (!dryRun) {
      await User.collection.updateOne(
        { _id: rawUser._id },
        { $set: { skins: next } },
      );
    }
  }

  const rawDucks = (await Duck.collection
    .find({}, { projection: { notes: 1, skin_equiped: 1 } })
    .toArray()) as unknown as RawDuck[];

  let ducksUpdated = 0;
  let movedFromNotes = 0;
  let invalidDuckSkinRefs = 0;

  for (const rawDuck of rawDucks) {
    const current = normalizeDuckSkin(rawDuck.skin_equiped);
    let equipped = current;

    if (!equipped) {
      const legacy = legacyNotesToEquipped(rawDuck.notes);
      if (legacy) {
        equipped = normalizeDuckSkin(legacy);
        if (equipped) {
          movedFromNotes += 1;
        }
      }
    }

    let nextEquipped: { skin_id: mongoose.Types.ObjectId; name: string } | null =
      null;

    if (equipped) {
      const skin = skinsById.get(String(equipped.skin_id));
      if (skin) {
        nextEquipped = {
          skin_id: equipped.skin_id,
          name: skin.name,
        };
      } else {
        invalidDuckSkinRefs += 1;
      }
    }

    const notes = rawDuck.notes;
    const nextNotes = normalizeNotes(notes);

    const rawEquipped = rawDuck.skin_equiped;
    const wasArray = Array.isArray(rawEquipped);
    const hasEquippedField = Object.prototype.hasOwnProperty.call(
      rawDuck,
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
      JSON.stringify(rawEquipped ?? null) !== JSON.stringify(nextEquipped) ||
      JSON.stringify(notes ?? {}) !== JSON.stringify(nextNotes);

    if (!changed) {
      continue;
    }

    ducksUpdated += 1;
    if (!dryRun) {
      await Duck.collection.updateOne(
        { _id: rawDuck._id },
        { $set: { skin_equiped: nextEquipped, notes: nextNotes } },
      );
    }
  }

  let duckLimitUpdates = 0;

  if (!dryRun) {
    for (const rawUser of rawUsers) {
      duckLimitUpdates += await enforceUserSkinLimits(rawUser._id);
    }
  }

  console.log("");
  console.log(`Users checked:              ${rawUsers.length}`);
  console.log(`Users updated:              ${usersUpdated}`);
  console.log(`Invalid user skin refs:     ${invalidUserSkinRefs}`);
  console.log(`Ducks checked:              ${rawDucks.length}`);
  console.log(`Ducks updated:              ${ducksUpdated}`);
  console.log(`Legacy note skins moved:    ${movedFromNotes}`);
  console.log(`Invalid duck skin refs:     ${invalidDuckSkinRefs}`);
  console.log(`Ducks re-limited:           ${duckLimitUpdates}`);
  console.log("");

  if (dryRun) {
    console.log("No changes written. Re-run with --apply to migrate.");
  } else {
    console.log("Skin inventory migration complete.");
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
