import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

export async function GET() {
  const products = await prisma.product.findMany({
    include: {
      Sales: true,
    },
  });

  const recommendations = [];

  for (const product of products) {
    const totalSales = product.Sales.reduce((sum, s) => sum + s.quantity, 0);

    // Case 1: Selling fast, low stock → Restock
    if (totalSales > 30 && product.stockQuantity < 10) {
      recommendations.push({
        product: product.name,
        message: `Restock ${product.name}. High demand but low stock (${product.stockQuantity} left).`,
        type: "restock",
      });
    }

    // Case 2: Low sales, high stock → Discount suggestion
    else if (totalSales < 5 && product.stockQuantity > 20) {
      recommendations.push({
        product: product.name,
        message: `Consider a discount on ${product.name}. Stock high (${product.stockQuantity}), but sales are low (${totalSales}).`,
        type: "discount",
      });
    }
  }

  if (recommendations.length === 0) {
    recommendations.push({
      product: null,
      message:
        "No recommendations right now — inventory and sales are balanced.",
      type: "neutral",
    });
  }

  return Response.json({ recommendations });
}
