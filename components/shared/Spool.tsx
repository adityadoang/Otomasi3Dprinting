import Image from "next/image";

const PHOTOS: Record<string, string> = {
  hitam: "spool-hitam",
  putih: "spool-putih",
  merah: "spool-merah",
  oranye: "spool-oranye",
  biru: "spool-biru",
  transparan: "spool-transparan",
  "abu-abu": "spool-abu",
};

/** Gulungan filamen; warna yang belum punya gambar memakai gambar vektor. */
export function Spool({
  material,
  colorName,
  colorHex,
  size,
}: {
  material: string;
  colorName: string;
  colorHex: string;
  size: number;
}) {
  const photo =
    material === "RESIN_STD" ? "resin-abu" : PHOTOS[colorName.toLowerCase()];
  if (photo) {
    return (
      <Image
        src={`/landing/${photo}.webp`}
        alt=""
        width={size}
        height={size}
        className="object-contain"
      />
    );
  }
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden>
      <circle cx="20" cy="20" r="14" fill="#73737a" />
      <circle cx="20" cy="20" r="10" fill={colorHex} />
      <circle cx="20" cy="20" r="4" fill="#52525b" />
    </svg>
  );
}
