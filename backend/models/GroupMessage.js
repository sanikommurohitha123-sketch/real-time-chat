const mongoose = require("mongoose");

const attachmentSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    fileName: { type: String, required: true },
    fileType: { type: String, required: true },
    fileSize: { type: Number, required: true },
    isImage: { type: Boolean, default: false }
  },
  { _id: false }
);

const replyToSchema = new mongoose.Schema(
  {
    messageId: { type: mongoose.Schema.Types.ObjectId, required: true },
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    senderName: { type: String, required: true, trim: true },
    message: { type: String, trim: true, default: "" },
    attachment: { type: attachmentSchema, default: null }
  },
  { _id: false }
);

const groupMessageSchema = new mongoose.Schema(
  {
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Group",
      required: true
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    message: {
      type: String,
      trim: true,
      default: "",
      maxlength: [5000, "Message cannot exceed 5000 characters"]
    },
    attachment: {
      type: attachmentSchema,
      default: null
    },
    replyTo: {
      type: replyToSchema,
      default: null
    },
    clientMessageId: {
      type: String,
      trim: true
    },
    deliveredTo: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }
    ],
    readBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }
    ]
  },
  {
    timestamps: true
  }
);

groupMessageSchema.pre("validate", function () {
  const hasText = Boolean(this.message && this.message.trim().length > 0);
  const hasAttachment = Boolean(this.attachment && this.attachment.url);

  if (!hasText && !hasAttachment) {
    this.invalidate("message", "Message text or attachment is required");
  }
});

// Compound indexes for group history and reconnection deduplication
groupMessageSchema.index({ group: 1, createdAt: 1 });
groupMessageSchema.index(
  { sender: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: "string" } }
  }
);

module.exports = mongoose.model("GroupMessage", groupMessageSchema);
