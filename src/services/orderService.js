const { prisma, Prisma } = require("../lib/prisma");
const AppError = require("../utils/AppError");
const { broadcastExchangeEvents } = require("../lib/socket");
const { getWalletByUserAndCurrency, lockBalance, unlockBalance } = require("./walletService");
const { matchOrder } = require("./matchingEngineService");

function parseDecimal(value, label) {
  try {
    const decimalValue = new Prisma.Decimal(value);
    if (decimalValue.lte(0)) {
      throw new AppError(400, `${label} must be greater than zero`);
    }
    return decimalValue;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(400, `${label} must be a valid number`);
  }
}

async function validateCurrencyPair(tx, cryptoCurrencyId, fiatCurrencyId) {
  if (Number(cryptoCurrencyId) === Number(fiatCurrencyId)) {
    throw new AppError(400, "Invalid currency pair");
  }

  const currencies = await tx.currency.findMany({
    where: {
      id: { in: [Number(cryptoCurrencyId), Number(fiatCurrencyId)] },
    },
  });

  if (currencies.length !== 2) {
    throw new AppError(404, "Currency not found");
  }

  const cryptoCurrency = currencies.find((currency) => currency.id === Number(cryptoCurrencyId));
  const fiatCurrency = currencies.find((currency) => currency.id === Number(fiatCurrencyId));

  if (!cryptoCurrency || !fiatCurrency) {
    throw new AppError(404, "Currency not found");
  }

  if (cryptoCurrency.type !== "CRYPTO" || fiatCurrency.type !== "FIAT") {
    throw new AppError(400, "Invalid currency pair");
  }
}

async function createBuyOrder({ userId, cryptoCurrencyId, fiatCurrencyId, price, amount }) {
  const userIdInt = Number(userId);
  const cryptoCurrencyIdInt = Number(cryptoCurrencyId);
  const fiatCurrencyIdInt = Number(fiatCurrencyId);
  const priceDecimal = parseDecimal(price, "Price");
  const amountDecimal = parseDecimal(amount, "Amount");
  const totalCost = priceDecimal.mul(amountDecimal);

  const { finalOrder, events } = await prisma.$transaction(async (tx) => {
    await validateCurrencyPair(tx, cryptoCurrencyIdInt, fiatCurrencyIdInt);

    const fiatWallet = await getWalletByUserAndCurrency(tx, userIdInt, fiatCurrencyIdInt);

    if (!fiatWallet) {
      throw new AppError(404, "Fiat wallet not found for user");
    }

    await lockBalance(tx, fiatWallet.id, totalCost);

    const createdOrder = await tx.order.create({
      data: {
        user_id: userIdInt,
        crypto_currency_id: cryptoCurrencyIdInt,
        fiat_currency_id: fiatCurrencyIdInt,
        type: "BUY",
        price: priceDecimal,
        amount: amountDecimal,
        remaining_amount: amountDecimal,
        status: "OPEN",
      },
      include: {
        user: true,
        cryptoCurrency: true,
        fiatCurrency: true,
      },
    });

    const txEvents = [];
    const matchedOrder = await matchOrder(tx, createdOrder.id, txEvents);

    if (matchedOrder.status === "OPEN") {
      txEvents.push({
        type: "order.status",
        payload: {
          orderId: matchedOrder.id,
          userId: matchedOrder.user_id,
          symbol: matchedOrder.cryptoCurrency?.symbol,
          status: matchedOrder.status,
          remainingAmount: matchedOrder.remaining_amount.toString(),
          type: matchedOrder.type,
        },
      });
    }

    return { finalOrder: matchedOrder, events: txEvents };
  });

  broadcastExchangeEvents(events);
  return finalOrder;
}

async function createSellOrder({ userId, cryptoCurrencyId, fiatCurrencyId, price, amount }) {
  const userIdInt = Number(userId);
  const cryptoCurrencyIdInt = Number(cryptoCurrencyId);
  const fiatCurrencyIdInt = Number(fiatCurrencyId);
  const priceDecimal = parseDecimal(price, "Price");
  const amountDecimal = parseDecimal(amount, "Amount");

  const { finalOrder, events } = await prisma.$transaction(async (tx) => {
    await validateCurrencyPair(tx, cryptoCurrencyIdInt, fiatCurrencyIdInt);

    const cryptoWallet = await getWalletByUserAndCurrency(tx, userIdInt, cryptoCurrencyIdInt);

    if (!cryptoWallet) {
      throw new AppError(404, "Crypto wallet not found for user");
    }

    await lockBalance(tx, cryptoWallet.id, amountDecimal);

    const createdOrder = await tx.order.create({
      data: {
        user_id: userIdInt,
        crypto_currency_id: cryptoCurrencyIdInt,
        fiat_currency_id: fiatCurrencyIdInt,
        type: "SELL",
        price: priceDecimal,
        amount: amountDecimal,
        remaining_amount: amountDecimal,
        status: "OPEN",
      },
      include: {
        user: true,
        cryptoCurrency: true,
        fiatCurrency: true,
      },
    });

    const txEvents = [];
    const matchedOrder = await matchOrder(tx, createdOrder.id, txEvents);

    if (matchedOrder.status === "OPEN") {
      txEvents.push({
        type: "order.status",
        payload: {
          orderId: matchedOrder.id,
          userId: matchedOrder.user_id,
          symbol: matchedOrder.cryptoCurrency?.symbol,
          status: matchedOrder.status,
          remainingAmount: matchedOrder.remaining_amount.toString(),
          type: matchedOrder.type,
        },
      });
    }

    return { finalOrder: matchedOrder, events: txEvents };
  });

  broadcastExchangeEvents(events);
  return finalOrder;
}

