import { getTokens } from "../../_shared/spotify.js";
import { config } from "../../../scripts/config.js";

const unavailable = (status) =>
  Response.json(
    { error: "Spotify unavailable" },
    { status, headers: { "Cache-Control": "no-store" } }
  );
function trackCard(track, nowPlaying = false) {
  if (
    !track?.name ||
    track.is_local ||
    !/^[a-zA-Z0-9]{22}$/.test(track.id) ||
    track.type !== "track"
  )
    return null;
  return {
    name: track.name,
    artist: track.artists?.map((a) => a.name).join(", ") || "",
    cover: track.album?.images?.[0]?.url || "",
    url: "https://open.spotify.com/track/" + track.id,
    nowPlaying,
  };
}

export async function onRequestGet({ request, env }) {
  if (/^(false|0|no|off)$/i.test(env.LIVE_DATA_ENABLED))
    return Response.json({ tracks: [] }, { headers: { "Cache-Control": "no-store" } });
  if (!env.SPOTIFY) return unavailable(503);
  const key = new Request(new URL("/api/spotify/recent", request.url));
  const cache = caches.default;
  const cached = await cache.match(key);
  if (cached) return cached;
  try {
    let tokens = await env.SPOTIFY.get("tokens", "json");
    if (!tokens?.refresh) return unavailable(503);
    if (!tokens.access || !(tokens.expires > Date.now() + 60000)) {
      tokens = await getTokens(env.SPOTIFY, {
        grant_type: "refresh_token",
        refresh_token: tokens.refresh,
      });
    }
    const read = async (path) => {
      const response = await fetch("https://api.spotify.com/v1/me/player/" + path, {
        headers: { Authorization: "Bearer " + tokens.access },
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error("Spotify request failed");
      return response.status === 204 ? null : response.json();
    };
    const limit = config.spotify.limit;
    const [history, current] = await Promise.all([
      read("recently-played?limit=" + limit),
      read("currently-playing").catch(() => null),
    ]);
    if (!Array.isArray(history?.items)) return unavailable(502);
    const tracks = history.items
      .slice(0, limit)
      .map((item) => trackCard(item?.track))
      .filter(Boolean);
    const playing = current?.is_playing && trackCard(current.item, true);
    if (playing) tracks.unshift(playing);
    const response = Response.json(
      { tracks },
      { headers: { "Cache-Control": "public, max-age=0, s-maxage=60" } }
    );
    await cache.put(key, response.clone()).catch(() => {});
    return response;
  } catch {
    return unavailable(502);
  }
}
