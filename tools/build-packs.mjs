// Turns the JSON files in src/packs/<pack>/ into the compendium databases
// Foundry reads (packs/<pack>/). Run by the release workflow.
import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { readdirSync, mkdirSync } from "node:fs";

for (const name of readdirSync("src/packs")) {
  mkdirSync(`packs/${name}`, { recursive: true });
  await compilePack(`src/packs/${name}`, `packs/${name}`, { log: true });
}
