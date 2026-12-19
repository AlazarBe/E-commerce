import { useContext, useMemo, useRef, useState } from "react";
import { CartContext } from "../contexts/cartContext";
import { OrderContext } from "../contexts/orderContext";
import { AuthContext } from "../contexts/authContext";
import { ProductContext } from "../contexts/productContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import { Link, useNavigate } from "react-router-dom";
import coupons from "../data/coupons";
import { getInvoiceNumber } from "../utils/invoiceUtils";
import { formatStoreCurrency } from "../utils/storeSettingsUtils";
import { isCustomerBlockedFromCheckout } from "../utils/customerUtils";
import { isUserActive } from "../utils/rolePermissions";
import {
  buildOrderItemsFromValidated,
  calculateCheckoutTotals,
  validateCheckoutCart,
} from "../utils/checkoutUtils";

function Checkout() {
  const { cart, setCart } = useContext(CartContext);
  const { addOrder } = useContext(OrderContext);
  const { user, users = [], customerLifecycle } = useContext(AuthContext);
  const { products = [], deductStockForOrder } = useContext(ProductContext);
  const { settings } = useContext(StoreSettingsContext);
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    fullName: "",
    phone: "",
    email: "",
    city: "",
    address: "",
  });

  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [checkoutFeedback, setCheckoutFeedback] = useState(null);
  const checkoutSubmissionRef = useRef(false);

  const liveValidation = useMemo(
    () => validateCheckoutCart(cart, products),
    [cart, products]
  );

  const {
    subtotal,
    shippingFee,
    isFreeShippingApplied,
    amountRemainingForFreeShipping,
    belowMinimum,
    minimumAmount,
    remainingAmount,
    discountAmount,
    total,
  } = useMemo(
    () => calculateCheckoutTotals(cart, settings, appliedCoupon),
    [cart, settings, appliedCoupon]
  );

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prevData) => ({
      ...prevData,
      [name]: value,
    }));
  };

  const syncCartWithLivePrices = (validationResult) => {
    if (!validationResult || validationResult.hasBlockingErrors) return;
    setCart(validationResult.validatedItems);
  };

  const formatPriceChangeSummary = (priceChanges) =>
    priceChanges
      .map(
        (pc) =>
          `${pc.name}: ${formatStoreCurrency(pc.oldPrice, settings)} → ${formatStoreCurrency(pc.newPrice, settings)}`
      )
      .join("; ");

  const handleReviewUpdatedPrices = () => {
    const freshValidation = validateCheckoutCart(cart, products);
    if (freshValidation.hasBlockingErrors) {
      setCheckoutFeedback({
        type: "error",
        title: "Some items in your cart need attention",
        messages: freshValidation.errors.map((err) => err.message),
      });
      return;
    }

    if (freshValidation.hasPriceChanges) {
      syncCartWithLivePrices(freshValidation);
      setCheckoutFeedback({
        type: "warning",
        title: "Prices updated — please review before placing your order",
        messages: freshValidation.priceChanges.map(
          (pc) =>
            `${pc.name} changed from ${formatStoreCurrency(pc.oldPrice, settings)} to ${formatStoreCurrency(pc.newPrice, settings)}.`
        ),
      });
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    if (user && !isUserActive(user)) {
      setCheckoutFeedback({
        type: "error",
        title: "Account unavailable for checkout",
        messages: [
          "This customer account has been deactivated or archived and cannot place new orders.",
        ],
      });
      return;
    }

    const checkoutEligibility = isCustomerBlockedFromCheckout(
      user?.email || formData.email,
      users,
      customerLifecycle
    );
    if (checkoutEligibility.blocked) {
      setCheckoutFeedback({
        type: "error",
        title: "Account unavailable for checkout",
        messages: [checkoutEligibility.reason],
      });
      return;
    }

    const validation = validateCheckoutCart(cart, products);

    if (validation.hasBlockingErrors) {
      setCheckoutFeedback({
        type: "error",
        title: "Unable to place order",
        messages: validation.errors.map((err) => err.message),
      });
      return;
    }

    if (validation.hasPriceChanges) {
      syncCartWithLivePrices(validation);
      setCheckoutFeedback({
        type: "warning",
        title: "Prices have changed — please review your updated order total",
        messages: [
          `Updated prices: ${formatPriceChangeSummary(validation.priceChanges)}.`,
          "Your cart and order summary have been updated. Please review the new total and click Place Order again to confirm.",
        ],
      });
      return;
    }

    const recalculated = calculateCheckoutTotals(
      validation.validatedItems,
      settings,
      appliedCoupon
    );

    if (recalculated.belowMinimum) {
      setCheckoutFeedback({
        type: "error",
        title: "Minimum order amount not met",
        messages: [
          `Minimum order amount is ${formatStoreCurrency(recalculated.minimumAmount, settings)}. Please add ${formatStoreCurrency(recalculated.remainingAmount, settings)} more to place your order.`,
        ],
      });
      return;
    }

    if (checkoutSubmissionRef.current) return;

    const orderItems = buildOrderItemsFromValidated(validation.validatedItems);
    const baseOrder = {
      id: crypto.randomUUID(),
      date: new Date().toISOString(),
      userEmail: user?.email || formData.email || "",

      customer: formData,
      items: orderItems,

      subtotal: recalculated.subtotal,
      shippingFee: recalculated.shippingFee,
      discountAmount: recalculated.discountAmount,
      couponCode: appliedCoupon ? appliedCoupon.code : null,
      total: recalculated.total,
      status: "Pending",
    };

    const order = {
      ...baseOrder,
      invoiceNumber: getInvoiceNumber(baseOrder, settings.invoicePrefix),
    };

    checkoutSubmissionRef.current = true;
    if (typeof deductStockForOrder === "function") {
      const stockResult = deductStockForOrder(orderItems);
      if (stockResult && stockResult.success === false) {
        checkoutSubmissionRef.current = false;
        setCheckoutFeedback({
          type: "error",
          title: "Unable to reserve inventory",
          messages: [
            stockResult.message || "One or more items are no longer available in the requested quantity.",
          ],
        });
        return;
      }
    }

    setCheckoutFeedback(null);
    addOrder(order);
    navigate(`/order-success/${encodeURIComponent(order.id)}`, {
      state: { order },
    });
    setCart([]);
  };

  const applyCoupon = () => {
    const foundCoupon = coupons.find((coupon) => coupon.code === couponCode.trim().toUpperCase() && coupon.active)
    if (!foundCoupon) {
      alert("Invalid Coupon Code")
      setAppliedCoupon(null)
      return
    }

    setAppliedCoupon(foundCoupon)
    alert("Coupon Applied Successfully")
  }

  return (
    <main className="ds-page">
      <h1 className="mb-6 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Checkout</h1>

      {checkoutFeedback && (
        <div
          role={checkoutFeedback.type === "error" ? "alert" : "status"}
          className={`mb-5 rounded-xl border p-4 ${
            checkoutFeedback.type === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          <strong className="block font-bold">
            {checkoutFeedback.title}
          </strong>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {checkoutFeedback.messages.map((msg, idx) => (
              <li key={idx}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {cart.length > 0 && liveValidation.hasBlockingErrors && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"
        >
          <strong className="mb-2 block font-bold">
            Cart availability issues detected
          </strong>
          <ul className="mb-3 list-disc space-y-1 pl-5 text-sm">
            {liveValidation.errors.map((err, idx) => (
              <li key={err.itemKey || idx}>{err.message}</li>
            ))}
          </ul>
          <Link
            to="/cart"
            className="text-sm font-bold text-red-800 underline hover:text-red-950"
          >
            Return to Cart to update items →
          </Link>
        </div>
      )}

      {cart.length > 0 &&
        !liveValidation.hasBlockingErrors &&
        liveValidation.hasPriceChanges && (
          <div
            role="status"
            className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900"
          >
            <strong className="mb-2 block font-bold">
              Product prices have changed since you added them to your cart
            </strong>
            <ul className="mb-3 list-disc space-y-1 pl-5 text-sm">
              {liveValidation.priceChanges.map((pc) => (
                <li key={pc.itemKey}>
                  {pc.name}: {formatStoreCurrency(pc.oldPrice, settings)} →{" "}
                  <strong>{formatStoreCurrency(pc.newPrice, settings)}</strong>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={handleReviewUpdatedPrices}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-amber-300 bg-white px-4 text-sm font-bold text-amber-900 transition hover:bg-amber-100"
            >
              Update Cart to Current Prices
            </button>
          </div>
        )}

      <div className="grid w-full min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="mb-5 text-lg font-black text-slate-950">Delivery Information</h2>

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="mb-1.5 block text-sm font-bold text-slate-800" htmlFor="checkout-full-name">Full Name</label>
              <input
                id="checkout-full-name"
                type="text"
                name="fullName"
                value={formData.fullName}
                onChange={handleChange}
                placeholder="Enter your full name"
                required
                className="h-12 w-full rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-500 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-bold text-slate-800" htmlFor="checkout-phone">Phone Number</label>
              <input
                id="checkout-phone"
                type="tel"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                placeholder="Enter your phone number"
                required
                className="h-12 w-full rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-500 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-bold text-slate-800" htmlFor="checkout-email">Email Address</label>
              <input
                id="checkout-email"
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="Enter your email"
                required
                className="h-12 w-full rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-500 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-bold text-slate-800" htmlFor="checkout-city">City</label>
              <input
                id="checkout-city"
                type="text"
                name="city"
                value={formData.city}
                onChange={handleChange}
                placeholder="Enter your city"
                required
                className="h-12 w-full rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-500 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-bold text-slate-800" htmlFor="checkout-address">Delivery Address</label>
              <textarea
                id="checkout-address"
                name="address"
                value={formData.address}
                onChange={handleChange}
                placeholder="Enter your full delivery address"
                required
                className="min-h-28 w-full resize-y rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-500 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </div>
            {belowMinimum && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                Minimum order amount is {formatStoreCurrency(minimumAmount, settings)}. Add{" "}
                {formatStoreCurrency(remainingAmount, settings)} more to proceed.
              </p>
            )}
            <button
              type="submit"
              className="inline-flex h-12 w-full items-center justify-center rounded-lg bg-blue-600 px-5 text-sm font-black text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600"
              disabled={belowMinimum || cart.length === 0 || liveValidation.hasBlockingErrors}
            >
              Place Order
            </button>
          </form>
        </section>
        <aside className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:sticky lg:top-6">
          <h2 className="mb-4 text-lg font-black text-slate-950">Order Summary</h2>

          {cart.map((item) => {
            const itemKey =
              item.cartItemId ||
              (item.selectedVariant
                ? `${item.id}-${item.selectedVariant.id}`
                : String(item.id));
            const hasVariantInfo =
              item.selectedVariant || item.size || item.color;
            const sizeStr = item.selectedVariant?.size || item.size;
            const colorStr = item.selectedVariant?.color || item.color;
            const itemError = liveValidation.errors.find((err) => err.itemKey === itemKey);
            const itemPriceChange = liveValidation.priceChanges.find(
              (pc) => pc.itemKey === itemKey
            );

            return (
              <div className="flex justify-between gap-4 border-b border-slate-100 py-3 last:border-0" key={itemKey}>
                <div>
                  <h4 className="font-bold text-slate-900">{item.name}</h4>
                  {hasVariantInfo && (
                    <p className="mt-1 text-xs text-slate-500">
                      {[sizeStr && `Size: ${sizeStr}`, colorStr && `Color: ${colorStr}`]
                        .filter(Boolean)
                        .join(" • ")}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-slate-500">Quantity: {item.quantity}</p>
                  {itemError && (
                    <p className="mt-1 text-xs font-semibold text-red-700">
                      {itemError.message}
                    </p>
                  )}
                  {itemPriceChange && (
                    <p className="mt-1 text-xs font-semibold text-amber-700">
                      Current price: {formatStoreCurrency(itemPriceChange.newPrice, settings)} (was{" "}
                      {formatStoreCurrency(itemPriceChange.oldPrice, settings)})
                    </p>
                  )}
                </div>
                <p className="shrink-0 text-sm font-bold text-slate-900">{formatStoreCurrency(item.price * item.quantity, settings)}</p>
              </div>
            );
          })}
          <hr className="my-4 border-slate-200" />

          <div>
            <p className="flex justify-between py-1 text-sm text-slate-600"><span>Subtotal:</span><span>{formatStoreCurrency(subtotal, settings)}</span></p>
            <p className="flex justify-between py-1 text-sm text-slate-600">
              <span>
              Shipping:{" "}
              {isFreeShippingApplied
                ? `Free (${formatStoreCurrency(0, settings)})`
                : formatStoreCurrency(shippingFee, settings)}
              </span>
            </p>
            {amountRemainingForFreeShipping > 0 && (
              <p className="mt-2 rounded-lg bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-800">
                Add {formatStoreCurrency(amountRemainingForFreeShipping, settings)} more for free shipping!
              </p>
            )}
            <div className="mt-5 border-t border-slate-200 pt-4">
              <h3 className="mb-2 text-sm font-bold text-slate-800">Have a coupon?</h3>

              <div className="flex gap-2">
                <input
                  id="checkout-coupon-code"
                  type="text"
                  placeholder="Enter coupon code"
                  aria-label="Coupon code"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-500 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />

                <button className="h-10 rounded-lg bg-slate-900 px-4 text-sm font-bold text-white transition hover:bg-slate-700" type="button" onClick={applyCoupon}>
                  Apply
                </button>
              </div>
            </div>
            {appliedCoupon && (
              <div className="mt-3 flex justify-between text-sm font-semibold text-emerald-700">
                <span>Discount ({appliedCoupon.code})</span>
                <span>-{formatStoreCurrency(discountAmount, settings)}</span>
              </div>
            )}


            <h3 className="mt-4 flex justify-between border-t border-slate-200 pt-4 text-base font-black text-slate-950"><span>Total</span><span>{formatStoreCurrency(total, settings)}</span></h3>
          </div>
        </aside>
      </div>
    </main>
  );
}

export default Checkout;
