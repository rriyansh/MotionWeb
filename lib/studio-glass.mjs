import { readFileSync } from "node:fs";

// Original generated artwork, stored locally; embed so sandboxed previews and
// standalone exports can render offline without resolving an app-relative URL.
const artwork = readFileSync(new URL("./assets/studio-glass.webp", import.meta.url)).toString("base64");

export function studioGlassScene({ duration = 8 } = {}) {
  const seconds = Number.isFinite(duration) ? Math.max(2, Math.min(30, duration)) : 8;
  return {
    html: `<main class="sg-stage" data-motion-layout="studio">
  <div class="sg-atmosphere" data-motion-decoration aria-hidden="true"></div>
  <article class="sg-shell" data-motion-safe data-motion-label="Glass panel">
    <header class="sg-head" data-motion-safe data-motion-label="Studio header" data-motion-collision="composition">
      <span data-motion-safe data-motion-label="Studio signature" data-motion-collision="header">MotionWeb / Studio</span>
      <span class="sg-edition" data-motion-safe data-motion-label="Edition" data-motion-collision="header">Study 01</span>
    </header>
    <div class="sg-content">
      <section class="sg-copy" data-motion-safe data-motion-label="Editorial copy" data-motion-collision="composition">
        <div class="sg-enter">
          <p class="sg-kicker" data-motion-safe data-motion-label="Kicker" data-motion-collision="story">Form in motion</p>
          <h1 data-motion-safe data-motion-label="Title" data-motion-collision="story"><span>Light,</span> <span>held.</span></h1>
          <p class="sg-subtitle" data-motion-safe data-motion-label="Subtitle" data-motion-collision="story">A study in glass, shadow, and the space between.</p>
        </div>
      </section>
      <figure class="sg-media" data-motion-safe data-motion-label="Reserved photograph" data-motion-collision="composition">
        <img src="data:image/webp;base64,${artwork}" alt="A champagne glass ring sculpture with warm reflections on a polished black plinth" width="1024" height="683">
        <span class="sg-photo-light" data-motion-decoration aria-hidden="true"></span>
      </figure>
    </div>
    <footer class="sg-footer" data-motion-safe data-motion-label="Studio footer" data-motion-collision="composition">
      <span data-motion-safe data-motion-label="Material series" data-motion-collision="footer">Material study</span>
      <span data-motion-safe data-motion-label="Material name" data-motion-collision="footer">Glass / 01</span>
    </footer>
  </article>
</main>`,
    css: `
.sg-stage {
  position: relative;
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  isolation: isolate;
  overflow: hidden;
  color: #fff6eb;
  background: #141018;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  container: studio-glass / size;
  --sg-duration: ${seconds}s;
  --sg-entry: cubic-bezier(.22, .72, .18, 1);
  --sg-hairline: #ffffff29;
}
.sg-stage *, .sg-stage *::before, .sg-stage *::after { box-sizing: border-box; }
.sg-atmosphere {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse at 81% 18%, #956a5c90, transparent 54%),
    radial-gradient(ellipse at 2% 90%, #553b76bc, transparent 60%),
    linear-gradient(145deg, #322131, #110e17 65%);
}
.sg-shell {
  --u: min(1cqw, 1.45cqh);
  position: relative;
  z-index: 1;
  width: min(88cqw, 128cqh);
  display: grid;
  gap: calc(1.85 * var(--u));
  padding: calc(2.9 * var(--u));
  border: 1px solid var(--sg-hairline);
  border-radius: calc(2.95 * var(--u));
  background: linear-gradient(130deg, #302432, #1b1621);
  box-shadow: 0 calc(1.4 * var(--u)) calc(5 * var(--u)) #09060db0,
              inset 0 1px 0 #ffffff2a, inset 1px 0 0 #ffffff16;
}
@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .sg-shell {
    background: linear-gradient(130deg, #382b3ae8, #18121ce8);
    -webkit-backdrop-filter: blur(calc(1.6 * var(--u))) saturate(1.18);
    backdrop-filter: blur(calc(1.6 * var(--u))) saturate(1.18);
  }
}
.sg-head, .sg-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: .35em 1em;
  font-size: calc(1.1 * var(--u));
  font-weight: 650;
  line-height: 1.35;
  letter-spacing: .12em;
  text-transform: uppercase;
  color: #d5c0c7;
}
.sg-head { border-bottom: 1px solid var(--sg-hairline); padding: 0 0 calc(1.45 * var(--u)); }
.sg-footer { border-top: 1px solid var(--sg-hairline); padding: calc(1.45 * var(--u)) 0 0; }
.sg-edition { color: #f2c3a5; }
.sg-content {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  align-items: center;
  gap: calc(3.4 * var(--u));
}
.sg-copy { min-width: 0; padding: calc(.3 * var(--u)); }
.sg-enter { animation: sg-enter .9s var(--sg-entry) both; }
.sg-kicker {
  margin: 0 0 calc(1.4 * var(--u));
  color: #f4c7ac;
  font-size: calc(1.45 * var(--u));
  line-height: 1.25;
  letter-spacing: .16em;
  text-transform: uppercase;
  font-weight: 660;
}
.sg-copy h1 {
  margin: 0;
  color: #fff6eb;
  font-family: Georgia, "Times New Roman", serif;
  font-weight: 400;
  letter-spacing: -.065em;
  line-height: .94;
  font-size: calc(8.1 * var(--u));
}
.sg-copy h1 span { display: block; }
.sg-subtitle {
  margin: calc(1.65 * var(--u)) 0 0;
  max-width: 27ch;
  color: #eadce0;
  font-size: calc(1.65 * var(--u));
  line-height: 1.55;
  letter-spacing: .008em;
}
.sg-media {
  position: relative;
  min-width: 0;
  margin: 0;
  aspect-ratio: 3 / 2;
  overflow: hidden;
  border-radius: calc(1.6 * var(--u));
  border: 1px solid #fff3;
  background: #271a22;
  isolation: isolate;
}
.sg-media img {
  display: block;
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 53% 50%;
  animation: sg-lens var(--sg-duration) linear both;
}
.sg-photo-light {
  display: block;
  position: absolute;
  inset: 0;
  background: linear-gradient(120deg, transparent 35%, #fff2d1 49%, transparent 66%);
  opacity: 0;
  pointer-events: none;
  animation: sg-glint var(--sg-duration) ease-in-out both;
}
@keyframes sg-enter {
  from { opacity: .78; transform: translateY(calc(.65 * var(--u))); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes sg-lens {
  0% { transform: scale(1.025); }
  56% { transform: scale(1.085); }
  100% { transform: scale(1.025); }
}
@keyframes sg-glint {
  0%, 10% { opacity: 0; transform: translateX(-58%); }
  28% { opacity: .075; }
  47%, 100% { opacity: 0; transform: translateX(64%); }
}
@container studio-glass (max-aspect-ratio: 1 / 1) {
  .sg-shell { --u: min(.88cqw, 1.26cqh); width: min(85cqw, 142cqh); padding: calc(3.75 * var(--u)); gap: calc(3 * var(--u)); }
  .sg-content { grid-template-columns: minmax(0, 1fr); gap: calc(3.4 * var(--u)); }
  .sg-head, .sg-footer { font-size: calc(1.95 * var(--u)); }
  .sg-kicker { font-size: calc(2.5 * var(--u)); }
  .sg-copy h1 { font-size: calc(10 * var(--u)); }
  .sg-media { aspect-ratio: 16 / 9; }
  .sg-copy h1 span { display: inline; }
  .sg-subtitle { font-size: calc(2.6 * var(--u)); max-width: 36ch; }
}
@container studio-glass (max-aspect-ratio: 9 / 10) {
  .sg-shell { --u: min(1cqw, 1.26cqh); }
  .sg-media { aspect-ratio: 7 / 8; }
  .sg-copy h1 { font-size: calc(13 * var(--u)); }
}
@media (prefers-reduced-motion: reduce) {
  .sg-enter, .sg-media img, .sg-photo-light { animation: none; }
}
`,
  };
}
