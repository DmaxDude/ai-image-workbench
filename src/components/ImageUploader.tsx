import React from "react";
import type { ImageState } from "../types/index";

interface Props {
  imageState: ImageState;
  setImageState: React.Dispatch<React.SetStateAction<ImageState>>;
}

const ImageUploader: React.FC<Props> = ({ imageState, setImageState }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const nextPreview = URL.createObjectURL(file);
    setImageState((prev) => {
      if (prev.preview) {
        URL.revokeObjectURL(prev.preview);
      }

      return {
        file,
        preview: nextPreview
      };
    });
  };

  return (
    <div className="grid gap-3">
      <label
        className="inline-flex w-fit cursor-pointer flex-col gap-0.5 rounded-xl bg-gradient-to-br from-slate-800 to-slate-600 px-4 py-2.5 text-white shadow-lg shadow-slate-900/25 transition hover:-translate-y-0.5"
        htmlFor="image-file-input"
      >
        <span className="text-sm font-semibold">Choose image</span>
        <span className="text-[11px] tracking-wide text-white/85 uppercase">JPG, PNG, WEBP</span>
      </label>
      <input
        id="image-file-input"
        className="sr-only"
        type="file"
        accept="image/*"
        onChange={handleChange}
      />

      <p className="text-sm text-slate-600 break-all">
        {imageState.file ? imageState.file.name : "No file selected"}
      </p>

      {imageState.preview && (
        <div className="aspect-[4/3] w-full rounded-2xl border border-slate-900/10 bg-gradient-to-br from-emerald-600/12 to-amber-500/15 p-2">
          <img
            id="input-image"
            className="h-full w-full rounded-xl object-cover"
            src={imageState.preview}
            alt="Uploaded preview"
          />
        </div>
      )}
    </div>
  );
};

export default ImageUploader;
