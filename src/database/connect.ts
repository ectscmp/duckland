import mongoose from "mongoose";

const ALLOWED_DATABASES = ["prod", "dev"] as const;
type DatabaseName = (typeof ALLOWED_DATABASES)[number];

function resolveDatabaseName(): DatabaseName {
  const name = process.env.DB_NAME?.trim();

  if (!name) {
    console.error(
      `DB_NAME is required. Set it to one of: ${ALLOWED_DATABASES.join(", ")}.`,
    );
    process.exit(1);
  }

  if (!(ALLOWED_DATABASES as readonly string[]).includes(name)) {
    console.error(
      `Invalid DB_NAME "${name}". Allowed values: ${ALLOWED_DATABASES.join(", ")}.`,
    );
    process.exit(1);
  }

  return name as DatabaseName;
}

export default async function attemptDatabaseConnection(): Promise<void> {
  const URI: string | null = process.env.MONGO_CONNECTION_URI || null;
  if (!URI) return;

  const dbName = resolveDatabaseName();

  if (dbName === "prod") {
    console.warn("WARNING: connected to the PRODUCTION database (prod).");
  }

  try {
    console.log(`Connecting to database "${dbName}"...`);
    await mongoose.connect(URI, { dbName, serverSelectionTimeoutMS: 10000 });
    console.log(`Database connection succeeded! (db: ${dbName})`);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}
