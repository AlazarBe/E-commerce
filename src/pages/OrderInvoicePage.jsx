import { useContext } from "react";
import { Link, useParams } from "react-router-dom";
import { OrderContext } from "../contexts/orderContext";
import { AuthContext } from "../contexts/authContext";
import { canAccessOrderInvoice } from "../utils/invoiceUtils";
import OrderInvoice from "../components/OrderInvoice";

function OrderInvoicePage({ isAdminView = false }) {
  const { id } = useParams();
  const { orders } = useContext(OrderContext);
  const { user } = useContext(AuthContext);

  const matchedOrder = Array.isArray(orders)
    ? orders.find((item) => String(item.id) === String(id))
    : null;

  const isAuthorized = canAccessOrderInvoice(matchedOrder, user);
  const backTo = isAdminView
    ? "/admin/orders"
    : matchedOrder && isAuthorized
    ? `/orders/${matchedOrder.id}`
    : "/orders";
  const backLabel = isAdminView
    ? "← Back to Manage Orders"
    : matchedOrder && isAuthorized
    ? "← Back to Order Details"
    : "← Back to My Orders";

  if (!matchedOrder || !isAuthorized) {
    return (
      <div className="invoice-page ds-page">
        <section className="invoice-not-found">
          <h1>Invoice Not Available</h1>
          <p>
            {matchedOrder
              ? "You do not have permission to view the invoice for this order."
              : "We could not find an order matching this invoice link."}
          </p>
          <Link
            to={isAdminView ? "/admin/orders" : "/orders"}
            className="invoice-not-found-link"
          >
            {isAdminView ? "← Back to Manage Orders" : "← Back to My Orders"}
          </Link>
        </section>
      </div>
    );
  }

  return (
    <OrderInvoice
      order={matchedOrder}
      backTo={backTo}
      backLabel={backLabel}
    />
  );
}

export default OrderInvoicePage;
