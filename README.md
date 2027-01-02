# Nippon Drift

A mobile open-world driving and drifting game set on a Japan-inspired island, built with Three.js. Scenery and sound are generated in code. When online, the game also downloads CC0 photographed skies and road, grass and rock textures from [Poly Haven](https://polyhaven.com); without them it uses the generated versions.

If the frame rate drops, the game lowers its own detail. You can also pick Low, Medium or High under Graphics.

- **8 places:** Neon City, Sakura Avenue, Lake Kagami, Drift Yard, Torii Path, Hoshi Pass Summit, Bamboo Grove, Sunset Coast
- **4 seasons** (winter roads have less grip) and day, sunset or night
- Drift scoring with combos, fast travel, three cameras, button or tilt steering

## Controls

| Action | Touch | Keyboard |
| --- | --- | --- |
| Steer | ◀ ▶ or tilt | Arrows / A D |
| Brake / reverse | BRAKE | Down / S |
| Drift | DRIFT | Space |
| Map / fast travel | Tap minimap | M |
| Camera | 📷 | C |
| Back to road | ↺ | R |
| Pause | ❚❚ | P |

Throttle is automatic by default.

## Run and deploy

There is no build step. Serve the repository root with any static server (opening `index.html` as a file will not work):

```sh
python3 -m http.server 8000
```

On Cloudflare Pages, leave the build command empty and use the root as the output directory.
