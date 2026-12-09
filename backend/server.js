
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

// JWT authentication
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

// API routes
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/messages", require("./routes/messageRoutes"));
app.use("/api/groups", require("./routes/groupRoutes"));
app.use("/api/group-messages", require("./routes/groupMessageRoutes"));

app.get("/", (req, res) => {
    res.send("Chat application backend is running");
});

// Track connected users
const connectedUsers = new Map();

io.on("connection", (socket) => {

    console.log("User connected:", socket.id);

    // 1. Join personal room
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

    // 2. Typing
    socket.on("typing", ({ receiver }) => {
        if (!receiver) return;

        io.to(receiver).emit("userTyping", {
            sender: socket.userId
        });
    });

    // 3. Stop typing
    socket.on("stopTyping", ({ receiver }) => {
        if (!receiver) return;

        io.to(receiver).emit("userStoppedTyping", {
            sender: socket.userId
        });
    });

    // 4. Send private message
    socket.on("sendMessage", async (data) => {
        try {
            const sender = socket.userId;
            const { receiver, message } = data;

            if (!receiver || !message || !message.trim()) {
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

            console.log("Message sent:", newMessage._id);

        } catch (error) {
            console.log("Message error:", error.message);

            socket.emit("messageError", {
                message: "Unable to send message"
            });
        }
    });

    // 5. Join group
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

            console.log("Joined group:", groupId);

        } catch (error) {
            console.log("Join group error:", error.message);
        }
    });

    // 6. Send group message
    socket.on("sendGroupMessage", async (data) => {
        try {
            const { groupId, message } = data;
            const sender = socket.userId;

            if (!groupId || !message || !message.trim()) {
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
                    message: "Not a group member"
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
        }
    });

    // 7. Message delivered
    socket.on("messageDelivered", async (messageId) => {
        try {
            const message = await Message.findById(messageId);

            if (!message) return;

            if (socket.userId !== message.receiver.toString()) {
                return;
            }

            if (message.delivered) return;

            message.delivered = true;
            await message.save();

            io.to(message.sender.toString()).emit(
                "messageStatus",
                {
                    messageId: message._id.toString(),
                    delivered: true,
                    read: message.read
                }
            );

        } catch (error) {
            console.log("Delivery error:", error.message);
        }
    });

    // 8. Message read
    socket.on("messageRead", async (messageId) => {
        try {
            const message = await Message.findById(messageId);

            if (!message) return;

            if (socket.userId !== message.receiver.toString()) {
                return;
            }

            if (message.read) return;

            message.delivered = true;
            message.read = true;

            await message.save();

            io.to(message.sender.toString()).emit(
                "messageStatus",
                {
                    messageId: message._id.toString(),
                    delivered: true,
                    read: true
                }
            );

        } catch (error) {
            console.log("Read error:", error.message);
        }
    });

    // 9. Disconnect
    socket.on("disconnect", async () => {
        try {
            const userId = socket.userId;
            const userSockets = connectedUsers.get(userId);

            if (!userSockets) return;

            userSockets.delete(socket.id);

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

// MongoDB connection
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
.catch(error => {
    console.log("MongoDB error:", error.message);
});
