import { NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export async function POST(req: Request) {
  try {
    const { productId, saleDate } = await req.json();

    const product = await prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product || product.stockQuantity <= 0)
      return NextResponse.json({ error: "Out of stock" }, { status: 400 });

    const updatedProduct = await prisma.product.update({
      where: { id: productId },
      data: { stockQuantity: { decrement: 1 } },
    });

    await prisma.sale.create({
      data: {
        productId,
        price: updatedProduct.price,
        quantity: 1,
        saleDate: new Date(saleDate),
      },
    });

    return NextResponse.json(updatedProduct);
  } catch (error) {
    console.error("Buy API error:", error);
    return NextResponse.json(
      { error: "Something went wrong" },
      { status: 500 }
    );
  }
}
