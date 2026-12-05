/* global process */
/**
 * Verification tests for Admin User & Role Management and centralized permissions.
 */

import assert from "node:assert/strict";
import {
  canUserAccessPath,
  getDefaultAdminRoute,
  getPermittedNavItems,
  getPostLoginRedirect,
  hasPermission,
  hasRole,
  isStaffRole,
  isUserActive,
  normalizeRole,
  PERMISSIONS,
  ROLES,
} from "../src/utils/rolePermissions.js";
import {
  canChangeStaffRole,
  canDeleteStaffUser,
  canToggleStaffStatus,
  canUpdateStaffUser,
  filterStaffUsers,
  getStaffUsers,
  sanitizeUser,
  validateStaffInput,
} from "../src/utils/userManagementUtils.js";
import { buildCustomerDirectory } from "../src/utils/customerUtils.js";
import { canAccessOrderInvoice } from "../src/utils/invoiceUtils.js";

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

const superAdmin = {
  name: "Admin",
  email: "admin@example.com",
  password: "SecretPassword",
  role: "super_admin",
  isActive: true,
  isPrimaryAdmin: true,
};

const secondSuperAdmin = {
  name: "Co-Admin",
  email: "coadmin@example.com",
  password: "Password123",
  role: "super_admin",
  isActive: true,
};

const manager = {
  name: "Meron Manager",
  email: "manager@example.com",
  password: "Password123",
  role: "manager",
  isActive: true,
};

const inventoryStaff = {
  name: "Dawit Inventory",
  email: "inventory@example.com",
  password: "Password123",
  role: "inventory_staff",
  isActive: true,
};

const inactiveStaff = {
  name: "Suspended Staff",
  email: "suspended@example.com",
  password: "Password123",
  role: "manager",
  status: "Inactive",
  isActive: false,
};

const customerUser = {
  name: "Alice Customer",
  email: "alice@example.com",
  password: "CustomerPass123",
  role: "customer",
  isActive: true,
};

runScenario(1, "Permission matrix enforces Super Admin, Manager, Inventory Staff, and Customer rules", () => {
  // Legacy "admin" maps to super_admin
  assert.equal(normalizeRole("admin"), ROLES.SUPER_ADMIN);
  assert.equal(hasRole({ role: "admin", isActive: true }, ROLES.SUPER_ADMIN), true);

  // Super Admin has all permissions
  Object.values(PERMISSIONS).forEach((perm) => {
    assert.equal(hasPermission(superAdmin, perm), true);
  });

  // Manager has dashboard, products, inventory, orders, customers, analytics, reports, invoices; NOT users or settings
  assert.equal(hasPermission(manager, PERMISSIONS.VIEW_DASHBOARD), true);
  assert.equal(hasPermission(manager, PERMISSIONS.VIEW_ANALYTICS), true);
  assert.equal(hasPermission(manager, PERMISSIONS.EXPORT_REPORTS), true);
  assert.equal(hasPermission(manager, PERMISSIONS.MANAGE_PRODUCTS), true);
  assert.equal(hasPermission(manager, PERMISSIONS.MANAGE_INVENTORY), true);
  assert.equal(hasPermission(manager, PERMISSIONS.VIEW_ORDERS), true);
  assert.equal(hasPermission(manager, PERMISSIONS.MANAGE_ORDERS), true);
  assert.equal(hasPermission(manager, PERMISSIONS.VIEW_CUSTOMERS), true);
  assert.equal(hasPermission(manager, PERMISSIONS.VIEW_INVOICES), true);
  assert.equal(hasPermission(manager, PERMISSIONS.MANAGE_SETTINGS), false);
  assert.equal(hasPermission(manager, PERMISSIONS.MANAGE_USERS), false);

  // Inventory Staff has ONLY products and inventory
  assert.equal(hasPermission(inventoryStaff, PERMISSIONS.MANAGE_PRODUCTS), true);
  assert.equal(hasPermission(inventoryStaff, PERMISSIONS.MANAGE_INVENTORY), true);
  assert.equal(hasPermission(inventoryStaff, PERMISSIONS.VIEW_DASHBOARD), false);
  assert.equal(hasPermission(inventoryStaff, PERMISSIONS.VIEW_ANALYTICS), false);
  assert.equal(hasPermission(inventoryStaff, PERMISSIONS.VIEW_ORDERS), false);
  assert.equal(hasPermission(inventoryStaff, PERMISSIONS.VIEW_CUSTOMERS), false);
  assert.equal(hasPermission(inventoryStaff, PERMISSIONS.VIEW_INVOICES), false);
  assert.equal(hasPermission(inventoryStaff, PERMISSIONS.MANAGE_SETTINGS), false);
  assert.equal(hasPermission(inventoryStaff, PERMISSIONS.MANAGE_USERS), false);

  // Inactive staff and customers have zero admin permissions
  assert.equal(isUserActive(inactiveStaff), false);
  assert.equal(hasPermission(inactiveStaff, PERMISSIONS.MANAGE_PRODUCTS), false);
  assert.equal(hasPermission(customerUser, PERMISSIONS.MANAGE_PRODUCTS), false);
  assert.equal(isStaffRole(customerUser.role), false);
});

