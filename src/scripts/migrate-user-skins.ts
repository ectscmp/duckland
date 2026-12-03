import "dotenv/config";
import mongoose from "mongoose";
import attemptDatabaseConnection from "../database/connect.js";
import { BUILTIN_SKINS } from "../constants/skins.js";
import { Duck } from "../models/duck.js";
import { Skin } from "../models/skin.js";
import { User } from "../models/user.js";
import { syncUserDuckLists } from "../services/userService.js";

const apply = process.argv.includes("--apply");
const dryRun = !apply;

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

  let skinsCreated = 0;
  let skinsExisting = 0;

  for (const skin of BUILTIN_SKINS) {
    const existing = await Skin.findOne({ slug: skin.slug }).lean();
    if (existing) {
      skinsExisting += 1;
      continue;
    }

    skinsCreated += 1;
    if (!dryRun) {
      await Skin.updateOne(
        { slug: skin.slug },
        {
          $setOnInsert: {
            slug: skin.slug,
            name: skin.name,
            description: skin.description,
          },
        },
        { upsert: true },
      );
    }
  }

  const ducksWithLegacyNotes = await Duck.collection.countDocuments({
    notes: { $exists: true },
  });
  const unownedDucks = await Duck.countDocuments({
    $or: [{ owner: { $exists: false } }, { owner: null }],
  });
  const users = await User.find().select("_id").lean();

  if (!dryRun) {
    if (ducksWithLegacyNotes > 0) {
      await Duck.collection.updateMany({}, { $unset: { notes: "" } });
    }

    await Promise.all([
      User.syncIndexes(),
      Skin.syncIndexes(),
      Duck.syncIndexes(),
    ]);

    for (const user of users) {
      await syncUserDuckLists(user._id);
    }
  }

  console.log("");
  console.log(`Skins seeded:        ${skinsCreated}`);
  console.log(`Skins already there: ${skinsExisting}`);
  console.log(`Legacy notes found:  ${ducksWithLegacyNotes}`);
  console.log(`Legacy notes wiped:  ${dryRun ? 0 : ducksWithLegacyNotes}`);
  console.log(`Unowned ducks:       ${unownedDucks}`);
  console.log(`Users repaired:      ${dryRun ? 0 : users.length}`);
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
