
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const dotenv = require("dotenv");
const http = require("http");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");

dotenv.config();

const Message = require("./models/Message");
const GroupMessage = require("./models/GroupMessage");
const Group = require("./models/Group");
const User = require("./models/User");

const app = express();
const server = http.createServer(app);

app.use(cors());
app.use(express.json());

const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// JWT Authentication
io.use((socket, next) => {
    try {
        const token = socket.handshake.auth.token;

        if (!token) {
            return next(new Error("Token required"));
        }

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        socket.userId = decoded.id;
        next();

    } catch (error) {
        next(new Error("Invalid token"));
    }
});

// API Routes
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/messages", require("./routes/messageRoutes"));
app.use("/api/groups", require("./routes/groupRoutes"));
app.use("/api/group-messages", require("./routes/groupMessageRoutes"));

app.get("/", (req, res) => {
    res.send("Chat application backend is running");
});

// Connected users
const connectedUsers = new Map();

// =================================
// SOCKET CONNECTION
// =================================

io.on("connection", (socket) => {

    console.log("User connected:", socket.id);

    // 1. JOIN PERSONAL ROOM
    socket.on("joinRoom", async () => {
        try {
            const userId = socket.userId;

            socket.join(userId);

            let userSockets = connectedUsers.get(userId);

            if (!userSockets) {
                userSockets = new Set();
            }

            userSockets.add(socket.id);
            connectedUsers.set(userId, userSockets);

            await User.findByIdAndUpdate(userId, {
                isOnline: true
            });

            io.emit("userStatus", {
                userId,
                isOnline: true
            });

            console.log("User online:", userId);

        } catch (error) {
            console.log("Join room error:", error.message);
        }
    });

    // 2. TYPING
    socket.on("typing", (data) => {
        const { receiver } = data;

        if (!receiver) return;

        io.to(receiver).emit("userTyping", {
            sender: socket.userId
        });
    });

    // 3. STOP TYPING
    socket.on("stopTyping", (data) => {
        const { receiver } = data;

        if (!receiver) return;

        io.to(receiver).emit("userStoppedTyping", {
            sender: socket.userId
        });
    });

    // 4. SEND PRIVATE MESSAGE
    socket.on("sendMessage", async (data) => {
        try {
            const sender = socket.userId;
            const { receiver, message } = data;

            if (
                !receiver ||
                !message ||
                !message.trim()
            ) {
                socket.emit("messageError", {
                    message: "Receiver and message are required"
                });
                return;
            }

            const newMessage = await Message.create({
                sender,
                receiver,
                message: message.trim()
            });

            // Send to receiver
            io.to(receiver).emit(
                "receiveMessage",
                newMessage
            );

            // Send to sender's other devices
            io.to(sender).emit(
                "receiveMessage",
                newMessage
            );

            console.log("Private message sent:", newMessage._id);

        } catch (error) {
            console.log("Message error:", error.message);

            socket.emit("messageError", {
                message: "Unable to send message"
            });
        }
    });

    // 5. JOIN GROUP
    socket.on("joinGroup", async (groupId) => {
        try {
            const group = await Group.findById(groupId);

            if (!group) {
                socket.emit("groupError", {
                    message: "Group not found"
                });
                return;
            }

            const isMember = group.members.some(
                id => id.toString() === socket.userId
            );

            if (!isMember) {
                socket.emit("groupError", {
                    message: "You are not a group member"
                });
                return;
            }

            socket.join(`group_${groupId}`);

            console.log(
                "User joined group:",
                socket.userId,
                groupId
            );

        } catch (error) {
            console.log("Join group error:", error.message);
        }
    });

    // 6. SEND GROUP MESSAGE
    socket.on("sendGroupMessage", async (data) => {
        try {
            const { groupId, message } = data;
            const sender = socket.userId;

            if (!groupId || !message || !message.trim()) {
                socket.emit("groupError", {
                    message: "Group ID and message are required"
                });
                return;
            }

            const group = await Group.findById(groupId);

            if (!group) {
                socket.emit("groupError", {
                    message: "Group not found"
                });
                return;
            }

            const isMember = group.members.some(
                id => id.toString() === sender
            );

            if (!isMember) {
                socket.emit("groupError", {
                    message: "You are not a group member"
                });
                return;
            }

            const newMessage = await GroupMessage.create({
                group: groupId,
                sender,
                message: message.trim()
            });

            const populatedMessage = await GroupMessage.findById(
                newMessage._id
            ).populate("sender", "name email");

            io.to(`group_${groupId}`).emit(
                "receiveGroupMessage",
                populatedMessage
            );

            console.log("Group message sent:", groupId);

        } catch (error) {
            console.log("Group message error:", error.message);

            socket.emit("groupError", {
                message: "Unable to send group message"
            });
        }
    });

    // 7. MESSAGE DELIVERED
    socket.on("messageDelivered", async (messageId) => {
        try {
            const message = await Message.findById(messageId);

            if (!message) return;

            if (
                socket.userId !== message.receiver.toString()
            ) {
                return;
            }

            message.delivered = true;
            await message.save();

            io.to(message.sender.toString()).emit(
                "messageStatus",
                {
                    messageId: message._id,
                    delivered: true,
                    read: message.read
                }
            );

            console.log("Message delivered:", messageId);

        } catch (error) {
            console.log("Delivery error:", error.message);
        }
    });

    // 8. MESSAGE READ
    socket.on("messageRead", async (messageId) => {
        try {
            const message = await Message.findById(messageId);

            if (!message) return;

            if (
                socket.userId !== message.receiver.toString()
            ) {
                return;
            }

            message.delivered = true;
            message.read = true;

            await message.save();

            io.to(message.sender.toString()).emit(
                "messageStatus",
                {
                    messageId: message._id,
                    delivered: true,
                    read: true
                }
            );

            console.log("Message read:", messageId);

        } catch (error) {
            console.log("Read error:", error.message);
        }
    });

    // 9. DISCONNECT
    socket.on("disconnect", async () => {
        console.log("User disconnected:", socket.id);

        try {
            const userId = socket.userId;
            const userSockets = connectedUsers.get(userId);

            if (!userSockets) return;

            userSockets.delete(socket.id);

            // Other devices may still be connected
            if (userSockets.size === 0) {
                connectedUsers.delete(userId);

                await User.findByIdAndUpdate(userId, {
                    isOnline: false
                });

                io.emit("userStatus", {
                    userId,
                    isOnline: false
                });

                console.log("User offline:", userId);
            }

        } catch (error) {
            console.log("Disconnect error:", error.message);
        }
    });

});

// =================================
// MONGODB CONNECTION
// =================================

mongoose.connect(process.env.MONGO_URI, {
    dbName: "chatapp"
})
.then(() => {
    console.log("MongoDB connected successfully");

    const PORT = process.env.PORT || 5000;

    server.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
})
.catch((error) => {
    console.error(
        "MongoDB connection error:",
        error.message
    );
});
