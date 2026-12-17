"use client";

import { useRef, useState } from "react";
import { FileBox, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MAX_BYTES = 20 * 1024 * 1024;

function validateModelFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".stl") && !lower.endsWith(".obj")) {
    return "Format file tidak didukung. Harap unggah file .stl atau .obj.";
  }
  if (file.size <= 0) {
    return "File model 3D kosong.";
  }
  if (file.size > MAX_BYTES) {
    return "Ukuran file melebihi batas maksimum 20 MB.";
  }
  return null;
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function handleCandidate(candidate: File | undefined) {
    if (!candidate) {
      return;
    }
    const validationError = validateModelFile(candidate);
    if (validationError) {
      setErrorMsg(validationError);
      onFileSelect(null);
      return;
    }
    setErrorMsg(null);
    onFileSelect(candidate);
  }

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleCandidate(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition-colors",
          isDragging
            ? "border-sky-500 bg-sky-50"
            : "border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50"
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".stl,.obj"
          className="hidden"
          onChange={(e) => {
            handleCandidate(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <UploadCloud className="h-8 w-8 text-slate-400" />
        <p className="mt-2 text-sm font-medium text-slate-700">
          Seret &amp; lepas file model 3D di sini, atau klik untuk memilih
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Mendukung format .stl (ASCII/Binary) dan .obj • Maksimum 20 MB
        </p>
      </div>

      {file && (
        <div className="flex items-center justify-between rounded-md border bg-white px-3 py-2 text-sm">
          <div className="flex items-center gap-2 overflow-hidden">
            <FileBox className="h-4 w-4 shrink-0 text-sky-600" />
            <span className="truncate font-medium text-slate-800">
              {file.name}
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">
              ({(file.size / 1024).toFixed(1)} KB)
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => {
              onFileSelect(null);
              setErrorMsg(null);
            }}
            aria-label="Hapus file"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {errorMsg && (
        <p className="text-xs font-medium text-red-600" role="alert">
          {errorMsg}
        </p>
      )}
    </div>
  );
}
