// Events: the fields inside a command (speech, emote picker, music, text and number fields).
// Loaded as a plain script (see index.html): it shares globals with the other files in this folder.

// A line of speech: a clickable portrait face and the words, like the dialogue pages. The face is the "$n" the words start with.
// In the form it is one line of plain text, cut off with an ellipsis. Clicking it opens the portrait and a text box in the preview pane.
// `panes` collects this field's pane owner so the command list can close it when the list is redrawn.
function dialogueField(words, onInput, panes = []) {
  const m = /^(\$\d+)([\s\S]*)$/.exec(words);
  const state = { face: m ? m[1] : null, text: m ? m[2] : words }; // no "$n" at the start means the default (neutral) face
  const emit = () => onInput((state.face ?? "") + state.text);
  let refresh = () => {};
  const reaction = {
    get face() {
      return state.face ?? "$0";
    },
    set face(value) {
      state.face = value;
      emit();
      refresh();
    },
  };
  const line = paneLine({
    text: () => (state.face ?? "") + state.text,
    emptyText: "Click to write what they say",
    title: "Speak",
    panes,
    build: () => {
      const text = el("textarea", { value: state.text, rows: 5, title: "Words", placeholder: "What they say" });
      text.addEventListener("input", () => {
        state.text = text.value;
        emit();
        refresh();
      });
      const pane = el("div", { className: "preview-body centered" },
        speechBox(text, faceButton(reaction, assetUrl("portrait"))),
        el("p", { className: "hint", textContent: "Click the portrait for the next face. Edits here and in the form stay in step." }));
      return { pane, focus: text };
    },
  });
  refresh = line.refresh;
  return line.node;
}

// --- Emote picker ---
// gameSprites/emotes.png is the game's emote sheet: 16px frames, four to a row. An emote's number is its first frame (4, 8, 12 ...).
const EMOTE_COLUMNS = 4;
const EMOTE_ROWS = 16;
const EMOTE_SCALE = 3;
const emoteIcon = (n, scale = EMOTE_SCALE) => {
  const size = 16 * scale;
  const icon = el("span", { className: "emote-icon" });
  icon.style.cssText = `width:${size}px;height:${size}px;background-image:url("/gameSprites/emotes.png");background-size:${EMOTE_COLUMNS * size}px ${EMOTE_ROWS * size}px;background-position:-${(n % EMOTE_COLUMNS) * size}px -${Math.floor(n / EMOTE_COLUMNS) * size}px`;
  return icon;
};
let emoteDialog = null;
function chooseEmote(current, onChoose) {
  if (!emoteDialog) {
    const grid = el("div", { className: "emote-grid" });
    emoteDialog = createDialog({ className: "emote-dialog", head: [el("strong", { textContent: "Choose an emote", style: "flex:1" })] }, grid);
    emoteDialog.grid = grid;
  }
  emoteDialog.grid.replaceChildren(
    ...Array.from({ length: EMOTE_ROWS - 1 }, (_, i) => (i + 1) * EMOTE_COLUMNS).map((n) =>
      el(
        "button",
        {
          type: "button",
          className: `emote-choice${String(n) === String(current) ? " current" : ""}`,
          title: `Emote ${n}`,
          onclick: () => {
            onChoose(String(n));
            emoteDialog.close();
          },
        },
        emoteIcon(n),
        el("span", { textContent: n })
      )
    )
  );
  emoteDialog.showModal();
}
function emoteField(value, onInput) {
  const button = el("button", { type: "button", className: "emote-button", title: "Choose an emote" });
  const draw = () => {
    const n = Number(value);
    button.replaceChildren(...(value !== "" && Number.isInteger(n) && n >= 0 && n < EMOTE_COLUMNS * EMOTE_ROWS ? [emoteIcon(n)] : []), el("span", { textContent: value === "" ? "Choose..." : value }));
  };
  button.addEventListener("click", () =>
    chooseEmote(value, (chosen) => {
      value = chosen;
      onInput(chosen);
      draw();
    })
  );
  draw();
  return button;
}

function commandField(field, value, onInput, panes) {
  if (field.kind === "dialogue") return dialogueField(value, onInput, panes);
  if (field.kind === "emote") return emoteField(value, onInput);
  if (field.kind === "music") {
    // The game's tracks, plus the character's own uploaded ones
    const tracks = [...eventCustomTracks.map((id) => [id, `Your track: ${id}`]), ...MUSIC.filter(([v]) => v !== "none")];
    const select = choiceSelect(tracks, value, field.title);
    select.addEventListener("change", () => onInput(select.value));
    return select;
  }
  let node;
  if (field.kind === "select") node = fieldSelect(field, value);
  else if (field.kind === "textarea") node = el("textarea", { value, rows: 2, title: field.title, placeholder: field.placeholder || "" });
  else {
    node = el("input", { type: field.kind === "number" ? "number" : "text", value, title: field.title, placeholder: field.placeholder || "" });
    if (field.min !== undefined) node.min = field.min;
    if (field.size) node.size = field.size;
  }
  node.addEventListener(field.kind === "select" ? "change" : "input", () => onInput(node.value));
  if (field.kind === "textarea") node.classList.add("wide");
  if (field.narrow) node.classList.add("narrow");
  if (field.small) node.classList.add("small");
  return node;
}

// --- Show frame preview ---
// Shows the sprite frame a "Show frame" command picks, in the preview pane. Only the new character ({name}) has a sprite sheet here.
// `values` is the command's live [who, frame] list. Returns { button, refresh, open }; call refresh() whenever a value changes.
function framePreview(values, panes) {
  let box = null; // the pane's content while it is open
  const button = actionButton("Preview", () => open(), { title: "Show this frame in the preview pane" });
  const closed = () => {
    box = null;
    button.classList.remove("selected");
  };
  panes.push(closed);

  async function refresh() {
    if (!box) return;
    const mine = box;
    const [who, frame] = values;
    const n = Number(frame);
    if (who.trim() !== "{name}") return mine.replaceChildren(el("p", { className: "hint", textContent: `Only {name}, the new character, has a sprite sheet to show here. "${who}" isn't previewed.` }));
    if (frame === "" || !Number.isInteger(n) || n < 0) return mine.replaceChildren(el("p", { className: "hint", textContent: "Type a frame number to see it." }));
    let image;
    try {
      image = await loadImage(assetUrl("sprite"));
    } catch {
      if (box === mine) mine.replaceChildren(el("p", { className: "editor-message", textContent: "No sprite sheet uploaded yet (Assets tab)." }));
      return;
    }
    if (box !== mine) return;
    const columns = Math.max(1, Math.floor(image.width / SPRITE_W));
    const total = columns * Math.floor(image.height / SPRITE_H);
    if (n >= total) return mine.replaceChildren(el("p", { className: "hint", textContent: `Frame ${n} isn't in the sheet (0 to ${total - 1}).` }));
    const canvas = el("canvas", { className: "preview-big" });
    drawTile(canvas, image, (n % columns) * SPRITE_W, Math.floor(n / columns) * SPRITE_H, SPRITE_W, SPRITE_H, 8);
    mine.replaceChildren(el("div", { className: "preview-stage" }, canvas, el("p", { className: "hint", textContent: `Frame ${n}` })));
  }

  function open() {
    if (box) return;
    box = el("div", { className: "preview-body centered" });
    showInPane("Show frame", box, closed);
    button.classList.add("selected");
    refresh();
  }
  return { button, refresh, open };
}
