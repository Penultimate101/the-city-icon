// Reads the ICON system's roll cards from Foundry chat and writes them as short lines for Discord.
//
// Players may be reading the channel, so a line never contains a foe's DEF, HP or armor, and rolls
// that aren't public in Foundry never leave it.

import { plain } from "./discord.mjs";
import { getSetting } from "./settings.mjs";
import { isDead, linkFor, send } from "./posting.mjs";

const GATHER_MS = 1200;

const DAMAGE_OUTCOMES = {
  hit: "hit",
  crit: "critical hit",
  miss: "miss",
  area: "area",
  "save-fail": "failed save",
  "save-success": "successful save",
};

/* ---------------------------------------------------------------- */
/*  Writing the lines                                               */
/* ---------------------------------------------------------------- */

const against = (names) => (names.length ? ` against ${names.map(plain).join(", ")}` : "");
const withoutDashes = (text) => text.replace(/\s*[—–]\s*/g, ", ");

/** `attack` is the system's own flag on an attack card. */
export function attackLine(attack, targetNames = []) {
  const start = `🎲 **${plain(attack.abilityName || "Attack")}**${against(targetNames)}: `;
  const result = attack.result;
  if (!result) return `${start}**auto-hit**`;
  if (result.evaded) return `${start}**evaded**`;

  const crit = result.total >= result.critAt;
  const words = [];
  if (crit) words.push("critical hit");
  else if (result.defense != null) words.push(result.total >= result.defense ? "hit" : "miss");
  if (result.total >= result.exceedAt || result.forceExceed) words.push("exceed");
  return `${start}${result.total}${words.length ? `, **${words.join(", ")}**` : ""}`;
}

/** `damage` is the system's own flag on a damage card. */
export function damageLine(damage, targetNames = []) {
  const times = damage.instances > 1 ? `, ${damage.instances} times` : "";
  const outcome = DAMAGE_OUTCOMES[damage.outcome];
  return `💥 **${plain(damage.abilityName || "Damage")}**${against(targetNames)}: **${damage.amount} damage**${times}${outcome ? ` (${outcome})` : ""}`;
}

export function narrativeLine({ action, value, outcome, dice }) {
  return `🎲 **${plain(action)}**: ${value}, **${plain(outcome)}**${dice.length ? ` (${dice.join(", ")})` : ""}`;
}

export function saveLine({ title, total, result }) {
  return `🎲 **${plain(title)}**: ${total}, **${plain(withoutDashes(result))}**`;
}

export function otherLine({ title, rolls }) {
  const dice = rolls.map((roll) => `${plain(roll.formula)} = **${roll.total}**`).join(", ");
  return `🎲 ${title ? `**${plain(withoutDashes(title))}**: ` : ""}${dice}`;
}

/* ---------------------------------------------------------------- */
/*  Reading a chat message                                          */
/* ---------------------------------------------------------------- */

const isPublic = (message) => !message.blind && !message.whisper?.length;

function parse(html) {
  return new DOMParser().parseFromString(html ?? "", "text/html").body;
}

const textOf = (root, selector) => root.querySelector(selector)?.textContent.replace(/\s+/g, " ").trim() ?? "";

/** A target's name as the players see it. A hidden token gives no name. */
function targetName(scene, actorUuid, tokenId) {
  const actor = fromUuidSync(actorUuid);
  const tokens = tokenId
    ? [scene?.tokens.get(tokenId)].filter(Boolean)
    : actor?.token ? [actor.token] : (scene?.tokens.filter((token) => token.actorId === actor?.id) ?? []);
  if (tokens.length) return tokens.find((token) => !token.hidden)?.name ?? null;
  // No token on that scene: only name characters the players own.
  return actor?.hasPlayerOwner ? actor.name : null;
}

