"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Spool } from "@/components/shared/Spool";
import { Fact, Panel, pillOutline } from "@/components/shared/ui";
import { cn } from "@/lib/utils";
import { FINISHING_LABEL, MATERIAL_LABEL } from "@/lib/utils/labels";
import { Model3DViewer, type ViewerModelFormat } from "./Model3DViewer";
import type { OrderDetailData } from "./OrderDetailWorkspace";

type GeometryView = {
  triangle_count?: number;
  volume_cm3?: number;
  bounding_box_mm?: { x: number; y: number; z: number };
  is_watertight?: boolean;
  source?: string;
  engine_label?: string;
  sculta_pipe?: string;
  glb_url?: string | null;
  preview_image_url?: string | null;
  reference_image_url?: string | null;
};

const AI_SOURCES = ["sculta_ai", "hunyuan3d_hf", "triposg_hf"];

function viewerTarget(
  file: NonNullable<OrderDetailData["model_file"]>,
  geometry: GeometryView | null
): { url: string; format: ViewerModelFormat } | null {
  if (geometry?.glb_url) {
    return { url: geometry.glb_url, format: "glb" };
  }
  if (!file.storage_path) {
    return null;
  }
  const isObj =
    file.file_format === "obj" ||
    file.original_name.toLowerCase().endsWith(".obj");
  return { url: file.storage_path, format: isObj ? "obj" : "stl" };
}

export function ModelPanel({ order }: { order: OrderDetailData }) {
  const [showImage, setShowImage] = useState(false);
  const file = order.model_file;
  const geometry = (file?.geometry_metadata ?? null) as GeometryView | null;
  const target = file && viewerTarget(file, geometry);
  const box = geometry?.bounding_box_mm;
  const madeByAi = AI_SOURCES.includes(geometry?.source ?? "");
  const preview = geometry?.preview_image_url;

  return (
    <Panel className="p-2 sm:p-2">
      {preview && (showImage || !target) ? (
        // eslint-disable-next-line @next/next/no-img-element -- berkas privat lewat API
        <img
          src={preview}
          alt="Model dari empat sudut"
          className="h-72 w-full rounded-xl bg-neutral-100 object-contain sm:h-96"
        />
      ) : target ? (
        <Model3DViewer
          url={target.url}
          format={target.format}
          color={order.filament?.color_hex}
          heightClassName="h-72 sm:h-96"
        />
      ) : (
        <p className="flex h-48 items-center justify-center rounded-xl bg-neutral-100 p-6 text-center text-sm text-neutral-600">
          Pesanan ini belum punya file 3D. Agen membuat modelnya dari catatan
          pembeli.
        </p>
      )}

      <div className="space-y-5 p-4">
        {file && (
          <div className="flex flex-wrap items-center gap-2">
            {file.storage_path && (
              <a
                href={file.storage_path}
                download={file.original_name}
                className={cn(pillOutline, "min-h-9 px-4")}
              >
                <Download className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                Unduh file
              </a>
            )}
            {preview && target && (
              <button
                type="button"
                onClick={() => setShowImage((prev) => !prev)}
                className={cn(pillOutline, "min-h-9 px-4")}
              >
                {showImage ? "Lihat 3D" : "Lihat empat sudut"}
              </button>
            )}
            <span className="text-xs text-ink-soft">
              {file.file_format.split("_")[0].toUpperCase()},{" "}
              {Math.ceil(file.size_bytes / 1024).toLocaleString("id-ID")} KB
              {madeByAi &&
                `, dibuat AI${geometry?.engine_label ? ` (${geometry.engine_label})` : ""}`}
            </span>
          </div>
        )}

        {geometry ? (
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Fact label="Dimensi">
              {box
                ? `${[box.x, box.y, box.z].map((v) => Math.round(v)).join(" × ")} mm`
                : "Belum diukur"}
            </Fact>
            <Fact label="Volume per buah">
              {geometry.volume_cm3?.toLocaleString("id-ID") ?? "?"} cm³
            </Fact>
            <Fact label="Jumlah segitiga">
              {geometry.triangle_count?.toLocaleString("id-ID") ?? "?"}
            </Fact>
            <Fact label="Kondisi mesh">
              {geometry.is_watertight ? "Tertutup rapat" : "Ada celah"}
            </Fact>
          </dl>
        ) : (
          file && (
            <p className="text-sm text-neutral-600">
              Ukuran dan volumenya dihitung saat agen dijalankan.
            </p>
          )
        )}
        {geometry?.is_watertight === false && (
          <p className="rounded-xl bg-amber-100 p-3 text-sm text-amber-900">
            Mesh model ini punya celah, jadi volumenya hanya perkiraan. Periksa
            di slicer sebelum menyetujui.
          </p>
        )}

        <div className="grid gap-5 border-t pt-5 sm:grid-cols-2">
          <div className="flex items-center gap-4">
            <Spool
              material={order.material_code}
              colorName={order.color_name}
              colorHex={order.filament?.color_hex ?? "#d4d4d4"}
              size={56}
            />
            <div className="text-sm">
              <p className="font-medium">
                {MATERIAL_LABEL[order.material_code]} {order.color_name}{" "}
                {order.filament?.brand}, {order.quantity} buah
              </p>
              <p className="mt-0.5 text-neutral-600">
                {FINISHING_LABEL[order.post_processing]}
              </p>
              {order.color_request && (
                <p className="mt-0.5 text-neutral-600">
                  Pembeli meminta warna {order.color_request}
                </p>
              )}
            </div>
          </div>
          <dl>
            <Fact label="Catatan pembeli">
              <span className="font-normal whitespace-pre-wrap">
                {order.notes ?? "Tidak ada catatan"}
              </span>
            </Fact>
          </dl>
        </div>

        {geometry?.reference_image_url && (
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element -- berkas privat lewat API */}
            <img
              src={geometry.reference_image_url}
              alt="Foto acuan dari pembeli"
              className="h-56 w-full rounded-xl bg-neutral-100 object-contain"
            />
            <figcaption className="mt-2 text-xs text-ink-soft">
              Foto acuan dari pembeli
            </figcaption>
          </figure>
        )}
        {geometry?.sculta_pipe && (
          <details className="text-sm">
            <summary className="w-fit cursor-pointer text-neutral-600 hover:text-ink">
              Lihat kode modelnya
            </summary>
            <pre className="mt-2 max-h-56 overflow-auto rounded-xl bg-neutral-100 p-4 font-mono text-xs">
              {geometry.sculta_pipe}
            </pre>
          </details>
        )}
      </div>
    </Panel>
  );
}
