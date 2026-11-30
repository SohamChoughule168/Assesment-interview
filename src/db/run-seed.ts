import { getDb } from "./index";
import { seedDatabase } from "./seed";

async function main() {
  const db = await getDb();
  const summary = await seedDatabase(db, true);
  console.log("Database seeded successfully:", summary);
  process.exit(0);
}

main().catch((err) => {
  console.error("Failed to seed database:", err);
  process.exit(1);
});
