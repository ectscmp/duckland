import "dotenv/config";
import mongoose from "mongoose";
import type { Types } from "mongoose";
import attemptDatabaseConnection from "../database/connect.js";
import { Duck } from "../models/duck.js";
import { Skin } from "../models/skin.js";
import { User } from "../models/user.js";
import { syncUserDuckLists } from "../services/userService.js";

const apply = process.argv.includes("--apply");
const dryRun = !apply;

interface LegacyDuckSkinAssignment {
  duck?: unknown;
  skins?: unknown;
}

interface LegacyUserDocument {
  _id: Types.ObjectId;
  skins?: unknown;
  duck_skins?: LegacyDuckSkinAssignment[];
}

interface SkinNote {
  skinId: Types.ObjectId | string;
  name: string;
}

function isSkinNote(value: unknown): value is SkinNote {
  if (!value || typeof value !== "object") {
    return false;
  }

  const entry = value as { skinId?: unknown; name?: unknown };
  return entry.skinId != null && typeof entry.name === "string";
}

function sameNotes(current: unknown[], merged: SkinNote[]): boolean {
  if (current.length !== merged.length) {
    return false;
  }

  return current.every((entry, index) => {
    const next = merged[index];
    return (
      isSkinNote(entry) &&
      next !== undefined &&
      String(entry.skinId) === String(next.skinId) &&
      entry.name === next.name
    );
  });
}

async function main(): Promise<void> {
  await attemptDatabaseConnection();

  if (mongoose.connection.readyState !== 1) {
    console.error("No database connection. Set MONGO_CONNECTION_URI and DB_NAME.");
    process.exitCode = 1;
    return;
  }

  console.log(
    `User/skin migration (${dryRun ? "dry run" : "apply"}) on database "${mongoose.connection.name}"`,
  );

  const skinDocs = await Skin.find().select("_id name").lean();
  const skinsById = new Map(
    skinDocs.map((skin) => [
      String(skin._id),
      { _id: skin._id, name: skin.name },
    ]),
  );

  const ducks = await Duck.find().select("_id notes").lean();
  const mergedSkinsByDuck = new Map<string, SkinNote[]>();
  const seenSkinsByDuck = new Map<string, Set<string>>();

  for (const duck of ducks) {
    const duckId = String(duck._id);
    const currentSkins = Array.isArray(duck.notes?.skins)
      ? duck.notes.skins
      : [];
    const merged: SkinNote[] = [];
    const seen = new Set<string>();

    for (const entry of currentSkins) {
      if (!isSkinNote(entry)) {
        continue;
      }

      const skinId = String(entry.skinId);
      if (seen.has(skinId)) {
        continue;
      }

      seen.add(skinId);
      merged.push({ skinId: entry.skinId, name: entry.name });
    }

    mergedSkinsByDuck.set(duckId, merged);
    seenSkinsByDuck.set(duckId, seen);
  }

  const legacyUsers = await User.collection.find(
    {},
    { projection: { skins: 1, duck_skins: 1 } },
  ).toArray();

  let assignmentsMigrated = 0;
  const missingSkinRefs = new Set<string>();
  const missingDuckRefs = new Set<string>();

  for (const rawUser of legacyUsers) {
    const user = rawUser as unknown as LegacyUserDocument;
    if (!Array.isArray(user.duck_skins)) {
      continue;
    }

    for (const assignment of user.duck_skins) {
      if (!assignment || typeof assignment !== "object") {
        continue;
      }

      if (assignment.duck == null) {
        continue;
      }

      const duckId = String(assignment.duck);
      const merged = mergedSkinsByDuck.get(duckId);
      if (!merged) {
        missingDuckRefs.add(duckId);
        continue;
      }

      const seen = seenSkinsByDuck.get(duckId);
      if (!seen) {
        missingDuckRefs.add(duckId);
        continue;
      }

      const skinRefs = Array.isArray(assignment.skins)
        ? assignment.skins
        : [];

      for (const skinRef of skinRefs) {
        if (skinRef == null) {
          continue;
        }

        const skinId = String(skinRef);
        const skin = skinsById.get(skinId);
        if (!skin) {
          missingSkinRefs.add(skinId);
          continue;
        }

        if (seen.has(skinId)) {
          continue;
        }

        seen.add(skinId);
        merged.push({ skinId: skin._id, name: skin.name });
        assignmentsMigrated += 1;
      }
    }
  }

  let ducksUpdated = 0;

  for (const duck of ducks) {
    const duckId = String(duck._id);
    const merged = mergedSkinsByDuck.get(duckId) ?? [];
    const currentSkins = Array.isArray(duck.notes?.skins)
      ? duck.notes.skins
      : null;
    const needsUpdate =
      !duck.notes || currentSkins === null || !sameNotes(currentSkins, merged);

    if (!needsUpdate) {
      continue;
    }

    ducksUpdated += 1;
    if (!dryRun) {
      const existingNotes =
        duck.notes && typeof duck.notes === "object" && !Array.isArray(duck.notes)
          ? duck.notes
          : {};

      await Duck.updateOne(
        { _id: duck._id },
        { $set: { notes: { ...existingNotes, skins: merged } } },
      );
    }
  }

  const legacyFieldUsers = await User.collection.countDocuments({
    duck_skins: { $exists: true },
  });

  let legacyFieldsRemoved = 0;

  if (!dryRun) {
    const result = await User.collection.updateMany(
      { duck_skins: { $exists: true } },
      { $unset: { duck_skins: "" } },
    );
    legacyFieldsRemoved = result.modifiedCount;

    await Promise.all([
      User.syncIndexes(),
      Skin.syncIndexes(),
      Duck.syncIndexes(),
    ]);

    for (const user of legacyUsers) {
      await syncUserDuckLists(user._id);
    }
  }

  console.log("");
  console.log(`Ducks checked:             ${ducks.length}`);
  console.log(`Ducks updated:             ${ducksUpdated}`);
  console.log(`Legacy assignments migrated: ${assignmentsMigrated}`);
  console.log(`Missing skin refs:         ${missingSkinRefs.size}`);
  console.log(`Missing duck refs:         ${missingDuckRefs.size}`);
  console.log(`Legacy fields found:       ${legacyFieldUsers}`);
  console.log(`Legacy fields removed:     ${legacyFieldsRemoved}`);
  console.log(`Users repaired:            ${dryRun ? 0 : legacyUsers.length}`);
  console.log("");

  if (dryRun) {
    console.log("No changes written. Re-run with --apply to migrate.");
  } else {
    console.log("Migration complete.");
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
