/* global global, process */
/**
 * Focused verification tests for BUG-007:
 * Stale currentUser session reconciliation on startup, storage/focus sync,
 * and authentication/session lifecycle in src/contexts/AuthContext.jsx.
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { hasPermission, PERMISSIONS, ROLES } from "../src/utils/rolePermissions.js";
import { PRIMARY_ADMIN_EMAIL } from "../src/utils/userManagementUtils.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;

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

function createMockStorage(
  initial = {},
  { failCredentialWrite = false, failUserWrite = false } = {}
) {
  const store = { ...initial };
  const writeLog = [];
  const removeLog = [];
  return {
    getItem: (key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
    setItem: (key, val) => {
      if (failCredentialWrite && key === "passwordCredentials") {
        throw new Error("Credential storage unavailable.");
      }
      if (failUserWrite && key === "users") {
        throw new Error("Profile storage unavailable.");
      }
      store[key] = String(val);
      writeLog.push({ key, value: store[key] });
    },
    removeItem: (key) => {
      delete store[key];
      removeLog.push(key);
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
    snapshot: () => ({ ...store }),
    getWriteLog: () => [...writeLog],
    getRemoveLog: () => [...removeLog],
  };
}

function createMockWindow() {
  const listeners = new Map();
  return {
    addEventListener: (type, handler) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },
    removeEventListener: (type, handler) => {
      listeners.get(type)?.delete(handler);
    },
    dispatchEvent: (event) => {
      const type = typeof event === "string" ? event : event?.type;
      listeners.get(type)?.forEach((fn) => fn(event));
    },
    listenerCount: (type) => listeners.get(type)?.size || 0,
  };
}

const seedSuperAdmin = {
  id: "admin-1",
  name: "Admin",
  email: PRIMARY_ADMIN_EMAIL,
  password: "TestOnlyAdminPassword",
  role: ROLES.SUPER_ADMIN,
  status: "Active",
  isActive: true,
  isPrimaryAdmin: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};

/**
 * Mounts the real AuthProvider from src/contexts/AuthContext.jsx using a StrictMode
 * React hook dispatcher so initial render (pre-effect) AND effects/listeners can both be asserted.
 */
