import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/shared/Logo";
import { pillOutline } from "@/components/shared/ui";
import { cn } from "@/lib/utils";

/** Tata letak dua sisi untuk halaman masuk dan daftar. */
export function AuthFrame({
  title,
  description,
  asideTitle,
  asideText,
  switchText,
  switchLabel,
  switchHref,
  children,
}: {
  title: string;
  description: string;
  asideTitle: string;
  asideText: string;
  switchText: string;
  switchLabel: string;
  switchHref: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[47fr_53fr]">
      <div className="relative m-4 hidden overflow-hidden rounded-[20px] bg-neutral-100 lg:block">
        <Image
          src="/landing/hero.webp"
          alt=""
          fill
          priority
          sizes="47vw"
          className="object-cover object-[86%_50%]"
        />
        <div className="relative p-10">
          <p className="text-2xl font-semibold tracking-tight">
            {asideTitle}
          </p>
          <p className="mt-2 text-sm text-neutral-700">{asideText}</p>
        </div>
      </div>
      <div className="flex flex-col px-4 sm:px-10">
        <header className="flex h-20 items-center justify-between gap-4">
          <Link href="/" aria-label="PrintFlow, ke beranda">
            <Logo />
          </Link>
          <p className="flex items-center gap-3 text-sm text-neutral-600">
            <span className="max-sm:sr-only">{switchText}</span>
            <Link
              href={switchHref}
              className={cn(pillOutline, "min-h-10 whitespace-nowrap")}
            >
              {switchLabel}
            </Link>
          </p>
        </header>
        <div className="mx-auto my-auto w-full max-w-[440px] py-8">
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm text-neutral-600">{description}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
