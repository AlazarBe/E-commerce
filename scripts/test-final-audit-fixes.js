/* global global, process */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  ADMIN_NAV_ITEMS,
  hasPermission,
  PERMISSIONS,
  ROLES,
} from "../src/utils/rolePermissions.js";
import { canUpdateStaffUser } from "../src/utils/userManagementUtils.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptsDir, "..");

function createMockStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem: (key) =>
      Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null,
    setItem: (key, value) => {
      store[key] = String(value);
    },
    removeItem: (key) => {
      delete store[key];
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
    snapshot: () => ({ ...store }),
  };
}

function createMemoryDocument() {
  return {
    documentElement: { dataset: {} },
    body: {},
    querySelectorAll: () => [],
  };
}

function createMemoryWindow() {
  const listeners = new Map();
  return {
    addEventListener: (type, cb) => {
      const set = listeners.get(type) || new Set();
      set.add(cb);
      listeners.set(type, set);
    },
    removeEventListener: (type, cb) => {
      listeners.get(type)?.delete(cb);
    },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  };
}

const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 25));

async function runTests() {
  const originalWindow = global.window;
  const originalDocument = global.document;
  const originalLocalStorage = global.localStorage;

  const storage = createMockStorage({
    users: JSON.stringify([
      {
        id: "cust-1",
        name: "Existing Customer",
        email: "customer@example.com",
        role: ROLES.CUSTOMER,
        status: "Active",
        isActive: true,
      },
    ]),
  });

  global.window = createMemoryWindow();
  global.document = createMemoryDocument();
  global.localStorage = storage;

  const vite = await createServer({
    root: projectRoot,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { renderToStaticMarkup } = await import(
      require.resolve("react-dom/server")
    );
    const { default: AuthProvider } = await vite.ssrLoadModule(
      "/src/contexts/AuthContext.jsx"
    );
    const { AuthContext } = await vite.ssrLoadModule(
      "/src/contexts/authContext.js"
    );

    // Verify SPA rewrite configs
    const vercelConfig = JSON.parse(
      await fs.readFile(path.join(projectRoot, "vercel.json"), "utf8")
    );
    assert.ok(
      Array.isArray(vercelConfig.rewrites) &&
        vercelConfig.rewrites.some(
          (r) => r.source === "/(.*)" && r.destination === "/index.html"
        ),
      "vercel.json must rewrite all routes to /index.html"
    );

    const netlifyRedirects = await fs.readFile(
      path.join(projectRoot, "public/_redirects"),
      "utf8"
    );
    assert.ok(
      netlifyRedirects.includes("/* /index.html 200"),
      "public/_redirects must contain Netlify SPA fallback rule"
    );
    console.log("✅ Scenario 1: Vercel & Netlify SPA rewrite configs verified");

    // Verify AdminSettings #storeName fix
    const adminSettingsSource = await fs.readFile(
      path.join(projectRoot, "src/admin/AdminSettings.jsx"),
      "utf8"
    );
    assert.ok(
      !adminSettingsSource.includes(
        'className="h-[18px] w-[18px] cursor-pointer accent-blue-600"\n                id="storeName"'
      ),
      "AdminSettings #storeName must not use 18px checkbox classes"
    );
    console.log("✅ Scenario 2: AdminSettings #storeName sizing fix verified");

    // Verify Reviews permission & nav item
    assert.equal(
      hasPermission({ role: ROLES.SUPER_ADMIN, isActive: true }, PERMISSIONS.MANAGE_REVIEWS),
      true
    );
    assert.equal(
      hasPermission({ role: ROLES.MANAGER, isActive: true }, PERMISSIONS.MANAGE_REVIEWS),
      true
    );
    assert.equal(
      hasPermission({ role: ROLES.INVENTORY_STAFF, isActive: true }, PERMISSIONS.MANAGE_REVIEWS),
      false
    );
    assert.ok(
      ADMIN_NAV_ITEMS.some(
        (item) =>
          item.to === "/admin/reviews" &&
          item.permission === PERMISSIONS.MANAGE_REVIEWS
      ),
      "ADMIN_NAV_ITEMS must include /admin/reviews"
    );
    console.log("✅ Scenario 3: Admin Reviews permission & navigation verified");

    // Verify Super Admin edit guard aligns with AdminUsers
    const superAdmin = {
      id: "sa-1",
      name: "Primary",
      email: "admin@example.com",
      role: ROLES.SUPER_ADMIN,
      isPrimaryAdmin: true,
      isActive: true,
    };
    assert.equal(
      canUpdateStaffUser(superAdmin, superAdmin, [superAdmin]).allowed,
      false
    );
    console.log("✅ Scenario 4: Super Admin edit guard verified");

    // Verify OrderContext.cancelOrder enforces PERMISSIONS.MANAGE_ORDERS
    const orderContextSource = await fs.readFile(
      path.join(projectRoot, "src/contexts/OrderContext.jsx"),
      "utf8"
    );
    assert.ok(
      orderContextSource.includes("!hasPermission(user, PERMISSIONS.MANAGE_ORDERS)"),
      "OrderContext.cancelOrder must enforce PERMISSIONS.MANAGE_ORDERS"
    );
    console.log("✅ Scenario 5: OrderContext.cancelOrder permission check verified");

    // Verify AuthProvider loads cleanly and exposes AuthContext
    let capturedAuth = null;
    function Probe() {
      capturedAuth = React.useContext(AuthContext);
      return null;
    }
    renderToStaticMarkup(
      React.createElement(AuthProvider, null, React.createElement(Probe))
    );
    await flushMicrotasks();
    assert.ok(capturedAuth, "AuthContext must be provided");
    assert.equal(typeof capturedAuth.initializeFirstAdmin, "function");
    assert.equal(typeof capturedAuth.needsAdminSetup, "boolean");
    console.log("✅ Scenario 6: AuthProvider exports first-run admin bootstrap API");
  } finally {
    await vite.close();
    global.window = originalWindow;
    global.document = originalDocument;
    global.localStorage = originalLocalStorage;
  }
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exitCode = 1;
});
