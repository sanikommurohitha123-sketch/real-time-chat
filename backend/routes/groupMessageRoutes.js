
const express = require("express");
const router = express.Router();

const mongoose = require("mongoose");
const Group = require("../models/Group");
const GroupMessage = require("../models/GroupMessage");
const authMiddleware = require("../middleware/authMiddleware");

// Get group chat history
router.get("/:groupId", authMiddleware, async (req, res) => {
    try {
        const { groupId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(groupId)) {
            return res.status(400).json({
                message: "Invalid group ID"
            });
        }

        const group = await Group.findById(groupId);

        if (!group) {
            return res.status(404).json({
                message: "Group not found"
            });
        }

        const isMember = group.members.some(
            id => id.toString() === req.user.id
        );

        if (!isMember) {
            return res.status(403).json({
                message: "You are not a member of this group"
            });
        }

        const messages = await GroupMessage.find({
            group: groupId
        })
        .populate("sender", "name email")
        .sort({ createdAt: 1 });

        res.status(200).json({
            message: "Group messages fetched successfully",
            messages
        });

    } catch (error) {
        res.status(500).json({
            message: "Error fetching group messages",
            error: error.message
        });
    }
});

module.exports = router;
