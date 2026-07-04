const asyncHandler = require("../utils/asyncHandler");
const { getTradeHistory } = require("../services/tradeService");

const history = asyncHandler(async (req, res) => {
  const requestedUserId = req.params.userId || req.query.userId;
  const trades = await getTradeHistory({ userId: req.user.role === "ADMIN" ? requestedUserId : req.user.id });
  res.json({ success: true, data: trades });
});

module.exports = {
  history,
};