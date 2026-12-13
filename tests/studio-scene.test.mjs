import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { streamChat } from "../lib/ai.mjs";
import { buildExportDocument } from "../lib/source-export.mjs";
import { composeStudio } from "../public/studio-scene.mjs";
import { choices, resolveLook } from "../public/motion-kit.mjs";
import { createStudioBrief, normalizeStudioBrief } from "../public/studio-brief.mjs";
import { measureMotionGeometry } from "../public/layout-geometry.mjs";

const config = { aspectRatio:"16:9", width:1280, height:720, duration:3, fps:30 };
const session = { project:{}, config, onEvent(){}, aiConfig:{mode:"api",provider:"nvidia",apiKey:"fixture",model:"test/fixture"} };

test("manual choices win over defaults, untrusted values cannot enter CSS", () => {
  for (const [key, list] of Object.entries(choices)) {
    for (const value of list) {
      const look = { [key]:value };
      assert.equal(resolveLook("SaaS",look)[key],value);
      const brief = createStudioBrief({ ...config, ratio:"9:16", style:"workflow", message:"SaaS",look });
      assert.ok(normalizeStudioBrief(brief).includes(value));
    }
  }
  const scene = composeStudio("Brand <img> & ✦",{type:"line",card:"url(evil)",curve:"constructor"});
  assert.match(scene.html,/&lt;img&gt; &amp;/);
  assert.doesNotMatch(scene.html+scene.css,/evil|undefined|NaN/);
  assert.throws(()=>composeStudio("Title",{fps:-1}),/fps/);
});

test("studio long briefs use a short title without discarding or interpreting the original prompt", () => {
  const brief = "Make a SaaS dashboard, animate the progress from left to right and add an <img> & label only after the final sync.";
  const scene = composeStudio(brief, {type:"line"});
  assert.match(scene.html, /<h1[^>]*><span[^>]*><b>Make a SaaS dashboard<\/b>/);
  assert.ok(scene.html.includes('<p class="brief" dir="auto">'+brief.replace("<img>", "&lt;img&gt;").replace("& ", "&amp; ")+'</p>'));
  assert.doesNotMatch(scene.html, /<img>/);
  assert.match(scene.css, /-webkit-line-clamp:3/);

  const subtitle = "Create an elegant animation for an engineering portfolio to explain the build process and make the pacing accessible.";
  const getTitle = message => composeStudio(message, {type:"line"}).html.match(/<h1[^>]*><span[^>]*><b>([^<]+)/)[1];
  const title = getTitle(subtitle);
  assert.equal(title, "Create an elegant animation for an engineering portfolio to");
  assert.ok([...title].length <= 64);
  assert.equal(getTitle('Kinetic “Élan 👩🏽‍🚀” '+subtitle), "Élan 👩🏽‍🚀");
  const glyph = "👩🏽‍🚀";
  assert.equal(getTitle('"'+glyph.repeat(25)+'" '+subtitle), glyph.repeat(16));
  assert.equal(getTitle("x".repeat(65)), "x".repeat(64));
  assert.throws(()=>composeStudio("  "),/brief or title/);
});

test("local compose avoids inference and short offline briefs disclose the fallback", async t => {
  const calls = t.mock.method(globalThis,"fetch",async()=>{throw Error("offline")});
  const result = await streamChat({...session,message:'/studio Brand "Solstice"',studioLook:{card:"flip"}});
  assert.equal(calls.mock.callCount(),0);
  assert.match(result.html,/brand flip/);
  const fallback = await streamChat({...session,message:"SaaS",aiConfig:{mode:"local",provider:"ollama",model:"example",baseUrl:"http://localhost:11434"}});
  assert.match(fallback.reply,/unavailable/);
  assert.match(fallback.html,/dashboard/);
});

test("model plans use the deterministic compiler and preserve quoted titles", async t => {
  let title = "Move";
  t.mock.method(globalThis,"fetch",async(_, options)=>{
    const request = JSON.parse(options.body);
    assert.match(request.messages[0].content,/studio_spec/);
    const content = "<studio_spec>"+JSON.stringify({scene:"type",title,type:"wave"})+"</studio_spec>";
    return new Response("data: "+JSON.stringify({choices:[{delta:{content}}]})+"\n\ndata: [DONE]\n\n");
  });
  const args = {...session,message:'Kinetic typography "Move"'};
  const result = await streamChat(args);
  assert.match(result.html,/data-motion-layout="studio"/);
  assert.match(result.css,/prefers-reduced-motion/);
  title = "invented";
  await assert.rejects(streamChat(args),/Invalid studio plan/);
});

test("studio checks transformed peers, deterministic holds and reduced motion", {
  skip:process.env.MOTIONWEB_TEST_RENDER !== "1", timeout:90000,
}, async()=>{
  const browser = await chromium.launch({executablePath:process.env.MOTIONWEB_TEST_CHROMIUM || undefined});
  try {
    const page = await browser.newPage();
    for (const [width,height] of [[960,540],[540,540],[540,960]]) {
      await page.setViewportSize({width,height});
      for (const [i,card] of choices.card.entries()) {
        const scene = composeStudio('SaaS dashboard "Cloud sync"', {
          card, duration:3, type:choices.type[i%5], curve:choices.curve[i%3],
        });
        await page.setContent(buildExportDocument(scene.html,scene.css));
        for(const frame of [0,9,12,18,54,59,60,61,62,89]) {
          await page.evaluate(time=>{
            for(const a of document.getAnimations()) { a.pause(); a.currentTime=time; }
          },frame*1000/30);
          const report = await page.evaluate(measureMotionGeometry);
          assert.deepEqual(report.issues,[],card+" "+width+"×"+height+" frame "+frame+" "+JSON.stringify(report.issues));
        }
      }
      const long = 'Animate a SaaS dashboard with a phased progress reveal, prove it is readable on portrait and landscape screens, and finish with a brief sync confirmation.';
      const scene = composeStudio(long, {duration:3, type:"line"});
      await page.setContent(buildExportDocument(scene.html,scene.css));
      assert.equal(await page.locator(".brief").textContent(),long);
      await page.evaluate(()=>{
        for(const a of document.getAnimations()) { a.pause(); a.currentTime=1500; }
      });
      assert.deepEqual((await page.evaluate(measureMotionGeometry)).issues,[],`long brief at ${width}×${height}`);
    }
    await page.emulateMedia({reducedMotion:"reduce"});
    assert.equal(await page.evaluate(()=>document.getAnimations().length),0);
    await page.setContent('<main data-motion-layout="studio"><i data-motion-safe></i><b data-motion-collision="content"></b></main><style>i,b{position:absolute;inset:20%}</style>');
    assert.equal((await page.evaluate(measureMotionGeometry)).issues[0]?.type,"collision");
  } finally { await browser.close(); }
});
