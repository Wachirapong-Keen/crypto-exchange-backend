const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const {
  getWalletBalance,
  depositFunds,
  withdrawFunds,
  getWalletOwner,
} = require("../services/walletService");

const balance = asyncHandler(async (req, res) => {
  const walletOwner = await getWalletOwner(req.params.walletId);

  if (!walletOwner) {
    throw new AppError(404, "Wallet not found");
  }

  if (req.user.role !== "ADMIN" && Number(walletOwner.user_id) !== Number(req.user.id)) {
    throw new AppError(403, "You can only access your own wallets");
  }

  const wallet = await getWalletBalance(req.params.walletId, req.user.id);

  if (!wallet) {
    throw new AppError(404, "Wallet not found");
  }

  res.json({ success: true, data: wallet });
});

const deposit = asyncHandler(async (req, res) => {
  const wallet = await getWalletOwner(req.body.walletId);

  if (!wallet) {
    throw new AppError(404, "Wallet not found");
  }

  if (req.user.role !== "ADMIN" && Number(wallet.user_id) !== Number(req.user.id)) {
    throw new AppError(403, "You can only access your own wallets");
  }

  const transaction = await depositFunds({ ...req.body, userId: req.user.id });
  res.status(201).json({ success: true, data: transaction });
});

const withdraw = asyncHandler(async (req, res) => {
  const wallet = await getWalletOwner(req.body.walletId);

  if (!wallet) {
    throw new AppError(404, "Wallet not found");
  }

  if (req.user.role !== "ADMIN" && Number(wallet.user_id) !== Number(req.user.id)) {
    throw new AppError(403, "You can only access your own wallets");
  }

  const transaction = await withdrawFunds({ ...req.body, userId: req.user.id });
  res.status(201).json({ success: true, data: transaction });
});

module.exports = {
  balance,
  deposit,
  withdraw,
};