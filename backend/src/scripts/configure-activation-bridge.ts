import fs from 'fs';
import { z } from 'zod';
import { ActivationBridgeService } from '../services/activation-bridge.service';
import { disconnectDatabase } from '../config/database';

// Only a separately authorized cutover invokes this command. Manifest contains IDs, never codes.
const manifestSchema = z.object({
  recordIds: z.array(z.string().uuid()).min(1),
  startsAt: z.string().datetime({ offset: false }),
  expiresAt: z.string().datetime({ offset: false }),
}).strict();
async function main() {
  if (process.env.ACTIVATION_BRIDGE_CUTOVER_AUTHORIZED !== 'true' || process.argv.length !== 3) {
    throw new Error('Explicit cutover authorization and manifest path required.');
  }
  const manifest = manifestSchema.parse(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
  await ActivationBridgeService.configure(manifest.recordIds, new Date(manifest.startsAt), new Date(manifest.expiresAt));
  console.log('Immutable activation bridge configured; no account or activation record was modified.');
}
main().catch(() => { console.error('Bridge configuration failed. Values suppressed.'); process.exitCode = 1; })
  .finally(disconnectDatabase);
