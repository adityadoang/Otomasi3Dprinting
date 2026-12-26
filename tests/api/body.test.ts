import { describe, expect, it } from "vitest";
import { readForm, readJson } from "@/lib/api/body";

const post = (body: BodyInit, headers?: HeadersInit) =>
  new Request("http://localhost/api", {
    method: "POST",
    body,
    headers,
    duplex: "half",
  } as RequestInit);

/** Kiriman tanpa content-length, dipotong 64 KB. */
function stream(totalBytes: number) {
  let sent = 0;
  return new ReadableStream({
    pull(controller) {
      if (sent >= totalBytes) {
        controller.close();
        return;
      }
      sent += 65_536;
      controller.enqueue(new Uint8Array(65_536).fill(97));
    },
  });
}

describe("Batas ukuran kiriman", () => {
  it("membaca JSON biasa dan menolak yang rusak", async () => {
    expect(await readJson(post('{"nama":"é"}'))).toEqual({ nama: "é" });
    await expect(readJson(post("{rusak"))).rejects.toBeInstanceOf(SyntaxError);
    await expect(readJson(post(""))).rejects.toBeInstanceOf(SyntaxError);
  });

  it("menolak JSON di atas 1 MB, dengan atau tanpa content-length", async () => {
    await expect(
      readJson(post("{}", { "content-length": "2000000" }))
    ).rejects.toMatchObject({ statusCode: 413 });
    await expect(readJson(post(stream(2_000_000)))).rejects.toMatchObject({
      statusCode: 413,
    });
  });

  it("menerima file 20 MB dan menolak yang lebih besar", async () => {
    const form = async (bytes: number) => {
      const data = new FormData();
      data.append("file", new File([new Uint8Array(bytes)], "a.stl"));
      const encoded = new Response(data);
      return post(await encoded.arrayBuffer(), {
        "content-type": encoded.headers.get("content-type")!,
      });
    };
    const file = (await readForm(await form(20 * 1024 * 1024))).get(
      "file"
    ) as File;
    expect([file.name, file.size]).toEqual(["a.stl", 20 * 1024 * 1024]);
    await expect(readForm(await form(21 * 1024 * 1024))).rejects.toMatchObject({
      statusCode: 413,
    });
  });
});
