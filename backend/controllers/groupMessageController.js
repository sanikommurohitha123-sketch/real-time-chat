const Group = require("../models/Group");
const GroupMessage = require("../models/GroupMessage");
const AppError = require("../utils/AppError");
const { isValidObjectId } = require("../utils/validators");

const getGroupMessages = async (req, res, next) => {
  try {
    const { groupId } = req.params;

    if (!isValidObjectId(groupId)) {
      return next(new AppError("Invalid group ID", 400));
    }

    const group = await Group.findById(groupId);
    if (!group) {
      return next(new AppError("Group not found", 404));
    }

    const isMember = group.members.some((id) => String(id) === String(req.user.id));
    if (!isMember) {
      return next(new AppError("You are not a member of this group", 403));
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 200);
    const query = { group: groupId };

    if (req.query.before) {
      const beforeDate = new Date(req.query.before);
      if (!Number.isNaN(beforeDate.getTime())) {
        query.createdAt = { $lt: beforeDate };
      }
    }

    const rawMessages = await GroupMessage.find(query)
      .populate("sender", "name email profileImage")
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = rawMessages.length > limit;
    const messages = (hasMore ? rawMessages.slice(0, limit) : rawMessages).reverse();

    res.status(200).json({
      message: "Group messages fetched successfully",
      messages,
      hasMore
    });
  } catch (error) {
    next(error);
  }
};

const markGroupMessagesRead = async (req, res, next) => {
  try {
    const { groupId } = req.params;
    const userId = req.user.id;

    if (!isValidObjectId(groupId)) {
      return next(new AppError("Invalid group ID", 400));
    }

    const group = await Group.findById(groupId);
    if (!group) {
      return next(new AppError("Group not found", 404));
    }

    const isMember = group.members.some((id) => String(id) === String(userId));
    if (!isMember) {
      return next(new AppError("You are not a member of this group", 403));
    }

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

    const io = req.app.get("io");
    if (io && result.modifiedCount > 0) {
      io.to(`group_${groupId}`).emit("groupMessagesRead", {
        groupId,
        userId
      });
    }

    res.status(200).json({
      message: "Group messages marked as read",
      updatedCount: result.modifiedCount
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getGroupMessages,
  markGroupMessagesRead
};
