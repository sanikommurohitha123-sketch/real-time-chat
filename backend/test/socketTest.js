const { io } = require("socket.io-client");

const socket = io("http://localhost:5000");

const userId = "6b1822bec7277e86e2a364db";

socket.on("connect", () => {
    console.log("Connected:", socket.id);

    // Join Rohitha's personal room
    socket.emit("joinRoom", userId);
});

socket.on("receiveMessage", (data) => {
    console.log("Message received:", data);
});

socket.on("messageError", (error) => {
    console.log("Error:", error.message);
});