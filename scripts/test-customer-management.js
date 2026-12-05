/* global process */
/**
 * Verification tests for Customer Management utilities.
 */

import assert from "node:assert/strict";
import {
  buildCustomerDirectory,
  computeCustomerStats,
  filterAndSortCustomers,
  getCustomerByIdentifier,
} from "../src/utils/customerUtils.js";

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

const sampleUsers = [
  {
    name: "Admin",
    email: "admin@example.com",
    role: "admin",
  },
  {
    name: "Alice Tesfaye",
    email: "alice@example.com",
    role: "customer",
    createdAt: "2026-11-20T09:00:00.000Z",
  },
  {
    name: "Bob Bekele",
    email: "bob@example.com",
    role: "customer",
    phone: "0911223344",
    createdAt: "2026-11-24T14:00:00.000Z",
  },
  {
    name: "Chaltu Girma",
    email: "chaltu@example.com",
    role: "customer",
    // Legacy user without createdAt or phone
  },
];

const sampleOrders = [
  {
    id: "ord-1",
    date: "2026-11-21T10:00:00.000Z",
    userEmail: "alice@example.com",
    customer: {
      fullName: "Alice Tesfaye",
      phone: "0911000111",
      city: "Addis Ababa",
      address: "Bole",
      email: "alice@example.com",
    },
    items: [{ id: 1, name: "Wireless Headphones", price: 1500, quantity: 2 }],
    subtotal: 3000,
    shippingFee: 100,
    discountAmount: 0,
    total: 3100,
    status: "Delivered",
  },
  {
    id: "ord-2",
    date: "2026-11-22T12:00:00.000Z",
    userEmail: "alice@example.com",
    customer: { fullName: "Alice Tesfaye", phone: "0911000111" },
    items: [{ id: 2, name: "Smart Watch", price: 2500, quantity: 1 }],
    subtotal: 2500,
    shippingFee: 100,
    discountAmount: 0,
    total: 2600,
    status: "Pending",
  },
  {
    id: "ord-3",
    date: "2026-11-23T08:00:00.000Z",
    userEmail: "alice@example.com",
    customer: { fullName: "Alice Tesfaye", phone: "0911000111" },
    items: [{ id: 3, name: "Running Shoes", price: 1800, quantity: 5 }],
    subtotal: 9000,
    shippingFee: 100,
    discountAmount: 0,
    total: 9100,
    status: "Cancelled",
  },
  {
    id: "ord-4",
    date: "2026-11-24T16:00:00.000Z",
    userEmail: "bob@example.com",
    customer: { fullName: "Bob Bekele", phone: "0911223344" },
    items: [{ id: 2, name: "Smart Watch", price: 2500, quantity: 8 }],
    subtotal: 20000,
    shippingFee: 100,
    discountAmount: 0,
    total: 20100,
    status: "Shipped",
  },
  {
    id: "ord-guest",
    date: "2026-11-25T09:00:00.000Z",
    customer: { fullName: "Dawit Guest", email: "dawit@guest.com", phone: "0922334455" },
    items: [{ id: 4, name: "Backpack", price: 1200, quantity: 1 }],
    subtotal: 1200,
    shippingFee: 100,
    discountAmount: 0,
    total: 1300,
    status: "Processing",
  },
  {
    id: "ord-admin-ignore",
    date: "2026-11-25T10:00:00.000Z",
    userEmail: "admin@example.com",
    items: [{ id: 1, name: "Wireless Headphones", price: 1500, quantity: 1 }],
    total: 1600,
    status: "Delivered",
  },
];

runScenario(1, "Directory excludes admin, merges registered & guest orders without duplication", () => {
  const dir = buildCustomerDirectory(sampleUsers, sampleOrders);
  assert.equal(dir.length, 4); // Alice, Bob, Chaltu, Dawit Guest (admin excluded)

  const alice = dir.find((c) => c.email === "alice@example.com");
  assert.ok(alice);
  assert.equal(alice.isRegistered, true);
  assert.equal(alice.phone, "0911000111"); // pulled from latest order
  assert.equal(alice.city, "Addis Ababa");
  assert.equal(alice.status, "Active");

  const chaltu = dir.find((c) => c.email === "chaltu@example.com");
  assert.equal(chaltu.totalOrders, 0);
  assert.equal(chaltu.totalSpent, 0);
  assert.equal(chaltu.phone, "");
  assert.equal(chaltu.registrationDate, null);
  assert.equal(chaltu.status, "Registered");

  const guest = dir.find((c) => c.email === "dawit@guest.com");
  assert.ok(guest);
  assert.equal(guest.isRegistered, false);
  assert.equal(guest.status, "Guest");
});

