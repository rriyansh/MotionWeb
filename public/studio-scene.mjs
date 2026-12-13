import { resolveLook } from "./motion-kit.mjs";
import { selectVisualPreset } from "./visual-system.mjs";

const escape = text => text.replace(/[&<>"']/g, c =>
  ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
const safe = 'data-motion-safe data-motion-collision="content"';
const titleLimit = 64;
const sentenceSegmenter = new Intl.Segmenter(undefined, { granularity: "sentence" });
const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const curves = {
  smooth: "cubic-bezier(.22,1,.36,1)",
  snap: "cubic-bezier(.13,.93,.23,1)",
  // Sample the normalized response of an underdamped oscillator.
  spring: "linear(" + Array.from({length:33}, (_,i) => {
    const t = i / 32;
    return i === 32 ? 1 : +(1 - Math.exp(-6*t)*(Math.cos(8*t)+.75*Math.sin(8*t))).toFixed(4);
  }).join(",") + ")",
};
const cards = {
  tilt:"perspective(90vmin) rotateX(28deg) rotateY(-14deg) scale(.8)",
  flip:"perspective(110vmin) rotateY(-180deg) scale(.75)",
  fan:"translateX(calc(var(--side)*-100%)) rotate(calc(var(--side)*-15deg)) scale(.72)",
  expand:"scale(.25,.78)", lift:"translateY(4vmin) scale(.93)",
  bento:"translateY(2vmin) scale(.88)", beam:"scale(.94)",
};

function headline(text, type) {
  const wave = type === "wave";
  const units = wave ? Array.from(graphemeSegmenter.segment(text), x=>x.segment)
    : type === "words" ? text.split(/(\s+)/) : [text];
  return units.map((word,i) => !word.trim() ? " " :
    `<span style="--i:${Math.min(i,8)}"><b>${escape(word)}</b></span>`).join("");
}

function fitTitle(text) {
  if ([...text].length <= titleLimit) return text;
  let prefix = "";
  let count = 0;
  for (const {segment} of graphemeSegmenter.segment(text)) {
    count += [...segment].length;
    if (count > titleLimit) break;
    prefix += segment;
  }
  if (!prefix) return "Studio draft";
  // Keep an entire word if the cut falls inside it. A single long word (or
  // text without spaces) still fits at the preceding grapheme boundary.
  if (/\s/u.test(text[prefix.length] ?? "") || /\s$/u.test(prefix)) return prefix.trimEnd();
  return prefix.replace(/\s+\S+$/u, "").trimEnd() || prefix.trimEnd();
}

function deriveTitle(brief, literalTitle) {
  const literal = literalTitle?.trim();
  const quoted = brief.match(/"([^"]+)"|“([^”]+)”|‘([^’]+)’|(?:^|[\s(])'([^'\r\n]+)'(?=\s|[.,;:!?)]|$)/u);
  const candidate = literal || (quoted?.[1] ?? quoted?.[2] ?? quoted?.[3] ?? quoted?.[4])?.trim();
  if (candidate) return fitTitle(candidate);
  if ([...brief].length <= titleLimit) return brief;
  const sentence = sentenceSegmenter.segment(brief)[Symbol.iterator]().next().value?.segment ?? brief;
  const clause = sentence.split(/[;,:](?=\s|$)|\s+[–—]\s+/u, 1)[0].trim();
  return fitTitle(clause || sentence.trim() || brief);
}

function dashboard() {
  const bars = [24,45,33,60,52,79,68,95].map((h,i)=>
    `<i style="height:${h}%;--i:${i}"></i>`).join("");
  const digits = Array.from({length:11},(_,i)=>`<div>${10*i}%</div>`).join("");
  return `<div class="window surface" ${safe}>
    <div class="toolbar"><i></i><i></i><i></i><em></em></div>
    <div class="tiles">
      <div class="tile" style="--side:-1;--i:0"><strong>Progress</strong><div class="counter" ${safe}><div data-motion-decoration>${digits}</div></div></div>
      <div class="tile" style="--side:1;--i:1"><strong>Activity</strong><div class="bars">${bars}</div></div>
      <button type="button" class="tile action" style="--side:0;--i:2"><span ${safe}>Sync</span><i class="target"><b></b></i></button>
    </div>
    <div class="status"><div class="waiting" ${safe}>Syncing…</div><div class="notice" ${safe}>✓ &nbsp; In sync</div></div>
  </div>`;
}

function artwork(scene) {
  return `<div class="art ${scene}" data-motion-decoration aria-hidden="true">
    ${[-1,0,1].map((n,i)=>`<div class="tile surface" style="--side:${n};--i:${i}">
      <i></i><i></i><i></i><i></i></div>`).join("")}
  </div>`;
}

export function composeStudio(message, { duration = 6, fps = 30, literalTitle, ...options } = {}) {
  if (!Number.isFinite(duration) || duration < 1 || duration > 30 || ![30,60,120].includes(fps))
    throw new Error("Choose 1–30 seconds and 30, 60 or 120 fps.");
  const look = resolveLook(message, options);
  const { theme, scene, card, type, curve, finish, life } = look;
  const p = selectVisualPreset(message, theme);
  const brief = message.trim();
  if (!brief && !literalTitle?.trim()) throw new Error("Enter a studio brief or title.");
  const title = deriveTitle(brief, literalTitle);
  // Keep the original brief in the scene while bounding its visual footprint.
  // The full message above still drives the preset and choreography choices.
  const copy = [...brief].length > titleLimit ? `<p class="brief" dir="auto">${escape(brief)}</p>` : "";
  const size = [...title].length <= 10 ? 10 : [...title].length <= 24 ? 7.4 : 4.6;
  const ms = s => Math.round(s*fps)*1000/fps + "ms";
  const at = fraction => ms(duration*fraction);
  const enter = ms(Math.min(p.timing.entry/1000,duration*.3));
  const step = ms(Math.min(.045,duration*.018));
  const drawing = scene === "dashboard" ? dashboard() : artwork(scene);
  const html = `<main class="studio ${scene} ${card} ${type} ${finish} ${life}" data-motion-layout="studio" data-motion-safe data-mw-grain>
  <div class="wash" data-motion-decoration></div>
  <div class="copy" ${safe}><div class="mark" aria-hidden="true"></div><h1 dir="auto">${headline(title,type)}</h1>${copy}</div>
  ${drawing}
</main>`;
  const css = `.studio {
 --base:${p.backdrop[0]}; --panel:${p.surface}; --ink:${p.text}; --accent:${p.accent};
 --ease:${curves[curve]}; --enter:${enter}; --step:${step}; --exit:${ms(p.timing.exit/1000)};
 position:relative; isolation:isolate; width:100%; height:100%; overflow:hidden;
 display:grid; align-items:center; justify-items:center; grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);
 gap:6vmin; padding:10vh 9vw; font:600 2.1vmin/1.15 system-ui,sans-serif;
 color:var(--ink); background:linear-gradient(135deg,var(--base),${p.backdrop.at(-1)} 52%,var(--panel));
}
.studio * { min-width:0; box-sizing:border-box }
.studio :is(img,video,svg) { max-width:100%; max-height:100%; object-fit:contain }
.wash { position:absolute; z-index:-2; inset:-12%; background:radial-gradient(ellipse at 73% 45%,${p.accent}36,transparent 42%),radial-gradient(ellipse at 8% 98%,${p.accent}18,transparent 40%) }
.studio:before { content:""; position:absolute; inset:0; z-index:-1; opacity:.045;
 background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='148' height='148'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.82' numOctaves='2' seed='12'/%3E%3C/filter%3E%3Cpath fill='white' filter='url(%23n)' d='M0 0h148v148H0z'/%3E%3C/svg%3E") }
.copy { width:100%; max-width:74vmin }
.mark { width:6vmin; height:3.6vmin; border-radius:50%; transform:skewX(-28deg); box-shadow:2.3vmin 0 currentColor; background:var(--accent); margin:0 0 4vmin 1vmin }
h1 { font: ${p.weight} ${size}vmin/1.13 ${p.heading}; margin:0; letter-spacing:-.045em; overflow-wrap:anywhere }
h1 span { display:inline-block; max-width:100%; vertical-align:bottom; clip-path:inset(-.12em -.09em) }
h1 b { display:block; font-weight:inherit; animation:${type === "pop" ? "pop" : "reveal"} var(--enter) var(--ease) calc(var(--i)*var(--step)) both }
.brief { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:3; overflow:hidden;
 margin:2vmin 0 0; font:500 clamp(9px,2.4vmin,26px)/1.35 system-ui,sans-serif;
 overflow-wrap:anywhere; color:${p.muted}; animation:lift var(--enter) var(--ease) ${at(.16)} both }
.underline h1:after { content:""; display:block; width:36%; height:.06em; margin-top:.28em; background:var(--accent); transform-origin:left; animation:grow var(--enter) var(--ease) ${at(.23)} both }
.surface { background:var(--panel); border:1px solid ${p.text}30; box-shadow:inset 0 1px #ffffff45,0 1vmin 2vmin #0002,0 3vmin 7vmin #0003 }
.glass .surface { background:${p.surface}eb; backdrop-filter:blur(14px) }
.window { position:relative; width:min(100%,72vmin); padding:3vmin; border-radius:4vmin; animation:lift var(--enter) var(--ease) both }
.toolbar { display:flex; align-items:center; gap:.7vmin; margin:0 0 3vmin }
.toolbar i { width:1.2vmin; height:1.2vmin; border-radius:50%; background:var(--ink); opacity:.65 }
.toolbar em { width:42%; margin-left:18%; height:2vmin; border-radius:4vmin; background:${p.text}18 }
.tiles { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:1.6vmin }
.tile { position:relative; overflow:hidden; border-radius:2.4vmin; padding:2.5vmin; background:${p.text}0f;
 animation:card var(--enter) var(--ease) calc(${at(.08)} + var(--i)*var(--step)) both; backface-visibility:hidden }
.tile strong { display:block; font-weight:500; color:${p.muted}; margin-bottom:2vmin }
.counter { font-size:5.3vmin; letter-spacing:-.05em; line-height:1.2; height:1.2em; overflow:clip; font-variant-numeric:tabular-nums }
.counter>div { animation:roll ${at(.36)} steps(10,end) ${at(.31)} both }
.bars { display:flex; align-items:end; gap:.55vmin; height:6.4vmin }
.bars i { flex:1; background:var(--accent); border-radius:1vmin; transform-origin:bottom; animation:bar ${at(.28)} ease-out calc(${at(.31)} + var(--i)*var(--step)) both }
.action { border:none; font:inherit; cursor:pointer; grid-column:1/-1; display:flex; justify-content:space-between; align-items:center; background:var(--accent); color:var(--base) }
.target { width:2vmin; height:2vmin; border-radius:50%; background:currentColor; position:relative }
.target:before { content:""; position:absolute; inset:0; border:1px solid; border-radius:50%; animation:ripple ${at(.16)} ease-out ${at(.3)} both }
.target b { position:absolute; inset:40% auto auto 40%; width:2.6vmin; height:3.6vmin; background:var(--base); clip-path:polygon(0 0,96% 55%,55% 58%,75% 94%,56% 100%,36% 66%,6% 94%); animation:click ${at(.2)} ease ${at(.19)} both }
.action:active .target:before { animation:none; scale:3; opacity:.4 }
.status { display:grid; place-items:center; margin-top:2vmin; color:var(--accent) }
.status>div { grid-area:1/1 }
.waiting { animation:appear 1ms linear ${at(.3)} both, depart var(--exit) ease-in ${ms(Math.max(.31*duration, .67*duration-p.timing.exit/1000))} forwards }
.notice { animation:lift var(--enter) var(--ease) ${at(.68)} both }
@keyframes appear { from { opacity:0 } to {opacity:1} }
@keyframes depart { from { opacity:1 } to { opacity:0; translate:0 -.6em } }
.art { display:flex; width:min(100%,68vmin); height:46vmin; gap:1.4vmin; align-items:center }
.art .tile { flex:1; height:82%; display:grid; align-content:center; padding:0; background:var(--panel); rotate:calc(var(--side)*7deg); translate:0 3vmin }
.art .tile:nth-child(2) { background:var(--accent); color:var(--base); height:98%; translate:0 -2vmin; z-index:1 }
.art i { display:block; width:115%; height:9vmin; border:1.7vmin solid; border-radius:50%; transform:rotate(-32deg); margin:-1vmin 0 0 -7%; animation:lift var(--enter) var(--ease) calc(${at(.22)} + var(--i)*var(--step)) both }
.art i:nth-child(even) { opacity:.54 }
.studio.type { grid-template-columns:1fr; text-align:center }
.type .art { position:absolute; opacity:.08; width:96%; height:100%; z-index:-1; rotate:-12deg }
.type .art i { border-width:4vmin; height:23vmin }
.type .mark { display:none }
.type .copy { animation:focus ${at(.74)} ease-in-out both }
@keyframes focus { 0%,40% { scale:.94 } 86% { scale:1.012 } 100% { scale:1 } }
.type .copy { max-width:80vw }
.type h1 { font-size:${size*1.7}vmin; font-weight:850; line-height:1.04; letter-spacing:-.055em; text-wrap:balance }
.type :is(.mark,h1:after) { margin-inline:auto }
.beam .tile:after,.glass .window:after { content:""; position:absolute; inset:0; pointer-events:none; border-radius:inherit;
 background:linear-gradient(110deg,transparent 39%,#fff3,transparent 61%) 100% 0/320% 100%; animation:shine ${at(.48)} ease-in-out ${at(.27)} both }
.beam .tile:after { padding:.35vmin; background-image:linear-gradient(110deg,transparent 38%,var(--accent),white,transparent 62%); mask:linear-gradient(black 0 0) content-box,linear-gradient(black 0 0); mask-composite:exclude }
.matte,.matte .surface { background:var(--base); box-shadow:none; backdrop-filter:none }
.matte .wash,.matte:before { display:none }
.float .art,.float .window { translate:0 0; animation-name:drift; animation-duration:${at(.81)}; animation-timing-function:ease-in-out }
.breathe .wash { animation:breathe ${at(.88)} ease both }
.parallax .wash { animation:drift ${at(.84)} ease both }
.parallax .art { animation:drift ${at(.75)} ease reverse both }
@keyframes pop { 0% { scale:.55; opacity:0 } 18% { scale:.5 } 72% { scale:1.06 } 100% { scale:1 } }
@keyframes reveal { from { opacity:0; transform:${type==="wave"?"translateY(.7em) rotate(9deg)":"translateY(116%)"} } }
@keyframes lift { from { transform:translateY(2vmin); opacity:0 } }
@keyframes card { from { transform:${cards[card]}; opacity:0 } }
@keyframes drift { 50% { translate:0 -1.3vmin } }
@keyframes breathe { 50% { scale:1.06; opacity:.58 } }
@keyframes shine { to { background-position:0 0 } }
@keyframes click { 0% { opacity:0; transform:translate(-15vmin,2vmin) } 35% { opacity:1 } 55% { transform:scale(.8) } 70% { transform:scale(1.08) } 100% { opacity:0 } }
@keyframes ripple { from { scale:.5 } to { scale:4; opacity:0 } }
@keyframes bar { from { scale:1 0 } }
@keyframes grow { from { scale:0 1 } }
@keyframes roll { to { transform:translateY(-12em) } }
@media (max-aspect-ratio: 6/5) {
 .studio { grid-template-columns:1fr; align-content:center; text-align:center; gap:5vmin }
 .copy { max-width:80vw }
 .mark,h1:after { margin-inline:auto }
 .art { height:33vmin }
 .type h1 { font-size:${size*1.24}vmin }
 .art i { height:7vmin }
 h1 { font-size:${size*.76}vmin }
}
@media (max-aspect-ratio: 3/4) {
 .window { width:58vmin; padding:4vmin; border-radius:6vmin; outline:.7vmin solid ${p.text}36 }
 .toolbar { justify-content:center }
 .toolbar i { display:none }
 .toolbar em { margin:0; background:var(--base) }
 .tiles { grid-template-columns:1fr; text-align:left }
 .art { height:55vmin }
 .type h1 { font-size:${size*1.75}vmin }
 .art i { height:10vmin }
 h1 { font-size:${size}vmin }
}
@media (prefers-reduced-motion:reduce) {
 .studio *, .studio *:after, .studio *:before { animation:none!important }
 .target b,.waiting,.target:before,.window:after { display:none }
 .counter>div { transform:translateY(-12em) }
}`;
  return {html,css};
}
