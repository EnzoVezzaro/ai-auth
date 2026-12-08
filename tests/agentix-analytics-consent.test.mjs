import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const SRC =
  readFileSync(new URL("../src/analytics.js", import.meta.url), "utf8")
    .replace(/^import .*?;$/m, "")
    .replace(/export function /g, "function ") +
  "\ninitAnalytics(); window.track = track;";

const ROOT = "https://enzovezzaro.github.io";
const PROD = "ai-auth";
const BASE = `/${PROD}/`;

function harness({ pathname = BASE, origin = ROOT, dnt, gpc } = {}) {
  const buttons = [];
  const captures = [];
  const local = new Map();
  let config;
  let optedOut = false;
  let initializations = 0;
  const api = {
    init(_key, options) {
      config = options;
      initializations++;
    },
    capture(name, properties) {
      const result = config.before_send({ event: name, properties });
      if (result) captures.push(result);
    },
    has_opted_out_capturing: () => optedOut,
    opt_in_capturing: () => (optedOut = false),
    opt_out_capturing: () => (optedOut = true),
  };
  let load;
  const window = { addEventListener() {} };
  const document = {
    createElement(tag) {
      const item = {
        append() {},
        setAttribute() {},
        focus() {},
        style: {},
        addEventListener(type, fn) {
          if (type === "click") this.click = fn;
        },
      };
      if (tag === "button") buttons.push(item);
      return item;
    },
    head: {
      append(script) {
        load = () => {
          window.posthog = api;
          script.onload();
        };
      },
    },
    body: { append() {} },
  };
  runInNewContext(SRC, {
    posthog: api,
    window,
    document,
    localStorage: {
      getItem: (k) => local.get(k) ?? null,
      setItem: (k, v) => local.set(k, v),
    },
    location: {
      origin,
      pathname,
      host: new URL(origin).host,
      hash: "#secret",
    },
    navigator: { doNotTrack: dnt, globalPrivacyControl: gpc },
  });
  return {
    captures,
    initCount: () => initializations,
    click: (label) =>
      buttons.find((button) => button.textContent === label)?.click(),
    has: (label) => buttons.some((button) => button.textContent === label),
    load: () => load?.(),
    track: (name, props) => window.track(name, props),
  };
}

test("requires opt-in, tags a single pageview, stops on revocation, and prevents duplicate views", () => {
  const h = harness();
  assert.equal(h.initCount(), 0);
  assert.equal(h.captures.length, 0);
  h.click("Decline analytics");
  assert.equal(h.initCount(), 0);
  h.click("Analytics preferences");
  h.click("Allow analytics");
  h.load();
  assert.equal(h.initCount(), 1);
  assert.equal(h.captures.length, 1);
  assert.equal(h.captures[0].event, "$pageview");
  assert.equal(h.captures[0].properties.agentix_project_id, PROD);
  assert.equal(h.captures[0].properties.environment, "production");
  assert.equal(h.captures[0].properties.$current_url, ROOT + BASE);
  h.track("landing_external_clicked", {
    secret: "DO NOT SEND",
    $referrer: "PRIVATE",
  });
  assert.equal(h.captures.length, 2);
  assert.equal(h.captures[1].properties.secret, undefined);
  assert.equal(h.captures[1].properties.$referrer, undefined);
  h.click("Analytics preferences");
  h.click("Decline analytics");
  h.track("landing_external_clicked");
  assert.equal(h.captures.length, 2);
  h.click("Analytics preferences");
  h.click("Allow analytics");
  assert.equal(h.captures.length, 2);
});

test("does not start analytics on excluded paths/origins or when DNT/GPC is enabled", () => {
  for (const config of [
    { dnt: "1" },
    { gpc: true },
    { pathname: BASE + "wallet/" },
    { origin: "https://example.net" },
  ]) {
    const h = harness(config);
    assert.equal(h.has("Allow analytics"), false);
    assert.equal(h.initCount(), 0);
  }
});