runScenario(2, "Customer spending and order statistics exclude cancelled orders and include active/delivered", () => {
  const dir = buildCustomerDirectory(sampleUsers, sampleOrders);
  const alice = dir.find((c) => c.email === "alice@example.com");

  assert.equal(alice.totalOrders, 3);
  assert.equal(alice.activeOrders, 2); // Delivered + Pending
  assert.equal(alice.deliveredOrders, 1);
  assert.equal(alice.cancelledOrders, 1);
  // Cancelled 9,100 excluded -> 3,100 + 2,600 = 5,700
  assert.equal(alice.totalSpent, 5700);
  assert.equal(alice.productSpent, 5500);
  assert.equal(alice.averageOrderValue, 5700 / 2);

  // Direct computeCustomerStats on empty/all-cancelled list
  const cancelledOnly = computeCustomerStats([sampleOrders[2]]);
  assert.equal(cancelledOnly.totalOrders, 1);
  assert.equal(cancelledOnly.activeOrders, 0);
  assert.equal(cancelledOnly.totalSpent, 0);
  assert.equal(cancelledOnly.averageOrderValue, 0);
});

runScenario(3, "Search, order/spending filters, and sorting work together", () => {
  const dir = buildCustomerDirectory(sampleUsers, sampleOrders);

  // Search by email
  const byEmail = filterAndSortCustomers(dir, { searchQuery: "dawit@guest" });
  assert.equal(byEmail.length, 1);
  assert.equal(byEmail[0].name, "Dawit Guest");

  // Filter 1+ orders & 5000-20000 spending
  const midSpenders = filterAndSortCustomers(dir, {
    orderFilter: "1+",
    spendingFilter: "5000to20000",
  });
  assert.equal(midSpenders.length, 1);
  assert.equal(midSpenders[0].email, "alice@example.com");

  // Filter 20000+ spending
  const topSpenders = filterAndSortCustomers(dir, { spendingFilter: "20000+" });
  assert.equal(topSpenders.length, 1);
  assert.equal(topSpenders[0].email, "bob@example.com");

  // Sort by highest-spent
  const sortedSpend = filterAndSortCustomers(dir, { sortBy: "highest-spent" });
  assert.deepEqual(
    sortedSpend.map((c) => c.email),
    ["bob@example.com", "alice@example.com", "dawit@guest.com", "chaltu@example.com"]
  );

  // Sort by most-orders
  const sortedOrders = filterAndSortCustomers(dir, { sortBy: "most-orders" });
  assert.equal(sortedOrders[0].email, "alice@example.com");

  // Sort by newest registration
  const sortedNewest = filterAndSortCustomers(dir, { sortBy: "newest" });
  assert.equal(sortedNewest[0].email, "bob@example.com");
  assert.equal(sortedNewest[1].email, "alice@example.com");

  // Sort alphabetically
  const sortedAlpha = filterAndSortCustomers(dir, { sortBy: "name-asc" });
  assert.deepEqual(
    sortedAlpha.map((c) => c.name),
    ["Alice Tesfaye", "Bob Bekele", "Chaltu Girma", "Dawit Guest"]
  );
});

runScenario(4, "Lookup by encoded identifier resolves customer profile and newest-first orders", () => {
  const found = getCustomerByIdentifier(
    sampleUsers,
    sampleOrders,
    encodeURIComponent("ALICE@example.com")
  );
  assert.ok(found);
  assert.equal(found.name, "Alice Tesfaye");
  assert.equal(found.orders.length, 3);
  assert.equal(found.orders[0].id, "ord-3"); // newest first

  const missing = getCustomerByIdentifier(sampleUsers, sampleOrders, "unknown@example.com");
  assert.equal(missing, null);
});

const passed = results.filter((r) => r.passed).length;
console.log(`\nPassed ${passed}/${results.length} customer management unit scenarios.`);
if (passed !== results.length) {
  process.exit(1);
}
