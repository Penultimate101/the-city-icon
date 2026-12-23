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

## DM screen

A window for the GM that posts to Discord. Open it with the broadcast button in the token controls,
or set a key under **Configure Controls**.

**Set it up once in each browser you GM from**

1. In Discord, open the channel's settings: **Integrations → Webhooks → New Webhook → Copy Webhook URL**.
2. In Foundry, open the DM screen, paste the link under **Story channel** and press **Connect**.
3. Optional: do the same for a **Rolls channel**. Without one, rolls go to the story channel.
   To post in a thread, add `?thread_id=` and the thread's id to the end of the link.

**What it does**

- Posts under any name and picture: pick the narrator, a saved name or anyone on the scene, or drag an
  actor onto the window. Titles and in-world quote blocks are formatted for you, and long text is split
  into several posts. `Ctrl+Enter` posts.
- **Take back** deletes one of your last eight posts from Discord.
- **Send Foundry rolls to Discord** posts action rolls, attacks, damage, saves and other dice as short
  lines. You choose which kinds, and whether foes' rolls are included.

**Good to know**

- A webhook link works like a password for that channel. It is kept in your browser only, so players
  can't read it, and it must never go in this repo.
- Rolls are sent by the GM's browser, so they only reach Discord while a GM with a link has Foundry open.
- Private and blind rolls, rolls by hidden tokens, and foes' DEF, HP and armor are never sent. A hit or
  miss is, as is the name of a visible target.
- An attack goes out as it was rolled. If an interrupt changes the result afterwards, Discord isn't updated.
- Discord only shows PNG, JPG, WebP and GIF pictures that are on a public site, such as Forge assets.

## House rules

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
