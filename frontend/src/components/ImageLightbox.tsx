import { Download, X } from "lucide-react";
import { useEffect } from "react";

interface ImageLightboxProps {
  imageUrl: string | null;
  fileName?: string;
  onClose: () => void;
}

export function ImageLightbox({ imageUrl, fileName, onClose }: ImageLightboxProps) {
  useEffect(() => {
    if (!imageUrl) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [imageUrl, onClose]);

  if (!imageUrl) return null;

  return (
    <div className="modal-backdrop lightbox-backdrop" onClick={onClose}>
      <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox-toolbar">
          <span className="lightbox-title">{fileName || "Image preview"}</span>
          <div className="lightbox-actions">
            <a
              href={imageUrl}
              download={fileName || "image"}
              target="_blank"
              rel="noreferrer"
              className="icon-btn light"
              title="Download image"
            >
              <Download size={18} />
            </a>
            <button
              type="button"
              className="icon-btn light"
              onClick={onClose}
              title="Close preview"
            >
              <X size={20} />
            </button>
          </div>
        </div>
        <img src={imageUrl} alt={fileName || "Preview"} className="lightbox-image" />
      </div>
    </div>
  );
}
