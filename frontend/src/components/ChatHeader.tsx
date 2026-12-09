import { ArrowLeft, Search, Settings, Users } from "lucide-react";
import type { Group, User } from "../types/chat";
import { formatLastSeen } from "../utils/formatters";
import { Avatar } from "./Avatar";

interface ChatHeaderProps {
  selectedUser: User | null;
  selectedGroup: Group | null;
  typingText: string;
  showChatSearch: boolean;
  onToggleChatSearch: () => void;
  onBackMobile: () => void;
  onOpenGroupSettings: () => void;
}

export function ChatHeader({
  selectedUser,
  selectedGroup,
  typingText,
  showChatSearch,
  onToggleChatSearch,
  onBackMobile,
  onOpenGroupSettings
}: ChatHeaderProps) {
  const title = selectedUser?.name || selectedGroup?.name || "";

  let subtitle = "";
  if (typingText) {
    subtitle = typingText;
  } else if (selectedUser) {
    subtitle = selectedUser.isOnline ? "Online" : formatLastSeen(selectedUser.lastSeen);
  } else if (selectedGroup) {
    const count = selectedGroup.members?.length || 0;
    subtitle = `${count} ${count === 1 ? "member" : "members"}`;
  }

  return (
    <header className="chat-header">
      <div className="chat-header-left">
        <button
          type="button"
          className="icon-btn mobile-back-btn"
          onClick={onBackMobile}
          title="Back to chats"
          aria-label="Back to chats"
        >
          <ArrowLeft size={20} />
        </button>

        <Avatar
          name={title}
          isOnline={selectedUser ? selectedUser.isOnline : undefined}
          isGroup={Boolean(selectedGroup)}
        />

        <div className="chat-header-info">
          <h3>{title}</h3>
          <span
            className={`chat-subtitle ${typingText ? "typing-active" : selectedUser?.isOnline ? "online-active" : ""}`}
          >
            {subtitle}
          </span>
        </div>
      </div>

      <div className="chat-header-actions">
        <button
          type="button"
          className={`icon-btn ${showChatSearch ? "active-icon-btn" : ""}`}
          onClick={onToggleChatSearch}
          title="Search in conversation"
          aria-label="Search in conversation"
        >
          <Search size={19} />
        </button>

        {selectedGroup && (
          <button
            type="button"
            className="header-action-btn"
            onClick={onOpenGroupSettings}
            title="Group info & members"
          >
            <Users size={16} />
            <span className="hide-on-xs">Manage</span>
            <Settings size={15} />
          </button>
        )}
      </div>
    </header>
  );
}
