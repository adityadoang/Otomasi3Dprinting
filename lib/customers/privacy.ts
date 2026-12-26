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
