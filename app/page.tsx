"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import io from "socket.io-client";
import { ShoppingBag, LayoutDashboard, Calendar } from "lucide-react"; // Using lucide icons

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
// Note: Assuming NEXT_PUBLIC_SITE_URL is defined in the environment.
const socket = io(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000");

export default function App() {
  // Constant for products per page
  const PRODUCTS_PER_PAGE = 8;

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
      // Simulating fetch to /api/products, now including pageSize
      const res = await fetch(
        `/api/products?page=${pageNum}&pageSize=${PRODUCTS_PER_PAGE}`
      );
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
    if (!product || product.stockQuantity <= 0) return;

    // Optimistic UI update
    setProducts((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, stockQuantity: Math.max(0, p.stockQuantity - 1) }
          : p
      )
    );

    const toastId = toast.loading(`Processing purchase for ${product.name}...`);

    try {
      // Simulating API call to /api/buy
      const res = await fetch("/api/buy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: id, saleDate: simulatedDate }),
      });

      if (!res.ok) throw new Error("Purchase failed");

      const updatedProduct: Product = await res.json();

      // Update state with the final server data
      setProducts((prev) =>
        prev.map((p) => (p.id === updatedProduct.id ? updatedProduct : p))
      );

      // 🔔 Custom success toast
      toast.custom(
        (t) => (
          <div
            className={`${
              t.visible ? "animate-enter" : "animate-leave"
            } max-w-sm w-full bg-white shadow-xl rounded-lg pointer-events-auto flex ring-1 ring-gray-200`}
          >
            <div className="flex-1 w-0 p-4">
              <div className="flex items-start">
                <ShoppingBag className="h-5 w-5 text-indigo-500 mr-2" />
                <div className="flex-1">
                  <p className="text-sm font-bold text-gray-900">
                    Purchase Successful!
                  </p>
                  <p className="text-sm text-gray-600">
                    One unit of **{product.name}** was purchased.
                  </p>
                  <p className="text-xs text-gray-400 mt-1 flex items-center">
                    <Calendar className="h-3 w-3 inline-block mr-1" />
                    Sale Date: {simulatedDate}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex border-l border-gray-100">
              <button
                onClick={() => toast.dismiss(t.id)}
                className="w-full border border-transparent rounded-none rounded-r-lg p-4 flex items-center justify-center text-sm font-medium text-gray-500 hover:text-gray-700 focus:outline-none"
              >
                Close
              </button>
            </div>
          </div>
        ),
        { id: toastId, duration: 4000, position: "top-right" }
      );

      // 🔄 Emit real-time update
      socket.emit("purchase", {
        productId: id,
        name: product.name,
        category: product.category,
        saleDate: simulatedDate,
      });
    } catch (err) {
      // Revert optimistic update and refetch correct state
      fetchProducts(page);
      toast.error(`❌ Failed to buy ${product.name}. Please try again.`, {
        id: toastId,
      });
    }
  }

  // 🧠 Listen for real-time stock updates and initial fetch
  useEffect(() => {
    fetchProducts(page);

    socket.on("update-products", () => {
      fetchProducts(page);
    });

    return () => {
      socket.off("update-products");
    };
  }, [page]);

  // Use a mock router push function for navigation (since useRouter is unavailable)
  const safeRouter = {
    push: (path: string) => {
      if (typeof window !== "undefined") {
        window.location.href = path;
      } else {
        console.log(`Navigating to: ${path}`);
      }
    },
  };

  // --- UI Components ---

  const Header = () => (
    <header className="flex flex-col md:flex-row justify-between items-center mb-10 p-6 bg-white rounded-xl shadow-lg border border-gray-100">
      <h1
        onClick={() => safeRouter.push("/")}
        className="text-4xl font-extrabold text-indigo-700 cursor-pointer transition hover:text-indigo-900 tracking-tight"
      >
        <ShoppingBag className="inline-block w-8 h-8 mr-2" />
        ShopVerse Inventory
      </h1>

      <div className="flex flex-col sm:flex-row items-center gap-4 mt-4 md:mt-0">
        <div className="flex items-center space-x-2 bg-gray-50 p-2 rounded-lg border border-gray-200">
          <Calendar className="w-5 h-5 text-gray-500" />
          <input
            type="date"
            value={simulatedDate}
            onChange={(e) => setSimulatedDate(e.target.value)}
            className="bg-gray-50 text-gray-700 font-medium focus:outline-none cursor-pointer"
          />
        </div>

        {/* 📊 Dashboard button */}
        <button
          onClick={() => safeRouter.push("/dashboard")}
          className="flex items-center justify-center bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-6 py-2.5 rounded-xl shadow-lg transform transition duration-200 hover:scale-[1.02]"
        >
          <LayoutDashboard className="w-5 h-5 mr-2" />
          View Dashboard
        </button>
      </div>
    </header>
  );

  const ProductCard = ({ p }: { p: Product }) => {
    const isOutOfStock = p.stockQuantity <= 0;
    const stockClass = isOutOfStock
      ? "text-red-500 bg-red-50 ring-red-200"
      : "text-green-600 bg-green-50 ring-green-200";

    return (
      <div
        key={p.id}
        className="bg-white rounded-2xl shadow-xl ring-1 ring-gray-100 p-6 flex flex-col justify-between transition-transform hover:shadow-2xl duration-300"
      >
        <div>
          <div className="h-32 bg-gray-100 rounded-lg mb-4 flex items-center justify-center text-gray-400 font-mono text-sm border-2 border-dashed border-gray-300">
            <span>{p.category.toUpperCase()} Mock Image</span>
          </div>

          <p className="text-xl font-bold text-gray-800 mb-1">{p.name}</p>
          <p className="text-sm text-indigo-500 font-medium mb-3">
            {p.category}
          </p>

          <div className="flex justify-between items-center mb-4 border-t pt-3 border-gray-100">
            <p className="text-3xl font-extrabold text-indigo-600">
              ${p.price.toFixed(2)}
            </p>
            <p
              className={`text-sm font-bold px-3 py-1 rounded-full ring-1 ${stockClass}`}
            >
              Stock: {p.stockQuantity}
            </p>
          </div>
        </div>

        <button
          onClick={() => buyProduct(p.id)}
          disabled={isOutOfStock}
          className={`mt-4 w-full py-3 rounded-xl font-semibold transition-all duration-300 transform shadow-md ${
            !isOutOfStock
              ? "bg-indigo-600 text-white hover:bg-indigo-700 hover:scale-[1.01] active:scale-[0.99]"
              : "bg-gray-200 text-gray-500 cursor-not-allowed shadow-none"
          }`}
        >
          {isOutOfStock ? "Sold Out" : "Buy Now"}
        </button>
      </div>
    );
  };

  const Pagination = () => (
    <div className="flex justify-center mt-12 gap-3">
      <button
        onClick={() => setPage((prev) => Math.max(1, prev - 1))}
        disabled={page === 1}
        className="flex items-center px-5 py-2 bg-white border border-gray-300 text-indigo-600 rounded-lg disabled:opacity-50 disabled:text-gray-400 disabled:border-gray-200 disabled:bg-gray-50 hover:bg-indigo-50 transition font-medium"
      >
        <span className="text-xl mr-2">«</span> Previous
      </button>

      <span className="px-6 py-2 flex items-center text-lg font-semibold text-gray-700 select-none bg-indigo-50 rounded-lg border border-indigo-200">
        {page} / {totalPages}
      </span>

      <button
        onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
        disabled={page === totalPages}
        className="flex items-center px-5 py-2 bg-white border border-gray-300 text-indigo-600 rounded-lg disabled:opacity-50 disabled:text-gray-400 disabled:border-gray-200 disabled:bg-gray-50 hover:bg-indigo-50 transition font-medium"
      >
        Next <span className="text-xl ml-2">»</span>
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 font-inter p-4 md:p-10">
      <div className="max-w-7xl mx-auto">
        <Header />

        {/* Products Grid */}
        <main>
          {loading ? (
            <div className="flex justify-center items-center h-64">
              <div className="flex items-center text-indigo-600 font-semibold text-lg">
                <svg
                  className="animate-spin -ml-1 mr-3 h-5 w-5 text-indigo-600"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  ></circle>
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  ></path>
                </svg>
                Loading products...
              </div>
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-10 bg-white rounded-xl shadow-md border border-gray-100">
              <p className="text-gray-500 text-xl font-medium">
                No products found. Please check back later.
              </p>
            </div>
          ) : (
            // Ensure the grid layout comfortably displays 8 items on larger screens (4 columns * 2 rows)
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
              {products.map((p) => (
                <ProductCard key={p.id} p={p} />
              ))}
            </div>
          )}
        </main>

        {/* Pagination */}
        {totalPages > 1 && <Pagination />}
      </div>
    </div>
  );
}
