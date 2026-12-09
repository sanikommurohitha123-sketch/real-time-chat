const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { io } = require("socket.io-client");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const BASE_URL = process.env.TEST_API_URL || `http://localhost:${process.env.PORT || 5000}`;

const request = async (endpoint, options = {}) => {
  const res = await fetch(`${BASE_URL}${endpoint}`, options);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
};

const connectSocket = (token) =>
  new Promise((resolve, reject) => {
    const sock = io(BASE_URL, {
      auth: { token },
      transports: ["websocket"],
      reconnection: false
    });
    sock.on("connect", () => resolve(sock));
    sock.on("connect_error", reject);
  });

async function runTests() {
  console.log("Running Real-Time Chat Integration Tests against", BASE_URL);

  const unique = Date.now();
  const aliceCreds = {
    name: `Alice Test ${unique}`,
    email: `alice.${unique}@example.com`,
    password: "password123"
  };
  const bobCreds = {
    name: `Bob Test ${unique}`,
    email: `bob.${unique}@example.com`,
    password: "password123"
  };

  let aliceSocket;
  let bobSocket;
  let uploadedFilePath;
  let aliceId;
  let bobId;
  let groupId;

  try {
    // 1. Health Check
    const health = await request("/api/health");
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.data.status, "ok");
    console.log("✓ Health check passed");

    // 2. Auth Guard Check
    const unauth = await request("/api/messages/users");
    assert.strictEqual(unauth.status, 401);
    console.log("✓ Auth middleware blocks unauthenticated requests");

    // 3. Register Users
    const regAlice = await request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(aliceCreds)
    });
    assert.strictEqual(regAlice.status, 201);
    assert.ok(regAlice.data.token);
    const aliceToken = regAlice.data.token;
    aliceId = regAlice.data.user._id;

    const regBob = await request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bobCreds)
    });
    assert.strictEqual(regBob.status, 201);
    const bobToken = regBob.data.token;
    bobId = regBob.data.user._id;
    console.log("✓ User registration & JWT issuance passed");

    // 4. Login Verification
    const loginAlice = await request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: aliceCreds.email,
        password: aliceCreds.password
      })
    });
    assert.strictEqual(loginAlice.status, 200);
    assert.ok(loginAlice.data.token);
    console.log("✓ User login passed");

    // 4b. Forgot Password & Reset Password Flow
    const forgotRes = await request("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: bobCreds.email })
    });
    assert.strictEqual(forgotRes.status, 200);
    assert.ok(forgotRes.data.resetUrl);
    const resetToken = new URL(forgotRes.data.resetUrl).searchParams.get("token");
    assert.ok(resetToken);

    const newBobPass = "updatedPass123";
    const resetRes = await request("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: resetToken, password: newBobPass })
    });
    assert.strictEqual(resetRes.status, 200);

    // Reusing single-use token must fail
    const reuseRes = await request("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: resetToken, password: "anotherPass123" })
    });
    assert.strictEqual(reuseRes.status, 400);

    // Login with updated password succeeds
    const reloginBob = await request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: bobCreds.email, password: newBobPass })
    });
    assert.strictEqual(reloginBob.status, 200);
    console.log("✓ Forgot password & single-use reset flow passed");

    // 5. File Upload Check
    const formData = new FormData();
    formData.append(
      "file",
      new Blob(["Hello attachment test!"], { type: "text/plain" }),
      "test-note.txt"
    );
    const uploadRes = await fetch(`${BASE_URL}/api/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${aliceToken}` },
      body: formData
    });
    assert.strictEqual(uploadRes.status, 200);
    const uploadData = await uploadRes.json();
    assert.ok(uploadData.file?.url?.startsWith("/uploads/"));
    uploadedFilePath = path.join(__dirname, "..", uploadData.file.url);
    console.log("✓ Authenticated file upload passed");

    // 6. Connect Sockets & Join Rooms
    aliceSocket = await connectSocket(aliceToken);
    bobSocket = await connectSocket(bobToken);

    await new Promise((res) => aliceSocket.emit("joinRoom", res));
    await new Promise((res) => bobSocket.emit("joinRoom", res));
    console.log("✓ Socket.IO JWT connection & joinRoom passed");

    // Verify live online status via REST API while both sockets are connected
    const onlineCheck = await request("/api/messages/users", {
      headers: { Authorization: `Bearer ${aliceToken}` }
    });
    assert.strictEqual(onlineCheck.status, 200);
    const bobEntry = onlineCheck.data.users.find((u) => u._id === bobId);
    assert.strictEqual(bobEntry?.isOnline, true);
    console.log("✓ Live online status verified via API & Socket.IO");

    // 7. Typing Indicators
    const typingPromise = new Promise((resolve) => {
      bobSocket.once("userTyping", (data) => {
        assert.strictEqual(data.sender, aliceId);
        resolve();
      });
    });
    aliceSocket.emit("typing", { receiver: bobId });
    await typingPromise;
    aliceSocket.emit("stopTyping", { receiver: bobId });
    console.log("✓ Typing indicators passed");

    // 8. Private Messaging + Attachment + Reconnection Deduplication
    const clientMessageId = `dedup-test-${unique}`;
    const receivePromise = new Promise((resolve) => {
      bobSocket.once("receiveMessage", (msg) => {
        assert.strictEqual(msg.message, "Hi Bob with attachment");
        assert.strictEqual(msg.attachment.fileName, "test-note.txt");
        resolve(msg);
      });
    });

    const ack1 = await new Promise((resolve) => {
      aliceSocket.emit(
        "sendMessage",
        {
          receiver: bobId,
          message: "Hi Bob with attachment",
          attachment: uploadData.file,
          clientMessageId
        },
        resolve
      );
    });
    assert.strictEqual(ack1.ok, true);
    const receivedMsg = await receivePromise;

    // Simulate reconnect retry with identical clientMessageId
    const ack2 = await new Promise((resolve) => {
      aliceSocket.emit(
        "sendMessage",
        {
          receiver: bobId,
          message: "Hi Bob with attachment",
          attachment: uploadData.file,
          clientMessageId
        },
        resolve
      );
    });
    assert.strictEqual(ack2.ok, true);
    assert.strictEqual(ack2.deduplicated, true);
    assert.strictEqual(ack2.message._id, ack1.message._id);

    // Reply-to-message check (Bob replies to Alice's message)
    const replyAck = await new Promise((resolve) => {
      bobSocket.emit(
        "sendMessage",
        {
          receiver: aliceId,
          message: "Got your attachment!",
          replyToMessageId: receivedMsg._id,
          clientMessageId: `reply-${unique}`
        },
        resolve
      );
    });
    assert.strictEqual(replyAck.ok, true);
    assert.strictEqual(replyAck.message.replyTo?.messageId, receivedMsg._id);
    assert.strictEqual(replyAck.message.replyTo?.message, "Hi Bob with attachment");
    console.log("✓ Private message, reply-to-message & reconnection deduplication passed");

    // 9. Delivery & Read Receipts
    const readStatusPromise = new Promise((resolve) => {
      aliceSocket.on("messageStatus", (status) => {
        if (status.messageId === receivedMsg._id && status.read) {
          resolve();
        }
      });
    });
    bobSocket.emit("messageDelivered", receivedMsg._id);
    bobSocket.emit("messageRead", receivedMsg._id);
    await readStatusPromise;
    console.log("✓ Delivery and read receipts passed");

    // 10. Group Creation, Messaging, Deduplication & Member Removal
    const groupRes = await request("/api/groups/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${aliceToken}`
      },
      body: JSON.stringify({
        name: `Test Group ${unique}`,
        members: [bobId]
      })
    });
    assert.strictEqual(groupRes.status, 201);
    groupId = groupRes.data.group._id;

    await new Promise((res) => aliceSocket.emit("joinGroup", groupId, res));
    await new Promise((res) => bobSocket.emit("joinGroup", groupId, res));

    const grpReceivePromise = new Promise((resolve) => {
      bobSocket.once("receiveGroupMessage", (msg) => {
        assert.strictEqual(msg.message, "Hello Group");
        resolve(msg);
      });
    });

    const grpClientId = `grp-dedup-${unique}`;
    const grpAck1 = await new Promise((resolve) => {
      aliceSocket.emit(
        "sendGroupMessage",
        { groupId, message: "Hello Group", clientMessageId: grpClientId },
        resolve
      );
    });
    assert.strictEqual(grpAck1.ok, true);
    await grpReceivePromise;

    const grpAck2 = await new Promise((resolve) => {
      aliceSocket.emit(
        "sendGroupMessage",
        { groupId, message: "Hello Group", clientMessageId: grpClientId },
        resolve
      );
    });
    assert.strictEqual(grpAck2.deduplicated, true);

    const removeRes = await request(`/api/groups/${groupId}/members/${bobId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${aliceToken}` }
    });
    assert.strictEqual(removeRes.status, 200);

    // Non-admin cannot delete group
    const forbiddenDel = await request(`/api/groups/${groupId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${bobToken}` }
    });
    assert.strictEqual(forbiddenDel.status, 403);

    // Admin can delete group
    const deleteRes = await request(`/api/groups/${groupId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${aliceToken}` }
    });
    assert.strictEqual(deleteRes.status, 200);
    groupId = null;
    console.log("✓ Group chat, deduplication, member management & deletion passed");

    // 11. Search Users & Conversations
    const searchUsers = await request(
      `/api/messages/users?search=${encodeURIComponent(bobCreds.name)}`,
      { headers: { Authorization: `Bearer ${aliceToken}` } }
    );
    assert.strictEqual(searchUsers.status, 200);
    assert.strictEqual(searchUsers.data.users.length, 1);

    const searchAll = await request(
      `/api/messages/search?q=${encodeURIComponent("attachment")}`,
      { headers: { Authorization: `Bearer ${aliceToken}` } }
    );
    assert.strictEqual(searchAll.status, 200);
    assert.ok(searchAll.data.privateMessages.length >= 1);
    console.log("✓ User and conversation search passed");

    console.log("\nALL INTEGRATION TESTS PASSED!");
  } finally {
    aliceSocket?.disconnect();
    bobSocket?.disconnect();

    if (uploadedFilePath && fs.existsSync(uploadedFilePath)) {
      fs.unlinkSync(uploadedFilePath);
    }

    // Clean up test DB records if MONGO_URI is available
    if (process.env.MONGO_URI && aliceId && bobId) {
      try {
        await mongoose.connect(process.env.MONGO_URI, {
          dbName: process.env.MONGO_DB_NAME || "chatapp"
        });
        const User = require("../models/User");
        const Message = require("../models/Message");
        const Group = require("../models/Group");
        const GroupMessage = require("../models/GroupMessage");

        await Message.deleteMany({
          $or: [{ sender: aliceId }, { sender: bobId }]
        });
        if (groupId) {
          await GroupMessage.deleteMany({ group: groupId });
          await Group.deleteOne({ _id: groupId });
        }
        await User.deleteMany({ _id: { $in: [aliceId, bobId] } });
        await mongoose.disconnect();
      } catch (cleanupErr) {
        console.warn("Test cleanup warning:", cleanupErr.message);
      }
    }
  }
}

runTests().catch((err) => {
  console.error("Integration test failed:", err);
  process.exit(1);
});
