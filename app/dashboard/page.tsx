"use client";

import { useEffect, useState, useRef } from "react";
import { Line } from "react-chartjs-2";
import {
  Chart as ChartJS,
  LineElement,
  CategoryScale,
  LinearScale,
  PointElement,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

ChartJS.register(
  LineElement,
  CategoryScale,
  LinearScale,
  PointElement,
  Tooltip,
  Legend,
  Filler
);

interface Sale {
  id: number;
  productName: string;
  category: string;
  quantity: number;
  price: number;
  saleDate: string; // ISO string
}

// Configuration constants for new Prescriptive Analytics
const HIGH_VOLUME_THRESHOLD = 5; // Minimum quantity sold to qualify for Top Performer Strategy.

interface Suggestion {
  title: string;
  text: string;
  priority: "high" | "medium" | "low";
  icon: string;
}

export default function DashboardPage() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(false);
  const [forecastPeriod, setForecastPeriod] = useState("1");
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({
    start: "",
    end: "",
  });

  const router = useRouter();
  const descriptiveRef = useRef<HTMLDivElement | null>(null);
  const predictiveRef = useRef<HTMLDivElement | null>(null);
  const prescriptiveRef = useRef<HTMLDivElement | null>(null);

  // --- LOGIC: Fetch analytics (FIXED REFRESH LOGIC) ---
  async function fetchAnalytics(resetFilters = false) {
    setLoading(true);
    if (resetFilters) {
      // Hard refresh: Resetting the filters before fetching data
      setDateRange({ start: "", end: "" });
    }

    try {
      const res = await fetch("/api/analytics");
      const data = await res.json();
      setSales(Array.isArray(data.sales) ? data.sales : []);
    } catch (err) {
      console.error("fetchAnalytics error", err);
      toast.error("Failed to fetch analytics data");
      setSales([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchAnalytics();
  }, []);

  // --- LOGIC: Filter sales (NO CHANGE) ---
  const filteredSales = sales.filter((s) => {
    if (!dateRange.start || !dateRange.end) return true;
    const saleDate = new Date(s.saleDate);
    const startDate = new Date(dateRange.start);
    const endDate = new Date(dateRange.end);
    endDate.setHours(23, 59, 59, 999);
    return saleDate >= startDate && saleDate <= endDate;
  });

  // --- LOGIC: Top product(s) (NO CHANGE) ---
  const topProductsByQuantity = (() => {
    if (!filteredSales.length) return [] as { name: string; qty: number }[];

    const totals: Record<string, number> = {};
    filteredSales.forEach((s) => {
      const k = (s.productName || "Unknown").trim();
      totals[k] = (totals[k] || 0) + (s.quantity || 0);
    });

    const sorted = Object.entries(totals)
      .map(([name, qty]) => ({ name, qty }))
      .sort((a, b) => b.qty - a.qty);

    return sorted;
  })();

  const topProductName = topProductsByQuantity[0]?.name ?? "N/A";
  const topProductQty = topProductsByQuantity[0]?.qty ?? 0;

  // --- LOGIC: Predictive (Revenue calculation, Smoothing, Regression) (NO CHANGE) ---
  const toDateKey = (isoOrDate: string | Date) =>
    new Date(isoOrDate).toISOString().slice(0, 10);

  const groupedByDate = filteredSales.reduce<Record<string, number>>(
    (acc, s) => {
      const key = toDateKey(s.saleDate);
      acc[key] = (acc[key] || 0) + s.price * s.quantity;
      return acc;
    },
    {}
  );

  function getDateRangeKeys(start?: string, end?: string) {
    if (!start || !end) {
      return Object.keys(groupedByDate).sort(
        (a, b) => +new Date(a) - +new Date(b)
      );
    }
    const keys: string[] = [];
    let cur = new Date(start);
    const endD = new Date(end);
    while (cur <= endD) {
      keys.push(cur.toISOString().slice(0, 10));
      cur.setDate(cur.getDate() + 1);
    }
    return keys;
  }

  const fullDateKeys = getDateRangeKeys(
    dateRange.start || undefined,
    dateRange.end || undefined
  );

  const alignedRevenues = fullDateKeys.map((d) => groupedByDate[d] || 0);

  const movingAverage = (data: number[], windowSize: number) =>
    data.map((_, i, arr) =>
      i < windowSize - 1
        ? null
        : arr.slice(i - windowSize + 1, i + 1).reduce((a, b) => a + b, 0) /
          windowSize
    );

  const exponentialSmoothing = (data: number[], alpha = 0.3) => {
    if (!data.length) return [];
    const result: (number | null)[] = [null];
    for (let i = 1; i < data.length; i++) {
      result.push(
        alpha * data[i - 1] + (1 - alpha) * (result[i - 1] ?? data[i - 1])
      );
    }
    return result;
  };

  const nPred = alignedRevenues.length;
  const xVals = alignedRevenues.map((_, i) => i + 1);
  const yVals = alignedRevenues;
  const sumX = xVals.reduce((a, b) => a + b, 0);
  const sumY = yVals.reduce((a, b) => a + b, 0);
  const sumXY = xVals.reduce((acc, xi, i) => acc + xi * yVals[i], 0);
  const sumXX = xVals.reduce((acc, xi) => acc + xi * xi, 0);

  const slope =
    nPred && nPred * sumXX - sumX * sumX !== 0
      ? (nPred * sumXY - sumX * sumY) / (nPred * sumXX - sumX * sumX)
      : 0;
  const intercept = nPred ? (sumY - slope * sumX) / nPred : 0;
  const linearValues = xVals.map((xi) => intercept + slope * xi);

  const forecastSteps = Math.max(1, Number(forecastPeriod) || 1);
  const linearForecast = intercept + slope * (xVals.length + forecastSteps);
  const maForecast =
    movingAverage(alignedRevenues, 3).slice(-1)[0] ??
    alignedRevenues[alignedRevenues.length - 1] ??
    0;
  const emaForecast =
    exponentialSmoothing(alignedRevenues).slice(-1)[0] ??
    alignedRevenues[alignedRevenues.length - 1] ??
    0;

  let forecastLabel = "Forecast";
  if (fullDateKeys.length > 0) {
    const lastKey = fullDateKeys[fullDateKeys.length - 1];
    const lastDate = new Date(lastKey);
    if (!isNaN(lastDate.getTime())) {
      const fDate = new Date(lastDate);
      fDate.setDate(fDate.getDate() + forecastSteps);
      forecastLabel = fDate.toISOString().slice(0, 10);
    }
  }

  // --- LOGIC: Chart Data & Options (NO CHANGE) ---
  const chartData = {
    labels: [
      ...fullDateKeys.map((d) => new Date(d).toLocaleDateString()),
      forecastLabel,
    ],
    datasets: [
      {
        label: "Actual Revenue",
        data: [...alignedRevenues, null],
        borderColor: "#3b82f6",
        backgroundColor: "rgba(59,130,246,0.08)",
        tension: 0.35,
        fill: true,
        pointBackgroundColor: "#3b82f6",
      },
      {
        label: "Linear Regression",
        data: [...linearValues, linearForecast],
        borderColor: "#ef4444",
        borderDash: [4, 4],
        pointRadius: 0,
        tension: 0.35,
      },
      {
        label: "Exponential Smoothing (α=0.3)",
        data: [...exponentialSmoothing(alignedRevenues), emaForecast],
        borderColor: "#f59e0b",
        borderDash: [6, 4],
        pointRadius: 0,
        tension: 0.35,
      },
      {
        label: "Moving Avg (w=3)",
        data: [...movingAverage(alignedRevenues, 3), maForecast],
        borderColor: "#10b981",
        borderDash: [4, 4],
        pointRadius: 0,
        tension: 0.35,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index" as const, intersect: false },
    plugins: {
      tooltip: { enabled: true, mode: "index" as const, intersect: false },
      legend: {
        position: "bottom" as const,
        labels: { usePointStyle: true, padding: 16 },
      },
    },
    scales: {
      y: { beginAtZero: true, title: { display: true, text: "Revenue ($)" } },
      x: { title: { display: true, text: "Date" } },
    },
  };

  // --- LOGIC: Prescriptive (FIXED & REVAMPED LOGIC) ---
  const suggestions: Suggestion[] = [];

  if (filteredSales.length > 0) {
    // 1. Group sales by product to get total Qty and Revenue per Product
    const productSummary: Record<
      string,
      { totalQty: number; avgPrice: number; totalRevenue: number }
    > = {};
    filteredSales.forEach((s) => {
      const name = s.productName;
      if (!productSummary[name]) {
        productSummary[name] = { totalQty: 0, avgPrice: 0, totalRevenue: 0 };
      }
      productSummary[name].totalQty += s.quantity;
      productSummary[name].totalRevenue += s.quantity * s.price;
      productSummary[name].avgPrice =
        productSummary[name].totalRevenue / productSummary[name].totalQty;
    });

    const detailedProducts = Object.entries(productSummary).map(
      ([name, summary]) => ({
        name,
        ...summary,
      })
    );

    // 1. High-Margin/Low-Volume Opportunity (Need Promotion)
    const highValueLowVolume = detailedProducts
      .filter((p) => p.avgPrice > 100 && p.totalQty < HIGH_VOLUME_THRESHOLD)
      .sort((a, b) => b.avgPrice - a.avgPrice)
      .slice(0, 3);

    if (highValueLowVolume.length > 0) {
      const productNames = highValueLowVolume.map((p) => p.name).join(", ");
      suggestions.push({
        title: "High-Margin Promotion",
        icon: "💰",
        text: `Products **${productNames}** have a high unit price ($${highValueLowVolume[0].avgPrice.toFixed(
          2
        )} average) but low sales volume. Launch targeted digital ads with a 15% discount to unlock these margins.`,
        priority: "high",
      });
    }

    // 2. Stagnant Inventory Risk (Need Liquidation)
    const stagnantProducts = detailedProducts
      .filter((p) => p.totalQty <= 1)
      .slice(0, 3);

    if (stagnantProducts.length > 0) {
      const productNames = stagnantProducts.map((p) => p.name).join(", ");
      suggestions.push({
        title: "Inventory Liquidation",
        icon: "🛑",
        text: `Products **${productNames}** have sold only 1 unit or less in this period. Initiate a "Clearance Sale" with 50% liquidation pricing to free up warehouse space and capital.`,
        priority: "high",
      });
    }

    // 3. Top Performer Strategy (Price Increase/Bundle)
    if (topProductName !== "N/A" && topProductQty >= HIGH_VOLUME_THRESHOLD) {
      suggestions.push({
        title: "Top Performer Optimization",
        icon: "⭐",
        text: `The top product, **${topProductName}** (${topProductQty} units sold), is selling fast. Test a small 5% price increase or create a high-margin bundle package to maximize profit.`,
        priority: "medium",
      });
    }

    // 4. Leading Category Focus (FIXED TYPESCRIPT ERROR HERE)
    const salesByCategory: Record<string, number> = filteredSales.reduce(
      (acc, s) => {
        // TypeScript fix applied: acc is now explicitly typed as Record<string, number>
        acc[s.category] = (acc[s.category] || 0) + s.price * s.quantity;
        return acc;
      },
      {} as Record<string, number>
    ); // <-- FIX: Type assertion added

    const topCategory =
      Object.entries(salesByCategory).sort(
        ([, revenueA], [, revenueB]) => revenueB - revenueA
      )[0]?.[0] ?? "All Products";

    const topCategoryRevenue =
      salesByCategory[topCategory]?.toFixed(2) ?? "0.00";

    if (topCategory !== "All Products") {
      suggestions.push({
        title: "Category Resource Allocation",
        icon: "🎯",
        text: `The **${topCategory}** category is the strongest revenue driver ($${topCategoryRevenue}). Reallocate 20% of the lowest performing category's ad budget to ${topCategory}.`,
        priority: "medium",
      });
    }
  } else {
    // Fallback if no sales data exists
    suggestions.push({
      title: "Data Pending",
      icon: "ℹ️",
      text: "No sales records found in the current filter. Ensure backend is running and fetch all data using the 'Hard Refresh' button.",
      priority: "low",
    });
  }

  const sortedSuggestions = suggestions.sort(
    (a, b) =>
      ({ high: 3, medium: 2, low: 1 }[b.priority] -
      { high: 3, medium: 2, low: 1 }[a.priority])
  );

  // --- LOGIC: Utilities for scrolling (NO CHANGE) ---
  const scrollToRef = (ref: React.RefObject<HTMLElement | null>) =>
    ref.current?.scrollIntoView({ behavior: "smooth" });

  // ---------------------------------------------------------------- //
  // --- START: JSX / Design Restoration ---
  // ---------------------------------------------------------------- //

  // Utility function for styling based on priority
  const getPriorityClasses = (priority: Suggestion["priority"]) => {
    switch (priority) {
      case "high":
        return {
          bg: "bg-red-50",
          border: "border-red-500",
          text: "text-red-700",
          actionText: "text-red-600 hover:bg-red-100",
        };
      case "medium":
        return {
          bg: "bg-yellow-50",
          border: "border-yellow-500",
          text: "text-yellow-700",
          actionText: "text-yellow-600 hover:bg-yellow-100",
        };
      case "low":
      default:
        return {
          bg: "bg-green-50",
          border: "border-green-500",
          text: "text-green-700",
          actionText: "text-green-600 hover:bg-green-100",
        };
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-16">
      {/* 1. Header (Sticky, Shadowed, Modern Buttons) */}
      <header className="sticky top-0 bg-white shadow-md z-20">
        <div className="container mx-auto px-6 py-4 flex justify-between items-center">
          <button
            onClick={() => router.push("/")}
            className="flex items-center text-lg font-medium text-gray-700 hover:text-blue-600 transition duration-150"
          >
            <span className="mr-2">←</span> Back to Shop
          </button>
          <nav className="flex space-x-4">
            <button
              onClick={() => scrollToRef(descriptiveRef)}
              className="px-4 py-2 bg-blue-500 text-white font-semibold rounded-full shadow-md hover:bg-blue-600 transition"
            >
              Descriptive
            </button>
            <button
              onClick={() => scrollToRef(predictiveRef)}
              className="px-4 py-2 bg-green-500 text-white font-semibold rounded-full shadow-md hover:bg-green-600 transition"
            >
              Predictive
            </button>
            <button
              onClick={() => scrollToRef(prescriptiveRef)}
              className="px-4 py-2 bg-yellow-500 text-white font-semibold rounded-full shadow-md hover:bg-yellow-600 transition"
            >
              Prescriptive
            </button>
          </nav>
        </div>
      </header>

      <main className="container mx-auto px-6 py-10 space-y-12">
        <h1 className="text-4xl font-extrabold text-center text-gray-900">
          🛍️ ShopVerse Analytics Dashboard
        </h1>

        {/* 2. Date Range and Refresh Control Card (Elevated Design) */}
        <div className="bg-white p-6 rounded-xl shadow-lg flex flex-wrap gap-6 items-center justify-between border-t-4 border-gray-200">
          <div className="flex gap-4 items-center">
            <label className="text-gray-700 font-medium">
              Start Date:
              <input
                type="date"
                value={dateRange.start}
                onChange={(e) =>
                  setDateRange((p) => ({ ...p, start: e.target.value }))
                }
                className="ml-2 border border-gray-300 px-3 py-1.5 rounded-lg focus:ring-blue-500 focus:border-blue-500 transition duration-150"
              />
            </label>
            <label className="text-gray-700 font-medium">
              End Date:
              <input
                type="date"
                value={dateRange.end}
                onChange={(e) =>
                  setDateRange((p) => ({ ...p, end: e.target.value }))
                }
                className="ml-2 border border-gray-300 px-3 py-1.5 rounded-lg focus:ring-blue-500 focus:border-blue-500 transition duration-150"
              />
            </label>
          </div>
          <button
            onClick={() => fetchAnalytics(true)} // <-- HARD REFRESH CALL
            className="px-4 py-1.5 bg-gray-700 text-white font-medium rounded-lg shadow-md hover:bg-gray-800 transition duration-150 flex items-center"
          >
            <span className="mr-2">🔄</span> Hard Refresh Data (Reset Filters)
          </button>
        </div>

        {/* --- Descriptive Analytics Section --- */}
        <section ref={descriptiveRef} className="space-y-6">
          <h2 className="text-3xl font-bold text-gray-800 border-b-2 border-blue-500 pb-2 flex items-center">
            <span className="mr-3 text-blue-500">📄</span> Descriptive
            Analytics: What Happened?
          </h2>

          {/* Key Metrics Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white p-6 rounded-xl shadow-lg border-l-4 border-blue-500">
              <p className="text-sm font-medium text-gray-500">Total Revenue</p>
              <p className="text-3xl font-extrabold text-gray-900 mt-1">
                ${alignedRevenues.reduce((a, b) => a + b, 0).toFixed(2)}
              </p>
            </div>
            <div className="bg-white p-6 rounded-xl shadow-lg border-l-4 border-blue-500">
              <p className="text-sm font-medium text-gray-500">Items Sold</p>
              <p className="text-3xl font-extrabold text-gray-900 mt-1">
                {filteredSales.reduce((a, b) => a + b.quantity, 0)}
              </p>
            </div>
            <div className="bg-white p-6 rounded-xl shadow-lg border-l-4 border-blue-500">
              <p className="text-sm font-medium text-gray-500">
                Top Product (by Qty)
              </p>
              <p className="text-2xl font-bold text-gray-900 mt-1 truncate">
                {topProductName}
              </p>
              <p className="text-sm text-gray-500 mt-1">
                {topProductQty > 0
                  ? `${topProductQty} units sold`
                  : "No sales data"}
              </p>
            </div>
          </div>

          {/* Sales Data Table */}
          <div className="bg-white p-6 rounded-xl shadow-lg">
            <h3 className="text-xl font-semibold mb-4 text-gray-800">
              Recent Sales Data ({filteredSales.length} records)
            </h3>
            <div className="max-h-96 overflow-y-auto border border-gray-200 rounded-lg">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="p-4 text-left text-xs font-bold text-gray-600 uppercase tracking-wider">
                      Product Name
                    </th>
                    <th className="p-4 text-left text-xs font-bold text-gray-600 uppercase tracking-wider">
                      Category
                    </th>
                    <th className="p-4 text-left text-xs font-bold text-gray-600 uppercase tracking-wider">
                      Qty
                    </th>
                    <th className="p-4 text-left text-xs font-bold text-gray-600 uppercase tracking-wider">
                      Price
                    </th>
                    <th className="p-4 text-left text-xs font-bold text-gray-600 uppercase tracking-wider">
                      Sale Date
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="text-center p-4 text-gray-500">
                        Loading sales data...
                      </td>
                    </tr>
                  ) : filteredSales.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center p-4 text-gray-500">
                        No sales records found in the selected date range.
                      </td>
                    </tr>
                  ) : (
                    filteredSales.map((s) => (
                      <tr
                        key={s.id}
                        className="hover:bg-blue-50 transition duration-100"
                      >
                        <td className="p-4 whitespace-nowrap text-sm font-medium text-gray-900">
                          {s.productName}
                        </td>
                        <td className="p-4 whitespace-nowrap text-sm text-gray-500">
                          {s.category}
                        </td>
                        <td className="p-4 whitespace-nowrap text-sm text-gray-500">
                          {s.quantity}
                        </td>
                        <td className="p-4 whitespace-nowrap text-sm text-gray-500">
                          ${s.price.toFixed(2)}
                        </td>
                        <td className="p-4 whitespace-nowrap text-sm text-gray-500">
                          {new Date(s.saleDate).toLocaleDateString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* --- Predictive Analytics Section (NO CHANGE) --- */}
        <section ref={predictiveRef} className="space-y-6">
          <h2 className="text-3xl font-bold text-gray-800 border-b-2 border-green-500 pb-2 flex items-center">
            <span className="mr-3 text-green-500">📈</span> Predictive
            Analytics: What Will Happen?
          </h2>

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* Forecast Control and Summary Card */}
            <div className="lg:col-span-1 bg-white p-6 rounded-xl shadow-lg space-y-4 border-l-4 border-green-500">
              <h3 className="text-xl font-semibold text-gray-800">
                Forecast Settings
              </h3>
              <div className="flex flex-col gap-2">
                <label className="text-gray-700 font-medium">
                  Forecast Period:
                </label>
                <select
                  value={forecastPeriod}
                  onChange={(e) => setForecastPeriod(e.target.value)}
                  className="border border-gray-300 rounded-lg px-3 py-2 bg-white focus:ring-green-500 focus:border-green-500 transition duration-150"
                >
                  <option value="1">Next Day</option>
                </select>
              </div>

              <div
                className={`p-4 rounded-lg mt-4 shadow-inner ${
                  slope < 0
                    ? "bg-red-100 border border-red-400"
                    : "bg-green-100 border border-green-400"
                } transition duration-300`}
              >
                <p
                  className={`font-bold ${
                    slope < 0 ? "text-red-800" : "text-green-800"
                  }`}
                >
                  {slope < 0
                    ? "📉 Revenue Trend: DOWN"
                    : "📈 Revenue Trend: UP"}
                </p>
                <p className="text-sm mt-1 text-gray-700">
                  Forecast for **{forecastLabel}**:
                </p>
                <ul className="text-sm mt-2 space-y-1 list-none p-0 text-gray-800">
                  <li className="flex justify-between">
                    <span>Linear Regression:</span>{" "}
                    <span className="font-bold">
                      ${linearForecast.toFixed(2)}
                    </span>
                  </li>
                  <li className="flex justify-between">
                    <span>Exp. Smoothing:</span>{" "}
                    <span className="font-bold">
                      ${emaForecast?.toFixed(2)}
                    </span>
                  </li>
                  <li className="flex justify-between">
                    <span>Moving Avg (3-day):</span>{" "}
                    <span className="font-bold">${maForecast?.toFixed(2)}</span>
                  </li>
                </ul>
              </div>
            </div>

            {/* Chart Area */}
            <div className="lg:col-span-3 bg-white p-6 rounded-xl shadow-lg h-96">
              <h3 className="text-xl font-semibold mb-4 text-gray-800">
                Revenue and Forecast Trend Chart
              </h3>
              <div className="h-full">
                <Line data={chartData} options={chartOptions as any} />
              </div>
            </div>
          </div>
        </section>

        {/* --- Prescriptive Analytics Section (NEW DESIGN) --- */}
        <section ref={prescriptiveRef} className="space-y-6">
          <h2 className="text-3xl font-bold text-gray-800 border-b-2 border-yellow-500 pb-2 flex items-center">
            <span className="mr-3 text-yellow-500">🧠</span> Prescriptive
            Analytics: What Should Be Done?
          </h2>

          <div className="bg-white p-6 rounded-xl shadow-lg">
            <h3 className="text-xl font-semibold mb-4 text-gray-800">
              Actionable Suggestions ({sortedSuggestions.length} Total)
            </h3>

            {/* Grid for High and Medium Priority Suggestions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {sortedSuggestions.map((s, i) => {
                const classes = getPriorityClasses(s.priority);

                // Only render High and Medium suggestions in the grid
                if (s.priority === "high" || s.priority === "medium") {
                  return (
                    <div
                      key={i}
                      className={`${classes.bg} p-5 rounded-xl shadow-md border-l-4 ${classes.border} transition duration-150 flex flex-col justify-between`}
                    >
                      <div>
                        <div className="flex items-center mb-2">
                          <span className={`text-2xl mr-3 ${classes.text}`}>
                            {s.icon}
                          </span>
                          <h4 className="font-extrabold text-lg text-gray-900">
                            {s.title.toUpperCase()}
                          </h4>
                        </div>
                        <p
                          className="text-gray-700 text-sm"
                          dangerouslySetInnerHTML={{ __html: s.text }}
                        ></p>
                      </div>
                      <button
                        className={`mt-4 w-full text-sm font-semibold py-2 rounded-lg transition duration-200 ${classes.actionText} bg-white border border-gray-300`}
                      >
                        → Implement Action
                      </button>
                    </div>
                  );
                }
                return null; // Skip rendering Low priority in the main grid
              })}
            </div>

            {/* Low Priority/Info Suggestions (Below the grid, if any) */}
            {sortedSuggestions.filter((s) => s.priority === "low").length >
              0 && (
              <div className="mt-6 pt-4 border-t border-gray-200">
                <h4 className="font-semibold text-gray-700 mb-3">
                  Informational Notes
                </h4>
                {sortedSuggestions
                  .filter((s) => s.priority === "low")
                  .map((s, i) => {
                    const classes = getPriorityClasses(s.priority);
                    return (
                      <div
                        key={`low-${i}`}
                        className={`${classes.bg} p-4 rounded-lg border-l-4 ${classes.border} mb-3 flex items-start`}
                      >
                        <span className={`text-xl mr-3 ${classes.text}`}>
                          {s.icon}
                        </span>
                        <p
                          className="text-gray-700 text-sm"
                          dangerouslySetInnerHTML={{ __html: s.text }}
                        ></p>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
