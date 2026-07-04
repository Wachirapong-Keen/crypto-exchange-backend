const asyncHandler = require("../utils/asyncHandler");
const { loginUser } = require("../services/authService");

const login = asyncHandler(async (req, res) => {
  const result = await loginUser(req.body);
  res.json({ success: true, data: result });
});

module.exports = {
  login,
};