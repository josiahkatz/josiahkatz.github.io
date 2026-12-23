import { config } from "./config.js";
import {
  renderSkeleton,
  renderPlaceholder,
  createMediaCard,
  finishLoading,
} from "./utils/cards.js";
import { fetchWithRetry } from "./utils/fetch.js";

const updateStatus = (statusEl, message, onRetry = null) => {
  if (!statusEl) return;

  statusEl.textContent = message;

  if (onRetry) {
    const retryBtn = document.createElement("button");
    retryBtn.className = "retry-button";
    retryBtn.textContent = "Retry";
    retryBtn.onclick = onRetry;
    statusEl.append(" ", retryBtn);
  }
};

export const initSpotify = async ({ liveDataEnabled = true, skeletonDelay = 0 } = {}) => {
  const listEl = document.querySelector("[data-spotify-list]");
  const statusEl = document.querySelector("[data-spotify-status]");

  if (!listEl || !statusEl) return;

  const limit = config.spotify.limit || 6;

  const loadData = async () => {
    renderSkeleton(listEl, limit);
    updateStatus(statusEl, "");

    if (skeletonDelay > 0) {
      await new Promise((r) => setTimeout(r, skeletonDelay));
    }

    if (!liveDataEnabled) {
      renderPlaceholder(listEl, limit, "Live data off", "Enable to fetch tracks");
      updateStatus(statusEl, "");
      return;
    }

    try {
      const response = await fetchWithRetry("/api/spotify/recent", {}, 1);
      if (!response.ok) throw new Error("Spotify unavailable");
      const { tracks } = await response.json();
      if (!Array.isArray(tracks)) throw new Error("Invalid tracks");

      if (!tracks.length) {
        listEl.replaceChildren();
        finishLoading(listEl);
        updateStatus(statusEl, "No recent tracks", loadData);
        return;
      }

      const cards = tracks.map((track) =>
        createMediaCard({
          href: track.url,
          coverUrl: track.cover,
          coverAlt: track.name + " album art",
          title: track.name,
          subtitle: track.artist,
        })
      );
      if (tracks[0]?.nowPlaying) {
        updateStatus(statusEl, "Now playing · " + tracks[0].name + " by " + tracks[0].artist);
      }
      listEl.replaceChildren(...cards);
      finishLoading(listEl);
    } catch {
      listEl.replaceChildren();
      finishLoading(listEl);
      updateStatus(statusEl, "Spotify unavailable", loadData);
    }
  };

  await loadData();
};
