/**
 * Re-embeds every Knowledge page and note, from the start, in batches.
 *
 *   npm run knowledge:reembed
 *
 * Run it once after upgrading an existing database past @mastra/core 1.90, and
 * after changing `EMBEDDING_MODEL`. 1.90 made semantic search check page and note
 * revisions, so vectors written by an older version are ignored: until this
 * finishes, search warns and falls back to keyword-only matching. A fresh
 * database does not need it, because `upsertPage()` and the agent's writes embed
 * as they go.
 *
 * Stop the server (and anything else that writes Knowledge) first. The run is
 * safe to repeat: each page's vectors are overwritten in place. If any page
 * fails, fix the cause and run it again from the start.
 */
import { mastra } from '../src/mastra/index';

const RATE_LIMIT_WAIT_MS = 30_000;

async function main() {
  const knowledge = mastra.getKnowledge('main');
  const total = { pages: 0, notes: 0, items: 0 };
  const failed: Array<{ kind: string; id: string; error: string }> = [];
  let cursor: string | undefined;

  do {
    const result = await knowledge.reembed({ cursor, limit: 100 });
    total.pages += result.embedded.pages;
    total.notes += result.embedded.notes;
    total.items += result.embedded.items;
    failed.push(...result.failed);
    for (const page of result.overChunkCap) {
      console.warn(`  page ${page.pageId} is over the chunk cap (${page.chunks} chunks): its tail is keyword-only`);
    }
    console.log(`  ${total.pages} page(s), ${total.notes} note(s) embedded so far`);
    if (result.rateLimited) {
      console.log(`  rate limited, waiting ${RATE_LIMIT_WAIT_MS / 1000}s`);
      await new Promise((r) => setTimeout(r, RATE_LIMIT_WAIT_MS));
    }
    cursor = result.nextCursor;
  } while (cursor);

  for (const f of failed) console.error(`  failed ${f.kind} ${f.id}: ${f.error}`);
  console.log(
    `Re-embedded ${total.pages} page(s), ${total.notes} note(s) and ${total.items} item(s); ${failed.length} failed.`,
  );
  if (failed.length > 0) {
    throw new Error('Some pages failed. Fix the cause and run `npm run knowledge:reembed` again from the start.');
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
