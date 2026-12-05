import { useContext } from "react";
import { useLocation, useParams, Link } from "react-router-dom";
import { AuthContext } from "../contexts/authContext";
import { OrderContext } from "../contexts/orderContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import { hasPermission, PERMISSIONS } from "../utils/rolePermissions";
import { isOrderOwnedByUser } from "../utils/customerUtils";
import { formatStoreCurrency } from "../utils/storeSettingsUtils";
import { normalizeOrderItems } from "../utils/orderItemUtils";
import StatusBadge from "../components/ui/StatusBadge";

function OrderStatus() {
  const { id } = useParams();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  const { orders } = useContext(OrderContext);
  const { settings } = useContext(StoreSettingsContext);

  const matchesOrderId = (candidate) =>
    candidate &&
    candidate.id != null &&
    id != null &&
    String(candidate.id) === String(id);
  const canViewOrder = (candidate) =>
    isOrderOwnedByUser(candidate, user) ||
    hasPermission(user, PERMISSIONS.VIEW_ORDERS);
  const matchingContextOrders = Array.isArray(orders)
    ? orders.filter(matchesOrderId)
    : [];
  const contextOrder = matchingContextOrders.find(canViewOrder);
  const stateOrder =
    matchingContextOrders.length === 0 &&
    matchesOrderId(location.state?.order)
      ? location.state.order
      : null;
  const order =
    contextOrder || (stateOrder && canViewOrder(stateOrder) ? stateOrder : null);

  if (!order) {
    return (
      <div className="mx-auto my-10 max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-[0_20px_50px_rgba(15,23,42,0.10)] sm:p-10">
        <h1 className="mt-5 text-3xl font-black text-slate-950">No order found</h1>
        <Link
          to="/products"
          className="mt-6 inline-flex h-12 items-center justify-center rounded-xl bg-blue-600 px-5 font-black text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700"
        >
          Continue Shopping
        </Link>
      </div>
    );
  }

  const items = normalizeOrderItems(order.items).items;
  const customerName =
    typeof order.customer?.fullName === "string" &&
    order.customer.fullName.trim()
      ? order.customer.fullName
      : "Valued Customer";
  const status =
    typeof order.status === "string" && order.status.trim()
      ? order.status
      : "Pending";
  const trackingSteps = ["Pending", "Processing", "Shipped", "Delivered"];
  const activeTrackingStep = trackingSteps.findIndex(
    (step) => step.toLowerCase() === status.toLowerCase(),
  );
  const isCancelled = status.toLowerCase() === "cancelled";
  const orderTotal =
    order.total != null &&
    order.total !== "" &&
    Number.isFinite(Number(order.total))
      ? formatStoreCurrency(Number(order.total), settings)
      : "Total unavailable";

  return (
    <div className="mx-auto my-10 max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-[0_20px_50px_rgba(15,23,42,0.10)] sm:p-10">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl font-black text-emerald-600">
        ✓
      </div>

      <h1 className="mt-5 text-3xl font-black text-slate-950">
        Order Placed Successfully!
      </h1>

      <p className="mt-3 text-slate-600">
        Thank you for your order, {customerName}.
      </p>
      <StatusBadge variant="info" className="mt-3">
        Order Status: {status}
      </StatusBadge>

      {isCancelled ? (
        <div
          className="my-7 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-left sm:p-6"
          role="status"
        >
          <h2 className="mb-5 text-sm font-black uppercase tracking-wider text-slate-500">
            Order progress
          </h2>
          <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
            This order has been cancelled and will not proceed to delivery.
          </p>
        </div>
      ) : activeTrackingStep >= 0 ? (
        <section
          className="my-7 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-left sm:p-6"
          aria-label="Order progress"
        >
          <h2 className="mb-5 text-sm font-black uppercase tracking-wider text-slate-500">
            Order progress
          </h2>
          <ol className="grid grid-cols-4 gap-2">
            {trackingSteps.map((step, index) => {
              const isComplete = index < activeTrackingStep;
              const isCurrent = index === activeTrackingStep;
              return (
                <li
                  className={`relative flex flex-col items-center gap-2 text-center text-xs font-semibold ${
                    isCurrent ? "text-blue-700" : "text-slate-600"
                  }`}
                  key={step}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  <span
                    className={`z-10 flex h-9 w-9 items-center justify-center rounded-full border-2 font-black ${
                      isComplete
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : isCurrent
                          ? "border-blue-600 bg-blue-50 text-blue-700 ring-4 ring-blue-100"
                          : "border-slate-200 bg-white text-slate-600"
                    }`}
                    aria-hidden="true"
                  >
                    {isComplete ? "✓" : index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      <h2 className="mt-6 font-black text-slate-950">Order Summary</h2>

      {items.map((entry) => {
        if (!entry.valid) {
          return (
            <p
              className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700"
              key={entry.key}
            >
              Item details unavailable
            </p>
          );
        }
        const item = entry.item;
        const itemKey = entry.key;

        const sizeValue = item.selectedVariant?.size ?? item.size;
        const colorValue = item.selectedVariant?.color ?? item.color;
        const size =
          typeof sizeValue === "string" || typeof sizeValue === "number"
            ? String(sizeValue)
            : "";
        const color =
          typeof colorValue === "string" || typeof colorValue === "number"
            ? String(colorValue)
            : "";
        const total = item.price * item.quantity;
        const lineTotal = Number.isFinite(total)
          ? formatStoreCurrency(total, settings)
          : "Price unavailable";

        return (
          <div
            className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700"
            key={itemKey}
          >
            <div className="flex min-w-0 flex-col items-start">
              <span>
                {item.name} × {item.quantity}
              </span>
              {(size || color) && (
                <div className="flex flex-wrap gap-2">
                  {size && (
                    <span className="order-variant-pill">
                      Size: <strong>{size}</strong>
                    </span>
                  )}
                  {color && (
                    <span className="order-variant-pill">
                      Color: <strong>{color}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>
            <span>{lineTotal}</span>
          </div>
        );
      })}

      <hr className="my-5 border-slate-200" />

      <h3 className="mt-6 font-black text-slate-950">Total: {orderTotal}</h3>

      <Link
        to="/products"
        className="mt-6 inline-flex h-12 items-center justify-center rounded-xl bg-blue-600 px-5 font-black text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700"
      >
        Continue Shopping
      </Link>
    </div>
  );
}

export default OrderStatus;
