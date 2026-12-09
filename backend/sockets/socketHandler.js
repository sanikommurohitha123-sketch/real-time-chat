const jwt = require("jsonwebtoken");
const Message = require("../models/Message");
const GroupMessage = require("../models/GroupMessage");
const Group = require("../models/Group");
const User = require("../models/User");
const { isValidObjectId, sanitizeAttachment } = require("../utils/validators");
const {
  addUserSocket,
  removeUserSocket,
  isUserOnline
} = require("./presenceStore");

const buildReplySnapshot = async (Model, filter) => {
  const target = await Model.findOne(filter)
    .populate("sender", "name")
    .select("sender message attachment")
    .lean();

  if (!target) return null;

  return {
    messageId: target._id,
    senderId: target.sender?._id || target.sender,
    senderName: target.sender?.name || "User",
    message: (target.message || "").slice(0, 300),
    attachment: target.attachment || null
  };
};

const registerSocketHandlers = (io) => {
  // Authenticate every socket handshake via JWT
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) {
        return next(new Error("Authentication token required"));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.userId = String(decoded.id);
      next();
    } catch (error) {
      next(new Error("Invalid or expired authentication token"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.userId;

    // Register socket immediately so rapid reconnect/StrictMode cycles never race with disconnect
    addUserSocket(userId, socket.id);

    // 1. JOIN PERSONAL ROOM & SYNC ONLINE/DELIVERY STATE
    socket.on("joinRoom", async (ack) => {
      try {
        socket.join(userId);
        addUserSocket(userId, socket.id);

        const user = await User.findByIdAndUpdate(
          userId,
          { isOnline: true },
          { returnDocument: "after" }
        ).select("name lastSeen");

        socket.userName = user?.name || "User";

        // Automatically join all groups the user belongs to for live notifications
        const userGroups = await Group.find({ members: userId }).select("_id").lean();
        userGroups.forEach((group) => {
          socket.join(`group_${group._id}`);
        });

        io.emit("userStatus", {
          userId,
          isOnline: true,
          lastSeen: user?.lastSeen || new Date()
        });

        // Mark pending offline messages as delivered and notify their senders
        const undelivered = await Message.find({
          receiver: userId,
          delivered: false
        })
          .select("_id sender")
          .lean();

        if (undelivered.length > 0) {
          const now = new Date();
          const ids = undelivered.map((m) => m._id);

          await Message.updateMany(
            { _id: { $in: ids } },
            { $set: { delivered: true, deliveredAt: now } }
          );

          undelivered.forEach((msg) => {
            io.to(String(msg.sender)).emit("messageStatus", {
              messageId: String(msg._id),
              delivered: true,
              read: false
            });
          });
        }

        if (typeof ack === "function") {
          ack({ ok: true });
        }
      } catch (error) {
        console.error("joinRoom error:", error.message);
        if (typeof ack === "function") {
          ack({ ok: false, message: "Failed to join room" });
        }
      }
    });

    // 2. TYPING INDICATORS (1-TO-1 AND GROUP)
    socket.on("typing", (data) => {
      if (!data) return;
      const { receiver, groupId } = data;

      if (groupId && isValidObjectId(groupId)) {
        socket.to(`group_${groupId}`).emit("userTyping", {
          sender: userId,
          senderName: socket.userName || "Someone",
          groupId: String(groupId)
        });
      } else if (receiver && isValidObjectId(receiver)) {
        io.to(String(receiver)).emit("userTyping", {
          sender: userId,
          senderName: socket.userName || "Someone"
        });
      }
    });

    socket.on("stopTyping", (data) => {
      if (!data) return;
      const { receiver, groupId } = data;

      if (groupId && isValidObjectId(groupId)) {
        socket.to(`group_${groupId}`).emit("userStoppedTyping", {
          sender: userId,
          groupId: String(groupId)
        });
      } else if (receiver && isValidObjectId(receiver)) {
        io.to(String(receiver)).emit("userStoppedTyping", {
          sender: userId
        });
      }
    });

    // 3. SEND PRIVATE MESSAGE (WITH RECONNECTION DEDUPLICATION)
    socket.on("sendMessage", async (data, ack) => {
      try {
        const {
          receiver,
          message = "",
          attachment = null,
          clientMessageId,
          replyToMessageId
        } = data || {};
        const trimmedMessage = typeof message === "string" ? message.trim() : "";
        const validAttachment = sanitizeAttachment(attachment);

        if (!receiver || !isValidObjectId(receiver)) {
          const errMsg = "Valid receiver ID is required";
          socket.emit("messageError", { message: errMsg });
          if (typeof ack === "function") ack({ ok: false, message: errMsg });
          return;
        }

        if (!trimmedMessage && !validAttachment) {
          const errMsg = "Message text or attachment is required";
          socket.emit("messageError", { message: errMsg });
          if (typeof ack === "function") ack({ ok: false, message: errMsg });
          return;
        }

        const receiverUser = await User.findById(receiver).select("_id").lean();
        if (!receiverUser) {
          const errMsg = "Recipient user not found";
          socket.emit("messageError", { message: errMsg });
          if (typeof ack === "function") ack({ ok: false, message: errMsg });
          return;
        }

        const normalizedClientId =
          typeof clientMessageId === "string" && clientMessageId.trim()
            ? clientMessageId.trim()
            : undefined;

        if (normalizedClientId) {
          const existing = await Message.findOne({
            sender: userId,
            clientMessageId: normalizedClientId
          }).lean();

          if (existing) {
            if (typeof ack === "function") {
              ack({ ok: true, message: existing, deduplicated: true });
            }
            return;
          }
        }

        const replyTo =
          replyToMessageId && isValidObjectId(replyToMessageId)
            ? await buildReplySnapshot(Message, {
                _id: replyToMessageId,
                $or: [
                  { sender: userId, receiver },
                  { sender: receiver, receiver: userId }
                ]
              })
            : null;

        let newMessage;
        try {
          newMessage = await Message.create({
            sender: userId,
            receiver,
            message: trimmedMessage,
            attachment: validAttachment,
            replyTo,
            ...(normalizedClientId ? { clientMessageId: normalizedClientId } : {})
          });
        } catch (createErr) {
          if (createErr.code === 11000 && normalizedClientId) {
            const existing = await Message.findOne({
              sender: userId,
              clientMessageId: normalizedClientId
            }).lean();
            if (existing) {
              if (typeof ack === "function") {
                ack({ ok: true, message: existing, deduplicated: true });
              }
              return;
            }
          }
          throw createErr;
        }

        const payload = newMessage.toObject();
        io.to(String(receiver)).emit("receiveMessage", payload);
        io.to(userId).emit("receiveMessage", payload);

        if (typeof ack === "function") {
          ack({ ok: true, message: payload });
        }
      } catch (error) {
        console.error("sendMessage error:", error.message);
        const errMsg = "Unable to send message";
        socket.emit("messageError", { message: errMsg });
        if (typeof ack === "function") {
          ack({ ok: false, message: errMsg });
        }
      }
    });

    // 4. JOIN GROUP ROOM
    socket.on("joinGroup", async (groupId, ack) => {
      try {
        if (!groupId || !isValidObjectId(groupId)) {
          socket.emit("groupError", { message: "Invalid group ID" });
          if (typeof ack === "function") ack({ ok: false, message: "Invalid group ID" });
          return;
        }

        const group = await Group.findById(groupId).select("members").lean();
        if (!group) {
          socket.emit("groupError", { message: "Group not found" });
          if (typeof ack === "function") ack({ ok: false, message: "Group not found" });
          return;
        }

        const isMember = group.members.some((id) => String(id) === userId);
        if (!isMember) {
          socket.emit("groupError", { message: "You are not a group member" });
          if (typeof ack === "function") {
            ack({ ok: false, message: "You are not a group member" });
          }
          return;
        }

        socket.join(`group_${groupId}`);
        if (typeof ack === "function") ack({ ok: true });
      } catch (error) {
        console.error("joinGroup error:", error.message);
      }
    });

    // 5. SEND GROUP MESSAGE (WITH RECONNECTION DEDUPLICATION)
    socket.on("sendGroupMessage", async (data, ack) => {
      try {
        const {
          groupId,
          message = "",
          attachment = null,
          clientMessageId,
          replyToMessageId
        } = data || {};
        const trimmedMessage = typeof message === "string" ? message.trim() : "";
        const validAttachment = sanitizeAttachment(attachment);

        if (!groupId || !isValidObjectId(groupId)) {
          const errMsg = "Valid group ID is required";
          socket.emit("groupError", { message: errMsg });
          if (typeof ack === "function") ack({ ok: false, message: errMsg });
          return;
        }

        if (!trimmedMessage && !validAttachment) {
          const errMsg = "Message text or attachment is required";
          socket.emit("groupError", { message: errMsg });
          if (typeof ack === "function") ack({ ok: false, message: errMsg });
          return;
        }

        const group = await Group.findById(groupId).select("members").lean();
        if (!group) {
          const errMsg = "Group not found";
          socket.emit("groupError", { message: errMsg });
          if (typeof ack === "function") ack({ ok: false, message: errMsg });
          return;
        }

        const isMember = group.members.some((id) => String(id) === userId);
        if (!isMember) {
          const errMsg = "You are not a group member";
          socket.emit("groupError", { message: errMsg });
          if (typeof ack === "function") ack({ ok: false, message: errMsg });
          return;
        }

        const normalizedClientId =
          typeof clientMessageId === "string" && clientMessageId.trim()
            ? clientMessageId.trim()
            : undefined;

        if (normalizedClientId) {
          const existing = await GroupMessage.findOne({
            sender: userId,
            clientMessageId: normalizedClientId
          })
            .populate("sender", "name email profileImage")
            .lean();

          if (existing) {
            if (typeof ack === "function") {
              ack({ ok: true, message: existing, deduplicated: true });
            }
            return;
          }
        }

        const replyTo =
          replyToMessageId && isValidObjectId(replyToMessageId)
            ? await buildReplySnapshot(GroupMessage, {
                _id: replyToMessageId,
                group: groupId
              })
            : null;

        let createdMessage;
        try {
          createdMessage = await GroupMessage.create({
            group: groupId,
            sender: userId,
            message: trimmedMessage,
            attachment: validAttachment,
            replyTo,
            deliveredTo: [userId],
            readBy: [userId],
            ...(normalizedClientId ? { clientMessageId: normalizedClientId } : {})
          });
        } catch (createErr) {
          if (createErr.code === 11000 && normalizedClientId) {
            const existing = await GroupMessage.findOne({
              sender: userId,
              clientMessageId: normalizedClientId
            })
              .populate("sender", "name email profileImage")
              .lean();
            if (existing) {
              if (typeof ack === "function") {
                ack({ ok: true, message: existing, deduplicated: true });
              }
              return;
            }
          }
          throw createErr;
        }

        await Group.findByIdAndUpdate(groupId, { updatedAt: new Date() });

        const populatedMessage = await GroupMessage.findById(createdMessage._id)
          .populate("sender", "name email profileImage")
          .lean();

        io.to(`group_${groupId}`).emit("receiveGroupMessage", populatedMessage);

        if (typeof ack === "function") {
          ack({ ok: true, message: populatedMessage });
        }
      } catch (error) {
        console.error("sendGroupMessage error:", error.message);
        const errMsg = "Unable to send group message";
        socket.emit("groupError", { message: errMsg });
        if (typeof ack === "function") ack({ ok: false, message: errMsg });
      }
    });

    // 6. DELIVERY & READ RECEIPTS (PRIVATE)
    socket.on("messageDelivered", async (messageId) => {
      try {
        if (!isValidObjectId(messageId)) return;

        const message = await Message.findById(messageId);
        if (!message || String(message.receiver) !== userId) return;

        if (!message.delivered) {
          message.delivered = true;
          message.deliveredAt = new Date();
          await message.save();
        }

        io.to(String(message.sender)).emit("messageStatus", {
          messageId: String(message._id),
          delivered: true,
          read: message.read
        });
      } catch (error) {
        console.error("messageDelivered error:", error.message);
      }
    });

    socket.on("messageRead", async (messageId) => {
      try {
        if (!isValidObjectId(messageId)) return;

        const message = await Message.findById(messageId);
        if (!message || String(message.receiver) !== userId) return;

        const now = new Date();
        if (!message.delivered || !message.read) {
          message.delivered = true;
          message.deliveredAt = message.deliveredAt || now;
          message.read = true;
          message.readAt = now;
          await message.save();
        }

        io.to(String(message.sender)).emit("messageStatus", {
          messageId: String(message._id),
          delivered: true,
          read: true
        });
      } catch (error) {
        console.error("messageRead error:", error.message);
      }
    });

    socket.on("markConversationRead", async (data) => {
      try {
        const otherUserId = data?.userId;
        if (!isValidObjectId(otherUserId)) return;

        const unread = await Message.find({
          sender: otherUserId,
          receiver: userId,
          read: false
        })
          .select("_id")
          .lean();

        if (unread.length === 0) return;

        const messageIds = unread.map((m) => m._id);
        const now = new Date();

        await Message.updateMany(
          { _id: { $in: messageIds } },
          { $set: { delivered: true, deliveredAt: now, read: true, readAt: now } }
        );

        io.to(String(otherUserId)).emit("messagesRead", {
          readerId: userId,
          messageIds: messageIds.map(String),
          readAt: now
        });
      } catch (error) {
        console.error("markConversationRead error:", error.message);
      }
    });

    // 7. GROUP READ RECEIPTS
    socket.on("markGroupRead", async (data) => {
      try {
        const groupId = data?.groupId;
        if (!isValidObjectId(groupId)) return;

        const group = await Group.findById(groupId).select("members").lean();
        if (!group || !group.members.some((id) => String(id) === userId)) return;

        const result = await GroupMessage.updateMany(
          {
            group: groupId,
            sender: { $ne: userId },
            readBy: { $ne: userId }
          },
          {
            $addToSet: {
              readBy: userId,
              deliveredTo: userId
            }
          }
        );

        if (result.modifiedCount > 0) {
          io.to(`group_${groupId}`).emit("groupMessagesRead", {
            groupId: String(groupId),
            userId
          });
        }
      } catch (error) {
        console.error("markGroupRead error:", error.message);
      }
    });

    // 8. DISCONNECT
    socket.on("disconnect", async () => {
      try {
        const remaining = removeUserSocket(userId, socket.id);

        if (remaining === 0) {
          const lastSeen = new Date();

          await User.findByIdAndUpdate(userId, {
            isOnline: false,
            lastSeen
          });

          // Guard against rapid reconnects (e.g. React StrictMode or page refresh)
          if (isUserOnline(userId)) {
            await User.findByIdAndUpdate(userId, { isOnline: true });
            return;
          }

          io.emit("userStatus", {
            userId,
            isOnline: false,
            lastSeen
          });
        }
      } catch (error) {
        console.error("disconnect error:", error.message);
      }
    });
  });
};

module.exports = registerSocketHandlers;
