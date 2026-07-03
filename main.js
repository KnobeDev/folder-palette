/**
 * Folder Palette — per-folder styling for the file explorer.
 *
 * v0.3.0: day/night color engine. A picked color is auto-adjusted per
 * appearance mode so it always reads (>=4.5:1) — pale yellows darken on the
 * light parchment, deep colors lighten on the dark canvas. Optional explicit
 * dark-mode color, custom font color, CSS background patterns (stripes, dots,
 * grid, checker) drawn from the folder's color, and an emoji shown before the
 * folder name.
 *
 * Pins beat the theme's automatic cycle (!important), survive renames, and
 * are dropped when a folder is deleted. New folders are auto-colored at
 * creation so colors never reshuffle.
 */
"use strict";

const { Plugin, Modal, FuzzySuggestModal, TFolder, Notice } = require("obsidian");

/** Mid-tone auto-assign palette (auto-contrast still corrects per mode). */
const AUTO_PALETTE = [
  "#C2593F", "#3E6B5C", "#3E5C76", "#7A5E91", "#A66E2E", "#2E7D84",
  "#8A3E5F", "#5F7A3E", "#B3543E", "#3E6B7A", "#6B3E7A", "#7A6B3E",
];

const FALLBACK_SWATCHES = [
  "#C2593F", "#E08A70", "#A66E2E", "#D9A55E", "#8A6D00", "#D3B855",
  "#3E6B5C", "#86BFA8", "#15711B", "#7FC98B", "#2E7D84", "#7CC5CE",
  "#3E5C76", "#8FB3D1", "#1857C4", "#6FA8FF", "#7A5E91", "#B9A1D9",
  "#B3261E", "#FF8A80", "#B5560A", "#EDA15F", "#5B3FA8", "#C0A8EE",
];

const EMOJI_PRESETS = ["😂", "🔥", "💀", "🚀", "📚", "🎸", "🧪", "🎨", "🏴‍☠️", "✨", "🧠", "📌"];

const PATTERNS = {
  none:      { label: "None" },
  stripes:   { label: "Stripes" },
  dots:      { label: "Dots" },
  grid:      { label: "Grid" },
  checker:   { label: "Checker" },
  zigzag:    { label: "Zigzag" },
  waves:     { label: "Waves" },
  lines:     { label: "Lines" },
  crosshatch:{ label: "Crosshatch" },
};

const COLORED_TAGS_DATA = ".obsidian/plugins/colored-tags/data.json";

/* Reference canvases the folder rows sit on (Colorful Focus Template). Used
 * only as contrast targets — close enough for any parchment/charcoal theme. */
const LIGHT_BG = "#EFE6CB";
const DARK_BG = "#232323";
const AA = 4.5;

/* ---------- color math ---------- */
function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgbToHex(rgb) {
  return "#" + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
}
function mixRgb(a, b, t) {
  return a.map((v, i) => v + (b[i] - v) * t);
}
function luminance([r, g, b]) {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(l1, l2) {
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}
/** Nudge `hex` toward black (on light bg) or white (on dark bg) until it
 *  clears `target` contrast against `bgHex`. Keeps the hue, fixes the read. */
function ensureContrast(hex, bgHex, target) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  const bgLum = luminance(hexToRgb(bgHex));
  const src = hexToRgb(hex);
  if (contrast(luminance(src), bgLum) >= target) return hex;
  const towards = bgLum > 0.5 ? [0, 0, 0] : [255, 255, 255];
  let lo = 0, hi = 1;
  for (let i = 0; i < 18; i++) {
    const t = (lo + hi) / 2;
    if (contrast(luminance(mixRgb(src, towards, t)), bgLum) >= target) hi = t;
    else lo = t;
  }
  return rgbToHex(mixRgb(src, towards, hi));
}

