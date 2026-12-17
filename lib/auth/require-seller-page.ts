import { redirect } from "next/navigation";
import { requirePageUser } from "./current-user";

/** Halaman khusus penjual; pembeli dikembalikan ke pesanannya sendiri. */
export async function requireSellerPage(path: string) {
  const user = await requirePageUser(path);
  if (user.role !== "SELLER") {
    redirect("/orders");
  }
  return user;
}
