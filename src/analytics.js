// Public marketing analytics only. No wallet, SDK, or app imports.
import posthog from "posthog-js/dist/module.slim.no-external.js";

const POSTHOG_KEY = "phc_oA9YRYsvPM4TWSAfaGwHzKeXJPsEEQKGunhTkzqALPyt";
const ORIGIN = "https://enzovezzaro.github.io";
const PATHS = new Set(["/ai-auth/", "/ai-auth/index.html"]);
const PREF = "agentix.analytics.ai-auth.v1";
const ACTIONS = new Set([
  "$pageview",
  "landing_wallet_clicked",
  "landing_docs_clicked",
  "landing_external_clicked",
]);
const PLACEMENTS = new Set(["header", "body", "footer"]);

let initialized = false;
let enabled = false;
let pageviewSent = false;
let installed = false;
const allowedPage = () =>
  location.origin === ORIGIN &&
  PATHS.has(location.pathname) &&
  !location.hash.startsWith("#/") &&
  !navigator.globalPrivacyControl &&
  navigator.doNotTrack !== "1" &&
  window.doNotTrack !== "1" &&
  !navigator.webdriver;
const preference = () => {
  try {
    return localStorage.getItem(PREF);
  } catch {
    return null;
  }
};

function beforeSend(event) {
  if (
    !event ||
    !enabled ||
    !allowedPage() ||
    preference() !== "allow" ||
    !ACTIONS.has(event.event)
  )
    return null;

  const props = event.properties || {};
  const safe = {
    token: POSTHOG_KEY,
    agentix_project_id: "ai-auth",
    environment: "production",
    site_page: "landing",
    $current_url: ORIGIN + location.pathname,
    $pathname: location.pathname,
    $host: location.host,
    $geoip_disable: true,
    $process_person_profile: false,
  };
  for (const name of [
    "distinct_id",
    "$session_id",
    "$window_id",
    "$pageview_id",
  ]) {
    if (typeof props[name] === "string") safe[name] = props[name];
  }
  if (PLACEMENTS.has(props.placement)) safe.placement = props.placement;
  if (props.destination === "github" || props.destination === "npm")
    safe.destination = props.destination;
  // The clicked docs file title is unnecessary; never capture arbitrary hrefs.
  return { ...event, properties: safe };
}

function sync() {
  if (!allowedPage() || preference() !== "allow") {
    if (enabled) {
      enabled = false;
      posthog.opt_out_capturing({ clear_persistence: true });
    }
    return;
  }
  if (enabled) return;
  try {
    if (!initialized) {
      posthog.init(POSTHOG_KEY, {
        api_host: "https://us.i.posthog.com",
        capture_pageview: false,
        capture_pageleave: false,
        autocapture: false,
        disable_session_recording: true,
        disable_surveys: true,
        disable_external_dependency_loading: true,
        advanced_disable_flags: true,
        cross_subdomain_cookie: false,
        person_profiles: "never",
        persistence: "sessionStorage",
        save_referrer: false,
        save_campaign_params: false,
        request_batching: false,
        respect_dnt: true,
        before_send: beforeSend,
      });
      initialized = true;
    }
    if (posthog.has_opted_out_capturing())
      posthog.opt_in_capturing({ captureEventName: false });
    enabled = true;
    if (!pageviewSent) {
      pageviewSent = true;
      track("$pageview");
    }
  } catch {
    enabled = false;
  }
}

export function initAnalytics() {
  if (installed || !allowedPage()) return;
  installed = true;
  const panel = document.createElement("aside");
  panel.setAttribute("aria-label", "Analytics preferences");
  panel.style.cssText =
    "display:flex;flex-wrap:wrap;align-items:center;gap:.6rem;padding:1rem;font:14px system-ui";
  const note = document.createElement("span");
  note.textContent =
    "Share anonymous site visits with PostHog? We do not track the wallet.";
  function action(label, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  }
  const allow = action("Allow analytics", () => save("allow"));
  const decline = action("Decline analytics", () => save("decline"));
  const settings = action("Analytics preferences", () => {
    note.hidden = allow.hidden = decline.hidden = false;
    settings.hidden = true;
    allow.focus();
  });
  function render() {
    settings.hidden = preference() === null;
    note.hidden = allow.hidden = decline.hidden = !settings.hidden;
    sync();
  }
  function save(value) {
    try {
      localStorage.setItem(PREF, value);
    } catch {
      return;
    }
    render();
    settings.focus();
  }
  panel.append(note, allow, decline, settings);
  document.body.append(panel);
  window.addEventListener("storage", (event) => {
    if (event.key === PREF || event.key === null) render();
  });
  render();
}

export function track(event, properties = {}) {
  if (
    !enabled ||
    preference() !== "allow" ||
    !allowedPage() ||
    !ACTIONS.has(event)
  )
    return;
  try {
    posthog.capture(event, properties);
  } catch {
    // Analytics must not interrupt the site.
  }
}
