// The one place that posts to Discord. The DM screen and the roll feed both go through here,
// so posts keep their order and the "Recent posts" list shows everything.

import { DiscordClient, parseLink, publicPicture } from "./discord.mjs";
import { getSetting } from "./settings.mjs";

const RECENT_LIMIT = 8;

export const client = new DiscordClient();
export const recent = [];
const deadLinks = new Set();
let nextKey = 1;

/** Called whenever the recent posts change; the DM screen sets it. */
export const watchers = new Set();
const changed = () => watchers.forEach((watcher) => watcher());

export const pictureUrl = (path) => publicPicture(path, new URL(foundry.utils.getRoute("/"), window.location.origin));

/** The link for "story" or "rolls". Rolls use the story link when they have none of their own. */
export function linkFor(kind) {
  const own = kind === "rolls" ? parseLink(getSetting("rollLink")) : null;
  return own ?? parseLink(getSetting("storyLink"));
}

export const isDead = (link) => deadLinks.has(`${link.id}/${link.token}`);
export const revive = (link) => deadLinks.delete(`${link.id}/${link.token}`);

/**
 * Post messages in order under one name. Returns true when all of them arrived. On a failure the
 * entry in `recent` says why, and `unsent` on it holds the messages that didn't go out.
 */
export async function send({ kind, name, picture, messages }) {
  const link = linkFor(kind);
  if (!link || !messages.length) return { ok: false, why: "No Discord link yet.", unsent: messages };

  const entry = { key: nextKey++, kind, name, preview: messages[0].replace(/\\(.)/g, "$1").replace(/__\*\*|\*\*__|\*\*|^> ?/gm, "").slice(0, 90), status: "sending", why: "", ids: [], link };
  recent.unshift(entry);
  recent.length = Math.min(recent.length, RECENT_LIMIT);
  changed();

  let sent = 0;
  try {
    for (const content of messages) {
      const id = await client.post(link, { name, picture: pictureUrl(picture), content });
      if (id) entry.ids.push(id);
      sent++;
    }
    entry.status = "sent";
  } catch (error) {
    if (error.dead) deadLinks.add(`${link.id}/${link.token}`);
    entry.status = sent ? "partly" : "failed";
    entry.why = error.message;
  }
  changed();
  return { ok: entry.status === "sent", why: entry.why, unsent: messages.slice(sent) };
}

/** Delete a recent post from Discord. */
export async function takeBack(key) {
  const entry = recent.find((e) => e.key === key);
  if (!entry?.ids.length) return;
  try {
    while (entry.ids.length) {
      await client.remove(entry.link, entry.ids.at(-1));
      entry.ids.pop();
    }
    entry.status = "removed";
    entry.why = "";
  } catch (error) {
    entry.why = error.message;
  }
  changed();
}
