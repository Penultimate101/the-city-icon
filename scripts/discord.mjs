// Talking to a Discord webhook. Nothing in this file touches Foundry, so it can be tested on its own.
//
// A webhook link is a password: anyone who has it can post in that channel. It is never logged,
// never put in an error message and never sent anywhere except to discord.com.

export const MESSAGE_LIMIT = 2000;
const NAME_LIMIT = 80;
const TIMEOUT_MS = 15000;
const MAX_WAITS = 5;

const LINK_PATTERN =
  /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d{15,25})\/([\w-]{20,200})\/?(?:\?thread_id=(\d{15,25}))?$/;

/** Read a pasted webhook link. Returns {id, token, threadId}, or null when it isn't one. */
export function parseLink(text) {
  const match = LINK_PATTERN.exec(String(text ?? "").trim());
  return match ? { id: match[1], token: match[2], threadId: match[3] ?? null } : null;
}

function endpoint(link, { path = "", wait = false } = {}) {
  const url = new URL(`https://discord.com/api/v10/webhooks/${link.id}/${link.token}${path}`);
  if (wait) url.searchParams.set("wait", "true");
  if (link.threadId) url.searchParams.set("thread_id", link.threadId);
  return url.href;
}

/** A name Discord accepts: 1 to 80 characters, without the words it refuses in webhook names. */
export function safeName(name) {
  let safe = String(name ?? "").replace(/\s+/g, " ").trim();
  safe = safe.replace(/discord/gi, (word) => `${word.slice(0, 3)}-${word.slice(3)}`);
  safe = safe.replace(/clyde/gi, (word) => `${word.slice(0, 3)}-${word.slice(3)}`);
  if (/^(everyone|here)$/i.test(safe)) safe = `${safe}.`;
  return Array.from(safe).slice(0, NAME_LIMIT).join("").trim() || "Narrator";
}

/**
 * The full web address of a Foundry picture, or null when Discord can't show it.
 * Discord fetches the picture itself, so it has to be on a public https site, and it doesn't
 * draw SVG icons or videos as profile pictures.
 */
export function publicPicture(path, baseUrl) {
  if (!path) return null;
  let url;
  try {
    url = new URL(path, baseUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(url.hostname)) return null;
  if (!/\.(png|jpe?g|webp|gif)$/i.test(url.pathname)) return null;
  return url.href;
}

/** Stop Discord from reading *, _, ~, `, | and > in a name as formatting. */
export function plain(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim().replace(/[\\*_~`|>#[\]]/g, "\\$&");
}

/** Cut text into pieces of at most `limit` characters, at a line, sentence or word end if possible. */
function cut(text, limit) {
  const pieces = [];
  let rest = text;
  while (rest.length > limit) {
    const window = rest.slice(0, limit + 1);
    const ends = [
      window.lastIndexOf("\n"),
      Math.max(...[". ", "! ", "? ", ".\" ", ".” "].map((end) => {
        const at = window.lastIndexOf(end);
        return at < 0 ? -1 : at + end.length - 1;
      })),
      window.lastIndexOf(" "),
    ];
    let at = ends.find((end) => end > limit / 2) ?? limit;
    // Don't cut an emoji in half.
    if (at === limit && /[\uD800-\uDBFF]/.test(rest[at - 1])) at -= 1;
    pieces.push(rest.slice(0, at).trimEnd());
    rest = rest.slice(at).trimStart();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/**
 * Turn a title and text into Discord messages: the title as __**Title**__, in-world text in a
 * block quote, each message under Discord's 2,000 character limit.
 */
export function buildMessages({ title = "", text = "", quote = false } = {}) {
  const heading = title.trim() ? `__**${title.replace(/\s+/g, " ").trim()}**__` : "";
  const body = text.replace(/\r\n?/g, "\n").trim();
  if (!body) return heading ? [heading] : [];

  const dress = (piece) => (quote ? piece.split("\n").map((line) => `> ${line}`.trimEnd()).join("\n") : piece);
  // Room for the title, and for the quote mark that every line gets.
  const room = MESSAGE_LIMIT - (heading ? heading.length + 1 : 0);
  let limit = room;
  let pieces = cut(body, limit);
  while (pieces.some((piece) => dress(piece).length > room)) {
    limit -= 50;
    pieces = cut(body, limit);
  }
  return pieces.map((piece, i) => (i === 0 && heading ? `${heading}\n${dress(piece)}` : dress(piece)));
}

/** A failed post, with a reason written for the GM. `dead` means the link itself no longer works. */
export class DiscordError extends Error {
  constructor(message, { dead = false } = {}) {
    super(message);
    this.name = "DiscordError";
    this.dead = dead;
  }
}

/** Sends requests one at a time per webhook, so posts arrive in order, and waits when Discord says so. */
export class DiscordClient {
  #fetch;
  #sleep;
  #queues = new Map();

  constructor({ fetch = (...args) => globalThis.fetch(...args), sleep = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
    this.#fetch = fetch;
    this.#sleep = sleep;
  }

  /** Post one message. Returns its Discord id, which `remove` needs. */
  async post(link, { name, picture, content }) {
    const body = {
      username: safeName(name),
      content,
      // Names and pasted text can never ping anyone.
      allowed_mentions: { parse: [] },
    };
    if (picture) body.avatar_url = picture;
    const message = await this.#queued(link, endpoint(link, { wait: true }), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return message?.id ?? null;
  }

  /** Delete a message this webhook posted. */
  remove(link, messageId) {
    return this.#queued(link, endpoint(link, { path: `/messages/${messageId}` }), { method: "DELETE" });
  }

  /** Ask Discord whether the link works, without posting. Returns the webhook's name. */
  async check(link) {
    const hook = await this.#queued(link, endpoint({ ...link, threadId: null }), { method: "GET" });
    return hook?.name ?? "";
  }

  #queued(link, url, options) {
    const before = this.#queues.get(link.id) ?? Promise.resolve();
    const request = before.then(() => this.#send(url, options));
    this.#queues.set(link.id, request.catch(() => {}));
    return request;
  }

  async #send(url, options) {
    for (let waits = 0; ; waits++) {
      let response;
      try {
        response = await this.#fetch(url, { ...options, credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(TIMEOUT_MS) });
      } catch {
        // The browser's own error can contain the link, so it isn't passed on.
        throw new DiscordError("No answer from Discord. Check your connection, then look in the channel before you post again.");
      }
      if (response.status === 204) return null;
      const data = await response.json().catch(() => null);
      if (response.ok) return data;
      if (response.status === 429 && waits < MAX_WAITS) {
        await this.#sleep(Math.min(Number(data?.retry_after) || 1, 60) * 1000 + 100);
        continue;
      }
      throw explain(response.status, data);
    }
  }
}

function explain(status, data) {
  // 10003 unknown channel or thread, 10008 unknown message, 10015 unknown webhook, 50027 invalid token.
  if (data?.code === 10008) return new DiscordError("That post is already gone from Discord.");
  if (data?.code === 10003) return new DiscordError("Discord can't find the channel or thread in this link.", { dead: true });
  if ([401, 403, 404].includes(status)) return new DiscordError("Discord no longer accepts this link. Make a new webhook and paste its link.", { dead: true });
  if (status === 429) return new DiscordError("Discord is asking us to slow down. Try again in a minute.");
  if (status >= 500) return new DiscordError("Discord is having trouble right now. Try again in a minute.");
  return new DiscordError(`Discord refused the post (error ${status}).`);
}