runScenario(2, "Navigation visibility and direct route defaults match role permissions", () => {
  const superAdminLinks = getPermittedNavItems(superAdmin).map((i) => i.to);
  assert.ok(superAdminLinks.includes("/admin/users"));
  assert.ok(superAdminLinks.includes("/admin/settings"));
  assert.equal(getDefaultAdminRoute(superAdmin), "/admin");

  const managerLinks = getPermittedNavItems(manager).map((i) => i.to);
  assert.ok(managerLinks.includes("/admin"));
  assert.ok(managerLinks.includes("/admin/orders"));
  assert.ok(managerLinks.includes("/admin/customers"));
  assert.equal(managerLinks.includes("/admin/users"), false);
  assert.equal(managerLinks.includes("/admin/settings"), false);
  assert.equal(getDefaultAdminRoute(manager), "/admin");

  const invLinks = getPermittedNavItems(inventoryStaff).map((i) => i.to);
  assert.deepEqual(invLinks, ["/admin/products"]);
  assert.equal(getDefaultAdminRoute(inventoryStaff), "/admin/products");

  assert.equal(getPermittedNavItems(inactiveStaff).length, 0);
  assert.equal(getDefaultAdminRoute(inactiveStaff), "/");
  assert.equal(getDefaultAdminRoute(customerUser), "/");
});

runScenario(3, "Staff account creation validation blocks blanks, invalid emails, duplicates, and customer role", () => {
  const existing = [superAdmin, manager, customerUser];

  const bad = validateStaffInput(
    {
      name: "",
      email: "invalid-email",
      role: "customer",
      password: "short",
    },
    existing
  );
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.name);
  assert.ok(bad.errors.email);
  assert.ok(bad.errors.role);
  assert.ok(bad.errors.password);

  // Duplicate email across existing customers is also blocked
  const duplicateCustomerEmail = validateStaffInput(
    {
      name: "Alice Staff",
      email: "ALICE@example.com",
      role: ROLES.MANAGER,
      password: "Password123",
    },
    existing
  );
  assert.equal(duplicateCustomerEmail.valid, false);
  assert.ok(duplicateCustomerEmail.errors.email);

  const valid = validateStaffInput(
    {
      name: "New Staff",
      email: "newstaff@example.com",
      role: ROLES.INVENTORY_STAFF,
      password: "Password123",
    },
    existing
  );
  assert.equal(valid.valid, true);
});

