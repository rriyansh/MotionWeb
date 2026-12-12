# Motion controls and verification

**Compose locally** turns the prompt and picker choices into editable HTML and CSS. It keeps the prompt for another pass. The first quoted phrase becomes the title. Without quotes the whole prompt becomes the title. Use **Send** for longer copy, reference images and custom layouts. Regenerate the direction after a manual brief edit if you want new picker choices to replace the edited text.

| Control | What changes |
| --- | --- |
| Scene | A simulated sync flow with a cursor, ripple, progress and notification, a type study, or an abstract brand deck |
| Theme | Business, Creative or Editorial colors and typography |
| Card | Staggered bento, tilt, flip, fan, moving border light, expansion or lift |
| Type | Masked words, line, character wave, pop or underline |
| Curve | Smooth deceleration, a sampled damped spring or a fast settle |
| Finish | Frosted panel, soft shadow or matte |
| Life | Parallax, float, breathing glow or off |

The sync chart illustrates the interaction. Replace it with real measurements before presenting it as data. Matte removes the atmospheric wash, so a breathing wash has no visible effect there. Controlled timing uses the selected duration and frame rate at composition time. Compose again after changing either. Use enough time to read your title.

## Generation and layout

Local and hosted model prompts share the motion vocabulary. An eligible short, fresh request can return a structured plan. The compiler accepts known choices and a title taken from the request. Other requests use editable HTML and CSS with the existing repair path. If Ollama is unreachable, short supported requests without attachments, edits or reviewed direction can return a clearly labeled local draft. The composer never silently switches to a hosted provider.

Studio media exports check declared geometry at every encoded frame by default. Keep meaningful text and images in the safe grid and mark deliberate decoration separately. The check cannot prove glyph legibility or detect every clipping mask. Review the [geometry limits](layout-diagnostics.md) and inspect the clip before delivery.

## Reproduce the checks

After installing dependencies and Chromium, run `MOTIONWEB_TEST_RENDER=1 node --test tests/studio-scene.test.mjs`. The tests cover all seven card options at three ratios, the status change, reduced motion, invalid inputs, offline fallback and a simulated model response. For a visual check, use the README prompts, set three seconds at 30 fps and inspect frames 7, 30, 68 and 89. The sync counter should settle at 100% and the confirmation should replace the waiting label.

## Design references

- [W3C contrast](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum) and [MDN backdrop filters](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/backdrop-filter) informed the opaque text palettes and glass fallback.
- [Motion transitions](https://motion.dev/docs/react-transitions), [Carbon motion](https://v10.carbondesignsystem.com/guidelines/motion/overview/) and [GSAP SplitText](https://gsap.com/docs/v3/Plugins/SplitText/) informed the spring response, pacing and masked text. The renderer uses CSS so preview and export can seek the same animations.
- [The Book of Shaders](https://thebookofshaders.com/11/) informed the static noise treatment. [Card stack study](https://govindusasanka.github.io/opus-motion-library/motion/card-stack-cascade/) and [product walkthroughs](https://www.paraplex.ai/use-cases/product-demo-videos) informed the deck reveal and cursor sequence.
