import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database...");

  // Clear existing data
  await prisma.sale.deleteMany();
  await prisma.product.deleteMany();
  await prisma.metadata.deleteMany();

  // Add metadata (for simulated current date)
  await prisma.metadata.create({
    data: { key: "currentDate", value: new Date().toISOString() },
  });

  // Create products
  const categories = ["Electronics", "Clothing", "Books", "Home", "Toys"];
  const products = [];

  for (let i = 0; i < 20; i++) {
    const product = await prisma.product.create({
      data: {
        name: `Product ${i + 1}`,
        category: categories[i % categories.length],
        price: parseFloat((Math.random() * 100 + 10).toFixed(2)),
        stockQuantity: Math.floor(Math.random() * 50 + 10),
      },
    });
    products.push(product);
  }

  // Create random sales for past 30 days
  const today = new Date();
  for (let i = 0; i < 100; i++) {
    const randomProduct = products[Math.floor(Math.random() * products.length)];
    const saleDate = new Date(today);
    saleDate.setDate(today.getDate() - Math.floor(Math.random() * 30));

    await prisma.sale.create({
      data: {
        productId: randomProduct.id,
        price: randomProduct.price,
        quantity: Math.floor(Math.random() * 5 + 1),
        saleDate,
      },
    });
  }

  console.log("✅ Seeding complete!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
