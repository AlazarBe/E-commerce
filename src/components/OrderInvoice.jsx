import { useContext } from "react";
import { Link } from "react-router-dom";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import ProductImage from "./ProductImage";
import {
  buildInvoiceStoreInfo,
  formatCurrency,
  getInvoiceNumber,
  getOrderFinancials,
  getOrderPaymentMeta,
} from "../utils/invoiceUtils";
import { formatStoreDate } from "../utils/storeSettingsUtils";
import "./OrderInvoice.css";

function formatDisplayTime(dateString, locale = "en-US") {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return date.toLocaleTimeString(locale, {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  }
}

/**
 * Reusable printable invoice/receipt document component shared across
 * customer and admin invoice views.
 */
function OrderInvoice({ order, backTo = "/orders", backLabel = "← Back to Orders" }) {
  const { settings } = useContext(StoreSettingsContext);
  const storeInfo = buildInvoiceStoreInfo(settings);

  const invoiceNumber = getInvoiceNumber(order, storeInfo.invoicePrefix);
  const paymentMeta = getOrderPaymentMeta(order);
  const { items, subtotal, shippingFee, discountAmount, couponCode, total } =
    getOrderFinancials(order);

  const customerName =
    order.customer?.fullName || order.customer?.name || "Customer";
  const customerEmail = order.customer?.email || order.userEmail || "";
  const customerPhone = order.customer?.phone || "";
  const customerAddress = order.customer?.address || "";
  const customerCity = order.customer?.city || "";
  const orderStatus = order.status || "Pending";
  const orderDate = formatStoreDate(order.date, settings);
  const orderTime = formatDisplayTime(order.date, settings.locale);

  return (
    <div className="invoice-page">
      <div className="invoice-toolbar no-print">
        <div className="invoice-toolbar-left">
          <Link to={backTo} className="invoice-back-link">
            {backLabel}
          </Link>
          <span
            className={`invoice-doc-type-badge ${
              paymentMeta.isPaid ? "is-receipt" : "is-invoice"
            }`}
          >
            {paymentMeta.documentType}
          </span>
        </div>

        <div className="invoice-toolbar-actions">
          <span className="invoice-print-hint">
            Choose &ldquo;Save as PDF&rdquo; in the print dialog to save a PDF copy
          </span>
          <button
            type="button"
            className="invoice-print-btn"
            onClick={() => window.print()}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
            Print Invoice
          </button>
        </div>
      </div>

      <article className="invoice-sheet" aria-label={`${paymentMeta.documentTitle} ${invoiceNumber}`}>
        {/* Store & Document Header */}
        <header className="invoice-header">
          <div className="invoice-brand">
            <div className="invoice-brand-identity">
              {storeInfo.logo && (
                <img
                  src={storeInfo.logo}
                  alt={`${storeInfo.name} logo`}
                  className="invoice-store-logo"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              )}
              <div>
                <h1 className="invoice-store-name">{storeInfo.name}</h1>
                {storeInfo.tagline && (
                  <p className="invoice-store-tagline">{storeInfo.tagline}</p>
                )}
              </div>
            </div>
            {storeInfo.showStoreInfoOnInvoice && (
              <div className="invoice-store-contact">
                {storeInfo.address && <span>{storeInfo.address}</span>}
                <span>
                  {[storeInfo.email, storeInfo.phone].filter(Boolean).join(" · ")}
                </span>
              </div>
            )}
          </div>

          <div className="invoice-meta-box">
            <p className="invoice-doc-heading">{paymentMeta.documentTitle}</p>
            <dl className="invoice-meta-list">
              <div className="invoice-meta-row">
                <dt>Invoice No.</dt>
                <dd className="invoice-number-value">{invoiceNumber}</dd>
              </div>
              <div className="invoice-meta-row">
                <dt>Invoice Date</dt>
                <dd>{orderDate}</dd>
              </div>
              <div className="invoice-meta-row">
                <dt>Order ID</dt>
                <dd className="invoice-order-id">{order.id}</dd>
              </div>
              <div className="invoice-meta-row">
                <dt>Order Status</dt>
                <dd>
                  <span
                    className={`invoice-status-pill status-${orderStatus.toLowerCase()}`}
                  >
                    {orderStatus}
                  </span>
                </dd>
              </div>
            </dl>
          </div>
        </header>

        {/* Customer & Payment Information */}
        <section className="invoice-parties-grid" aria-label="Billing and Order Details">
          <div className="invoice-info-block">
            <h2>Customer &amp; Delivery Details</h2>
            <p className="invoice-customer-name">{customerName}</p>
            {customerAddress && <p>{customerAddress}</p>}
            {customerCity && <p>{customerCity}</p>}
            {customerPhone && <p>Phone: {customerPhone}</p>}
            {customerEmail && <p>Email: {customerEmail}</p>}
          </div>

          <div className="invoice-info-block">
            <h2>Payment &amp; Fulfillment</h2>
            <div className="invoice-detail-kv">
              <span>Document Type</span>
              <strong>{paymentMeta.documentType}</strong>
            </div>
            <div className="invoice-detail-kv">
              <span>Payment Status</span>
              <strong
                className={
                  paymentMeta.isPaid
                    ? "payment-status-paid"
                    : orderStatus === "Cancelled"
                    ? "payment-status-cancelled"
                    : "payment-status-unpaid"
                }
              >
                {paymentMeta.paymentStatusLabel}
              </strong>
            </div>
            <div className="invoice-detail-kv">
              <span>Payment Method</span>
              <strong>{paymentMeta.paymentMethod}</strong>
            </div>
            {orderTime && (
              <div className="invoice-detail-kv">
                <span>Order Placed</span>
                <strong>
                  {orderDate} at {orderTime}
                </strong>
              </div>
            )}
          </div>
        </section>

        {/* Line Items Table */}
        <section className="invoice-items-section" aria-label="Purchased Products">
          <div className="invoice-table-wrap">
            <table className="invoice-table">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Variant</th>
                  <th scope="col" className="num-col">
                    Qty
                  </th>
                  <th scope="col" className="num-col">
                    Unit Price
                  </th>
                  <th scope="col" className="num-col">
                    Subtotal
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  if (!item.valid) {
                    return (
                      <tr key={item.key}>
                        <td colSpan="5">Item details unavailable</td>
                      </tr>
                    );
                  }
                  const hasVariant = Boolean(item.size || item.color);
                  return (
                    <tr key={item.key}>
                      <td>
                        <div className="invoice-product-cell">
                          <ProductImage
                            src={item.image}
                            alt={item.name}
                            className="invoice-product-thumb product-image-surface"
                          />
                          <div>
                            <div className="invoice-product-name">
                              {item.name}
                            </div>
                            {item.category && (
                              <div className="invoice-product-category">
                                {item.category}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        {hasVariant ? (
                          <div className="invoice-variant-tags">
                            {item.size && (
                              <span className="invoice-variant-tag">
                                Size: {item.size}
                              </span>
                            )}
                            {item.color && (
                              <span className="invoice-variant-tag">
                                Color: {item.color}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="invoice-variant-standard">
                            Standard
                          </span>
                        )}
                      </td>
                      <td className="num-col">{item.quantity}</td>
                      <td className="num-col">
                        {formatCurrency(item.unitPrice, settings)}
                      </td>
                      <td className="num-col invoice-line-total">
                        {formatCurrency(item.lineSubtotal, settings)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Summary & Notice */}
        <section className="invoice-bottom-section">
          <div className="invoice-notice-box">
            <h3>Notice</h3>
            <p>{paymentMeta.notice}</p>
          </div>

          <div className="invoice-totals-box" aria-label="Financial Summary">
            <div className="invoice-total-row">
              <span>Subtotal</span>
              <span>
                {subtotal === null
                  ? "Unavailable"
                  : formatCurrency(subtotal, settings)}
              </span>
            </div>
            <div className="invoice-total-row">
              <span>Shipping Fee</span>
              <span>
                {shippingFee === null
                  ? "Unavailable"
                  : shippingFee > 0
                    ? formatCurrency(shippingFee, settings)
                    : `Free (${formatCurrency(0, settings)})`}
              </span>
            </div>
            {discountAmount === null ? (
              <div className="invoice-total-row">
                <span>Discount</span>
                <span>Unavailable</span>
              </div>
            ) : discountAmount > 0 ? (
              <div className="invoice-total-row invoice-discount-row">
                <span>
                  Discount{couponCode ? ` (${couponCode})` : ""}
                </span>
                <span>-{formatCurrency(discountAmount, settings)}</span>
              </div>
            ) : null}
            {storeInfo.taxPercentage > 0 && (
              <div className="invoice-total-row invoice-tax-note-row">
                <span>Configured Tax/VAT Reference Rate</span>
                <span>{storeInfo.taxPercentage}% (not auto-applied)</span>
              </div>
            )}
            <div className="invoice-total-divider"></div>
            <div className="invoice-total-row invoice-grand-total">
              <span>Total</span>
              <span>
                {total === null ? "Unavailable" : formatCurrency(total, settings)}
              </span>
            </div>
          </div>
        </section>

        <footer className="invoice-footer">
          <p>
            {storeInfo.invoiceFooter
              ? storeInfo.invoiceFooter
              : `Thank you for shopping with ${storeInfo.name}. Questions about this ${paymentMeta.documentType.toLowerCase()}? Contact us at ${storeInfo.email}.`}
          </p>
        </footer>
      </article>
    </div>
  );
}

export default OrderInvoice;
