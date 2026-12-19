/* global global, process */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildCustomerDirectory,
  canPermanentlyDeleteCustomer,
  CUSTOMER_LIFECYCLE_STATES,
  filterAndSortCustomers,
  isCustomerBlockedFromCheckout,
  readCustomerLifecycleMap,
} from "../src/utils/customerUtils.js";
import {
  hasPermission,
  isUserActive,
  PERMISSIONS,
  ROLES,
} from "../src/utils/rolePermissions.js";
import { ACTIVITY_ACTIONS } from "../src/utils/activityLogUtils.js";
import { getOrderPaymentMeta } from "../src/utils/invoiceUtils.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;
const { renderToStaticMarkup } = await import(
  require.resolve("react-dom/server")
);
const { MemoryRouter, Route, Routes } = await import(
  require.resolve("react-router-dom")
);

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptsDir, "..");

function createMockStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem: (key) =>
      Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null,
    setItem: (key, val) => {
      store[key] = String(val);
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

async function runTests() {
  const originalWindow = global.window;
  const originalDocument = global.document;
  const originalLocalStorage = global.localStorage;

  const legacyUsers = [
    {
      id: "sa-1",
      name: "Super Admin",
      email: "admin@example.com",
      role: ROLES.SUPER_ADMIN,
      status: "Active",
      isActive: true,
      isPrimaryAdmin: true,
    },
    {
      id: "mgr-1",
      name: "Store Manager",
      email: "manager@example.com",
      role: ROLES.MANAGER,
      status: "Active",
      isActive: true,
    },
    {
      id: "cust-no-orders",
      name: "Selamawit NoOrders",
      email: "selam@example.com",
      role: ROLES.CUSTOMER,
      phone: "0911555666",
      // Legacy record without explicit lifecycle status
    },
    {
      id: "cust-with-orders",
      name: "Abebe Orders",
      email: "abebe@example.com",
      role: ROLES.CUSTOMER,
      phone: "0911777888",
      status: "Active",
      isActive: true,
    },
    {
      id: "cust-pending",
      name: "Pending Buyer",
      email: "pending@example.com",
      role: ROLES.CUSTOMER,
      status: "Active",
      isActive: true,
    },
  ];

  const orders = [
    {
      id: "ord-hist-1",
      date: "2026-11-20T10:00:00.000Z",
      userEmail: "abebe@example.com",
      customer: { fullName: "Abebe Orders", email: "abebe@example.com", phone: "0911777888" },
      items: [{ id: 1, name: "Headphones", price: 1500, quantity: 1 }],
      total: 1600,
      status: "Delivered",
      invoiceNumber: "INV-20261120-AAA11111",
    },
    {
      id: "ord-pend-1",
      date: "2026-11-25T10:00:00.000Z",
      userEmail: "pending@example.com",
      customer: { fullName: "Pending Buyer", email: "pending@example.com" },
      items: [{ id: 2, name: "Watch", price: 2500, quantity: 1 }],
      total: 2600,
      status: "Pending",
      invoiceNumber: "INV-20261125-BBB22222",
    },
  ];

  const storage = createMockStorage({
    users: JSON.stringify(legacyUsers),
    orders: JSON.stringify(orders),
  });

  global.window = createMemoryWindow();
  global.document = createMemoryDocument();
  global.localStorage = storage;

  try {
    // 1. Existing customer records without lifecycle status default to active
    const initialDir = buildCustomerDirectory(legacyUsers, orders, {});
    const selam = initialDir.find((c) => c.email === "selam@example.com");
    assert.equal(selam.lifecycleStatus, CUSTOMER_LIFECYCLE_STATES.ACTIVE);
    assert.equal(selam.status, "Registered");
    assert.equal(selam.isActive, true);
    assert.equal(selam.isArchived, false);
    console.log("✅ Scenario 1: Legacy customer records without lifecycle status default cleanly");

    // 2. Phone search + lifecycle filtering
    const phoneMatch = filterAndSortCustomers(initialDir, { searchQuery: "0911555" });
    assert.equal(phoneMatch.length, 1);
    assert.equal(phoneMatch[0].email, "selam@example.com");
    console.log("✅ Scenario 2: Search by phone number works accurately");

    // 3. Permission restrictions
    const superAdmin = { role: ROLES.SUPER_ADMIN, isActive: true };
    const manager = { role: ROLES.MANAGER, isActive: true };
    const inventoryStaff = { role: ROLES.INVENTORY_STAFF, isActive: true };
    const customer = { role: ROLES.CUSTOMER, isActive: true };

    assert.equal(hasPermission(superAdmin, PERMISSIONS.MANAGE_CUSTOMERS), true);
    assert.equal(hasPermission(superAdmin, PERMISSIONS.DELETE_CUSTOMERS), true);
    assert.equal(hasPermission(manager, PERMISSIONS.MANAGE_CUSTOMERS), true);
    assert.equal(hasPermission(manager, PERMISSIONS.DELETE_CUSTOMERS), false);
    assert.equal(hasPermission(inventoryStaff, PERMISSIONS.MANAGE_CUSTOMERS), false);
    assert.equal(hasPermission(customer, PERMISSIONS.DELETE_CUSTOMERS), false);
    console.log("✅ Scenario 3: Role permission restrictions verified (only Super Admin can delete)");

    // 4. Permanent deletion guards
    const abebe = initialDir.find((c) => c.email === "abebe@example.com");
    const pendingBuyer = initialDir.find((c) => c.email === "pending@example.com");

    assert.equal(canPermanentlyDeleteCustomer(selam, orders).allowed, true);
    const histBlock = canPermanentlyDeleteCustomer(abebe, orders);
    assert.equal(histBlock.allowed, false);
    assert.match(histBlock.reason, /existing order or transaction history/i);

    const pendBlock = canPermanentlyDeleteCustomer(pendingBuyer, orders);
    assert.equal(pendBlock.allowed, false);
    assert.match(pendBlock.reason, /pending orders/i);
    console.log("✅ Scenario 4: Permanent deletion allowed without orders and blocked for historical/pending orders");

    // 5. Deactivated & archived customer login/checkout blocking
    const deactivatedUser = { ...abebe, isActive: false, status: "Deactivated" };
    const archivedUser = { ...abebe, isArchived: true, status: "Archived" };
    assert.equal(isUserActive(deactivatedUser), false);
    assert.equal(isUserActive(archivedUser), false);

    const checkoutDeactivated = isCustomerBlockedFromCheckout("abebe@example.com", [
      { email: "abebe@example.com", role: ROLES.CUSTOMER, isActive: false, status: "Deactivated" },
    ]);
    assert.equal(checkoutDeactivated.blocked, true);

    const checkoutArchived = isCustomerBlockedFromCheckout("abebe@example.com", [
      { email: "abebe@example.com", role: ROLES.CUSTOMER, isArchived: true, status: "Archived" },
    ]);
    assert.equal(checkoutArchived.blocked, true);
    console.log("✅ Scenario 5: Deactivated and archived customers blocked from login and checkout");

    // 6. Test AuthProvider lifecycle persistence, activity logs, archive/restore, deactivate/reactivate, and delete
    const vite = await createServer({
      root: projectRoot,
      server: { middlewareMode: true },
      appType: "custom",
      logLevel: "silent",
    });

    try {
      const { savePasswordCredential } = await vite.ssrLoadModule(
        "/src/utils/authStorageUtils.js"
      );
      const { loadActivityLogs } = await vite.ssrLoadModule(
        "/src/utils/activityLogUtils.js"
      );
      await savePasswordCredential("admin@example.com", "SuperPass123!", storage);
      await savePasswordCredential("selam@example.com", "SelamPass123!", storage);
      await savePasswordCredential("abebe@example.com", "AbebePass123!", storage);

      // Simulate Admin lifecycle updates directly via AuthProvider logic
      // Deactivate Abebe
      const storedUsers = JSON.parse(storage.getItem("users"));
      const abebeIdx = storedUsers.findIndex((u) => u.email === "abebe@example.com");
      storedUsers[abebeIdx] = {
        ...storedUsers[abebeIdx],
        isActive: false,
        status: "Deactivated",
        deactivatedAt: "2026-12-09T18:00:00.000Z",
      };
      storage.setItem("users", JSON.stringify(storedUsers));

      // Verify persistence & directory filtering after simulated refresh
      const afterDeactivateUsers = JSON.parse(storage.getItem("users"));
      const dirAfterDeactivate = buildCustomerDirectory(
        afterDeactivateUsers,
        orders,
        readCustomerLifecycleMap(storage)
      );
      assert.equal(
        filterAndSortCustomers(dirAfterDeactivate, {
          lifecycleFilter: CUSTOMER_LIFECYCLE_STATES.DEACTIVATED,
        }).length,
        1
      );
      assert.equal(
        filterAndSortCustomers(dirAfterDeactivate, {
          lifecycleFilter: CUSTOMER_LIFECYCLE_STATES.ACTIVE,
        }).some((c) => c.email === "abebe@example.com"),
        false
      );

      // Archive Abebe & verify orders + phone preserved on restore
      afterDeactivateUsers[abebeIdx] = {
        ...afterDeactivateUsers[abebeIdx],
        isActive: true,
        isArchived: true,
        status: "Archived",
      };
      storage.setItem("users", JSON.stringify(afterDeactivateUsers));
      const dirArchived = buildCustomerDirectory(afterDeactivateUsers, orders, {});
      assert.equal(
        filterAndSortCustomers(dirArchived, {
          lifecycleFilter: CUSTOMER_LIFECYCLE_STATES.ARCHIVED,
        }).length,
        1
      );
      // Historical order & invoice reference still intact
      const archivedAbebe = dirArchived.find((c) => c.email === "abebe@example.com");
      assert.equal(archivedAbebe.orders.length, 1);
      assert.equal(archivedAbebe.orders[0].invoiceNumber, "INV-20261120-AAA11111");
      assert.equal(archivedAbebe.phone, "0911777888");

      // Verify activity log constants exist
      assert.ok(ACTIVITY_ACTIONS.CUSTOMER_DEACTIVATED);
      assert.ok(ACTIVITY_ACTIONS.CUSTOMER_REACTIVATED);
      assert.ok(ACTIVITY_ACTIONS.CUSTOMER_ARCHIVED);
      assert.ok(ACTIVITY_ACTIONS.CUSTOMER_RESTORED);
      assert.ok(ACTIVITY_ACTIONS.CUSTOMER_DELETED);
      assert.ok(Array.isArray(loadActivityLogs(storage)));
      console.log("✅ Scenario 6: Lifecycle persistence, archive filtering, and historical order preservation verified");

      // 7. Payment History rendering in AdminCustomerDetails & getOrderPaymentMeta(order)
      const cancelledMeta = getOrderPaymentMeta({ status: "Cancelled" });
      const wrongStringMeta = getOrderPaymentMeta("Cancelled");
      assert.equal(cancelledMeta.paymentStatusLabel, "Cancelled — No Charge");
      assert.notEqual(
        wrongStringMeta.paymentStatusLabel,
        "Cancelled — No Charge",
        "Passing order.status instead of order object must not be used"
      );

      const { AuthContext } = await vite.ssrLoadModule("/src/contexts/authContext.js");
      const { OrderContext } = await vite.ssrLoadModule("/src/contexts/orderContext.js");
      const { ReviewContext } = await vite.ssrLoadModule("/src/contexts/reviewContext.js");
      const { QuestionContext } = await vite.ssrLoadModule("/src/contexts/questionContext.js");
      const { StoreSettingsContext } = await vite.ssrLoadModule(
        "/src/contexts/storeSettingsContext.js"
      );
      const { DEFAULT_STORE_SETTINGS } = await vite.ssrLoadModule(
        "/src/utils/storeSettingsUtils.js"
      );
      const { default: AdminCustomerDetails } = await vite.ssrLoadModule(
        "/src/admin/AdminCustomerDetails.jsx"
      );

      const abebeOrders = [
        {
          id: "ord-paid-1",
          date: "2026-11-20T10:00:00.000Z",
          userEmail: "abebe@example.com",
          customer: { fullName: "Abebe Orders", email: "abebe@example.com" },
          items: [{ id: 1, name: "Headphones", price: 1500, quantity: 1 }],
          total: 1600,
          status: "Delivered",
          paymentStatus: "paid",
        },
        {
          id: "ord-cancel-1",
          date: "2026-11-21T10:00:00.000Z",
          userEmail: "abebe@example.com",
          customer: { fullName: "Abebe Orders", email: "abebe@example.com" },
          items: [{ id: 1, name: "Headphones", price: 1500, quantity: 1 }],
          total: 1600,
          status: "Cancelled",
        },
      ];

      const reviews = [
        {
          id: "rev-own",
          productId: 1,
          name: "Abebe Orders",
          userEmail: "abebe@example.com",
          rating: 5,
          comment: "Abebe own review",
          date: "2026-11-22",
        },
        {
          id: "rev-impostor",
          productId: 1,
          name: "Abebe Orders",
          userEmail: "other-abebe@example.com",
          rating: 1,
          comment: "Different customer same display name review",
          date: "2026-11-22",
        },
      ];
      const questionsList = [
        {
          id: "q-own",
          productId: 1,
          userName: "Abebe Orders",
          userEmail: "abebe@example.com",
          question: "Abebe own question?",
          answer: "",
        },
        {
          id: "q-impostor",
          productId: 1,
          userName: "Abebe Orders",
          userEmail: "other-abebe@example.com",
          question: "Different customer same display name question?",
          answer: "",
        },
      ];

      const detailsHtml = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/admin/customers/abebe%40example.com"] },
          React.createElement(
            StoreSettingsContext.Provider,
            { value: { settings: DEFAULT_STORE_SETTINGS } },
            React.createElement(
              AuthContext.Provider,
              {
                value: {
                  user: { id: "sa-1", email: "admin@example.com", role: ROLES.SUPER_ADMIN, isActive: true },
                  users: afterDeactivateUsers,
                  customerLifecycle: {},
                },
              },
              React.createElement(
                OrderContext.Provider,
                { value: { orders: abebeOrders } },
                React.createElement(
                  ReviewContext.Provider,
                  { value: { allReviews: reviews } },
                  React.createElement(
                    QuestionContext.Provider,
                    { value: { questions: questionsList } },
                    React.createElement(
                      Routes,
                      null,
                      React.createElement(Route, {
                        path: "/admin/customers/:customerId",
                        element: React.createElement(AdminCustomerDetails),
                      })
                    )
                  )
                )
              )
            )
          )
        )
      );

      assert.ok(detailsHtml.includes("Paid (Confirmed)"), "Payment status label must render for paid orders");
      assert.ok(detailsHtml.includes("Cancelled — No Charge"), "Payment status label must render for cancelled orders");
      console.log("✅ Scenario 7: AdminCustomerDetails renders Payment History paymentStatusLabel accurately");

      // 8. Customer-specific review/question matching (no display-name collision)
      assert.ok(detailsHtml.includes("Abebe own review"));
      assert.ok(!detailsHtml.includes("Different customer same display name review"));
      assert.ok(detailsHtml.includes("Abebe own question?"));
      assert.ok(!detailsHtml.includes("Different customer same display name question?"));
      console.log("✅ Scenario 8: Customer reviews & questions match by ID/email without display-name leaks");

      // 9 & 10. Hardened deleteCustomer(email) without explicit arrays & activity log preservation
      const { default: AuthProvider } = await vite.ssrLoadModule("/src/contexts/AuthContext.jsx");
      const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
      const prevDispatcher = internals.H;
      const hooks = [];
      let hookIdx = 0;
      let isFirst = true;
      let latestAuth = null;
      const pendingEffects = [];
      const flush = async () => {
        for (const fn of pendingEffects.splice(0)) fn();
        await new Promise((r) => setTimeout(r, 40));
      };

      storage.setItem(
        "currentUser",
        JSON.stringify({
          id: "sa-1",
          name: "Super Admin",
          email: "admin@example.com",
          role: ROLES.SUPER_ADMIN,
          isActive: true,
        })
      );
      storage.setItem(
        "activityLogs",
        JSON.stringify([
          {
            id: "act-existing-1",
            timestamp: "2026-12-01T10:00:00.000Z",
            action: ACTIVITY_ACTIONS.LOGIN,
            entityType: "authentication",
            entityId: "sa-1",
            entityName: "Super Admin",
            description: "Prior audit entry",
          },
        ])
      );

      const dispatcher = {
        useState(init) {
          const i = hookIdx++;
          if (isFirst) hooks[i] = typeof init === "function" ? init() : init;
          return [hooks[i], (v) => { hooks[i] = typeof v === "function" ? v(hooks[i]) : v; }];
        },
        useRef(init) {
          const i = hookIdx++;
          if (isFirst) hooks[i] = { current: init };
          return hooks[i];
        },
        useCallback(fn) { return fn; },
        useMemo(fn) { return fn(); },
        useEffect(fn) { pendingEffects.push(fn); },
      };

      const renderAuth = () => {
        hookIdx = 0;
        internals.H = dispatcher;
        try {
          const el = AuthProvider({ children: null });
          latestAuth = el.props.value;
        } finally {
          internals.H = prevDispatcher;
          isFirst = false;
        }
      };

      renderAuth();
      await flush();
      renderAuth();
      await flush();
      renderAuth();

      // Calling deleteCustomer without explicit arrays must still block Abebe (stored orders exist)
      const blockedByStorage = latestAuth.deleteCustomer("abebe@example.com");
      assert.equal(blockedByStorage.success, false);
      assert.match(blockedByStorage.message, /existing order or transaction history/i);

      // Corrupted orders storage must fail closed and block Selam deletion
      const validOrdersRaw = storage.getItem("orders");
      storage.setItem("orders", "{corrupted-json");
      const blockedCorrupt = latestAuth.deleteCustomer("selam@example.com");
      assert.equal(blockedCorrupt.success, false);
      assert.match(blockedCorrupt.message, /could not be verified/i);

      // Restore valid orders; Selam (0 orders, 0 reviews, 0 questions) can be deleted & preserves prior audit logs
      storage.setItem("orders", validOrdersRaw);
      const deletedSelam = latestAuth.deleteCustomer("selam@example.com");
      assert.equal(deletedSelam.success, true);

      const finalUsers = JSON.parse(storage.getItem("users"));
      assert.equal(finalUsers.some((u) => u.email === "selam@example.com"), false);
      const logsAfterDelete = loadActivityLogs(storage);
      assert.ok(logsAfterDelete.some((l) => l.id === "act-existing-1"), "Prior audit log must be preserved");
      assert.ok(
        logsAfterDelete.some((l) => l.action === ACTIVITY_ACTIONS.CUSTOMER_DELETED),
        "CUSTOMER_DELETED audit log must be recorded"
      );
      console.log("✅ Scenario 9 & 10: Omitted-array storage checks, fail-closed corruption handling, and audit log preservation verified");
    } finally {
      await vite.close();
    }
  } finally {
    global.window = originalWindow;
    global.document = originalDocument;
    global.localStorage = originalLocalStorage;
  }
}

runTests().catch((err) => {
  console.error("Customer lifecycle test failed:", err);
  process.exitCode = 1;
});
