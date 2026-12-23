export const MODULE_ID = "the-city-icon";

/** Which rolls go to Discord. Each is a tick box on the DM screen. */
export const FEED_OPTIONS = [
  { key: "feedNarrative", label: "Action rolls" },
  { key: "feedAttacks", label: "Attacks" },
  { key: "feedDamage", label: "Damage" },
  { key: "feedSaves", label: "Saves" },
  { key: "feedOther", label: "Other dice" },
  { key: "feedFoes", label: "Include foes' rolls" },
];

// Everything is a client setting, so it stays in the GM's own browser. World settings can be read
// by every player, and a webhook link lets whoever has it post in the channel.
export function registerSettings() {
  const register = (key, type, initial) =>
    game.settings.register(MODULE_ID, key, { scope: "client", config: false, type, default: initial });
  register("storyLink", String, "");
  register("rollLink", String, "");
  register("savedNames", Array, []);
  register("echoToFoundry", Boolean, false);
  register("feedOn", Boolean, false);
  for (const { key } of FEED_OPTIONS) register(key, Boolean, true);
}

export const getSetting = (key) => game.settings.get(MODULE_ID, key);
export const setSetting = (key, value) => game.settings.set(MODULE_ID, key, value);
