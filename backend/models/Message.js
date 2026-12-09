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

const messageSchema = new mongoose.Schema(
  {
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    receiver: {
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
    delivered: {
      type: Boolean,
      default: false
    },
    deliveredAt: {
      type: Date,
      default: null
    },
    read: {
      type: Boolean,
      default: false
    },
    readAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

messageSchema.pre("validate", function () {
  const hasText = Boolean(this.message && this.message.trim().length > 0);
  const hasAttachment = Boolean(this.attachment && this.attachment.url);

  if (!hasText && !hasAttachment) {
    this.invalidate("message", "Message text or attachment is required");
  }
});

// Compound indexes for conversation history, unread/undelivered queries, and reconnection deduplication
messageSchema.index({ sender: 1, receiver: 1, createdAt: 1 });
messageSchema.index({ receiver: 1, sender: 1, createdAt: 1 });
messageSchema.index({ receiver: 1, read: 1 });
messageSchema.index({ receiver: 1, delivered: 1 });
messageSchema.index(
  { sender: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: "string" } }
  }
);

module.exports = mongoose.model("Message", messageSchema);
