import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { onRequestGet as music } from "../functions/api/spotify/recent.js";
import { onRequestGet as recent } from "../functions/api/strava/recent.js";
import { onRequest as exchange } from "../functions/api/strava/exchange.js";
import { onRequestGet as videos } from "../functions/api/youtube.js";
import { onRequestGet as books } from "../functions/api/books.js";
import { initSpotify } from "../scripts/spotify.js";
import { isSafeImage } from "../scripts/utils/cards.js";

import { onRequest as connect } from "../functions/api/spotify/connect.js";
import { onRequestGet as callback } from "../functions/api/spotify/callback.js";
const origin = "https://josiahkatz.com";
const request = new Request(origin + "/api/spotify/recent?user=other&limit=100");
const env = {};
function storage() {
  const data = new Map();
  return {
    get: async (key, type) =>
      type === "json" ? JSON.parse(data.get(key) || "null") : data.get(key),
    put: async (key, value) => data.set(key, value),
    delete: async (key) => data.delete(key),
  };
}
const originalFetch = globalThis.fetch;
const entries = new Map();
beforeEach(() => {
  entries.clear();
  globalThis.caches = {
    default: {
      match: async (key) => entries.get(key.url)?.clone(),
      put: async (key, value) => entries.set(key.url, value),
    },
  };
  globalThis.fetch = async () => {
    throw new Error("Unexpected external request");
  };
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  delete globalThis.caches;
  delete globalThis.document;
});

test("Spotify requires owner setup, PKCE, matching cookie and state, then retires the key", async () => {
  const env = { SPOTIFY: storage() };
  const key = "a".repeat(40);
  await env.SPOTIFY.put("setup", key);
  const form = await connect({ request: new Request(origin + "/api/spotify/connect"), env });
  assert.equal(form.headers.get("referrer-policy"), "same-origin");
  const start = (key, source = origin) =>
    connect({
      request: new Request(origin + "/api/spotify/connect", {
        method: "POST",
        headers: { Origin: source },
        body: new URLSearchParams({ key }),
      }),
      env,
    });
  assert.equal((await start("wrong")).status, 403);
  assert.equal((await start(key, "null")).status, 403);
  assert.equal((await start(key, "https://example.org")).status, 403);
  const response = await start(key);
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  const url = new URL(response.headers.get("location"));
  assert.equal(url.origin, "https://accounts.spotify.com");
  assert.equal(
    url.searchParams.get("scope"),
    "user-read-recently-played user-read-currently-playing"
  );
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const cookie = response.headers.get("set-cookie").split(";")[0];
  const finish = (state, cookie) =>
    callback({
      request: new Request(url.searchParams.get("redirect_uri") + "?code=test&state=" + state, {
        headers: { Cookie: cookie },
      }),
      env,
    });
  const state = url.searchParams.get("state");
  assert.equal((await finish("bad", cookie)).status, 400);
  assert.equal((await finish(state, "")).status, 400);
  globalThis.fetch = async (_, opts) => {
    assert.equal(opts.redirect, "manual");
    assert.equal(opts.body.get("code_verifier"), cookie.split("=")[1]);
    return Response.json({
      access_token: "private-access",
      refresh_token: "private-refresh",
      expires_in: 3600,
    });
  };
  const result = await finish(state, cookie);
  assert.equal(result.status, 200);
  assert.ok(!(await result.text()).includes("private"));
  assert.equal((await env.SPOTIFY.get("tokens", "json")).refresh, "private-refresh");
  assert.equal((await finish(state, cookie)).status, 400);
});
test("music refreshes tokens, caches only public fields and limits history", async () => {
  const env = { SPOTIFY: storage() };
  await env.SPOTIFY.put("tokens", JSON.stringify({ refresh: "private-refresh" }));
  let calls = 0;
  const track = {
    name: "Sunset",
    type: "track",
    id: "A".repeat(22),
    artists: [{ name: "The Midnight" }],
    album: { images: [{ url: "https://i.scdn.co/image/art" }] },
    extra: "private",
  };
  globalThis.fetch = async (url, options) => {
    assert.equal(options.redirect, "manual");
    calls++;
    if (url.includes("/api/token"))
      return Response.json({
        access_token: "private-access",
        refresh_token: "new",
        expires_in: 3600,
      });
    assert.equal(options.headers.Authorization, "Bearer private-access");
    if (url.endsWith("currently-playing")) return Response.json({ is_playing: true, item: track });
    assert.ok(url.endsWith("recently-played?limit=8"));
    return Response.json({ items: Array(10).fill({ track }) });
  };
  const data = await (await music({ request, env })).json();
  assert.equal(data.tracks.length, 9);
  assert.equal(data.tracks[0].artist, "The Midnight");
  assert.equal(data.tracks[0].nowPlaying, true);
  assert.ok(!JSON.stringify(data).includes("private"));
  assert.equal((await env.SPOTIFY.get("tokens", "json")).refresh, "new");
  await music({ request: new Request(origin + "/api/spotify/recent"), env });
  assert.equal(calls, 3);
});
test("music errors never cache or disclose upstream messages", async () => {
  assert.equal((await music({ request, env })).status, 503);
  const store = storage();
  await store.put("tokens", JSON.stringify({ refresh: "private" }));
  globalThis.fetch = async () => Response.json({ message: "private" }, { status: 401 });
  const result = await music({ request, env: { SPOTIFY: store } });
  assert.equal(result.status, 502);
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.ok(!(await result.text()).includes("private"));
  assert.equal(entries.size, 0);
});

