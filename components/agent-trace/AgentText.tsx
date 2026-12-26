import { Fragment } from "react";
import { readableAgentText } from "@/lib/utils/agent-text";

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`)/;

function Inline({ text }: { text: string }) {
  return text.split(INLINE).map((part, index) =>
    /^(\*\*|__).+\1$/.test(part) ? (
      <strong key={index} className="font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={index}>{part.replace(/^`(.+)`$/, "$1")}</Fragment>
    )
  );
}

/** Teks dari model AI: tebal, judul, dan daftar Markdown, tanpa HTML mentah. */
export function AgentText({ text }: { text: string }) {
  const lines = readableAgentText(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.map((line, index) => {
    const item = line.match(/^([-*•]|\d+\.)\s+(.+)$/);
    if (item) {
      return (
        <span key={index} className="flex gap-1.5">
          <span aria-hidden>{/\d/.test(item[1]) ? item[1] : "•"}</span>
          <span className="min-w-0">
            <Inline text={item[2]} />
          </span>
        </span>
      );
    }
    const heading = line.match(/^#{1,6}\s+(.+)$/);
    return (
      <span key={index} className={heading ? "block font-semibold" : "block"}>
        <Inline text={heading ? heading[1] : line} />
      </span>
    );
  });
}
