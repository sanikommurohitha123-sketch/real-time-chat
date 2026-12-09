import { getInitials } from "../utils/formatters";

interface AvatarProps {
  name?: string;
  isOnline?: boolean;
  isGroup?: boolean;
  size?: "sm" | "md" | "lg";
}

const PALETTE = [
  "#0f766e",
  "#2563eb",
  "#7c3aed",
  "#db2777",
  "#d97706",
  "#059669",
  "#4f46e5",
  "#0284c7"
];

const getColorFromName = (name = ""): string => {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
};

export function Avatar({ name = "?", isOnline, isGroup, size = "md" }: AvatarProps) {
  const bgColor = isGroup ? "#0d9488" : getColorFromName(name);

  return (
    <div
      className={`avatar avatar-${size}`}
      style={{ backgroundColor: bgColor }}
      aria-hidden="true"
    >
      <span>{getInitials(name)}</span>
      {typeof isOnline === "boolean" && !isGroup && (
        <span
          className={`status-dot ${isOnline ? "online" : "offline"}`}
          title={isOnline ? "Online" : "Offline"}
        />
      )}
    </div>
  );
}
