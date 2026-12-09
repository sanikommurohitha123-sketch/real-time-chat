import { useRef, useState } from "react";
import { Check, CheckCheck, Clock, Download, FileText, Reply } from "lucide-react";
import type { GroupMessage, PrivateMessage } from "../types/chat";
import { getAssetUrl } from "../services/api";
import { formatFileSize, formatMessageTime, getId } from "../utils/formatters";

interface MessageBubbleProps {
  message: PrivateMessage | GroupMessage;
  currentUserId: string;
  isOwnMessage: boolean;
  isGroupChat: boolean;
  isHighlighted?: boolean;
  onImageClick: (url: string, fileName: string) => void;
  onReply: (message: PrivateMessage | GroupMessage) => void;
  onJumpToMessage?: (messageId: string) => void;
}

const SWIPE_THRESHOLD = 44;
const MAX_DRAG_OFFSET = 64;

export function MessageBubble({
  message,
  currentUserId,
  isOwnMessage,
  isGroupChat,
  isHighlighted,
  onImageClick,
  onReply,
  onJumpToMessage
}: MessageBubbleProps) {
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  const senderName =
    typeof message.sender === "object" && message.sender?.name
      ? message.sender.name
      : "Member";

  const attachment = message.attachment;
  const assetUrl = attachment?.url ? getAssetUrl(attachment.url) : "";
  const replyTo = message.replyTo;

  const replyAuthorLabel = replyTo
    ? getId(replyTo.senderId) === currentUserId
      ? "You"
      : replyTo.senderName
    : "";

  const replyPreviewText = replyTo
    ? replyTo.message?.trim()
      ? replyTo.message
      : replyTo.attachment
        ? replyTo.attachment.isImage
          ? "📷 Photo"
          : `📎 ${replyTo.attachment.fileName}`
        : "Message"
    : "";

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if ((e.target as HTMLElement).closest("a, button")) return;

    dragStartRef.current = { x: e.clientX, y: e.clientY, active: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (!start.active) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        dragStartRef.current = null;
        return;
      }
      if (Math.abs(dx) < 8) return;
      start.active = true;
      setIsDragging(true);
      suppressClickRef.current = true;
    }

    // Incoming bubbles drag right; own bubbles can drag left or right
    const clamped = isOwnMessage
      ? Math.max(-MAX_DRAG_OFFSET, Math.min(MAX_DRAG_OFFSET, dx))
      : Math.max(0, Math.min(MAX_DRAG_OFFSET, dx));

    setDragOffset(clamped);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (start.active && Math.abs(dragOffset) >= SWIPE_THRESHOLD) {
      onReply(message);
    }

    dragStartRef.current = null;
    setIsDragging(false);
    setDragOffset(0);

    if (suppressClickRef.current) {
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 50);
    }
  };

  const renderPrivateStatus = () => {
    if (isGroupChat || !isOwnMessage) return null;
    const privMsg = message as PrivateMessage;

    if (privMsg.pending) {
      return (
        <span className="receipt-icon pending" title="Sending...">
          <Clock size={13} />
        </span>
      );
    }

    if (privMsg.read) {
      return (
        <span className="receipt-icon read" title="Read">
          <CheckCheck size={14} />
        </span>
      );
    }

    if (privMsg.delivered) {
      return (
        <span className="receipt-icon delivered" title="Delivered">
          <CheckCheck size={14} />
        </span>
      );
    }

    return (
      <span className="receipt-icon sent" title="Sent">
        <Check size={14} />
      </span>
    );
  };

  const renderGroupReceipt = () => {
    if (!isGroupChat || !isOwnMessage) return null;
    const grpMsg = message as GroupMessage;
    const currentSenderId = getId(grpMsg.sender);
    const readCount = (grpMsg.readBy || []).filter((id) => String(id) !== currentSenderId).length;

    if (grpMsg.pending) {
      return (
        <span className="receipt-icon pending" title="Sending...">
          <Clock size={13} />
        </span>
      );
    }

    if (readCount > 0) {
      return (
        <span
          className="receipt-icon read"
          title={`Read by ${readCount} ${readCount === 1 ? "member" : "members"}`}
        >
          <CheckCheck size={14} />
        </span>
      );
    }

    return (
      <span className="receipt-icon sent" title="Delivered to group">
        <Check size={14} />
      </span>
    );
  };

  const dragProgress = Math.min(1, Math.abs(dragOffset) / SWIPE_THRESHOLD);

  return (
    <div
      data-message-id={message._id}
      className={`message-row ${isOwnMessage ? "own" : "incoming"} ${isHighlighted ? "highlighted" : ""}`}
    >
      {dragOffset !== 0 && (
        <div
          className={`swipe-reply-indicator ${dragOffset < 0 ? "right" : "left"} ${dragProgress >= 1 ? "ready" : ""}`}
          style={{ opacity: dragProgress }}
          aria-hidden="true"
        >
          <Reply size={16} />
        </div>
      )}

      {isOwnMessage && (
        <button
          type="button"
          className="bubble-reply-btn"
          onClick={() => onReply(message)}
          title="Reply (or drag message)"
          aria-label="Reply to message"
        >
          <Reply size={15} />
        </button>
      )}

      <div
        className={`message-bubble ${isOwnMessage ? "own-message" : "received-message"} ${isDragging ? "dragging" : ""}`}
        style={{
          transform: dragOffset !== 0 ? `translateX(${dragOffset}px)` : undefined
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        {isGroupChat && !isOwnMessage && (
          <div className="message-sender-name">{senderName}</div>
        )}

        {replyTo && (
          <button
            type="button"
            className="quoted-reply-box"
            onClick={() => onJumpToMessage?.(replyTo.messageId)}
            title="Jump to replied message"
          >
            <span className="quoted-reply-author">{replyAuthorLabel}</span>
            <span className="quoted-reply-text">{replyPreviewText}</span>
          </button>
        )}

        {attachment && attachment.isImage && (
          <button
            type="button"
            className="message-image-wrap"
            onClick={() => {
              if (!suppressClickRef.current) {
                onImageClick(assetUrl, attachment.fileName);
              }
            }}
            title="Click to enlarge"
          >
            <img
              src={assetUrl}
              alt={attachment.fileName}
              className="message-image"
              loading="lazy"
            />
          </button>
        )}

        {attachment && !attachment.isImage && (
          <a
            href={assetUrl}
            download={attachment.fileName}
            target="_blank"
            rel="noreferrer"
            className="message-file-card"
          >
            <div className="file-card-icon">
              <FileText size={20} />
            </div>
            <div className="file-card-meta">
              <span className="file-card-name">{attachment.fileName}</span>
              <span className="file-card-size">{formatFileSize(attachment.fileSize)}</span>
            </div>
            <Download size={16} className="file-card-download" />
          </a>
        )}

        {message.message && <div className="message-text">{message.message}</div>}

        <div className="message-meta">
          <span className="message-time">{formatMessageTime(message.createdAt)}</span>
          {renderPrivateStatus()}
          {renderGroupReceipt()}
        </div>
      </div>

      {!isOwnMessage && (
        <button
          type="button"
          className="bubble-reply-btn"
          onClick={() => onReply(message)}
          title="Reply (or drag message)"
          aria-label="Reply to message"
        >
          <Reply size={15} />
        </button>
      )}
    </div>
  );
}
