let ioInstance = null;

function setSocketServer(io) {
  ioInstance = io;
}

function getSocketServer() {
  return ioInstance;
}

function emitMarketEvent(eventName, payload) {
  if (!ioInstance) {
    return;
  }

  ioInstance.to("market").emit(eventName, payload);
  if (payload.symbol) {
    ioInstance.to(`symbol:${payload.symbol}`).emit(eventName, payload);
  }
}

function emitUserEvent(userId, eventName, payload) {
  if (!ioInstance) {
    return;
  }

  ioInstance.to(`user:${userId}`).emit(eventName, payload);
}

function broadcastExchangeEvents(events = []) {
  if (!ioInstance || !Array.isArray(events) || events.length === 0) {
    return;
  }

  for (const event of events) {
    const { type, payload } = event;
    const rooms = new Set();

    if (type === "trade.new") {
      rooms.add("market");
      if (payload.symbol) {
        rooms.add(`symbol:${payload.symbol}`);
      }
      if (Array.isArray(payload.users)) {
        for (const userId of payload.users) {
          rooms.add(`user:${userId}`);
        }
      }
    }

    if (type === "trade.book.update") {
      rooms.add("market");
      if (payload.symbol) {
        rooms.add(`symbol:${payload.symbol}`);
      }
    }

    if (type === "order.status") {
      rooms.add("market");
      if (payload.symbol) {
        rooms.add(`symbol:${payload.symbol}`);
      }
      if (payload.userId) {
        rooms.add(`user:${payload.userId}`);
      }
    }

    if (type === "wallet.balance.updated") {
      if (Array.isArray(payload.users)) {
        for (const userId of payload.users) {
          rooms.add(`user:${userId}`);
        }
      }
    }

    const roomList = Array.from(rooms);
    if (roomList.length > 0) {
      let broadcaster = ioInstance;
      for (const room of roomList) {
        broadcaster = broadcaster.to(room);
      }
      broadcaster.emit(type, payload);
      continue;
    }

    ioInstance.to("market").emit(type, payload);
  }
}

module.exports = {
  setSocketServer,
  getSocketServer,
  emitMarketEvent,
  emitUserEvent,
  broadcastExchangeEvents,
};