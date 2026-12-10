# Deep Seam

A first-person 3D cavern platformer for the browser, built with [three.js](https://threejs.org/) (r128). It runs on iPhone, iPad and laptops.

Six single-screen mine caverns, each turned into a lamp-lit 3D tunnel. In each one you collect every key, then reach the lift before your air runs out. Watch out for crystal spikes, spiked rollers, crushing pistons, conveyor belts and ledges that crumble.

## Play

Open `index.html` in a browser. It loads three.js from a CDN. Sound needs the page served over HTTP (GitHub Pages does this).

To host it on GitHub Pages:

1. Create a new repository and push these files.
2. In the repo, go to **Settings → Pages**, choose **Deploy from a branch**, then pick `main` and `/ (root)`.
3. Open `https://<your-username>.github.io/<repo-name>/` on any device. On iPhone or iPad, use **Share → Add to Home Screen** to play it fullscreen.

## Controls

| | Laptop | iPhone / iPad |
|---|---|---|
| Move | W A S D (arrow keys: up/down move, left/right turn) | Drag on the left half of the screen |
| Look | Click the cave, then move the mouse (or drag) | Drag on the right half of the screen |
| Jump | Space | Jump button |
| Map / pause | M / P or Esc | Buttons at top right |

## Project layout

- `index.html` and `js/`: the built game page and its scripts. Deploy these with `sounds/`, `icons/` and `manifest.webmanifest`.
- `src/core.js`: the level maps (32×16 character grids) and the platform physics. It has no rendering code.
- `src/game.js`: the three.js scene, procedural textures, lighting, particles, audio, input and game flow.
- `src/shell.html`: the page markup and styles.
- `icons/`: the app icon (`icon.svg` source plus PNGs) used for the home-screen icon and `manifest.webmanifest`.
- `sounds/`: recorded sound effects (CC0, see `sounds/CREDITS.txt`). The game loads them from this folder, so serve the site over HTTP (GitHub Pages does) rather than opening the file directly.
- `build.py`: copies the sources into `js/` and builds `index.html` with the icon (`python3 build.py --repo` adds the web app manifest).
- `tools/solve.js`: an automatic check that every key and exit can be reached (`node tools/solve.js`).

### Level legend

`#` rock · `=` ledge · `~` crumbling ledge · `<` `>` conveyor · `^` crystal spikes · `K` key · `S` start · `X` exit lift (bottom-left of a 2×2 gate)

Guardians are listed per level in `core.js`. `drum` is a spiked roller that patrols between two x positions. `piston` is a crusher that moves between two heights.

## Credits

The idea comes from the classic 8-bit cavern platformers. All levels, art and code here are original. The sound effects are CC0 recordings from Kenney.nl and the Wyzowl SFX Kit (see `sounds/CREDITS.txt`).
