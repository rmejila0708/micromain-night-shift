# MicroMain black studio

Interactive 3D homepage concept for MicroMain, in black and orange. It replaces the earlier night shift look, which is still in this repo's commit history. This is a draft for team review, not the live site.

## View it

GitHub Pages: go to Settings, then Pages, choose "Deploy from a branch", pick `main` and `/ (root)`, and save. The link appears on the same page after a minute or two.

On your computer, run a small local server in this folder. Opening `index.html` by double-clicking will not load the 3D scene.

    python -m http.server 8000

Then open http://localhost:8000

## Files

- `index.html`: all page text, styles, the price calculator and the industry tabs
- `main.js`: scrolling, camera, interaction and sound
- `world.js`: the 3D pump, bottling line and lighting
- `three.module.min.js` and the other `.js` files: the three.js 3D library (version 0.170, MIT license)
- `logo-white.png`: MicroMain logo

## Before launch

- Pump 7, the work orders, the $38 bearing and the 90-day check are sample data. Confirm the product works the way the story shows.
- The page has a `noindex` tag so search engines skip this draft. Remove it from `index.html` when it goes live.
- Test on a normal laptop and a mid-range phone.
