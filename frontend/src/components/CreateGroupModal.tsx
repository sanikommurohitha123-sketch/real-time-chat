import { useState } from "react";
import { X } from "lucide-react";
import type { User } from "../types/chat";
import { Avatar } from "./Avatar";

interface CreateGroupModalProps {
  isOpen: boolean;
  users: User[];
  onClose: () => void;
  onCreate: (name: string, description: string, members: string[]) => Promise<void>;
}

export function CreateGroupModal({
  isOpen,
  users,
  onClose,
  onCreate
}: CreateGroupModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");

  if (!isOpen) return null;

  const filteredUsers = users.filter((u) => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return true;
    return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  const toggleMember = (userId: string) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError("");

    if (name.trim().length < 2) {
      setLocalError("Group name must be at least 2 characters.");
      return;
    }

    setSubmitting(true);
    try {
      await onCreate(name.trim(), description.trim(), selectedIds);
      setName("");
      setDescription("");
      setSelectedIds([]);
      setMemberSearch("");
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Unable to create group";
      setLocalError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Create New Group</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          {localError && <div className="inline-error">{localError}</div>}

          <label className="field-label">Group Name *</label>
          <input
            type="text"
            className="modal-input"
            placeholder="e.g. Engineering Team"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <label className="field-label">Description (optional)</label>
          <input
            type="text"
            className="modal-input"
            placeholder="What is this group about?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <label className="field-label">
            Add Members ({selectedIds.length} selected)
          </label>
          <input
            type="text"
            className="modal-input search-small"
            placeholder="Filter contacts..."
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
          />

          <div className="modal-member-list">
            {filteredUsers.length === 0 ? (
              <p className="empty-hint">No matching contacts found.</p>
            ) : (
              filteredUsers.map((user) => (
                <label key={user._id} className="modal-member-row">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(user._id)}
                    onChange={() => toggleMember(user._id)}
                  />
                  <Avatar name={user.name} isOnline={user.isOnline} size="sm" />
                  <div className="modal-member-info">
                    <span className="modal-member-name">{user.name}</span>
                    <span className="modal-member-email">{user.email}</span>
                  </div>
                </label>
              ))
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? "Creating..." : "Create Group"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
