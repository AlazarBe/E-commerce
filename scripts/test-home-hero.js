/* global global, process */
/**
 * Focused verification tests for BUG-010:
 * Broken Hero Image in src/pages/Home.jsx
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;
const { renderToStaticMarkup } = await import(require.resolve("react-dom/server"));
const { MemoryRouter } = await import(require.resolve("react-router-dom"));

const results = [];

async function runScenario(num, name, fn) {
  try {
    await fn();
    results.push({ num, name, passed: true });
    console.log(`✅ Scenario ${num}: ${name} - PASSED`);
  } catch (err) {
    results.push({ num, name, passed: false, error: err.stack || err.message });
    console.error(`❌ Scenario ${num}: ${name} - FAILED:`, err.message);
  }
}

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const [
    { default: heroImg },
    { default: Home },
    { default: StoreSettingsProvider },
    { default: ProductProvider },
    { default: CartProvider },
    { default: ReviewProvider },
    { default: WishListProvider },
    { default: RecentlyViewedProvider },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/assets/Modern 3D Shopping Cart Banner.png"),
    vite.ssrLoadModule("/src/pages/Home.jsx"),
    vite.ssrLoadModule("/src/contexts/StoreSettingsContext.jsx"),
    vite.ssrLoadModule("/src/contexts/ProductContext.jsx"),
    vite.ssrLoadModule("/src/contexts/CartContext.jsx"),
    vite.ssrLoadModule("/src/contexts/ReviewContext.jsx"),
    vite.ssrLoadModule("/src/contexts/WishListContext.jsx"),
    vite.ssrLoadModule("/src/contexts/RecentlyViewedContext.jsx"),
  ]);

  await runScenario(1, "Modern 3D Shopping Cart Banner asset exists and resolves via Vite import", () => {
    const assetPath = path.resolve(process.cwd(), "src/assets/Modern 3D Shopping Cart Banner.png");
    assert.equal(fs.existsSync(assetPath), true, "The current homepage hero asset should exist");
    assert.equal(typeof heroImg, "string");
    assert.ok(heroImg.length > 0, "Imported heroImg should resolve to a non-empty asset URL");
    assert.notEqual(heroImg, "/images/hero.png");
    assert.ok(heroImg.includes("Modern"), `Expected resolved asset URL to reference the banner, got: ${heroImg}`);
    assert.ok(heroImg.includes("Shopping"), `Expected resolved asset URL to reference the shopping banner, got: ${heroImg}`);
  });

  await runScenario(2, "Home renders hero image with imported heroImg and preserves layout and alt text", () => {
    const prevStorage = global.localStorage;
    const prevWindow = global.window;
    global.localStorage = createMemoryStorage();
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      localStorage: global.localStorage,
    };

    let html;
    try {
      html = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/"] },
          React.createElement(
            StoreSettingsProvider,
            null,
            React.createElement(
              ProductProvider,
              null,
              React.createElement(
                CartProvider,
                null,
                React.createElement(
                  ReviewProvider,
                  null,
                  React.createElement(
                    WishListProvider,
                    null,
                    React.createElement(
                      RecentlyViewedProvider,
                      null,
                      React.createElement(Home)
                    )
                  )
                )
              )
            )
          )
        )
      );
    } finally {
      global.localStorage = prevStorage;
      global.window = prevWindow;
    }

    assert.equal(html.includes("/images/hero.png"), false, "Hardcoded broken /images/hero.png must not appear");
    const heroSection = html.match(/<section\b[^>]*>([\s\S]*?)<\/section>/);
    assert.ok(heroSection, "Expected the homepage hero section");
    assert.match(heroSection[1], /<h1\b/, "The hero should retain its primary heading");
    assert.match(heroSection[1], /href="\/products"/, "The hero should retain its shopping link");
    const imageTag = heroSection[1].match(/<img\b[^>]*>/);
    assert.ok(imageTag, "Expected a hero image");
    assert.equal(
      imageTag[0].match(/\bsrc="([^"]+)"/)?.[1],
      heroImg,
      `Expected imported hero image URL ${heroImg}`
    );
    assert.equal(
      imageTag[0].match(/\balt="([^"]*)"/)?.[1],
      "Featured shopping products",
      "Expected meaningful hero image alt text"
    );
  });
} finally {
  await vite.close();
}

const passed = results.filter((r) => r.passed).length;
const failed = results.filter((r) => !r.passed).length;
console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${results.length})`);
if (failed > 0) {
  process.exit(1);
}
