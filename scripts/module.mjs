/**
 * The City: ICON content
 *
 * Runs on top of Edward-von's ICON 1.5 system (id "icon-system").
 * Put rule tweaks here instead of editing the system, so system updates
 * never overwrite them.
 */
const MODULE_ID = "the-city-icon";

Hooks.once("init", () => {
  // The system keeps its rule numbers in CONFIG.ICON.rules and says they are
  // safe to change for house rules. Example (left off):
  // CONFIG.ICON.rules.maxWounds = 4;
  console.log(`${MODULE_ID} | loaded`);
});
