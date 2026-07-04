const { Server } = require("socket.io");
const { verifyToken } = require("./utils/jwt");
const { setSocketServer } = require("./lib/socket");

function initializeSocket(server) {
  const io = new Server(server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers.authorization?.split(" ")[1];

    if (!token) {
      socket.data.user = null;
      return next();
    }

    try {
      socket.data.user = verifyToken(token);
      return next();
    } catch (error) {
      return next(new Error("Unauthorized socket connection"));
    }
  });

  io.on("connection", (socket) => {
    socket.join("market");

    const user = socket.data.user;
    if (user?.id) {
      socket.join(`user:${user.id}`);
    }

    socket.on("subscribe:symbol", ({ symbol }) => {
      if (symbol) {
        socket.join(`symbol:${String(symbol).toUpperCase()}`);
      }
    });

    socket.on("unsubscribe:symbol", ({ symbol }) => {
      if (symbol) {
        socket.leave(`symbol:${String(symbol).toUpperCase()}`);
      }
    });

    socket.on("subscribe:market", () => {
      socket.join("market");
    });
  });

  setSocketServer(io);
  return io;
}

module.exports = initializeSocket;