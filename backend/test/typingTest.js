
const { io } = require("socket.io-client");

const senderSocket = io("http://localhost:5000");
const receiverSocket = io("http://localhost:5000");

const rohithaId = "6b1822bec7277e86e2a364db";
const testUserId = "6b1831a0e646c7888ef8bb6b";

let senderConnected = false;
let receiverConnected = false;
let testStarted = false;

// Listen for typing
receiverSocket.on("userTyping", (data) => {
    console.log("Typing notification received:", data);
});

// Listen for stop typing
receiverSocket.on("userStoppedTyping", (data) => {
    console.log("Stopped typing notification received:", data);

    senderSocket.disconnect();
    receiverSocket.disconnect();
});

// Sender connection
senderSocket.on("connect", () => {
    console.log("Rohitha connected");

    senderSocket.emit("joinRoom", rohithaId);

    senderConnected = true;
    startTest();
});

// Receiver connection
receiverSocket.on("connect", () => {
    console.log("Test User connected");

    receiverSocket.emit("joinRoom", testUserId);

    receiverConnected = true;
    startTest();
});

// Start test
function startTest() {
    if (senderConnected && receiverConnected && !testStarted) {

        testStarted = true;

        // Wait for both users to join their rooms
        setTimeout(() => {

            console.log("Rohitha started typing");

            senderSocket.emit("typing", {
                sender: rohithaId,
                receiver: testUserId
            });

            // Stop typing after 3 seconds
            setTimeout(() => {
                console.log("Rohitha stopped typing");

                senderSocket.emit("stopTyping", {
                    sender: rohithaId,
                    receiver: testUserId
                });

            }, 3000);

        }, 1000);
    }
}
