# The City: ICON content

Heinrich's own content for running The City on **ICON 1.5** in Foundry VTT v14.
It sits on top of Edward-von's [ICON 1.5 system](https://github.com/Edward-von/Icon-1.5-system),
which must be installed first.

## Install on The Forge (or any Foundry)

**Add-on Modules → Install Module**, then paste this manifest URL:

```
https://github.com/Penultimate101/the-city-icon/releases/latest/download/module.json
```

Then enable it in your world under **Manage Modules**.

## What's in it

Six compendiums, grouped in a "The City" folder in the Compendium tab:

| Compendium | For |
| --- | --- |
| City: Foes | Your own foes and legends |
| City: Foe Abilities | Abilities you give those foes |
| City: Factions and Foe Templates | Faction templates to drop on a foe |
| City: Bonds | Bonds reskinned or written for a modern setting |
| City: Relics and Gear | Relics and gear kits |
| City: Macros | Your own macros |

House-rule code (changes to rule numbers and so on) goes in `scripts/module.mjs`, so updates to
the ICON system never overwrite it.

## How content gets from Foundry into here

A new release is published automatically whenever the version number in `module.json` goes up.

Content you build in Foundry lives in your Forge world until it is copied back here. The repo keeps
each entry as a readable JSON file in `src/packs/`, and the release builds the compendiums from them.
Claude handles the copying: export the entries from Foundry (right-click → Export Data) or send the
module's `packs` folder, and they get added here and released as a new version.

## Credits

ICON is by Tom Bloom (Massif Press). The ICON 1.5 Foundry system is by Edward_von. This module is
unofficial and not affiliated with either.
