const mongoose = require("mongoose");

const groupSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Group name is required"],
      trim: true,
      minlength: [2, "Group name must be at least 2 characters"],
      maxlength: [80, "Group name cannot exceed 80 characters"]
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: [250, "Description cannot exceed 250 characters"]
    },
    members: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
      }
    ],
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    }
  },
  {
    timestamps: true
  }
);

groupSchema.index({ members: 1, updatedAt: -1 });
groupSchema.index({ admin: 1 });
groupSchema.index({ name: 1 });

module.exports = mongoose.model("Group", groupSchema);
