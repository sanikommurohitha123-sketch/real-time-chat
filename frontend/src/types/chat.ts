export interface User {
  _id: string;
  id?: string;
  name: string;
  email: string;
  profileImage?: string;
  isOnline: boolean;
  lastSeen?: string;
  lastMessage?: string;
  lastMessageAt?: string | null;
  lastMessageSender?: string | null;
  unreadCount?: number;
}

export interface Attachment {
  url: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  isImage: boolean;
}

export interface ReplyPreview {
  messageId: string;
  senderId: string;
  senderName: string;
  message: string;
  attachment?: Attachment | null;
}

export interface PrivateMessage {
  _id: string;
  sender: string | User;
  receiver: string | User;
  message: string;
  attachment?: Attachment | null;
  replyTo?: ReplyPreview | null;
  clientMessageId?: string;
  delivered: boolean;
  deliveredAt?: string | null;
  read: boolean;
  readAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  pending?: boolean;
}

export interface Group {
  _id: string;
  name: string;
  description?: string;
  members: Array<User | string>;
  admin: User | string;
  createdAt: string;
  updatedAt: string;
  lastMessage?: string;
  lastMessageAt?: string;
  unreadCount?: number;
}

export interface GroupMessage {
  _id: string;
  group: string | Group;
  sender: string | User;
  message: string;
  attachment?: Attachment | null;
  replyTo?: ReplyPreview | null;
  clientMessageId?: string;
  deliveredTo?: string[];
  readBy?: string[];
  createdAt: string;
  updatedAt?: string;
  pending?: boolean;
}

export type ChatMessage = PrivateMessage | GroupMessage;

export interface AuthResponse {
  message: string;
  token: string;
  user: User;
}

export interface SearchResults {
  users: User[];
  groups: Group[];
  privateMessages: Array<
    PrivateMessage & {
      sender: { _id: string; name: string };
      receiver: { _id: string; name: string };
    }
  >;
  groupMessages: Array<
    GroupMessage & {
      sender: { _id: string; name: string };
      group: { _id: string; name: string };
    }
  >;
}
