import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, ChevronUp, MessageSquare, Search, WifiOff, X } from "lucide-react";
import { ChatHeader } from "../components/ChatHeader";
import { CreateGroupModal } from "../components/CreateGroupModal";
import { GroupSettingsModal } from "../components/GroupSettingsModal";
import { ImageLightbox } from "../components/ImageLightbox";
import { MessageBubble } from "../components/MessageBubble";
import { MessageInput } from "../components/MessageInput";
import { Sidebar } from "../components/Sidebar";
import api from "../services/api";
import socket from "../services/socket";
import type {
  Attachment,
  Group,
  GroupMessage,
  PrivateMessage,
  ReplyPreview,
  SearchResults,
  User
} from "../types/chat";
import {
  clearAuthSession,
  getAuthToken,
  getAuthUser
} from "../utils/authStorage";
import {
  createClientMessageId,
  formatDateSeparator,
  getId
} from "../utils/formatters";
import "./Dashboard.css";

type AnyMessage = PrivateMessage | GroupMessage;

const mergeUniqueMessages = <T extends AnyMessage>(
  existing: T[],
  incoming: T[]
): T[] => {
  const result = [...existing];
  for (const item of incoming) {
    const idx = result.findIndex(
      (m) =>
        m._id === item._id ||
        (Boolean(item.clientMessageId) &&
          m.clientMessageId === item.clientMessageId)
    );
    if (idx >= 0) {
      result[idx] = { ...result[idx], ...item, pending: false };
    } else {
      result.push(item);
    }
  }
  return result.sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
};

const getAttachmentPreview = (attachment?: Attachment | null, text?: string): string => {
  if (text && text.trim()) return text.trim();
  if (!attachment) return "";
  return attachment.isImage ? "📷 Photo" : `📎 ${attachment.fileName}`;
};

