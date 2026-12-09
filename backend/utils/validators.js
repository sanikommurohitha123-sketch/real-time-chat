const mongoose = require("mongoose");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(String(id || ""));

const isValidEmail = (email) => EMAIL_REGEX.test(String(email || "").trim());

const sanitizeAttachment = (attachment) => {
  if (!attachment || typeof attachment !== "object") return null;

  const { url, fileName, fileType, fileSize, isImage } = attachment;
  if (
    typeof url !== "string" ||
    !url.startsWith("/uploads/") ||
    typeof fileName !== "string" ||
    !fileName.trim()
  ) {
    return null;
  }

  return {
    url: url.trim(),
    fileName: fileName.trim().slice(0, 255),
    fileType: typeof fileType === "string" ? fileType.trim() : "application/octet-stream",
    fileSize: Number.isFinite(Number(fileSize)) ? Number(fileSize) : 0,
    isImage: Boolean(isImage)
  };
};

module.exports = {
  isValidObjectId,
  isValidEmail,
  sanitizeAttachment
};
