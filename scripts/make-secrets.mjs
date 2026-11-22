/** Creates the setup code for a hosted copy, in a git-ignored file rather than on screen. */
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../hosting-secrets.local', import.meta.url));
if (existsSync(file)) {
  console.log(`Already there: ${file}`);
} else {
  writeFileSync(file, `SETUP_CODE=${randomBytes(18).toString('base64url')}\n`, { mode: 0o600 });
  console.log(`Written: ${file}`);
}
