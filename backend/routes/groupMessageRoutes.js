const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const {
  getGroupMessages,
  markGroupMessagesRead
} = require("../controllers/groupMessageController");

const router = express.Router();

router.use(authMiddleware);

router.put("/:groupId/read", markGroupMessagesRead);
router.get("/:groupId", getGroupMessages);

module.exports = router;
