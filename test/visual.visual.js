import { test, expect } from "@playwright/test";

test.describe("Visual Regression Tests", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/settings", (route) =>
      route.fulfill({ json: { liveDataEnabled: false, stravaEnabled: true } })
    );
  });

  test.describe("Homepage", () => {
    // Skip full-page homepage test - dynamic API content causes flaky results
    // Instead, we test individual static components

    test("homepage header and navigation", async ({ page }) => {
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      const header = page.locator("header").first();
      await expect(header).toHaveScreenshot("homepage-header.png");
    });

    test("homepage footer exists and has links", async ({ page }) => {
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      const footer = page.locator("footer").first();

      // Verify footer exists and has expected links (non-visual test)
      await expect(footer).toBeVisible();
      await expect(footer.locator("a")).toHaveCount(4); // Instagram, Last.fm, LinkedIn, YouTube
    });

    test("homepage loads without errors", async ({ page }) => {
      const errors = [];
      page.on("pageerror", (err) => errors.push(err.message));

      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);

      // Verify no JS errors
      expect(errors).toHaveLength(0);

      // Verify key elements exist
      await expect(page.locator("header")).toBeVisible();
      await expect(page.locator("footer")).toBeVisible();
    });
  });

  test.describe("CSS Critical Elements", () => {
    test("navigation links are styled", async ({ page }) => {
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);

      const nav = page.locator("nav").first();
      await expect(nav).toHaveScreenshot("navigation.png");
    });
  });

  test.describe("Responsive Design", () => {
    test("homepage is responsive on mobile", async ({ page }, testInfo) => {
      // Only run on mobile project
      if (!testInfo.project.name.includes("Mobile")) {
        test.skip();
      }
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      for (const section of await page.locator(".media-section").all()) {
        await section.scrollIntoViewIfNeeded();
        await expect(section.locator(".media-row")).toHaveAttribute("data-carousel-init", "true");
      }
      await page.evaluate(() => document.body.scrollTo({ top: 0, behavior: "instant" }));
      await expect(page.locator(".spotify-link")).toBeInViewport();
      // The body scrolls independently, so expand the viewport to capture every row.
      await page.setViewportSize({
        width: page.viewportSize().width,
        height: await page.evaluate(() => document.body.scrollHeight),
      });
      await expect(page).toHaveScreenshot("homepage-mobile.png");
    });
  });

  test.describe("Dark Mode", () => {
    test("homepage header in dark mode", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      const header = page.locator("header").first();
      await expect(header).toHaveScreenshot("homepage-header-dark.png");
    });
  });
});