runScenario(4, "Role changes, deactivation, and deletion enforce Super Admin & self/last-admin protections", () => {
  const onlyOneSuperAdminList = [superAdmin, manager, inventoryStaff];

  // Non-Super Admin cannot change roles, toggle status, or delete
  assert.equal(
    canChangeStaffRole(manager, inventoryStaff, ROLES.SUPER_ADMIN, onlyOneSuperAdminList).allowed,
    false
  );
  assert.equal(
    canToggleStaffStatus(manager, inventoryStaff, onlyOneSuperAdminList).allowed,
    false
  );
  assert.equal(
    canDeleteStaffUser(manager, inventoryStaff, onlyOneSuperAdminList).allowed,
    false
  );
  assert.equal(
    canUpdateStaffUser(inventoryStaff, manager).allowed,
    false,
    "Inventory Staff cannot manage staff without the existing permission"
  );

  // Super Admin targets are protected, and users cannot change their own roles.
  for (const target of [superAdmin, secondSuperAdmin]) {
    assert.equal(canUpdateStaffUser(superAdmin, target).allowed, false);
    assert.equal(
      canChangeStaffRole(superAdmin, target, ROLES.SUPER_ADMIN, [
        superAdmin,
        secondSuperAdmin,
      ]).allowed,
      false
    );
    assert.equal(
      canToggleStaffStatus(superAdmin, target, [superAdmin, secondSuperAdmin]).allowed,
      false
    );
    assert.equal(
      canDeleteStaffUser(superAdmin, target, [superAdmin, secondSuperAdmin]).allowed,
      false
    );
  }

  assert.equal(
    canChangeStaffRole(secondSuperAdmin, secondSuperAdmin, ROLES.SUPER_ADMIN, [
      superAdmin,
      secondSuperAdmin,
    ]).allowed,
    false,
    "A same-role operation still cannot target the acting user's own role"
  );

  const inactiveSuperAdmin = {
    ...secondSuperAdmin,
    isActive: false,
    status: "Inactive",
  };
  assert.equal(
    canToggleStaffStatus(superAdmin, inactiveSuperAdmin, [superAdmin, inactiveSuperAdmin])
      .allowed,
    false,
    "Protected Super Admin accounts cannot be reactivated through staff management"
  );

  // Super Admin cannot self-demote, self-deactivate, or self-delete
  assert.equal(
    canChangeStaffRole(secondSuperAdmin, secondSuperAdmin, ROLES.MANAGER, [
      superAdmin,
      secondSuperAdmin,
    ]).allowed,
    false
  );
  assert.equal(
    canToggleStaffStatus(secondSuperAdmin, secondSuperAdmin, [
      superAdmin,
      secondSuperAdmin,
    ]).allowed,
    false
  );
  assert.equal(
    canDeleteStaffUser(secondSuperAdmin, secondSuperAdmin, [
      superAdmin,
      secondSuperAdmin,
    ]).allowed,
    false
  );

  // Last active Super Admin cannot be demoted, deactivated, or deleted
  const nonPrimaryLastSuperAdmin = { ...secondSuperAdmin };
  assert.equal(
    canChangeStaffRole(superAdmin, nonPrimaryLastSuperAdmin, ROLES.MANAGER, [
      nonPrimaryLastSuperAdmin,
      manager,
    ]).allowed,
    false
  );
  assert.equal(
    canToggleStaffStatus(superAdmin, nonPrimaryLastSuperAdmin, [
      nonPrimaryLastSuperAdmin,
      manager,
    ]).allowed,
    false
  );
  assert.equal(
    canDeleteStaffUser(superAdmin, nonPrimaryLastSuperAdmin, [
      nonPrimaryLastSuperAdmin,
      manager,
    ]).allowed,
    false
  );

  // Primary admin cannot be demoted, deactivated, or deleted even when another Super Admin exists
  assert.equal(
    canChangeStaffRole(secondSuperAdmin, superAdmin, ROLES.MANAGER, [
      superAdmin,
      secondSuperAdmin,
    ]).allowed,
    false
  );
  assert.equal(
    canToggleStaffStatus(secondSuperAdmin, superAdmin, [
      superAdmin,
      secondSuperAdmin,
    ]).allowed,
    false
  );
  assert.equal(
    canDeleteStaffUser(secondSuperAdmin, superAdmin, [
      superAdmin,
      secondSuperAdmin,
    ]).allowed,
    false
  );

  // Valid actions on regular staff succeed
  assert.equal(
    canChangeStaffRole(superAdmin, manager, ROLES.INVENTORY_STAFF, onlyOneSuperAdminList).allowed,
    true
  );
  assert.equal(
    canToggleStaffStatus(superAdmin, manager, onlyOneSuperAdminList).allowed,
    true
  );
  assert.equal(
    canDeleteStaffUser(superAdmin, manager, onlyOneSuperAdminList).allowed,
    true
  );
  assert.equal(canUpdateStaffUser(superAdmin, manager).allowed, true);

  // Staff-only mutations cannot be used to change customer accounts.
  assert.equal(canUpdateStaffUser(superAdmin, customerUser).allowed, false);
  assert.equal(
    canChangeStaffRole(superAdmin, customerUser, ROLES.MANAGER, onlyOneSuperAdminList)
      .allowed,
    false
  );
  assert.equal(
    canToggleStaffStatus(superAdmin, customerUser, onlyOneSuperAdminList).allowed,
    false
  );
  assert.equal(
    canDeleteStaffUser(superAdmin, customerUser, onlyOneSuperAdminList).allowed,
    false
  );
});

