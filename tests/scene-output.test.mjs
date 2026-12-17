import assert from "node:assert/strict";
import { test } from "node:test";
import { asksForVisibleMotion, completeStylesheet, hasChangingKeyframes, sceneTokenBudget } from "../lib/scene-output.mjs";

test("output budgets have mode-aware defaults and configurable bounded overrides", () => {
  const cloud = { mode: "api", apiKey: "fixture" };
  assert.equal(sceneTokenBudget(cloud, {}), 16384);
  assert.equal(sceneTokenBudget({ mode: "api", provider: "kilo" }, {}), 8192);
  assert.equal(sceneTokenBudget({ mode: "local" }, {}), 8192);
  assert.equal(sceneTokenBudget(cloud, { MOTIONWEB_CLOUD_OUTPUT_TOKENS: "25000" }), 25000);
  assert.equal(sceneTokenBudget(cloud, { MOTIONWEB_CLOUD_OUTPUT_TOKENS: "999999" }), 32768);
  assert.equal(sceneTokenBudget({}, { MOTIONWEB_LOCAL_OUTPUT_TOKENS: "20" }), 2048);
  assert.equal(sceneTokenBudget({}, { MOTIONWEB_LOCAL_OUTPUT_TOKENS: "2e4" }), 8192);
});

test("cutoff detection ignores punctuation inside strings, comments and escapes", () => {
  assert.equal(completeStylesheet('.tag::before { content: "}"; /* { */ color: rgb(0, 0, 0); }'), true);
  assert.equal(completeStylesheet('@keyframes name {100% { opacity'), false);
  assert.equal(completeStylesheet('.tag { color: rgb(0, 0, 0 }'), false);
  assert.equal(completeStylesheet('.tag { content: "unfinished }'), false);
  assert.equal(completeStylesheet(".tag { color: white; } /* incomplete"), false);
});

test("animated requests need changing, referenced keyframes; stills do not", () => {
  const good = '@keyframes rise{from{transform:translateY(25px)}to{transform:translateY(0)}} .title{animation:rise 1s both}';
  const fake = '@keyframes fake{from{opacity:1}to{opacity: 1;}} .title{animation:fake 1s}';
  assert.equal(hasChangingKeyframes(good), true);
  assert.equal(hasChangingKeyframes(fake), false);
  assert.equal(hasChangingKeyframes(good.replace("animation:rise", "animation:unknown")), false);
  assert.equal(asksForVisibleMotion("Add एनिमेशन and stagger"), true);
  assert.equal(asksForVisibleMotion("Make a static poster for a motion graphic"), false);
});

test("reads nested media rules, quoted braces and comments in valid keyframes", () => {
  assert.equal(hasChangingKeyframes(`
    @media (min-width: 400px) {
      @keyframes intro { 0% { content: "{"; opacity: 0 } /* middle */
        100% { content: "}"; opacity: 1 } }
      .hero { animation: intro 1s both; }
    }
  `), true);
});

test("matches mixed-case and prefixed CSS properties without folding keyframe names", () => {
  const keyframes = "@-webkit-keyframes Rise { from { opacity:0 } to { opacity:1 } }";
  assert.equal(hasChangingKeyframes(keyframes + ".title { ANIMATION-NAME: Rise }"), true);
  assert.equal(hasChangingKeyframes(keyframes + ".title { -webkit-animation: Rise 1s }"), true);
  assert.equal(hasChangingKeyframes(keyframes + ".title { ANIMATION-NAME: rise }"), false);
});
