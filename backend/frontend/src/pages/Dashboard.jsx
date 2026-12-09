
import React, { useEffect, useState, useRef } from "react";
import socket from "../services/socket";
import api from "../services/api";
import "./Dashboard.css";

function Dashboard() {
    const [users, setUsers] = useState([]);
    const [selectedUser, setSelectedUser] = useState(null);
    const [messages, setMessages] = useState([]);
    const [message, setMessage] = useState("");
    const [loadingUsers, setLoadingUsers] = useState(true);
    const [error, setError] = useState("");

    const socketRef = useRef(null);
    const selectedUserRef = useRef(null);
    const messagesEndRef = useRef(null);

    const currentUser = JSON.parse(
        localStorage.getItem("user") || "null"
    );

    const currentUserId = currentUser?.id || currentUser?._id;

    // Keep selected contact updated
    useEffect(() => {
        selectedUserRef.current = selectedUser;
    }, [selectedUser]);

    // Socket.IO connection and listeners
    useEffect(() => {
        const token = localStorage.getItem("token");

        if (!token || !currentUserId) {
            setError("Please login again.");
            return;
        }

        socket.auth = { token };
        socketRef.current = socket;

        const handleConnect = () => {
            console.log("Socket connected:", socket.id);
            socket.emit("joinRoom");
        };

        const handleConnectError = (err) => {
            console.error("Socket connection error:", err.message);
            setError("Socket connection failed: " + err.message);
        };

        const handleReceiveMessage = (newMessage) => {
            const senderId =
                typeof newMessage.sender === "object"
                    ? newMessage.sender._id
                    : newMessage.sender;

            const receiverId =
                typeof newMessage.receiver === "object"
                    ? newMessage.receiver._id
                    : newMessage.receiver;

            // Mark incoming message as delivered
            if (receiverId === currentUserId) {
                socket.emit("messageDelivered", newMessage._id);
            }

            const activeUser = selectedUserRef.current;

            if (!activeUser) return;

            const isCurrentChat =
                (senderId === currentUserId &&
                    receiverId === activeUser._id) ||
                (senderId === activeUser._id &&
                    receiverId === currentUserId);

            if (isCurrentChat) {
                setMessages((previousMessages) => {
                    const exists = previousMessages.some(
                        (msg) => msg._id === newMessage._id
                    );

                    if (exists) return previousMessages;

                    return [...previousMessages, newMessage];
                });

                // Mark incoming message as read
                if (receiverId === currentUserId) {
                    socket.emit("messageRead", newMessage._id);
                }
            }
        };

        const handleMessageStatus = (status) => {
            setMessages((previousMessages) =>
                previousMessages.map((msg) =>
                    msg._id === status.messageId
                        ? {
                            ...msg,
                            delivered: status.delivered,
                            read: status.read
                        }
                        : msg
                )
            );
        };

        const handleUserStatus = ({ userId, isOnline }) => {
            setUsers((previousUsers) =>
                previousUsers.map((user) =>
                    user._id === userId
                        ? { ...user, isOnline }
                        : user
                )
            );

            setSelectedUser((previousUser) =>
                previousUser?._id === userId
                    ? { ...previousUser, isOnline }
                    : previousUser
            );
        };

        const handleMessageError = (data) => {
            setError(data.message);
        };

        socket.on("connect", handleConnect);
        socket.on("connect_error", handleConnectError);
        socket.on("receiveMessage", handleReceiveMessage);
        socket.on("messageStatus", handleMessageStatus);
        socket.on("userStatus", handleUserStatus);
        socket.on("messageError", handleMessageError);

        socket.connect();

        return () => {
            socket.off("connect", handleConnect);
            socket.off("connect_error", handleConnectError);
            socket.off("receiveMessage", handleReceiveMessage);
            socket.off("messageStatus", handleMessageStatus);
            socket.off("userStatus", handleUserStatus);
            socket.off("messageError", handleMessageError);

            socket.disconnect();
            socketRef.current = null;
        };
    }, [currentUserId]);

    // Fetch contacts
    useEffect(() => {
        const fetchUsers = async () => {
            try {
                const response = await api.get("/messages/users");
                setUsers(response.data.users || []);
            } catch (err) {
                setError(
                    err.response?.data?.message ||
                    "Unable to load users"
                );
            } finally {
                setLoadingUsers(false);
            }
        };

        fetchUsers();
    }, []);

    // Fetch previous chat messages
    useEffect(() => {
        if (!selectedUser || !currentUserId) return;

        let cancelled = false;

        const fetchMessages = async () => {
            try {
                const response = await api.get(
                    `/messages/${selectedUser._id}`
                );

                if (cancelled) return;

                const fetchedMessages = response.data.messages || [];

                setMessages(fetchedMessages);

                // Mark previously received messages as read
                fetchedMessages.forEach((msg) => {
                    const receiverId =
                        typeof msg.receiver === "object"
                            ? msg.receiver._id
                            : msg.receiver;

                    if (
                        receiverId === currentUserId &&
                        !msg.read
                    ) {
                        socketRef.current?.emit(
                            "messageRead",
                            msg._id
                        );
                    }
                });
            } catch (err) {
                if (!cancelled) {
                    setError("Unable to load chat messages");
                }
            }
        };

        fetchMessages();

        return () => {
            cancelled = true;
        };
    }, [selectedUser, currentUserId]);

    // Auto scroll to latest message
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({
            behavior: "smooth"
        });
    }, [messages]);

    // Send message
    const sendMessage = () => {
        const trimmedMessage = message.trim();

        if (!trimmedMessage || !selectedUser) return;

        if (!socketRef.current?.connected) {
            setError("Socket is not connected. Please try again.");
            return;
        }

        setError("");

        socketRef.current.emit("sendMessage", {
            receiver: selectedUser._id,
            message: trimmedMessage
        });

        setMessage("");
    };

    // Logout
    const logout = () => {
        socketRef.current?.disconnect();

        localStorage.removeItem("token");
        localStorage.removeItem("user");

        window.location.href = "/login";
    };

    return (
        <div className="dashboard">

            {/* Sidebar */}
            <div className="sidebar">

                <div className="sidebar-header">
                    <div>
                        <h2>Real-Time Chat</h2>
                        <p>{currentUser?.name}</p>
                    </div>

                    <button onClick={logout}>
                        Logout
                    </button>
                </div>

                <h3>Contacts</h3>

                {loadingUsers && <p>Loading users...</p>}

                {error && (
                    <p className="dashboard-error">{error}</p>
                )}

                {!loadingUsers && users.length === 0 && (
                    <p>No other users registered.</p>
                )}

                {users.map((user) => (
                    <div
                        key={user._id}
                        className={`user ${
                            selectedUser?._id === user._id
                                ? "selected"
                                : ""
                        }`}
                        onClick={() => {
                            setSelectedUser(user);
                            setMessages([]);
                            setError("");
                        }}
                    >
                        <div className="avatar">
                            {user.name?.charAt(0).toUpperCase()}
                        </div>

                        <div>
                            <strong>{user.name}</strong>
                            <p>
                                {user.isOnline ? "Online" : "Offline"}
                            </p>
                        </div>
                    </div>
                ))}
            </div>

            {/* Chat Window */}
            <div className="chat-window">

                {selectedUser ? (
                    <>
                        <div className="chat-header">
                            <h3>{selectedUser.name}</h3>

                            <span>
                                {selectedUser.isOnline
                                    ? "Online"
                                    : "Offline"}
                            </span>
                        </div>

                        <div className="messages">

                            {messages.map((msg) => {
                                const senderId =
                                    typeof msg.sender === "object"
                                        ? msg.sender._id
                                        : msg.sender;

                                const isOwnMessage =
                                    senderId === currentUserId;

                                return (
                                    <div
                                        key={msg._id}
                                        className={`message ${
                                            isOwnMessage
                                                ? "own-message"
                                                : "received-message"
                                        }`}
                                    >
                                        <div>{msg.message}</div>

                                        {isOwnMessage && (
                                            <small>
                                                {msg.read
                                                    ? "✓✓ Read"
                                                    : msg.delivered
                                                    ? "✓✓ Delivered"
                                                    : "✓ Sent"}
                                            </small>
                                        )}
                                    </div>
                                );
                            })}

                            <div ref={messagesEndRef} />

                        </div>

                        <div className="message-input">

                            <input
                                type="text"
                                placeholder="Type a message..."
                                value={message}
                                onChange={(e) =>
                                    setMessage(e.target.value)
                                }
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        sendMessage();
                                    }
                                }}
                            />

                            <button onClick={sendMessage}>
                                Send
                            </button>

                        </div>
                    </>
                ) : (
                    <div className="welcome">
                        <h2>Welcome, {currentUser?.name}!</h2>
                        <p>
                            Select a contact to view your conversation.
                        </p>
                    </div>
                )}

            </div>
        </div>
    );
}

export default Dashboard;
