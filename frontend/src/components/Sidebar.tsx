import { LogOut, MessageSquarePlus, Search, Users, X } from "lucide-react";
import type { Group, SearchResults, User } from "../types/chat";
import { formatSidebarTime, getId } from "../utils/formatters";
import { Avatar } from "./Avatar";

interface SidebarProps {
  currentUser: User | null;
  users: User[];
  groups: Group[];
  selectedUserId: string | null;
  selectedGroupId: string | null;
  searchQuery: string;
  searchResults: SearchResults | null;
  loadingUsers: boolean;
  loadingGroups: boolean;
  isConnected: boolean;
  typingUsers: Record<string, boolean>;
  onSearchChange: (value: string) => void;
  onSelectUser: (user: User, jumpToMessageId?: string) => void;
  onSelectGroup: (group: Group, jumpToMessageId?: string) => void;
  onOpenCreateGroup: () => void;
  onLogout: () => void;
}

export function Sidebar({
  currentUser,
  users,
  groups,
  selectedUserId,
  selectedGroupId,
  searchQuery,
  searchResults,
  loadingUsers,
  loadingGroups,
  isConnected,
  typingUsers,
  onSearchChange,
  onSelectUser,
  onSelectGroup,
  onOpenCreateGroup,
  onLogout
}: SidebarProps) {
  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredGroups = groups.filter((g) => {
    if (!normalizedSearch) return true;
    return (
      g.name.toLowerCase().includes(normalizedSearch) ||
      (g.lastMessage || "").toLowerCase().includes(normalizedSearch)
    );
  });

  const filteredUsers = users.filter((u) => {
    if (!normalizedSearch) return true;
    return (
      u.name.toLowerCase().includes(normalizedSearch) ||
      u.email.toLowerCase().includes(normalizedSearch) ||
      (u.lastMessage || "").toLowerCase().includes(normalizedSearch)
    );
  });

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="brand-user">
          <Avatar name={currentUser?.name} isOnline={isConnected} size="md" />
          <div className="brand-user-info">
            <h2 className="sidebar-user-name">{currentUser?.name}</h2>
          </div>
        </div>

        <div className="sidebar-header-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenCreateGroup}
            title="New group chat"
            aria-label="New group chat"
          >
            <MessageSquarePlus size={20} />
          </button>
          <button
            type="button"
            className="icon-btn danger"
            onClick={onLogout}
            title="Logout"
            aria-label="Logout"
          >
            <LogOut size={19} />
          </button>
        </div>
      </div>

      <div className="sidebar-search">
        <Search size={16} className="search-icon" />
        <input
          type="text"
          placeholder="Search users or conversations..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        {searchQuery && (
          <button
            type="button"
            className="icon-btn clear-search"
            onClick={() => onSearchChange("")}
            aria-label="Clear search"
          >
            <X size={15} />
          </button>
        )}
      </div>

      <div className="sidebar-scroll">
        <div className="sidebar-section-header">
          <span>
            <Users size={14} /> Groups ({filteredGroups.length})
          </span>
          <button type="button" className="text-link-btn" onClick={onOpenCreateGroup}>
            + New
          </button>
        </div>

        {loadingGroups && <p className="sidebar-empty">Loading groups...</p>}

        {!loadingGroups && filteredGroups.length === 0 && (
          <p className="sidebar-empty">
            {normalizedSearch ? "No matching groups." : "No groups yet."}
          </p>
        )}

        {filteredGroups.map((group) => {
          const isSelected = selectedGroupId === group._id;
          return (
            <button
              type="button"
              key={group._id}
              className={`conversation-item ${isSelected ? "selected" : ""}`}
              onClick={() => onSelectGroup(group)}
            >
              <Avatar name={group.name} isGroup />
              <div className="conversation-main">
                <div className="conversation-top">
                  <strong className="conversation-title">{group.name}</strong>
                  {group.lastMessageAt && (
                    <span className="conversation-time">
                      {formatSidebarTime(group.lastMessageAt)}
                    </span>
                  )}
                </div>
                <div className="conversation-bottom">
                  <span className="conversation-preview">
                    {group.lastMessage || `${group.members?.length || 0} members`}
                  </span>
                  {(group.unreadCount || 0) > 0 && (
                    <span className="unread-badge">{group.unreadCount}</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}

        <div className="sidebar-section-header">
          <span>Direct Messages ({filteredUsers.length})</span>
        </div>

        {loadingUsers && <p className="sidebar-empty">Loading contacts...</p>}

        {!loadingUsers && filteredUsers.length === 0 && (
          <p className="sidebar-empty">
            {normalizedSearch ? "No matching users." : "No other users registered yet."}
          </p>
        )}

        {filteredUsers.map((user) => {
          const isSelected = selectedUserId === user._id;
          const isUserTyping = Boolean(typingUsers[user._id]);

          return (
            <button
              type="button"
              key={user._id}
              className={`conversation-item ${isSelected ? "selected" : ""}`}
              onClick={() => onSelectUser(user)}
            >
              <Avatar name={user.name} isOnline={user.isOnline} />
              <div className="conversation-main">
                <div className="conversation-top">
                  <strong className="conversation-title">{user.name}</strong>
                  {user.lastMessageAt && (
                    <span className="conversation-time">
                      {formatSidebarTime(user.lastMessageAt)}
                    </span>
                  )}
                </div>
                <div className="conversation-bottom">
                  <span className={`conversation-preview ${isUserTyping ? "typing-preview" : ""}`}>
                    {isUserTyping
                      ? "typing..."
                      : user.lastMessage || (user.isOnline ? "Online" : "Tap to start chatting")}
                  </span>
                  {(user.unreadCount || 0) > 0 && (
                    <span className="unread-badge">{user.unreadCount}</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}

        {normalizedSearch.length >= 1 &&
          searchResults &&
          (searchResults.privateMessages.length > 0 ||
            searchResults.groupMessages.length > 0) && (
            <>
              <div className="sidebar-section-header">
                <span>
                  Messages (
                  {searchResults.privateMessages.length +
                    searchResults.groupMessages.length}
                  )
                </span>
              </div>

              {searchResults.privateMessages.map((msg) => {
                const senderId = getId(msg.sender);
                const receiverId = getId(msg.receiver);
                const currentId = getId(currentUser);
                const partnerId = senderId === currentId ? receiverId : senderId;
                const partner = users.find((u) => u._id === partnerId);
                if (!partner) return null;

                const preview = msg.message?.trim()
                  ? msg.message
                  : msg.attachment
                    ? `📎 ${msg.attachment.fileName}`
                    : "";

                return (
                  <button
                    type="button"
                    key={msg._id}
                    className="conversation-item"
                    onClick={() => onSelectUser(partner, msg._id)}
                  >
                    <Avatar name={partner.name} isOnline={partner.isOnline} size="sm" />
                    <div className="conversation-main">
                      <div className="conversation-top">
                        <strong className="conversation-title">{partner.name}</strong>
                        <span className="conversation-time">
                          {formatSidebarTime(msg.createdAt)}
                        </span>
                      </div>
                      <div className="conversation-bottom">
                        <span className="conversation-preview">{preview}</span>
                      </div>
                    </div>
                  </button>
                );
              })}

              {searchResults.groupMessages.map((msg) => {
                const grpId = getId(msg.group);
                const group = groups.find((g) => g._id === grpId);
                if (!group) return null;

                const preview = msg.message?.trim()
                  ? msg.message
                  : msg.attachment
                    ? `📎 ${msg.attachment.fileName}`
                    : "";

                return (
                  <button
                    type="button"
                    key={msg._id}
                    className="conversation-item"
                    onClick={() => onSelectGroup(group, msg._id)}
                  >
                    <Avatar name={group.name} isGroup size="sm" />
                    <div className="conversation-main">
                      <div className="conversation-top">
                        <strong className="conversation-title">{group.name}</strong>
                        <span className="conversation-time">
                          {formatSidebarTime(msg.createdAt)}
                        </span>
                      </div>
                      <div className="conversation-bottom">
                        <span className="conversation-preview">
                          {msg.sender?.name}: {preview}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </>
          )}
      </div>
    </aside>
  );
}
