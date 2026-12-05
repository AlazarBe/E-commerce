import { useContext, useState } from "react";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import { formatCurrency } from "../utils/invoiceUtils";
import { DEFAULT_STORE_SETTINGS } from "../utils/storeSettingsUtils";

const SVG_WIDTH = 820;
const SVG_HEIGHT = 290;
const PADDING = { top: 22, right: 24, bottom: 44, left: 74 };
const PLOT_WIDTH = SVG_WIDTH - PADDING.left - PADDING.right;
const PLOT_HEIGHT = SVG_HEIGHT - PADDING.top - PADDING.bottom;

const formatCompactAmount = (value) => {
  const num = Number(value) || 0;
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return String(Math.round(num));
};

const computeNiceMaxY = (maxValue) => {
  if (!maxValue || maxValue <= 0) return 1000;
  const magnitude = 10 ** Math.floor(Math.log10(maxValue));
  const normalized = maxValue / magnitude;
  let niceFactor = 1;
  if (normalized > 5) niceFactor = 10;
  else if (normalized > 2) niceFactor = 5;
  else if (normalized > 1) niceFactor = 2;
  const ceiling = niceFactor * magnitude;
  return ceiling < maxValue ? ceiling * 2 : ceiling;
};

function RevenueChart({
  series,
  granularityMode = "auto",
  onGranularityChange,
  isInvalidRange = false,
}) {
  const { settings } = useContext(StoreSettingsContext);
  const currencySymbol =
    settings?.currencySymbol || DEFAULT_STORE_SETTINGS.currencySymbol;
  const [hoveredIndex, setHoveredIndex] = useState(null);

  const points = series?.points || [];
  const granularity = series?.granularity || "daily";

  const totalSeriesRevenue = points.reduce((sum, pt) => sum + pt.revenue, 0);
  const totalSeriesOrders = points.reduce((sum, pt) => sum + pt.orders, 0);
  const maxRevenue = points.reduce((max, pt) => Math.max(max, pt.revenue), 0);
  const peakPoint =
    points.length > 0 && maxRevenue > 0
      ? points.reduce((best, pt) => (pt.revenue > best.revenue ? pt : best), points[0])
      : null;

  const maxY = computeNiceMaxY(maxRevenue);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    value: maxY * ratio,
    y: PADDING.top + PLOT_HEIGHT * (1 - ratio),
  }));

  const count = points.length;
  const plotCoords = points.map((pt, idx) => {
    const x =
      count === 1
        ? PADDING.left + PLOT_WIDTH / 2
        : PADDING.left + (idx / (count - 1)) * PLOT_WIDTH;
    const y = PADDING.top + PLOT_HEIGHT * (1 - pt.revenue / maxY);
    return { ...pt, idx, x, y };
  });

  const xTickStep = count > 8 ? Math.ceil(count / 8) : 1;
  const sliceWidth = count > 1 ? PLOT_WIDTH / count : PLOT_WIDTH;
  const baselineY = PADDING.top + PLOT_HEIGHT;

  const linePath =
    plotCoords.length >= 2
      ? plotCoords
          .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
          .join(" ")
      : "";

  const areaPath =
    plotCoords.length >= 2
      ? `${linePath} L ${plotCoords[plotCoords.length - 1].x.toFixed(2)} ${baselineY} L ${plotCoords[0].x.toFixed(2)} ${baselineY} Z`
      : "";

  const activePoint =
    hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < plotCoords.length
      ? plotCoords[hoveredIndex]
      : null;

  const tooltipLeftPct = activePoint ? (activePoint.x / SVG_WIDTH) * 100 : 50;
  const tooltipTopPct = activePoint ? (activePoint.y / SVG_HEIGHT) * 100 : 20;

  return (
    <div className="analytics-chart-card rounded-2xl border border-gray-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)]">
      <div className="analytics-card-header flex flex-wrap items-center justify-between gap-3.5 border-b border-slate-100 px-[26px] py-5 max-[640px]:px-[18px]">
        <div>
          <div className="analytics-chart-title-row mb-[3px] flex items-center gap-2.5">
            <h3 className="m-0 text-[17px] font-extrabold tracking-[-0.01em] text-gray-900">Revenue Over Time</h3>
            <span className="analytics-granularity-badge inline-flex items-center rounded-full border border-blue-100 bg-blue-50 px-[9px] py-[3px] text-[11px] font-bold text-blue-700">
              {granularity === "monthly" ? "Monthly View" : "Daily View"}
            </span>
          </div>
          <p className="analytics-card-subtitle m-0 text-[12.5px] text-gray-500">
            Product revenue excluding cancelled orders &amp; shipping •{" "}
            <strong>{formatCurrency(totalSeriesRevenue, settings)}</strong> across{" "}
            <strong>{totalSeriesOrders}</strong>{" "}
            {totalSeriesOrders === 1 ? "order" : "orders"}
            {peakPoint ? ` • Peak: ${peakPoint.label} (${formatCurrency(peakPoint.revenue, settings)})` : ""}
          </p>
        </div>

        {onGranularityChange && (
          <div className="analytics-granularity-toggle inline-flex gap-0.5 rounded-[9px] border border-slate-200 bg-slate-100 p-[3px]" role="group" aria-label="Chart interval">
            {[
              { id: "auto", label: "Auto" },
              { id: "daily", label: "Daily" },
              { id: "monthly", label: "Monthly" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`granularity-btn cursor-pointer rounded-[7px] border-0 px-[11px] py-[5px] text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  granularityMode === opt.id
                    ? "active bg-white text-blue-700 shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
                    : "bg-transparent text-slate-600"
                }`}
                onClick={() => onGranularityChange(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {isInvalidRange ? (
        <div className="analytics-empty-box px-6 py-[38px] text-center text-[13.5px] text-gray-500">
          <p className="m-0">Start date cannot be after end date. Adjust the date filter to view the chart.</p>
        </div>
      ) : plotCoords.length === 0 ? (
        <div className="analytics-empty-box px-6 py-[38px] text-center text-[13.5px] text-gray-500">
          <p className="m-0">No data available for the selected date range.</p>
        </div>
      ) : (
        <div
          className="revenue-chart-viewport relative max-w-full overflow-x-auto px-5 pt-[18px] pb-[14px]"
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <svg
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            className="revenue-chart-svg"
            role="img"
            aria-label={`${granularity === "monthly" ? "Monthly" : "Daily"} product revenue chart`}
          >
            <defs>
              <linearGradient id="revenueAreaGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines and Y-axis ticks */}
            {yTicks.map((tick) => (
              <g key={tick.value}>
                <line
                  x1={PADDING.left}
                  y1={tick.y}
                  x2={SVG_WIDTH - PADDING.right}
                  y2={tick.y}
                  stroke={tick.value === 0 ? "#cbd5e1" : "#e2e8f0"}
                  strokeDasharray={tick.value === 0 ? undefined : "4 4"}
                  strokeWidth="1"
                />
                <text
                  x={PADDING.left - 10}
                  y={tick.y + 4}
                  textAnchor="end"
                  className="chart-axis-text"
                >
                  {formatCompactAmount(tick.value)}
                </text>
              </g>
            ))}

            {/* Y-axis unit label */}
            <text
              x={16}
              y={PADDING.top + PLOT_HEIGHT / 2}
              transform={`rotate(-90 16 ${PADDING.top + PLOT_HEIGHT / 2})`}
              textAnchor="middle"
              className="chart-axis-unit"
            >
              Revenue ({currencySymbol})
            </text>

            {/* Area & Line (2+ points) or single-day column (1 point) */}
            {plotCoords.length >= 2 ? (
              <>
                <path d={areaPath} fill="url(#revenueAreaGradient)" />
                <path
                  d={linePath}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <rect
                x={plotCoords[0].x - 28}
                y={plotCoords[0].y}
                width={56}
                height={Math.max(2, baselineY - plotCoords[0].y)}
                rx="6"
                fill="#2563eb"
                opacity="0.88"
              />
            )}

            {/* Active hover crosshair */}
            {activePoint && (
              <line
                x1={activePoint.x}
                y1={PADDING.top}
                x2={activePoint.x}
                y2={baselineY}
                stroke="#94a3b8"
                strokeDasharray="3 3"
                strokeWidth="1.2"
              />
            )}

            {/* Data point markers */}
            {plotCoords.map((pt) => {
              const isActive = hoveredIndex === pt.idx;
              const showDot = count <= 35 || isActive || pt.revenue > 0;
              if (!showDot) return null;
              return (
                <circle
                  key={pt.key}
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 5.5 : pt.revenue > 0 ? 3.5 : 2.2}
                  fill={isActive ? "#1d4ed8" : pt.revenue > 0 ? "#2563eb" : "#94a3b8"}
                  stroke="#ffffff"
                  strokeWidth={isActive ? "2.5" : "1.5"}
                />
              );
            })}

            {/* X-axis labels */}
            {plotCoords.map((pt, idx) => {
              const isLast = idx === count - 1;
              const isRegularTick = idx % xTickStep === 0;
              const farEnoughFromLast = count - 1 - idx >= Math.ceil(xTickStep / 2);
              if (!isLast && !(isRegularTick && farEnoughFromLast)) {
                return null;
              }
              return (
                <text
                  key={`x-${pt.key}`}
                  x={pt.x}
                  y={baselineY + 22}
                  textAnchor={
                    count === 1
                      ? "middle"
                      : idx === 0
                        ? "start"
                        : isLast
                          ? "end"
                          : "middle"
                  }
                  className="chart-axis-text"
                >
                  {pt.shortLabel}
                </text>
              );
            })}

            {/* Interactive hover / focus hit targets for every bucket */}
            {plotCoords.map((pt) => {
              const xStart =
                count === 1
                  ? PADDING.left
                  : Math.max(PADDING.left, pt.x - sliceWidth / 2);
              const hitWidth =
                count === 1
                  ? PLOT_WIDTH
                  : Math.min(
                      SVG_WIDTH - PADDING.right - xStart,
                      pt.idx === 0 || pt.idx === count - 1 ? sliceWidth / 2 + 12 : sliceWidth
                    );

              return (
                <rect
                  key={`hit-${pt.key}`}
                  x={xStart}
                  y={PADDING.top}
                  width={Math.max(8, hitWidth)}
                  height={PLOT_HEIGHT}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${pt.label}: ${formatCurrency(pt.revenue, settings)}, ${pt.orders} orders`}
                  onMouseEnter={() => setHoveredIndex(pt.idx)}
                  onFocus={() => setHoveredIndex(pt.idx)}
                  onBlur={() => setHoveredIndex(null)}
                />
              );
            })}
          </svg>

          {activePoint && (
            <div
              className="revenue-chart-tooltip pointer-events-none absolute z-20 min-w-[165px] -translate-x-1/2 -translate-y-[105%] rounded-[10px] bg-slate-900 px-[13px] py-2.5 text-white shadow-[0_10px_24px_rgba(15,23,42,0.25)]"
              style={{
                left: `${Math.min(82, Math.max(18, tooltipLeftPct))}%`,
                top: `${Math.max(8, Math.min(68, tooltipTopPct))}%`,
              }}
            >
              <div className="tooltip-date mb-1 text-[11px] font-bold text-blue-300">{activePoint.label}</div>
              <div className="tooltip-metric mb-1 flex items-center justify-between gap-3 text-xs">
                <span>Product Revenue</span>
                <strong className="text-[13px] text-white">{formatCurrency(activePoint.revenue, settings)}</strong>
              </div>
              <div className="tooltip-meta flex gap-1.5 text-[11px] text-slate-300">
                <span>
                  {activePoint.orders}{" "}
                  {activePoint.orders === 1 ? "order" : "orders"}
                </span>
                <span>•</span>
                <span>
                  {activePoint.units}{" "}
                  {activePoint.units === 1 ? "unit" : "units"}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default RevenueChart;
