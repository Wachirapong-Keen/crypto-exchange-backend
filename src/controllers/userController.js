const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const {
  registerUser,
  getUserProfile,
  getUserById,
} = require("../services/userService");
const {
  getTransactionHistory,
} = require("../services/walletService");

const register = asyncHandler(async (req, res) => {
  const user = await registerUser(req.body);
  res.status(201).json({ success: true, data: user });
});

const me = asyncHandler(async (req, res) => {
  const user = await getUserById(req.user.id);

  if (!user) {
    throw new AppError(404, "User not found");
  }

  res.json({ success: true, data: user });
});

const profile = asyncHandler(async (req, res) => {
  const user = await getUserProfile(req.params.userId);

  if (!user) {
    throw new AppError(404, "User not found");
  }

  res.json({ success: true, data: user });
});

const history = asyncHandler(async (req, res) => {
  const userId = req.params.userId || req.query.userId;
  const transactions = await getTransactionHistory(userId);
  res.json({ success: true, data: transactions });
});

module.exports = {
  register,
  me,
  profile,
  history,
};