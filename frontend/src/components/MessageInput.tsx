import { useEffect, useRef, useState } from "react";
import { FileText, Paperclip, Send, X } from "lucide-react";
import type { Attachment } from "../types/chat";
import { getAssetUrl } from "../services/api";
import { formatFileSize } from "../utils/formatters";

interface MessageInputProps {
  disabled: boolean;
  uploading: boolean;
  pendingAttachment: Attachment | null;
  onSelectFile: (file: File) => void;
  onFileError?: (message: string) => void;
  onClearAttachment: () => void;
  onSendMessage: (text: string) => void;
  onTypingChange: (isTyping: boolean) => void;
}

export function MessageInput({
  disabled,
  uploading,
  pendingAttachment,
  onSelectFile,
  onFileError,
  onClearAttachment,
  onSendMessage,
  onTypingChange
}: MessageInputProps) {
  const [text, setText] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const isTypingRef = useRef(false);
  const lastTypingEmitRef = useRef(0);

  const stopTypingSignal = () => {
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (isTypingRef.current) {
      isTypingRef.current = false;
      lastTypingEmitRef.current = 0;
      onTypingChange(false);
    }
  };

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
      }
    };
  }, []);

  const handleTextChange = (value: string) => {
    setText(value);

    if (value.trim().length > 0) {
      const now = Date.now();
      if (!isTypingRef.current || now - lastTypingEmitRef.current > 1500) {
        isTypingRef.current = true;
        lastTypingEmitRef.current = now;
        onTypingChange(true);
      }

      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
      }

      typingTimeoutRef.current = window.setTimeout(() => {
        isTypingRef.current = false;
        lastTypingEmitRef.current = 0;
        onTypingChange(false);
      }, 3000);
    } else {
      stopTypingSignal();
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (disabled || uploading) return;

    const trimmed = text.trim();
    if (!trimmed && !pendingAttachment) return;

    stopTypingSignal();
    onSendMessage(trimmed);
    setText("");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const maxBytes = 10 * 1024 * 1024;
      if (file.size > maxBytes) {
        onFileError?.("File exceeds the 10MB upload limit.");
      } else {
        onSelectFile(file);
      }
    }
    e.target.value = "";
  };

  const canSend = !disabled && !uploading && (text.trim().length > 0 || Boolean(pendingAttachment));

  return (
    <div className="message-input-wrapper">
      {pendingAttachment && (
        <div className="attachment-preview-bar">
          {pendingAttachment.isImage ? (
            <img
              src={getAssetUrl(pendingAttachment.url)}
              alt={pendingAttachment.fileName}
              className="attachment-thumb"
            />
          ) : (
            <div className="attachment-file-badge">
              <FileText size={18} />
            </div>
          )}

          <div className="attachment-preview-info">
            <span className="attachment-preview-name">{pendingAttachment.fileName}</span>
            <span className="attachment-preview-size">
              {formatFileSize(pendingAttachment.fileSize)}
            </span>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={onClearAttachment}
            title="Remove attachment"
            aria-label="Remove attachment"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <form className="message-input-bar" onSubmit={handleSubmit}>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden-file-input"
          accept="image/*,.pdf,.txt,.csv,.md,.json,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
          onChange={handleFileChange}
        />

        <button
          type="button"
          className="icon-btn attach-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || uploading}
          title="Attach image or file"
          aria-label="Attach image or file"
        >
          <Paperclip size={20} />
        </button>

        <input
          type="text"
          className="message-text-input"
          placeholder={
            uploading
              ? "Uploading attachment..."
              : disabled
                ? "Reconnecting to server..."
                : "Type a message..."
          }
          value={text}
          onChange={(e) => handleTextChange(e.target.value)}
          disabled={disabled}
        />

        <button
          type="submit"
          className="send-btn"
          disabled={!canSend}
          title="Send message"
          aria-label="Send message"
        >
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}
