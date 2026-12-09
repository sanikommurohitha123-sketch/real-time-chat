const express = require("express");
const fs = require("fs");
const multer = require("multer");
const path = require("path");
const authMiddleware = require("../middleware/authMiddleware");
const AppError = require("../utils/AppError");

const router = express.Router();

const uploadDir = path.join(__dirname, "../uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp"
]);

const ALLOWED_FILE_MIMES = new Set([
  "application/pdf",
  "text/plain",
  "text/csv",
  "text/markdown",
  "application/json",
  "application/zip",
  "application/x-zip-compressed",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation"
]);

const ALLOWED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
  ".pdf",
  ".txt",
  ".csv",
  ".md",
  ".json",
  ".zip",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx"
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : "";
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${safeExt}`;
    cb(null, uniqueName);
  }
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const isAllowedMime =
    ALLOWED_IMAGE_MIMES.has(file.mimetype) || ALLOWED_FILE_MIMES.has(file.mimetype);
  const isAllowedExt = ALLOWED_EXTENSIONS.has(ext);

  if (isAllowedMime && isAllowedExt) {
    cb(null, true);
  } else {
    cb(
      new AppError(
        "Unsupported file type. Allowed: images (JPG, PNG, GIF, WEBP) and documents (PDF, TXT, CSV, DOC/DOCX, XLS/XLSX, PPT/PPTX, ZIP, JSON).",
        400
      )
    );
  }
};

const maxUploadMb = Number(process.env.MAX_UPLOAD_SIZE_MB) || 10;

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: maxUploadMb * 1024 * 1024
  }
});

router.post("/", authMiddleware, upload.single("file"), (req, res, next) => {
  if (!req.file) {
    return next(new AppError("Please select a file to upload.", 400));
  }

  const isImage = ALLOWED_IMAGE_MIMES.has(req.file.mimetype);
  const fileUrl = `/uploads/${req.file.filename}`;

  res.status(200).json({
    message: "File uploaded successfully",
    imageUrl: fileUrl,
    file: {
      url: fileUrl,
      fileName: path.basename(req.file.originalname),
      fileType: req.file.mimetype,
      fileSize: req.file.size,
      isImage
    }
  });
});

module.exports = router;
