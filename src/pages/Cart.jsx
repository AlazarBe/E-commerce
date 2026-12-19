import { useContext } from "react";
import { Link } from "react-router-dom";
import { CartContext } from "../contexts/cartContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import ProductImage from "../components/ProductImage";
import {
  calculateCheckoutShipping,
  checkMinimumOrderAmount,
  formatStoreCurrency,
} from "../utils/storeSettingsUtils";
import EmptyState from "../components/ui/EmptyState";

function Cart() {
  const { cart, removeFromCart, increaseQuantity, decreaseQuantity } =
    useContext(CartContext);
  const { settings } = useContext(StoreSettingsContext);
  const subtotal = cart.reduce(
    (total, item) => total + item.price * item.quantity,
    0,
  );

  const {
    shippingFee,
    isFreeShippingApplied,
    amountRemainingForFreeShipping,
  } = calculateCheckoutShipping(subtotal, cart.length, settings);
  const { belowMinimum, minimumAmount, remainingAmount } =
    checkMinimumOrderAmount(subtotal, settings);
  const total = subtotal + shippingFee;
  return (
    <main className="ds-page">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">YOUR BAG</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Shopping Cart</h1>
          <p className="mt-2 text-sm text-slate-500">
            Review your items and get ready to check out.
          </p>
        </div>
        {cart.length > 0 && (
          <span className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-600">
            {cart.reduce((count, item) => count + item.quantity, 0)} items
          </span>
        )}
      </header>

      {cart.length === 0 ? (
        <EmptyState
          className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center"
          icon={<span className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-3xl">🛍</span>}
          title="Your cart is waiting"
          description="Looks like you haven’t added anything to your cart yet."
          action={
            <Link to="/products" className="inline-flex h-11 items-center justify-center rounded-lg bg-blue-600 px-5 text-sm font-bold text-white transition hover:bg-blue-700">
              Explore products
            </Link>
          }
        />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,0.8fr)]">
          <section className="space-y-4" aria-labelledby="cart-items-heading">
            <h2 id="cart-items-heading" className="sr-only">
              Items in your cart
            </h2>
            {cart.map((item) => {
              const itemKey =
                item.cartItemId ||
                (item.selectedVariant
                  ? `${item.id}-${item.selectedVariant.id}`
                  : String(item.id));

              const hasVariantInfo =
                item.selectedVariant || item.size || item.color;

              return (
                <article className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row" key={itemKey}>
                  <div className="product-image-surface h-28 w-full shrink-0 overflow-hidden rounded-lg bg-slate-100 sm:h-28 sm:w-28">
                    <ProductImage className="h-full w-full object-cover" src={item.image} alt={item.name} />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-4">
                    <div className="flex flex-wrap justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-slate-950">{item.name}</h3>
                        {hasVariantInfo && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {(item.selectedVariant?.size || item.size) && (
                              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                                Size: <strong className="font-bold text-slate-800">{item.selectedVariant?.size || item.size}</strong>
                              </span>
                            )}
                            {(item.selectedVariant?.color || item.color) && (
                              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                                Color: <strong className="font-bold text-slate-800">{item.selectedVariant?.color || item.color}</strong>
                              </span>
                            )}
                          </div>
                        )}
                        <p className="mt-2 text-sm text-slate-500">
                          {formatStoreCurrency(item.price, settings)}
                        </p>
                      </div>
                      <p className="font-bold text-slate-950">
                        {formatStoreCurrency(item.price * item.quantity, settings)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div
                        className="inline-flex h-10 items-center overflow-hidden rounded-lg border border-slate-200"
                        aria-label={`Quantity: ${item.quantity}`}
                      >
                        <button
                          type="button"
                          className="h-full w-10 bg-white text-lg text-slate-700 transition hover:bg-slate-50"
                          aria-label={`Decrease quantity of ${item.name}`}
                          onClick={() => decreaseQuantity(itemKey)}
                        >
                          −
                        </button>
                        <span className="min-w-8 text-center text-sm font-bold text-slate-800">{item.quantity}</span>
                        <button
                          type="button"
                          className="h-full w-10 bg-white text-lg text-slate-700 transition hover:bg-slate-50"
                          aria-label={`Increase quantity of ${item.name}`}
                          onClick={() => increaseQuantity(itemKey)}
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        className="text-sm font-bold text-rose-600 transition hover:text-rose-700 hover:underline"
                        onClick={() => removeFromCart(itemKey)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          <aside className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-6">
            <h2 className="mb-5 text-lg font-black text-slate-950">Order summary</h2>

            <div className="flex justify-between gap-3 py-2 text-sm text-slate-600">
              <span>Subtotal</span>
              <span>{formatStoreCurrency(subtotal, settings)}</span>
            </div>
            <div className="flex justify-between gap-3 py-2 text-sm text-slate-600">
              <span>Shipping</span>
              <span>
                {isFreeShippingApplied
                  ? `Free (${formatStoreCurrency(0, settings)})`
                  : formatStoreCurrency(shippingFee, settings)}
              </span>
            </div>

            <p className="mt-2 rounded-lg bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-800">
              {isFreeShippingApplied
                ? "Free shipping threshold reached for this order."
                : amountRemainingForFreeShipping > 0
                  ? `Add ${formatStoreCurrency(amountRemainingForFreeShipping, settings)} more to qualify for free shipping.`
                  : "Shipping is calculated using store shipping settings."}
            </p>

            {belowMinimum && (
              <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
                Minimum order amount is {formatStoreCurrency(minimumAmount, settings)} (add{" "}
                {formatStoreCurrency(remainingAmount, settings)} more).
              </p>
            )}

            <div className="mt-4 flex justify-between border-t border-slate-200 pt-4 text-base font-black text-slate-950">
              <span>Total</span>
              <strong>{formatStoreCurrency(total, settings)}</strong>
            </div>

            <Link to="/checkout" className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-lg bg-blue-600 px-5 text-sm font-black text-white transition hover:bg-blue-700">
              Proceed to Checkout
            </Link>
            <p className="mt-3 text-center text-xs text-slate-500">
              Your order total includes shipping.
            </p>
          </aside>
        </div>
      )}
    </main>
  );
}

export default Cart;
