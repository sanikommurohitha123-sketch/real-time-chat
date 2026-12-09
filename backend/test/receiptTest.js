
const { io } = require("socket.io-client");

// Paste your tokens here locally.
// Do not share these tokens with anyone.
const rohithaToken = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZiMTgyMmJlYzcyNzdlODZlMmEzNjRkYiIsImlhdCI6MTc5Njc5MDUxOSwiZXhwIjoxNzk2ODc2OTE5fQ.jTR3XdieKkfsMktCCQ5qGKx5ryM7ARlivjLYgitFlAI";
const testUserToken = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZiMTgzMWEwZTY0NmM3ODg4ZWY4YmI2YiIsImlhdCI6MTc5Njc4OTkzNCwiZXhwIjoxNzk2ODc2MzM0fQ.2chaPghtUJpzWvy23E97yA9GMXkjfG0XYmP0KgqBnqI";

const rohithaId = "6b1822bec7277e86e2a364db";
const testUserId = "6b1831a0e646c7888ef8bb6b";

const rohithaSocket = io("http://localhost:5000", {
    auth: {
        token: rohithaToken
    }
});

const testUserSocket = io("http://localhost:5000", {
    auth: {
        token: testUserToken
    }
});

let messageId;

rohithaSocket.on("connect", () => {
    console.log("Rohitha connected");
    rohithaSocket.emit("joinRoom");
});

testUserSocket.on("connect", () => {
    console.log("Test User connected");
    testUserSocket.emit("joinRoom");

    setTimeout(() => {
        console.log("Sending message...");

        rohithaSocket.emit("sendMessage", {
            receiver: testUserId,
            message: "Hello Test User! This is a receipt test."
        });
    }, 1000);
});

testUserSocket.on("receiveMessage", (data) => {
    console.log("Test User received message:", data.message);

    messageId = data._id;

    testUserSocket.emit("messageDelivered", messageId);
    console.log("Delivery notification sent");

    setTimeout(() => {
        testUserSocket.emit("messageRead", messageId);
        console.log("Read notification sent");
    }, 1000);
});

rohithaSocket.on("messageStatus", (data) => {
    console.log("Message status updated:", data);

    if (data.read === true) {
        console.log("Message has been READ!");

        rohithaSocket.disconnect();
        testUserSocket.disconnect();
    }
});

rohithaSocket.on("connect_error", (error) => {
    console.log("Rohitha connection error:", error.message);
});

testUserSocket.on("connect_error", (error) => {
    console.log("Test User connection error:", error.message);
});
