// The DM screen: a window for the GM, opened from the token controls. It posts to Discord under
// any name, and chooses which Foundry rolls are sent there too.

import { MESSAGE_LIMIT, buildMessages, parseLink } from "./discord.mjs";
import { FEED_OPTIONS, MODULE_ID, getSetting, setSetting } from "./settings.mjs";
import { client, isDead, linkFor, pictureUrl, recent, revive, send, takeBack, watchers } from "./posting.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const NARRATOR = { name: "Narrator", img: "" };
const LINK_FIELDS = { story: "storyLink", rolls: "rollLink" };
const STATUS_TEXT = { sending: "Sending", sent: "Sent", failed: "Not sent", partly: "Partly sent", removed: "Taken back" };

/** A character's portrait, or its token picture when the portrait is only a placeholder icon. */
function pictureOf(actor, token) {
  const pictures = [actor?.img, token?.texture?.src].filter((src) => src && !src.endsWith(".svg"));
  return pictures[0] ?? "";
}

/** The post as Foundry chat shows it, with the same title, quote, bold and italics. */
function foundryHtml({ title, text, quote }) {
  const format = (line) => foundry.utils.escapeHTML(line)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>");
  const paragraphs = text.trim().split(/\n{2,}/).filter(Boolean)
    .map((paragraph) => `<p>${paragraph.split("\n").map(format).join("<br>")}</p>`).join("");
  const heading = title.trim() ? `<h3>${format(title.trim())}</h3>` : "";
  return heading + (quote && paragraphs ? `<blockquote>${paragraphs}</blockquote>` : paragraphs);
}

