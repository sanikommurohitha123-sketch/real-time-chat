const connectedUsers = new Map();

const addUserSocket = (userId, socketId) => {
  const key = String(userId);
  let sockets = connectedUsers.get(key);
  if (!sockets) {
    sockets = new Set();
    connectedUsers.set(key, sockets);
  }
  sockets.add(socketId);
  return sockets.size;
};

const removeUserSocket = (userId, socketId) => {
  const key = String(userId);
  const sockets = connectedUsers.get(key);
  if (!sockets) return 0;

  sockets.delete(socketId);
  if (sockets.size === 0) {
    connectedUsers.delete(key);
    return 0;
  }
  return sockets.size;
};

const isUserOnline = (userId) => {
  const sockets = connectedUsers.get(String(userId));
  return Boolean(sockets && sockets.size > 0);
};

module.exports = {
  addUserSocket,
  removeUserSocket,
  isUserOnline
};
