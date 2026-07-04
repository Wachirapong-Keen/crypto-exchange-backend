const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const http = require("node:http");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { io } = require("socket.io-client");

process.env.JWT_SECRET = process.env.JWT_SECRET || "smoke-test-secret";
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

const { prisma } = require("../src/lib/prisma");
const app = require("../src/app");
const initializeSocket = require("../src/socket");

function logStep(message) {
  process.stdout.write(`\n[validate] ${message}\n`);
}

async function startServer() {
  const server = http.createServer(app);
  initializeSocket(server);

  await new Promise((resolve) => {
    server.listen(0, resolve);
  });

  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  return { server, baseUrl };
}

async function stopServer(server) {
  await new Promise((resolve) => server.close(resolve));
}

async function api(baseUrl, path, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch (error) {
      data = text;
    }
  }

  return { response, data };
}

async function expectOk(callResult, label) {
  assert.ok(callResult.response.ok, `${label} failed: ${JSON.stringify(callResult.data)}`);
  assert.equal(callResult.data.success, true, `${label} should return success: true`);
  return callResult.data.data;
}

async function expectFailure(callResult, statusCode, label) {
  assert.equal(callResult.response.status, statusCode, `${label} should return ${statusCode}`);
  assert.equal(callResult.data.success, false, `${label} should return success: false`);
}

async function connectClient(baseUrl, token) {
  const socket = io(baseUrl, {
    transports: ["websocket"],
    auth: { token },
    reconnection: false,
  });

  await once(socket, "connect");
  return socket;
}

function collectSocketEvents(socket) {
  const events = [];
  const watched = ["trade.new", "trade.book.update", "order.status", "wallet.balance.updated"];

  for (const eventName of watched) {
    socket.on(eventName, (payload) => {
      events.push({ event: eventName, payload });
    });
  }

  return events;
}

function countEvents(events, eventName) {
  return events.filter((entry) => entry.event === eventName).length;
}

