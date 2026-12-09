const mongoose = require("mongoose");
const Message = require("../models/Message");
const Group = require("../models/Group");
const GroupMessage = require("../models/GroupMessage");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const { isValidObjectId } = require("../utils/validators");
const { isUserOnline } = require("../sockets/presenceStore");

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getUsersWithConversations = async (req, res, next) => {
  try {
    const loggedInUserId = new mongoose.Types.ObjectId(req.user.id);
    const search = String(req.query.search || "").trim();

    const userFilter = { _id: { $ne: loggedInUserId } };
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      userFilter.$or = [{ name: regex }, { email: regex }];
    }

    const users = await User.find(userFilter)
      .select("-password")
      .sort({ name: 1 })
      .lean();

    // Aggregate last message and unread counts per conversation partner in one pass
    const conversationStats = await Message.aggregate([
      {
        $match: {
          $or: [{ sender: loggedInUserId }, { receiver: loggedInUserId }]
        }
      },
      { $sort: { createdAt: -1 } },
      {
        $project: {
          partnerId: {
            $cond: [
              { $eq: ["$sender", loggedInUserId] },
              "$receiver",
              "$sender"
            ]
          },
          message: 1,
          attachment: 1,
          createdAt: 1,
          sender: 1,
          isUnread: {
            $cond: [
              {
                $and: [
                  { $eq: ["$receiver", loggedInUserId] },
                  { $eq: ["$read", false] }
                ]
              },
              1,
              0
            ]
          }
        }
      },
      {
        $group: {
          _id: "$partnerId",
          lastMessage: { $first: "$message" },
          lastAttachment: { $first: "$attachment" },
          lastMessageAt: { $first: "$createdAt" },
          lastMessageSender: { $first: "$sender" },
          unreadCount: { $sum: "$isUnread" }
        }
      }
    ]);

    const statsMap = new Map(
      conversationStats.map((stat) => [String(stat._id), stat])
    );

    const enrichedUsers = users
      .map((user) => {
        const stat = statsMap.get(String(user._id));
        const preview = stat?.lastMessage
          ? stat.lastMessage
          : stat?.lastAttachment
            ? stat.lastAttachment.isImage
              ? "📷 Photo"
              : `📎 ${stat.lastAttachment.fileName}`
            : "";

        return {
          ...user,
          isOnline: isUserOnline(user._id),
          lastMessage: preview,
          lastMessageAt: stat?.lastMessageAt || null,
          lastMessageSender: stat?.lastMessageSender || null,
          unreadCount: stat?.unreadCount || 0
        };
      })
      .sort((a, b) => {
        if (a.lastMessageAt && b.lastMessageAt) {
          return new Date(b.lastMessageAt) - new Date(a.lastMessageAt);
        }
        if (a.lastMessageAt) return -1;
        if (b.lastMessageAt) return 1;
        return a.name.localeCompare(b.name);
      });

    res.status(200).json({
      message: "Users fetched successfully",
      users: enrichedUsers
    });
  } catch (error) {
    next(error);
  }
};

const getChatHistory = async (req, res, next) => {
  try {
    const loggedInUserId = req.user.id;
    const otherUserId = req.params.userId;

    if (!isValidObjectId(otherUserId)) {
      return next(new AppError("Invalid user ID", 400));
    }

    const otherUser = await User.findById(otherUserId).select("-password");
    if (!otherUser) {
      return next(new AppError("User not found", 404));
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 200);

    const query = {
      $or: [
        { sender: loggedInUserId, receiver: otherUserId },
        { sender: otherUserId, receiver: loggedInUserId }
      ]
    };

    if (req.query.before) {
      const beforeDate = new Date(req.query.before);
      if (!Number.isNaN(beforeDate.getTime())) {
        query.createdAt = { $lt: beforeDate };
      }
    }

    const rawMessages = await Message.find(query)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = rawMessages.length > limit;
    const messages = (hasMore ? rawMessages.slice(0, limit) : rawMessages).reverse();

    res.status(200).json({
      message: "Chat history fetched successfully",
      messages,
      hasMore
    });
  } catch (error) {
    next(error);
  }
};

const markConversationAsRead = async (req, res, next) => {
  try {
    const loggedInUserId = req.user.id;
    const otherUserId = req.params.userId;

    if (!isValidObjectId(otherUserId)) {
      return next(new AppError("Invalid user ID", 400));
    }

    const unreadMessages = await Message.find({
      sender: otherUserId,
      receiver: loggedInUserId,
      read: false
    }).select("_id");

    if (unreadMessages.length === 0) {
      return res.status(200).json({
        message: "No unread messages",
        updatedCount: 0,
        messageIds: []
      });
    }

    const messageIds = unreadMessages.map((m) => m._id);
    const now = new Date();

    await Message.updateMany(
      { _id: { $in: messageIds } },
      { $set: { delivered: true, deliveredAt: now, read: true, readAt: now } }
    );

    const io = req.app.get("io");
    if (io) {
      io.to(otherUserId).emit("messagesRead", {
        readerId: loggedInUserId,
        messageIds: messageIds.map(String),
        readAt: now
      });
    }

    res.status(200).json({
      message: "Messages marked as read",
      updatedCount: messageIds.length,
      messageIds
    });
  } catch (error) {
    next(error);
  }
};

const searchConversations = async (req, res, next) => {
  try {
    const loggedInUserId = new mongoose.Types.ObjectId(req.user.id);
    const q = String(req.query.q || "").trim();

    if (!q) {
      return res.status(200).json({ users: [], groups: [], messages: [] });
    }

    const regex = new RegExp(escapeRegex(q), "i");

    const [users, groups, privateMessages] = await Promise.all([
      User.find({
        _id: { $ne: loggedInUserId },
        $or: [{ name: regex }, { email: regex }]
      })
        .select("-password")
        .limit(20)
        .lean(),
      Group.find({
        members: loggedInUserId,
        name: regex
      })
        .populate("members", "name email profileImage isOnline lastSeen")
        .populate("admin", "name email")
        .limit(20)
        .lean(),
      Message.find({
        $or: [{ sender: loggedInUserId }, { receiver: loggedInUserId }],
        $and: [
          {
            $or: [{ message: regex }, { "attachment.fileName": regex }]
          }
        ]
      })
        .sort({ createdAt: -1 })
        .limit(20)
        .populate("sender", "name")
        .populate("receiver", "name")
        .lean()
    ]);

    const userGroupIds = await Group.find({ members: loggedInUserId }).distinct("_id");
    const groupMessages = await GroupMessage.find({
      group: { $in: userGroupIds },
      $or: [{ message: regex }, { "attachment.fileName": regex }]
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate("sender", "name")
      .populate("group", "name")
      .lean();

    res.status(200).json({
      users,
      groups,
      privateMessages,
      groupMessages
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getUsersWithConversations,
  getChatHistory,
  markConversationAsRead,
  searchConversations
};
