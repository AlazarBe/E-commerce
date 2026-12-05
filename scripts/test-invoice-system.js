/* global process */
/**
 * Verification tests for the Order Invoice & Receipt System utilities.
 */

import assert from "node:assert/strict";
import {
  canAccessOrderInvoice,
  formatCurrency,
  getInvoiceNumber,
  getOrderFinancials,
  getOrderPaymentMeta,
  STORE_INFO,
} from "../src/utils/invoiceUtils.js";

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

runScenario(1, "New order gets stable invoice number and store info", () => {
  const newOrder = {
    id: "550e8400-e29b-41d4-a716-446655440000",
    date: "2026-11-25T10:15:00.000Z",
    userEmail: "alice@example.com",
    customer: { fullName: "Alice", email: "alice@example.com", phone: "0911000000", city: "Addis Ababa", address: "Bole" },
    items: [{ id: 1, name: "Wireless Headphones", price: 1500, quantity: 2 }],
    subtotal: 3000,
    shippingFee: 100,
    discountAmount: 0,
    couponCode: null,
    total: 3100,
    status: "Pending",
  };
  const inv1 = getInvoiceNumber(newOrder);
  const inv2 = getInvoiceNumber({ ...newOrder });
  assert.ok(inv1.startsWith("INV-20261125-"));
  assert.equal(inv1, inv2);
  assert.equal(STORE_INFO.name, "My Store");
});

runScenario(2, "Legacy order without invoiceNumber or breakdown fields works deterministically", () => {
  const legacyOrder = {
    id: "legacy_ord_001",
    customer: { name: "Bob Jones", email: "bob@example.com" },
    items: [{ id: 1, name: "Wireless Headphones", price: 1500, quantity: 2 }],
    total: 3000,
    status: "Delivered",
  };
  const invA = getInvoiceNumber(legacyOrder);
  const invB = getInvoiceNumber(legacyOrder);
  assert.equal(invA, invB);
  assert.ok(invA.startsWith("INV-00000000-"));

  const financials = getOrderFinancials(legacyOrder);
  assert.equal(financials.subtotal, 3000);
  assert.equal(financials.shippingFee, 0);
  assert.equal(financials.discountAmount, 0);
  assert.equal(financials.total, 3000);
});

runScenario(3, "Variant items, shipping fee, and coupon discounts use stored order values", () => {
  const variantDiscountOrder = {
    id: "ord_var_discount",
    date: "2026-11-20T08:00:00.000Z",
    userEmail: "alice@example.com",
    items: [
      {
        id: 103,
        name: "Premium Cotton T-Shirt",
        price: 850,
        quantity: 2,
        selectedVariant: { id: "v_s_blk", size: "Small", color: "Black", stock: 10 },
      },
      {
        id: 104,
        name: "Casual Cap",
        price: 300,
        quantity: 1,
        size: "M",
        color: "Navy",
      },
    ],
    subtotal: 2000,
    shippingFee: 100,
    discountAmount: 400,
    couponCode: "SAVE20",
    total: 1700,
    status: "Processing",
  };
  const fin = getOrderFinancials(variantDiscountOrder);
  assert.equal(fin.items[0].size, "Small");
  assert.equal(fin.items[0].color, "Black");
  assert.equal(fin.items[0].lineSubtotal, 1700);
  assert.equal(fin.items[1].size, "M");
  assert.equal(fin.items[1].color, "Navy");
  assert.equal(fin.subtotal, 2000);
  assert.equal(fin.shippingFee, 100);
  assert.equal(fin.discountAmount, 400);
  assert.equal(fin.couponCode, "SAVE20");
  assert.equal(fin.total, 1700);
  assert.equal(formatCurrency(fin.total), "1,700 Birr");
});

runScenario(4, "Invoice vs Receipt distinction never fakes payment confirmation", () => {
  const codOrder = {
    id: "ord_1",
    status: "Delivered",
    paymentMethod: "Cash on Delivery (COD)",
  };
  const codMeta = getOrderPaymentMeta(codOrder);
  assert.equal(codMeta.isPaid, false);
  assert.equal(codMeta.documentType, "Invoice");
  assert.equal(codMeta.documentTitle, "Order Invoice");
  assert.equal(codMeta.paymentMethod, "Cash on Delivery (COD)");
  assert.match(codMeta.paymentStatusLabel, /not confirmed/i);

  const legacyMeta = getOrderPaymentMeta({ id: "legacy_order" });
  assert.equal(legacyMeta.paymentMethod, "Not recorded");
  assert.match(legacyMeta.paymentStatusLabel, /not confirmed/i);
  assert.doesNotMatch(legacyMeta.notice, /collected upon delivery/i);

  const cancelledOrder = { id: "ord_2", status: "Cancelled", isPaid: true };
  const cancelledMeta = getOrderPaymentMeta(cancelledOrder);
  assert.equal(cancelledMeta.isPaid, false);
  assert.equal(cancelledMeta.documentType, "Invoice");

  const paidOrder = {
    id: "ord_3",
    status: "Delivered",
    paymentStatus: "paid",
    paymentConfirmedAt: "2026-11-25T11:00:00.000Z",
  };
  const paidMeta = getOrderPaymentMeta(paidOrder);
  assert.equal(paidMeta.isPaid, true);
  assert.equal(paidMeta.documentType, "Receipt");
  assert.equal(paidMeta.documentTitle, "Payment Receipt");
});

runScenario(5, "Customer access restrictions and admin full access enforced", () => {
  const aliceOrder = { id: "ord_a", userEmail: "alice@example.com" };
  const legacyBobOrder = { id: "ord_b", customer: { email: "bob@example.com" } };
  const alice = { email: "alice@example.com", role: "customer" };
  const bob = { email: "bob@example.com", role: "customer" };
  const admin = { email: "admin@example.com", role: "admin" };

  assert.equal(canAccessOrderInvoice(aliceOrder, alice), true);
  assert.equal(canAccessOrderInvoice(aliceOrder, bob), false);
  assert.equal(canAccessOrderInvoice(legacyBobOrder, bob), true);
  assert.equal(canAccessOrderInvoice(legacyBobOrder, alice), false);
  assert.equal(canAccessOrderInvoice(aliceOrder, admin), true);
  assert.equal(canAccessOrderInvoice(legacyBobOrder, admin), true);
  assert.equal(canAccessOrderInvoice(aliceOrder, null), false);
});

const passed = results.filter((r) => r.passed).length;
console.log(`\nPassed ${passed}/${results.length} invoice system unit scenarios.`);
if (passed !== results.length) {
  process.exit(1);
}
