import { composeStudio } from "../public/studio-scene.mjs";
import { studioGlassScene } from "./studio-glass.mjs";

export const STARTER_HTML = `<div class="mw-stage">
  <div class="orb orb-1"></div>
  <div class="orb orb-2"></div>
  <div class="grid-veil"></div>

  <section class="scene scene-1">
    <div class="hero-row">
      <div class="creator-avatar" aria-hidden="true">
        <svg viewBox="0 0 140 140" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="avBg" x1="12" y1="10" x2="128" y2="132" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#f7f5ff" />
              <stop offset="100%" stop-color="#d8cbf8" />
            </linearGradient>
          </defs>
          <circle cx="70" cy="70" r="64" fill="url(#avBg)" stroke="#ffffff" stroke-width="3" />
          <path d="M36 122C38 97 52 88 70 88C88 88 102 97 104 122" fill="#18181f" />
          <rect x="61" y="72" width="18" height="20" rx="9" fill="#f3d2bd" />
          <circle cx="70" cy="56" r="24" fill="#f7dac6" />
          <path d="M46 53C46 37 57 29 72 29C85 29 95 38 94 52C87 44 79 42 70 42C60 42 53 45 46 53Z" fill="#18181f" />
          <circle cx="62" cy="57" r="2.7" fill="#18181f" />
          <circle cx="78" cy="57" r="2.7" fill="#18181f" />
          <path d="M64 66C67 69.5 73 69.5 76 66" stroke="#18181f" stroke-width="2.6" stroke-linecap="round" />
          <g class="wave-hand">
            <rect x="96" y="78" width="16" height="26" rx="8" fill="#f7dac6" stroke="#ffffff" stroke-width="2" />
          </g>
        </svg>
        <span class="spark-tag">AI STUDIO</span>
      </div>
      <div class="hero-copy">
        <div class="pill">MOTION WEB</div>
        <h1 class="hero-title" data-mw-starter-title>
          <span class="word word-1">Precision</span>
          <span class="word word-2">in</span>
          <span class="word word-3">Motion.</span>
        </h1>
        <p class="hero-sub">Prompt in chat. Watch studio motion graphics render live.</p>
      </div>
    </div>
  </section>

  <section class="scene scene-2">
    <div class="camera-rig">
      <div class="macbook">
        <div class="mac-lid">
          <div class="mac-notch"></div>
          <div class="mac-screen">
            <div class="mini-ui">
              <div class="mini-chat">
                <div class="mini-head">
                  <span class="mini-dot"></span>
                  <span>Motion Web</span>
                </div>
                <div class="mini-thread">
                  <div class="mini-bubble bot">Describe your video...</div>
                  <div class="mini-bubble user sent-msg">Launch promo in 120 FPS</div>
                  <div class="mini-bubble bot reply-msg">Building live preview...</div>
                </div>
                <div class="mini-input-row">
                  <div class="mini-input-box">
                    <span class="typed-text">Launch promo in 120 FPS</span>
                    <span class="caret"></span>
                  </div>
                  <div class="mini-send">↑</div>
                </div>
              </div>
              <div class="mini-canvas">
                <div class="mini-loader">
                  <div class="spin-ring"></div>
                  <div class="loader-label">Analyzing &amp; Generating...</div>
                  <div class="loader-bar"><div class="loader-fill"></div></div>
                </div>
                <div class="mini-result">
                  <div class="res-badge">120 FPS READY</div>
                  <div class="res-title">Launch 2026</div>
                  <div class="res-bars"><span></span><span></span><span></span><span></span></div>
                  <div class="res-check">✓ Video Generated</div>
                </div>
              </div>
            </div>
            <div class="cursor-pointer" aria-hidden="true">
              <svg viewBox="0 0 28 28" fill="none">
                <path d="M5 3L22 14L14 16L11 24L5 3Z" fill="#111116" stroke="#ffffff" stroke-width="2" stroke-linejoin="round" />
              </svg>
            </div>
          </div>
        </div>
        <div class="mac-base"><div class="mac-indent"></div></div>
      </div>
    </div>
  </section>

  <section class="scene scene-3">
    <div class="finale-logo">
      <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="finPlate" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#18181f" />
            <stop offset="100%" stop-color="#6d4aff" />
          </linearGradient>
        </defs>
        <rect x="3" y="3" width="58" height="58" rx="18" fill="url(#finPlate)" />
        <path d="M16 42.5V21.5L28 33.5L36 25.5L48 37.5" stroke="#ffffff" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M40 21.5H48V29.5" stroke="#e4dcff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </div>
    <h2 class="finale-title">Motion Web</h2>
    <p class="finale-sub">Type any prompt on the left to start creating.</p>
  </section>
</div>`;

