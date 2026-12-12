# Ratio-aware motion direction

The shared director gives both generation and completion/repair prompts the same frame, media, and choreography rules. The opt-in Studio Auto-Enhance draft exposes a compact version of these rules for review. Current user copy, brand and timing take priority over defaults and optional suggestions. Checking an animation's real output is still necessary: a free-form model can fail to follow direction, and a prompt is not a pixel-level validator.

| Canvas | Suggested content structure | Device framing when requested |
| --- | --- | --- |
| 16:9 | Safe two-column grid when it fits, otherwise a stack | Laptop/desktop, e.g. 16:10 or native input ratio |
| 9:16 | Central vertical stack with space above and below | Phone, e.g. 9:19.5 or native input ratio |
| 1:1 | One centered focal region with separate copy rows | Compact tablet, e.g. 4:3 or 3:4 |

Keep important content in normal CSS layout, then animate child wrappers. Mark the full-frame container and important content with `data-motion-safe`; clip decorative backgrounds separately and mark them with `data-motion-decoration`. Give readable sibling boxes in one collision space a shared `data-motion-collision="content"` marker. A container and its own descendants are not peers; leave decorative or intentional overlays out of that group. Use approximately 7% frame clearance as a starting target and test on the intended output. This is not a guarantee about every distribution platform's crop or any brand's protected area. Never use `cover` on a dashboard or device capture with meaningful content near the edges; preserve supplied media with `contain`.

## Research translated into design rules

- [GSAP easing](https://gsap.com/docs/v3/Eases/) and [tween timing](https://gsap.com/docs/v3/GSAP/Tween/vars/) informed short staggers and deliberate easing. MotionWeb emits deterministic CSS and does not load GSAP.
- [Motion spring](https://motion.dev/docs/spring) demonstrates damping and sampled CSS springs. Use at most one restrained anticipation or settle in a beat, and protect the exit and readable hold instead of insisting on bounce.
- [MDN on backdrop filters](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/backdrop-filter) explains why translucent layers and stacking ancestry matter. Use one static treatment per focal area, with a readable near-opaque fallback, and don't animate blur.
- [MDN on object-fit](https://developer.mozilla.org/en-US/docs/Web/CSS/object-fit) distinguishes preserving the whole media (`contain`) from intentional crop (`cover`).
- [EBU R 095](https://tech.ebu.ch/publications/r095) documents broadcast safe areas, including a 5% 16:9 graphics margin. MotionWeb's suggested margin is an app design convention, not certification or a portrait broadcast standard.

These rules are curated; the coach and enhancer do not query external references at runtime. Existing hosted model and media-sharing choices still apply.
