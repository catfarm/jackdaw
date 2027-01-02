import dotenv from 'dotenv';
import {migrateExistingLibrary} from '../server/libraryStorage.ts';
import {ensureAppDirectories} from '../server/paths.ts';

dotenv.config();
ensureAppDirectories();

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run') || args.has('-n');
const skipWatched = args.has('--skip-watched');

const result = migrateExistingLibrary({
  dryRun,
  includeWatched: !skipWatched,
});

console.log(
  `Jackdaw library migration ${dryRun ? '(DRY RUN — no files changed)' : '(APPLIED)'}`
);
console.log(`- Total books inspected: ${result.totalBooks}`);
console.log(`- Moved / reorganized:   ${result.movedCount}`);
console.log(`- Already organized:     ${result.alreadyOrganizedCount}`);
console.log(`- Missing on disk:       ${result.missingFileCount}`);
console.log(`- Skipped external:      ${result.skippedExternalCount}`);

if (result.moves.length > 0) {
  console.log('\nReorganized files:');
  for (const m of result.moves) {
    console.log(`  [${m.authorFolder}] ${m.title}`);
    console.log(`    from: ${m.from}`);
    console.log(`    to:   ${m.to}`);
  }
}

if (result.missingFiles.length > 0) {
  console.log('\nMissing files skipped:');
  for (const miss of result.missingFiles) {
    console.log(`  ${miss.id} (${miss.title}): ${miss.filePath}`);
  }
}
