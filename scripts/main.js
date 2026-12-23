import { initSpotify } from "./spotify.js";
import { initYouTube } from "./youtube.js";
import { initBooks } from "./books.js";
import { initStrava } from "./strava.js";
import { config } from "./config.js";
import { initCarousel } from "./utils/carousel.js";

// Development mode: disable live API calls to avoid hitting rate limits
const DEV_MODE = false;

// Skeleton preview: add delay to see loading states (set to 0 for production)
const SKELETON_DELAY = 0;

// Request deduplication for settings API
let settingsPromise = null;

const getSettings = async () => {
  // Return existing promise if already fetching
  if (settingsPromise) {
    return settingsPromise;
  }

  const fallback = {
    liveDataEnabled: config.liveDataEnabled !== false,
    stravaEnabled: config.strava?.enabled !== false,
  };

  settingsPromise = (async () => {
    try {
      const response = await fetch("/api/settings", { cache: "no-store" });
      if (response.ok) {
        const data = await response.json();
        return {
          liveDataEnabled:
            typeof data.liveDataEnabled === "boolean"
              ? data.liveDataEnabled
              : fallback.liveDataEnabled,
          stravaEnabled:
            typeof data.stravaEnabled === "boolean"
              ? data.stravaEnabled
              : fallback.stravaEnabled,
        };
      }
    } catch (error) {
      // Settings endpoint not available.
    }

    return fallback;
  })();

  return settingsPromise;
};

// Intersection Observer for lazy-loading sections
const createSectionObserver = (callback) => {
  const options = {
    root: null,
    rootMargin: "50px",
    threshold: 0.1,
  };

  return new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        callback(entry.target);
        observer.unobserve(entry.target);
      }
    });
  }, options);
};

document.addEventListener("DOMContentLoaded", async () => {
  const settings = await getSettings();

  // Override live data setting in dev mode
  const liveDataEnabled = DEV_MODE ? false : settings.liveDataEnabled;

  // Set up lazy loading with Intersection Observer
  const observer = createSectionObserver(async (section) => {
    const sectionId = section.id;

    switch (sectionId) {
      case "now-playing":
        await initSpotify({ liveDataEnabled, skeletonDelay: SKELETON_DELAY });
        break;
      case "videos":
        await initYouTube({ liveDataEnabled, skeletonDelay: SKELETON_DELAY });
        break;
      case "books":
        await initBooks({ liveDataEnabled, skeletonDelay: SKELETON_DELAY });
        break;
      case "workouts":
        await initStrava({
          liveDataEnabled,
          stravaEnabled: settings.stravaEnabled,
          useMockData: DEV_MODE,
          skeletonDelay: SKELETON_DELAY,
        });
        break;
    }

    // Initialize carousel arrows for this section
    const mediaRow = section.querySelector(".media-row");
    if (mediaRow) {
      initCarousel(mediaRow);
    }
  });

  // Observe all media sections
  const sections = document.querySelectorAll(".media-section");
  sections.forEach((section) => observer.observe(section));
});
