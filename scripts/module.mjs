/**
 * The City: ICON content
 *
 * Runs on top of Edward-von's ICON 1.5 system (id "icon-system").
 * Put rule tweaks here instead of editing the system, so system updates
 * never overwrite them.
 */
import { DMScreen } from "./dm-screen.mjs";
import { startRollFeed } from "./roll-feed.mjs";
import { MODULE_ID, registerSettings } from "./settings.mjs";

Hooks.once("init", () => {
  // The system keeps its rule numbers in CONFIG.ICON.rules and says they are
  // safe to change for house rules. Example (left off):
  // CONFIG.ICON.rules.maxWounds = 4;
  registerSettings();
  // No key by default, so it can't clash. Set one in Configure Controls.
  game.keybindings.register(MODULE_ID, "openDMScreen", {
    name: "Open the DM screen",
    restricted: true,
    editable: [],
    onDown: () => !!DMScreen.open(),
  });
  // For a macro: game.modules.get("the-city-icon").api.openDMScreen()
  game.modules.get(MODULE_ID).api = { openDMScreen: () => DMScreen.open() };
  console.log(`${MODULE_ID} | loaded`);
});

Hooks.once("ready", () => {
  if (game.user.isGM) startRollFeed();
});

Hooks.on("getSceneControlButtons", (controls) => {
  if (!game.user.isGM || !controls.tokens?.tools) return;
  controls.tokens.tools.cityDMScreen = {
    name: "cityDMScreen",
    order: Object.keys(controls.tokens.tools).length + 1,
    title: "DM screen",
    icon: "fa-solid fa-tower-broadcast",
    button: true,
    visible: true,
    onChange: (event, active) => {
      if (active !== false) DMScreen.open();
    },
  };
});