test("Strava includes authorized private workouts and strips location fields", async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(options.redirect, "manual");
    return url.endsWith("/token")
      ? Response.json({ access_token: "test" })
      : Response.json([
          { id: 1, visibility: "everyone" },
          { id: 2, visibility: "followers_only" },
          { id: 3 },
          {
            id: 4,
            visibility: "only_me",
            private: true,
            type: "Run",
            distance: 5000,
            moving_time: 1500,
            start_latlng: [1, 2],
            end_latlng: [3, 4],
            location_city: "Example",
            map: { summary_polyline: "route" },
          },
        ]);
  };
  const result = await recent({
    request,
    env: { STRAVA_CLIENT_ID: "1", STRAVA_CLIENT_SECRET: "test", STRAVA_REFRESH_TOKEN: "test" },
  });
  const { activities } = await result.json();
  assert.deepEqual(
    activities.map((a) => a.id),
    [1, 2, 3, 4]
  );
  assert.deepEqual(activities[3], {
    id: 4,
    name: "Untitled activity",
    type: "Run",
    distance_m: 5000,
    moving_time_s: 1500,
    elapsed_time_s: 0,
    total_elevation_gain_m: 0,
    strava_url: "https://www.strava.com/activities/4",
  });
});

test("exchange rejects GET and unauthenticated POST even when enabled", async () => {
  const env = { STRAVA_EXCHANGE_ENABLED: "true", STRAVA_EXCHANGE_SECRET: "test" };
  for (const method of ["GET", "POST"]) {
    assert.equal((await exchange({ request: new Request(request, { method }), env })).status, 403);
  }
});

test("rejects unrelated channels, unbounded book queries and untrusted images", async () => {
  assert.equal(
    (await videos({ request: new Request("https://example.org/?channelId=other"), env })).status,
    400
  );
  assert.equal(
    (
      await books({
        request: new Request("https://example.org/?q=intitle:" + "a".repeat(301)),
        env,
      })
    ).status,
    400
  );
  assert.equal(isSafeImage("https://i.scdn.co/image/art"), true);
  assert.equal(isSafeImage("https://i.scdn.co.example.org/cover.jpg"), false);
});

test("a failed music load shows one retry and recovers without unsafe links", async () => {
  const element = (tag) => ({
    tag,
    children: [],
    classList: { add() {}, remove() {} },
    set textContent(value) {
      this.text = value;
      this.children = [];
    },
    querySelector(selector) {
      if (selector === ".media-card__cover") return this.children[0].children[0];
      return this.children.find((node) => node.tag === selector);
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes) {
      this.children = nodes;
    },
  });
  const list = element("ul"),
    status = element("p");
  globalThis.document = {
    createElement: element,
    querySelector: (selector) => (selector.includes("list") ? list : status),
  };
  globalThis.fetch = async () => new Response("", { status: 429 });
  await initSpotify();
  assert.equal(list.children.length, 0);
  assert.equal(status.text, "Spotify unavailable");
  const buttons = status.children.filter((node) => node.tag === "button");
  assert.equal(buttons.length, 1);
  globalThis.fetch = async () =>
    Response.json({
      tracks: [{ name: "Sunset", url: "javascript:void(0)", cover: "https://example.org/image" }],
    });
  await buttons[0].onclick();
  assert.equal(list.children.length, 1);
  assert.equal(list.children[0].children[0].href, undefined);
  assert.equal(status.children.length, 0);
});

test("credentialed requests reject upstream redirects without following them", async () => {
  const env = {
    SPOTIFY: storage(),
    STRAVA_CLIENT_ID: "1",
    STRAVA_CLIENT_SECRET: "test",
    STRAVA_REFRESH_TOKEN: "test",
    STRAVA_EXCHANGE_ENABLED: "true",
    STRAVA_EXCHANGE_SECRET: "test",
  };
  await env.SPOTIFY.put("tokens", JSON.stringify({ refresh: "test" }));
  const modes = [];
  globalThis.fetch = async (_, options) => {
    modes.push(options.redirect);
    return Response.redirect("https://example.org/", 307);
  };
  assert.equal((await music({ request, env })).status, 502);
  assert.equal((await recent({ request, env })).status, 502);
  const post = new Request(origin + "/api/strava/exchange", {
    method: "POST",
    headers: { Authorization: "Bearer test" },
    body: JSON.stringify({ code: "test" }),
  });
  assert.equal((await exchange({ request: post, env })).status, 502);
  assert.deepEqual(modes, ["manual", "manual", "manual"]);
});