/** What kind of roll a message is and its line for Discord, or null when it isn't a roll we send. */
export function readMessage(message) {
  const flags = message.flags?.["icon-system"] ?? {};
  // The scene the roll happened on, which may not be the one the GM is looking at.
  const scene = game.scenes.get(message.speaker?.scene) ?? canvas.scene;
  if (flags.attack?.roll) {
    const names = flags.attack.targets.map((t) => targetName(scene, t.actorUuid, t.tokenId)).filter(Boolean);
    return { setting: "feedAttacks", line: attackLine(flags.attack, names) };
  }
  if (flags.damage) {
    const names = flags.damage.targets.map((uuid) => targetName(scene, uuid)).filter(Boolean);
    return { setting: "feedDamage", line: damageLine(flags.damage, names) };
  }
  if (!message.rolls?.length) return null;

  const card = parse(message.content);
  if (card.querySelector(".icon-chat-card--narrative")) {
    return {
      setting: "feedNarrative",
      line: narrativeLine({
        action: textOf(card, ".icon-chat-card__action") || "Action",
        value: textOf(card, ".icon-chat-card__value"),
        outcome: withoutDashes(textOf(card, ".icon-chat-card__outcome-label")).replace(/^, /, ""),
        dice: Array.from(card.querySelectorAll(".icon-chat-die"), (die) => die.textContent.trim()),
      }),
    };
  }
  if (card.querySelector(".icon-chat-card--save")) {
    return {
      setting: "feedSaves",
      line: saveLine({
        title: textOf(card, ".icon-chat-card__header strong") || "Save",
        total: textOf(card, ".icon-chat-die--d20"),
        result: textOf(card, ".icon-chat-card__result-label"),
      }),
    };
  }
  const title = parse(message.flavor).textContent.trim() || textOf(card, ".icon-chat-card__header strong");
  return { setting: "feedOther", line: otherLine({ title, rolls: message.rolls }) };
}

/* ---------------------------------------------------------------- */
/*  Sending                                                         */
/* ---------------------------------------------------------------- */

let waiting = null;
let warned = false;

function flush() {
  if (!waiting) return;
  const { name, picture, lines, timer } = waiting;
  waiting = null;
  clearTimeout(timer);
  send({ kind: "rolls", name, picture, messages: [lines.join("\n")] }).then(({ ok, why }) => {
    // Say it once, not for every roll of a fight.
    if (!ok && !warned) ui.notifications.warn(`Rolls aren't reaching Discord. ${why}`);
    warned = !ok;
  });
}

/** Rolls by one character that land together (an attack and its damage) go out as one post. */
function gather(name, picture, line) {
  if (waiting && (waiting.name !== name || waiting.lines.join("\n").length + line.length > 1800)) flush();
  waiting ??= { name, picture, lines: [], timer: null };
  waiting.lines.push(line);
  clearTimeout(waiting.timer);
  waiting.timer = setTimeout(flush, GATHER_MS);
}

function onChatMessage(message) {
  if (!getSetting("feedOn") || !isPublic(message)) return;
  // With two GMs online, only one browser posts.
  if (!game.users.activeGM?.isSelf) return;
  const link = linkFor("rolls");
  if (!link || isDead(link)) return;

  const { actor: actorId, token: tokenId, scene: sceneId, alias } = message.speaker ?? {};
  const token = game.scenes.get(sceneId)?.tokens.get(tokenId);
  if (token?.hidden) return;
  const actor = token?.actor ?? game.actors.get(actorId);
  const byPlayer = actor ? actor.type === "icon" || actor.hasPlayerOwner : !message.author?.isGM;
  if (!byPlayer && !getSetting("feedFoes")) return;

  const roll = readMessage(message);
  if (!roll || !getSetting(roll.setting)) return;
  gather(alias || message.author?.name || "Dice", actor?.img, roll.line);
}

export function startRollFeed() {
  Hooks.on("createChatMessage", (message) => {
    try {
      onChatMessage(message);
    } catch (error) {
      // A roll must never break Foundry's chat because this module couldn't read it.
      console.error("the-city-icon | couldn't read a roll for Discord", error);
    }
  });
}
