import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

// Simple linear regression helper
function linearRegression(x, y) {
  const n = x.length;
  const sumX = x.reduce((a, b) => a + b, 0);
  const sumY = y.reduce((a, b) => a + b, 0);
  const sumXY = x.reduce((a, b, i) => a + b * y[i], 0);
  const sumX2 = x.reduce((a, b) => a + b * b, 0);

  const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
  const intercept = (sumY - slope * sumX) / n;

  return { slope, intercept };
}

export async function GET() {
  // Group daily revenue
  const salesByDate = await prisma.sale.groupBy({
    by: ["saleDate"],
    _sum: { price: true },
    orderBy: { saleDate: "asc" },
  });

  const x = salesByDate.map((_, i) => i); // day index
  const y = salesByDate.map((s) => s._sum.price);

  if (x.length < 2)
    return Response.json({
      forecast: [],
      message: "Not enough data for prediction",
    });

  const { slope, intercept } = linearRegression(x, y);

  // Predict for next 7 days
  const forecast = [];
  for (let i = 0; i < 7; i++) {
    const nextIndex = x.length + i;
    const predictedValue = slope * nextIndex + intercept;
    const nextDate = new Date(salesByDate[salesByDate.length - 1].saleDate);
    nextDate.setDate(nextDate.getDate() + i + 1);
    forecast.push({ date: nextDate, predicted: predictedValue });
  }

  return Response.json({ forecast });
}
