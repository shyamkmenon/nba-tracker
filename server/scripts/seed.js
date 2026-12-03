// Loads the NBA master workbook (Phase 0 sheet) into the database.
//
//   npm run seed                        -> uses ../data/NBA_Tier1_Master.xlsx
//   npm run seed -- path/to/file.xlsx   -> uses another file
//   npm run seed -- --force             -> loads even if the marks do not add up
//
// Safe to run again: records are matched by code and updated, nothing is deleted.
// (The super admin can do the same from the NBA criteria page: "Load the NBA structure".)
import { connectDb, disconnectDb } from '../src/config/db.js';
import { readMaster, saveMaster, DEFAULT_MASTER } from '../src/services/nbaMaster.js';

const args = process.argv.slice(2);
const force = args.includes('--force');
const file = args.find((a) => !a.startsWith('--')) || DEFAULT_MASTER;

async function main() {
  console.log(`Reading ${file}`);
  const m = readMaster(file);
  console.log(`Criteria total: ${m.crit.total} marks (should be 1000)`);
  if (m.errors.length) {
    console.log('\nProblems found in the sheet:');
    m.errors.forEach((e) => console.log(`  - ${e}`));
    if (!force) { console.log('\nNothing was loaded. Fix the sheet, or run with --force.'); process.exit(1); }
  }
  await connectDb();
  const r = await saveMaster(m);
  console.log('Criteria      ', r.criteria);
  console.log('Rubric parts  ', r.rubric);
  console.log('Task templates', r.templates);
  console.log('Evidence files', r.files);
  if (r.extra.length) console.log(`Note: ${r.extra.length} criteria in the database are not in the sheet: ${r.extra.join(', ')}`);
  await disconnectDb();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDb().catch(() => {});
  process.exit(1);
});