function Dashboard() {
  const navigate = useNavigate();

  const currentUser: User | null = useMemo(() => getAuthUser(), []);

  const currentUserId = getId(currentUser);

  const [users, setUsers] = useState<User[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [messages, setMessages] = useState<AnyMessage[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [showChatSearch, setShowChatSearch] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [error, setError] = useState("");
  const [isConnected, setIsConnected] = useState(socket.connected);

  // Typing indicators
  const [typingUsers, setTypingUsers] = useState<Record<string, boolean>>({});
  const [groupTypingUsers, setGroupTypingUsers] = useState<
    Record<string, Record<string, string>>
  >({});
  const typingExpireTimers = useRef<Record<string, number>>({});

  // Attachments, replies & modals
  const [pendingAttachment, setPendingAttachment] = useState<Attachment | null>(null);
  const [replyingTo, setReplyingTo] = useState<AnyMessage | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; fileName: string } | null>(
    null
  );

  const selectedUserRef = useRef<User | null>(null);
  const selectedGroupRef = useRef<Group | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const pendingJumpMessageIdRef = useRef<string | null>(null);
  const pendingOutboxRef = useRef<
    Map<
      string,
      {
        event: "sendMessage" | "sendGroupMessage";
        payload: Record<string, unknown>;
      }
    >
  >(new Map());

  useEffect(() => {
    selectedUserRef.current = selectedUser;
  }, [selectedUser]);

  useEffect(() => {
    selectedGroupRef.current = selectedGroup;
  }, [selectedGroup]);

  const fetchUsers = useCallback(async () => {
    try {
      const res = await api.get<{ users: User[] }>("/messages/users");
      const fetchedUsers = res.data.users || [];
      setUsers(fetchedUsers);
      setSelectedUser((prev) => {
        if (!prev) return prev;
        const fresh = fetchedUsers.find((u) => u._id === prev._id);
        return fresh ? { ...prev, isOnline: fresh.isOnline, lastSeen: fresh.lastSeen } : prev;
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Unable to load contacts";
      setError(msg);
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  const fetchGroups = useCallback(async () => {
    try {
      const res = await api.get<{ groups: Group[] }>("/groups");
      setGroups(res.data.groups || []);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Unable to load groups";
      setError(msg);
    } finally {
      setLoadingGroups(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      if (!active) return;
      await Promise.all([fetchUsers(), fetchGroups()]);
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, [fetchUsers, fetchGroups]);

  // Socket.IO connection & event handlers
  useEffect(() => {
    const token = getAuthToken();
    if (!token || !currentUserId) {
      navigate("/login", { replace: true });
      return;
    }

    socket.auth = { token };

    const handleConnect = () => {
      setIsConnected(true);
      setError("");
      socket.emit("joinRoom", () => {
        void fetchUsers();
        void fetchGroups();
      });

      if (selectedGroupRef.current) {
        socket.emit("joinGroup", selectedGroupRef.current._id);
      }

      // Flush any unacknowledged outbox messages using the exact same clientMessageId
      for (const [clientMsgId, item] of pendingOutboxRef.current.entries()) {
        socket.emit(
          item.event,
          item.payload,
          (ack: { ok: boolean; message?: AnyMessage; error?: string }) => {
            pendingOutboxRef.current.delete(clientMsgId);
            if (ack?.ok && ack.message) {
              setMessages((prev) => mergeUniqueMessages(prev, [ack.message!]));
            }
          }
        );
      }

      // Sync missed messages on reconnect without creating duplicates
      if (selectedUserRef.current) {
        api
          .get<{ messages: PrivateMessage[] }>(
            `/messages/${selectedUserRef.current._id}`
          )
          .then((res) => {
            setMessages((prev) =>
              mergeUniqueMessages(prev, res.data.messages || [])
            );
            socket.emit("markConversationRead", {
              userId: selectedUserRef.current?._id
            });
          })
          .catch(() => {});
      } else if (selectedGroupRef.current) {
        api
          .get<{ messages: GroupMessage[] }>(
            `/group-messages/${selectedGroupRef.current._id}`
          )
          .then((res) => {
            setMessages((prev) =>
              mergeUniqueMessages(prev, res.data.messages || [])
            );
            socket.emit("markGroupRead", {
              groupId: selectedGroupRef.current?._id
            });
          })
          .catch(() => {});
      }
    };

    const handleDisconnect = () => {
      setIsConnected(false);
    };

    const handleConnectError = (err: Error) => {
      setIsConnected(false);
      setError(`Connection issue: ${err.message}`);
    };

    const handleReceiveMessage = (newMessage: PrivateMessage) => {
      const senderId = getId(newMessage.sender);
      const receiverId = getId(newMessage.receiver);
      const partnerId = senderId === currentUserId ? receiverId : senderId;
      const activeUser = selectedUserRef.current;
      const isViewingPartner = Boolean(activeUser && activeUser._id === partnerId);

      if (receiverId === currentUserId) {
        socket.emit("messageDelivered", newMessage._id);
        if (isViewingPartner) {
          socket.emit("messageRead", newMessage._id);
        }
      }

      const preview = getAttachmentPreview(newMessage.attachment, newMessage.message);

      setUsers((prev) => {
        const updated = prev.map((u) => {
          if (u._id !== partnerId) return u;
          const shouldIncrement =
            receiverId === currentUserId && !isViewingPartner;
          return {
            ...u,
            lastMessage: preview,
            lastMessageAt: newMessage.createdAt,
            unreadCount: isViewingPartner
              ? 0
              : (u.unreadCount || 0) + (shouldIncrement ? 1 : 0)
          };
        });
        return [...updated].sort((a, b) => {
          if (a.lastMessageAt && b.lastMessageAt) {
            return (
              new Date(b.lastMessageAt).getTime() -
              new Date(a.lastMessageAt).getTime()
            );
          }
          if (a.lastMessageAt) return -1;
          if (b.lastMessageAt) return 1;
          return a.name.localeCompare(b.name);
        });
      });

      if (isViewingPartner) {
        setMessages((prev) => mergeUniqueMessages(prev, [newMessage]));
      }
    };

    const handleReceiveGroupMessage = (newMessage: GroupMessage) => {
      const groupId = getId(newMessage.group);
      const senderId = getId(newMessage.sender);
      const activeGroup = selectedGroupRef.current;
      const isViewingGroup = Boolean(activeGroup && activeGroup._id === groupId);

      if (isViewingGroup && senderId !== currentUserId) {
        socket.emit("markGroupRead", { groupId });
      }

      const preview = getAttachmentPreview(newMessage.attachment, newMessage.message);

      setGroups((prev) => {
        const updated = prev.map((g) => {
          if (g._id !== groupId) return g;
          const shouldIncrement = senderId !== currentUserId && !isViewingGroup;
          return {
            ...g,
            lastMessage: preview,
            lastMessageAt: newMessage.createdAt,
            unreadCount: isViewingGroup
              ? 0
              : (g.unreadCount || 0) + (shouldIncrement ? 1 : 0)
          };
        });
        return [...updated].sort(
          (a, b) =>
            new Date(b.lastMessageAt || b.updatedAt).getTime() -
            new Date(a.lastMessageAt || a.updatedAt).getTime()
        );
      });

      if (isViewingGroup) {
        setMessages((prev) => mergeUniqueMessages(prev, [newMessage]));
      }
    };

    const handleMessageStatus = (status: {
      messageId: string;
      delivered: boolean;
      read: boolean;
    }) => {
      setMessages((prev) =>
        prev.map((msg) =>
          msg._id === status.messageId
            ? { ...msg, delivered: status.delivered, read: status.read }
            : msg
        )
      );
    };

    const handleMessagesRead = (payload: {
      readerId: string;
      messageIds: string[];
    }) => {
      const idSet = new Set(payload.messageIds);
      setMessages((prev) =>
        prev.map((msg) =>
          idSet.has(msg._id) ? { ...msg, delivered: true, read: true } : msg
        )
      );
    };

    const handleGroupMessagesRead = (payload: {
      groupId: string;
      userId: string;
    }) => {
      if (selectedGroupRef.current?._id !== payload.groupId) return;
      setMessages((prev) =>
        prev.map((msg) => {
          const grpMsg = msg as GroupMessage;
          const currentReadBy = grpMsg.readBy || [];
          if (currentReadBy.includes(payload.userId)) return msg;
          return {
            ...grpMsg,
            readBy: [...currentReadBy, payload.userId]
          };
        })
      );
    };

    const handleUserStatus = ({
      userId,
      isOnline,
      lastSeen
    }: {
      userId: string;
      isOnline: boolean;
      lastSeen?: string;
    }) => {
      setUsers((prev) =>
        prev.map((u) => (u._id === userId ? { ...u, isOnline, lastSeen } : u))
      );
      setSelectedUser((prev) =>
        prev && prev._id === userId ? { ...prev, isOnline, lastSeen } : prev
      );
      setGroups((prev) =>
        prev.map((g) => ({
          ...g,
          members: g.members.map((m) =>
            typeof m === "object" && m._id === userId
              ? { ...m, isOnline, lastSeen }
              : m
          )
        }))
      );
    };

    const handleUserTyping = (data: {
      sender: string;
      senderName?: string;
      groupId?: string;
    }) => {
      if (!data.sender || data.sender === currentUserId) return;

      const timerKey = data.groupId
        ? `${data.groupId}:${data.sender}`
        : data.sender;

      if (typingExpireTimers.current[timerKey]) {
        window.clearTimeout(typingExpireTimers.current[timerKey]);
      }

      if (data.groupId) {
        const gid = data.groupId;
        setGroupTypingUsers((prev) => ({
          ...prev,
          [gid]: {
            ...(prev[gid] || {}),
            [data.sender]: data.senderName || "Someone"
          }
        }));
      } else {
        setTypingUsers((prev) => ({ ...prev, [data.sender]: true }));
      }

      typingExpireTimers.current[timerKey] = window.setTimeout(() => {
        if (data.groupId) {
          const gid = data.groupId;
          setGroupTypingUsers((prev) => {
            const nextGroup = { ...(prev[gid] || {}) };
            delete nextGroup[data.sender];
            return { ...prev, [gid]: nextGroup };
          });
        } else {
          setTypingUsers((prev) => {
            const next = { ...prev };
            delete next[data.sender];
            return next;
          });
        }
      }, 4000);
    };

    const handleUserStoppedTyping = (data: {
      sender: string;
      groupId?: string;
    }) => {
      if (!data.sender) return;
      if (data.groupId) {
        const gid = data.groupId;
        setGroupTypingUsers((prev) => {
          const nextGroup = { ...(prev[gid] || {}) };
          delete nextGroup[data.sender];
          return { ...prev, [gid]: nextGroup };
        });
      } else {
        setTypingUsers((prev) => {
          const next = { ...prev };
          delete next[data.sender];
          return next;
        });
      }
    };

    const handleGroupCreated = (group: Group) => {
      socket.emit("joinGroup", group._id);
      setGroups((prev) => {
        if (prev.some((g) => g._id === group._id)) return prev;
        return [group, ...prev];
      });
    };

    const handleGroupUpdated = (updatedGroup: Group) => {
      setGroups((prev) =>
        prev.map((g) => (g._id === updatedGroup._id ? { ...g, ...updatedGroup } : g))
      );
      setSelectedGroup((prev) =>
        prev && prev._id === updatedGroup._id ? { ...prev, ...updatedGroup } : prev
      );
    };

    const handleGroupRemoved = ({ groupId }: { groupId: string }) => {
      setGroups((prev) => prev.filter((g) => g._id !== groupId));
      if (selectedGroupRef.current?._id === groupId) {
        setSelectedGroup(null);
        setMessages([]);
        setShowGroupSettings(false);
      }
    };

    const handleSocketError = (data: { message?: string }) => {
      if (data?.message) setError(data.message);
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("receiveMessage", handleReceiveMessage);
    socket.on("receiveGroupMessage", handleReceiveGroupMessage);
    socket.on("messageStatus", handleMessageStatus);
    socket.on("messagesRead", handleMessagesRead);
    socket.on("groupMessagesRead", handleGroupMessagesRead);
    socket.on("userStatus", handleUserStatus);
    socket.on("userTyping", handleUserTyping);
    socket.on("userStoppedTyping", handleUserStoppedTyping);
    socket.on("groupCreated", handleGroupCreated);
    socket.on("groupUpdated", handleGroupUpdated);
    socket.on("groupRemoved", handleGroupRemoved);
    socket.on("messageError", handleSocketError);
    socket.on("groupError", handleSocketError);

    socket.connect();

    const timers = typingExpireTimers.current;
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t));
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectError);
      socket.off("receiveMessage", handleReceiveMessage);
      socket.off("receiveGroupMessage", handleReceiveGroupMessage);
      socket.off("messageStatus", handleMessageStatus);
      socket.off("messagesRead", handleMessagesRead);
      socket.off("groupMessagesRead", handleGroupMessagesRead);
      socket.off("userStatus", handleUserStatus);
      socket.off("userTyping", handleUserTyping);
      socket.off("userStoppedTyping", handleUserStoppedTyping);
      socket.off("groupCreated", handleGroupCreated);
      socket.off("groupUpdated", handleGroupUpdated);
      socket.off("groupRemoved", handleGroupRemoved);
      socket.off("messageError", handleSocketError);
      socket.off("groupError", handleSocketError);
      socket.disconnect();
    };
  }, [currentUserId, navigate, fetchUsers, fetchGroups]);

  const selectedUserId = selectedUser?._id || null;
  const selectedGroupId = selectedGroup?._id || null;

  // Fetch 1-to-1 chat history
  useEffect(() => {
    if (!selectedUserId) return;
    let cancelled = false;

    const load = async () => {
      try {
        const res = await api.get<{ messages: PrivateMessage[] }>(
          `/messages/${selectedUserId}`
        );
        if (cancelled) return;
        const fetched = res.data.messages || [];
        setMessages(fetched);
        setUsers((prev) =>
          prev.map((u) =>
            u._id === selectedUserId ? { ...u, unreadCount: 0 } : u
          )
        );
        socket.emit("markConversationRead", { userId: selectedUserId });
      } catch (err: unknown) {
        if (!cancelled) {
          const msg =
            (err as { response?: { data?: { message?: string } } })?.response?.data
              ?.message || "Unable to load messages";
          setError(msg);
        }
      } finally {
        if (!cancelled) setLoadingMessages(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [selectedUserId]);

  // Fetch group chat history
  useEffect(() => {
    if (!selectedGroupId) return;
    let cancelled = false;

    if (socket.connected) {
      socket.emit("joinGroup", selectedGroupId);
    }

    const load = async () => {
      try {
        const res = await api.get<{ messages: GroupMessage[] }>(
          `/group-messages/${selectedGroupId}`
        );
        if (cancelled) return;
        setMessages(res.data.messages || []);
        setGroups((prev) =>
          prev.map((g) =>
            g._id === selectedGroupId ? { ...g, unreadCount: 0 } : g
          )
        );
        socket.emit("markGroupRead", { groupId: selectedGroupId });
      } catch (err: unknown) {
        if (!cancelled) {
          const msg =
            (err as { response?: { data?: { message?: string } } })?.response?.data
              ?.message || "Unable to load group messages";
          setError(msg);
        }
      } finally {
        if (!cancelled) setLoadingMessages(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [selectedGroupId]);


  const handleJumpToMessage = useCallback((messageId: string) => {
    const el = document.querySelector(`[data-message-id="${messageId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedMessageId(messageId);
      window.setTimeout(() => {
        setHighlightedMessageId((prev) => (prev === messageId ? null : prev));
      }, 1500);
    }
  }, []);

  const openPrivateChat = (user: User, jumpToMessageId?: string) => {
    const isSameChat = user._id === selectedUser?._id && !selectedGroup;
    setSelectedUser(user);
    setSelectedGroup(null);
    if (!isSameChat) {
      setMessages([]);
      setLoadingMessages(true);
    }
    setPendingAttachment(null);
    setReplyingTo(null);
    setShowChatSearch(false);
    setChatSearchQuery("");
    setError("");
    if (jumpToMessageId) {
      if (isSameChat) {
        handleJumpToMessage(jumpToMessageId);
      } else {
        pendingJumpMessageIdRef.current = jumpToMessageId;
      }
    }
  };

  const openGroupChat = (group: Group, jumpToMessageId?: string) => {
    const isSameChat = group._id === selectedGroup?._id && !selectedUser;
    setSelectedGroup(group);
    setSelectedUser(null);
    if (!isSameChat) {
      setMessages([]);
      setLoadingMessages(true);
    }
    setPendingAttachment(null);
    setReplyingTo(null);
    setShowChatSearch(false);
    setChatSearchQuery("");
    setError("");
    if (jumpToMessageId) {
      if (isSameChat) {
        handleJumpToMessage(jumpToMessageId);
      } else {
        pendingJumpMessageIdRef.current = jumpToMessageId;
      }
    }
  };

  const handleSelectFile = async (file: File) => {
    setError("");
    setUploadingFile(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await api.post<{ file: Attachment }>("/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" }
      });
      setPendingAttachment(res.data.file);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to upload file";
      setError(msg);
    } finally {
      setUploadingFile(false);
    }
  };

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 1) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .get<SearchResults>(`/messages/search?q=${encodeURIComponent(trimmed)}`)
        .then((res) => {
          if (!cancelled) {
            setSearchResults(res.data);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSearchResults(null);
          }
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const handleSendMessage = (text: string) => {
    const clientMessageId = createClientMessageId();
    const attachmentToSend = pendingAttachment;
    const replyTarget = replyingTo;
    setPendingAttachment(null);
    setReplyingTo(null);
    setError("");

    const optimisticReplyTo: ReplyPreview | null = replyTarget
      ? {
          messageId: replyTarget._id,
          senderId: getId(replyTarget.sender),
          senderName:
            getId(replyTarget.sender) === currentUserId
              ? currentUser?.name || "You"
              : typeof replyTarget.sender === "object" && replyTarget.sender?.name
                ? replyTarget.sender.name
                : selectedUser?.name || "Member",
          message: replyTarget.message || "",
          attachment: replyTarget.attachment || null
        }
      : null;

    if (selectedUser) {
      const payload = {
        receiver: selectedUser._id,
        message: text,
        attachment: attachmentToSend,
        clientMessageId,
        ...(replyTarget ? { replyToMessageId: replyTarget._id } : {})
      };

      const optimistic: PrivateMessage = {
        _id: clientMessageId,
        clientMessageId,
        sender: currentUserId,
        receiver: selectedUser._id,
        message: text,
        attachment: attachmentToSend,
        replyTo: optimisticReplyTo,
        delivered: false,
        read: false,
        createdAt: new Date().toISOString(),
        pending: true
      };

      setMessages((prev) => [...prev, optimistic]);
      pendingOutboxRef.current.set(clientMessageId, {
        event: "sendMessage",
        payload
      });

      if (!socket.connected) {
        setError("Reconnecting — message queued and will send automatically.");
        return;
      }

      socket.emit(
        "sendMessage",
        payload,
        (ack: { ok: boolean; message?: PrivateMessage; error?: string }) => {
          pendingOutboxRef.current.delete(clientMessageId);
          if (ack?.ok && ack.message) {
            setMessages((prev) => mergeUniqueMessages(prev, [ack.message!]));
          } else if (ack && !ack.ok) {
            setMessages((prev) =>
              prev.filter((m) => m.clientMessageId !== clientMessageId)
            );
            setError(ack.error || "Failed to send message");
          }
        }
      );
    } else if (selectedGroup) {
      const payload = {
        groupId: selectedGroup._id,
        message: text,
        attachment: attachmentToSend,
        clientMessageId,
        ...(replyTarget ? { replyToMessageId: replyTarget._id } : {})
      };

      const optimistic: GroupMessage = {
        _id: clientMessageId,
        clientMessageId,
        group: selectedGroup._id,
        sender: currentUser || currentUserId,
        message: text,
        attachment: attachmentToSend,
        replyTo: optimisticReplyTo,
        readBy: [currentUserId],
        createdAt: new Date().toISOString(),
        pending: true
      };

      setMessages((prev) => [...prev, optimistic]);
      pendingOutboxRef.current.set(clientMessageId, {
        event: "sendGroupMessage",
        payload
      });

      if (!socket.connected) {
        setError("Reconnecting — message queued and will send automatically.");
        return;
      }

      socket.emit(
        "sendGroupMessage",
        payload,
        (ack: { ok: boolean; message?: GroupMessage; error?: string }) => {
          pendingOutboxRef.current.delete(clientMessageId);
          if (ack?.ok && ack.message) {
            setMessages((prev) => mergeUniqueMessages(prev, [ack.message!]));
          } else if (ack && !ack.ok) {
            setMessages((prev) =>
              prev.filter((m) => m.clientMessageId !== clientMessageId)
            );
            setError(ack.error || "Failed to send group message");
          }
        }
      );
    }
  };

  const handleTypingChange = (isTyping: boolean) => {
    if (!socket.connected) return;
    const event = isTyping ? "typing" : "stopTyping";

    if (selectedUser) {
      socket.emit(event, { receiver: selectedUser._id });
    } else if (selectedGroup) {
      socket.emit(event, { groupId: selectedGroup._id });
    }
  };

  const handleCreateGroup = async (
    name: string,
    description: string,
    members: string[]
  ) => {
    const res = await api.post<{ group: Group }>("/groups/create", {
      name,
      description,
      members
    });
    const created = res.data.group;
    setGroups((prev) =>
      prev.some((g) => g._id === created._id) ? prev : [created, ...prev]
    );
    openGroupChat(created);
  };

  const handleAddMember = async (groupId: string, userId: string) => {
    const res = await api.put<{ group: Group }>(`/groups/${groupId}/members`, {
      userId
    });
    const updated = res.data.group;
    setGroups((prev) => prev.map((g) => (g._id === groupId ? updated : g)));
    setSelectedGroup(updated);
  };

  const handleRemoveMember = async (groupId: string, userId: string) => {
    const res = await api.delete<{ group: Group }>(
      `/groups/${groupId}/members/${userId}`
    );
    if (userId === currentUserId) {
      setGroups((prev) => prev.filter((g) => g._id !== groupId));
      setSelectedGroup(null);
      setMessages([]);
      return;
    }
    const updated = res.data.group;
    setGroups((prev) => prev.map((g) => (g._id === groupId ? updated : g)));
    setSelectedGroup(updated);
  };

  const handleUpdateGroup = async (
    groupId: string,
    name: string,
    description: string
  ) => {
    const res = await api.put<{ group: Group }>(`/groups/${groupId}`, {
      name,
      description
    });
    const updated = res.data.group;
    setGroups((prev) => prev.map((g) => (g._id === groupId ? updated : g)));
    setSelectedGroup(updated);
  };

  const handleDeleteGroup = async (groupId: string) => {
    await api.delete(`/groups/${groupId}`);
    setGroups((prev) => prev.filter((g) => g._id !== groupId));
    setSelectedGroup(null);
    setMessages([]);
  };

  const handleLogout = () => {
    socket.disconnect();
    clearAuthSession();
    navigate("/login", { replace: true });
  };

  const activeTypingText = useMemo(() => {
    if (selectedUser) {
      return typingUsers[selectedUser._id] ? "typing..." : "";
    }
    if (selectedGroup) {
      const typers = Object.values(groupTypingUsers[selectedGroup._id] || {});
      if (typers.length === 0) return "";
      if (typers.length === 1) return `${typers[0]} is typing...`;
      return `${typers.slice(0, 2).join(", ")} are typing...`;
    }
    return "";
  }, [selectedUser, selectedGroup, typingUsers, groupTypingUsers]);

  // Auto-scroll to bottom on new messages or typing indicator, or jump to target search match
  useEffect(() => {
    if (pendingJumpMessageIdRef.current && !loadingMessages && messages.length > 0) {
      const targetId = pendingJumpMessageIdRef.current;
      pendingJumpMessageIdRef.current = null;
      window.setTimeout(() => handleJumpToMessage(targetId), 60);
      return;
    }
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [
    messages.length,
    loadingMessages,
    selectedUser?._id,
    selectedGroup?._id,
    activeTypingText,
    handleJumpToMessage
  ]);

  const chatSearchMatches = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return messages
      .filter(
        (m) =>
          (m.message || "").toLowerCase().includes(q) ||
          (m.attachment?.fileName || "").toLowerCase().includes(q)
      )
      .map((m) => m._id);
  }, [messages, chatSearchQuery]);

  const stepChatSearchMatch = (direction: -1 | 1) => {
    if (chatSearchMatches.length === 0) return;
    const nextIdx =
      (activeMatchIndex + direction + chatSearchMatches.length) %
      chatSearchMatches.length;
    setActiveMatchIndex(nextIdx);
    handleJumpToMessage(chatSearchMatches[nextIdx]);
  };

  const hasActiveChat = Boolean(selectedUser || selectedGroup);

  return (
    <div className={`dashboard ${hasActiveChat ? "chat-active" : ""}`}>
      <Sidebar
        currentUser={currentUser}
        users={users}
        groups={groups}
        selectedUserId={selectedUser?._id || null}
        selectedGroupId={selectedGroup?._id || null}
        searchQuery={searchQuery}
        searchResults={searchQuery.trim().length >= 1 ? searchResults : null}
        loadingUsers={loadingUsers}
        loadingGroups={loadingGroups}
        isConnected={isConnected}
        typingUsers={typingUsers}
        onSearchChange={setSearchQuery}
        onSelectUser={openPrivateChat}
        onSelectGroup={openGroupChat}
        onOpenCreateGroup={() => setShowCreateGroup(true)}
        onLogout={handleLogout}
      />

      <main className="chat-window">
        {!isConnected && (
          <div className="connection-banner">
            <WifiOff size={15} />
            <span>Reconnecting to real-time server...</span>
          </div>
        )}

        {error && (
          <div className="dashboard-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>
              Dismiss
            </button>
          </div>
        )}

        {hasActiveChat ? (
          <>
            <ChatHeader
              selectedUser={selectedUser}
              selectedGroup={selectedGroup}
              typingText={activeTypingText}
              showChatSearch={showChatSearch}
              onToggleChatSearch={() => {
                setShowChatSearch((prev) => !prev);
                setChatSearchQuery("");
                setActiveMatchIndex(0);
              }}
              onBackMobile={() => {
                setSelectedUser(null);
                setSelectedGroup(null);
              }}
              onOpenGroupSettings={() => setShowGroupSettings(true)}
            />

            {showChatSearch && (
              <div className="chat-search-bar">
                <Search size={15} className="chat-search-icon" />
                <input
                  type="text"
                  placeholder="Search in this conversation..."
                  value={chatSearchQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setChatSearchQuery(val);
                    setActiveMatchIndex(0);
                    const q = val.trim().toLowerCase();
                    if (q) {
                      const first = messages.find(
                        (m) =>
                          (m.message || "").toLowerCase().includes(q) ||
                          (m.attachment?.fileName || "").toLowerCase().includes(q)
                      );
                      if (first) handleJumpToMessage(first._id);
                    }
                  }}
                  autoFocus
                />
                {chatSearchQuery.trim() && (
                  <span className="chat-search-count">
                    {chatSearchMatches.length > 0
                      ? `${activeMatchIndex + 1} / ${chatSearchMatches.length}`
                      : "0 / 0"}
                  </span>
                )}
                <button
                  type="button"
                  className="icon-btn small-icon-btn"
                  onClick={() => stepChatSearchMatch(-1)}
                  disabled={chatSearchMatches.length === 0}
                  title="Previous match"
                  aria-label="Previous match"
                >
                  <ChevronUp size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn small-icon-btn"
                  onClick={() => stepChatSearchMatch(1)}
                  disabled={chatSearchMatches.length === 0}
                  title="Next match"
                  aria-label="Next match"
                >
                  <ChevronDown size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn small-icon-btn"
                  onClick={() => {
                    setShowChatSearch(false);
                    setChatSearchQuery("");
                    setActiveMatchIndex(0);
                  }}
                  title="Close search"
                  aria-label="Close search"
                >
                  <X size={16} />
                </button>
              </div>
            )}

            <div className="messages-container">
              {loadingMessages ? (
                <div className="messages-state">Loading conversation...</div>
              ) : messages.length === 0 ? (
                <div className="messages-state">
                  No messages yet. Say hello to start the conversation!
                </div>
              ) : (
                messages.map((msg, index) => {
                  const senderId = getId(msg.sender);
                  const isOwn = senderId === currentUserId;
                  const currentDay = new Date(msg.createdAt).toDateString();
                  const prevDay =
                    index > 0
                      ? new Date(messages[index - 1].createdAt).toDateString()
                      : null;
                  const showDateDivider = index === 0 || currentDay !== prevDay;

                  return (
                    <Fragment key={msg._id || msg.clientMessageId || index}>
                      {showDateDivider && (
                        <div className="date-separator">
                          <span>{formatDateSeparator(msg.createdAt)}</span>
                        </div>
                      )}
                      <MessageBubble
                        message={msg}
                        currentUserId={currentUserId}
                        isOwnMessage={isOwn}
                        isGroupChat={Boolean(selectedGroup)}
                        isHighlighted={highlightedMessageId === msg._id}
                        onImageClick={(url, fileName) =>
                          setLightbox({ url, fileName })
                        }
                        onReply={(targetMsg) => setReplyingTo(targetMsg)}
                        onJumpToMessage={handleJumpToMessage}
                      />
                    </Fragment>
                  );
                })
              )}
              {activeTypingText && (
                <div className="message-row incoming">
                  <div className="typing-bubble" aria-live="polite">
                    <span className="typing-dots">
                      <span />
                      <span />
                      <span />
                    </span>
                    <span className="typing-label">
                      {selectedUser
                        ? `${selectedUser.name} is typing`
                        : activeTypingText}
                    </span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <MessageInput
              disabled={false}
              uploading={uploadingFile}
              pendingAttachment={pendingAttachment}
              replyingTo={replyingTo}
              currentUserId={currentUserId}
              replyPartnerName={selectedUser?.name}
              onSelectFile={handleSelectFile}
              onFileError={(msg) => setError(msg)}
              onClearAttachment={() => setPendingAttachment(null)}
              onCancelReply={() => setReplyingTo(null)}
              onSendMessage={handleSendMessage}
              onTypingChange={handleTypingChange}
            />
          </>
        ) : (
          <div className="welcome-screen">
            <div className="welcome-icon">
              <MessageSquare size={38} />
            </div>
            <h2>Welcome, {currentUser?.name || "there"}!</h2>
            <p>
              Select a contact or group from the sidebar to start messaging in real time,
              share images or documents, and track delivery & read receipts.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setShowCreateGroup(true)}
            >
              + Create a Group Chat
            </button>
          </div>
        )}
      </main>

      <CreateGroupModal
        isOpen={showCreateGroup}
        users={users}
        onClose={() => setShowCreateGroup(false)}
        onCreate={handleCreateGroup}
      />

      <GroupSettingsModal
        isOpen={showGroupSettings}
        group={selectedGroup}
        allUsers={users}
        currentUserId={currentUserId}
        onClose={() => setShowGroupSettings(false)}
        onAddMember={handleAddMember}
        onRemoveMember={handleRemoveMember}
        onUpdateGroup={handleUpdateGroup}
        onDeleteGroup={handleDeleteGroup}
      />

      <ImageLightbox
        imageUrl={lightbox?.url || null}
        fileName={lightbox?.fileName}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}

export default Dashboard;
