import { useContext } from "react";
import { ADMIN_EXPORT_BUTTON_CLASSES } from "./adminButtonClasses";
import { OrderContext } from "../contexts/orderContext";
import { ProductContext } from "../contexts/productContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";

import { Link } from "react-router-dom";
import { getSafeImage } from "../utils/variantUtils";
import { computeSalesOverview } from "../utils/analyticsUtils";
import { formatCurrency } from "../utils/invoiceUtils";
import {
  formatStoreDate,
  normalizeStoreSettings,
} from "../utils/storeSettingsUtils";
import { normalizeStockMovement } from "../utils/inventoryUtils";
import {
  isValidOrderMoney,
  normalizeOrderItems,
} from "../utils/orderItemUtils";
import OrderAnalyticsSection from "./OrderAnalyticsSection";

function AdminDashboard() {
  const { orders } = useContext(OrderContext);
  const {
    products = [],
    stockMovements = [],
  } = useContext(ProductContext);
  const { settings } = useContext(StoreSettingsContext);
  const currencySymbol = normalizeStoreSettings(settings).currencySymbol;

  const totalOrders = orders ? orders.length : 0;
  const LOW_STOCK_LIMIT = 5;

  const lowStockProducts = products
    ? products.filter(
      (product) =>
        Number(product.stock) > 0 &&
        Number(product.stock) <= LOW_STOCK_LIMIT
    )
    : [];

  const outOfStockProducts = products
    ? products.filter((product) => Number(product.stock) === 0)
    : [];

  const lowStockCount = lowStockProducts.length;
  const outOfStockCount = outOfStockProducts.length;

  const { totalRevenue } = computeSalesOverview(orders);

  const totalProducts = products ? products.length : 0;
  // Inventory Report Calculations
  const totalStockUnits = products.reduce(
    (total, product) => total + (Number(product.stock) || 0),
    0
  );

  const normalizedStockMovements = stockMovements.map((movement) => ({
    movement: movement && typeof movement === "object" ? movement : {},
    normalized: normalizeStockMovement(movement),
  }));
  const totalRestocked = normalizedStockMovements.reduce(
    (total, entry) => total + entry.normalized.restockedUnits,
    0
  );
  const totalRemoved = normalizedStockMovements.reduce(
    (total, entry) => total + entry.normalized.removedUnits,
    0
  );

  const highestStockProduct = [...products].sort(
    (a, b) => (Number(b.stock) || 0) - (Number(a.stock) || 0)
  )[0];

  const lowestStockProduct = [...products]
    .filter((product) => Number(product.stock) > 0)
    .sort(
      (a, b) => (Number(a.stock) || 0) - (Number(b.stock) || 0)
    )[0];

  const pendingOrders = orders
    ? orders.filter((order) => (order.status || "Pending") === "Pending").length
    : 0;

  const recentOrders = orders ? orders.slice(0, 5) : [];

  const getInitials = (name) => {
    if (!name) return "CU";
    const parts = name.trim().split(" ");
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const formatDate = (dateString) => {
    return formatStoreDate(dateString, settings, "N/A");
  };
  const handleExportInventory = () => {
    const headers = [
      "Product Name",
      "Category",
      `Price (${currencySymbol})`,
      "Stock",
      "Stock Status",
    ];

    const rows = products.map((product) => {
      const stock = Number(product.stock) || 0;

      const status =
        stock === 0
          ? "Out of Stock"
          : stock <= 5
            ? "Low Stock"
            : "In Stock";

      return [
        product.name,
        product.category,
        product.price,
        stock,
        status,
      ];
    });

    const csvContent = [
      headers,
      ...rows,
    ]
      .map((row) =>
        row
          .map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");

    const blob = new Blob([csvContent], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = "inventory-report.csv";
    link.click();

    URL.revokeObjectURL(url);
  };
  const handleExportStockMovements = () => {
    const headers = [
      "Product Name",
      "Movement Type",
      "Previous Stock",
      "Quantity Changed",
      "New Stock",
      "Reason",
      "Date",
    ];

    const rows = normalizedStockMovements.map(({ movement, normalized }) => {
      const defaultReason =
        normalized.movementType === "Restock" ||
        normalized.movementType === "Bulk Restock"
          ? "Restock"
          : "—";

      return [
        movement.productName || "",
        normalized.exportDescription,
        normalized.previousStock ?? "",
        normalized.quantity,
        normalized.newStock ?? "",
        movement.reason || defaultReason,
        movement.date ? new Date(movement.date).toLocaleString() : "",
      ];
    });

    const csvContent = [
      headers,
      ...rows,
    ]
      .map((row) =>
        row
          .map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");

    const blob = new Blob([csvContent], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = "stock-movement-report.csv";
    link.click();

    URL.revokeObjectURL(url);
  };
  return (
    <div className="admin-dashboard w-full min-w-0">
      <h1 className="mb-2 text-[28px] text-gray-900">Dashboard Overview</h1>
      <p className="mb-[30px] text-gray-500">Welcome to your store management dashboard.</p>

      <div className="mt-[30px] grid grid-cols-1 gap-5 min-[551px]:grid-cols-2 min-[1001px]:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-[25px] shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)] max-[550px]:p-5">
          <h3 className="mb-[15px] text-[15px] font-medium text-gray-500">Total Orders</h3>
          <h2 className="text-[28px] font-bold text-gray-900">{totalOrders}</h2>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-[25px] shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)] max-[550px]:p-5">
          <h3 className="mb-[15px] text-[15px] font-medium text-gray-500">Total Revenue</h3>
          <h2 className="text-[28px] font-bold text-gray-900">{formatCurrency(totalRevenue, settings)}</h2>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-[25px] shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)] max-[550px]:p-5">
          <h3 className="mb-[15px] text-[15px] font-medium text-gray-500">Total Products</h3>
          <h2 className="text-[28px] font-bold text-gray-900">{totalProducts}</h2>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-[25px] shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)] max-[550px]:p-5">
          <h3 className="mb-[15px] text-[15px] font-medium text-gray-500">Pending Orders</h3>
          <h2 className="text-[28px] font-bold text-gray-900">{pendingOrders}</h2>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-[25px] shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)] max-[550px]:p-5">
          <h3 className="mb-[15px] text-[15px] font-medium text-gray-500">Low Stock Products</h3>
          <h2 className="text-[28px] font-bold text-gray-900">{lowStockCount}</h2>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-[25px] shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)] max-[550px]:p-5">
          <h3 className="mb-[15px] text-[15px] font-medium text-gray-500">Out of Stock Products</h3>
          <h2 className="text-[28px] font-bold text-gray-900">{outOfStockCount}</h2>
        </div>
      </div>

      <OrderAnalyticsSection orders={orders} products={products} />

      <div className="inventory-alerts mt-9 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] transition-colors hover:border-slate-300">
        <div className="inventory-alerts-header flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-7 py-[22px] max-[768px]:px-5 max-[768px]:py-[18px]">
          <div className="inventory-alerts-title-wrap">
            <h2 className="m-0 mb-1 text-lg font-extrabold tracking-[-0.02em] text-gray-900">Inventory Alerts</h2>
            <p className="inventory-alerts-subtitle m-0 text-[13px] text-gray-500">
              Products requiring immediate restocking or inventory attention
            </p>
          </div>

          <div className="inventory-alerts-actions flex items-center gap-3">
            {lowStockCount + outOfStockCount > 0 && (
              <span className="inventory-alerts-badge inline-flex items-center rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold tracking-[0.02em] text-red-600">
                {lowStockCount + outOfStockCount}{" "}
                {lowStockCount + outOfStockCount === 1 ? "alert" : "alerts"}
              </span>
            )}
            <Link
              to="/admin/products"
              className="inventory-manage-btn inline-flex items-center gap-1.5 rounded-[9px] border border-blue-100 bg-blue-50 px-4 py-2 text-[13px] font-semibold text-blue-600 no-underline transition-all hover:-translate-y-px hover:border-blue-600 hover:bg-blue-600 hover:text-white hover:shadow-[0_4px_12px_rgba(37,99,235,0.25)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Manage Inventory →
            </Link>
          </div>
        </div>

        {lowStockProducts.length === 0 && outOfStockProducts.length === 0 ? (
          <div className="inventory-alerts-empty px-6 py-14 text-center">
            <span className="inventory-empty-icon mb-3 inline-block text-[38px]" aria-hidden="true">
              ✅
            </span>
            <h3 className="m-0 mb-1.5 text-base font-bold text-gray-900">All products have sufficient stock</h3>
            <p className="mx-auto my-0 max-w-[440px] text-[13px] leading-6 text-gray-500">
              Your catalog is healthy. Items will appear here when their stock
              drops below {LOW_STOCK_LIMIT} units.
            </p>
          </div>
        ) : (
          <div className="inventory-alerts-list flex flex-col gap-3 px-7 py-[22px] max-[768px]:px-5 max-[768px]:py-[18px]">
            {outOfStockProducts.map((product) => (
              <div key={product.id} className="inventory-alert out flex flex-wrap items-center justify-between gap-3.5 rounded-xl border border-red-100 bg-red-50 px-[18px] py-[14px] transition-all hover:border-red-200 hover:shadow-[0_2px_8px_rgba(220,38,38,0.08)]">
                <div className="inventory-alert-left flex min-w-0 items-center gap-3.5">
                  <div className="inventory-alert-indicator out flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-red-300 bg-red-100 text-sm font-extrabold text-red-700" aria-hidden="true">
                    ✕
                  </div>
                  {product.image && (
                    <div className="inventory-alert-thumb-wrap h-11 w-11 shrink-0 overflow-hidden rounded-[10px] border border-slate-200 bg-white shadow-sm">
                      <img
                        src={getSafeImage(product.image)}
                        alt={product.name}
                        className="inventory-alert-thumb block h-full w-full object-cover"
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src =
                            "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=150&q=80";
                        }}
                      />
                    </div>
                  )}
                  <div className="inventory-alert-info flex min-w-0 flex-col gap-0.5">
                    <span className="inventory-alert-name text-sm font-bold text-gray-900">{product.name}</span>
                    <span className="inventory-alert-category text-xs font-medium text-slate-500">
                      {product.category || "General"}
                    </span>
                  </div>
                </div>

                <div className="inventory-alert-right flex flex-wrap items-center gap-3">
                  <span className="inventory-alert-status-badge out inline-flex items-center rounded-full border border-red-300 bg-red-100 px-3 py-[5px] text-xs font-bold text-red-800">
                    Out of Stock
                  </span>
                  <Link
                    to="/admin/products"
                    className="inventory-alert-restock-link inline-flex items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 no-underline transition-all hover:-translate-y-px hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                  >
                    Restock Product →
                  </Link>
                </div>
              </div>
            ))}

            {lowStockProducts.map((product) => (
              <div key={product.id} className="inventory-alert low flex flex-wrap items-center justify-between gap-3.5 rounded-xl border border-amber-100 bg-amber-50 px-[18px] py-[14px] transition-all hover:border-amber-200 hover:shadow-[0_2px_8px_rgba(245,158,11,0.08)]">
                <div className="inventory-alert-left flex min-w-0 items-center gap-3.5">
                  <div className="inventory-alert-indicator low flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-amber-200 bg-amber-100 text-sm font-extrabold text-amber-800" aria-hidden="true">
                    !
                  </div>
                  {product.image && (
                    <div className="inventory-alert-thumb-wrap h-11 w-11 shrink-0 overflow-hidden rounded-[10px] border border-slate-200 bg-white shadow-sm">
                      <img
                        src={getSafeImage(product.image)}
                        alt={product.name}
                        className="inventory-alert-thumb block h-full w-full object-cover"
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src =
                            "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=150&q=80";
                        }}
                      />
                    </div>
                  )}
                  <div className="inventory-alert-info flex min-w-0 flex-col gap-0.5">
                    <span className="inventory-alert-name text-sm font-bold text-gray-900">{product.name}</span>
                    <span className="inventory-alert-category text-xs font-medium text-slate-500">
                      {product.category || "General"}
                    </span>
                  </div>
                </div>

                <div className="inventory-alert-right flex flex-wrap items-center gap-3">
                  <span className="inventory-alert-status-badge low inline-flex items-center rounded-full border border-amber-200 bg-amber-100 px-3 py-[5px] text-xs font-bold text-amber-900">
                    {product.stock}{" "}
                    {Number(product.stock) === 1 ? "unit" : "units"} remaining
                  </span>
                  <Link
                    to="/admin/products"
                    className="inventory-alert-restock-link inline-flex items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 no-underline transition-all hover:-translate-y-px hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                  >
                    Restock Product →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Inventory Reports */}
      <div className="inventory-reports mt-9 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] transition-colors hover:border-slate-300">
        <div className="inventory-reports-header flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-7 py-[22px] max-[768px]:px-5 max-[768px]:py-[18px]">
          <div className="inventory-reports-title-wrap">
            <h2 className="m-0 mb-1 text-lg font-extrabold tracking-[-0.02em] text-gray-900">Inventory Reports</h2>
            <button
              type="button"
              onClick={handleExportInventory}
              className={`export-btn ${ADMIN_EXPORT_BUTTON_CLASSES}`}
            >
              Export Inventory
            </button>
            <p className="inventory-reports-subtitle m-0 text-[13px] text-gray-500">
              Overview of your store's inventory performance and stock distribution
            </p>
          </div>
        </div>

        <div className="inventory-report-grid grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-[18px] px-7 py-6 max-[768px]:grid-cols-2 max-[768px]:px-5 max-[768px]:py-[18px] max-[500px]:grid-cols-1">
          <div className="inventory-report-card flex flex-col rounded-[14px] border border-slate-200 bg-slate-50 p-5 transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:bg-white hover:shadow-[0_6px_16px_-2px_rgba(0,0,0,0.06)]">
            <div className="report-card-top mb-[14px] flex items-center justify-between">
              <span className="report-card-icon text-xl leading-none" aria-hidden="true">📦</span>
              <span className="report-card-tag rounded-md bg-slate-200 px-2 py-[3px] text-[11px] font-bold uppercase tracking-[0.04em] text-slate-600">Catalog Total</span>
            </div>
            <h3 className="m-0 mb-2 text-[13px] font-semibold uppercase tracking-[0.03em] text-slate-500">Total Stock Units</h3>
            <h2 className="m-0 mb-1.5 text-2xl font-extrabold leading-tight text-slate-900">{totalStockUnits.toLocaleString()}</h2>
            <p className="report-card-desc mb-0 mt-auto text-xs leading-[1.4] text-slate-500">Units currently in inventory</p>
          </div>

          <div className="inventory-report-card flex flex-col rounded-[14px] border border-slate-200 bg-slate-50 p-5 transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:bg-white hover:shadow-[0_6px_16px_-2px_rgba(0,0,0,0.06)]">
            <div className="report-card-top mb-[14px] flex items-center justify-between">
              <span className="report-card-icon text-xl leading-none" aria-hidden="true">📈</span>
              <span className="report-card-tag success-tag rounded-md bg-green-100 px-2 py-[3px] text-[11px] font-bold uppercase tracking-[0.04em] text-green-800">Inflow</span>
            </div>
            <h3 className="m-0 mb-2 text-[13px] font-semibold uppercase tracking-[0.03em] text-slate-500">Total Units Restocked</h3>
            <h2 className="m-0 mb-1.5 text-2xl font-extrabold leading-tight text-slate-900">+{totalRestocked.toLocaleString()}</h2>
            <p className="report-card-desc mb-0 mt-auto text-xs leading-[1.4] text-slate-500">Units added across all restocks</p>
          </div>

          <div className="inventory-report-card flex flex-col rounded-[14px] border border-slate-200 bg-slate-50 p-5 transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:bg-white hover:shadow-[0_6px_16px_-2px_rgba(0,0,0,0.06)]">
            <div className="report-card-top mb-[14px] flex items-center justify-between">
              <span className="report-card-icon text-xl leading-none" aria-hidden="true">📉</span>
              <span className="report-card-tag warning-tag rounded-md bg-red-100 px-2 py-[3px] text-[11px] font-bold uppercase tracking-[0.04em] text-red-800">Outflow</span>
            </div>
            <h3 className="m-0 mb-2 text-[13px] font-semibold uppercase tracking-[0.03em] text-slate-500">Total Units Removed</h3>
            <h2 className="m-0 mb-1.5 text-2xl font-extrabold leading-tight text-slate-900">-{totalRemoved.toLocaleString()}</h2>
            <p className="report-card-desc mb-0 mt-auto text-xs leading-[1.4] text-slate-500">Adjustments &amp; write-offs</p>
          </div>

          <div className="inventory-report-card flex flex-col rounded-[14px] border border-slate-200 bg-slate-50 p-5 transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:bg-white hover:shadow-[0_6px_16px_-2px_rgba(0,0,0,0.06)]">
            <div className="report-card-top mb-[14px] flex items-center justify-between">
              <span className="report-card-icon text-xl leading-none" aria-hidden="true">🏆</span>
              <span className="report-card-tag top-tag rounded-md bg-blue-50 px-2 py-[3px] text-[11px] font-bold uppercase tracking-[0.04em] text-blue-700">Highest Stock</span>
            </div>
            <h3 className="m-0 mb-2 text-[13px] font-semibold uppercase tracking-[0.03em] text-slate-500">Most Stocked Item</h3>
            <h2 className="report-product-name m-0 mb-1.5 max-w-full truncate text-base font-bold text-slate-800" title={highestStockProduct?.name || "N/A"}>
              {highestStockProduct?.name || "N/A"}
            </h2>
            <p className="report-product-stock mb-0 mt-auto text-xs leading-[1.4] text-slate-500">
              <strong>{highestStockProduct?.stock ?? 0}</strong> units remaining
            </p>
          </div>

          <div className="inventory-report-card flex flex-col rounded-[14px] border border-slate-200 bg-slate-50 p-5 transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:bg-white hover:shadow-[0_6px_16px_-2px_rgba(0,0,0,0.06)]">
            <div className="report-card-top mb-[14px] flex items-center justify-between">
              <span className="report-card-icon text-xl leading-none" aria-hidden="true">⚡</span>
              <span className="report-card-tag low-tag rounded-md bg-amber-50 px-2 py-[3px] text-[11px] font-bold uppercase tracking-[0.04em] text-amber-900">Lowest In-Stock</span>
            </div>
            <h3 className="m-0 mb-2 text-[13px] font-semibold uppercase tracking-[0.03em] text-slate-500">Least Stocked Item</h3>
            <h2 className="report-product-name m-0 mb-1.5 max-w-full truncate text-base font-bold text-slate-800" title={lowestStockProduct?.name || "N/A"}>
              {lowestStockProduct?.name || "N/A"}
            </h2>
            <p className="report-product-stock mb-0 mt-auto text-xs leading-[1.4] text-slate-500">
              <strong>{lowestStockProduct?.stock ?? 0}</strong> units remaining
            </p>
          </div>
        </div>
      </div>

      {/* Stock Movement History */}
      <div className="stock-movement-section my-[25px] rounded-xl bg-white p-5">
        <h2 className="mb-2">Stock Movement History</h2>
        <button
          type="button"
          onClick={handleExportStockMovements}
          className={`export-btn ${ADMIN_EXPORT_BUTTON_CLASSES}`}
        >
          Export Stock Movements
        </button>
        <p className="mb-[18px] text-slate-500">Recent inventory restocking activities.</p>

        {stockMovements.length === 0 ? (
          <p>No stock movements recorded yet.</p>
        ) : (
          <div className="orders-table-wrapper [-webkit-overflow-scrolling:touch] w-full max-w-full overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left [&_thead_th]:whitespace-nowrap [&_thead_th]:border-b [&_thead_th]:border-gray-200 [&_thead_th]:bg-gray-50 [&_thead_th]:px-5 [&_thead_th]:py-[14px] [&_thead_th]:text-[11px] [&_thead_th]:font-bold [&_thead_th]:uppercase [&_thead_th]:tracking-[0.08em] [&_thead_th]:text-gray-500 [&_tbody_td]:border-b [&_tbody_td]:border-gray-100 [&_tbody_td]:px-5 [&_tbody_td]:py-[14px] [&_tbody_td]:align-middle [&_tbody_td]:text-sm [&_tbody_td]:text-gray-800 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-slate-50">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Movement</th>
                  <th>Previous Stock</th>
                  <th>Quantity Added</th>
                  <th>New Stock</th>
                  <th>Reason</th>
                  <th>Date</th>
                </tr>
              </thead>

              <tbody>
                {normalizedStockMovements.map(({ movement, normalized }) => {
                  const matchedProduct = products?.find(
                    (p) => p.id === movement.productId
                  );
                  const productImage =
                    movement.productImage || matchedProduct?.image || "";

                  return (
                    <tr className="[&:last-child_td]:border-b-0" key={movement.id}>
                      <td>
                        <div className="product-table-cell flex min-w-[220px] items-center gap-3.5">
                          {productImage && (
                            <div className="product-thumb-wrap relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px] border border-slate-200 bg-slate-100 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
                              <img
                                src={getSafeImage(productImage)}
                                alt={movement.productName}
                                className="product-table-thumb block h-full w-full object-cover"
                                onError={(e) => {
                                  e.target.onerror = null;
                                  e.target.src =
                                    "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=150&q=80";
                                }}
                              />
                            </div>
                          )}
                          <div className="product-cell-meta flex flex-col gap-0.5">
                            <span className="product-cell-name text-sm font-bold leading-[1.35] text-gray-900">
                              {movement.productName}
                            </span>
                            {movement.variantInfo && (
                              <span
                                className="product-cell-sku"
                                style={{
                                  fontSize: "11px",
                                  color: "#2563eb",
                                  fontWeight: 500,
                                }}
                              >
                                {movement.variantInfo}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        {normalized.tableDescription}
                      </td>
                      <td>
                        {normalized.previousStock === null
                          ? "—"
                          : `${normalized.previousStock} units`}
                      </td>
                      <td>
                        {normalized.quantity > 0
                          ? `+${normalized.quantity} units`
                          : `${normalized.quantity} units`}
                      </td>
                      <td>
                        {normalized.newStock === null
                          ? "—"
                          : `${normalized.newStock} units`}
                      </td>
                      <td>{movement.reason || "—"}</td>
                      <td>{formatDate(movement.date)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="recent-orders mt-9 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] transition-colors hover:border-slate-300">
        <div className="recent-orders-header flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-7 py-[22px] max-[768px]:flex-col max-[768px]:items-start max-[768px]:px-5 max-[768px]:py-[18px]">
          <div className="recent-orders-title-wrap">
            <h2 className="m-0 mb-1 text-lg font-extrabold tracking-[-0.02em] text-gray-900">Recent Orders</h2>
            <p className="recent-orders-subtitle m-0 text-[13px] text-gray-500">
              Latest customer purchases and current fulfillment status
            </p>
          </div>

          <div className="recent-orders-actions flex items-center gap-3 max-[768px]:w-full max-[768px]:justify-between">
            {recentOrders.length > 0 && (
              <span className="recent-orders-badge inline-flex items-center rounded-full border border-gray-200 bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-600">
                {recentOrders.length} {recentOrders.length === 1 ? "order" : "orders"}
              </span>
            )}
            <Link
              to="/admin/orders"
              className="view-all-orders-btn inline-flex items-center gap-1.5 rounded-[9px] border border-blue-100 bg-blue-50 px-4 py-2 text-[13px] font-semibold text-blue-600 no-underline transition-all hover:-translate-y-px hover:border-blue-200 hover:bg-blue-600 hover:text-white hover:shadow-[0_4px_12px_rgba(37,99,235,0.25)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              View All Orders →
            </Link>
          </div>
        </div>

        {recentOrders.length === 0 ? (
          <div className="admin-empty-orders px-6 py-14 text-center">
            <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">
              📦
            </span>
            <h3 className="m-0 mb-1.5 text-[17px] font-bold text-gray-900">No orders have been placed yet</h3>
            <p className="mx-auto my-0 max-w-[420px] text-sm text-gray-500">
              When customers complete orders in your store, they will appear here
              in real-time.
            </p>
          </div>
        ) : (
          <div className="orders-table-wrapper [-webkit-overflow-scrolling:touch] w-full max-w-full overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left [&_thead_th]:whitespace-nowrap [&_thead_th]:border-b [&_thead_th]:border-gray-200 [&_thead_th]:bg-gray-50 [&_thead_th]:px-6 [&_thead_th]:py-[14px] [&_thead_th]:text-[11px] [&_thead_th]:font-bold [&_thead_th]:uppercase [&_thead_th]:tracking-[0.08em] [&_thead_th]:text-gray-500 [&_tbody_td]:border-b [&_tbody_td]:border-gray-100 [&_tbody_td]:px-6 [&_tbody_td]:py-[18px] [&_tbody_td]:align-middle [&_tbody_td]:text-sm [&_tbody_td]:text-gray-800 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-slate-50 max-[768px]:[&_thead_th]:px-4 max-[768px]:[&_tbody_td]:px-4 max-[768px]:[&_thead_th]:py-[14px] max-[768px]:[&_tbody_td]:py-[14px]">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {recentOrders.map((order) => {
                  const normalizedItems = normalizeOrderItems(order.items);
                  const itemCount = normalizedItems.itemCount;

                  return (
                    <tr className="[&:last-child_td]:border-b-0" key={order.id}>
                      <td>
                        <span className="admin-order-id inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-1 font-mono text-xs font-bold tracking-[0.02em] text-slate-800">
                          #{order.id != null
                            ? String(order.id).slice(0, 8).toUpperCase()
                            : "N/A"}
                        </span>
                      </td>

                      <td>
                        <div className="admin-customer-cell flex items-center gap-3">
                          <div
                            className="admin-customer-avatar flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-gradient-to-br from-indigo-100 to-blue-100 text-xs font-bold text-blue-800"
                            aria-hidden="true"
                          >
                            {getInitials(order.customer?.fullName)}
                          </div>
                          <div className="admin-customer-meta flex min-w-0 flex-col">
                            <span className="admin-customer-name text-sm font-bold leading-[1.3] text-gray-900">
                              {order.customer?.fullName || "Guest Customer"}
                            </span>
                            <span className="admin-customer-sub mt-px text-xs text-gray-500">
                              {order.customer?.city ||
                                order.customer?.email ||
                                "Customer"}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td>
                        <time className="admin-order-date whitespace-nowrap text-[13px] font-medium text-gray-600">
                          {formatDate(order.date)}
                        </time>
                      </td>

                      <td>
                        <span className="admin-items-count inline-flex items-center rounded-md bg-gray-100 px-2 py-[3px] text-xs font-semibold text-gray-600">
                          {itemCount == null
                            ? normalizedItems.hasUnavailableItems
                              ? "Unavailable"
                              : "Count unavailable"
                            : `${itemCount} ${itemCount === 1 ? "item" : "items"}`}
                        </span>
                      </td>

                      <td>
                        <span className="admin-order-total whitespace-nowrap text-sm font-extrabold text-gray-900">
                          {isValidOrderMoney(order.total)
                            ? formatCurrency(Number(order.total), settings)
                            : "Total unavailable"}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`status-badge ${(
                            order.status || "Pending"
                          ).toLowerCase()}`}
                        >
                          <span
                            className="status-badge-dot"
                            aria-hidden="true"
                          ></span>
                          {order.status || "Pending"}
                        </span>
                      </td>

                      <td>
                        <Link
                          to={`/orders/${order.id}`}
                          className="admin-order-action-link inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 no-underline transition-all hover:translate-x-0.5 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                          title="View order details"
                        >
                          Details →
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default AdminDashboard;
