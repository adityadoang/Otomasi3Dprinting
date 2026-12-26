"use client";

import { useRef, useState } from "react";
import { FileBox, Upload } from "lucide-react";
import { pillOutline } from "@/components/shared/ui";
import { MAX_UPLOAD_BYTES } from "@/lib/files/limits";
import { cn } from "@/lib/utils";

function validateModelFile(file: File): string | null {
  if (!/\.(stl|obj)$/i.test(file.name)) {
    return "Format file tidak didukung. Unggah file .stl atau .obj.";
  }
  if (file.size <= 0) {
    return "File model 3D kosong.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "Ukuran file melebihi 20 MB.";
  }
  return null;
}

function formatSize(bytes: number): string {
  const megabytes = bytes / 1024 / 1024;
  return megabytes >= 1
    ? `${megabytes.toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
}

export function FileUploader({
  file,
  onFileSelect,
}: {
  file: File | null;
  onFileSelect: (file: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleCandidate(candidate: File | undefined) {
    if (!candidate) {
      return;
    }
    const problem = validateModelFile(candidate);
    setError(problem);
    onFileSelect(problem ? null : candidate);
  }

  return (
    <div className="space-y-2">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          handleCandidate(event.dataTransfer.files[0]);
        }}
        className={cn(
          "flex flex-wrap items-center gap-4 rounded-xl border border-dashed p-5 transition-colors",
          isDragging ? "border-ink bg-neutral-200" : "bg-neutral-100",
          file ? "border-transparent" : "border-neutral-400"
        )}
      >
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white"
          aria-hidden
        >
          {file ? (
            <FileBox className="h-5 w-5" strokeWidth={1.5} />
          ) : (
            <Upload className="h-5 w-5" strokeWidth={1.5} />
          )}
        </span>
        <div className="min-w-0 flex-1 basis-40">
          <p className="truncate text-sm font-semibold">
            {file ? file.name : "Seret file 3D ke sini"}
          </p>
          <p className="mt-0.5 text-xs text-neutral-600">
            {file
              ? formatSize(file.size)
              : "Format .stl atau .obj, paling besar 20 MB"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className={cn(pillOutline, "min-h-10")}
        >
          {file ? "Ganti file" : "Pilih file"}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".stl,.obj"
          aria-label="File 3D"
          tabIndex={-1}
          className="hidden"
          onChange={(event) => {
            handleCandidate(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
      {error && (
        <p className="text-xs font-medium text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
