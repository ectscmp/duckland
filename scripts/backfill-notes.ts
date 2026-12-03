import { MongoClient } from "mongodb";
import {
  DEFAULT_SKINS,
  defaultSkinMap,
} from "../src/constants/skins.ts";

const ALLOWED = new Set(["prod", "dev"]);

function getArg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

function hasFlag(name: string): boolean {
  return process.argv.includes(name);
}

function fail(message: string): never {
  console.error(`\nERROR: ${message}\n`);
  process.exit(1);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function buildMissingUpdate(doc: Record<string, unknown>): Record<string, unknown> {
  const set: Record<string, unknown> = {};
  const notes = doc.notes;

  if (!isPlainObject(notes)) {
    set.notes = { skins: defaultSkinMap() };
    return set;
  }

  const skins = notes.skins;
  if (!isPlainObject(skins)) {
    set["notes.skins"] = defaultSkinMap();
    return set;
  }

  for (const id of DEFAULT_SKINS) {
    if (!(id in skins)) {
      set[`notes.skins.${id}`] = false;
    }
  }

  return set;
}

async function main(): Promise<void> {
  const dbName = getArg("--db");
  const dryRun = hasFlag("--dry-run");

  if (!dbName) fail("Missing --db <prod|dev>.");
  if (!ALLOWED.has(dbName)) {
    fail(`Refusing to backfill "${dbName}". Allowed: ${[...ALLOWED].join(", ")}.`);
  }

  const uri = process.env.MONGO_CONNECTION_URI;
  if (!uri) {
    fail("MONGO_CONNECTION_URI is not set. Run with --env-file=.env.");
  }

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();

  try {
    const ducks = client.db(dbName).collection("ducks");
    const total = await ducks.countDocuments();

    console.log(`Database: ${dbName}`);
    console.log(`Ducks:    ${total}`);
    console.log(`Mode:     ${dryRun ? "dry run" : "apply"}`);
    console.log(`Skins:    ${DEFAULT_SKINS.join(", ")}\n`);

    let processed = 0;
    let modified = 0;
    const examples: Array<Record<string, unknown>> = [];

    const cursor = ducks.find({});
    for await (const doc of cursor) {
      processed += 1;

      const set = buildMissingUpdate(doc as Record<string, unknown>);
      if (Object.keys(set).length === 0) continue;

      modified += 1;
      if (examples.length < 3) {
        examples.push({ _id: doc._id, set });
      }

      if (!dryRun) {
        await ducks.updateOne({ _id: doc._id }, { $set: set });
      }
    }

    if (examples.length > 0) {
      console.log("Sample updates:");
      for (const example of examples) {
        console.log(JSON.stringify(example));
      }
      console.log("");
    }

    console.log(`Processed: ${processed}`);
    console.log(
      `${dryRun ? "Would modify" : "Modified"}: ${modified} document(s)`,
    );

    if (dryRun) {
      console.log("\nNo data was written.");
    }
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
