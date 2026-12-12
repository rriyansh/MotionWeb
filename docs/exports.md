# MotionWeb export formats

MotionWeb captures CSS animation at explicit frame times in Chromium. It does not require a model, account, or API key to render. Export runs on the local Node.js workbench, not in a browser-only static deployment.

| Format | Download | Contents |
| --- | --- | --- |
| MP4 | `.mp4` | H.264, 4:2:0; optional offline narration and effects (AAC) |
| WebM | `.webm` | VP9, 4:2:0; optional offline narration and effects (Opus); no alpha |
| GIF | `.gif` | Looping palette animation, at most 60 sampled frames a second |
| PNG sequence | `.zip` | Ordered `frame-000000.png` files, with the composition's transparent background and alpha retained |
| HTML/CSS | `.html` | Standalone, editable HTML with inline CSS; active markup and navigation are removed |
| React | `.mjs` | Importable React component that displays the composition in a script-disabled sandbox iframe |
| SVG | `.svg` | Checked standalone SVG source for compatible vector scenes; not HTML-to-SVG conversion |

GIF export uses a per-frame palette without dithering and hides the optional studio grain overlay to limit file size. Gradients may show banding. GIF frame delays use whole centiseconds. A 30 or 60 fps source can have alternating frame delays in the output; GIF is not a precision timing interchange format. Prefer MP4, WebM, or PNG sequences when exact frame sampling is important. Code exports are not video clips; frame rate and resolution do not resample the source. React uses the selected aspect ratio for its frame, and SVG preserves its intrinsic viewBox.

| Size | Landscape | Portrait | Square |
| --- | --- | --- | --- |
| 720p | 1280×720 | 720×1280 | 720×720 |
| 1080p | 1920×1080 | 1080×1920 | 1080×1080 |
| 4K UHD | 3840×2160 | 2160×3840 | 2160×2160 |

Start with one second at 720p and 30 fps. The API accepts 1–30 seconds and integer rates of 15–120 (15–60 for GIF). Export work scales with resolution, duration and rate; a long 4K clip can take multiple minutes. Only one job runs at a time. Cancelling/disconnecting removes staged output. PNG ZIPs are bounded to 1 GiB and every job has a 15-minute limit.

## Reproduce the browser-backed tests

Use Node.js 24 (the CI version). For Linux tests, install FFmpeg, FFprobe, and unzip through your system package manager. MotionWeb uses a present bundled FFmpeg or falls back to `ffmpeg` on PATH; that FFmpeg needs H.264 and VP9 encoders. The renderer installs Chromium via Playwright.

```sh
npm ci --ignore-scripts
npx --no-install playwright install chromium --only-shell
npm install --prefix /tmp/motionweb-react-tests --ignore-scripts react@18.3.1 react-dom@18.3.1
MOTIONWEB_REACT_TEST_ROOT=/tmp/motionweb-react-tests MOTIONWEB_TEST_RENDER=1 node --test tests/export.test.mjs
```

The fixture opens the same export HTTP route as the editor and downloads actual artifacts. It checks H.264 720p/30 and 4K UHD/60, VP9 1080p/60, GIF 720p/30, and a 720p/30 transparent PNG archive, verifies HTML and React output in Chromium, checks that compatible SVG playback advances, verifies invalid options, and interrupts a render to check staging cleanup. These are representative clips, not a test of every format/resolution/device combination.

## Local HTTP API

`POST /api/export/stream` accepts HTML/CSS source (or defaults to the active project), `format` (`mp4`, `webm`, `gif`, `png-sequence`, `html`, `react`, `svg`), `resolution` (`720p`, `1080p`, `4k`), `aspectRatio` (`16:9`, `9:16`, `1:1`), `duration`, and `fps`. The SSE stream reports progress and ends with either a `done` event (including `downloadUrl`) or an `error`.

Render with trusted local compositions. The renderer intentionally disables scripts and remote browser requests; use inline CSS, system fonts, or embedded data images/fonts. Rendering does not capture JavaScript-driven canvas, remote media, or live streaming resources. Optional narration uses a local FFmpeg build with the `flite` filter. MP4 and WebM can export procedural audio with or without narration. Keep the unauthenticated workbench on loopback.


## Reuse HTML and React source

Choose HTML to open the download directly in a browser or edit its markup and CSS. Choose React to import the exported module into a project that already has React:

```jsx
import MotionWebComposition from "./motion-web-export.mjs";

export default function Demo() {
  return <MotionWebComposition title="Animated product intro" />;
}
```

Rename the downloaded file or use its actual filename in the import. This is a React wrapper for the isolated HTML/CSS scene, not a conversion into native JSX layers. Both use the browser parser during export to remove executable elements, active SVG markup, external media, and navigational attributes. A restrictive Content Security Policy also blocks scripts and remote loads. System fonts, data-embedded assets and CSS animations stay supported. If a composition depends on scripts or externally hosted fonts/assets, it will look different in the export.

## Export a compatible vector scene

Put exactly one namespaced inline SVG into the HTML editor, provide a positive viewport, and leave the separate CSS editor blank:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" width="160" height="90">
  <rect x="20" y="20" width="40" height="40" rx="5" fill="#1578ff">
    <animate attributeName="x" from="20" to="100" dur="2s" repeatCount="indefinite"/>
  </rect>
</svg>
```

The SVG path supports shapes, groups, text, local gradients, masks and clip paths, plus a bounded subset of numeric SMIL geometry, opacity and transform animation. Use SVG presentation attributes instead of stylesheet declarations. External resources, CSS styles or animations, script, event handlers, links, dynamic references, and foreign HTML are rejected with an error. Most default HTML/CSS compositions should be exported as HTML, React or video instead.
