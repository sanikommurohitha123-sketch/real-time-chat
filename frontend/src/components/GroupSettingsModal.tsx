import { useState } from "react";
import { LogOut, Shield, Trash2, UserPlus, X } from "lucide-react";
import type { Group, User } from "../types/chat";
import { getId } from "../utils/formatters";
import { Avatar } from "./Avatar";

interface GroupSettingsModalProps {
  isOpen: boolean;
  group: Group | null;
  allUsers: User[];
  currentUserId: string;
  onClose: () => void;
  onAddMember: (groupId: string, userId: string) => Promise<void>;
  onRemoveMember: (groupId: string, userId: string) => Promise<void>;
  onUpdateGroup: (groupId: string, name: string, description: string) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<void>;
}

export function GroupSettingsModal({
  isOpen,
  group,
  allUsers,
  currentUserId,
  onClose,
  onAddMember,
  onRemoveMember,
  onUpdateGroup,
  onDeleteGroup
}: GroupSettingsModalProps) {
  const [selectedUserId, setSelectedUserId] = useState("");
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");

  if (!isOpen || !group) return null;

  const adminId = getId(group.admin);
  const isAdmin = adminId === currentUserId;

  const memberObjects: User[] = (group.members || []).map((m) => {
    if (typeof m === "object") return m;
    const found = allUsers.find((u) => u._id === m);
    return (
      found || {
        _id: m,
        name: "Member",
        email: "",
        isOnline: false
      }
    );
  });

  const memberIdSet = new Set(memberObjects.map((m) => m._id));
  const availableToAdd = allUsers.filter((u) => !memberIdSet.has(u._id));

  const handleAdd = async () => {
    if (!selectedUserId) return;
    setLocalError("");
    setBusy(true);
    try {
      await onAddMember(group._id, selectedUserId);
      setSelectedUserId("");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Unable to add member";
      setLocalError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (userId: string) => {
    setLocalError("");
    setBusy(true);
    try {
      await onRemoveMember(group._id, userId);
      if (userId === currentUserId) {
        onClose();
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Unable to update group membership";
      setLocalError(msg);
    } finally {
      setBusy(false);
    }
  };

  const startEdit = () => {
    setEditName(group.name);
    setEditDesc(group.description || "");
    setEditing(true);
  };

  const handleDeleteGroup = async () => {
    if (!window.confirm(`Delete "${group.name}" and all its messages?`)) return;
    setLocalError("");
    setBusy(true);
    try {
      await onDeleteGroup(group._id);
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Unable to delete group";
      setLocalError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editName.trim().length < 2) {
      setLocalError("Group name must be at least 2 characters.");
      return;
    }
    setLocalError("");
    setBusy(true);
    try {
      await onUpdateGroup(group._id, editName.trim(), editDesc.trim());
      setEditing(false);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Unable to update group";
      setLocalError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Group Info & Members</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {localError && <div className="inline-error">{localError}</div>}

          {editing ? (
            <form onSubmit={handleSaveDetails} className="group-edit-form">
              <label className="field-label">Group Name</label>
              <input
                type="text"
                className="modal-input"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
              <label className="field-label">Description</label>
              <input
                type="text"
                className="modal-input"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
              />
              <div className="group-edit-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={busy}>
                  Save Changes
                </button>
              </div>
            </form>
          ) : (
            <div className="group-summary-card">
              <Avatar name={group.name} isGroup size="lg" />
              <div className="group-summary-text">
                <h4>{group.name}</h4>
                <p>{group.description || "No group description"}</p>
              </div>
              {isAdmin && (
                <button type="button" className="btn-secondary small" onClick={startEdit}>
                  Edit
                </button>
              )}
            </div>
          )}

          {isAdmin && (
            <div className="add-member-section">
              <label className="field-label">Add Member</label>
              <div className="add-member-row">
                <select
                  className="modal-select"
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  disabled={busy || availableToAdd.length === 0}
                >
                  <option value="">
                    {availableToAdd.length === 0
                      ? "All contacts are already members"
                      : "Select contact to add..."}
                  </option>
                  {availableToAdd.map((user) => (
                    <option key={user._id} value={user._id}>
                      {user.name} ({user.email})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleAdd}
                  disabled={!selectedUserId || busy}
                >
                  <UserPlus size={16} />
                  <span>Add</span>
                </button>
              </div>
            </div>
          )}

          <label className="field-label">
            Members ({memberObjects.length})
          </label>
          <div className="modal-member-list">
            {memberObjects.map((member) => {
              const memberIsAdmin = member._id === adminId;
              const isSelf = member._id === currentUserId;
              return (
                <div key={member._id} className="modal-member-row static">
                  <Avatar name={member.name} isOnline={member.isOnline} size="sm" />
                  <div className="modal-member-info">
                    <span className="modal-member-name">
                      {isSelf ? `${member.name} (You)` : member.name}
                    </span>
                    <span className="modal-member-email">{member.email}</span>
                  </div>

                  {memberIsAdmin && (
                    <span className="admin-badge" title="Group Admin">
                      <Shield size={12} /> Admin
                    </span>
                  )}

                  {isAdmin && !memberIsAdmin && (
                    <button
                      type="button"
                      className="icon-btn danger"
                      onClick={() => handleRemove(member._id)}
                      disabled={busy}
                      title="Remove member"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {isAdmin ? (
            <div className="modal-footer">
              <button
                type="button"
                className="btn-danger"
                onClick={handleDeleteGroup}
                disabled={busy}
              >
                <Trash2 size={16} />
                <span>Delete Group</span>
              </button>
            </div>
          ) : (
            <div className="modal-footer">
              <button
                type="button"
                className="btn-danger"
                onClick={() => handleRemove(currentUserId)}
                disabled={busy}
              >
                <LogOut size={16} />
                <span>Leave Group</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