async function main() {
  logStep("Resetting database with seed data");
  execFileSync("node", ["prisma/seed.js"], { stdio: "inherit" });

  const { server, baseUrl } = await startServer();
  let clientA;
  let clientB;

  try {
    logStep("Running auth smoke tests");
    const smokeEmail = `smoke-${randomUUID()}@example.com`;
    const registerResult = await api(baseUrl, "/api/users/register", {
      method: "POST",
      body: {
        name: "Smoke User",
        email: smokeEmail,
        password: "password123",
      },
    });
    const smokeUser = await expectOk(registerResult, "User register");
    assert.equal(smokeUser.email, smokeEmail);

    const loginResult = await api(baseUrl, "/api/users/login", {
      method: "POST",
      body: {
        email: smokeEmail,
        password: "password123",
      },
    });
    const smokeLogin = await expectOk(loginResult, "User login");
    assert.ok(smokeLogin.token, "Login should return token");

    const malformedRegister = await api(baseUrl, "/api/users/register", {
      method: "POST",
      body: {
        name: "Bad Input",
        email: `bad-${randomUUID()}@example.com`,
      },
    });
    await expectFailure(malformedRegister, 400, "Malformed register payload");

    logStep("Creating end-to-end exchange users");
    const emailA = `user-a-${randomUUID()}@example.com`;
    const emailB = `user-b-${randomUUID()}@example.com`;

    const userARegister = await expectOk(
      await api(baseUrl, "/api/users/register", {
        method: "POST",
        body: {
          name: "User A",
          email: emailA,
          password: "password123",
        },
      }),
      "User A register"
    );

    const userBRegister = await expectOk(
      await api(baseUrl, "/api/users/register", {
        method: "POST",
        body: {
          name: "User B",
          email: emailB,
          password: "password123",
        },
      }),
      "User B register"
    );

    const userALogin = await expectOk(
      await api(baseUrl, "/api/users/login", {
        method: "POST",
        body: { email: emailA, password: "password123" },
      }),
      "User A login"
    );

    const userBLogin = await expectOk(
      await api(baseUrl, "/api/users/login", {
        method: "POST",
        body: { email: emailB, password: "password123" },
      }),
      "User B login"
    );

    const thb = await prisma.currency.findUnique({ where: { symbol: "THB" } });
    const xrp = await prisma.currency.findUnique({ where: { symbol: "XRP" } });
    assert.ok(thb, "THB currency must exist");
    assert.ok(xrp, "XRP currency must exist");

    const wallets = await prisma.$transaction(async (tx) => {
      const userAWalletXrp = await tx.wallet.create({
        data: {
          user_id: userARegister.id,
          currency_id: xrp.id,
          balance: "0",
          locked_balance: "0",
        },
      });

      const userAWalletThb = await tx.wallet.create({
        data: {
          user_id: userARegister.id,
          currency_id: thb.id,
          balance: "0",
          locked_balance: "0",
        },
      });

      const userBWalletXrp = await tx.wallet.create({
        data: {
          user_id: userBRegister.id,
          currency_id: xrp.id,
          balance: "0",
          locked_balance: "0",
        },
      });

      const userBWalletThb = await tx.wallet.create({
        data: {
          user_id: userBRegister.id,
          currency_id: thb.id,
          balance: "0",
          locked_balance: "0",
        },
      });

      return {
        userAWalletXrp,
        userAWalletThb,
        userBWalletXrp,
        userBWalletThb,
      };
    });

    logStep("Checking wallet ownership and deposit flow");
    const depositA = await expectOk(
      await api(baseUrl, "/api/wallets/deposit", {
        method: "POST",
        token: userALogin.token,
        body: {
          walletId: wallets.userAWalletXrp.id,
          amount: "100",
          externalAddress: "internal-test",
        },
      }),
      "User A BTC deposit"
    );
    assert.equal(depositA.type, "DEPOSIT");

    const depositB = await expectOk(
      await api(baseUrl, "/api/wallets/deposit", {
        method: "POST",
        token: userBLogin.token,
        body: {
          walletId: wallets.userBWalletThb.id,
          amount: "1000",
          externalAddress: "internal-test",
        },
      }),
      "User B THB deposit"
    );
    assert.equal(depositB.type, "DEPOSIT");

    const walletOwnershipDenied = await api(baseUrl, "/api/wallets/deposit", {
      method: "POST",
      token: userALogin.token,
      body: {
        walletId: wallets.userBWalletThb.id,
        amount: "1",
      },
    });
    await expectFailure(walletOwnershipDenied, 403, "Cross-wallet deposit guard");

    clientA = await connectClient(baseUrl, userALogin.token);
    clientB = await connectClient(baseUrl, userBLogin.token);

    const eventsA = collectSocketEvents(clientA);
    const eventsB = collectSocketEvents(clientB);

    await clientA.emit("subscribe:symbol", { symbol: "XRP" });
    await clientB.emit("subscribe:symbol", { symbol: "XRP" });

    logStep("Executing matching-engine flow");
    const sellOrder = await expectOk(
      await api(baseUrl, "/api/orders/sell", {
        method: "POST",
        token: userALogin.token,
        body: {
          cryptoCurrencyId: xrp.id,
          fiatCurrencyId: thb.id,
          price: "10",
          amount: "100",
        },
      }),
      "Create sell order"
    );
    assert.equal(sellOrder.status, "OPEN");

    const buyOrder = await expectOk(
      await api(baseUrl, "/api/orders/buy", {
        method: "POST",
        token: userBLogin.token,
        body: {
          cryptoCurrencyId: xrp.id,
          fiatCurrencyId: thb.id,
          price: "10",
          amount: "100",
        },
      }),
      "Create buy order"
    );
    assert.equal(buyOrder.status, "FILLED");

    await delay(300);

    const eventsAAfterMatch = eventsA.slice();
    const eventsBAfterMatch = eventsB.slice();

    assert.equal(countEvents(eventsAAfterMatch, "trade.new"), 1, "Client A should receive one trade.new event");
    assert.equal(countEvents(eventsAAfterMatch, "trade.book.update"), 1, "Client A should receive one trade.book.update event");
    assert.equal(countEvents(eventsAAfterMatch, "wallet.balance.updated"), 1, "Client A should receive one wallet.balance.updated event");
    assert.equal(countEvents(eventsAAfterMatch, "order.status"), 3, "Client A should receive three order.status events");

    assert.equal(countEvents(eventsBAfterMatch, "trade.new"), 1, "Client B should receive one trade.new event");
    assert.equal(countEvents(eventsBAfterMatch, "trade.book.update"), 1, "Client B should receive one trade.book.update event");
    assert.equal(countEvents(eventsBAfterMatch, "wallet.balance.updated"), 1, "Client B should receive one wallet.balance.updated event");
    assert.equal(countEvents(eventsBAfterMatch, "order.status"), 3, "Client B should receive three order.status events");

    logStep("Validating order and balance consistency");
    const ordersAfterMatch = await prisma.order.findMany({
      where: { id: { in: [sellOrder.id, buyOrder.id] } },
      orderBy: { id: "asc" },
    });
    assert.equal(ordersAfterMatch.length, 2);
    for (const order of ordersAfterMatch) {
      assert.ok(order.remaining_amount.gte(0), "remaining_amount must not be negative");
      assert.ok(["FILLED", "PARTIAL", "OPEN"].includes(order.status));
    }

    const tradesAfterMatch = await prisma.trade.findMany({
      where: {
        buy_order_id: buyOrder.id,
        sell_order_id: sellOrder.id,
      },
    });
    assert.equal(tradesAfterMatch.length, 1, "Duplicate trade creation must not happen");

    const reloadedWallets = await prisma.wallet.findMany({
      where: {
        id: {
          in: [
            wallets.userAWalletXrp.id,
            wallets.userAWalletThb.id,
            wallets.userBWalletXrp.id,
            wallets.userBWalletThb.id,
          ],
        },
      },
      orderBy: { id: "asc" },
    });

    const walletById = new Map(reloadedWallets.map((wallet) => [wallet.id, wallet]));

    assert.equal(walletById.get(wallets.userAWalletXrp.id).balance.toString(), "0");
    assert.equal(walletById.get(wallets.userAWalletXrp.id).locked_balance.toString(), "0");
    assert.equal(walletById.get(wallets.userAWalletThb.id).balance.toString(), "1000");
    assert.equal(walletById.get(wallets.userAWalletThb.id).locked_balance.toString(), "0");
    assert.equal(walletById.get(wallets.userBWalletXrp.id).balance.toString(), "100");
    assert.equal(walletById.get(wallets.userBWalletXrp.id).locked_balance.toString(), "0");
    assert.equal(walletById.get(wallets.userBWalletThb.id).balance.toString(), "0");
    assert.equal(walletById.get(wallets.userBWalletThb.id).locked_balance.toString(), "0");

    for (const wallet of reloadedWallets) {
      assert.ok(wallet.balance.gte(0), "No wallet balance may be negative");
      assert.ok(wallet.locked_balance.gte(0), "No locked balance may be negative");
    }

    const openOrdersForA = await expectOk(
      await api(baseUrl, "/api/orders/open", {
        method: "GET",
        token: userALogin.token,
      }),
      "Get open orders for user A"
    );
    assert.ok(Array.isArray(openOrdersForA));
    assert.equal(openOrdersForA.length, 0, "Matched user orders should not remain open");

    const tradeHistoryA = await expectOk(
      await api(baseUrl, `/api/trades/${userARegister.id}`, {
        method: "GET",
        token: userALogin.token,
      }),
      "Get trade history for user A"
    );
    assert.ok(tradeHistoryA.length >= 1, "User trade history should include executed trade");

    logStep("Running error handling checks");
    const insufficientWithdraw = await api(baseUrl, "/api/wallets/withdraw", {
      method: "POST",
      token: userBLogin.token,
      body: {
        walletId: wallets.userBWalletThb.id,
        amount: "1",
      },
    });
    await expectFailure(insufficientWithdraw, 400, "Insufficient balance withdraw");

    const invalidCurrencyPair = await api(baseUrl, "/api/orders/buy", {
      method: "POST",
      token: userALogin.token,
      body: {
        cryptoCurrencyId: xrp.id,
        fiatCurrencyId: xrp.id,
        price: "10",
        amount: "1",
      },
    });
    await expectFailure(invalidCurrencyPair, 400, "Invalid currency pair order");

    const malformedOrder = await api(baseUrl, "/api/orders/buy", {
      method: "POST",
      token: userALogin.token,
      body: {
        cryptoCurrencyId: xrp.id,
        fiatCurrencyId: thb.id,
        price: "-10",
        amount: "1",
      },
    });
    await expectFailure(malformedOrder, 400, "Malformed order payload");

    const invalidOrderDelete = await api(baseUrl, "/api/orders/999999", {
      method: "DELETE",
      token: userALogin.token,
    });
    await expectFailure(invalidOrderDelete, 404, "Invalid order ID delete");

    const cancelCaseTopUp = await expectOk(
      await api(baseUrl, "/api/wallets/deposit", {
        method: "POST",
        token: userALogin.token,
        body: {
          walletId: wallets.userAWalletXrp.id,
          amount: "1",
          externalAddress: "internal-test",
        },
      }),
      "Top up wallet for duplicate cancel case"
    );
    assert.equal(cancelCaseTopUp.type, "DEPOSIT");

    const duplicateOrder = await expectOk(
      await api(baseUrl, "/api/orders/sell", {
        method: "POST",
        token: userALogin.token,
        body: {
          cryptoCurrencyId: xrp.id,
          fiatCurrencyId: thb.id,
          price: "12",
          amount: "1",
        },
      }),
      "Create cancelable sell order"
    );
    assert.equal(duplicateOrder.status, "OPEN");

    const firstCancel = await expectOk(
      await api(baseUrl, `/api/orders/${duplicateOrder.id}`, {
        method: "DELETE",
        token: userALogin.token,
      }),
      "First cancel request"
    );
    assert.equal(firstCancel.status, "CANCELLED");

    const secondCancel = await api(baseUrl, `/api/orders/${duplicateOrder.id}`, {
      method: "DELETE",
      token: userALogin.token,
    });
    await expectFailure(secondCancel, 400, "Duplicate cancel request");

    logStep("Checking websocket delivery consistency");
    for (const [label, events] of [["A", eventsAAfterMatch], ["B", eventsBAfterMatch]]) {
      const eventSignatures = events.map((event) => `${event.event}:${JSON.stringify(event.payload)}`);
      const uniqueSignatures = new Set(eventSignatures);
      assert.equal(uniqueSignatures.size, eventSignatures.length, `${label} socket should not receive duplicate payloads`);
    }

    logStep("Validation complete");
    console.log(JSON.stringify({
      users: {
        A: userARegister.id,
        B: userBRegister.id,
      },
      orders: {
        sellOrderId: sellOrder.id,
        buyOrderId: buyOrder.id,
        cancelOrderId: duplicateOrder.id,
      },
      trades: tradesAfterMatch.length,
      websocketEvents: {
        A: {
          tradeNew: countEvents(eventsAAfterMatch, "trade.new"),
          orderStatus: countEvents(eventsAAfterMatch, "order.status"),
        },
        B: {
          tradeNew: countEvents(eventsBAfterMatch, "trade.new"),
          orderStatus: countEvents(eventsBAfterMatch, "order.status"),
        },
      },
    }, null, 2));
  } finally {
    if (clientA) clientA.close();
    if (clientB) clientB.close();
    await stopServer(server);
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("[validate] Failed", error);
  process.exitCode = 1;
});
