const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const {
  createBuyOrder,
  createSellOrder,
  cancelOrder,
  getOpenOrders,
  getOrderBook,
  getOrderWithTrades,
  getOrderOwner,
} = require("../services/orderService");

const createBuy = asyncHandler(async (req, res) => {
  const order = await createBuyOrder({ ...req.body, userId: req.user.id });
  res.status(201).json({ success: true, data: order });
});

const createSell = asyncHandler(async (req, res) => {
  const order = await createSellOrder({ ...req.body, userId: req.user.id });
  res.status(201).json({ success: true, data: order });
});

const cancel = asyncHandler(async (req, res) => {
  const orderOwner = await getOrderOwner(req.params.orderId);

  if (!orderOwner) {
    throw new AppError(404, "Order not found");
  }

  if (req.user.role !== "ADMIN" && Number(orderOwner.user_id) !== Number(req.user.id)) {
    throw new AppError(403, "You can only access your own orders");
  }

  const order = await cancelOrder({
    orderId: req.params.orderId,
    userId: req.user.id,
  });

  if (!order) {
    throw new AppError(404, "Order not found");
  }

  res.json({ success: true, data: order });
});

const openOrders = asyncHandler(async (req, res) => {
  const orders = await getOpenOrders({ userId: req.user.role === "ADMIN" ? req.query.userId : req.user.id });
  res.json({ success: true, data: orders });
});

const orderBook = asyncHandler(async (req, res) => {
  const book = await getOrderBook({
    cryptoCurrencyId: req.query.cryptoCurrencyId,
    fiatCurrencyId: req.query.fiatCurrencyId,
  });
  res.json({ success: true, data: book });
});

const orderDetails = asyncHandler(async (req, res) => {
  const order = await getOrderWithTrades(req.params.orderId);

  if (!order) {
    throw new AppError(404, "Order not found");
  }

  if (req.user.role !== "ADMIN" && Number(order.user_id) !== Number(req.user.id)) {
    throw new AppError(403, "You can only access your own orders");
  }

  res.json({ success: true, data: order });
});

module.exports = {
  createBuy,
  createSell,
  cancel,
  openOrders,
  orderBook,
  orderDetails,
};