"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { localizeTimes } from "@/lib/utils/agent-text";

export function ToolCallBlock({
  label,
  data,
}: {
  label: string;
  data: unknown;
}) {
  const [copied, setCopied] = useState(false);
  const json = localizeTimes(JSON.stringify(data, null, 2));

  async function handleCopy() {
    await navigator.clipboard.writeText(json);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const Icon = copied ? Check : Copy;
  return (
    <div className="mt-2">
      <div className="flex items-center justify-between">
        <span className="font-medium">{label}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Salin ${label.toLowerCase()}`}
          className="flex h-8 items-center gap-1 rounded-full px-2 text-ink-soft hover:text-ink"
        >
          <Icon className="h-3 w-3" aria-hidden />
          {copied ? "Tersalin" : "Salin"}
        </button>
      </div>
      <pre className="max-h-48 overflow-auto rounded-xl bg-neutral-100 p-3 font-mono text-xs">
        {json}
      </pre>
    </div>
  );
}