async function mountAuthProvider(vite, initialStorage = {}, storageOptions = {}) {
  const previousStorage = global.localStorage;
  const previousWindow = global.window;

  const mockStorage = createMockStorage(initialStorage, storageOptions);
  const mockWindow = createMockWindow();
  global.localStorage = mockStorage;
  global.window = mockWindow;

  const { default: AuthProvider } = await vite.ssrLoadModule("/src/contexts/AuthContext.jsx");
  const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const prevDispatcher = internals.H;

  let hookIndex = 0;
  let isFirstRender = true;
  const hooks = [];
  const pendingEffects = [];
  const effectCleanups = new Map();
  let latestValue = null;

  const strictDispatcher = {
    useState(initial) {
      const idx = hookIndex++;
      if (isFirstRender) {
        let value;
        if (typeof initial === "function") {
          const firstResult = initial();
          value = initial();
          assert.deepEqual(firstResult, value, "StrictMode repeated state initializer results must match");
        } else {
          value = initial;
        }
        const setState = (action) => {
          const prev = hooks[idx].value;
          if (typeof action === "function") {
            action(prev);
            hooks[idx].value = action(prev);
          } else {
            hooks[idx].value = action;
          }
        };
        hooks[idx] = { value, setState };
      }
      return [hooks[idx].value, hooks[idx].setState];
    },
    useCallback(fn) {
      const idx = hookIndex++;
      hooks[idx] = fn;
      return hooks[idx];
    },
    useMemo(fn) {
      const idx = hookIndex++;
      hooks[idx] = fn();
      return hooks[idx];
    },
    useRef(initialValue) {
      const idx = hookIndex++;
      if (!hooks[idx]) hooks[idx] = { current: initialValue };
      return hooks[idx];
    },
    useEffect(fn, deps) {
      const idx = hookIndex++;
      const prev = hooks[idx];
      const depsChanged =
        !prev ||
        !deps ||
        !prev.deps ||
        deps.length !== prev.deps.length ||
        deps.some((d, i) => !Object.is(d, prev.deps[i]));
      hooks[idx] = { deps };
      if (depsChanged) {
        pendingEffects.push({ idx, fn });
      }
    },
  };

  function renderOnly() {
    hookIndex = 0;
    pendingEffects.length = 0;
    internals.H = strictDispatcher;
    try {
      const el = AuthProvider({ children: null });
      latestValue = el.props.value;
    } finally {
      internals.H = prevDispatcher;
    }
    isFirstRender = false;
    return latestValue;
  }

  function flushEffects() {
    const queue = pendingEffects.splice(0, pendingEffects.length);
    for (const { idx, fn } of queue) {
      const prevCleanup = effectCleanups.get(idx);
      if (typeof prevCleanup === "function") prevCleanup();
      const cleanup = fn();
      if (typeof cleanup === "function") {
        effectCleanups.set(idx, cleanup);
      } else {
        effectCleanups.delete(idx);
      }
    }
  }

  const preInitializationValue = renderOnly();
  flushEffects();

  let initialRenderValue;
  for (let attempt = 0; attempt < 1200; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    const value = renderOnly();
    if (value.authReady || value.authInitializationError) {
      flushEffects();
      renderOnly();
      flushEffects();
      initialRenderValue = renderOnly();
      break;
    }
  }
  assert.ok(
    initialRenderValue,
    "Auth initialization should either complete or report an explicit error."
  );

  return {
    preInitializationValue,
    initialRenderValue,
    flushAndRender: () => {
      flushEffects();
      const val = renderOnly();
      flushEffects();
      return val;
    },
    storage: mockStorage,
    win: mockWindow,
    cleanup: () => {
      for (const cleanupFn of effectCleanups.values()) {
        if (typeof cleanupFn === "function") cleanupFn();
      }
      internals.H = prevDispatcher;
      global.localStorage = previousStorage;
      global.window = previousWindow;
    },
  };
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  await runScenario(1, "Active user with unchanged role initializes authenticated session and permissions", async () => {
    const manager = {
      id: "mgr-1",
      name: "Alice Manager",
      email: "alice@example.com",
      password: "Password123",
      role: ROLES.MANAGER,
      status: "Active",
      isActive: true,
    };

    const host = await mountAuthProvider(vite, {
      users: JSON.stringify([seedSuperAdmin, manager]),
      currentUser: JSON.stringify({
        id: "mgr-1",
        name: "Alice Manager",
        email: "alice@example.com",
        role: ROLES.MANAGER,
        isActive: true,
      }),
    });

    try {
      assert.equal(host.preInitializationValue.isAuthenticated, false);
      assert.equal(host.initialRenderValue.isAuthenticated, true);
      assert.equal(host.initialRenderValue.user.email, "alice@example.com");
      assert.equal(host.initialRenderValue.user.role, ROLES.MANAGER);
      assert.equal(hasPermission(host.initialRenderValue.user, PERMISSIONS.MANAGE_ORDERS), true);

      const postMount = host.flushAndRender();
      assert.equal(postMount.isAuthenticated, true);
      const saved = JSON.parse(host.storage.getItem("currentUser"));
      assert.equal(saved.role, ROLES.MANAGER);
    } finally {
      host.cleanup();
    }
  });

  await runScenario(2, "Active user whose role changed immediately receives latest role and never writes stale role to storage", async () => {
    const updatedUserInStorage = {
      id: "staff-1",
      name: "Bob Updated",
      email: "bob@example.com",
      password: "Password123",
      role: ROLES.CUSTOMER,
      status: "Active",
      isActive: true,
    };

    const staleSession = {
      id: "staff-1",
      name: "Bob Manager",
      email: "bob@example.com",
      role: ROLES.MANAGER,
      status: "Active",
      isActive: true,
    };

    const host = await mountAuthProvider(vite, {
      users: JSON.stringify([seedSuperAdmin, updatedUserInStorage]),
      currentUser: JSON.stringify(staleSession),
    });

    try {
      assert.equal(host.preInitializationValue.isAuthenticated, false);
      assert.equal(host.initialRenderValue.isAuthenticated, true);
      assert.equal(host.initialRenderValue.user.role, ROLES.CUSTOMER);
      assert.equal(host.initialRenderValue.user.name, "Bob Updated");
      assert.equal(hasPermission(host.initialRenderValue.user, PERMISSIONS.MANAGE_ORDERS), false);

      host.flushAndRender();

      // Every write to currentUser must contain the reconciled role, never stale ROLES.MANAGER
      const currentUserWrites = host.storage
        .getWriteLog()
        .filter((entry) => entry.key === "currentUser")
        .map((entry) => JSON.parse(entry.value));
      assert.ok(currentUserWrites.length >= 1);
      assert.ok(currentUserWrites.every((w) => w.role === ROLES.CUSTOMER));
    } finally {
      host.cleanup();
    }
  });

  await runScenario(3, "Deactivated user immediately clears session to null and removes stale currentUser before effects", async () => {
    const deactivatedUser = {
      id: "staff-2",
      name: "Carol Staff",
      email: "carol@example.com",
      password: "Password123",
      role: ROLES.INVENTORY_STAFF,
      status: "Inactive",
      isActive: false,
    };

    const host = await mountAuthProvider(vite, {
      users: JSON.stringify([seedSuperAdmin, deactivatedUser]),
      currentUser: JSON.stringify({
        name: "Carol Staff",
        email: "carol@example.com",
        role: ROLES.INVENTORY_STAFF,
        isActive: true,
      }),
    });

    try {
      assert.equal(host.preInitializationValue.user, null);
      assert.equal(host.initialRenderValue.user, null);
      assert.equal(host.initialRenderValue.isAuthenticated, false);
      assert.equal(host.storage.getItem("currentUser"), null);
      assert.ok(host.storage.getRemoveLog().includes("currentUser"));
      assert.equal(
        host.storage.getWriteLog().filter((e) => e.key === "currentUser").length,
        0,
        "Stale deactivated currentUser must never be written back to localStorage"
      );
    } finally {
      host.cleanup();
    }
  });

  await runScenario(4, "Deleted user immediately clears stale session to null and grants zero access", async () => {
    const host = await mountAuthProvider(vite, {
      users: JSON.stringify([seedSuperAdmin]),
      currentUser: JSON.stringify({
        name: "Deleted Admin",
        email: "deleted@example.com",
        role: ROLES.MANAGER,
        isActive: true,
      }),
    });

    try {
      assert.equal(host.preInitializationValue.user, null);
      assert.equal(host.initialRenderValue.user, null);
      assert.equal(host.initialRenderValue.isAuthenticated, false);
      assert.equal(host.storage.getItem("currentUser"), null);
      assert.ok(host.storage.getRemoveLog().includes("currentUser"));
      assert.equal(
        host.storage.getWriteLog().filter((e) => e.key === "currentUser").length,
        0
      );
    } finally {
      host.cleanup();
    }
  });

  await runScenario(5, "Missing or malformed currentUser payloads initialize safely as null and clean invalid storage", async () => {
    for (const badPayload of [null, "{bad-json", "null", "[]", JSON.stringify({ name: "NoEmail" })]) {
      const initial = { users: JSON.stringify([seedSuperAdmin]) };
      if (badPayload !== null) {
        initial.currentUser = badPayload;
      }

      const host = await mountAuthProvider(vite, initial);
      try {
        assert.equal(host.preInitializationValue.user, null);
        assert.equal(host.initialRenderValue.user, null);
        assert.equal(host.initialRenderValue.isAuthenticated, false);
        assert.equal(host.storage.getItem("currentUser"), null);
        assert.equal(
          host.storage.getWriteLog().filter((e) => e.key === "currentUser").length,
          0
        );
      } finally {
        host.cleanup();
      }
    }
  });

  await runScenario(6, "Existing storage-event and focus-event synchronization updates roles and revokes deactivated/deleted sessions", async () => {
    const staff = {
      id: "staff-3",
      name: "Dana Staff",
      email: "dana@example.com",
      password: "Password123",
      role: ROLES.INVENTORY_STAFF,
      status: "Active",
      isActive: true,
    };

    const host = await mountAuthProvider(vite, {
      users: JSON.stringify([seedSuperAdmin, staff]),
      currentUser: JSON.stringify({
        id: "staff-3",
        name: "Dana Staff",
        email: "dana@example.com",
        role: ROLES.INVENTORY_STAFF,
        isActive: true,
      }),
    });

    try {
      host.flushAndRender();
      assert.equal(host.win.listenerCount("storage"), 1);
      assert.equal(host.win.listenerCount("focus"), 1);

      // Simulate another tab promoting Dana to MANAGER and firing "storage"
      host.storage.setItem(
        "users",
        JSON.stringify([seedSuperAdmin, { ...staff, role: ROLES.MANAGER }])
      );
      host.win.dispatchEvent("storage");
      let synced = host.flushAndRender();
      assert.equal(synced.user.role, ROLES.MANAGER);
      assert.equal(hasPermission(synced.user, PERMISSIONS.MANAGE_ORDERS), true);

      // Simulate another tab deactivating Dana and firing "focus"
      host.storage.setItem(
        "users",
        JSON.stringify([
          seedSuperAdmin,
          { ...staff, role: ROLES.MANAGER, isActive: false, status: "Inactive" },
        ])
      );
      host.win.dispatchEvent("focus");
      synced = host.flushAndRender();
      assert.equal(synced.user, null);
      assert.equal(synced.isAuthenticated, false);
      assert.equal(host.storage.getItem("currentUser"), null);
    } finally {
      host.cleanup();
    }
  });

  await runScenario(7, "Normal login, deactivated-account block, and logout behavior remain intact", async () => {
    const activeCustomer = {
      id: "cust-1",
      name: "Eva Customer",
      email: "eva@example.com",
      password: "Password123",
      role: ROLES.CUSTOMER,
      status: "Active",
      isActive: true,
    };
    const disabledCustomer = {
      id: "cust-2",
      name: "Locked Customer",
      email: "locked@example.com",
      password: "Password123",
      role: ROLES.CUSTOMER,
      status: "Inactive",
      isActive: false,
    };

    const host = await mountAuthProvider(vite, {
      users: JSON.stringify([seedSuperAdmin, activeCustomer, disabledCustomer]),
    });

    try {
      let ctx = host.flushAndRender();
      assert.equal(ctx.isAuthenticated, false);

      // Disabled user login fails
      const lockedAttempt = await ctx.login("locked@example.com", "Password123");
      assert.equal(lockedAttempt.success, false);
      assert.match(lockedAttempt.message, /deactivated/i);

      // Active user login succeeds
      const loginResult = await ctx.login("eva@example.com", "Password123");
      assert.equal(loginResult.success, true);
      assert.equal(loginResult.user.email, "eva@example.com");
      assert.equal(loginResult.user.password, undefined);

      ctx = host.flushAndRender();
      assert.equal(ctx.isAuthenticated, true);
      assert.equal(JSON.parse(host.storage.getItem("currentUser")).email, "eva@example.com");

      // Logout clears state and removes currentUser
      ctx.logout();
      ctx = host.flushAndRender();
      assert.equal(ctx.user, null);
      assert.equal(ctx.isAuthenticated, false);
      assert.equal(host.storage.getItem("currentUser"), null);
    } finally {
      host.cleanup();
    }
  });

  await runScenario(8, "Authorized Super Admin can create and manage ordinary staff accounts", async () => {
    const manager = {
      id: "manager-1",
      name: "Manager One",
      email: "manager@example.com",
      password: "Password123",
      role: ROLES.MANAGER,
      status: "Active",
      isActive: true,
    };
    const inventoryStaff = {
      id: "inventory-1",
      name: "Inventory One",
      email: "inventory@example.com",
      password: "Password123",
      role: ROLES.INVENTORY_STAFF,
      status: "Active",
      isActive: true,
    };
    const host = await mountAuthProvider(vite, {
      users: JSON.stringify([seedSuperAdmin, manager, inventoryStaff]),
      currentUser: JSON.stringify(seedSuperAdmin),
    });

    try {
      const ctx = host.initialRenderValue;
      assert.equal(
        (await ctx.createStaffUser({
          name: "New Inventory",
          email: "new-inventory@example.com",
          role: ROLES.INVENTORY_STAFF,
          password: "Password123",
        })).success,
        true
      );
      assert.equal(
        (await ctx.createStaffUser({
          name: "New Super Admin",
          email: "new-admin@example.com",
          role: ROLES.SUPER_ADMIN,
          password: "Password123",
        })).success,
        true,
        "A permitted Super Admin may create another Super Admin account"
      );
      assert.equal(
        (await ctx.updateStaffUser("manager@example.com", {
          name: "Updated Manager",
          email: "manager@example.com",
          role: ROLES.MANAGER,
          password: "",
        })).success,
        true
      );
      assert.equal(
        ctx.changeStaffRole("inventory@example.com", ROLES.MANAGER).success,
        true
      );
      assert.equal(ctx.toggleStaffStatus("manager@example.com").success, true);
      assert.equal((await ctx.deleteStaffUser("inventory@example.com")).success, true);

      const storedUsers = JSON.parse(host.storage.getItem("users"));
      assert.ok(
        storedUsers.every(
          (entry) =>
            !("password" in entry) &&
            !("passwordHash" in entry) &&
            !("hash" in entry)
        )
      );
      assert.ok(
        JSON.stringify(host.storage.snapshot()).includes("Password123") === false,
        "No plaintext staff or seed password may remain in browser storage"
      );
      assert.ok(
        host.initialRenderValue.users.every(
          (entry) =>
            !("password" in entry) &&
            !("passwordHash" in entry) &&
            !("hash" in entry)
        )
      );
      assert.equal(
        storedUsers.find((entry) => entry.email === "manager@example.com").isActive,
        false
      );
      assert.equal(
        storedUsers.find((entry) => entry.email === "inventory@example.com"),
        undefined
      );
      assert.equal(
        storedUsers.find((entry) => entry.email === "new-inventory@example.com").role,
        ROLES.INVENTORY_STAFF
      );
      assert.equal(
        storedUsers.find((entry) => entry.email === "new-admin@example.com").role,
        ROLES.SUPER_ADMIN
      );
      assert.equal(
        storedUsers.find((entry) => entry.email === seedSuperAdmin.email).isActive,
        true
      );
    } finally {
      host.cleanup();
    }
  });

  await runScenario(9, "Protected Super Admin, self, and customer targets are rejected without storage writes", async () => {
    const secondSuperAdmin = {
      id: "admin-2",
      name: "Second Admin",
      email: "second-admin@example.com",
      password: "Password123",
      role: ROLES.SUPER_ADMIN,
      status: "Active",
      isActive: true,
    };
    const customer = {
      id: "customer-1",
      name: "Customer One",
      email: "customer@example.com",
      password: "Password123",
      role: ROLES.CUSTOMER,
      status: "Active",
      isActive: true,
    };
    const host = await mountAuthProvider(vite, {
      users: JSON.stringify([seedSuperAdmin, secondSuperAdmin, customer]),
      currentUser: JSON.stringify(seedSuperAdmin),
    });

    try {
      const ctx = host.initialRenderValue;
      const before = host.storage.snapshot();
      const writesBefore = host.storage.getWriteLog().length;
      const failedResults = await Promise.all([
        ctx.updateStaffUser(secondSuperAdmin.email, {
          name: "Changed Admin",
          email: secondSuperAdmin.email,
          role: ROLES.SUPER_ADMIN,
          password: "",
        }),
        ctx.changeStaffRole(secondSuperAdmin.email, ROLES.MANAGER),
        ctx.toggleStaffStatus(secondSuperAdmin.email),
        ctx.deleteStaffUser(secondSuperAdmin.email),
        ctx.changeStaffRole(seedSuperAdmin.email, ROLES.MANAGER),
        ctx.toggleStaffStatus(seedSuperAdmin.email),
        ctx.deleteStaffUser(seedSuperAdmin.email),
        ctx.updateStaffUser(customer.email, {
          name: "Customer Changed",
          email: customer.email,
          role: ROLES.MANAGER,
          password: "",
        }),
        ctx.changeStaffRole(customer.email, ROLES.MANAGER),
        ctx.toggleStaffStatus(customer.email),
        ctx.deleteStaffUser(customer.email),
      ]);

      assert.ok(failedResults.every((result) => result.success === false));
      assert.deepEqual(host.storage.snapshot(), before);
      assert.equal(host.storage.getWriteLog().length, writesBefore);
    } finally {
      host.cleanup();
    }
  });

  await runScenario(10, "Unauthorized Manager mutation calls leave staff records and storage unchanged", async () => {
    const manager = {
      id: "manager-2",
      name: "Manager Two",
      email: "manager-two@example.com",
      password: "Password123",
      role: ROLES.MANAGER,
      status: "Active",
      isActive: true,
    };
    const inventoryStaff = {
      id: "inventory-2",
      name: "Inventory Two",
      email: "inventory-two@example.com",
      password: "Password123",
      role: ROLES.INVENTORY_STAFF,
      status: "Active",
      isActive: true,
    };
    const host = await mountAuthProvider(vite, {
      users: JSON.stringify([seedSuperAdmin, manager, inventoryStaff]),
      currentUser: JSON.stringify(manager),
    });

    try {
      const ctx = host.initialRenderValue;
      const before = host.storage.snapshot();
      const writesBefore = host.storage.getWriteLog().length;
      const failedResults = await Promise.all([
        ctx.createStaffUser({
          name: "Unauthorized",
          email: "unauthorized@example.com",
          role: ROLES.INVENTORY_STAFF,
          password: "Password123",
        }),
        ctx.updateStaffUser(inventoryStaff.email, {
          name: "Changed Inventory",
          email: inventoryStaff.email,
          role: ROLES.INVENTORY_STAFF,
          password: "",
        }),
        ctx.changeStaffRole(inventoryStaff.email, ROLES.MANAGER),
        ctx.toggleStaffStatus(inventoryStaff.email),
        ctx.deleteStaffUser(inventoryStaff.email),
      ]);

      assert.ok(failedResults.every((result) => result.success === false));
      assert.deepEqual(host.storage.snapshot(), before);
      assert.equal(host.storage.getWriteLog().length, writesBefore);
    } finally {
      host.cleanup();
    }
  });

  await runScenario(11, "No public fallback admin exists and malformed accounts cannot authenticate", async () => {
    const emptyHost = await mountAuthProvider(vite, {
      users: JSON.stringify([]),
    });

    try {
      const ctx = emptyHost.initialRenderValue;
      assert.equal(ctx.users.length, 0);
      assert.equal(
        (await ctx.login(PRIMARY_ADMIN_EMAIL, "Admin123")).success,
        false,
        "The former public fallback credential must not work"
      );
      assert.equal(
        (await ctx.register({
          name: "Reserved Admin",
          email: PRIMARY_ADMIN_EMAIL,
          password: "NewPassword123",
          role: ROLES.SUPER_ADMIN,
        })).success,
        false,
        "Self-registration must not claim the administrator provisioning address"
      );
      assert.deepEqual(JSON.parse(emptyHost.storage.getItem("users")), []);
    } finally {
      emptyHost.cleanup();
    }

    const legacyFallback = {
      name: "Admin",
      email: PRIMARY_ADMIN_EMAIL,
      password: "Admin123",
      role: ROLES.SUPER_ADMIN,
      status: "Active",
      isActive: true,
      isPrimaryAdmin: true,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    const legacyHost = await mountAuthProvider(vite, {
      users: JSON.stringify([legacyFallback]),
      currentUser: JSON.stringify(legacyFallback),
    });
    try {
      assert.equal(legacyHost.initialRenderValue.users.length, 0);
      assert.equal(legacyHost.initialRenderValue.user, null);
      assert.equal(
        (await legacyHost.initialRenderValue.login(PRIMARY_ADMIN_EMAIL, "Admin123")).success,
        false
      );
      legacyHost.flushAndRender();
      assert.deepEqual(JSON.parse(legacyHost.storage.getItem("users")), []);
      assert.equal(legacyHost.storage.getItem("currentUser"), null);
    } finally {
      legacyHost.cleanup();
    }

    for (const malformedUser of [
      {
        name: "Missing Password",
        email: "malformed@example.com",
        role: ROLES.CUSTOMER,
        isActive: true,
      },
      {
        name: "Unknown Role",
        email: "unknown-role@example.com",
        password: "Password123",
        role: "owner",
        isActive: true,
      },
    ]) {
      const host = await mountAuthProvider(vite, {
        users: JSON.stringify([malformedUser]),
        currentUser: JSON.stringify(malformedUser),
      });

      try {
        assert.equal(host.initialRenderValue.user, null);
        assert.equal(host.initialRenderValue.isAuthenticated, false);
        assert.equal(
          (await host.initialRenderValue.login(malformedUser.email, "Password123")).success,
          false
        );
      } finally {
        host.cleanup();
      }
    }

    const registrationHost = await mountAuthProvider(vite, {
      users: JSON.stringify([seedSuperAdmin]),
    });
    try {
      const ctx = registrationHost.initialRenderValue;
      const registration = await ctx.register({
        name: "Normalized Email",
        email: " New.User@Example.com ",
        password: "CustomerPassword123",
        role: ROLES.SUPER_ADMIN,
      });
      assert.equal(registration.success, true);

      const storedUsersAfterRegistration = JSON.parse(
        registrationHost.storage.getItem("users")
      );
      const registeredProfile = storedUsersAfterRegistration.find(
        (entry) => entry.email === "new.user@example.com"
      );
      const registeredCredential = JSON.parse(
        registrationHost.storage.getItem("passwordCredentials")
      ).find((entry) => entry.email === "new.user@example.com");
      assert.equal("password" in registeredProfile, false);
      assert.equal("passwordHash" in registeredProfile, false);
      assert.equal(registeredCredential.hash.includes("CustomerPassword123"), false);
      assert.equal(
        JSON.stringify(registrationHost.storage.snapshot()).includes(
          "CustomerPassword123"
        ),
        false
      );
      assert.equal(
        (await ctx.login("new.user@example.com", "WrongPassword123")).success,
        false
      );
      const loginResult = await ctx.login(
        "new.user@example.com",
        "CustomerPassword123"
      );
      assert.equal(loginResult.success, true);
      assert.equal("passwordHash" in loginResult.user, false);
      assert.equal("hash" in loginResult.user, false);

      assert.equal(
        (await ctx.register({
          name: "Duplicate Email",
          email: "new.user@example.com",
          password: "CustomerPassword123",
        })).success,
        false,
        "Registration must reject duplicate normalized email addresses"
      );
      const storedUsers = JSON.parse(registrationHost.storage.getItem("users"));
      assert.equal(
        storedUsers.filter((entry) => entry.email === "new.user@example.com").length,
        1
      );
      assert.equal(
        storedUsers.find((entry) => entry.email === "new.user@example.com").role,
        ROLES.CUSTOMER
      );
    } finally {
      registrationHost.cleanup();
    }
  });

  await runScenario(12, "Custom primary admin survives fallback cleanup, migrates, and retains permissions", async () => {
    const legacyFallback = {
      name: "Admin",
      email: PRIMARY_ADMIN_EMAIL,
      password: "Admin123",
      role: ROLES.SUPER_ADMIN,
      status: "Active",
      isActive: true,
      isPrimaryAdmin: true,
    };
    const legitimateAdmin = {
      ...legacyFallback,
      password: "CustomAdminPassword",
    };
    const host = await mountAuthProvider(vite, {
      users: JSON.stringify([legacyFallback, legitimateAdmin]),
      currentUser: JSON.stringify(legitimateAdmin),
    });

    try {
      const ctx = host.initialRenderValue;
      assert.equal(ctx.authReady, true);
      assert.equal(ctx.isAuthenticated, true);
      assert.equal(ctx.user.email, PRIMARY_ADMIN_EMAIL);
      assert.equal(ctx.user.role, ROLES.SUPER_ADMIN);
      assert.equal(hasPermission(ctx.user, PERMISSIONS.MANAGE_USERS), true);
      assert.equal(hasPermission(ctx.user, PERMISSIONS.MANAGE_SETTINGS), true);

      const migratedUsers = JSON.parse(host.storage.getItem("users"));
      assert.equal(migratedUsers.length, 1);
      assert.equal(migratedUsers[0].email, PRIMARY_ADMIN_EMAIL);
      assert.equal("password" in migratedUsers[0], false);
      assert.equal(
        (await ctx.login(PRIMARY_ADMIN_EMAIL, "Admin123")).success,
        false
      );
      assert.equal(
        (await ctx.login(PRIMARY_ADMIN_EMAIL, "CustomAdminPassword")).success,
        true
      );
    } finally {
      host.cleanup();
    }
  });

  await runScenario(13, "Credential migration failures leave authentication disabled without logging secrets", async () => {
    const legacyUser = {
      id: "legacy-fail-1",
      name: "Legacy User",
      email: "legacy-fail@example.com",
      password: "LegacyPassword123",
      role: ROLES.CUSTOMER,
      isActive: true,
    };
    const previousConsoleError = console.error;
    const consoleErrors = [];
    console.error = (...args) => consoleErrors.push(args);

    let host;
    try {
      host = await mountAuthProvider(
        vite,
        { users: JSON.stringify([legacyUser]) },
        { failUserWrite: true }
      );
    } finally {
      console.error = previousConsoleError;
    }

    try {
      assert.equal(host.initialRenderValue.authReady, false);
      assert.match(host.initialRenderValue.authInitializationError, /disabled/i);
      assert.equal(host.initialRenderValue.user, null);
      assert.equal(
        (await host.initialRenderValue.login(legacyUser.email, legacyUser.password))
          .success,
        false
      );
      assert.deepEqual(JSON.parse(host.storage.getItem("users")), [legacyUser]);
      assert.ok(host.storage.getItem("passwordCredentials"));
      assert.equal(
        JSON.stringify(consoleErrors).includes(legacyUser.password),
        false
      );
    } finally {
      host.cleanup();
    }
  });
} finally {
  await vite.close();
}

const failed = results.filter((r) => !r.passed);
console.log(`\nPassed ${results.length - failed.length}/${results.length} auth session and staff mutation scenarios.`);
if (failed.length > 0) {
  process.exit(1);
}
