import assert from "node:assert/strict";
import { test } from "node:test";
import { DiscordClient, buildMessages, parseLink, plain, publicPicture, safeName } from "../scripts/discord.mjs";

const ID = "123456789012345678";
const TOKEN = "not-a-real-token_".repeat(4);
const LINK = `https://discord.com/api/webhooks/${ID}/${TOKEN}`;

test("reads webhook links and refuses anything else", () => {
  assert.deepEqual(parseLink(` ${LINK} `), { id: ID, token: TOKEN, threadId: null });
  assert.equal(parseLink(LINK.replace("discord.com", "canary.discord.com")).id, ID);
  assert.equal(parseLink(`${LINK}?thread_id=${ID}`).threadId, ID);
  for (const bad of ["", null, "hello", LINK.replace("https", "http"), LINK.replace("discord.com", "discord.com.evil.test"), `https://evil.test/?u=${LINK}`]) {
    assert.equal(parseLink(bad), null);
  }
});

test("makes names Discord accepts", () => {
  assert.equal(safeName("  The   Ghost "), "The Ghost");
  assert.equal(safeName(""), "Narrator");
  assert.doesNotMatch(safeName("Discord Clyde"), /discord|clyde/i);
  assert.notEqual(safeName("everyone"), "everyone");
  assert.equal(safeName("x".repeat(200)).length, 80);
});

test("only sends pictures Discord can load", () => {
  const base = "https://game.forge-vtt.com/";
  assert.equal(publicPicture("https://assets.forge-vtt.com/a/ghost.webp", base), "https://assets.forge-vtt.com/a/ghost.webp");
  assert.equal(publicPicture("worlds/city/my ghost.png", base), "https://game.forge-vtt.com/worlds/city/my%20ghost.png");
  assert.equal(publicPicture("icons/svg/mystery-man.svg", base), null);
  assert.equal(publicPicture("a.png", "http://localhost:30000/"), null);
  assert.equal(publicPicture("", base), null);
});

test("formats a post the way the campaign writes them", () => {
  assert.deepEqual(buildMessages({ title: "The gala", text: "Rain.\n\nThen glass.", quote: true }), ["__**The gala**__\n> Rain.\n>\n> Then glass."]);
  assert.deepEqual(buildMessages({ text: "Roll for it." }), ["Roll for it."]);
  assert.deepEqual(buildMessages({ text: "  \n " }), []);
});

test("splits long posts under the limit without losing words", () => {
  const texts = {
    paragraphs: Array.from({ length: 60 }, (_, i) => `Paragraph ${i}. ${"word ".repeat(20)}end.`).join("\n\n"),
    "one long word": "x".repeat(5000),
    "many short lines": "a\n".repeat(2500),
    emoji: "🎲".repeat(2500),
  };
  for (const [name, text] of Object.entries(texts)) {
    for (const quote of [true, false]) {
      const messages = buildMessages({ title: "Title", text, quote });
      assert.ok(messages.length > 1, name);
      assert.ok(messages.every((message) => message.length <= 2000 && message.isWellFormed()), name);
      const letters = (value) => value.replace(/^> ?/gm, "").replace(/\s/g, "");
      assert.equal(letters(messages.join("\n")), letters(`__**Title**__${text}`), name);
    }
  }
});

test("names can't add formatting", () => {
  assert.equal(plain("**Bold** `x`"), "\\*\\*Bold\\*\\* \\`x\\`");
});

const answer = (status, data) => ({ status, ok: status < 300, json: async () => data });

test("posts in order, waits when told to, and never pings", async () => {
  const requests = [];
  const waits = [];
  const replies = [answer(429, { retry_after: 2 }), answer(200, { id: "1" }), answer(200, { id: "2" })];
  const client = new DiscordClient({
    fetch: async (url, options) => { requests.push({ url, ...options }); return replies.shift(); },
    sleep: async (ms) => waits.push(ms),
  });
  const link = parseLink(LINK);
  const ids = await Promise.all([client.post(link, { name: "A", content: "first" }), client.post(link, { name: "B", content: "second" })]);
  assert.deepEqual(ids, ["1", "2"]);
  assert.deepEqual(waits, [2100]);
  assert.deepEqual(requests.map((request) => JSON.parse(request.body).content), ["first", "first", "second"]);
  assert.deepEqual(JSON.parse(requests[0].body).allowed_mentions, { parse: [] });
});

test("a failure explains itself, hides the link and doesn't block the next post", async () => {
  const replies = [answer(404, { code: 10015 }), answer(200, { id: "3" })];
  const client = new DiscordClient({ fetch: async () => replies.shift() });
  const link = parseLink(LINK);
  const failed = client.post(link, { name: "A", content: "x" });
  const next = client.post(link, { name: "A", content: "y" });
  await assert.rejects(failed, (error) => error.dead && !error.message.includes(TOKEN));
  assert.equal(await next, "3");

  const offline = new DiscordClient({ fetch: async (url) => { throw new TypeError(`failed: ${url}`); } });
  await assert.rejects(offline.post(link, { name: "A", content: "x" }), (error) => !error.dead && !error.message.includes(TOKEN));
});