export class DMScreen extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "city-dm-screen",
    classes: ["city-dm-screen"],
    position: { width: 460, height: "auto" },
    window: { title: "DM screen", icon: "fa-solid fa-tower-broadcast", resizable: true },
    actions: {
      post: DMScreen.#onPost,
      saveName: DMScreen.#onSaveName,
      forgetName: DMScreen.#onForgetName,
      choosePicture: DMScreen.#onChoosePicture,
      clearPicture: DMScreen.#onClearPicture,
      takeBack: DMScreen.#onTakeBack,
      editLinks: DMScreen.#onEditLinks,
      saveLink: DMScreen.#onSaveLink,
      forgetLink: DMScreen.#onForgetLink,
    },
  };

  static PARTS = {
    compose: { template: `modules/${MODULE_ID}/templates/compose.hbs` },
    rolls: { template: `modules/${MODULE_ID}/templates/rolls.hbs` },
    recent: { template: `modules/${MODULE_ID}/templates/recent.hbs` },
    links: { template: `modules/${MODULE_ID}/templates/links.hbs` },
  };

  static #instance = null;

  /** Open the DM screen, or bring it to the front. Closing it keeps the unsent text. */
  static open() {
    if (!game.user.isGM) return null;
    this.#instance ??= new this();
    this.#instance.render({ force: true });
    return this.#instance;
  }

  #draft = { ...NARRATOR, title: "", text: "", quote: true };
  #posting = false;
  /** The quote tick box as it was before a half-sent post switched it off. */
  #quoteBefore = null;
  #editingLinks = false;
  #linkNotes = {};

  // The links part shows when a link has stopped working. Leave it alone while a link is being pasted.
  #onRecentChanged = () => this.rendered && this.render({ parts: this.#editingLinks ? ["recent"] : ["recent", "links"] });
  #onTokensChanged = () => this.#fillSpeakers();

  /* ---------------------------------------------------------------- */
  /*  Showing it                                                      */
  /* ---------------------------------------------------------------- */

  async _prepareContext() {
    const story = linkFor("story");
    const { name, img } = this.#draft;
    const publicImg = pictureUrl(img);
    return {
      draft: this.#draft,
      echo: getSetting("echoToFoundry"),
      posting: this.#posting,
      connected: !!story,
      hiddenPicture: !!img && !publicImg,
      isSaved: getSetting("savedNames").some((saved) => saved.name === name),
      feedOn: getSetting("feedOn"),
      feedOptions: FEED_OPTIONS.map((option) => ({ ...option, on: getSetting(option.key) })),
      recent: recent.map((entry) => ({
        ...entry,
        statusText: STATUS_TEXT[entry.status],
        canTakeBack: entry.ids.length > 0 && entry.status !== "sending",
      })),
      editingLinks: this.#editingLinks || !story,
      links: [
        this.#describeLink("story", "Story channel", "Your descriptions and characters' lines go here."),
        this.#describeLink("rolls", "Rolls channel", "Optional. Without it, rolls go to the story channel."),
      ],
    };
  }

  #describeLink(kind, label, hint) {
    const link = parseLink(getSetting(LINK_FIELDS[kind]));
    const note = this.#linkNotes[kind] ?? (link && isDead(link) ? { text: "Discord no longer accepts this link.", bad: true } : null);
    return { kind, label, hint, set: !!link, note };
  }

  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    watchers.add(this.#onRecentChanged);
    for (const hook of ["canvasReady", "createToken", "updateToken", "deleteToken"]) Hooks.on(hook, this.#onTokensChanged);
  }

  _onClose(options) {
    super._onClose(options);
    watchers.delete(this.#onRecentChanged);
    for (const hook of ["canvasReady", "createToken", "updateToken", "deleteToken"]) Hooks.off(hook, this.#onTokensChanged);
  }

  _attachPartListeners(partId, element, options) {
    super._attachPartListeners(partId, element, options);
    if (partId === "compose") this.#listenToCompose(element);
    if (partId === "rolls") {
      element.addEventListener("change", async ({ target }) => {
        await setSetting(target.name, target.checked);
        this.render({ parts: ["rolls"] });
      });
    }
    if (partId === "links") {
      element.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || !event.target.matches("input")) return;
        event.preventDefault();
        event.target.closest("[data-kind]").querySelector('[data-action="saveLink"]').click();
      });
    }
  }

  #listenToCompose(element) {
    const draft = this.#draft;
    this.#fillSpeakers(element);
    this.#showLength(element);

    element.addEventListener("input", ({ target }) => {
      if (!["name", "title", "text"].includes(target.name)) return;
      draft[target.name] = target.value;
      this.#showLength(element);
    });
    element.addEventListener("change", ({ target }) => {
      if (target.name === "quote") {
        draft.quote = target.checked;
        this.#showLength(element);
      }
      if (target.name === "echo") setSetting("echoToFoundry", target.checked);
      if (target.name === "name") this.render({ parts: ["compose"] });
      if (target.name === "speaker") this.#speakAs(target.value);
    });
    element.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      this.#post();
    });
    element.addEventListener("dragover", (event) => event.preventDefault());
    element.addEventListener("drop", (event) => this.#onDrop(event));
  }

  /** The "Speak as" list: the narrator, saved names, then everyone with a token on this scene. */
  #fillSpeakers(element = this.element) {
    const select = element?.querySelector('select[name="speaker"]');
    if (!select) return;
    const option = (value, text) => Object.assign(document.createElement("option"), { value, textContent: text });
    const group = (label, options) => {
      const node = Object.assign(document.createElement("optgroup"), { label });
      node.append(...options);
      return node;
    };

    const saved = getSetting("savedNames").map(({ name }, i) => option(`saved.${i}`, name));
    const seen = new Set();
    const tokens = (canvas.scene?.tokens.contents ?? [])
      .filter((token) => token.actor?.type !== "clock" && !seen.has(token.name) && seen.add(token.name))
      .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))
      .map((token) => option(`token.${token.id}`, token.hidden ? `${token.name} (hidden)` : token.name));

    select.replaceChildren(option("", "Choose who speaks"), option("narrator", "Narrator"));
    if (saved.length) select.append(group("Saved names", saved));
    if (tokens.length) select.append(group("On this scene", tokens));
  }

  #speakAs(value) {
    const [source, id] = value.split(".");
    if (source === "narrator") Object.assign(this.#draft, NARRATOR);
    if (source === "saved") Object.assign(this.#draft, getSetting("savedNames")[Number(id)]);
    if (source === "token") {
      const token = canvas.scene?.tokens.get(id);
      if (token) Object.assign(this.#draft, { name: token.name, img: pictureOf(token.actor, token) });
    }
    this.render({ parts: ["compose"] });
  }

  async #onDrop(event) {
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if (data?.type !== "Actor") return;
    event.preventDefault();
    const actor = await fromUuid(data.uuid);
    if (!actor) return;
    Object.assign(this.#draft, { name: actor.name, img: pictureOf(actor, actor.prototypeToken) });
    this.render({ parts: ["compose"] });
  }

  #showLength(element) {
    const messages = buildMessages(this.#draft);
    const length = messages.reduce((sum, message) => sum + message.length, 0);
    const counter = element.querySelector(".city-dm-screen__length");
    counter.textContent = messages.length > 1
      ? `${length.toLocaleString()} characters, goes out as ${messages.length} posts`
      : `${length.toLocaleString()} / ${MESSAGE_LIMIT.toLocaleString()}`;
  }

  /* ---------------------------------------------------------------- */
  /*  Posting                                                         */
  /* ---------------------------------------------------------------- */

  static #onPost() {
    return this.#post();
  }

  async #post() {
    if (this.#posting) return;
    const draft = this.#draft;
    const messages = buildMessages(draft);
    if (!messages.length) return ui.notifications.warn("Write something to post first.");
    if (!linkFor("story")) return ui.notifications.warn("Paste a Discord link first.");

    const post = { ...draft };
    this.#posting = true;
    await this.render({ parts: ["compose"] });
    const { ok, why, unsent } = await send({ kind: "story", name: post.name, picture: post.img, messages });
    this.#posting = false;

    if (ok) {
      Object.assign(draft, { title: "", text: "", quote: this.#quoteBefore ?? draft.quote });
      this.#quoteBefore = null;
    } else {
      // Keep only what didn't arrive, already formatted, so posting again repeats nothing.
      if (unsent.length < messages.length) {
        this.#quoteBefore ??= draft.quote;
        Object.assign(draft, { title: "", text: unsent.join("\n"), quote: false });
      }
      ui.notifications.error(why);
    }
    await this.render({ parts: ["compose", "links"] });
    this.element?.querySelector('textarea[name="text"]')?.focus();

    if (ok && getSetting("echoToFoundry")) {
      await foundry.documents.ChatMessage.implementation.create({ speaker: { alias: post.name }, content: foundryHtml(post) });
    }
  }

  static #onTakeBack(event, target) {
    return takeBack(Number(target.dataset.key));
  }

  /* ---------------------------------------------------------------- */
  /*  Names and pictures                                              */
  /* ---------------------------------------------------------------- */

  static async #onSaveName() {
    const name = this.#draft.name.trim();
    if (!name) return ui.notifications.warn("Type a name to save first.");
    const others = getSetting("savedNames").filter((saved) => saved.name !== name);
    const names = [...others, { name, img: this.#draft.img }].sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
    await setSetting("savedNames", names);
    this.#draft.name = name;
    this.render({ parts: ["compose"] });
  }

  static async #onForgetName() {
    await setSetting("savedNames", getSetting("savedNames").filter((saved) => saved.name !== this.#draft.name));
    this.render({ parts: ["compose"] });
  }

  static #onChoosePicture() {
    const FilePicker = foundry.applications.apps.FilePicker.implementation;
    new FilePicker({
      type: "image",
      current: this.#draft.img,
      callback: (path) => {
        this.#draft.img = path;
        this.render({ parts: ["compose"] });
      },
    }).render({ force: true });
  }

  static #onClearPicture() {
    this.#draft.img = "";
    this.render({ parts: ["compose"] });
  }

  /* ---------------------------------------------------------------- */
  /*  Discord links                                                   */
  /* ---------------------------------------------------------------- */

  static #onEditLinks() {
    this.#editingLinks = !this.#editingLinks;
    this.#linkNotes = {};
    this.render({ parts: ["links"] });
  }

  static async #onSaveLink(event, target) {
    const row = target.closest("[data-kind]");
    const { kind } = row.dataset;
    const text = row.querySelector("input").value.trim();
    const link = parseLink(text);
    if (!link) {
      this.#linkNotes[kind] = { text: "That isn't a Discord webhook link. It starts with https://discord.com/api/webhooks/", bad: true };
      return this.render({ parts: ["links"] });
    }
    revive(link);
    this.#editingLinks = true;
    let note;
    try {
      const hookName = await client.check(link);
      note = { text: `Connected${hookName ? ` to the webhook "${hookName}"` : ""}.` };
    } catch (error) {
      note = error.dead
        ? { text: "Discord doesn't know this link. Copy it again from the channel's settings.", bad: true, rejected: true }
        : { text: "Saved, but Discord didn't answer the check. Send a short post to test it.", bad: true };
    }
    this.#linkNotes[kind] = note;
    if (!note.rejected) await setSetting(LINK_FIELDS[kind], text);
    this.render({ parts: ["compose", "links"] });
  }

  static async #onForgetLink(event, target) {
    const { kind } = target.closest("[data-kind]").dataset;
    await setSetting(LINK_FIELDS[kind], "");
    delete this.#linkNotes[kind];
    this.render({ parts: ["compose", "links"] });
  }
}
