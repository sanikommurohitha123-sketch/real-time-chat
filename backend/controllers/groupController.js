const mongoose = require("mongoose");
const Group = require("../models/Group");
const GroupMessage = require("../models/GroupMessage");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const { isValidObjectId } = require("../utils/validators");
const { isUserOnline } = require("../sockets/presenceStore");

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const populateGroup = (query) =>
  query
    .populate("members", "name email profileImage isOnline lastSeen")
    .populate("admin", "name email");

const createGroup = async (req, res, next) => {
  try {
    const { name, description = "", members } = req.body;

    if (!name || !name.trim()) {
      return next(new AppError("Group name is required", 400));
    }

    if (name.trim().length < 2) {
      return next(new AppError("Group name must be at least 2 characters", 400));
    }

    if (!Array.isArray(members)) {
      return next(new AppError("Members must be an array", 400));
    }

    const allMembers = [
      ...new Set([...members.map((id) => String(id)), String(req.user.id)])
    ];

    for (const memberId of allMembers) {
      if (!isValidObjectId(memberId)) {
        return next(new AppError("Invalid member ID", 400));
      }
    }

    const existingUsers = await User.find({
      _id: { $in: allMembers }
    }).select("_id");

    if (existingUsers.length !== allMembers.length) {
      return next(new AppError("One or more users do not exist", 400));
    }

    const created = await Group.create({
      name: name.trim(),
      description: String(description || "").trim(),
      members: allMembers,
      admin: req.user.id
    });

    const group = await populateGroup(Group.findById(created._id)).lean();

    const io = req.app.get("io");
    if (io) {
      allMembers.forEach((memberId) => {
        io.to(memberId).emit("groupCreated", group);
      });
    }

    res.status(201).json({
      message: "Group created successfully",
      group
    });
  } catch (error) {
    next(error);
  }
};

