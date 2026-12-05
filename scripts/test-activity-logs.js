/* global process */
/**
 * Verification tests for Admin Activity Logs (Audit Trail) system & permissions.
 */

import assert from "node:assert/strict";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  ACTIVITY_LOG_STORAGE_KEY,
  filterActivityLogs,
  getActionLabel,
  getActivityFilterOptions,
  loadActivityLogs,
  logActivity,
  saveActivityLogs,
  sanitizeMetadata,
} from "../src/utils/activityLogUtils.js";
import {
  canUserAccessPath,
  getPermittedNavItems,
  getPostLoginRedirect,
  hasPermission,
  PERMISSIONS,
  ROLES,
} from "../src/utils/rolePermissions.js";

const results = [];

function runScenario(num, name, fn) {
  try {
    fn();
    results.push({ num, name, passed: true });
    console.log(`✅ Scenario ${num}: ${name} - PASSED`);
  } catch (err) {
    results.push({ num, name, passed: false, error: err.message });
    console.error(`❌ Scenario ${num}: ${name} - FAILED:`, err.message);
  }
}

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => {
      map.set(key, String(val));
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

const superAdmin = {
  id: "u_admin",
  name: "Primary Admin",
  email: "admin@example.com",
  role: ROLES.SUPER_ADMIN,
  isActive: true,
};

const manager = {
  id: "u_mgr",
  name: "Meron Manager",
  email: "manager@example.com",
  role: ROLES.MANAGER,
  isActive: true,
};

const inventoryStaff = {
  id: "u_inv",
  name: "Dawit Inventory",
  email: "inventory@example.com",
  role: ROLES.INVENTORY_STAFF,
  isActive: true,
};

const customerUser = {
  id: "u_cust",
  name: "Alice Customer",
  email: "alice@example.com",
  role: ROLES.CUSTOMER,
  isActive: true,
};

runScenario(1, "Activity record creation, unique IDs, ISO timestamps, and persistence", () => {
  const storage = createMemoryStorage();

  const res1 = logActivity(
    {
      actor: superAdmin,
      action: ACTIVITY_ACTIONS.PRODUCT_CREATED,
      entityType: ACTIVITY_ENTITY_TYPES.PRODUCT,
      entityId: 101,
      entityName: "Wireless Mouse",
      description: 'Created product "Wireless Mouse" (Electronics, 1200 Birr, 15 units)',
      metadata: { category: "Electronics", price: 1200, stock: 15 },
      timestamp: "2026-11-20T10:00:00.000Z",
    },
    { storage }
  );

  const res2 = logActivity(
    {
      actor: inventoryStaff,
      action: ACTIVITY_ACTIONS.STOCK_INCREASED,
      entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
      entityId: 101,
      entityName: "Wireless Mouse",
      description: 'Increased stock for "Wireless Mouse" by +5 (15 -> 20)',
      metadata: { previousStock: 15, quantityAdded: 5, newStock: 20 },
      timestamp: "2026-11-21T14:30:00.000Z",
    },
    { storage }
  );

  assert.equal(res1.success, true);
  assert.equal(res2.success, true);
  assert.notEqual(res1.record.id, res2.record.id);
  assert.match(res1.record.timestamp, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.equal(res2.record.actorRole, ROLES.INVENTORY_STAFF);
  assert.equal(res2.record.actorRoleLabel, "Inventory Staff");

  const persisted = loadActivityLogs(storage);
  assert.equal(persisted.length, 2);
  // Sorted newest first
  assert.equal(persisted[0].id, res2.record.id);
  assert.equal(persisted[1].id, res1.record.id);

  // Stored directly under `activityLogs` key
  const rawJson = storage.getItem(ACTIVITY_LOG_STORAGE_KEY);
  assert.ok(rawJson);
  assert.equal(JSON.parse(rawJson).length, 2);
});

runScenario(2, "Missing actor falls back safely and logging failures never break operations", () => {
  const storageWithUser = createMemoryStorage({
    currentUser: JSON.stringify({
      id: "u_mgr",
      name: "Meron Manager",
      email: "manager@example.com",
      role: ROLES.MANAGER,
    }),
  });

  // Resolves currentUser from storage when actor is omitted
  const autoActorRes = logActivity(
    {
      action: ACTIVITY_ACTIONS.ORDER_STATUS_CHANGED,
      entityType: ACTIVITY_ENTITY_TYPES.ORDER,
      entityId: "ord_123",
      entityName: "INV-2026-0001",
      description: "Changed order INV-2026-0001 status from Pending to Shipped",
      metadata: { previousStatus: "Pending", newStatus: "Shipped" },
    },
    { storage: storageWithUser }
  );
  assert.equal(autoActorRes.success, true);
  assert.equal(autoActorRes.record.actorName, "Meron Manager");
  assert.equal(autoActorRes.record.actorRole, ROLES.MANAGER);

  // Falls back to System / Unknown when neither actor nor session exists
  const emptyStorage = createMemoryStorage();
  const fallbackRes = logActivity(
    {
      action: ACTIVITY_ACTIONS.SETTINGS_RESET,
      entityType: ACTIVITY_ENTITY_TYPES.SETTINGS,
      description: "Reset store settings to defaults",
    },
    { storage: emptyStorage }
  );
  assert.equal(fallbackRes.success, true);
  assert.equal(fallbackRes.record.actorName, "System / Unknown");
  assert.equal(fallbackRes.record.actorRole, "system");

  // Rejects malformed records cleanly
  const badRes = logActivity({ action: "", entityType: "bad", description: "" }, { storage: emptyStorage });
  assert.equal(badRes.success, false);

  // Never throws even if storage throws
  const brokenStorage = {
    getItem: () => {
      throw new Error("Quota / read error");
    },
    setItem: () => {
      throw new Error("Quota / write error");
    },
  };
  const safeFail = logActivity(
    {
      actor: superAdmin,
      action: ACTIVITY_ACTIONS.LOGIN,
      entityType: ACTIVITY_ENTITY_TYPES.AUTHENTICATION,
      description: "Signed in",
    },
    { storage: brokenStorage }
  );
  assert.equal(safeFail.success, false);
});

runScenario(3, "Sensitive data exclusion prevents passwords, tokens, and full customer blobs", () => {
  const storage = createMemoryStorage();
  const dirtyMeta = sanitizeMetadata({
    staffEmail: "new@example.com",
    password: "SuperSecretPassword123",
    passwordHash: "abc123",
    passwordSalt: "legacy-password-salt",
    hash: "derived-password-hash",
    salt: "credential-salt",
    token: "jwt-secret-token",
    accessToken: "bearer-xyz",
    authSecret: "shhh",
    customer: { email: "alice@example.com", phone: "0911000000", address: "Private" },
    storeLogo: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA",
    nested: {
      secret: "hidden",
      changedFields: ["name", "role"],
    },
  });

  assert.equal("password" in dirtyMeta, false);
  assert.equal("passwordHash" in dirtyMeta, false);
  assert.equal("passwordSalt" in dirtyMeta, false);
  assert.equal("hash" in dirtyMeta, false);
  assert.equal("salt" in dirtyMeta, false);
  assert.equal("token" in dirtyMeta, false);
  assert.equal("accessToken" in dirtyMeta, false);
  assert.equal("authSecret" in dirtyMeta, false);
  assert.equal("customer" in dirtyMeta, false);
  assert.equal("secret" in dirtyMeta.nested, false);
  assert.equal(dirtyMeta.storeLogo, "[uploaded image data]");
  assert.deepEqual(dirtyMeta.nested.changedFields, ["name", "role"]);

  const res = logActivity(
    {
      actor: { ...superAdmin, password: "ExposedPasswordShouldNotPersist" },
      action: ACTIVITY_ACTIONS.STAFF_CREATED,
      entityType: ACTIVITY_ENTITY_TYPES.STAFF,
      entityId: "staff_9",
      entityName: "New Staff",
      description: "Created staff account for New Staff",
      metadata: {
        staffEmail: "new@example.com",
        password: "AnotherExposedPassword",
      },
    },
    { storage }
  );

  const storedText = storage.getItem(ACTIVITY_LOG_STORAGE_KEY);
  assert.equal(storedText.includes("ExposedPasswordShouldNotPersist"), false);
  assert.equal(storedText.includes("AnotherExposedPassword"), false);
  assert.equal("password" in (res.record.metadata || {}), false);
});

runScenario(4, "Duplicate suppression guards exact same immediate call while keeping distinct sequential logs", () => {
  const storage = createMemoryStorage();
  const ts = new Date().toISOString();

  const first = logActivity(
    {
      actor: superAdmin,
      action: ACTIVITY_ACTIONS.INVENTORY_ADJUSTED,
      entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
      entityId: 42,
      entityName: "Desk Lamp",
      description: 'Adjusted stock for "Desk Lamp" by -2 (10 -> 8)',
      metadata: { previousStock: 10, newStock: 8 },
      timestamp: ts,
    },
    { storage }
  );

  const accidentalRepeat = logActivity(
    {
      actor: superAdmin,
      action: ACTIVITY_ACTIONS.INVENTORY_ADJUSTED,
      entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
      entityId: 42,
      entityName: "Desk Lamp",
      description: 'Adjusted stock for "Desk Lamp" by -2 (10 -> 8)',
      metadata: { previousStock: 10, newStock: 8 },
      timestamp: ts,
    },
    { storage }
  );

  const distinctSecondEdit = logActivity(
    {
      actor: superAdmin,
      action: ACTIVITY_ACTIONS.INVENTORY_ADJUSTED,
      entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
      entityId: 42,
      entityName: "Desk Lamp",
      description: 'Adjusted stock for "Desk Lamp" by -1 (8 -> 7)',
      metadata: { previousStock: 8, newStock: 7 },
      timestamp: ts,
    },
    { storage }
  );

  assert.equal(first.deduplicated, false);
  assert.equal(accidentalRepeat.deduplicated, true);
  assert.equal(distinctSecondEdit.deduplicated, false);
  assert.equal(loadActivityLogs(storage).length, 2);
});

runScenario(5, "Search and multi-filter combinations work accurately across all criteria", () => {
  const storage = createMemoryStorage();

  const fixtures = [
    {
      actor: superAdmin,
      action: ACTIVITY_ACTIONS.LOGIN,
      entityType: ACTIVITY_ENTITY_TYPES.AUTHENTICATION,
      entityId: "admin@example.com",
      entityName: "Primary Admin",
      description: "Primary Admin signed in (Super Admin)",
      timestamp: "2026-11-18T09:00:00.000Z",
    },
    {
      actor: inventoryStaff,
      action: ACTIVITY_ACTIONS.INVENTORY_CSV_IMPORTED,
      entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
      entityId: "stock_update.csv",
      entityName: "stock_update.csv",
      description: 'Imported CSV inventory "stock_update.csv": updated 4 products',
      metadata: { updatedCount: 4, unmatchedCount: 1 },
      timestamp: "2026-11-19T12:15:00.000Z",
    },
    {
      actor: manager,
      action: ACTIVITY_ACTIONS.ORDER_CANCELLED,
      entityType: ACTIVITY_ENTITY_TYPES.ORDER,
      entityId: "ord_777",
      entityName: "INV-2026-0077",
      description: "Cancelled order INV-2026-0077 (was Pending)",
      metadata: { previousStatus: "Pending", newStatus: "Cancelled" },
      timestamp: "2026-11-20T16:45:00.000Z",
    },
    {
      actor: superAdmin,
      action: ACTIVITY_ACTIONS.SETTINGS_UPDATED,
      entityType: ACTIVITY_ENTITY_TYPES.SETTINGS,
      entityId: "storeSettings",
      entityName: "Addis Store",
      description: "Updated store settings (storeName, defaultShippingFee)",
      timestamp: "2026-11-21T18:00:00.000Z",
    },
  ];

  fixtures.forEach((f) => logActivity(f, { storage }));
  const allLogs = loadActivityLogs(storage);
  assert.equal(allLogs.length, 4);

  // Filter options generated cleanly
  const opts = getActivityFilterOptions(allLogs);
  assert.equal(opts.actors.length, 3);
  assert.equal(opts.entityTypes.length, 4);
  assert.equal(opts.actions.length, 4);

  // Search by entity reference / description
  const byRef = filterActivityLogs(allLogs, { searchQuery: "INV-2026-0077" });
  assert.equal(byRef.length, 1);
  assert.equal(byRef[0].action, ACTIVITY_ACTIONS.ORDER_CANCELLED);

  // Filter by actor + entity type combined
  const adminSettings = filterActivityLogs(allLogs, {
    actorFilter: "admin@example.com",
    entityTypeFilter: ACTIVITY_ENTITY_TYPES.SETTINGS,
  });
  assert.equal(adminSettings.length, 1);
  assert.equal(adminSettings[0].action, ACTIVITY_ACTIONS.SETTINGS_UPDATED);

  // Date range filter (Nov 19 - Nov 20)
  const inDateRange = filterActivityLogs(allLogs, {
    startDate: "2026-11-19",
    endDate: "2026-11-20",
  });
  assert.equal(inDateRange.length, 2);

  // Empty result check
  const noMatch = filterActivityLogs(allLogs, {
    actionFilter: ACTIVITY_ACTIONS.STAFF_DELETED,
  });
  assert.equal(noMatch.length, 0);
});

runScenario(6, "Activity Logs access and navigation are strictly restricted to Super Admin", () => {
  assert.equal(hasPermission(superAdmin, PERMISSIONS.VIEW_ACTIVITY_LOGS), true);
  assert.equal(hasPermission(manager, PERMISSIONS.VIEW_ACTIVITY_LOGS), false);
  assert.equal(hasPermission(inventoryStaff, PERMISSIONS.VIEW_ACTIVITY_LOGS), false);
  assert.equal(hasPermission(customerUser, PERMISSIONS.VIEW_ACTIVITY_LOGS), false);

  const superAdminNav = getPermittedNavItems(superAdmin).map((i) => i.to);
  const managerNav = getPermittedNavItems(manager).map((i) => i.to);
  const invNav = getPermittedNavItems(inventoryStaff).map((i) => i.to);

  assert.equal(superAdminNav.includes("/admin/activity-logs"), true);
  assert.equal(managerNav.includes("/admin/activity-logs"), false);
  assert.equal(invNav.includes("/admin/activity-logs"), false);

  assert.equal(canUserAccessPath(superAdmin, "/admin/activity-logs"), true);
  assert.equal(canUserAccessPath(manager, "/admin/activity-logs"), false);
  assert.equal(canUserAccessPath(inventoryStaff, "/admin/activity-logs"), false);
  assert.equal(canUserAccessPath(customerUser, "/admin/activity-logs"), false);

  // Unauthorized login return URLs never route non-Super-Admin users into /admin/activity-logs
  assert.equal(
    getPostLoginRedirect(superAdmin, "/admin/activity-logs"),
    "/admin/activity-logs"
  );
  assert.equal(getPostLoginRedirect(manager, "/admin/activity-logs"), "/admin");
  assert.equal(
    getPostLoginRedirect(inventoryStaff, "/admin/activity-logs"),
    "/admin/products"
  );
  assert.equal(getPostLoginRedirect(customerUser, "/admin/activity-logs"), "/");
});

runScenario(7, "Product catalog reset events are filterable and visible to permitted admins", () => {
  const storage = createMemoryStorage();
  const reset = logActivity(
    {
      actor: superAdmin,
      action: ACTIVITY_ACTIONS.PRODUCT_CATALOG_RESET,
      entityType: ACTIVITY_ENTITY_TYPES.PRODUCT,
      entityId: "demo_catalog",
      entityName: "Demo Product Catalog",
      description: "Reset product catalog to demo data (16 products)",
      metadata: { productCount: 16, variantProductCount: 0 },
    },
    { storage }
  );
  const logs = loadActivityLogs(storage);

  assert.equal(reset.success, true);
  assert.equal(logs.length, 1);
  assert.equal(getActionLabel(logs[0].action), "Product Catalog Reset");
  assert.ok(getActivityFilterOptions(logs).actions.includes(ACTIVITY_ACTIONS.PRODUCT_CATALOG_RESET));
  assert.equal(
    filterActivityLogs(logs, {
      actionFilter: ACTIVITY_ACTIONS.PRODUCT_CATALOG_RESET,
      entityTypeFilter: ACTIVITY_ENTITY_TYPES.PRODUCT,
    }).length,
    1
  );
  assert.equal(hasPermission(superAdmin, PERMISSIONS.VIEW_ACTIVITY_LOGS), true);
  assert.equal(canUserAccessPath(superAdmin, "/admin/activity-logs"), true);
});

runScenario(8, "Saving and loading legacy log records strips password hashes and salts", () => {
  const storage = createMemoryStorage();
  const dirtyRecord = {
    id: "legacy-log-1",
    actorId: "u_admin",
    actorName: "Primary Admin",
    actorEmail: "admin@example.com",
    actorRole: ROLES.SUPER_ADMIN,
    actorRoleLabel: "Super Admin",
    action: ACTIVITY_ACTIONS.STAFF_UPDATED,
    entityType: ACTIVITY_ENTITY_TYPES.STAFF,
    entityId: "staff-1",
    entityName: "Staff User",
    description: "Updated staff profile",
    timestamp: new Date().toISOString(),
    metadata: {
      passwordHash: "legacy-password-hash",
      salt: "legacy-credential-salt",
      role: ROLES.MANAGER,
    },
  };

  saveActivityLogs([dirtyRecord], storage);
  const savedText = storage.getItem(ACTIVITY_LOG_STORAGE_KEY);
  assert.equal(savedText.includes("legacy-password-hash"), false);
  assert.equal(savedText.includes("legacy-credential-salt"), false);
  assert.equal(JSON.parse(savedText)[0].metadata.role, ROLES.MANAGER);

  storage.setItem(ACTIVITY_LOG_STORAGE_KEY, JSON.stringify([dirtyRecord]));
  const loaded = loadActivityLogs(storage);
  const migratedText = storage.getItem(ACTIVITY_LOG_STORAGE_KEY);
  assert.equal("passwordHash" in loaded[0].metadata, false);
  assert.equal("salt" in loaded[0].metadata, false);
  assert.equal(migratedText.includes("legacy-password-hash"), false);
  assert.equal(migratedText.includes("legacy-credential-salt"), false);
});

const passed = results.filter((r) => r.passed).length;
console.log(`\nPassed ${passed}/${results.length} activity log unit scenarios.`);
if (passed !== results.length) {
  process.exit(1);
}
