const mongoose = require("mongoose");
const User = require("../models/User");

const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    throw new Error("MONGO_URI environment variable is not defined");
  }

  await mongoose.connect(mongoUri, {
    dbName: process.env.MONGO_DB_NAME || "chatapp"
  });

  // Reset stale online flags from any previous unclean server shutdown
  await User.updateMany({ isOnline: true }, { $set: { isOnline: false } });
  console.log("MongoDB connected successfully");
};

module.exports = connectDB;
