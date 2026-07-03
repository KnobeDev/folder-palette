/**
 * Folder Palette — per-folder highlight colors for the file explorer.
 *
 * - Right-click a folder → "Set folder color…" for a swatch grid (Colored Tags
 *   palette when installed, else built-ins) plus a custom picker.
 * - New folders are auto-colored with the next palette color at creation, so
 *   colors are stable: adding folders never reshuffles existing ones.
 * - Command "Color all folders now" pins every uncolored folder a distinct
 *   color in tree order — a one-shot fix when the automatic CSS cycle and the
 *   real DOM disagree.
 * - Pins are mode-aware: dark mode lightens the pinned color via color-mix so
 *   folder text stays readable on the dark canvas.
 * - Pins beat the theme's automatic cycle (!important), survive renames, and
 *   are dropped when a folder is deleted.
 */
"use strict";

const { Plugin, Modal, TFolder, Notice } = require("obsidian");

/** Mid-tone auto-assign palette: legible on both the parchment and the dark
 *  canvas (dark mode additionally lightens via color-mix). */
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

const COLORED_TAGS_DATA = ".obsidian/plugins/colored-tags/data.json";

/** Escape a vault path for use inside a double-quoted CSS attribute selector. */
function cssEscapePath(p) {
  return p.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

class FolderColorModal extends Modal {
  constructor(app, plugin, folder) {
    super(app);
    this.plugin = plugin;
    this.folder = folder;
  }

  async onOpen() {
    const { contentEl } = this;
    contentEl.addClass("folder-palette-modal");
    this.titleEl.setText(`Folder color — ${this.folder.path}`);

    const current = this.plugin.data.colors[this.folder.path] ?? null;

    const swatches = await this.plugin.getSwatches();
    const grid = contentEl.createDiv({
      cls: "folder-palette-grid",
      attr: { role: "group", "aria-label": "Color swatches" },
    });
    for (const hex of swatches) {
      const b = grid.createEl("button", {
        cls: "folder-palette-swatch",
        attr: { "aria-label": `Set folder color ${hex}`, title: hex },
      });
      b.style.setProperty("--swatch", hex);
      if (current && current.toLowerCase() === hex.toLowerCase()) b.addClass("is-current");
      b.onclick = () => void this.pick(hex);
    }

    const customRow = contentEl.createDiv({ cls: "folder-palette-custom" });
    const inputId = "folder-palette-custom-input";
    customRow.createEl("label", { text: "Custom color", attr: { for: inputId } });
    const input = customRow.createEl("input", {
      attr: { type: "color", id: inputId, value: current ?? "#C2593F" },
    });
    const apply = customRow.createEl("button", { text: "Apply", cls: "mod-cta" });
    apply.onclick = () => void this.pick(input.value);

    if (current) {
      const actions = contentEl.createDiv({ cls: "folder-palette-actions" });
      const clear = actions.createEl("button", { text: "Clear color (back to automatic cycle)" });
      clear.onclick = () => void this.pick(null);
    }
  }

  async pick(hexOrNull) {
    await this.plugin.setColor(this.folder.path, hexOrNull);
    this.close();
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = class FolderPalettePlugin extends Plugin {
  async onload() {
    this.data = Object.assign({ colors: {}, autoIndex: 0, autoColorNew: true }, await this.loadData());

    this.styleEl = document.head.createEl("style", { attr: { id: "folder-palette-css" } });
    this.applyCss();

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFolder)) return;
        menu.addItem((item) =>
          item
            .setTitle("Set folder color…")
            .setIcon("palette")
            .onClick(() => new FolderColorModal(this.app, this, file).open()),
        );
      }),
    );

    // Auto-color newly created folders so colors are stable from day one.
    // Deferred registration: vault fires 'create' for every file during the
    // initial index at startup — layout-ready separates real creations.
    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(
        this.app.vault.on("create", (file) => {
          if (!this.data.autoColorNew) return;
          if (!(file instanceof TFolder) || file.path in this.data.colors) return;
          const color = this.nextAutoColor();
          this.data.colors[file.path] = color;
          void this.persist();
          new Notice(`Folder colored ${color} — right-click to change.`);
        }),
      );
    });

    // Keep pins attached through folder renames/moves; drop them on delete.
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (!(file instanceof TFolder) || !(oldPath in this.data.colors)) return;
        this.data.colors[file.path] = this.data.colors[oldPath];
        delete this.data.colors[oldPath];
        void this.persist();
      }),
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (file instanceof TFolder && file.path in this.data.colors) {
          delete this.data.colors[file.path];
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
      name: "Clear all folder colors (back to automatic cycle)",
      callback: async () => {
        const n = Object.keys(this.data.colors).length;
        this.data.colors = {};
        await this.persist();
        new Notice(`Cleared ${n} folder color${n === 1 ? "" : "s"}.`);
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

  /** Pin every uncolored folder a distinct palette color, walking the tree in
   *  path order so siblings land on successive colors. */
  async colorAllFolders() {
    const folders = this.app.vault
      .getAllLoadedFiles()
      .filter((f) => f instanceof TFolder && f.path !== "/")
      .sort((a, b) => a.path.localeCompare(b.path));
    let assigned = 0;
    for (const f of folders) {
      if (f.path in this.data.colors) continue;
      this.data.colors[f.path] = this.nextAutoColor();
      assigned += 1;
    }
    await this.persist();
    new Notice(
      assigned
        ? `Colored ${assigned} folder${assigned === 1 ? "" : "s"}. Right-click any folder to adjust.`
        : "Every folder already has a color. Right-click a folder to change it.",
    );
  }

  async setColor(path, hexOrNull) {
    if (hexOrNull === null) {
      delete this.data.colors[path];
    } else {
      if (!/^#[0-9a-fA-F]{6}$/.test(hexOrNull)) {
        new Notice("Folder Palette: invalid color.");
        return;
      }
      this.data.colors[path] = hexOrNull;
    }
    await this.persist();
  }

  async persist() {
    await this.saveData(this.data);
    this.applyCss();
  }

  /** Two rules per pin: light mode uses the color as picked; dark mode lightens
   *  it (color-mix with white) so folder text stays readable on the dark canvas.
   *  !important lets pins beat the theme's automatic nth-child cycle. */
  applyCss() {
    const rules = [];
    for (const [p, c] of Object.entries(this.data.colors)) {
      const sel = `.nav-folder:has(> .nav-folder-title[data-path="${cssEscapePath(p)}"])`;
      rules.push(`body.theme-light ${sel} { --folder-color: ${c} !important; }`);
      rules.push(`body.theme-dark ${sel} { --folder-color: color-mix(in srgb, ${c} 62%, #fff) !important; }`);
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
      /* Colored Tags absent or unreadable — fall through to built-ins. */
    }
    return FALLBACK_SWATCHES;
  }
};
