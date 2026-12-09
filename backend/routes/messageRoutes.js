
const express = require("express");
const mongoose = require("mongoose");

const Message = require("../models/Message");
const User = require("../models/User");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

// GET ALL REGISTERED USERS
router.get("/users", authMiddleware, async (req, res) => {
    try {
        const loggedInUserId = req.user.id;

        const users = await User.find({
            _id: { $ne: loggedInUserId }
        }).select("-password");

        res.status(200).json({
            message: "Users fetched successfully",
            users
        });

    } catch (error) {
        res.status(500).json({
            message: "Error fetching users",
            error: error.message
        });
    }
});


// GET CHAT HISTORY BETWEEN TWO USERS
router.get("/:userId", authMiddleware, async (req, res) => {
    try {
        const loggedInUserId = req.user.id;
        const otherUserId = req.params.userId;

        if (!mongoose.Types.ObjectId.isValid(otherUserId)) {
            return res.status(400).json({
                message: "Invalid user ID"
            });
        }

        const otherUser = await User.findById(otherUserId);

        if (!otherUser) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        const messages = await Message.find({
            $or: [
                {
                    sender: loggedInUserId,
                    receiver: otherUserId
                },
                {
                    sender: otherUserId,
                    receiver: loggedInUserId
                }
            ]
        }).sort({ createdAt: 1 });

        res.status(200).json({
            message: "Chat history fetched successfully",
            messages
        });

    } catch (error) {
        res.status(500).json({
            message: "Error fetching chat history",
            error: error.message
        });
    }
});

module.exports = router;
