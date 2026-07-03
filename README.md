# Folder Palette

Right-click any folder in Obsidian's file explorer to set its highlight color.
Companion to the [Colorful Focus Template](https://github.com/jdhori/colorful-focus-template)
theme's automatic folder color cycle.

## Features

- **Right-click → Set folder color…** — swatch grid + custom color picker.
  Uses the Colored Tags plugin's palette when installed (falls back to a
  built-in set).
- **New folders are auto-colored** at creation with the next palette color —
  colors are pinned, so adding folders never reshuffles existing ones.
- **Commands:** "Color all folders now" (pin every folder a distinct color in
  tree order) and "Clear all folder colors".
- **Mode-aware:** pinned colors are lightened automatically in dark mode so
  folder names stay readable.
- Pins survive folder renames/moves and are removed when a folder is deleted.

## Install

Via **BRAT**: Add beta plugin → `jdhori/folder-palette`.
Manually: copy `main.js`, `manifest.json`, `styles.css` into
`<vault>/.obsidian/plugins/folder-palette/` and enable it in
Settings → Community plugins.
