import "dotenv/config";
import mongoose from "mongoose";
import attemptDatabaseConnection from "../database/connect.js";
import { Duck } from "../models/duck.js";
import { Skin } from "../models/skin.js";
import { User } from "../models/user.js";
import { syncUserDuckLists } from "../services/userService.js";

const apply = process.argv.includes("--apply");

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

  const users = await User.find().select("_id displayName").lean();
  const skinIds = new Set(
    (await Skin.find().select("_id").lean()).map((skin) => String(skin._id)),
  );
  let repaired = 0;
  let missingSkins = 0;

  for (const user of users) {
    const full = await User.findById(user._id)
      .select("skins duck_skins active_ducks pending_ducks")
      .lean();
    if (!full) {
      continue;
    }

    const ownedDucks = await Duck.find({ owner: user._id })
      .select("_id approved")
      .lean();
    const active = ownedDucks
      .filter((duck) => duck.approved)
      .map((duck) => String(duck._id))
      .sort();
    const pending = ownedDucks
      .filter((duck) => !duck.approved)
      .map((duck) => String(duck._id))
      .sort();
    const currentActive = (full.active_ducks || []).map(String).sort();
    const currentPending = (full.pending_ducks || []).map(String).sort();

    const invalidSkins = (full.duck_skins || []).flatMap((assignment) =>
      (assignment.skins || []).filter(
        (skinId) => !skinIds.has(String(skinId)),
      ),
    );
    missingSkins += invalidSkins.length;

    const ownedIds = new Set(ownedDucks.map((duck) => String(duck._id)));
    const staleLoadouts = (full.duck_skins || []).filter(
      (assignment) => !ownedIds.has(String(assignment.duck)),
    );

    const changed =
      JSON.stringify(active) !== JSON.stringify(currentActive) ||
      JSON.stringify(pending) !== JSON.stringify(currentPending) ||
      invalidSkins.length > 0 ||
      staleLoadouts.length > 0;

    if (changed) {
      repaired += 1;
      if (apply) {
        await syncUserDuckLists(user._id);
      }
    }
  }

  const unownedDucks = await Duck.countDocuments({
    $or: [{ owner: { $exists: false } }, { owner: null }],
  });

  console.log("");
  console.log(`Users checked:       ${users.length}`);
  console.log(`Users needing repair:${repaired}`);
  console.log(`Missing skin refs:   ${missingSkins}`);
  console.log(`Unowned ducks:       ${unownedDucks}`);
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
