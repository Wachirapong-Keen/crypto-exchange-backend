const { prisma } = require("../lib/prisma");

async function getTradeHistory({ userId } = {}) {
  return prisma.trade.findMany({
    where: userId
      ? {
          OR: [
            { buyer_id: Number(userId) },
            { seller_id: Number(userId) },
          ],
        }
      : undefined,
    orderBy: { created_at: "desc" },
    include: {
      buyOrder: {
        include: {
          user: true,
          cryptoCurrency: true,
          fiatCurrency: true,
        },
      },
      sellOrder: {
        include: {
          user: true,
          cryptoCurrency: true,
          fiatCurrency: true,
        },
      },
    },
  });
}

module.exports = {
  getTradeHistory,
};