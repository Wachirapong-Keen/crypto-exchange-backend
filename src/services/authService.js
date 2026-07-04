const { prisma } = require("../lib/prisma");
const AppError = require("../utils/AppError");
const { comparePassword } = require("../utils/password");
const { signToken } = require("../utils/jwt");

async function loginUser({ email, password }) {
  if (!email || !password) {
    throw new AppError(400, "email and password are required");
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new AppError(401, "Invalid credentials");
  }

  const isPasswordValid = await comparePassword(password, user.password);
  if (!isPasswordValid) {
    throw new AppError(401, "Invalid credentials");
  }

  const token = signToken({
    id: user.id,
    email: user.email,
    role: user.role,
  });

  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  };
}

module.exports = {
  loginUser,
};