const { prisma } = require("../lib/prisma");
const AppError = require("../utils/AppError");
const { hashPassword } = require("../utils/password");

async function registerUser({ name, email, password }) {
  if (!name || !email || !password) {
    throw new AppError(400, "name, email, and password are required");
  }

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    throw new AppError(409, "Email already exists");
  }

  return prisma.user.create({
    data: {
      name,
      email,
      password: await hashPassword(password),
      role: "USER",
    },
  });
}

async function getUserWithWallets(userId) {
  return prisma.user.findUnique({
    where: { id: Number(userId) },
    include: {
      wallets: {
        include: {
          currency: true,
        },
      },
    },
  });
}

async function getUserOrders(userId) {
  return prisma.user.findUnique({
    where: { id: Number(userId) },
    include: {
      orders: {
        include: {
          cryptoCurrency: true,
          fiatCurrency: true,
          buyTrades: true,
          sellTrades: true,
        },
      },
    },
  });
}

async function getUserProfile(userId) {
  return prisma.user.findUnique({
    where: { id: Number(userId) },
    include: {
      wallets: {
        include: {
          currency: true,
        },
      },
      orders: {
        include: {
          cryptoCurrency: true,
          fiatCurrency: true,
          buyTrades: true,
          sellTrades: true,
        },
      },
      transactions: {
        include: {
          wallet: {
            include: {
              currency: true,
            },
          },
        },
      },
    },
  });
}

async function getUserById(userId) {
  return prisma.user.findUnique({
    where: { id: Number(userId) },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      created_at: true,
    },
  });
}

module.exports = {
  registerUser,
  getUserWithWallets,
  getUserOrders,
  getUserProfile,
  getUserById,
};