/** Escape a vault path for a double-quoted CSS attribute selector. */
function cssEscapePath(p) {
  return p.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
/** Escape user text for a CSS content string. */
function cssEscapeContent(s) {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ");
}

/** Pattern background-image + size, tinted from the folder's own color. */
function patternCss(kind) {
  const C = "rgb(from var(--folder-color, #888) r g b / 0.13)";
  switch (kind) {
    case "stripes":
      return `background-image: repeating-linear-gradient(45deg, ${C} 0 6px, transparent 6px 14px);`;
    case "dots":
      return `background-image: radial-gradient(${C} 1.3px, transparent 1.4px); background-size: 11px 11px;`;
    case "grid":
      return `background-image: linear-gradient(${C} 1px, transparent 1px), linear-gradient(90deg, ${C} 1px, transparent 1px); background-size: 13px 13px;`;
    case "checker":
      return `background-image: repeating-conic-gradient(${C} 0% 25%, transparent 0% 50%); background-size: 16px 16px;`;
    case "zigzag":
      return `background-image: linear-gradient(135deg, ${C} 25%, transparent 25%), linear-gradient(225deg, ${C} 25%, transparent 25%), linear-gradient(45deg, ${C} 25%, transparent 25%), linear-gradient(315deg, ${C} 25%, transparent 25%); background-position: 7px 0, 7px 0, 0 0, 0 0; background-size: 14px 14px;`;
    case "waves":
      return `background-image: radial-gradient(circle at 100% 50%, transparent 20%, ${C} 21%, ${C} 30%, transparent 31%), radial-gradient(circle at 0% 50%, transparent 20%, ${C} 21%, ${C} 30%, transparent 31%); background-size: 22px 32px; background-position: 0 0, 0 16px;`;
    case "lines":
      return `background-image: repeating-linear-gradient(0deg, ${C} 0 1px, transparent 1px 7px);`;
    case "crosshatch":
      return `background-image: repeating-linear-gradient(45deg, ${C} 0 1px, transparent 1px 8px), repeating-linear-gradient(-45deg, ${C} 0 1px, transparent 1px 8px);`;
    default:
      return "";
  }
}

/* ---------- image icon picker (Discord/Slack-style custom emoji) ---------- */
const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"]);

class ImagePickModal extends FuzzySuggestModal {
  constructor(app, onPick) {
    super(app);
    this.onPick = onPick;
    this.setPlaceholder("Pick an image from your vault (png, gif, webp…)");
  }
  getItems() {
    return this.app.vault.getFiles().filter((f) => IMAGE_EXTS.has(f.extension.toLowerCase()));
  }
  getItemText(f) {
    return f.path;
  }
  onChooseItem(f) {
    this.onPick(f.path);
  }
}

/* ---------- modal ---------- */
class FolderStyleModal extends Modal {
  constructor(app, plugin, folder) {
    super(app);
    this.plugin = plugin;
    this.folder = folder;
    this.cfg = Object.assign({}, plugin.data.folders[folder.path]);
  }

  async onOpen() {
    const { contentEl } = this;
    contentEl.addClass("folder-palette-modal");
    this.titleEl.setText(`Folder style — ${this.folder.path}`);

    /* --- Color --- */
    this.section(contentEl, "Folder color", "Auto-adjusted per light/dark mode so it always reads.");
    const swatches = await this.plugin.getSwatches();
    const grid = contentEl.createDiv({ cls: "folder-palette-grid", attr: { role: "group", "aria-label": "Color swatches" } });
    this.swatchEls = [];
    for (const hex of swatches) {
      const b = grid.createEl("button", { cls: "folder-palette-swatch", attr: { "aria-label": `Color ${hex}`, title: hex } });
      b.style.setProperty("--swatch", hex);
      b.dataset.hex = hex.toLowerCase();
      b.onclick = () => { this.cfg.color = hex; this.refreshSelection(); };
      this.swatchEls.push(b);
    }
    const row = contentEl.createDiv({ cls: "folder-palette-custom" });
    row.createEl("label", { text: "Custom", attr: { for: "fp-color" } });
    this.colorInput = row.createEl("input", { attr: { type: "color", id: "fp-color", value: this.cfg.color ?? "#C2593F" } });
    const use = row.createEl("button", { text: "Use" });
    use.onclick = () => { this.cfg.color = this.colorInput.value; this.refreshSelection(); };
    this.previewEl = row.createSpan({ cls: "folder-palette-preview" });

    /* --- Dark-mode override --- */
    const darkRow = contentEl.createDiv({ cls: "folder-palette-custom" });
    const darkChk = darkRow.createEl("input", { attr: { type: "checkbox", id: "fp-dark-auto" } });
    darkChk.checked = !this.cfg.darkColor;
    darkRow.createEl("label", { text: "Auto dark-mode color", attr: { for: "fp-dark-auto" } });
    this.darkInput = darkRow.createEl("input", { attr: { type: "color", id: "fp-dark", value: this.cfg.darkColor ?? "#D9A55E" } });
    this.darkInput.disabled = darkChk.checked;
    darkChk.onchange = () => {
      this.darkInput.disabled = darkChk.checked;
      if (darkChk.checked) delete this.cfg.darkColor;
      else this.cfg.darkColor = this.darkInput.value;
      this.refreshSelection();
    };
    this.darkInput.oninput = () => { this.cfg.darkColor = this.darkInput.value; this.refreshSelection(); };

    /* --- Font color --- */
    this.section(contentEl, "Font color", "Default: the folder color itself.");
    const fontRow = contentEl.createDiv({ cls: "folder-palette-custom" });
    const fontChk = fontRow.createEl("input", { attr: { type: "checkbox", id: "fp-font-custom" } });
    fontChk.checked = !!this.cfg.textColor;
    fontRow.createEl("label", { text: "Custom font color", attr: { for: "fp-font-custom" } });
    this.fontInput = fontRow.createEl("input", { attr: { type: "color", id: "fp-font", value: this.cfg.textColor ?? "#2C261F" } });
    this.fontInput.disabled = !fontChk.checked;
    fontChk.onchange = () => {
      this.fontInput.disabled = !fontChk.checked;
      if (fontChk.checked) this.cfg.textColor = this.fontInput.value;
      else delete this.cfg.textColor;
    };
    this.fontInput.oninput = () => { this.cfg.textColor = this.fontInput.value; };

    /* --- Pattern --- */
    this.section(contentEl, "Background pattern", "Drawn from the folder's color.");
    const pats = contentEl.createDiv({ cls: "folder-palette-patterns", attr: { role: "group", "aria-label": "Background patterns" } });
    this.patternEls = {};
    for (const [key, meta] of Object.entries(PATTERNS)) {
      const b = pats.createEl("button", { cls: "folder-palette-pattern", text: meta.label, attr: { "aria-pressed": "false" } });
      if (key !== "none") b.style.cssText += patternCss(key).replace(/var\(--folder-color, #888\)/g, this.cfg.color ?? "#C2593F");
      b.onclick = () => {
        this.cfg.pattern = key === "none" ? undefined : key;
        if (!this.cfg.pattern) delete this.cfg.pattern;
        this.refreshSelection();
      };
      this.patternEls[key] = b;
    }

    /* --- Emoji --- */
    this.section(contentEl, "Emoji", "Shown before the folder name. Any emoji or short text.");
    const emRow = contentEl.createDiv({ cls: "folder-palette-custom" });
    this.emojiInput = emRow.createEl("input", {
      cls: "folder-palette-emoji-input",
      attr: { type: "text", placeholder: "🎸", maxlength: "8", "aria-label": "Folder emoji", value: this.cfg.emoji ?? "" },
    });
    this.emojiInput.oninput = () => {
      const v = this.emojiInput.value.trim();
      if (v) { this.cfg.emoji = v; delete this.cfg.icon; this.iconLabel?.setText("(none)"); }
      else delete this.cfg.emoji;
    };
    const presets = contentEl.createDiv({ cls: "folder-palette-emoji-presets" });
    for (const e of EMOJI_PRESETS) {
      const b = presets.createEl("button", { text: e, cls: "folder-palette-emoji-preset", attr: { "aria-label": `Use ${e}` } });
      b.onclick = () => {
        this.emojiInput.value = e;
        this.cfg.emoji = e;
        delete this.cfg.icon;
        this.iconLabel?.setText("(none)");
      };
    }

    /* --- Custom image icon --- */
    this.section(contentEl, "Custom image icon", "Your own meme icons — any image in the vault (animated GIFs too), like Discord/Slack custom emoji. Replaces the emoji.");
    const iconRow = contentEl.createDiv({ cls: "folder-palette-custom" });
    this.iconLabel = iconRow.createSpan({ cls: "folder-palette-icon-path", text: this.cfg.icon ?? "(none)" });
    const pick = iconRow.createEl("button", { text: "Choose image…" });
    pick.onclick = () =>
      new ImagePickModal(this.app, (path) => {
        this.cfg.icon = path;
        delete this.cfg.emoji;
        this.emojiInput.value = "";
        this.iconLabel.setText(path);
      }).open();
    const rmIcon = iconRow.createEl("button", { text: "Remove icon" });
    rmIcon.onclick = () => {
      delete this.cfg.icon;
      this.iconLabel.setText("(none)");
    };

    /* --- Actions --- */
    const actions = contentEl.createDiv({ cls: "folder-palette-actions" });
    const save = actions.createEl("button", { text: "Save", cls: "mod-cta" });
    save.onclick = async () => {
      await this.plugin.setFolder(this.folder.path, Object.keys(this.cfg).length ? this.cfg : null);
      this.close();
    };
    if (this.plugin.data.folders[this.folder.path]) {
      const clear = actions.createEl("button", { text: "Clear styling (back to automatic)" });
      clear.onclick = async () => { await this.plugin.setFolder(this.folder.path, null); this.close(); };
    }
    const cancel = actions.createEl("button", { text: "Cancel" });
    cancel.onclick = () => this.close();

    this.refreshSelection();
  }

  section(parent, title, hint) {
    const h = parent.createDiv({ cls: "folder-palette-section" });
    h.createEl("strong", { text: title });
    if (hint) h.createSpan({ cls: "folder-palette-hint", text: " — " + hint });
  }

  refreshSelection() {
    const cur = (this.cfg.color ?? "").toLowerCase();
    for (const b of this.swatchEls) b.toggleClass("is-current", b.dataset.hex === cur);
    for (const [key, b] of Object.entries(this.patternEls)) {
      b.setAttr("aria-pressed", String((this.cfg.pattern ?? "none") === key));
      b.toggleClass("is-current", (this.cfg.pattern ?? "none") === key);
    }
    // Live preview of the per-mode resolved colors.
    if (this.cfg.color) {
      const lightC = ensureContrast(this.cfg.color, LIGHT_BG, AA);
      const darkC = this.cfg.darkColor ?? ensureContrast(this.cfg.color, DARK_BG, AA);
      this.previewEl.empty();
      const l = this.previewEl.createSpan({ cls: "folder-palette-chip", text: "day" });
      l.style.cssText = `background:${LIGHT_BG};color:${lightC};`;
      const d = this.previewEl.createSpan({ cls: "folder-palette-chip", text: "night" });
      d.style.cssText = `background:${DARK_BG};color:${darkC};`;
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

/* ---------- plugin ---------- */
module.exports = class FolderPalettePlugin extends Plugin {
  async onload() {
    const raw = (await this.loadData()) ?? {};
    // v0.2 → v0.3 migration: colors map becomes folders map.
    if (raw.colors && !raw.folders) {
      raw.folders = {};
      for (const [p, c] of Object.entries(raw.colors)) raw.folders[p] = { color: c };
      delete raw.colors;
    }
    this.data = Object.assign({ folders: {}, autoIndex: 0, autoColorNew: true }, raw);

    this.styleEl = document.head.createEl("style", { attr: { id: "folder-palette-css" } });
    this.applyCss();

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFolder)) return;
        menu.addItem((item) =>
          item
            .setTitle("Set folder style…")
            .setIcon("palette")
            .onClick(() => new FolderStyleModal(this.app, this, file).open()),
        );
      }),
    );

    // Auto-color newly created folders (deferred past the startup index scan).
    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(
        this.app.vault.on("create", (file) => {
          if (!this.data.autoColorNew) return;
          if (!(file instanceof TFolder) || file.path in this.data.folders) return;
          const color = this.nextAutoColor();
          this.data.folders[file.path] = { color };
          void this.persist();
          new Notice(`Folder colored ${color} — right-click to change.`);
        }),
      );
    });

    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        let dirty = false;
        if (file instanceof TFolder && oldPath in this.data.folders) {
          this.data.folders[file.path] = this.data.folders[oldPath];
          delete this.data.folders[oldPath];
          dirty = true;
        }
        // Keep custom image icons attached when the image file itself moves.
        for (const cfg of Object.values(this.data.folders)) {
          if (cfg && cfg.icon === oldPath) {
            cfg.icon = file.path;
            dirty = true;
          }
        }
        if (dirty) void this.persist();
      }),
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (file instanceof TFolder && file.path in this.data.folders) {
          delete this.data.folders[file.path];
          void this.persist();
        }
      }),
    );

    this.addCommand({
      id: "color-all-folders",
      name: "Color all folders now",
      callback: () => void this.colorAllFolders(),
    });
    this.addCommand({
      id: "clear-all-folder-colors",
      name: "Clear all folder styling (back to automatic cycle)",
      callback: async () => {
        const n = Object.keys(this.data.folders).length;
        this.data.folders = {};
        await this.persist();
        new Notice(`Cleared styling on ${n} folder${n === 1 ? "" : "s"}.`);
      },
    });
  }

  onunload() {
    this.styleEl?.remove();
  }

  nextAutoColor() {
    const color = AUTO_PALETTE[this.data.autoIndex % AUTO_PALETTE.length];
    this.data.autoIndex += 1;
    return color;
  }

  async colorAllFolders() {
    const folders = this.app.vault
      .getAllLoadedFiles()
      .filter((f) => f instanceof TFolder && f.path !== "/")
      .sort((a, b) => a.path.localeCompare(b.path));
    let assigned = 0;
    for (const f of folders) {
      if (this.data.folders[f.path]?.color) continue;
      this.data.folders[f.path] = Object.assign({}, this.data.folders[f.path], { color: this.nextAutoColor() });
      assigned += 1;
    }
    await this.persist();
    new Notice(
      assigned
        ? `Colored ${assigned} folder${assigned === 1 ? "" : "s"}. Right-click any folder to adjust.`
        : "Every folder already has a color. Right-click a folder to change it.",
    );
  }

  async setFolder(path, cfgOrNull) {
    if (cfgOrNull === null) delete this.data.folders[path];
    else this.data.folders[path] = cfgOrNull;
    await this.persist();
  }

  async persist() {
    await this.saveData(this.data);
    this.applyCss();
  }

  /** Generate per-folder CSS: mode-resolved colors (auto-contrast), optional
   *  font color, background pattern, and emoji. !important beats the theme's
   *  automatic nth-child cycle at any depth. */
  applyCss() {
    const rules = [];
    for (const [p, cfg] of Object.entries(this.data.folders)) {
      if (!cfg || typeof cfg !== "object") continue;
      const sel = `.nav-folder:has(> .nav-folder-title[data-path="${cssEscapePath(p)}"])`;
      if (cfg.color) {
        const lightC = ensureContrast(cfg.color, LIGHT_BG, AA);
        const darkC = cfg.darkColor ?? ensureContrast(cfg.color, DARK_BG, AA);
        rules.push(`body.theme-light ${sel} { --folder-color: ${lightC} !important; }`);
        rules.push(`body.theme-dark ${sel} { --folder-color: ${darkC} !important; }`);
      }
      if (cfg.textColor) {
        rules.push(`body.theme-light ${sel} > .nav-folder-title { color: ${ensureContrast(cfg.textColor, LIGHT_BG, AA)} !important; }`);
        rules.push(`body.theme-dark ${sel} > .nav-folder-title { color: ${ensureContrast(cfg.textColor, DARK_BG, AA)} !important; }`);
      }
      if (cfg.pattern && PATTERNS[cfg.pattern]) {
        rules.push(`${sel} { ${patternCss(cfg.pattern)} }`);
      }
      if (cfg.icon && this.app.vault.getAbstractFileByPath(cfg.icon)) {
        // Custom image icon (Discord/Slack-style): rendered as a sized inline
        // background so any image — including animated GIFs — scales to the row.
        const url = this.app.vault.adapter.getResourcePath(cfg.icon).replace(/"/g, '\\"');
        rules.push(
          `${sel} > .nav-folder-title .tree-item-inner::before { content: ""; display: inline-block; ` +
          `width: 1.15em; height: 1.15em; margin-right: 4px; vertical-align: -0.18em; ` +
          `background: url("${url}") center / contain no-repeat; }`,
        );
      } else if (cfg.emoji) {
        rules.push(`${sel} > .nav-folder-title .tree-item-inner::before { content: "${cssEscapeContent(cfg.emoji)} "; }`);
      }
    }
    this.styleEl.textContent = rules.join("\n");
  }

  /** Swatch set: Colored Tags' custom palette when present, else built-ins. */
  async getSwatches() {
    try {
      const raw = await this.app.vault.adapter.read(COLORED_TAGS_DATA);
      const custom = JSON.parse(raw)?.palette?.custom;
      if (typeof custom === "string" && custom.length) {
        const list = custom
          .split("-")
          .filter((h) => /^[0-9a-fA-F]{6}$/.test(h))
          .map((h) => "#" + h);
        if (list.length >= 8) return list;
      }
    } catch (_) {
      /* Colored Tags absent — use built-ins. */
    }
    return FALLBACK_SWATCHES;
  }
};
