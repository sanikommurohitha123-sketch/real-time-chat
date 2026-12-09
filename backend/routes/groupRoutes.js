
const mongoose = require("mongoose");
const express = require("express");
const router = express.Router();

const Group = require("../models/Group");
const User = require("../models/User");
const authMiddleware = require("../middleware/authMiddleware");

// 1. Create a group
router.post("/create", authMiddleware, async (req, res) => {
    try {
        const { name, members } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({
                message: "Group name is required"
            });
        }

        if (!Array.isArray(members)) {
            return res.status(400).json({
                message: "Members must be an array"
            });
        }

        const allMembers = [
            ...new Set([
                ...members.map(id => id.toString()),
                req.user.id
            ])
        ];

        for (const memberId of allMembers) {
            if (!mongoose.Types.ObjectId.isValid(memberId)) {
                return res.status(400).json({
                    message: "Invalid member ID"
                });
            }
        }

        const existingUsers = await User.find({
            _id: { $in: allMembers }
        }).select("_id");

        if (existingUsers.length !== allMembers.length) {
            return res.status(400).json({
                message: "One or more users do not exist"
            });
        }

        const group = await Group.create({
            name: name.trim(),
            members: allMembers,
            admin: req.user.id
        });

        res.status(201).json({
            message: "Group created successfully",
            group
        });

    } catch (error) {
        res.status(500).json({
            message: "Error creating group",
            error: error.message
        });
    }
});


// 2. Get all groups of logged-in user
router.get("/", authMiddleware, async (req, res) => {
    try {
        const groups = await Group.find({
            members: req.user.id
        })
        .populate("members", "name email profileImage isOnline")
        .populate("admin", "name email")
        .sort({ createdAt: -1 });

        res.status(200).json({
            message: "Groups fetched successfully",
            groups
        });

    } catch (error) {
        res.status(500).json({
            message: "Error fetching groups",
            error: error.message
        });
    }
});


// 3. Add members to a group
router.put("/:groupId/members", authMiddleware, async (req, res) => {
    try {
        const { userId } = req.body;

        const group = await Group.findById(req.params.groupId);

        if (!group) {
            return res.status(404).json({
                message: "Group not found"
            });
        }

        if (group.admin.toString() !== req.user.id) {
            return res.status(403).json({
                message: "Only group admin can add members"
            });
        }

        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                message: "Invalid user ID"
            });
        }

        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        if (group.members.some(id => id.toString() === userId)) {
            return res.status(400).json({
                message: "User is already a group member"
            });
        }

        group.members.push(userId);
        await group.save();

        res.status(200).json({
            message: "Member added successfully",
            group
        });

    } catch (error) {
        res.status(500).json({
            message: "Error adding member",
            error: error.message
        });
    }
});


// 4. Remove members from a group
router.delete("/:groupId/members/:userId", authMiddleware, async (req, res) => {
    try {
        const { groupId, userId } = req.params;

        const group = await Group.findById(groupId);

        if (!group) {
            return res.status(404).json({
                message: "Group not found"
            });
        }

        if (group.admin.toString() !== req.user.id) {
            return res.status(403).json({
                message: "Only group admin can remove members"
            });
        }

        if (userId === group.admin.toString()) {
            return res.status(400).json({
                message: "Admin cannot be removed"
            });
        }

        group.members = group.members.filter(
            id => id.toString() !== userId
        );

        await group.save();

        res.status(200).json({
            message: "Member removed successfully",
            group
        });

    } catch (error) {
        res.status(500).json({
            message: "Error removing member",
            error: error.message
        });
    }
});

module.exports = router;
