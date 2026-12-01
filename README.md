# Bamb∞x

**English** · [Suomeksi](README.fi.md)

Design a snap-fit box in your browser and print it. Set the size with sliders or by
dragging the dimensions in the 3D preview, add dividers, and export a ready-to-print
project for Bambu Studio, or an STL for any printer.

**Try it: [bamboox.wilska.fi](https://bamboox.wilska.fi)**. Free, no account, nothing to install.

![Bamb∞x: a box with six compartments and its lid in the 3D preview, with the settings panel on the right](docs/screenshot.png)

## What it does

- **Snap-fit lid.** The lid clicks onto the body; the fit, the clearance and the catch can be tuned.
- **Any size, also round.** Give the inside or the outside dimensions, or snap the outer size to a grid so boxes stack side by side.
- **Dividers.** A loose insert or walls built into the body, with compartments of any size: drag the walls in the preview.
- **Lid options.** Flush with the body, a finger hole, extra room inside the lid, or no lid at all.
- **Text on the lid.** A line of text sunk into the top of the lid, sized to fit it.
- **Ready-made boxes.** Playing cards, batteries, SD cards, screwdriver bits, cotton pads and more, as starting points.
- **3MF for Bambu Studio.** The project carries the printer, filament and print settings, so it is ready to slice. Supported printers: P2S, P1S, P1P, X1 Carbon, X1, X1E, A1, A1 mini, A2L and H2S.
- **STL for everything else.**
- **Estimates.** Filament, cost and print time while you design.
- **Library.** Save boxes in the browser or in a folder of your own, export several on one plate, or share a box as a link.
- **Finnish and English.**

The tool is made first for Bambu Lab printers and Bambu Studio. It needs a tablet or a
computer; a phone screen is too small.

## Privacy

Everything is computed in your browser. Designs, the library and settings stay on your
computer and are never uploaded. The published site counts visits and exports
anonymously with Vercel Web Analytics: no cookies, and nothing about what a box contains.

## Feedback

Found a bug or have an idea? [Open an issue](https://github.com/JoonasFI/bamboox/issues)
or write to contact@wilska.fi. Changes are listed in the [changelog](CHANGELOG.md).

## Development

```bash
npm install
npm run dev      # development server
npm run test     # unit tests
npm run lint     # eslint + type check
npm run build    # static site in dist/
```

Vite, TypeScript and three.js; no server and no UI library. [docs/DESIGN.md](docs/DESIGN.md) (in Finnish)
documents the geometry, the parameters and the interface in detail.

### Filament packs

Filaments of other brands live in `src/filaments/packs/<vendor>.json`, one file per
manufacturer. To add one, copy `polymaker.json`, change the values and open a pull
request; `npm run test` checks every pack file. Each filament names the generic Bambu
Studio preset it builds on (`base`) and overrides only what differs.

Packs of other manufacturers are hidden in the app for now (`SHOW_OTHER_VENDORS` in
`src/printer/filaments.ts`); the pack files are kept and tested.

## Support

If the tool is useful to you, you can [buy me a coffee](https://buymeacoffee.com/joonaswilska).

## License

Copyright © 2026 Joonas Wilska

This program is free software: you can redistribute it and/or modify it under the
terms of the GNU Affero General Public License, version 3, as published by the Free
Software Foundation. It is distributed without any warranty. See [LICENSE](LICENSE).

The printer, filament and process profiles in `src/printer/printerData.ts` and
`src/printer/templates/` are derived from
[Bambu Studio](https://github.com/bambulab/BambuStudio), which is licensed under
AGPL-3.0.

Bamb∞x is an independent project, not affiliated with or endorsed by Bambu Lab. Bambu
Lab and Bambu Studio are trademarks of Shenzhen Tuozhu Technology Co., Ltd.
