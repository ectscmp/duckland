import { MongoClient } from "mongodb";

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

async function main(): Promise<void> {
  const dbName = getArg("--db");
  const confirmation = getArg("--confirm");

  if (!dbName) fail("Missing --db <name>.");
  if (!hasFlag("--yes")) fail("Dropping a database requires --yes.");
  if (confirmation !== dbName) {
    fail(`Typed confirmation must match the database name. Re-run with --confirm ${dbName}.`);
  }

  if (dbName !== "test") {
    fail(
      `This script only drops the retired "test" database. Refusing to drop "${dbName}".`,
    );
  }

  const uri = process.env.MONGO_CONNECTION_URI;
  if (!uri) {
    fail("MONGO_CONNECTION_URI is not set. Run with --env-file=.env.");
  }

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();

  try {
    const collections = await client
      .db(dbName)
      .listCollections({}, { nameOnly: true })
      .toArray();

    console.log(`Dropping database "${dbName}" (${collections.length} collections)...`);
    await client.db(dbName).dropDatabase();
    console.log(`Dropped "${dbName}".`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
