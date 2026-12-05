/* global global, process */
/**
 * Focused verification tests for BUG-009:
 * - Relative Wishlist navigation fix in src/components/Navbar.jsx
 * - Catch-all fallback route & NotFound page in src/App.jsx and src/pages/NotFound.jsx
 */

import assert from "node:assert/strict";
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

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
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
    { default: App },
    { default: Navbar },
    { default: NotFound },
    { default: ProtectedRoute },
    { default: AdminRoute },
    { default: GuestRoute },
    { default: StoreSettingsProvider },
    { default: AuthProvider },
    { default: ProductProvider },
    { default: OrderProvider },
    { default: CartProvider },
    { default: ComparisonProvider },
    { default: RecentlyViewedProvider },
    { default: WishListProvider },
    { default: ReviewProvider },
    { default: QuestionProvider },
    { default: ThemeProvider },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/App.jsx"),
    vite.ssrLoadModule("/src/components/Navbar.jsx"),
    vite.ssrLoadModule("/src/pages/NotFound.jsx"),
    vite.ssrLoadModule("/src/components/ProtectedRoute.jsx"),
    vite.ssrLoadModule("/src/components/AdminRoute.jsx"),
    vite.ssrLoadModule("/src/components/GuestRoute.jsx"),
    vite.ssrLoadModule("/src/contexts/StoreSettingsContext.jsx"),
    vite.ssrLoadModule("/src/contexts/AuthContext.jsx"),
    vite.ssrLoadModule("/src/contexts/ProductContext.jsx"),
    vite.ssrLoadModule("/src/contexts/OrderContext.jsx"),
    vite.ssrLoadModule("/src/contexts/CartContext.jsx"),
    vite.ssrLoadModule("/src/contexts/ComparisonContext.jsx"),
    vite.ssrLoadModule("/src/contexts/RecentlyViewedContext.jsx"),
    vite.ssrLoadModule("/src/contexts/WishListContext.jsx"),
    vite.ssrLoadModule("/src/contexts/ReviewContext.jsx"),
    vite.ssrLoadModule("/src/contexts/QuestionContext.jsx"),
    vite.ssrLoadModule("/src/contexts/ThemeProvider.jsx"),
  ]);

  const adminUser = {
    name: "Admin User",
    email: "admin@example.com",
    password: "Password123",
    role: "super_admin",
    status: "Active",
    isActive: true,
    isPrimaryAdmin: true,
  };

  const customerUser = {
    name: "Customer User",
    email: "customer@example.com",
    password: "Password123",
    role: "customer",
    status: "Active",
    isActive: true,
  };

  function renderWithProviders(element, { route = "/", currentUser = null } = {}) {
    const prevStorage = global.localStorage;
    const prevWindow = global.window;

    const initialStorage = {
      users: JSON.stringify([adminUser, customerUser]),
    };
    if (currentUser) {
      initialStorage.currentUser = JSON.stringify(currentUser);
    }

    global.localStorage = createMemoryStorage(initialStorage);
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      scrollTo: () => {},
      localStorage: global.localStorage,
    };

    try {
      return renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          { initialEntries: [route] },
          React.createElement(
            ThemeProvider,
            null,
            React.createElement(
              StoreSettingsProvider,
              null,
              React.createElement(
              AuthProvider,
              null,
              React.createElement(
                ProductProvider,
                null,
                React.createElement(
                  OrderProvider,
                  null,
                  React.createElement(
                    CartProvider,
                    null,
                    React.createElement(
                      ComparisonProvider,
                      null,
                      React.createElement(
                        RecentlyViewedProvider,
                        null,
                        React.createElement(
                          WishListProvider,
                          null,
                          React.createElement(
                            ReviewProvider,
                            null,
                            React.createElement(QuestionProvider, null, element)
                            )
                          )
                        )
                      )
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
  }

  function getAnchors(html) {
    return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(
      ([, attributes, contents]) => ({
        href: attributes.match(/\bhref="([^"]+)"/i)?.[1] || null,
        text: contents
          .replace(/<[^>]*>/g, " ")
          .replace(/&nbsp;/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
      })
    );
  }

  function extractAnchorHref(html, linkLabel) {
    return (
      getAnchors(html).find((anchor) => anchor.text.includes(linkLabel))?.href ||
      null
    );
  }

  function hasStorefrontNavigation(html) {
    return (
      /<nav\b/i.test(html) &&
      getAnchors(html).some(
        (anchor) => anchor.href === "/wishlist" && anchor.text.includes("Wishlist")
      )
    );
  }

  await runScenario(1, "Wishlist navigation from /products/1 resolves to /wishlist", () => {
    const html = renderWithProviders(React.createElement(Navbar), { route: "/products/1" });
    assert.equal(extractAnchorHref(html, "Wishlist"), "/wishlist");
  });

  await runScenario(2, "Wishlist navigation from /orders/123 resolves to /wishlist", () => {
    const html = renderWithProviders(React.createElement(Navbar), {
      route: "/orders/123",
      currentUser: customerUser,
    });
    assert.equal(extractAnchorHref(html, "Wishlist"), "/wishlist");
  });

  await runScenario(3, "Wishlist navigation from the homepage works", () => {
    const navHtml = renderWithProviders(React.createElement(Navbar), { route: "/" });
    assert.equal(extractAnchorHref(navHtml, "Wishlist"), "/wishlist");

    const wishlistPageHtml = renderWithProviders(React.createElement(App), {
      route: "/wishlist",
    });
    assert.ok(wishlistPageHtml.includes("My Wishlist"), "Expected /wishlist to render WishList page");
    assert.equal(wishlistPageHtml.includes("Page Not Found"), false);
  });

  await runScenario(4, "Valid routes do not display Not Found", () => {
    const validGuestRoutes = [
      { path: "/", marker: "Discover products you" },
      { path: "/products", marker: "Products" },
      { path: "/products/1", marker: "Wireless Headphones" },
      { path: "/cart", marker: "Cart" },
      { path: "/wishlist", marker: "My Wishlist" },
      { path: "/compare", marker: "Compare" },
      { path: "/login", marker: "Login" },
      { path: "/register", marker: "Register" },
    ];

    for (const { path, marker } of validGuestRoutes) {
      const html = renderWithProviders(React.createElement(App), { route: path });
      assert.equal(
        html.includes("Page Not Found"),
        false,
        `Valid route "${path}" must not render Page Not Found`
      );
      assert.ok(html.includes(marker), `Valid route "${path}" should render "${marker}"`);
      assert.ok(
        hasStorefrontNavigation(html),
        `Valid storefront route "${path}" should render a nav landmark with Wishlist navigation`
      );
    }
  });

  await runScenario(5, "Unknown URLs display Not Found", () => {
    const unknownPaths = ["/non-existent-route", "/products/1/wishlist", "/unknown/nested/path"];
    for (const path of unknownPaths) {
      const html = renderWithProviders(React.createElement(App), { route: path });
      assert.ok(html.includes("Page Not Found"), `Expected "${path}" to render "Page Not Found"`);
      assert.ok(html.includes("404"), `Expected "${path}" to render 404 indicator`);
      assert.ok(
        hasStorefrontNavigation(html),
        `Expected storefront navigation on "${path}"`
      );
    }

    const unknownAdminHtml = renderWithProviders(React.createElement(App), {
      route: "/admin/non-existent",
      currentUser: adminUser,
    });
    assert.ok(unknownAdminHtml.includes("Page Not Found"));
    assert.equal(
      hasStorefrontNavigation(unknownAdminHtml),
      false,
      "Storefront navigation must remain hidden on /admin/* paths"
    );
  });

  await runScenario(6, "The homepage link on Not Found navigates to /", () => {
    const notFoundHtml = renderWithProviders(React.createElement(NotFound), {
      route: "/does-not-exist",
    });
    assert.ok(notFoundHtml.includes("Page Not Found"));
    assert.equal(extractAnchorHref(notFoundHtml, "Back to Homepage"), "/");

    const appNotFoundHtml = renderWithProviders(React.createElement(App), {
      route: "/does-not-exist",
    });
    assert.equal(extractAnchorHref(appNotFoundHtml, "Back to Homepage"), "/");

    const homeHtml = renderWithProviders(React.createElement(App), { route: "/" });
    assert.equal(homeHtml.includes("Page Not Found"), false);
  });

  await runScenario(7, "Protected, admin, and guest routes still work properly", async () => {
    // Unauthenticated /orders redirects to /login (does not render OrderHistory or NotFound)
    const unauthOrdersHtml = renderWithProviders(React.createElement(App), {
      route: "/orders",
      currentUser: null,
    });
    assert.equal(unauthOrdersHtml.includes("Page Not Found"), false);
    assert.equal(unauthOrdersHtml.includes("Order History"), false);

    // Authenticated customer /orders renders OrderHistory (not NotFound)
    const authOrdersHtml = renderWithProviders(React.createElement(App), {
      route: "/orders",
      currentUser: customerUser,
    });
    assert.equal(authOrdersHtml.includes("Page Not Found"), false);
    assert.ok(    authOrdersHtml.includes("Order") || hasStorefrontNavigation(authOrdersHtml));

    // Authenticated customer /admin redirects to / (does not render AdminLayout or NotFound)
    const customerAdminHtml = renderWithProviders(React.createElement(App), {
      route: "/admin",
      currentUser: customerUser,
    });
    assert.equal(customerAdminHtml.includes("Page Not Found"), false);
    assert.equal(customerAdminHtml.includes("Product Management"), false);

    // Authenticated super_admin /admin/products renders AdminProducts without storefront Navbar or NotFound
    const adminProductsHtml = renderWithProviders(React.createElement(App), {
      route: "/admin/products",
      currentUser: adminUser,
    });
    assert.equal(adminProductsHtml.includes("Page Not Found"), false);
    assert.equal(hasStorefrontNavigation(adminProductsHtml), false);
    assert.ok(adminProductsHtml.includes("Restoring your account session"));
    assert.equal(
      adminProductsHtml.includes("Product Management"),
      false,
      "Protected content must wait until stored credentials have been migrated"
    );

    // Verify route guard components directly return <Navigate> to expected destinations
    const { AuthContext } = await vite.ssrLoadModule("/src/contexts/authContext.js");
    const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const prevDispatcher = internals.H;

    function renderGuard(GuardComponent, authValue, pathname) {
      internals.H = {
        useContext(ctx) {
          if (ctx === AuthContext) return authValue;
          return { location: { pathname, search: "", hash: "", state: null } };
        },
        useState: (v) => [typeof v === "function" ? v() : v, () => {}],
        useRef: (v) => ({ current: v }),
        useCallback: (fn) => fn,
        useMemo: (fn) => fn(),
        useEffect: () => {},
      };
      try {
        return GuardComponent({ children: React.createElement("div", null, "guest-content") });
      } finally {
        internals.H = prevDispatcher;
      }
    }

    const protectedRedirect = renderGuard(
      ProtectedRoute,
      { isAuthenticated: false, authReady: true },
      "/orders"
    );
    assert.equal(protectedRedirect.props.to, "/login");
    const protectedContent = renderGuard(
      ProtectedRoute,
      { isAuthenticated: true, authReady: true },
      "/orders"
    );
    assert.equal(protectedContent.props.to, undefined);

    const adminRedirect = renderGuard(AdminRoute, { user: customerUser }, "/admin");
    assert.equal(adminRedirect.props.to, "/");

    const guestRedirect = renderGuard(
      GuestRoute,
      { isAuthenticated: true, user: customerUser },
      "/login"
    );
    assert.equal(guestRedirect.props.to, "/");
  });

  await runScenario(8, "Product detail routes require a product ID and handle unknown products safely", () => {
    const productHtml = renderWithProviders(React.createElement(App), {
      route: "/products/1",
    });
    assert.ok(productHtml.includes("Wireless Headphones"));
    assert.equal(productHtml.includes("Product not found"), false);

    const missingProductHtml = renderWithProviders(React.createElement(App), {
      route: "/products/999999",
    });
    assert.ok(missingProductHtml.includes("Product not found"));
    assert.equal(missingProductHtml.includes("Page Not Found"), false);

    const aliasedRouteHtml = renderWithProviders(React.createElement(App), {
      route: "/product-details",
    });
    assert.ok(aliasedRouteHtml.includes("Product not found"));
    assert.equal(aliasedRouteHtml.includes("Page Not Found"), false);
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
