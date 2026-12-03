import { MongoClient } from "mongodb";

const ALIASES = new Set(["test", "prod", "dev"]);
const BATCH_SIZE = 500;

function getArg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

function hasFlag(name: string): boolean {
  return process.argv.includes(name);
}

function getListArg(name: string): string[] | undefined {
  const value = getArg(name);
  if (value === undefined) return undefined;
  const items = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (items.length === 0) {
    fail(`${name} was provided but contained no collection names.`);
  }
  return items;
}

function fail(message: string): never {
  console.error(`\nERROR: ${message}\n`);
  process.exit(1);
}

function validateDbName(label: string, value: string | undefined): string {
  if (!value) {
    fail(`Missing ${label}. Expected --from <db> and --to <db>.`);
  }
  if (!ALIASES.has(value)) {
    fail(
      `${label} "${value}" is not a known database. Use one of: ${[...ALIASES].join(", ")}.`,
    );
  }
  return value;
}

async function main(): Promise<void> {
  const from = validateDbName("--from", getArg("--from"));
  const to = validateDbName("--to", getArg("--to"));
  const dryRun = hasFlag("--dry-run");
  const fresh = hasFlag("--fresh");
  const insertOnly = hasFlag("--insert-only");
  const allowProd = hasFlag("--allow-prod");
  const confirmed = hasFlag("--yes");
  const only = getListArg("--collections");

  if (from === to) {
    fail("Source and destination databases must be different.");
  }

  if (to === "prod" && !dryRun && !allowProd) {
    fail('Writing to "prod" requires --allow-prod.');
  }

  if (fresh && !dryRun && !confirmed) {
    fail("--fresh drops destination collections and requires --yes.");
  }

  const uri = process.env.MONGO_CONNECTION_URI;
  if (!uri) {
    fail("MONGO_CONNECTION_URI is not set. Run with --env-file=.env.");
  }

  console.log(`Source:      ${from} (read only)`);
  console.log(`Destination: ${to}`);
  console.log(
    `Mode:        ${dryRun ? "dry run" : insertOnly ? "insert-only" : "replace/upsert"}${fresh ? " + fresh" : ""}`,
  );

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();

  try {
    const sourceDb = client.db(from);
    const targetDb = client.db(to);

    const availableCollections = await sourceDb
      .listCollections({}, { nameOnly: true })
      .toArray();

    if (availableCollections.length === 0) {
      fail(`Source database "${from}" has no collections.`);
    }

    const availableNames = new Set(
      availableCollections.map((collection) => collection.name),
    );
    if (only) {
      const missing = only.filter((name) => !availableNames.has(name));
      if (missing.length > 0) {
        fail(
          `Source database "${from}" is missing requested collection(s): ${missing.join(", ")}.`,
        );
      }
    }

    const collections = only
      ? availableCollections.filter((collection) => only.includes(collection.name))
      : availableCollections;

    console.log(
      `Collections: ${only ? only.join(", ") : `all (${collections.length})`}`,
    );

    const results: Array<{ name: string; source: number; target: number }> = [];

    for (const collection of collections) {
      const name = collection.name;
      const sourceCollection = sourceDb.collection(name);
      const targetCollection = targetDb.collection(name);

      const sourceCount = await sourceCollection.countDocuments();

      if (fresh && !dryRun) {
        const existing = await targetDb
          .listCollections({ name }, { nameOnly: true })
          .toArray();
        if (existing.length > 0) {
          console.log(`Dropping destination collection ${name}...`);
          await targetCollection.drop();
        }
      }

      let copied = 0;

      if (!dryRun) {
        const indexes = await sourceCollection.indexes();
        for (const index of indexes) {
          if (index.name === "_id_") continue;

          const options: Record<string, unknown> = {};
          for (const key of [
            "unique",
            "sparse",
            "expireAfterSeconds",
            "partialFilterExpression",
            "collation",
            "wildcardProjection",
            "hidden",
            "2dsphereIndexVersion",
            "bits",
            "min",
            "max",
          ]) {
            if (index[key] !== undefined) {
              options[key] = index[key];
            }
          }

          try {
            await targetCollection.createIndex(
              index.key as Record<string, 1 | -1>,
              { name: index.name, ...options },
            );
          } catch (error) {
            console.warn(
              `  ! Could not copy index ${String(index.name)} on ${name}: ${(error as Error).message}`,
            );
          }
        }

        let batch: any[] = [];
        const flush = async (): Promise<void> => {
          if (batch.length === 0) return;
          await targetCollection.bulkWrite(batch, { ordered: false });
          copied += batch.length;
          batch = [];
        };

        const cursor = sourceCollection.find({});
        for await (const doc of cursor) {
          const _id = doc._id;

          if (insertOnly) {
            const rest = { ...doc };
            delete rest._id;
            batch.push({
              updateOne: {
                filter: { _id },
                update: { $setOnInsert: rest },
                upsert: true,
              },
            });
          } else {
            batch.push({
              replaceOne: {
                filter: { _id },
                replacement: doc,
                upsert: true,
              },
            });
          }

          if (batch.length >= BATCH_SIZE) {
            await flush();
          }
        }

        await flush();
        console.log(`Copied ${copied} document(s) into ${to}.${name}.`);
      }

      const targetCount = await targetCollection.countDocuments();
      results.push({ name, source: sourceCount, target: targetCount });
    }

    console.log("\nCollection counts:");
    console.log(
      `  ${"collection".padEnd(20)} ${"source".padStart(8)} ${"target".padStart(8)}  status`,
    );

    let mismatch = false;
    for (const result of results) {
      const ok = result.source === result.target;
      if (!ok) mismatch = true;
      console.log(
        `  ${result.name.padEnd(20)} ${String(result.source).padStart(8)} ${String(result.target).padStart(8)}  ${ok ? "ok" : "MISMATCH"}`,
      );
    }

    if (!dryRun && mismatch) {
      fail("Destination counts do not match the source.");
    }

    const targetCollections = await targetDb
      .listCollections({}, { nameOnly: true })
      .toArray();
    const extra = targetCollections
      .map((collection) => collection.name)
      .filter((name) => !results.some((result) => result.name === name));

    if (extra.length > 0) {
      console.log(
        `\nDestination-only collections (left untouched): ${extra.join(", ")}`,
      );
    }

    console.log(`\nDone. ${dryRun ? "No data was written." : "Copy complete."}`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
