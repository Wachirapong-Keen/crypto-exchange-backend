const { prisma, Prisma } = require("../lib/prisma");
const AppError = require("../utils/AppError");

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

async function getWalletWithCurrency(walletId, userId) {
  return prisma.wallet.findFirst({
    where: { id: Number(walletId), user_id: Number(userId) },
    include: {
      user: true,
      currency: true,
    },
  });
}

async function getWalletByUserAndCurrency(tx, userId, currencyId) {
  return tx.wallet.findFirst({
    where: {
      user_id: Number(userId),
      currency_id: Number(currencyId),
    },
    include: {
      currency: true,
      user: true,
    },
  });
}

async function lockBalance(tx, walletId, amount) {
  const walletIdInt = Number(walletId);
  const lockAmount = parseDecimal(amount, "Lock amount");

  const updated = await tx.wallet.updateMany({
    where: {
      id: walletIdInt,
      balance: { gte: lockAmount },
    },
    data: {
      balance: { decrement: lockAmount },
      locked_balance: { increment: lockAmount },
    },
  });

  if (updated.count === 0) {
    throw new AppError(400, "Insufficient available balance");
  }

  return tx.wallet.findUnique({
    where: { id: walletIdInt },
    include: {
      currency: true,
      user: true,
    },
  });
}

async function unlockBalance(tx, walletId, amount) {
  const walletIdInt = Number(walletId);
  const unlockAmount = parseDecimal(amount, "Unlock amount");

  const updated = await tx.wallet.updateMany({
    where: {
      id: walletIdInt,
      locked_balance: { gte: unlockAmount },
    },
    data: {
      balance: { increment: unlockAmount },
      locked_balance: { decrement: unlockAmount },
    },
  });

  if (updated.count === 0) {
    throw new AppError(400, "Insufficient locked balance");
  }

  return tx.wallet.findUnique({
    where: { id: walletIdInt },
    include: {
      currency: true,
      user: true,
    },
  });
}

async function transferBalance(tx, { fromWalletId, toWalletId, amount, fromField = "balance", toField = "balance" }) {
  const fromWalletIdInt = Number(fromWalletId);
  const toWalletIdInt = Number(toWalletId);
  const transferAmount = parseDecimal(amount, "Transfer amount");

  if (fromWalletIdInt === toWalletIdInt && fromField === toField) {
    return tx.wallet.findUnique({
      where: { id: fromWalletIdInt },
      include: {
        currency: true,
        user: true,
      },
    });
  }

  const fromUpdated = await tx.wallet.updateMany({
    where: {
      id: fromWalletIdInt,
      [fromField]: { gte: transferAmount },
    },
    data: {
      [fromField]: { decrement: transferAmount },
    },
  });

  if (fromUpdated.count === 0) {
    throw new AppError(400, "Insufficient balance for transfer");
  }

  await tx.wallet.updateMany({
    where: { id: toWalletIdInt },
    data: {
      [toField]: { increment: transferAmount },
    },
  });

  return tx.wallet.findUnique({
    where: { id: toWalletIdInt },
    include: {
      currency: true,
      user: true,
    },
  });
}

async function getWalletBalance(walletId, userId) {
  return getWalletWithCurrency(walletId, userId);
}

async function getWalletOwner(walletId) {
  return prisma.wallet.findUnique({
    where: { id: Number(walletId) },
    select: {
      id: true,
      user_id: true,
      currency_id: true,
    },
  });
}

async function depositFunds({ userId, walletId, amount, externalAddress }) {
  const walletIdInt = Number(walletId);
  const userIdInt = Number(userId);
  const depositAmount = parseDecimal(amount, "Deposit amount");

  return prisma.$transaction(async (tx) => {
    const wallet = await tx.wallet.findUnique({ where: { id: walletIdInt } });

    if (!wallet || wallet.user_id !== userIdInt) {
      throw new AppError(404, "Wallet not found");
    }

    await tx.wallet.update({
      where: { id: walletIdInt },
      data: {
        balance: { increment: depositAmount },
      },
    });

    return tx.transaction.create({
      data: {
        user_id: userIdInt,
        wallet_id: walletIdInt,
        type: "DEPOSIT",
        amount: depositAmount,
        external_address: externalAddress || null,
      },
      include: {
        wallet: {
          include: { currency: true },
        },
      },
    });
  });
}

async function withdrawFunds({ userId, walletId, amount, externalAddress }) {
  const walletIdInt = Number(walletId);
  const userIdInt = Number(userId);
  const withdrawAmount = parseDecimal(amount, "Withdraw amount");

  return prisma.$transaction(async (tx) => {
    const wallet = await tx.wallet.findUnique({ where: { id: walletIdInt } });

    if (!wallet || wallet.user_id !== userIdInt) {
      throw new AppError(404, "Wallet not found");
    }

    const updatedWallet = await tx.wallet.updateMany({
      where: {
        id: walletIdInt,
        user_id: userIdInt,
        balance: { gte: withdrawAmount },
      },
      data: {
        balance: { decrement: withdrawAmount },
      },
    });

    if (updatedWallet.count === 0) {
      throw new AppError(400, "Insufficient available balance");
    }

    return tx.transaction.create({
      data: {
        user_id: userIdInt,
        wallet_id: walletIdInt,
        type: "WITHDRAW",
        amount: withdrawAmount,
        external_address: externalAddress || null,
      },
      include: {
        wallet: {
          include: { currency: true },
        },
      },
    });
  });
}

async function getTransactionHistory(userId) {
  return prisma.transaction.findMany({
    where: { user_id: Number(userId) },
    orderBy: { created_at: "desc" },
    include: {
      wallet: {
        include: {
          currency: true,
        },
      },
      user: true,
    },
  });
}

module.exports = {
  getWalletByUserAndCurrency,
  getWalletOwner,
  lockBalance,
  unlockBalance,
  transferBalance,
  getWalletWithCurrency,
  getWalletBalance,
  depositFunds,
  withdrawFunds,
  getTransactionHistory,
};