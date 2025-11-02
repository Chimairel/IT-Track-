"use client";

import { useState, useEffect, useRef } from "react";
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
import io from "socket.io-client";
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
  saleDate: string;
}

interface Product {
  id: number;
  name: string;
  category: string;
  stockQuantity: number;
  price: number;
}

export default function DashboardPage() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [forecastPeriod, setForecastPeriod] = useState("1");
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({
    start: "",
    end: "",
  });
  const router = useRouter();

  const descriptiveRef = useRef<HTMLDivElement>(null);
  const predictiveRef = useRef<HTMLDivElement>(null);
  const prescriptiveRef = useRef<HTMLDivElement>(null);

  // --- Real-time updates ---
  useEffect(() => {
    const socket = io("http://localhost:4000");
    socket.on("new-sale", (sale: Sale) => setSales((prev) => [...prev, sale]));
    socket.on("stock-update", (updatedProduct: Product) => {
      setProducts((prev) =>
        prev.map((p) => (p.id === updatedProduct.id ? updatedProduct : p))
      );
      toast(
        `🔄 Stock updated: ${updatedProduct.name} now ${updatedProduct.stockQuantity}`
      );
    });
    return () => {
      socket.disconnect();
    };
  }, []);

  // --- Fetch initial data ---
  async function fetchAnalytics() {
    setLoading(true);
    try {
      const res = await fetch("/api/analytics");
      const data = await res.json();
      setSales(Array.isArray(data.sales) ? data.sales : []);
      setProducts(Array.isArray(data.products) ? data.products : []);
    } catch (err) {
      console.error(err);
      setSales([]);
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchAnalytics();
  }, []);

  // --- Include end date fully ---
  const filteredSales = sales.filter((s) => {
    if (!dateRange.start || !dateRange.end) return true;
    const saleDate = new Date(s.saleDate);
    const endDate = new Date(dateRange.end);
    endDate.setHours(23, 59, 59, 999);
    return saleDate >= new Date(dateRange.start) && saleDate <= endDate;
  });

  // --- Descriptive Analytics ---
  const totalRevenue = filteredSales.reduce(
    (sum, s) => sum + s.price * s.quantity,
    0
  );
  const totalItems = filteredSales.reduce((sum, s) => sum + s.quantity, 0);

  const topProducts = [...products]
    .sort(
      (a, b) =>
        filteredSales
          .filter((s) => s.productName === b.name)
          .reduce((sum, s) => sum + s.quantity, 0) -
        filteredSales
          .filter((s) => s.productName === a.name)
          .reduce((sum, s) => sum + s.quantity, 0)
    )
    .slice(0, 3);

  // --- Predictive Analytics ---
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
    if (!start || !end)
      return Object.keys(groupedByDate).sort(
        (a, b) => +new Date(a) - +new Date(b)
      );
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

  // Moving Average (3-day)
  const movingAverage = (data: number[], windowSize: number) =>
    data.map((_, i, arr) =>
      i < windowSize - 1
        ? null
        : arr.slice(i - windowSize + 1, i + 1).reduce((a, b) => a + b, 0) /
          windowSize
    );

  // Exponential Smoothing (α=0.3)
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

  // --- Linear Regression (Fixed for short or full range) ---
  const n = alignedRevenues.length;
  const xVals = alignedRevenues.map((_, i) => i + 1);
  const yVals = alignedRevenues;

  const sumX = xVals.reduce((a, b) => a + b, 0);
  const sumY = yVals.reduce((a, b) => a + b, 0);
  const sumXY = xVals.reduce((acc, xi, i) => acc + xi * yVals[i], 0);
  const sumXX = xVals.reduce((acc, xi) => acc + xi * xi, 0);

  const slope = n ? (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX) : 0;
  const intercept = n ? (sumY - slope * sumX) / n : 0;
  const linearValues = xVals.map((xi) => intercept + slope * xi);

  const forecastSteps = Number(forecastPeriod);
  const linearForecast = intercept + slope * (xVals.length + forecastSteps);

  const maForecast =
    movingAverage(alignedRevenues, 3).slice(-1)[0] ??
    alignedRevenues[alignedRevenues.length - 1];
  const emaForecast =
    exponentialSmoothing(alignedRevenues).slice(-1)[0] ??
    alignedRevenues[alignedRevenues.length - 1];

  // --- Safe forecast date computation (prevents "Invalid time value") ---
  let forecastLabel = "Forecast";
  if (fullDateKeys.length > 0) {
    const lastDate = new Date(fullDateKeys[fullDateKeys.length - 1]);
    if (!isNaN(lastDate.getTime())) {
      lastDate.setDate(lastDate.getDate() + forecastSteps);
      forecastLabel = lastDate.toISOString().slice(0, 10);
    }
  }

  // --- Chart Data ---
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
        fill: true,
      },
      {
        label: "Linear Regression",
        data: [...linearValues, linearForecast],
        borderColor: "#ef4444",
        borderDash: [2, 2],
      },
      {
        label: "Exponential Smoothing (α: 0.3)",
        data: [...exponentialSmoothing(alignedRevenues), emaForecast],
        borderColor: "#f59e0b",
        borderDash: [6, 4],
      },
      {
        label: "Moving Avg (w: 3)",
        data: [...movingAverage(alignedRevenues, 3), maForecast],
        borderColor: "#10b981",
        borderDash: [5, 5],
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    interaction: { mode: "index" as const, intersect: false },
    plugins: { tooltip: { enabled: true } },
    scales: { y: { beginAtZero: true } },
  };

  // --- Prescriptive Analytics ---
  const lowStockProducts = products.filter((p) => p.stockQuantity <= 5);
  const lowSalesCategories = Array.from(
    new Set(filteredSales.filter((s) => s.quantity <= 2).map((s) => s.category))
  );

  const trendDown =
    linearForecast < alignedRevenues[alignedRevenues.length - 1];
  const suggestions: { text: string; action?: () => void }[] = [
    ...lowStockProducts.map((p) => ({
      text: `⚠️ Low stock: ${p.name} (${p.stockQuantity} left)`,
      action: () => router.push("/manage-products"),
    })),
    ...lowSalesCategories.map((c) => ({
      text: `💰 Low performance in "${c}". Try promotions or bundles.`,
      action: () => router.push("/manage-products"),
    })),
    trendDown
      ? {
          text: "📉 Forecast predicts revenue drop — consider ads or limited-time sales.",
          action: () => router.push("/manage-products"),
        }
      : {
          text: "📈 Sales improving — great time to expand inventory or new ads!",
          action: () => router.push("/manage-products"),
        },
  ];

  return (
    <div className="p-8 space-y-16">
      {/* Header */}
      <div className="flex justify-between items-center mb-6 sticky top-0 bg-white z-10 p-2 shadow">
        <button
          onClick={() => router.push("/")}
          className="text-gray-700 hover:text-blue-600 cursor-pointer"
        >
          ← Back to Shop
        </button>
        <div className="flex gap-3">
          <button
            onClick={() =>
              descriptiveRef.current?.scrollIntoView({ behavior: "smooth" })
            }
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer"
          >
            Descriptive
          </button>
          <button
            onClick={() =>
              predictiveRef.current?.scrollIntoView({ behavior: "smooth" })
            }
            className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 cursor-pointer"
          >
            Predictive
          </button>
          <button
            onClick={() =>
              prescriptiveRef.current?.scrollIntoView({ behavior: "smooth" })
            }
            className="px-4 py-2 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 cursor-pointer"
          >
            Prescriptive
          </button>
        </div>
      </div>

      <h1 className="text-3xl font-bold text-center mb-4">
        📊 ShopVerse Analytics Dashboard
      </h1>

      {/* Date Range */}
      <div className="flex gap-2 mb-4 items-center">
        <label>
          From:{" "}
          <input
            type="date"
            value={dateRange.start}
            onChange={(e) =>
              setDateRange((p) => ({ ...p, start: e.target.value }))
            }
            className="border px-2 py-1 rounded"
          />
        </label>
        <label>
          To:{" "}
          <input
            type="date"
            value={dateRange.end}
            onChange={(e) =>
              setDateRange((p) => ({ ...p, end: e.target.value }))
            }
            className="border px-2 py-1 rounded"
          />
        </label>
        <button
          // onClick={fetchAnalytics}
          onClick={() => window.location.reload()}
          className="px-3 py-1 bg-gray-300 hover:bg-gray-400 rounded cursor-pointer"
        >
          Refresh
        </button>
      </div>

      {/* Descriptive */}
      <section ref={descriptiveRef}>
        <h2 className="text-2xl font-semibold mb-2">
          📄 Descriptive Analytics
        </h2>
        <div className="mb-4">
          <p>
            Total Revenue: <b>${totalRevenue.toFixed(2)}</b>
          </p>
          <p>
            Total Items Sold: <b>{totalItems}</b>
          </p>
        </div>
        <div className="max-h-96 overflow-y-auto bg-white shadow rounded-xl">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b bg-gray-100">
                <th className="p-3">Item</th>
                <th className="p-3">Category</th>
                <th className="p-3">Quantity</th>
                <th className="p-3">Price</th>
                <th className="p-3">Date</th>
              </tr>
            </thead>
            <tbody>
              {filteredSales.map((s) => (
                <tr key={s.id} className="border-b hover:bg-gray-50">
                  <td className="p-3">{s.productName}</td>
                  <td className="p-3">{s.category}</td>
                  <td className="p-3">{s.quantity}</td>
                  <td className="p-3">${s.price.toFixed(2)}</td>
                  <td className="p-3">
                    {new Date(s.saleDate).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Predictive */}
      <section ref={predictiveRef}>
        <h2 className="text-2xl font-semibold mb-2">📈 Predictive Analytics</h2>
        <div className="mb-4 flex gap-3 items-center">
          <span className="font-medium">Forecast period:</span>
          <select
            value={forecastPeriod}
            onChange={(e) => setForecastPeriod(e.target.value)}
            className="border rounded px-3 py-1"
          >
            <option value="1">Next day</option>
            <option value="7">Next week</option>
            <option value="30">Next month</option>
          </select>
        </div>

        <div
          className={`mb-4 p-4 rounded-lg ${
            trendDown ? "bg-red-100 text-red-800" : "bg-blue-50 text-blue-800"
          }`}
        >
          <p>
            {trendDown
              ? "📉 Warning: Revenue trending downward!"
              : "📈 Revenue trending upward."}
          </p>
          <p>💡 Forecast ({forecastPeriod} day(s)):</p>
          <ul className="list-disc pl-5">
            <li>Linear Regression: ${linearForecast.toFixed(2)}</li>
            <li>Exponential Smoothing: ${emaForecast?.toFixed(2)}</li>
            <li>Moving Average (3-day): ${maForecast?.toFixed(2)}</li>
          </ul>
          <p className="mt-2 text-sm text-gray-600">
            🔢 Regression details — Intercept (a): {intercept.toFixed(3)}, Slope
            (b): {slope.toFixed(3)}
          </p>
        </div>

        <div className="bg-white p-6 rounded-xl shadow">
          {loading ? (
            <div className="h-64 bg-gray-200 animate-pulse rounded-xl" />
          ) : (
            <Line data={chartData} options={chartOptions} />
          )}
        </div>
      </section>

      {/* Prescriptive */}
      <section ref={prescriptiveRef}>
        <h2 className="text-2xl font-semibold mb-2">
          🧠 Prescriptive Analytics
        </h2>
        <ul className="list-disc pl-5 space-y-2 text-gray-700 mb-6">
          {suggestions.map((s, i) => (
            <li
              key={i}
              className="cursor-pointer hover:text-blue-600"
              onClick={s.action}
            >
              {s.text}
            </li>
          ))}
        </ul>
        <button
          onClick={() => router.push("/manage-products")}
          className="px-5 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
        >
          🛠 Manage Products
        </button>
      </section>
    </div>
  );
}
