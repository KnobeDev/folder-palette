# Folder Palette

Right-click any folder in Obsidian's file explorer to set its highlight color.
Companion to the [Colorful Focus Template](https://github.com/jdhori/colorful-focus-template)
theme's automatic folder color cycle.

## Features

- **Right-click → Set folder style…** — swatch grid + custom color picker.
  Uses the Colored Tags plugin's palette when installed (falls back to a
  built-in set).
- **Day/night color engine** — whatever you pick is auto-adjusted per
  appearance mode to stay readable (>=4.5:1): pale yellows darken on light
  parchment, deep colors lighten on dark canvases. Optional explicit
  dark-mode color override.
- **Custom font color** — style the folder title independently of the
  accent/tint (also auto-corrected per mode).
- **Background patterns** — stripes, dots, grid, or checker, drawn from the
  folder's own color.
- **Emoji** — any emoji before the folder name, with quick presets.
- **Custom image icons** — Discord/Slack-style: pick any image in your vault
  (PNG, WebP, SVG, animated GIFs…) as the folder's icon.
- **New folders are auto-colored** at creation with the next palette color —
  colors are pinned, so adding folders never reshuffles existing ones.
- **Commands:** "Color all folders now" and "Clear all folder styling".
- Styling survives folder renames/moves (and icon-image moves) and is removed
  when a folder is deleted.

## Install

Via **BRAT**: Add beta plugin → `jdhori/folder-palette`.
Manually: copy `main.js`, `manifest.json`, `styles.css` into
`<vault>/.obsidian/plugins/folder-palette/` and enable it in
Settings → Community plugins.
