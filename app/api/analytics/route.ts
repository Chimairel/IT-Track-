import { PrismaClient } from "@prisma/client";
import { NextResponse } from "next/server";

const prisma = new PrismaClient();

export async function GET() {
  try {
    // --- Fetch all sales with product info ---
    const salesRaw = await prisma.sale.findMany({
      include: { product: true },
      orderBy: { saleDate: "asc" },
    });

    // Format sales for frontend
    const sales = salesRaw.map((s) => ({
      id: s.id,
      productName: s.product.name,
      category: s.product.category,
      quantity: s.quantity,
      price: s.price,
      saleDate: s.saleDate.toISOString(),
    }));

    // --- Descriptive analytics summary ---
    const totalRevenue = sales.reduce(
      (sum, s) => sum + s.price * s.quantity,
      0
    );
    const totalSales = sales.reduce((sum, s) => sum + s.quantity, 0);
    const totalProducts = await prisma.product.count();

    // --- Sales by category ---
    const salesByCategoryRaw = await prisma.product.groupBy({
      by: ["category"],
      _count: { id: true },
    });

    const salesByCategory = salesByCategoryRaw.map((c) => ({
      category: c.category,
      _count: c._count,
    }));

    // --- Sales by date (sum revenue per date) ---
    const salesByDateRaw = await prisma.sale.groupBy({
      by: ["saleDate"],
      _sum: { price: true },
      orderBy: { saleDate: "asc" },
    });

    const salesByDate = salesByDateRaw.map((d) => ({
      saleDate: d.saleDate.toISOString(),
      _sum: { price: d._sum.price || 0 },
    }));

    // Return everything in one object
    return NextResponse.json({
      totalRevenue,
      totalSales,
      totalProducts,
      salesByCategory,
      salesByDate,
      sales, // full sales data for descriptive table & predictive forecasts
    });
  } catch (err) {
    console.error("Analytics API error:", err);
    return NextResponse.json({
      totalRevenue: 0,
      totalSales: 0,
      totalProducts: 0,
      salesByCategory: [],
      salesByDate: [],
      sales: [],
    });
  }
}