runScenario(5, "Passwords are never exposed and staff filters/customer/invoice integrations remain consistent", () => {
  const allUsers = [superAdmin, manager, inventoryStaff, inactiveStaff, customerUser];

  const sanitized = sanitizeUser(superAdmin);
  assert.equal("password" in sanitized, false);

  const staff = getStaffUsers(allUsers);
  assert.equal(staff.length, 4);
  staff.forEach((s) => {
    assert.equal("password" in s, false);
  });

  const activeManagers = filterStaffUsers(staff, {
    roleFilter: ROLES.MANAGER,
    statusFilter: "active",
  });
  assert.equal(activeManagers.length, 1);
  assert.equal(activeManagers[0].email, "manager@example.com");

  // Customer directory excludes all staff roles while preserving customers
  const customers = buildCustomerDirectory(allUsers, []);
  assert.equal(customers.length, 1);
  assert.equal(customers[0].email, "alice@example.com");

  // Invoice access respects role permissions
  const aliceOrder = { id: "ord_1", userEmail: "alice@example.com" };
  assert.equal(canAccessOrderInvoice(aliceOrder, superAdmin), true);
  assert.equal(canAccessOrderInvoice(aliceOrder, manager), true);
  assert.equal(canAccessOrderInvoice(aliceOrder, inventoryStaff), false);
  assert.equal(canAccessOrderInvoice(aliceOrder, inactiveStaff), false);
  assert.equal(canAccessOrderInvoice(aliceOrder, customerUser), true);
});

runScenario(6, "Role-based post-login redirects and return-to-page permission checks", () => {
  // Default redirects without return URL
  assert.equal(getPostLoginRedirect(superAdmin), "/admin");
  assert.equal(getPostLoginRedirect(manager), "/admin");
  assert.equal(getPostLoginRedirect(inventoryStaff), "/admin/products");
  assert.equal(getPostLoginRedirect(customerUser), "/");

  // Generic "/" or auth route as `from` never sends staff to storefront Home or causes login loops
  assert.equal(getPostLoginRedirect(superAdmin, "/"), "/admin");
  assert.equal(getPostLoginRedirect(manager, "/login"), "/admin");
  assert.equal(getPostLoginRedirect(inventoryStaff, "/register"), "/admin/products");
  assert.equal(getPostLoginRedirect(customerUser, "/login"), "/");

  // Permitted return URLs (both string and Location object forms)
  assert.equal(
    getPostLoginRedirect(superAdmin, { pathname: "/admin/settings", search: "?tab=invoice" }),
    "/admin/settings?tab=invoice"
  );
  assert.equal(getPostLoginRedirect(manager, "/admin/orders"), "/admin/orders");
  assert.equal(
    getPostLoginRedirect(manager, "/admin/customers/alice%40example.com"),
    "/admin/customers/alice%40example.com"
  );
  assert.equal(
    getPostLoginRedirect(inventoryStaff, "/admin/products"),
    "/admin/products"
  );
  assert.equal(getPostLoginRedirect(customerUser, "/checkout"), "/checkout");
  assert.equal(
    getPostLoginRedirect(customerUser, { pathname: "/orders/123", search: "" }),
    "/orders/123"
  );

  // Unauthorized return URLs fall back cleanly to the user's role default route
  assert.equal(getPostLoginRedirect(manager, "/admin/users"), "/admin");
  assert.equal(getPostLoginRedirect(manager, "/admin/settings"), "/admin");
  assert.equal(getPostLoginRedirect(inventoryStaff, "/admin"), "/admin/products");
  assert.equal(getPostLoginRedirect(inventoryStaff, "/admin/orders"), "/admin/products");
  assert.equal(getPostLoginRedirect(inventoryStaff, "/admin/users"), "/admin/products");
  assert.equal(getPostLoginRedirect(customerUser, "/admin"), "/");
  assert.equal(getPostLoginRedirect(customerUser, "/admin/products"), "/");
  assert.equal(getPostLoginRedirect(customerUser, "//evil.example.com"), "/");

  // Direct path checks
  assert.equal(canUserAccessPath(superAdmin, "/admin/users"), true);
  assert.equal(canUserAccessPath(manager, "/admin/users"), false);
  assert.equal(canUserAccessPath(inventoryStaff, "/admin/orders/123/invoice"), false);
  assert.equal(canUserAccessPath(manager, "/admin/orders/123/invoice"), true);
});

const passed = results.filter((r) => r.passed).length;
console.log(`\nPassed ${passed}/${results.length} role management unit scenarios.`);
if (passed !== results.length) {
  process.exit(1);
}
