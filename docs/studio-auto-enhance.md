# Studio Auto-Enhance

1. Type a motion request, such as “Make a launch video for my app”.
2. Turn on **Studio Auto-Enhance**. The studio drafts scene timings, typography, layout, colors, easing and optional audio suggestions in the browser.
3. Choose a direction or edit any line. If you edit the draft, changes to the prompt or clip timing preserve your text; choose **Regenerate direction** to rebuild it.
4. Send. The original prompt remains unchanged and takes priority; the provider also receives the exact direction you reviewed. Hosted requests with an added direction ask for confirmation. Standard chat and the local `/script` command do not get enriched. Switching the toggle off excludes the direction.

The toggle defaults to off on every page load. Drafting direction needs no model, credentials, additional inference request or third-party call. Your selected model is still required for AI generation and may not honor every suggestion. It does not automatically edit project timing, add sound effects, or enable cloud image sharing. Audio cues in the draft are notes, not tracks.

## Research and original presets

The presets encode editorial decisions, not benchmarked popularity, copied design assets, or live scraping. The observations below were curated once as reference; MotionWeb does not revisit the sites or send your brief to them:

- **Editorial:** [Pentagram's Firaxis Games case study](https://www.pentagram.com/work/firaxis-games) informed the thumbnail-size legibility check and separation of display type from captions. Review the original content against the new layout, not the source brand's styling.
- **Product Reveal:** [Mary St John's app promo on Dribbble](https://dribbble.com/shots/26803811-Discover-Innovation-Next-Level-App-Promo) informed a single focal product and a high-contrast headline, with restrained tilt.
- **Kinetic Type:** The indexed description for [AD mixr's VERB study on Behance](https://www.behance.net/gallery/247012105/Kinetic-Typography-for-Digital-Brands) informed one clear verb per beat and motion tied to meaning. The listing could not be fully inspected in the browser.
- [Pinterest's public video design guide](https://guide.pinterest.com/design/video-editor-names-for-instagram/) provided a supplementary readability reference, not a playback or performance benchmark.

The fallback palettes, timing recipes and easing curves were authored for MotionWeb. Explicit brand colors, typography, copy, timing, and other directions always take priority over the suggestions.


### Motion study: Moonb

- **Product Reveal:** In the [Franz film](https://www.moonb.io/work/franz-chat-apps), the opening and reveal use separate shots for the cluttered stack of apps and the later brand reveal. The useful principle is to show the problem visually before showing one recognizable product action, not to duplicate the film's brand, graphics, or palette.
- **Workflow Explainer:** Moonb's [animating an explainer guide](https://www.moonb.io/blog/how-to-make-an-explainer-video) informs a shot plan that pairs the spoken claim with a visible action and its result. MotionWeb keeps a visual anchor across shots so the viewer can follow the state change.
- **Data Story:** Moonb's [animated infographic study](https://www.moonb.io/blog/animated-infographic) highlights how visual changes can mislead when labels and scales cannot be followed. Use consistent scales, explicit labels and a readable concluding hold. Without supplied figures, use a qualitative explanation, not fabricated chart data.

In **Auto**, try “App kaise kaam karta hai, ek video banao” for Workflow Explainer, or “Explain this chart in a short animation” for Data Story. Intent detection uses local keyword rules, not another model call. If the request is ambiguous, choose a preset yourself and edit its direction. The article text and video are not bundled, downloaded by the app, or sent along with your project. These are original directions, not model training or video reconstruction.
