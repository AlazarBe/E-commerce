import { useContext, useMemo, useState } from "react";
import { ADMIN_EXPORT_BUTTON_CLASSES } from "./adminButtonClasses";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import {
  buildBestSellingProductsCsv,
  buildOrderStatusCsv,
  buildRevenueSeries,
  buildSalesByCategoryCsv,
  buildSalesSummaryCsv,
  computeBestSellingProducts,
  computeOrderStatusStats,
  computeSalesByCategory,
  computeSalesByDatePresets,
  computeSalesOverview,
  downloadCsv,
  filterOrdersByDateRange,
  getDatePresetBounds,
  isInvalidDateRange,
  parseOrderDate,
} from "../utils/analyticsUtils";
import { formatCurrency } from "../utils/invoiceUtils";
import { getSafeImage } from "../utils/variantUtils";
import RevenueChart from "./RevenueChart";

const PRESET_OPTIONS = [
  { id: "all", label: "All Time" },
  { id: "today", label: "Today" },
  { id: "week", label: "This Week" },
  { id: "month", label: "This Month" },
  { id: "last30", label: "Last 30 Days" },
];
const ANALYTICS_CARD_CLASSES =
  "rounded-2xl border border-gray-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)]";
const KPI_CARD_CLASSES =
  "flex flex-col gap-[5px] rounded-xl px-[18px] py-4";
const KPI_LABEL_CLASSES =
  "text-[11.5px] font-bold uppercase tracking-[0.04em] text-slate-500";
const KPI_VALUE_CLASSES = "text-[22px] font-extrabold leading-[1.2] text-slate-900";
const KPI_NOTE_CLASSES = "text-[11.5px] text-slate-500";

