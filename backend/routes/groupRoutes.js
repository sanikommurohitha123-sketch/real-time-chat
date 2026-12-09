const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const {
  createGroup,
  getMyGroups,
  updateGroup,
  addMember,
  removeMember,
  deleteGroup
} = require("../controllers/groupController");

const router = express.Router();

router.use(authMiddleware);

router.post("/create", createGroup);
router.get("/", getMyGroups);
router.put("/:groupId", updateGroup);
router.delete("/:groupId", deleteGroup);
router.put("/:groupId/members", addMember);
router.delete("/:groupId/members/:userId", removeMember);

module.exports = router;
