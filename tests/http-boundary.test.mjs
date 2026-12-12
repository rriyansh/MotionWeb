import assert from "node:assert/strict";
import { test } from "node:test";
import { createHttpBoundary } from "../lib/http-boundary.mjs";

function check(boundary, { host, origin, site, endpoint = "/api/state" }) {
  const headers = { host, origin, "sec-fetch-site": site };
  let status = 200;
  const res = {
    set() {},
    status(value) { status = value; return this; },
    json() {},
  };
  let calledNext = false;
  boundary({ path: endpoint, headers, get: (name) => headers[name] }, res, () => { calledNext = true; });
  assert.equal(calledNext, status === 200);
  return status;
}

test("studio accepts only exact loopback hosts unless one public origin is configured", () => {
  const local = createHttpBoundary();
  for (const host of ["localhost:3000", "127.0.0.1:3000", "[::1]:3000", "[::1]:80"]) {
    assert.equal(check(local, { host }), 200, host);
  }
  for (const host of [undefined, "studio.example", "localhost.", "127.1", "localhost:99999", "localhost@studio.example"]) {
    assert.equal(check(local, { host }), 403, host);
  }
  const publicStudio = createHttpBoundary("https://studio.example:8443");
  assert.equal(check(publicStudio, { host: "studio.example:8443", origin: "https://studio.example:8443" }), 200);
  assert.equal(check(publicStudio, { host: "studio.example", origin: "https://studio.example" }), 403);
  assert.equal(check(publicStudio, { host: "studio.example:8443", origin: "http://studio.example:8443" }), 403);
  assert.throws(() => createHttpBoundary("http://studio.example"), /exact HTTPS/);
});

test("API accepts same-origin browsers and local CLI clients without opening cross-origin reads or writes", () => {
  const local = createHttpBoundary();
  const host = "localhost:3000";
  assert.equal(check(local, { host, origin: "http://localhost:3000", site: "same-origin" }), 200);
  assert.equal(check(local, { host }), 200);
  assert.equal(check(local, { host, origin: "null" }), 403);
  assert.equal(check(local, { host, site: "cross-site" }), 403);
  assert.equal(check(local, { host, site: "same-site" }), 403);
  assert.equal(check(local, { host, origin: "http://localhost:3001" }), 403);
  assert.equal(check(local, { host, site: "cross-site", endpoint: "/" }), 200);
  assert.equal(check(local, { host, site: "cross-site", endpoint: "/API/settings" }), 403);
});
