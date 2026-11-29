"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Upload, Utensils, X, Loader2, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { FileObject } from "@supabase/storage-js";

interface IconSelectProps extends React.ComponentPropsWithoutRef<"div"> {
  value?: string | null;
  onSelectionChange?: (selectedUrl: string) => void;
}

const MAX_RAW_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const ICON_SIZE_PX = 128;
const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
]);

const supabase = createClient();

async function compressIconToCanvas(file: File): Promise<{ blob: Blob; dataUrl: string; ext: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read image file."));
      el.src = objectUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = ICON_SIZE_PX;
    canvas.height = ICON_SIZE_PX;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available.");

    ctx.clearRect(0, 0, ICON_SIZE_PX, ICON_SIZE_PX);
    const scale = Math.min(ICON_SIZE_PX / img.width, ICON_SIZE_PX / img.height, 1);
    const drawW = Math.round(img.width * scale);
    const drawH = Math.round(img.height * scale);
    const offsetX = Math.round((ICON_SIZE_PX - drawW) / 2);
    const offsetY = Math.round((ICON_SIZE_PX - drawH) / 2);
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

    // Prefer compact WebP, fall back to PNG if unsupported
    let dataUrl = canvas.toDataURL("image/webp", 0.85);
    let mime = "image/webp";
    let ext = "webp";
    if (!dataUrl.startsWith("data:image/webp")) {
      dataUrl = canvas.toDataURL("image/png");
      mime = "image/png";
      ext = "png";
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Could not encode icon."))),
        mime,
        0.85
      );
    });

    return { blob, dataUrl, ext };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function IconSelect({
  value,
  onSelectionChange,
  className,
  ...props
}: IconSelectProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedUrl, setSelectedUrl] = useState<string>(value || "");
  const [galleryFiles, setGalleryFiles] = useState<FileObject[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showGallery, setShowGallery] = useState(false);

  useEffect(() => {
    setSelectedUrl(value || "");
  }, [value]);

  useEffect(() => {
    let cancelled = false;
    const fetchImages = async () => {
      try {
        const { data } = await supabase.storage.from("foodPhotos").list("", {
          limit: 60,
          offset: 0,
        });
        if (!cancelled && Array.isArray(data)) {
          setGalleryFiles(data.filter((f) => Boolean(f.name) && !f.name.startsWith(".")));
        }
      } catch {
        // Gallery is optional; user can always upload directly
      }
    };
    void fetchImages();
    return () => {
      cancelled = true;
    };
  }, []);

  const applyIcon = (url: string) => {
    setSelectedUrl(url);
    setUploadError(null);
    onSelectionChange?.(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setUploadError("Please select a PNG, JPG, WebP, or SVG image.");
      return;
    }
    if (file.size > MAX_RAW_FILE_BYTES) {
      setUploadError("Image must be 2 MB or smaller.");
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const { blob, dataUrl, ext } = await compressIconToCanvas(file);

      // Try uploading to Supabase Storage first; fall back seamlessly to compressed data URL
      const filePath = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: storageError } = await supabase.storage
        .from("foodPhotos")
        .upload(filePath, blob, {
          contentType: blob.type || `image/${ext}`,
          upsert: false,
        });

      if (!storageError && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        const publicUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/foodPhotos/${filePath}`;
        applyIcon(publicUrl);
      } else {
        if (dataUrl.length > 58000) {
          throw new Error("Compressed icon is too large. Please try a simpler image.");
        }
        applyIcon(dataUrl);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Could not upload icon.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className={cn("space-y-3", className)} {...props}>
      <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-3">
        {/* Preview */}
        <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card">
          {selectedUrl ? (
            <Image
              src={selectedUrl}
              alt="Food icon preview"
              width={56}
              height={56}
              unoptimized
              className="h-12 w-12 object-contain"
            />
          ) : (
            <Utensils className="h-6 w-6 text-muted-foreground/70" />
          )}
        </div>

        {/* Upload / Remove Actions */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
              aria-label="Upload food icon"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              ) : (
                <Upload className="h-3.5 w-3.5 text-primary" />
              )}
              {uploading ? "Uploading..." : selectedUrl ? "Change icon" : "Upload icon"}
            </button>

            {selectedUrl && (
              <button
                type="button"
                disabled={uploading}
                onClick={() => applyIcon("")}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive"
              >
                <X className="h-3.5 w-3.5" />
                Remove
              </button>
            )}

            {galleryFiles.length > 0 && (
              <button
                type="button"
                onClick={() => setShowGallery((prev) => !prev)}
                className="text-xs font-medium text-primary hover:underline"
              >
                {showGallery ? "Hide gallery" : `Choose from gallery (${galleryFiles.length})`}
              </button>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            PNG, JPG, WebP, or SVG · Max 2 MB
          </p>
        </div>
      </div>

      {uploadError && (
        <p className="text-xs font-medium text-destructive">{uploadError}</p>
      )}

      {showGallery && galleryFiles.length > 0 && (
        <div className="grid max-h-44 grid-cols-4 gap-2 overflow-y-auto rounded-xl border border-border bg-background p-2.5 sm:grid-cols-5">
          {galleryFiles.map((file, index) => {
            const imageUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/foodPhotos/${file.name}`;
            const isSelected = selectedUrl === imageUrl;
            return (
              <button
                key={file.id || index}
                type="button"
                onClick={() => applyIcon(isSelected ? "" : imageUrl)}
                className={cn(
                  "relative flex flex-col items-center gap-1 rounded-lg border p-2 text-center transition-colors",
                  isSelected
                    ? "border-primary bg-primary/10"
                    : "border-border bg-card hover:border-primary/40 hover:bg-muted/40"
                )}
              >
                {isSelected && (
                  <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-2.5 w-2.5" />
                  </span>
                )}
                <Image
                  src={imageUrl}
                  alt={file.name}
                  width={40}
                  height={40}
                  unoptimized
                  className="h-10 w-10 object-contain"
                />
                <span className="w-full truncate text-[10px] text-muted-foreground">
                  {file.name}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
