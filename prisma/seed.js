const { prisma, Prisma } = require("../src/lib/prisma");
const { hashPassword } = require("../src/utils/password");

function decimal(value) {
  return new Prisma.Decimal(value);
}

async function main() {
  await prisma.transaction.deleteMany();
  await prisma.trade.deleteMany();
  await prisma.order.deleteMany();
  await prisma.wallet.deleteMany();
  await prisma.currency.deleteMany();
  await prisma.user.deleteMany();

  await prisma.currency.createMany({
    data: [
      { symbol: "THB", name: "Thai Baht", type: "FIAT" },
      { symbol: "BTC", name: "Bitcoin", type: "CRYPTO" },
      { symbol: "ETH", name: "Ethereum", type: "CRYPTO" },
      { symbol: "XRP", name: "Ripple", type: "CRYPTO" },
      { symbol: "DOGE", name: "Dogecoin", type: "CRYPTO" },
    ],
  });

  const [thb, btc, eth, xrp, doge] = await prisma.currency.findMany({
    orderBy: { id: "asc" },
  });

  const [alice, bob, charlie] = await Promise.all([
    prisma.user.create({
      data: {
        name: "Alice",
        email: "alice@example.com",
        password: await hashPassword("password123"),
        role: "ADMIN",
      },
    }),
    prisma.user.create({
      data: {
        name: "Bob",
        email: "bob@example.com",
        password: await hashPassword("password123"),
      },
    }),
    prisma.user.create({
      data: {
        name: "Charlie",
        email: "charlie@example.com",
        password: await hashPassword("password123"),
      },
    }),
  ]);

  const wallets = await Promise.all([
    prisma.wallet.create({
      data: {
        user_id: alice.id,
        currency_id: thb.id,
        balance: decimal("3000000"),
        locked_balance: decimal("1750000"),
      },
    }),
    prisma.wallet.create({
      data: {
        user_id: alice.id,
        currency_id: btc.id,
        balance: decimal("1.25000000"),
        locked_balance: decimal("0"),
      },
    }),
    prisma.wallet.create({
      data: {
        user_id: alice.id,
        currency_id: eth.id,
        balance: decimal("5.00000000"),
        locked_balance: decimal("0"),
      },
    }),
    prisma.wallet.create({
      data: {
        user_id: bob.id,
        currency_id: thb.id,
        balance: decimal("500000"),
        locked_balance: decimal("0"),
      },
    }),
    prisma.wallet.create({
      data: {
        user_id: bob.id,
        currency_id: btc.id,
        balance: decimal("4.00000000"),
        locked_balance: decimal("0.50000000"),
      },
    }),
    prisma.wallet.create({
      data: {
        user_id: bob.id,
        currency_id: xrp.id,
        balance: decimal("1200.00000000"),
        locked_balance: decimal("0"),
      },
    }),
    prisma.wallet.create({
      data: {
        user_id: charlie.id,
        currency_id: thb.id,
        balance: decimal("250000"),
        locked_balance: decimal("0"),
      },
    }),
    prisma.wallet.create({
      data: {
        user_id: charlie.id,
        currency_id: eth.id,
        balance: decimal("20.00000000"),
        locked_balance: decimal("0"),
      },
    }),
    prisma.wallet.create({
      data: {
        user_id: charlie.id,
        currency_id: doge.id,
        balance: decimal("10000.00000000"),
        locked_balance: decimal("0"),
      },
    }),
  ]);

  const openBuyOrder = await prisma.order.create({
    data: {
      user_id: alice.id,
      crypto_currency_id: btc.id,
      fiat_currency_id: thb.id,
      type: "BUY",
      price: decimal("3500000"),
      amount: decimal("0.50000000"),
      remaining_amount: decimal("0.50000000"),
      status: "OPEN",
    },
  });

  const openSellOrder = await prisma.order.create({
    data: {
      user_id: bob.id,
      crypto_currency_id: btc.id,
      fiat_currency_id: thb.id,
      type: "SELL",
      price: decimal("3550000"),
      amount: decimal("0.50000000"),
      remaining_amount: decimal("0.50000000"),
      status: "OPEN",
    },
  });

  const filledBuyOrder = await prisma.order.create({
    data: {
      user_id: charlie.id,
      crypto_currency_id: eth.id,
      fiat_currency_id: thb.id,
      type: "BUY",
      price: decimal("120000"),
      amount: decimal("1.00000000"),
      remaining_amount: decimal("0"),
      status: "FILLED",
    },
  });

  const filledSellOrder = await prisma.order.create({
    data: {
      user_id: alice.id,
      crypto_currency_id: eth.id,
      fiat_currency_id: thb.id,
      type: "SELL",
      price: decimal("120000"),
      amount: decimal("1.00000000"),
      remaining_amount: decimal("0"),
      status: "FILLED",
    },
  });

  await prisma.trade.create({
    data: {
      buy_order_id: filledBuyOrder.id,
      sell_order_id: filledSellOrder.id,
      buyer_id: charlie.id,
      seller_id: alice.id,
      price: decimal("120000"),
      amount: decimal("1.00000000"),
    },
  });

  await prisma.transaction.createMany({
    data: [
      {
        user_id: alice.id,
        wallet_id: wallets[0].id,
        type: "DEPOSIT",
        amount: decimal("3000000"),
      },
      {
        user_id: bob.id,
        wallet_id: wallets[4].id,
        type: "WITHDRAW",
        amount: decimal("0.10000000"),
        external_address: "bc1qexamplewithdrawaddress",
      },
      {
        user_id: charlie.id,
        wallet_id: wallets[7].id,
        type: "BUY",
        amount: decimal("1.00000000"),
      },
      {
        user_id: alice.id,
        wallet_id: wallets[2].id,
        type: "SELL",
        amount: decimal("1.00000000"),
      },
    ],
  });

  console.log({
    users: 3,
    wallets: wallets.length,
    openBuyOrderId: openBuyOrder.id,
    openSellOrderId: openSellOrder.id,
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });