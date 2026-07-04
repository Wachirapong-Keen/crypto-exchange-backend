const { Prisma } = require("../lib/prisma");
const AppError = require("../utils/AppError");
const {
  getWalletByUserAndCurrency,
  unlockBalance,
  transferBalance,
} = require("./walletService");

function toDecimal(value) {
  return value instanceof Prisma.Decimal ? value : new Prisma.Decimal(value);
}

function pushEvent(events, type, payload) {
  if (Array.isArray(events)) {
    events.push({ type, payload });
  }
}

async function updateOrderProgress(tx, order, fillAmount, events) {
  const amount = toDecimal(fillAmount);

  if (!order) {
    throw new AppError(404, "Order not found");
  }

  const nextRemaining = toDecimal(order.remaining_amount).minus(amount);

  const updatedOrder = await tx.order.update({
    where: { id: Number(order.id) },
    data: {
      remaining_amount: nextRemaining,
      status: nextRemaining.lte(0) ? "FILLED" : "PARTIAL",
    },
  });

  pushEvent(events, "order.status", {
    orderId: updatedOrder.id,
    userId: updatedOrder.user_id,
    symbol: order.cryptoCurrency?.symbol,
    status: updatedOrder.status,
    remainingAmount: updatedOrder.remaining_amount.toString(),
    type: updatedOrder.type,
  });

  return updatedOrder;
}

async function recordSettlementTransactions(tx, { buyer, seller, buyerCryptoWallet, sellerFiatWallet, tradeAmount, tradePrice }) {
  const amount = toDecimal(tradeAmount);
  const price = toDecimal(tradePrice);
  const fiatAmount = price.mul(amount);

  await tx.transaction.createMany({
    data: [
      {
        user_id: buyer.id,
        wallet_id: buyerCryptoWallet.id,
        type: "BUY",
        amount,
        sender_id: seller.id,
        receiver_id: buyer.id,
      },
      {
        user_id: seller.id,
        wallet_id: sellerFiatWallet.id,
        type: "SELL",
        amount: fiatAmount,
        sender_id: buyer.id,
        receiver_id: seller.id,
      },
    ],
  });
}

async function settleTrade(tx, { buyOrder, sellOrder, fillAmount, tradePrice, events }) {
  const amount = toDecimal(fillAmount);
  const price = toDecimal(tradePrice);
  const buyer = await tx.user.findUnique({ where: { id: buyOrder.user_id } });
  const seller = await tx.user.findUnique({ where: { id: sellOrder.user_id } });

  if (!buyer || !seller) {
    throw new AppError(404, "Trade participant not found");
  }

  const buyerFiatWallet = await getWalletByUserAndCurrency(tx, buyOrder.user_id, buyOrder.fiat_currency_id);
  const buyerCryptoWallet = await getWalletByUserAndCurrency(tx, buyOrder.user_id, buyOrder.crypto_currency_id);
  const sellerCryptoWallet = await getWalletByUserAndCurrency(tx, sellOrder.user_id, sellOrder.crypto_currency_id);
  const sellerFiatWallet = await getWalletByUserAndCurrency(tx, sellOrder.user_id, sellOrder.fiat_currency_id);

  if (!buyerFiatWallet || !buyerCryptoWallet || !sellerCryptoWallet || !sellerFiatWallet) {
    throw new AppError(404, "Required wallet not found for settlement");
  }

  const reservedCost = toDecimal(buyOrder.price).mul(amount);
  const actualCost = price.mul(amount);
  const refund = reservedCost.minus(actualCost);

  await transferBalance(tx, {
    fromWalletId: buyerFiatWallet.id,
    toWalletId: sellerFiatWallet.id,
    amount: actualCost,
    fromField: "locked_balance",
    toField: "balance",
  });

  if (refund.gt(0)) {
    await unlockBalance(tx, buyerFiatWallet.id, refund);
  }

  await transferBalance(tx, {
    fromWalletId: sellerCryptoWallet.id,
    toWalletId: buyerCryptoWallet.id,
    amount,
    fromField: "locked_balance",
    toField: "balance",
  });

  await recordSettlementTransactions(tx, {
    buyer,
    seller,
    buyerCryptoWallet,
    sellerFiatWallet,
    tradeAmount: amount,
    tradePrice: price,
  });

  pushEvent(events, "trade.new", {
    symbol: buyOrder.cryptoCurrency?.symbol,
    users: [buyer.id, seller.id],
    trade: {
      buyOrderId: buyOrder.id,
      sellOrderId: sellOrder.id,
      buyerId: buyer.id,
      sellerId: seller.id,
      price: price.toString(),
      amount: amount.toString(),
    },
  });

  pushEvent(events, "wallet.balance.updated", {
    users: [buyer.id, seller.id],
    symbol: buyOrder.cryptoCurrency?.symbol,
    buyerWalletId: buyerCryptoWallet.id,
    sellerWalletId: sellerFiatWallet.id,
  });
}