const formatRangeDate = (dateStr) => {
  const parsed = parseOrderDate(dateStr);
  if (!parsed) return dateStr;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

function OrderAnalyticsSection({ orders = [], products = [] }) {
  const { settings } = useContext(StoreSettingsContext);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [activePreset, setActivePreset] = useState("all");
  const [granularityMode, setGranularityMode] = useState("auto");

  const invalidRange = useMemo(
    () => isInvalidDateRange(startDate, endDate),
    [startDate, endDate]
  );

  const datePresetsSummary = useMemo(
    () => computeSalesByDatePresets(orders),
    [orders]
  );

  const filteredOrders = useMemo(
    () => filterOrdersByDateRange(orders, { startDate, endDate }),
    [orders, startDate, endDate]
  );

  const salesOverview = useMemo(
    () => computeSalesOverview(filteredOrders),
    [filteredOrders]
  );

  const revenueSeries = useMemo(
    () =>
      buildRevenueSeries(orders, {
        startDate,
        endDate,
        granularity: granularityMode,
      }),
    [orders, startDate, endDate, granularityMode]
  );

  const bestSellingProducts = useMemo(
    () => computeBestSellingProducts(filteredOrders, products),
    [filteredOrders, products]
  );

  const categoryStats = useMemo(
    () => computeSalesByCategory(filteredOrders, products),
    [filteredOrders, products]
  );

  const orderStatusStats = useMemo(
    () => computeOrderStatusStats(filteredOrders),
    [filteredOrders]
  );

  const rangeLabel = useMemo(() => {
    if (!startDate && !endDate) return "All Available Order History";
    if (startDate && endDate) {
      return `${formatRangeDate(startDate)} – ${formatRangeDate(endDate)}`;
    }
    if (startDate) return `From ${formatRangeDate(startDate)}`;
    return `Up to ${formatRangeDate(endDate)}`;
  }, [startDate, endDate]);

  const fileSlug = useMemo(() => {
    if (!startDate && !endDate) return "all-time";
    return `${startDate || "start"}_to_${endDate || "present"}`;
  }, [startDate, endDate]);

  const handleSelectPreset = (presetId) => {
    setActivePreset(presetId);
    if (presetId === "all") {
      setStartDate("");
      setEndDate("");
      return;
    }
    const bounds = getDatePresetBounds(presetId);
    setStartDate(bounds.startKey);
    setEndDate(bounds.endKey);
  };

  const handleStartDateChange = (e) => {
    setStartDate(e.target.value);
    setActivePreset(e.target.value || endDate ? "custom" : "all");
  };

  const handleEndDateChange = (e) => {
    setEndDate(e.target.value);
    setActivePreset(startDate || e.target.value ? "custom" : "all");
  };

  const handleResetDates = () => {
    setStartDate("");
    setEndDate("");
    setActivePreset("all");
  };

  const handleExportSummary = () => {
    downloadCsv(
      `sales-summary-${fileSlug}.csv`,
      buildSalesSummaryCsv(salesOverview, rangeLabel, settings)
    );
  };

  const handleExportBestSelling = () => {
    downloadCsv(
      `best-selling-products-${fileSlug}.csv`,
      buildBestSellingProductsCsv(bestSellingProducts, rangeLabel, settings)
    );
  };

  const handleExportCategories = () => {
    downloadCsv(
      `sales-by-category-${fileSlug}.csv`,
      buildSalesByCategoryCsv(categoryStats, rangeLabel, settings)
    );
  };

  const handleExportOrderStatus = () => {
    downloadCsv(
      `order-status-report-${fileSlug}.csv`,
      buildOrderStatusCsv(orderStatusStats, rangeLabel, settings)
    );
  };

  const dateSnapshotCards = [
    {
      id: "today",
      title: "Today's Sales",
      data: datePresetsSummary.today,
    },
    {
      id: "week",
      title: "This Week's Sales",
      data: datePresetsSummary.week,
    },
    {
      id: "month",
      title: "This Month's Sales",
      data: datePresetsSummary.month,
    },
    {
      id: "all",
      title: "All-Time Sales",
      data: datePresetsSummary.allTime,
    },
  ];

  return (
    <section className="analytics-section mt-9 flex w-full min-w-0 flex-col gap-[22px]" aria-labelledby="analytics-section-title">
      {/* Header & Date Filter Controls */}
      <div className={`analytics-header-card ${ANALYTICS_CARD_CLASSES} px-7 py-[22px]`}>
        <div className="analytics-header-top mb-[18px] flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="m-0 mb-1 text-xl font-extrabold tracking-[-0.02em] text-gray-900" id="analytics-section-title">Order Analytics &amp; Sales Reports</h2>
            <p className="analytics-header-subtitle m-0 text-[13px] text-gray-500">
              Track product revenue, order volume, top sellers, category share, and status breakdown.
            </p>
          </div>
          <span className="analytics-range-pill inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-[14px] py-[7px] text-xs font-semibold text-slate-600">
            Range: <strong className="text-slate-900">{rangeLabel}</strong>
          </span>
        </div>

        <div className="analytics-filter-toolbar flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="analytics-presets flex flex-wrap gap-2" role="group" aria-label="Quick date presets">
            {PRESET_OPTIONS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`analytics-preset-btn cursor-pointer rounded-lg border px-[13px] py-[7px] text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  activePreset === preset.id
                    ? "active border-blue-600 bg-blue-600 text-white shadow-[0_2px_8px_rgba(37,99,235,0.25)]"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
                onClick={() => handleSelectPreset(preset.id)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="analytics-date-inputs flex flex-wrap items-center gap-3">
            <label className="analytics-date-field inline-flex items-center gap-2 text-xs font-bold text-slate-600">
              <span>From</span>
              <input
                className="rounded-lg border border-slate-300 bg-white px-[11px] py-[7px] text-[13px] text-slate-900 focus:border-blue-600 focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)]"
                type="date"
                value={startDate}
                onChange={handleStartDateChange}
                aria-label="Start date"
              />
            </label>
            <label className="analytics-date-field inline-flex items-center gap-2 text-xs font-bold text-slate-600">
              <span>To</span>
              <input
                className="rounded-lg border border-slate-300 bg-white px-[11px] py-[7px] text-[13px] text-slate-900 focus:border-blue-600 focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)]"
                type="date"
                value={endDate}
                onChange={handleEndDateChange}
                aria-label="End date"
              />
            </label>
            {(startDate || endDate) && (
              <button
                type="button"
                className="analytics-reset-btn cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-3 py-[7px] text-xs font-bold text-rose-700 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
                onClick={handleResetDates}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {invalidRange && (
          <div className="analytics-range-warning mt-[14px] rounded-[10px] border border-red-200 bg-red-50 px-[14px] py-2.5 text-[13px] font-semibold text-red-700" role="alert">
            Start date is after end date. Please adjust the selected dates to view matching orders.
          </div>
        )}
      </div>

      {/* Sales by Date Snapshot Cards */}
      <div className="sales-date-grid grid grid-cols-1 gap-4 min-[641px]:grid-cols-2 min-[1025px]:grid-cols-4">
        {dateSnapshotCards.map((card) => (
          <button
            key={card.id}
            type="button"
            className={`sales-date-card cursor-pointer rounded-[14px] border p-[18px] text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
              activePreset === card.id
                ? "active border-blue-600 bg-gradient-to-b from-blue-50 to-white shadow-[0_4px_16px_rgba(37,99,235,0.12)]"
                : "border-gray-200 bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-[0_6px_18px_rgba(37,99,235,0.08)]"
            }`}
            onClick={() => handleSelectPreset(card.id)}
          >
            <div className="sales-date-card-top mb-2.5 flex items-center justify-between gap-2">
              <span className="sales-date-label text-xs font-bold uppercase tracking-[0.04em] text-slate-500">{card.title}</span>
              <span className="sales-date-orders-tag rounded-full bg-slate-100 px-2 py-[3px] text-[11px] font-bold text-slate-700">
                {card.data.activeOrders} {card.data.activeOrders === 1 ? "order" : "orders"}
              </span>
            </div>
            <div className="sales-date-value mb-1 text-[22px] font-extrabold text-slate-900">{formatCurrency(card.data.revenue, settings)}</div>
            <div className="sales-date-meta text-xs text-slate-500">
              {card.data.unitsSold} {card.data.unitsSold === 1 ? "unit" : "units"} sold • excl. shipping
            </div>
          </button>
        ))}
      </div>

      {/* Sales Overview KPI Grid */}
      <div className={`analytics-overview-card ${ANALYTICS_CARD_CLASSES}`}>
        <div className="analytics-card-header flex flex-wrap items-center justify-between gap-3.5 border-b border-slate-100 px-[26px] py-5 max-[640px]:px-[18px]">
          <div>
            <h3 className="m-0 mb-[3px] text-[17px] font-extrabold tracking-[-0.01em] text-gray-900">Sales Overview</h3>
            <p className="analytics-card-subtitle m-0 text-[12.5px] text-gray-500">
              Filtered metrics for <strong>{rangeLabel}</strong> (cancelled orders excluded from revenue &amp; units)
            </p>
          </div>
          <div className="analytics-export-group">
            <button type="button" className={`export-btn ${ADMIN_EXPORT_BUTTON_CLASSES}`} onClick={handleExportSummary}>
              Export Sales Summary CSV
            </button>
          </div>
        </div>

        <div className="sales-kpi-grid grid grid-cols-[repeat(auto-fit,minmax(175px,1fr))] gap-[14px] px-[26px] py-[22px] max-[640px]:px-[18px]">
          <div className={`${KPI_CARD_CLASSES} kpi-primary border-blue-200 bg-blue-50`}>
            <span className={KPI_LABEL_CLASSES}>Product Revenue</span>
            <strong className={KPI_VALUE_CLASSES}>{formatCurrency(salesOverview.totalRevenue, settings)}</strong>
            <span className={KPI_NOTE_CLASSES}>Net product sales (excl. shipping)</span>
          </div>

          <div className={`${KPI_CARD_CLASSES} border-slate-200 bg-slate-50`}>
            <span className={KPI_LABEL_CLASSES}>Total Orders</span>
            <strong className={KPI_VALUE_CLASSES}>{salesOverview.totalOrders}</strong>
            <span className={KPI_NOTE_CLASSES}>
              {salesOverview.activeOrders} active • {salesOverview.cancelledOrders} cancelled
            </span>
          </div>

          <div className={`${KPI_CARD_CLASSES} border-slate-200 bg-slate-50`}>
            <span className={KPI_LABEL_CLASSES}>Total Products Sold</span>
            <strong className={KPI_VALUE_CLASSES}>{salesOverview.totalProductsSold.toLocaleString()}</strong>
            <span className={KPI_NOTE_CLASSES}>Units across active orders</span>
          </div>

          <div className={`${KPI_CARD_CLASSES} border-slate-200 bg-slate-50`}>
            <span className={KPI_LABEL_CLASSES}>Average Order Value</span>
            <strong className={KPI_VALUE_CLASSES}>{formatCurrency(salesOverview.averageOrderValue, settings)}</strong>
            <span className={KPI_NOTE_CLASSES}>Product revenue per active order</span>
          </div>

          <div className={`${KPI_CARD_CLASSES} kpi-pending border-blue-100`}>
            <span className={KPI_LABEL_CLASSES}>Pending Orders</span>
            <strong className={KPI_VALUE_CLASSES}>{salesOverview.pendingOrders}</strong>
            <span className={KPI_NOTE_CLASSES}>Awaiting processing</span>
          </div>

          <div className={`${KPI_CARD_CLASSES} kpi-completed border-emerald-200 bg-emerald-50`}>
            <span className={KPI_LABEL_CLASSES}>Completed Orders</span>
            <strong className={KPI_VALUE_CLASSES}>{salesOverview.completedOrders}</strong>
            <span className={KPI_NOTE_CLASSES}>Delivered orders</span>
          </div>

          <div className={`${KPI_CARD_CLASSES} kpi-cancelled border-rose-200 bg-rose-50`}>
            <span className={KPI_LABEL_CLASSES}>Cancelled Orders</span>
            <strong className={KPI_VALUE_CLASSES}>{salesOverview.cancelledOrders}</strong>
            <span className={KPI_NOTE_CLASSES}>Excluded from revenue &amp; units</span>
          </div>
        </div>

        {/* Distinct Financial Totals Breakdown */}
        <div className="financial-breakdown-bar flex flex-wrap items-center justify-between gap-3 border-t border-b border-dashed border-slate-200 bg-blue-50/40 px-[26px] pt-4 pb-[22px] max-[640px]:px-[18px]" aria-label="Financial totals breakdown">
          <div className="financial-item flex flex-col gap-0.5 rounded-[10px] border border-slate-200 bg-white px-3 py-2">
            <span className="financial-label text-[11px] font-semibold text-slate-500">Gross Product Subtotal</span>
            <strong className="financial-amount text-sm font-extrabold text-slate-900">
              {formatCurrency(salesOverview.grossProductSubtotal, settings)}
            </strong>
          </div>
          <span className="financial-op text-base font-bold text-slate-600" aria-hidden="true">−</span>
          <div className="financial-item flex flex-col gap-0.5 rounded-[10px] border border-slate-200 bg-white px-3 py-2">
            <span className="financial-label text-[11px] font-semibold text-slate-500">Coupon Discounts</span>
            <strong className="financial-amount financial-discount text-sm font-extrabold text-amber-700">
              {formatCurrency(salesOverview.totalDiscounts, settings)}
            </strong>
          </div>
          <span className="financial-op text-base font-bold text-slate-600" aria-hidden="true">=</span>
          <div className="financial-item financial-highlight flex flex-col gap-0.5 rounded-[10px] border border-blue-300 bg-blue-50 px-3 py-2">
            <span className="financial-label text-[11px] font-semibold text-slate-500">Net Product Revenue</span>
            <strong className="financial-amount text-sm font-extrabold text-slate-900">
              {formatCurrency(salesOverview.totalRevenue, settings)}
            </strong>
          </div>
          <span className="financial-op text-base font-bold text-slate-600" aria-hidden="true">+</span>
          <div className="financial-item flex flex-col gap-0.5 rounded-[10px] border border-slate-200 bg-white px-3 py-2">
            <span className="financial-label text-[11px] font-semibold text-slate-500">Shipping Collected (Non-Product)</span>
            <strong className="financial-amount text-sm font-extrabold text-slate-900">
              {formatCurrency(salesOverview.totalShipping, settings)}
            </strong>
          </div>
          <span className="financial-op text-base font-bold text-slate-600" aria-hidden="true">=</span>
          <div className="financial-item flex flex-col gap-0.5 rounded-[10px] border border-slate-200 bg-white px-3 py-2">
            <span className="financial-label text-[11px] font-semibold text-slate-500">Total Order Billing</span>
            <strong className="financial-amount text-sm font-extrabold text-slate-900">
              {formatCurrency(salesOverview.totalOrderValue, settings)}
            </strong>
          </div>
        </div>
      </div>

      {/* Revenue Chart */}
      <RevenueChart
        series={revenueSeries}
        granularityMode={granularityMode}
        onGranularityChange={setGranularityMode}
        isInvalidRange={invalidRange}
      />

      {/* Reports Grid: Best-Selling Products & Sales by Category + Order Status */}
      <div className="analytics-reports-grid grid grid-cols-1 gap-5 min-[1025px]:grid-cols-2 [&>*]:min-w-0">
        {/* Best-Selling Products */}
        <div className={`analytics-report-card analytics-report-wide ${ANALYTICS_CARD_CLASSES} min-[1025px]:col-span-2`}>
          <div className="analytics-card-header flex flex-wrap items-center justify-between gap-3.5 border-b border-slate-100 px-[26px] py-5 max-[640px]:px-[18px]">
            <div>
              <h3 className="m-0 mb-[3px] text-[17px] font-extrabold tracking-[-0.01em] text-gray-900">Best-Selling Products</h3>
              <p className="analytics-card-subtitle m-0 text-[12.5px] text-gray-500">
                Ranked by units sold • Variants aggregated under parent product
              </p>
            </div>
            <button
              type="button"
              className={`export-btn ${ADMIN_EXPORT_BUTTON_CLASSES}`}
              onClick={handleExportBestSelling}
            >
              Export Products CSV
            </button>
          </div>

          {bestSellingProducts.length === 0 ? (
            <div className="analytics-empty-box px-6 py-[38px] text-center text-[13.5px] text-gray-500">
              <p className="m-0">No product sales recorded in the selected date range.</p>
            </div>
          ) : (
            <div className="orders-table-wrapper [-webkit-overflow-scrolling:touch] w-full max-w-full overflow-x-auto">
              <table className="analytics-table min-w-[580px] w-full border-collapse text-left [&_thead_th]:whitespace-nowrap [&_thead_th]:border-b [&_thead_th]:border-gray-200 [&_thead_th]:bg-gray-50 [&_thead_th]:px-[22px] [&_thead_th]:py-[13px] [&_thead_th]:text-[11px] [&_thead_th]:font-bold [&_thead_th]:uppercase [&_thead_th]:tracking-[0.06em] [&_thead_th]:text-gray-500 [&_tbody_td]:border-b [&_tbody_td]:border-gray-100 [&_tbody_td]:px-[22px] [&_tbody_td]:py-[15px] [&_tbody_td]:align-middle [&_tbody_td]:text-[13.5px] [&_tbody_td]:text-gray-800 [&_tbody_tr:hover]:bg-slate-50 [&_tbody_tr:last-child_td]:border-b-0">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Product</th>
                    <th>Category</th>
                    <th>Units Sold</th>
                    <th>Product Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {bestSellingProducts.map((item) => (
                    <tr key={item.productId}>
                      <td>
                        <span className={`rank-badge rank-${item.rank <= 3 ? item.rank : "other"} inline-flex h-[26px] min-w-8 items-center justify-center rounded-lg px-2 text-xs font-extrabold ${
                          item.rank === 1
                            ? "border border-amber-200 bg-amber-100 text-amber-800"
                            : item.rank === 2
                              ? "bg-slate-200 text-slate-700"
                              : item.rank === 3
                                ? "bg-orange-100 text-orange-800"
                                : "bg-gray-100 text-gray-600"
                        }`}>
                          #{item.rank}
                        </span>
                      </td>
                      <td>
                        <div className="product-table-cell flex min-w-[220px] items-center gap-3.5">
                          <div className="product-thumb-wrap relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px] border border-slate-200 bg-slate-100 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
                            <img
                              src={getSafeImage(item.image)}
                              alt={item.name}
                              className="product-table-thumb block h-full w-full object-cover"
                              onError={(e) => {
                                e.target.onerror = null;
                                e.target.src = getSafeImage("");
                              }}
                            />
                          </div>
                          <div className="product-cell-meta flex flex-col gap-0.5">
                            <span className="product-cell-name text-sm font-bold leading-[1.35] text-gray-900">{item.name}</span>
                            <span className="analytics-sub-meta text-[11.5px] text-slate-500">
                              {item.ordersCount}{" "}
                              {item.ordersCount === 1 ? "order" : "orders"}
                              {item.variantCount > 1
                                ? ` • ${item.variantCount} variants combined`
                                : ""}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="analytics-category-chip inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{item.category}</span>
                      </td>
                      <td>
                        <strong className="font-bold text-gray-900">{item.unitsSold.toLocaleString()}</strong>
                      </td>
                      <td>
                        <strong className="font-bold text-gray-900">{formatCurrency(item.revenue, settings)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Sales by Category */}
        <div className={`analytics-report-card ${ANALYTICS_CARD_CLASSES}`}>
          <div className="analytics-card-header flex flex-wrap items-center justify-between gap-3.5 border-b border-slate-100 px-[26px] py-5 max-[640px]:px-[18px]">
            <div>
              <h3 className="m-0 mb-[3px] text-[17px] font-extrabold tracking-[-0.01em] text-gray-900">Sales by Category</h3>
              <p className="analytics-card-subtitle m-0 text-[12.5px] text-gray-500">
                Units sold and share of product revenue
              </p>
            </div>
            <button
              type="button"
              className={`export-btn ${ADMIN_EXPORT_BUTTON_CLASSES}`}
              onClick={handleExportCategories}
            >
              Export Category CSV
            </button>
          </div>

          {categoryStats.length === 0 ? (
            <div className="analytics-empty-box px-6 py-[38px] text-center text-[13.5px] text-gray-500">
              <p className="m-0">No category sales recorded in the selected date range.</p>
            </div>
          ) : (
            <div className="analytics-breakdown-list flex flex-col gap-4 px-[26px] py-5 max-[640px]:px-[18px]">
              {categoryStats.map((cat) => (
                <div key={cat.category} className="breakdown-row flex flex-col gap-[7px]">
                  <div className="breakdown-row-top flex items-center justify-between gap-2.5 text-[13px]">
                    <span className="breakdown-name font-bold text-slate-900">{cat.category}</span>
                    <span className="breakdown-values text-[12.5px] text-slate-600">
                      <strong className="text-slate-900">{formatCurrency(cat.revenue, settings)}</strong> ({cat.percentage.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="breakdown-progress-track h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="breakdown-progress-fill h-full rounded-full bg-blue-600 transition-[width] duration-300"
                      style={{ width: `${Math.min(100, Math.max(2, cat.percentage))}%` }}
                    />
                  </div>
                  <div className="breakdown-row-meta flex justify-between text-[11.5px] text-slate-500">
                    <span>{cat.unitsSold.toLocaleString()} units sold</span>
                    <span>
                      {cat.ordersCount} {cat.ordersCount === 1 ? "order" : "orders"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Order Status Statistics */}
        <div className={`analytics-report-card ${ANALYTICS_CARD_CLASSES}`}>
          <div className="analytics-card-header flex flex-wrap items-center justify-between gap-3.5 border-b border-slate-100 px-[26px] py-5 max-[640px]:px-[18px]">
            <div>
              <h3 className="m-0 mb-[3px] text-[17px] font-extrabold tracking-[-0.01em] text-gray-900">Order Status Statistics</h3>
              <p className="analytics-card-subtitle m-0 text-[12.5px] text-gray-500">
                Distribution across all store order statuses
              </p>
            </div>
            <button
              type="button"
              className={`export-btn ${ADMIN_EXPORT_BUTTON_CLASSES}`}
              onClick={handleExportOrderStatus}
            >
              Export Status CSV
            </button>
          </div>

          <div className="analytics-breakdown-list flex flex-col gap-4 px-[26px] py-5 max-[640px]:px-[18px]">
            {orderStatusStats.map((st) => (
              <div key={st.status} className="breakdown-row flex flex-col gap-[7px]">
                <div className="breakdown-row-top flex items-center justify-between gap-2.5 text-[13px]">
                  <span className={`status-badge ${st.status.toLowerCase()}`}>
                    <span className="status-badge-dot" aria-hidden="true"></span>
                    {st.status}
                  </span>
                  <span className="breakdown-values text-[12.5px] text-slate-600">
                    <strong className="text-slate-900">{st.count}</strong>{" "}
                    {st.count === 1 ? "order" : "orders"} ({st.percentage.toFixed(1)}%)
                  </span>
                </div>
                <div className="breakdown-progress-track h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`breakdown-progress-fill status-fill-${st.status.toLowerCase()} h-full rounded-full transition-[width] duration-300`}
                    style={{
                      width: `${st.count > 0 ? Math.min(100, Math.max(3, st.percentage)) : 0}%`,
                    }}
                  />
                </div>
                <div className="breakdown-row-meta flex justify-between text-[11.5px] text-slate-500">
                  <span>
                    {st.status === "Cancelled"
                      ? `Excluded value: ${formatCurrency(st.totalValue, settings)}`
                      : `Product revenue: ${formatCurrency(st.productRevenue, settings)}`}
                  </span>
                  {st.status !== "Cancelled" && (
                    <span>Order total: {formatCurrency(st.totalValue, settings)}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Unified Export Bar */}
      <div className={`${ANALYTICS_CARD_CLASSES} analytics-export-footer flex flex-wrap items-center justify-between gap-4 px-[26px] py-[18px] max-[640px]:px-[18px]`}>
        <div className="analytics-export-footer-info flex flex-col gap-0.5">
          <strong className="text-sm text-slate-900">CSV Exports</strong>
          <span className="text-xs text-slate-500">
            All exports respect the active date range ({rangeLabel}) and safely escape commas &amp; special characters.
          </span>
        </div>
        <div className="analytics-export-footer-actions flex flex-wrap gap-2.5">
          <button type="button" className={`export-btn ${ADMIN_EXPORT_BUTTON_CLASSES}`} onClick={handleExportSummary}>
            Sales Summary
          </button>
          <button type="button" className={`export-btn ${ADMIN_EXPORT_BUTTON_CLASSES}`} onClick={handleExportBestSelling}>
            Best-Selling Products
          </button>
          <button type="button" className={`export-btn ${ADMIN_EXPORT_BUTTON_CLASSES}`} onClick={handleExportCategories}>
            Sales by Category
          </button>
          <button type="button" className={`export-btn ${ADMIN_EXPORT_BUTTON_CLASSES}`} onClick={handleExportOrderStatus}>
            Order Status Report
          </button>
        </div>
      </div>
    </section>
  );
}

export default OrderAnalyticsSection;
