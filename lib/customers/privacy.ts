import { isDemoModeEnabled } from "@/lib/env";

type CustomerIdentity = {
  name: string;
  contact?: string;
  is_synthetic: boolean;
};

function shortName(name: string): string {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  const initials = rest.map((word) => `${word[0].toUpperCase()}.`);
  return [first, ...initials].join(" ");
}

function maskContact(contact: string): string {
  const digits = contact.replace(/\D/g, "");
  return digits.length < 8
    ? "Disamarkan"
    : `${digits.slice(0, 4)} •••• ${digits.slice(-2)}`;
}

/** Rekening pengembalian ikut disamarkan dengan aturan yang sama. */
export function refundForSeller<
  T extends { account_no: string | null; holder_name: string | null },
>(refund: T, customer: { is_synthetic: boolean }): T {
  if (customer.is_synthetic || !isDemoModeEnabled()) {
    return refund;
  }
  return {
    ...refund,
    account_no: refund.account_no && `•••• ${refund.account_no.slice(-4)}`,
    holder_name: refund.holder_name && shortName(refund.holder_name),
  };
}

/**
 * Di mode demo, akun penjual dipakai bersama. Identitas orang yang mendaftar
 * sendiri disamarkan di server supaya tidak terkirim ke browser penjual.
 */
export function forSeller<T extends CustomerIdentity>(customer: T): T {
  if (customer.is_synthetic || !isDemoModeEnabled()) {
    return customer;
  }
  return {
    ...customer,
    name: shortName(customer.name),
    ...(customer.contact === undefined
      ? {}
      : { contact: maskContact(customer.contact) }),
  };
}