const getMyGroups = async (req, res, next) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const search = String(req.query.search || "").trim();

    const filter = { members: userId };
    if (search) {
      filter.name = new RegExp(escapeRegex(search), "i");
    }

    const groups = await populateGroup(Group.find(filter))
      .sort({ updatedAt: -1 })
      .lean();

    const groupIds = groups.map((g) => g._id);

    const stats =
      groupIds.length > 0
        ? await GroupMessage.aggregate([
            { $match: { group: { $in: groupIds } } },
            { $sort: { createdAt: -1 } },
            {
              $project: {
                group: 1,
                message: 1,
                attachment: 1,
                createdAt: 1,
                sender: 1,
                isUnread: {
                  $cond: [
                    {
                      $and: [
                        { $ne: ["$sender", userId] },
                        { $not: [{ $in: [userId, { $ifNull: ["$readBy", []] }] }] }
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
                _id: "$group",
                lastMessage: { $first: "$message" },
                lastAttachment: { $first: "$attachment" },
                lastMessageAt: { $first: "$createdAt" },
                unreadCount: { $sum: "$isUnread" }
              }
            }
          ])
        : [];

    const statsMap = new Map(stats.map((s) => [String(s._id), s]));

    const enrichedGroups = groups
      .map((group) => {
        const stat = statsMap.get(String(group._id));
        const preview = stat?.lastMessage
          ? stat.lastMessage
          : stat?.lastAttachment
            ? stat.lastAttachment.isImage
              ? "📷 Photo"
              : `📎 ${stat.lastAttachment.fileName}`
            : "";

        return {
          ...group,
          members: (group.members || []).map((m) =>
            typeof m === "object" && m._id
              ? { ...m, isOnline: isUserOnline(m._id) }
              : m
          ),
          lastMessage: preview,
          lastMessageAt: stat?.lastMessageAt || group.updatedAt,
          unreadCount: stat?.unreadCount || 0
        };
      })
      .sort((a, b) => new Date(b.lastMessageAt) - new Date(a.lastMessageAt));

    res.status(200).json({
      message: "Groups fetched successfully",
      groups: enrichedGroups
    });
  } catch (error) {
    next(error);
  }
};

const updateGroup = async (req, res, next) => {
  try {
    const { groupId } = req.params;
    const { name, description } = req.body;

    if (!isValidObjectId(groupId)) {
      return next(new AppError("Invalid group ID", 400));
    }

    const group = await Group.findById(groupId);
    if (!group) {
      return next(new AppError("Group not found", 404));
    }

    if (String(group.admin) !== String(req.user.id)) {
      return next(new AppError("Only group admin can update group details", 403));
    }

    if (name !== undefined) {
      if (!String(name).trim() || String(name).trim().length < 2) {
        return next(new AppError("Group name must be at least 2 characters", 400));
      }
      group.name = String(name).trim();
    }

    if (description !== undefined) {
      group.description = String(description).trim();
    }

    await group.save();
    const updatedGroup = await populateGroup(Group.findById(group._id)).lean();

    const io = req.app.get("io");
    if (io) {
      io.to(`group_${groupId}`).emit("groupUpdated", updatedGroup);
    }

    res.status(200).json({
      message: "Group updated successfully",
      group: updatedGroup
    });
  } catch (error) {
    next(error);
  }
};

const addMember = async (req, res, next) => {
  try {
    const { groupId } = req.params;
    const { userId } = req.body;

    if (!isValidObjectId(groupId)) {
      return next(new AppError("Invalid group ID", 400));
    }

    if (!isValidObjectId(userId)) {
      return next(new AppError("Invalid user ID", 400));
    }

    const group = await Group.findById(groupId);
    if (!group) {
      return next(new AppError("Group not found", 404));
    }

    if (String(group.admin) !== String(req.user.id)) {
      return next(new AppError("Only group admin can add members", 403));
    }

    const user = await User.findById(userId);
    if (!user) {
      return next(new AppError("User not found", 404));
    }

    if (group.members.some((id) => String(id) === String(userId))) {
      return next(new AppError("User is already a group member", 400));
    }

    group.members.push(userId);
    await group.save();

    const updatedGroup = await populateGroup(Group.findById(group._id)).lean();

    const io = req.app.get("io");
    if (io) {
      io.to(`group_${groupId}`).emit("groupUpdated", updatedGroup);
      io.to(String(userId)).emit("groupCreated", updatedGroup);
    }

    res.status(200).json({
      message: "Member added successfully",
      group: updatedGroup
    });
  } catch (error) {
    next(error);
  }
};

const removeMember = async (req, res, next) => {
  try {
    const { groupId, userId } = req.params;

    if (!isValidObjectId(groupId) || !isValidObjectId(userId)) {
      return next(new AppError("Invalid group or user ID", 400));
    }

    const group = await Group.findById(groupId);
    if (!group) {
      return next(new AppError("Group not found", 404));
    }

    const isAdmin = String(group.admin) === String(req.user.id);
    const isSelfLeave = String(userId) === String(req.user.id);

    if (!isAdmin && !isSelfLeave) {
      return next(new AppError("Only group admin can remove other members", 403));
    }

    if (String(userId) === String(group.admin)) {
      return next(new AppError("Group admin cannot be removed", 400));
    }

    const wasMember = group.members.some((id) => String(id) === String(userId));
    if (!wasMember) {
      return next(new AppError("User is not a member of this group", 404));
    }

    group.members = group.members.filter((id) => String(id) !== String(userId));
    await group.save();

    const updatedGroup = await populateGroup(Group.findById(group._id)).lean();

    const io = req.app.get("io");
    if (io) {
      io.to(`group_${groupId}`).emit("groupUpdated", updatedGroup);
      io.to(String(userId)).emit("groupRemoved", { groupId });
    }

    res.status(200).json({
      message: isSelfLeave ? "Left group successfully" : "Member removed successfully",
      group: updatedGroup
    });
  } catch (error) {
    next(error);
  }
};

const deleteGroup = async (req, res, next) => {
  try {
    const { groupId } = req.params;

    if (!isValidObjectId(groupId)) {
      return next(new AppError("Invalid group ID", 400));
    }

    const group = await Group.findById(groupId);
    if (!group) {
      return next(new AppError("Group not found", 404));
    }

    if (String(group.admin) !== String(req.user.id)) {
      return next(new AppError("Only group admin can delete this group", 403));
    }

    const memberIds = group.members.map((id) => String(id));

    await GroupMessage.deleteMany({ group: groupId });
    await Group.deleteOne({ _id: groupId });

    const io = req.app.get("io");
    if (io) {
      memberIds.forEach((memberId) => {
        io.to(memberId).emit("groupRemoved", { groupId });
      });
    }

    res.status(200).json({
      message: "Group deleted successfully",
      groupId
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createGroup,
  getMyGroups,
  updateGroup,
  addMember,
  removeMember,
  deleteGroup
};
