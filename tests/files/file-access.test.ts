import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  assertCanReadFile,
  assertCanUseModelFile,
  claimModelFile,
} from "@/lib/files/access";
import { registerStoredModelFile } from "@/lib/files/upload-file";
import { newStoredName, toStoredUrl } from "@/lib/storage";

describe.skipIf(!process.env.DATABASE_URL)("Akses file 3D", () => {
  const stl = newStoredName(".stl");
  const preview = newStoredName(".png", "-preview");
  const emails = ["file-a@printflow.test", "file-b@printflow.test"];
  let owner: { id: string; role: "BUYER"; customer_id: string | null };
  let other: typeof owner;
  let fileId: string;

  beforeAll(async () => {
    const [a, b] = await Promise.all(
      emails.map((email) =>
        db.user.create({
          data: {
            name: "Uji",
            email,
            password_hash: "x",
            customer: { create: { name: "Uji file", contact: "0800" } },
          },
        })
      )
    );
    owner = { id: a.id, role: "BUYER", customer_id: a.customer_id };
    other = { id: b.id, role: "BUYER", customer_id: b.customer_id };
    const file = await db.modelFile.create({
      data: {
        original_name: "uji.stl",
        storage_path: toStoredUrl(stl),
        file_format: "stl-binary",
        size_bytes: 1,
        geometry_metadata: { preview_image_url: toStoredUrl(preview) },
      },
    });
    fileId = file.id;
    await claimModelFile(fileId, owner.id);
  });

  afterAll(async () => {
    await db.modelFile.deleteMany({ where: { id: fileId } });
    await db.user.deleteMany({ where: { email: { in: emails } } });
    await db.customer.deleteMany({
      where: { id: { in: [owner.customer_id!, other.customer_id!] } },
    });
  });

  it("pemilik dan penjual bisa membuka file beserta pratinjaunya", async () => {
    await assertCanReadFile(owner, stl);
    await assertCanReadFile(owner, preview);
    await assertCanUseModelFile(owner, fileId);
    await assertCanReadFile({ id: "x", role: "SELLER", customer_id: null }, stl);
  });

  it("pembeli lain mendapat jawaban yang sama dengan file yang tidak ada", async () => {
    const missing = newStoredName(".stl");
    for (const name of [stl, preview, missing]) {
      await expect(assertCanReadFile(other, name)).rejects.toMatchObject({
        statusCode: 404,
      });
    }
    await expect(assertCanUseModelFile(other, fileId)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("file yang sudah terdaftar tidak bisa diklaim akun lain", async () => {
    await claimModelFile(fileId, other.id);
    await expect(assertCanReadFile(other, stl)).rejects.toThrow();
    await expect(
      registerStoredModelFile(stl, "curian.stl", other.id)
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
