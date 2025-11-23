import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const page = parseInt(searchParams.get("page") || "1");
  const limit = 8; // items per page
  const skip = (page - 1) * limit;

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      skip,
      take: limit,
      orderBy: { id: "asc" },
    }),
    prisma.product.count(),
  ]);

  return Response.json({
    products,
    totalPages: Math.ceil(total / limit),
    currentPage: page,
  });
}
