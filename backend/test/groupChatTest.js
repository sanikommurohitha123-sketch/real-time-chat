
const { io } = require("socket.io-client");
const ROHITHA_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZiMTgyMmJlYzcyNzdlODZlMmEzNjRkYiIsImlhdCI6MTc5Njc5MDEyNiwiZXhwIjoxNzk2ODc2NTI2fQ.Kq0CZo4misokPT1NuWyzmY_8ZUtXInW9RmB6IjVEW4Y";
const TEST_USER_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZiMTgzMWEwZTY0NmM3ODg4ZWY4YmI2YiIsImlhdCI6MTc5Njc4OTkzNCwiZXhwIjoxNzk2ODc2MzM0fQ.2chaPghtUJpzWvy23E97yA9GMXkjfG0XYmP0KgqBnqI";

const GROUP_ID = "6b18df986bed8e5ed3e8b682";

// Replace these with your latest valid JWT tokens

const rohitha = io("http://localhost:5000", {
    auth: {
        token: ROHITHA_TOKEN
    }
});

// Connect Test User
const testUser = io("http://localhost:5000", {
    auth: {
        token: TEST_USER_TOKEN
    }
});

// Rohitha connection
rohitha.on("connect", () => {
    console.log("Rohitha connected");

    rohitha.emit("joinGroup", GROUP_ID);
});

// Test User connection
testUser.on("connect", () => {
    console.log("Test User connected");

    testUser.emit("joinGroup", GROUP_ID);
});

// Listen for group messages
rohitha.on("receiveGroupMessage", (data) => {
    console.log("Rohitha received:", data.message);
});

testUser.on("receiveGroupMessage", (data) => {
    console.log("Test User received:", data.message);
});

// Listen for errors
rohitha.on("groupError", (error) => {
    console.log("Rohitha error:", error.message);
});

testUser.on("groupError", (error) => {
    console.log("Test User error:", error.message);
});

// Send a group message after both connections are ready
let connectedCount = 0;

function checkConnections() {
    connectedCount++;

    if (connectedCount === 2) {
        setTimeout(() => {
            console.log("Sending group message...");

            rohitha.emit("sendGroupMessage", {
                groupId: GROUP_ID,
                message: "Hello Friends Group! This is our first group message."
            });
        }, 1000);
    }
}

rohitha.on("connect", checkConnections);
testUser.on("connect", checkConnections);
rohitha.on("connect_error", (error) => {
    console.log("Rohitha connection error:", error.message);
});

testUser.on("connect_error", (error) => {
    console.log("Test User connection error:", error.message);
});

rohitha.on("disconnect", (reason) => {
    console.log("Rohitha disconnected:", reason);
});

testUser.on("disconnect", (reason) => {
    console.log("Test User disconnected:", reason);
});