export const STARTER_CSS = `.mw-stage {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  font-family: "Google Sans", "DM Sans", -apple-system, BlinkMacSystemFont, sans-serif;
  background: linear-gradient(135deg, #ffffff 0%, #f1f0f6 36%, #e4dcf7 72%, #d4c6f4 100%);
  color: #14141a;
}

.orb { position: absolute; border-radius: 50%; filter: blur(8vmin); pointer-events: none; }
.orb-1 { width: 65vmin; height: 65vmin; top: -16vmin; right: -10vmin; background: radial-gradient(circle, rgba(139, 102, 255, 0.34), transparent 70%); animation: orbOne 12s ease-in-out infinite; }
.orb-2 { width: 58vmin; height: 58vmin; bottom: -18vmin; left: -10vmin; background: radial-gradient(circle, rgba(162, 158, 178, 0.36), transparent 70%); animation: orbTwo 12s ease-in-out infinite; }
.grid-veil { position: absolute; inset: 0; background-image: linear-gradient(rgba(20, 20, 26, 0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(20, 20, 26, 0.04) 1px, transparent 1px); background-size: 5.5vmin 5.5vmin; mask-image: radial-gradient(circle at center, rgba(0, 0, 0, 0.78) 20%, transparent 82%); }

.scene { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 6vmin; }
.scene-1 { animation: s1Cycle 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
.scene-2 { animation: s2Cycle 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
.scene-3 { animation: s3Cycle 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }

.hero-row { display: flex; align-items: center; justify-content: center; gap: 5vmin; flex-wrap: wrap; max-width: 88vw; }
.creator-avatar { position: relative; width: 19vmin; height: 19vmin; flex-shrink: 0; animation: avatarPop 12s cubic-bezier(0.16, 1, 0.3, 1) infinite; }
.creator-avatar svg { width: 100%; height: 100%; filter: drop-shadow(0 2vmin 4vmin rgba(109, 74, 255, 0.18)); }
.wave-hand { transform-origin: 104px 102px; animation: handWave 12s ease-in-out infinite; }
.spark-tag { position: absolute; bottom: -1vmin; left: 50%; transform: translateX(-50%); font-size: 1.4vmin; font-weight: 700; letter-spacing: 0.16em; background: #14141a; color: #ffffff; padding: 0.6vmin 1.6vmin; border-radius: 999px; white-space: nowrap; }

.hero-copy { display: flex; flex-direction: column; align-items: flex-start; text-align: left; gap: 1.6vmin; }
.pill { font-size: 1.6vmin; font-weight: 700; letter-spacing: 0.24em; color: #5f43d6; padding: 0.9vmin 2.2vmin; border-radius: 999px; background: rgba(255, 255, 255, 0.78); border: 1px solid rgba(109, 74, 255, 0.22); }
.hero-title { margin: 0; font-size: 7.8vmin; font-weight: 700; letter-spacing: -0.04em; line-height: 1.05; display: flex; flex-wrap: wrap; gap: 0.24em; }
.word { display: inline-block; }
.word-1 { color: #111116; animation: w1Fly 12s cubic-bezier(0.16, 1, 0.3, 1) infinite; }
.word-2 { color: #6c6c7c; font-weight: 500; animation: w2Pop 12s cubic-bezier(0.16, 1, 0.3, 1) infinite; }
.word-3 { background: linear-gradient(120deg, #16161d 10%, #7353f5 90%); -webkit-background-clip: text; background-clip: text; color: transparent; animation: w3Up 12s cubic-bezier(0.16, 1, 0.3, 1) infinite; }
.hero-sub { margin: 0; font-size: 2.3vmin; color: #525263; animation: subFade 12s ease-out infinite; }

.camera-rig { width: 78vmin; max-width: 88vw; animation: camZoom 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
.macbook { width: 100%; display: flex; flex-direction: column; align-items: center; animation: macPop 12s cubic-bezier(0.16, 1, 0.3, 1) infinite; }
.mac-lid { position: relative; width: 92%; aspect-ratio: 16 / 10; background: #121216; border-radius: 2.6vmin 2.6vmin 0.8vmin 0.8vmin; padding: 1.6vmin 1.6vmin 1.4vmin; border: 0.35vmin solid #35353f; box-shadow: 0 3vmin 7vmin rgba(25, 20, 50, 0.28); }
.mac-notch { position: absolute; top: 1.5vmin; left: 50%; transform: translateX(-50%); width: 9vmin; height: 1.2vmin; background: #121216; border-radius: 0 0 0.8vmin 0.8vmin; z-index: 5; }
.mac-screen { position: relative; width: 100%; height: 100%; border-radius: 1.4vmin; background: #0a0a0d; overflow: hidden; color: #ffffff; }
.mac-base { width: 100%; height: 2.2vmin; background: linear-gradient(180deg, #d8d8e0 0%, #aeb0bc 100%); border-radius: 0.3vmin 0.3vmin 1.8vmin 1.8vmin; display: flex; justify-content: center; box-shadow: 0 1.4vmin 3vmin rgba(20, 20, 35, 0.22); }
.mac-indent { width: 12vmin; height: 0.7vmin; background: #8e909d; border-radius: 0 0 0.7vmin 0.7vmin; }

.mini-ui { display: grid; grid-template-columns: 44% 56%; width: 100%; height: 100%; }
.mini-chat { background: rgba(255, 255, 255, 0.05); border-right: 1px solid rgba(255, 255, 255, 0.12); display: flex; flex-direction: column; padding: 2vmin 1.6vmin 1.4vmin; gap: 1.1vmin; animation: chatSlide 12s cubic-bezier(0.16, 1, 0.3, 1) infinite; }
.mini-head { display: flex; align-items: center; gap: 0.8vmin; font-size: 1.55vmin; font-weight: 600; color: rgba(255, 255, 255, 0.9); }
.mini-dot { width: 1.1vmin; height: 1.1vmin; border-radius: 50%; background: #ffffff; }
.mini-thread { flex: 1; display: flex; flex-direction: column; gap: 0.9vmin; justify-content: flex-end; }
.mini-bubble { padding: 0.9vmin 1.2vmin; border-radius: 1.2vmin; font-size: 1.35vmin; line-height: 1.3; max-width: 92%; }
.mini-bubble.bot { align-self: flex-start; background: rgba(255, 255, 255, 0.1); color: rgba(255, 255, 255, 0.82); }
.mini-bubble.user { align-self: flex-end; background: #ffffff; color: #0b0b0e; font-weight: 600; }
.sent-msg { animation: sentPop 12s cubic-bezier(0.16, 1, 0.3, 1) infinite; }
.reply-msg { animation: replyPop 12s cubic-bezier(0.16, 1, 0.3, 1) infinite; }

.mini-input-row { display: flex; align-items: center; gap: 0.8vmin; padding: 0.6vmin 0.6vmin 0.6vmin 1.1vmin; border-radius: 999px; background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.18); }
.mini-input-box { flex: 1; display: flex; align-items: center; overflow: hidden; font-size: 1.25vmin; white-space: nowrap; }
.typed-text { display: inline-block; overflow: hidden; white-space: nowrap; animation: typeText 12s steps(23, end) infinite; }
.caret { display: inline-block; width: 0.2vmin; height: 1.5vmin; background: #ffffff; margin-left: 0.25vmin; animation: caretBlink 12s step-end infinite; }
.mini-send { width: 2.5vmin; height: 2.5vmin; border-radius: 50%; background: #ffffff; color: #000000; font-size: 1.4vmin; font-weight: 700; display: grid; place-items: center; flex-shrink: 0; animation: sendTap 12s ease-out infinite; }

.mini-canvas { position: relative; display: flex; align-items: center; justify-content: center; background: radial-gradient(circle at center, rgba(139, 102, 255, 0.22), #08080b 75%); overflow: hidden; }
.mini-loader { position: absolute; display: flex; flex-direction: column; align-items: center; gap: 1.2vmin; animation: loaderCycle 12s ease-in-out infinite; }
.spin-ring { width: 4.5vmin; height: 4.5vmin; border-radius: 50%; border: 0.4vmin solid rgba(255, 255, 255, 0.16); border-top-color: #ffffff; animation: spinLoop 12s linear infinite; }
.loader-label { font-size: 1.45vmin; color: rgba(255, 255, 255, 0.85); }
.loader-bar { width: 16vmin; height: 0.5vmin; border-radius: 999px; background: rgba(255, 255, 255, 0.14); overflow: hidden; }
.loader-fill { width: 100%; height: 100%; transform-origin: left center; background: linear-gradient(90deg, #ffffff, #9c7cff); animation: loadFill 12s ease-out infinite; }

.mini-result { position: absolute; display: flex; flex-direction: column; align-items: center; gap: 1.2vmin; padding: 2.4vmin 3vmin; border-radius: 2vmin; background: rgba(255, 255, 255, 0.1); backdrop-filter: blur(14px); border: 1px solid rgba(255, 255, 255, 0.24); animation: resultBurst 12s cubic-bezier(0.16, 1, 0.3, 1) infinite; }
.res-badge { font-size: 1.15vmin; font-weight: 700; letter-spacing: 0.18em; color: #d8c8ff; }
.res-title { font-size: 3.1vmin; font-weight: 700; letter-spacing: -0.03em; }
.res-bars { display: flex; align-items: flex-end; gap: 0.7vmin; height: 3.4vmin; }
.res-bars span { width: 1.1vmin; border-radius: 999px; background: linear-gradient(180deg, #ffffff, #8c6eff); }
.res-bars span:nth-child(1) { height: 55%; }
.res-bars span:nth-child(2) { height: 100%; }
.res-bars span:nth-child(3) { height: 72%; }
.res-bars span:nth-child(4) { height: 90%; }
.res-check { font-size: 1.25vmin; font-weight: 600; padding: 0.45vmin 1.3vmin; border-radius: 999px; background: #ffffff; color: #0b0b0e; }

.cursor-pointer { position: absolute; width: 3vmin; height: 3vmin; z-index: 10; pointer-events: none; animation: cursorMove 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
.finale-logo { width: 13vmin; height: 13vmin; margin-bottom: 2.4vmin; filter: drop-shadow(0 2vmin 4vmin rgba(109, 74, 255, 0.24)); animation: finBadge 12s cubic-bezier(0.16, 1, 0.3, 1) infinite; }
.finale-logo svg { width: 100%; height: 100%; display: block; }
.finale-title { margin: 0; font-size: 7.8vmin; font-weight: 700; letter-spacing: -0.04em; color: #111116; }
.finale-sub { margin: 1.8vmin 0 0; font-size: 2.3vmin; color: #545466; padding: 1vmin 2.8vmin; border-radius: 999px; background: rgba(255, 255, 255, 0.78); border: 1px solid rgba(109, 74, 255, 0.18); }

@keyframes orbOne { 0%, 100% { transform: translate(0, 0) scale(0.95); } 50% { transform: translate(-7vmin, 5vmin) scale(1.12); } }
@keyframes orbTwo { 0%, 100% { transform: translate(0, 0) scale(0.95); } 50% { transform: translate(7vmin, -5vmin) scale(1.1); } }
@keyframes s1Cycle { 0% { opacity: 0; transform: scale(0.96); } 3%, 17% { opacity: 1; transform: scale(1); filter: blur(0px); } 21%, 100% { opacity: 0; transform: scale(0.92); filter: blur(8px); } }
@keyframes avatarPop { 0%, 1% { opacity: 0; transform: translateY(5vmin) scale(0.75); } 6%, 18% { opacity: 1; transform: translateY(0) scale(1); } 22%, 100% { opacity: 0; transform: scale(0.85); } }
@keyframes handWave { 0%, 6% { transform: rotate(0deg); } 9% { transform: rotate(-18deg); } 12% { transform: rotate(12deg); } 15% { transform: rotate(-14deg); } 18%, 100% { transform: rotate(0deg); } }
@keyframes w1Fly { 0%, 1% { opacity: 0; transform: translate(-10vmin, 2vmin) scale(0.86); } 6%, 18% { opacity: 1; transform: translate(0, 0) scale(1); } 22%, 100% { opacity: 0; } }
@keyframes w2Pop { 0%, 3% { opacity: 0; transform: translateY(3vmin) scale(0.75); } 8%, 18% { opacity: 1; transform: translateY(0) scale(1); } 22%, 100% { opacity: 0; } }
@keyframes w3Up { 0%, 5% { opacity: 0; transform: translateY(6vmin) scale(0.92); } 10%, 18% { opacity: 1; transform: translateY(0) scale(1); } 22%, 100% { opacity: 0; } }
@keyframes subFade { 0%, 7% { opacity: 0; transform: translateY(2vmin); } 12%, 18% { opacity: 1; transform: translateY(0); } 22%, 100% { opacity: 0; } }
@keyframes s2Cycle { 0%, 19% { opacity: 0; pointer-events: none; } 23%, 76% { opacity: 1; filter: blur(0px); } 80%, 100% { opacity: 0; filter: blur(8px); } }
@keyframes macPop { 0%, 19% { transform: translateY(18vmin) scale(0.82); opacity: 0; } 25%, 76% { transform: translateY(0) scale(1); opacity: 1; } 80%, 100% { transform: translateY(-4vmin) scale(0.92); opacity: 0; } }
@keyframes camZoom { 0%, 46% { transform: scale(1) translate(0, 0); } 53%, 66% { transform: scale(1.36) translate(-4vmin, -1.5vmin); } 72%, 100% { transform: scale(1.06) translate(0, 0); } }
@keyframes chatSlide { 0%, 24% { transform: translateX(-100%); opacity: 0; } 29%, 78% { transform: translateX(0); opacity: 1; } 100% { transform: translateX(0); opacity: 0; } }
@keyframes cursorMove { 0%, 27% { opacity: 0; left: 72%; top: 76%; transform: scale(1); } 30% { opacity: 1; left: 22%; top: 86%; transform: scale(1); } 32% { opacity: 1; left: 22%; top: 86%; transform: scale(0.8); } 34%, 43% { opacity: 1; left: 28%; top: 80%; transform: scale(1); } 46% { opacity: 1; left: 39%; top: 86%; transform: scale(1); } 48% { opacity: 1; left: 39%; top: 86%; transform: scale(0.78); } 52%, 100% { opacity: 0; left: 45%; top: 70%; transform: scale(1); } }
@keyframes typeText { 0%, 33% { width: 0; } 44%, 47% { width: 100%; } 48%, 100% { width: 0; } }
@keyframes caretBlink { 0%, 32% { opacity: 0; } 33%, 47% { opacity: 1; } 48%, 100% { opacity: 0; } }
@keyframes sendTap { 0%, 46% { transform: scale(1); box-shadow: 0 0 0 0 rgba(255,255,255,0); } 48% { transform: scale(0.82); box-shadow: 0 0 0 1.2vmin rgba(255,255,255,0.35); } 51%, 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(255,255,255,0); } }
@keyframes sentPop { 0%, 48% { opacity: 0; transform: translateY(1.8vmin) scale(0.9); } 51%, 78% { opacity: 1; transform: translateY(0) scale(1); } 100% { opacity: 0; } }
@keyframes replyPop { 0%, 51% { opacity: 0; transform: translateY(1.8vmin); } 54%, 78% { opacity: 1; transform: translateY(0); } 100% { opacity: 0; } }
@keyframes loaderCycle { 0%, 49% { opacity: 0; transform: scale(0.9); } 52%, 62% { opacity: 1; transform: scale(1); } 65%, 100% { opacity: 0; transform: scale(0.88); } }
@keyframes spinLoop { from { transform: rotate(0deg); } to { transform: rotate(2160deg); } }
@keyframes loadFill { 0%, 51% { transform: scaleX(0); } 62%, 100% { transform: scaleX(1); } }
@keyframes resultBurst { 0%, 63% { opacity: 0; transform: scale(0.78) translateY(3vmin); } 68%, 77% { opacity: 1; transform: scale(1) translateY(0); } 80%, 100% { opacity: 0; transform: scale(0.95); } }
@keyframes s3Cycle { 0%, 78% { opacity: 0; transform: scale(1.06); filter: blur(8px); } 83%, 95% { opacity: 1; transform: scale(1); filter: blur(0px); } 99%, 100% { opacity: 0; transform: scale(0.96); filter: blur(6px); } }
@keyframes finBadge { 0%, 78% { transform: scale(0.65) rotate(-10deg); } 84%, 96% { transform: scale(1) rotate(0deg); } 100% { transform: scale(0.92); } }`;

