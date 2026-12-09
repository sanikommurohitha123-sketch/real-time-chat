import { Check, CheckCheck, Clock, Download, FileText } from "lucide-react";
import type { GroupMessage, PrivateMessage } from "../types/chat";
import { getAssetUrl } from "../services/api";
import { formatFileSize, formatMessageTime, getId } from "../utils/formatters";

interface MessageBubbleProps {
  message: PrivateMessage | GroupMessage;
  isOwnMessage: boolean;
  isGroupChat: boolean;
  onImageClick: (url: string, fileName: string) => void;
}

export function MessageBubble({
  message,
  isOwnMessage,
  isGroupChat,
  onImageClick
}: MessageBubbleProps) {
  const senderName =
    typeof message.sender === "object" && message.sender?.name
      ? message.sender.name
      : "Member";

  const attachment = message.attachment;
  const assetUrl = attachment?.url ? getAssetUrl(attachment.url) : "";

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

  return (
    <div className={`message-row ${isOwnMessage ? "own" : "incoming"}`}>
      <div className={`message-bubble ${isOwnMessage ? "own-message" : "received-message"}`}>
        {isGroupChat && !isOwnMessage && (
          <div className="message-sender-name">{senderName}</div>
        )}

        {attachment && attachment.isImage && (
          <button
            type="button"
            className="message-image-wrap"
            onClick={() => onImageClick(assetUrl, attachment.fileName)}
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
    </div>
  );
}
