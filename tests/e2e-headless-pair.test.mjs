import assert from "node:assert/strict";
import test from "node:test";
import { step20 } from "../scripts/e2e/steps-lifecycle.mjs";
import { toPixels } from "../scripts/e2e/world.mjs";

test("headless round trip sends only after the exact peer pair shares fresh authenticated presence", async () => {
  const browserId = "browser-agent";
  const headlessId = "headless-agent";
  let observedPairs = 0;
  let fromHeadless;
  let toHeadless;
  let cursor;
  const a1 = {
    walletId: browserId,
    snapshot: async () => ({
      status: "direct-peer-connected",
      session: "browser-current",
      // The other peers are no guarantee that the headless route is ready.
      peerList: [
        { id: "human", session: "human-current" },
        {
          id: headlessId,
          session: ++observedPairs >= 2 ? "node-current" : "node-stale",
        },
      ],
    }),
    get: async (_, sender, text) =>
      sender === headlessId && text === fromHeadless,
    call: async (method, type, { text }) => {
      assert.equal(method, "sendSigned");
      assert.equal(type, "message/text");
      assert.equal(toHeadless, undefined);
      toHeadless = text;
      return { ok: true };
    },
  };
  const hb2 = {
    snapshot: async () => ({
      peers: [headlessId],
      cursors: cursor ? [cursor] : [],
    }),
    get: async () => ({ w: 500, h: 500 }),
  };
  const headless = {
    id: headlessId,
    state: async () => ({
      states: [],
      status: "direct-peer-connected",
      session: "node-current",
      peerList: [
        {
          id: browserId,
          session: observedPairs >= 3 ? "browser-current" : "browser-stale",
        },
      ],
      events: toHeadless ? [{ issuer: browserId, text: toHeadless }] : [],
    }),
    cmd: async (command, { type, payload }) => {
      assert.equal(command, "send");
      if (type === "presence/cursor") {
        cursor = {
          issuer: headlessId,
          x: toPixels(payload.x, 500),
          y: toPixels(payload.y, 500),
          state: "online",
        };
      } else {
        assert.equal(type, "message/text");
        assert.equal(
          observedPairs,
          3,
          "do not send to an unrelated or stale session",
        );
        assert.equal(fromHeadless, undefined, "send the signed message once");
        fromHeadless = payload.text;
      }
    },
  };
  const evidence = {};
  await step20({ p: { a1, hb2 }, headless }, evidence);
  assert.equal(evidence.headlessId, headlessId);
  assert.match(fromHeadless, /^from headless /u);
  assert.match(toHeadless, /^to headless /u);
});
