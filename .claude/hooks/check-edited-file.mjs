// PostToolUse (Write|Edit): lint and the literal-colour check for the file Claude just edited.
import { appendFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  checkFiles,
  checkoutOf,
  isIgnored,
  registryFile,
  relativeTo,
  repositoryOf,
  runHook,
} from './shared.mjs';

await runHook('check-edited-file.mjs', async ({ cwd = process.cwd(), session_id, tool_input }) => {
  if (!tool_input?.file_path) return;
  const file = resolve(cwd, tool_input.file_path);
  if (!existsSync(file)) return;

  // The checkout comes from the file: it may be a worktree other than the session's. Files of
  // other repositories are not ours to check.
  const checkout = checkoutOf(dirname(file));
  const session = checkoutOf(cwd);
  if (!checkout || !session || repositoryOf(checkout) !== repositoryOf(session)) return;

  // The end-of-turn hook checks this checkout too.
  const registry = registryFile(session_id);
  if (registry) appendFileSync(registry, `${checkout}\n`);

  const path = relativeTo(checkout, file);
  if (isIgnored(checkout, path)) return;
  const problems = await checkFiles(checkout, [path]);
  return problems.join('\n\n');
});
