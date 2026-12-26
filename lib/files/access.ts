import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { toStoredUrl } from "@/lib/storage";

type Viewer = Pick<CurrentUser, "id" | "role" | "customer_id">;

// File turunan satu model: GLB, pratinjau, dan gambar acuannya.
const RELATED_URL_KEYS = [
  "glb_url",
  "preview_image_url",
  "reference_image_url",
];

function notFound() {
  // Sama dengan file yang tidak ada, supaya keberadaannya tidak bocor.
  return new AppError(ERROR_CODES.NOT_FOUND, "File tidak ditemukan.", 404);
}

function ownedBy(viewer: Viewer): Prisma.ModelFileWhereInput {
  return {
    OR: [
      { uploaded_by_id: viewer.id },
      ...(viewer.customer_id
        ? [{ orders: { some: { customer_id: viewer.customer_id } } }]
        : []),
    ],
  };
}

/** Penjual boleh membuka semua file; pembeli hanya miliknya sendiri. */
export async function assertCanReadFile(viewer: Viewer, storedName: string) {
  if (viewer.role === "SELLER") {
    return;
  }
  // Pesanan lama masih mencatat alamat /uploads/.
  const urls = [toStoredUrl(storedName), `/uploads/${storedName}`];
  const owned = await db.modelFile.count({
    where: {
      AND: [
        ownedBy(viewer),
        {
          OR: [
            { storage_path: { in: urls } },
            ...RELATED_URL_KEYS.flatMap((key) =>
              urls.map((url) => ({
                geometry_metadata: { path: [key], equals: url },
              })),
            ),
          ],
        },
      ],
    },
  });
  if (owned === 0) {
    throw notFound();
  }
}

export async function assertCanUseModelFile(viewer: Viewer, fileId: string) {
  if (viewer.role === "SELLER") {
    return;
  }
  const owned = await db.modelFile.count({
    where: { AND: [{ id: fileId }, ownedBy(viewer)] },
  });
  if (owned === 0) {
    throw notFound();
  }
}

/** Mencatat pemilik model yang baru dibuat. Pemilik yang sudah ada tidak diganti. */
export async function claimModelFile(fileId: string, userId: string) {
  await db.modelFile.updateMany({
    where: { id: fileId, uploaded_by_id: null },
    data: { uploaded_by_id: userId },
  });
}