async function getMatchingCandidates(tx, order) {
  const isBuy = order.type === "BUY";
  return tx.order.findMany({
    where: {
      id: { not: order.id },
      user_id: { not: order.user_id },
      crypto_currency_id: order.crypto_currency_id,
      fiat_currency_id: order.fiat_currency_id,
      status: { in: ["OPEN", "PARTIAL"] },
      remaining_amount: { gt: 0 },
      ...(isBuy
        ? { type: "SELL", price: { lte: order.price } }
        : { type: "BUY", price: { gte: order.price } }),
    },
    orderBy: isBuy
      ? [{ price: "asc" }, { created_at: "asc" }]
      : [{ price: "desc" }, { created_at: "asc" }],
    include: {
      cryptoCurrency: true,
      fiatCurrency: true,
      user: true,
    },
  });
}

async function matchOrder(tx, orderId, events = []) {
  let activeOrder = await tx.order.findUnique({
    where: { id: Number(orderId) },
    include: {
      cryptoCurrency: true,
      fiatCurrency: true,
    },
  });

  if (!activeOrder) {
    throw new AppError(404, "Order not found");
  }

  let remaining = toDecimal(activeOrder.remaining_amount);
  const candidates = await getMatchingCandidates(tx, activeOrder);

  for (const candidate of candidates) {
    if (remaining.lte(0)) {
      break;
    }

    const candidateRemaining = toDecimal(candidate.remaining_amount);
    if (candidateRemaining.lte(0)) {
      continue;
    }

    const fillAmount = Prisma.Decimal.min(remaining, candidateRemaining);
    const tradePrice = candidate.price;

    const buyOrder = activeOrder.type === "BUY" ? activeOrder : candidate;
    const sellOrder = activeOrder.type === "SELL" ? activeOrder : candidate;

    await settleTrade(tx, {
      buyOrder,
      sellOrder,
      fillAmount,
      tradePrice,
      events,
    });

    const tradeRecord = await tx.trade.create({
      data: {
        buy_order_id: buyOrder.id,
        sell_order_id: sellOrder.id,
        buyer_id: buyOrder.user_id,
        seller_id: sellOrder.user_id,
        price: tradePrice,
        amount: fillAmount,
      },
    });

    pushEvent(events, "trade.book.update", {
      symbol: activeOrder.cryptoCurrency?.symbol,
      orderId: activeOrder.id,
      tradeId: tradeRecord.id,
    });

    await updateOrderProgress(tx, activeOrder, fillAmount, events);
    await updateOrderProgress(tx, candidate, fillAmount, events);

    activeOrder = await tx.order.findUnique({
      where: { id: activeOrder.id },
      include: {
        cryptoCurrency: true,
        fiatCurrency: true,
      },
    });
    remaining = toDecimal(activeOrder.remaining_amount);
  }

  return tx.order.findUnique({
    where: { id: Number(orderId) },
    include: {
      user: true,
      cryptoCurrency: true,
      fiatCurrency: true,
      buyTrades: true,
      sellTrades: true,
    },
  });
}

module.exports = {
  matchOrder,
};