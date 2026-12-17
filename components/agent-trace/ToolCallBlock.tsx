"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ToolCallBlock({
  label,
  data,
  tone = "success",
}: {
  label: string;
  data: unknown;
  tone?: "success" | "error";
}) {
  const [copied, setCopied] = useState(false);
  const json = JSON.stringify(data, null, 2);

  async function handleCopy() {
    await navigator.clipboard.writeText(json);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="mt-2">
      <div className="flex items-center justify-between">
        <span
          className={`text-xs font-medium ${
            tone === "error" ? "text-red-600" : "text-muted-foreground"
          }`}
        >
          {label}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={handleCopy}
          className="h-6 gap-1 px-2 text-xs"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-600" />
              <span>Tersalin</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Salin</span>
            </>
          )}
        </Button>
      </div>
      <pre className="mt-1 max-h-48 overflow-x-auto overflow-y-auto rounded-md border bg-slate-950 p-2.5 font-mono text-xs text-slate-100">
        {json}
      </pre>
    </div>
  );
}