async function cancelOrder({ orderId, userId }) {
  const orderIdInt = Number(orderId);
  const userIdInt = Number(userId);

  const { updatedOrder, events } = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderIdInt },
      include: {
        user: true,
        cryptoCurrency: true,
        fiatCurrency: true,
      },
    });

    if (!order || order.user_id !== userIdInt) {
      throw new AppError(404, "Order not found");
    }

    if (order.status === "FILLED" || order.status === "CANCELLED") {
      throw new AppError(400, "Order cannot be cancelled");
    }

    const lockedAmount = order.type === "BUY"
      ? order.price.mul(order.remaining_amount)
      : order.remaining_amount;

    const wallet = await getWalletByUserAndCurrency(
      tx,
      userIdInt,
      order.type === "BUY" ? order.fiat_currency_id : order.crypto_currency_id,
    );

    if (!wallet) {
      throw new AppError(404, "Wallet for order settlement not found");
    }

    await unlockBalance(tx, wallet.id, lockedAmount);

    const canceledOrder = await tx.order.update({
      where: { id: orderIdInt },
      data: { status: "CANCELLED" },
      include: {
        user: true,
        cryptoCurrency: true,
        fiatCurrency: true,
      },
    });

    return {
      updatedOrder: canceledOrder,
      events: [
        {
          type: "order.status",
          payload: {
            orderId: canceledOrder.id,
            userId: canceledOrder.user_id,
            symbol: canceledOrder.cryptoCurrency?.symbol,
            status: canceledOrder.status,
            remainingAmount: canceledOrder.remaining_amount.toString(),
            type: canceledOrder.type,
          },
        },
      ],
    };
  });

  broadcastExchangeEvents(events);
  return updatedOrder;
}

async function getOpenOrders({ userId } = {}) {
  return prisma.order.findMany({
    where: {
      ...(userId ? { user_id: Number(userId) } : {}),
      status: {
        in: ["OPEN", "PARTIAL"],
      },
    },
    orderBy: { created_at: "desc" },
    include: {
      user: true,
      cryptoCurrency: true,
      fiatCurrency: true,
      buyTrades: true,
      sellTrades: true,
    },
  });
}

async function getOrderBook({ cryptoCurrencyId, fiatCurrencyId }) {
  const orders = await prisma.order.findMany({
    where: {
      status: { in: ["OPEN", "PARTIAL"] },
      ...(cryptoCurrencyId ? { crypto_currency_id: Number(cryptoCurrencyId) } : {}),
      ...(fiatCurrencyId ? { fiat_currency_id: Number(fiatCurrencyId) } : {}),
    },
    orderBy: [{ created_at: "asc" }],
    include: {
      user: true,
      cryptoCurrency: true,
      fiatCurrency: true,
    },
  });

  const groupByPrice = (sideOrders, sortDirection) => {
    const grouped = new Map();

    for (const order of sideOrders) {
      const priceKey = order.price.toString();
      if (!grouped.has(priceKey)) {
        grouped.set(priceKey, {
          price: priceKey,
          total_amount: new Prisma.Decimal(0),
          total_remaining: new Prisma.Decimal(0),
          order_count: 0,
          orders: [],
        });
      }

      const bucket = grouped.get(priceKey);
      bucket.total_amount = bucket.total_amount.plus(order.amount);
      bucket.total_remaining = bucket.total_remaining.plus(order.remaining_amount);
      bucket.order_count += 1;
      bucket.orders.push(order);
    }

    return Array.from(grouped.values())
      .map((level) => ({
        ...level,
        total_amount: level.total_amount.toString(),
        total_remaining: level.total_remaining.toString(),
      }))
      .sort((left, right) => {
        const leftPrice = new Prisma.Decimal(left.price);
        const rightPrice = new Prisma.Decimal(right.price);
        return sortDirection === "desc"
          ? rightPrice.comparedTo(leftPrice)
          : leftPrice.comparedTo(rightPrice);
      });
  };

  return {
    buys: groupByPrice(orders.filter((order) => order.type === "BUY"), "desc"),
    sells: groupByPrice(orders.filter((order) => order.type === "SELL"), "asc"),
  };
}

async function getOrderWithTrades(orderId) {
  return prisma.order.findUnique({
    where: { id: Number(orderId) },
    include: {
      user: true,
      cryptoCurrency: true,
      fiatCurrency: true,
      buyTrades: {
        include: {
          buyOrder: true,
          sellOrder: true,
        },
      },
      sellTrades: {
        include: {
          buyOrder: true,
          sellOrder: true,
        },
      },
    },
  });
}

async function getOrderOwner(orderId) {
  return prisma.order.findUnique({
    where: { id: Number(orderId) },
    select: {
      id: true,
      user_id: true,
    },
  });
}

module.exports = {
  createBuyOrder,
  createSellOrder,
  cancelOrder,
  getOpenOrders,
  getOrderBook,
  getOrderWithTrades,
  getOrderOwner,
};