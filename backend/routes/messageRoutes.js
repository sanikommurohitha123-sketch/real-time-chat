const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const {
  getUsersWithConversations,
  getChatHistory,
  markConversationAsRead,
  searchConversations
} = require("../controllers/messageController");

const router = express.Router();

router.use(authMiddleware);

router.get("/users", getUsersWithConversations);
router.get("/search", searchConversations);
router.put("/:userId/read", markConversationAsRead);
router.get("/:userId", getChatHistory);

module.exports = router;