export const TEMPLATES = [
  {
    id: "motion-web-intro",
    name: "Motion Web Intro (12s Loop)",
    duration: 12,
    html: STARTER_HTML,
    css: STARTER_CSS,
  },
  {
    id: "studio-glass",
    name: "Studio Glass: Light, Held (8s)",
    duration: 8,
    ...studioGlassScene(),
  },
  {
    id: "studio-dashboard", name: "Sync • Dashboard", duration: 6,
    ...composeStudio('SaaS dashboard "Cloud sync"'),
  },
  {
    id: "studio-type", name: "In motion • Kinetic type", duration: 6,
    ...composeStudio('Kinetic typography wave "In motion"'),
  },
  {
    id: "studio-brand", name: "Solstice • Brand", duration: 6,
    ...composeStudio('Creative brand "Solstice"'),
  },
  {
    id: "saas-dark-glass",
    name: "Minimal Business Glass Reveal (6s)",
    duration: 6,
    html: `<div class="b-stage">
  <div class="b-glow"></div>
  <div class="b-card">
    <span class="b-eyebrow">ENTERPRISE READY</span>
    <h1 class="b-title">Ship Faster.<br/>Look Sharper.</h1>
    <p class="b-sub">Clean architectural typography built for modern product teams.</p>
  </div>
</div>`,
    css: `.b-stage { position: relative; width: 100vw; height: 100vh; display: flex; align-items: center; justify-content: center; background: #070709; color: #fff; font-family: "Google Sans", "DM Sans", sans-serif; overflow: hidden; }
.b-glow { position: absolute; width: 62vmin; height: 62vmin; border-radius: 50%; background: radial-gradient(circle, rgba(255,255,255,0.14), transparent 70%); animation: bPulse 6s ease-out both; }
.b-card { position: relative; text-align: center; padding: 6vmin 8vmin; border-radius: 3.4vmin; background: rgba(255,255,255,0.06); backdrop-filter: blur(22px); border: 1px solid rgba(255,255,255,0.16); max-width: 84vw; animation: bPop 0.9s cubic-bezier(0.16,1,0.3,1) 0.1s both; }
.b-eyebrow { display: inline-block; font-size: 1.7vmin; font-weight: 700; letter-spacing: 0.24em; color: rgba(255,255,255,0.68); animation: bUp 0.7s cubic-bezier(0.16,1,0.3,1) 0.25s both; }
.b-title { margin: 2vmin 0; font-size: 7.5vmin; line-height: 1.04; letter-spacing: -0.04em; animation: bUp 0.85s cubic-bezier(0.16,1,0.3,1) 0.45s both; }
.b-sub { margin: 0; font-size: 2.3vmin; color: rgba(255,255,255,0.6); animation: bUp 0.85s cubic-bezier(0.16,1,0.3,1) 0.75s both; }
@keyframes bPulse { from { transform: scale(0.75); opacity: 0; } to { transform: scale(1.1); opacity: 1; } }
@keyframes bPop { from { opacity: 0; transform: scale(0.92) translateY(3vmin); } to { opacity: 1; transform: scale(1) translateY(0); } }
@keyframes bUp { from { opacity: 0; transform: translateY(2.8vmin); } to { opacity: 1; transform: translateY(0); } }`,
  },
];

export function getTemplateById(id) {
  return TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
}
