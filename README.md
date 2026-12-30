# Rinshif Muhammed .N

Personal portfolio for a Data Science Student at Mentrex. The homepage includes About Me, education, technical skills and a Weather Application project.

## Run locally

Open [index.html](index.html) in a modern browser. The site uses local files and works offline. You do not need to install a package, start a server or configure an API key to view it.

## Notes on the introduction and homepage

- The full-screen 3D office introduction plays automatically when you open the homepage. A developer carries a laptop to a desk and opens it. The camera moves toward the screen before revealing the portfolio.
- Press **Escape** to go straight to the homepage. Drag horizontally with a mouse or finger for a full orbit. Scroll or swipe up to advance. The camera eases back toward the laptop during the final close-up.
- Choose **Play intro** in the navigation bar to replay the scene. During replay, scrolling or swiping controls the animation.
- Direct links such as [About Me](index.html#about), [Skills](index.html#skills) and [Projects](index.html#projects) bypass the intro. Enabling reduced motion also skips the intro and hides the replay button.
- The homepage shows the name and title beside a blue dotted surface. On phones the graphic moves below the text. The office and its characters appear only in the introduction.
- The default theme is white. The theme button switches between light and dark and saves the choice when browser storage is available.
- The weather card uses sample data. Expand **Project technologies** to see the implementation details.

## Editing the site

| File | Purpose |
| --- | --- |
| [index.html](index.html) | Name, navigation, portfolio text, section links and project details |
| [style.css](style.css) | Colors, typography, responsive layouts and intro controls |
| [script.js](script.js) | Blue graphic in `drawSurface()`, navigation, theme selection and footer year |
| [desk-intro.js](desk-intro.js) | Intro loading, automatic playback, replay, camera movement and keyboard controls |
| [developer-renderer.js](developer-renderer.js) | Three.js rendering, textures and character motion |
| [developer-intro.blend](developer-intro.blend) | Editable Blender scene with seven people and packed textures |
| [developer-scene.js](developer-scene.js) | Generated browser data for the scene |
| [tools/office_details.py](tools/office_details.py) | Export-time room and lighting geometry, seated poses, floor occlusion and sunlight shadows |
| [oak.jpg](oak.jpg) and [skyline.webp](skyline.webp) | Original generated oak and city textures embedded by the exporter |

## Updating the 3D scene

Edit and save `developer-intro.blend` in Blender. To regenerate `developer-scene.js`, run the following from the portfolio folder with Blender on your PATH.

```sh
blender -b developer-intro.blend --python-exit-code 1 --python tools/export-scene.py
```

The exporter reads the saved scene and packs its geometry and animation into compressed buffers. The intro requires WebGL 2 and gzip support through `DecompressionStream`. If it cannot load, the portfolio remains available.

Run the export in background mode as shown above. It adds detail to an in-memory copy of the office and leaves the saved Blender file unchanged. To match the higher-resolution developer textures in this build, append `-- --original-maps` to the command with the original Rocketbox maps in `%TEMP%/portfolio-rig-source`. The default export uses the packed textures.

The renderer shares the same geometry and poses across the sunlight shadow map, two planar reflections and the main view. It uses half-float reflection targets where supported and adjusts the resolution to frame time. The local Three.js bundle exposes its existing WebGLRenderTarget class.

The floor map covers 12 metres centred on the origin. If you move the windows, update the glass plane and frame spacing in `developer-renderer.js`. Keep the sunlight direction in `tools/office_details.py` and the renderer aligned when changing the lighting.

[tools/build-office.py](tools/build-office.py) rebuilds the office and replaces the character models. It saves over the Blender file, so use a copy if you have made custom edits. This rebuild step needs the original Rocketbox FBX models and matching color TGA files in `%TEMP%/portfolio-rig-source`.

## Browser checks

Run `node tools/check-office.cjs` with Node 22 or newer and Chrome installed. Set `CHROME_PATH` if Chrome is outside the standard Windows installation directory. The test opens an isolated local browser profile and prints the temporary screenshot directory. It checks WebGL passes, absence of floating role tags, full rotation, navigation, touch, mouse, keyboard and responsive page widths.

## Credits

- [Microsoft Rocketbox characters](CHARACTER-LICENSE.txt)
- [Three.js 0.183.2](vendor/THREE-LICENSE.txt), bundled locally with the exports used by the renderer
- [Inter](vendor/INTER-LICENSE.txt), included locally as a variable font
