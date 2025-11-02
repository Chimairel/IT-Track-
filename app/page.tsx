"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import io from "socket.io-client";

interface Product {
  id: number;
  name: string;
  category: string;
  price: number;
  stockQuantity: number;
}

interface ProductResponse {
  products: Product[];
  totalPages: number;
  currentPage: number;
}

// ✅ Initialize Socket.IO connection (only once)
const socket = io(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000");

export default function ShopPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [simulatedDate, setSimulatedDate] = useState<string>(
    new Date().toISOString().split("T")[0]
  );

  // 📦 Fetch products
  async function fetchProducts(pageNum = 1) {
    try {
      setLoading(true);
      const res = await fetch(`/api/products?page=${pageNum}`);
      const data: ProductResponse = await res.json();
      setProducts(data.products);
      setTotalPages(data.totalPages);
      setPage(data.currentPage);
    } catch (err) {
      console.error("Error fetching products:", err);
      toast.error("Failed to load products");
    } finally {
      setLoading(false);
    }
  }

  // 🛒 Handle purchase
  async function buyProduct(id: number) {
    const product = products.find((p) => p.id === id);
    if (!product) return;

    // Optimistic UI update
    setProducts((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, stockQuantity: Math.max(0, p.stockQuantity - 1) }
          : p
      )
    );

    const toastId = toast.loading(`Processing ${product.name}...`);

    try {
      const res = await fetch("/api/buy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: id, saleDate: simulatedDate }),
      });

      if (!res.ok) throw new Error("Purchase failed");

      const updatedProduct: Product = await res.json();
      setProducts((prev) =>
        prev.map((p) => (p.id === updatedProduct.id ? updatedProduct : p))
      );

      // 🔔 Custom toast
      toast.custom(
        (t) => (
          <div
            className={`${
              t.visible ? "animate-enter" : "animate-leave"
            } max-w-sm w-full bg-white shadow-lg rounded-lg pointer-events-auto flex ring-1 ring-black ring-opacity-5`}
          >
            <div className="flex-1 w-0 p-4">
              <p className="text-sm font-semibold text-gray-900">
                ✅ {product.name}
              </p>
              <p className="text-sm text-gray-600">{product.category}</p>
              <p className="text-xs text-gray-400 mt-1">
                Purchased on {simulatedDate}
              </p>
            </div>
          </div>
        ),
        { id: toastId, duration: 2000 }
      );

      // 🔄 Emit real-time update
      socket.emit("purchase", {
        productId: id,
        name: product.name,
        category: product.category,
        saleDate: simulatedDate,
      });
    } catch (err) {
      fetchProducts(page);
      toast.error(`❌ Failed to buy ${product.name}`, { id: toastId });
    }
  }

  // 🧠 Listen for real-time stock updates (optional, if you want sync across browsers)
  useEffect(() => {
    fetchProducts(page);

    socket.on("update-products", () => {
      fetchProducts(page);
    });

    return () => {
      socket.off("update-products");
    };
  }, [page]);

  return (
    <div className="p-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-center mb-8">
        <h1
          onClick={() => router.push("/")}
          className="text-3xl font-bold cursor-pointer hover:text-blue-600 transition"
        >
          🛍️ ShopVerse
        </h1>

        <div className="flex items-center gap-3 mt-4 md:mt-0">
          <label className="text-gray-600 font-medium">Simulated Date:</label>
          <input
            type="date"
            value={simulatedDate}
            onChange={(e) => setSimulatedDate(e.target.value)}
            className="border rounded-lg px-3 py-2 text-gray-700 cursor-pointer hover:border-blue-400 transition"
          />
          {/* 📊 Dashboard button */}
          <button
            onClick={() => router.push("/dashboard")}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg shadow cursor-pointer"
          >
            View Dashboard
          </button>
        </div>
      </div>

      {/* Products */}
      {loading ? (
        <p className="text-center text-gray-500">Loading...</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          {products.map((p) => (
            <div
              key={p.id}
              className="bg-white rounded-xl shadow p-4 flex flex-col justify-between transition-transform hover:scale-105 duration-150 cursor-pointer"
            >
              <div>
                <div className="h-40 bg-gray-100 rounded mb-3 flex items-center justify-center text-gray-400">
                  <span>📦 {p.name}</span>
                </div>
                <p className="text-lg font-semibold">{p.name}</p>
                <p className="text-gray-500">Category: {p.category}</p>
                <p className="text-blue-600 font-bold">${p.price.toFixed(2)}</p>
                <p className="text-sm text-gray-500">
                  Stock:{" "}
                  <span
                    className={
                      p.stockQuantity > 0
                        ? "text-green-600 font-semibold"
                        : "text-red-500 font-semibold"
                    }
                  >
                    {p.stockQuantity}
                  </span>
                </p>
              </div>
              <button
                onClick={() => buyProduct(p.id)}
                disabled={p.stockQuantity <= 0}
                className={`mt-3 py-2 rounded-lg text-white transition-all cursor-pointer ${
                  p.stockQuantity > 0
                    ? "bg-blue-600 hover:bg-blue-700"
                    : "bg-gray-400 cursor-not-allowed"
                }`}
              >
                {p.stockQuantity > 0 ? "Buy Now" : "Out of Stock"}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      <div className="flex justify-center mt-8 gap-2">
        <button
          onClick={() => setPage((prev) => Math.max(1, prev - 1))}
          disabled={page === 1}
          className="px-4 py-2 bg-gray-200 rounded disabled:opacity-50 cursor-pointer hover:bg-gray-300"
        >
          ← Prev
        </button>

        <span className="px-4 py-2 text-gray-700 select-none">
          Page {page} of {totalPages}
        </span>

        <button
          onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
          disabled={page === totalPages}
          className="px-4 py-2 bg-gray-200 rounded disabled:opacity-50 cursor-pointer hover:bg-gray-300"
        >
          Next →
        </button>
      </div>
    </div>
  );
}
