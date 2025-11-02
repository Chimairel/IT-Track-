import { NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export async function GET() {
  try {
    const sales = await prisma.sale.findMany({
      include: {
        product: true,
      },
      orderBy: {
        saleDate: "asc",
      },
    });

    const formatted = sales.map((s) => ({
      id: s.id,
      productName: s.product.name,
      category: s.product.category,
      quantity: s.quantity,
      price: s.price,
      saleDate: s.saleDate,
    }));

    return NextResponse.json(formatted);
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "Failed to fetch sales" },
      { status: 500 }
    );
  }
}
