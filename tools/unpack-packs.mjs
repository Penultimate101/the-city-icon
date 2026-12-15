// The reverse: after building content in Foundry, copy the module's packs/
// folder here and run this to turn it back into reviewable JSON in src/packs/.
import { extractPack } from "@foundryvtt/foundryvtt-cli";
import { readdirSync } from "node:fs";

for (const name of readdirSync("packs")) {
  await extractPack(`packs/${name}`, `src/packs/${name}`, { log: true, clean: true });
}
