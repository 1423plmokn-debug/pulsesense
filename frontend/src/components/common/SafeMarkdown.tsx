import React from "react";

interface SafeMarkdownProps {
  content: string;
  className?: string;
}

function renderInline(text: string): React.ReactNode[] {
  // Parse **bold** and `code` spans safely without dangerouslySetInnerHTML
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={idx}
          className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-coral-600"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

export const SafeMarkdown: React.FC<SafeMarkdownProps> = ({
  content,
  className = "",
}) => {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const ListTag = isOrdered ? "ol" : "ul";
    blocks.push(
      <ListTag
        key={`${keyPrefix}-list`}
        className={`my-2 space-y-1 ps-5 text-xs leading-relaxed text-slate-700 sm:text-[13px] ${
          isOrdered ? "list-decimal" : "list-disc"
        }`}
      >
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInline(item.text)}</li>
        ))}
      </ListTag>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`empty-${idx}`);
      return;
    }

    if (line.startsWith("### ")) {
      flushList(`h3-${idx}`);
      blocks.push(
        <h4 key={idx} className="mt-3 text-xs font-extrabold text-slate-900 sm:text-sm">
          {renderInline(line.slice(4))}
        </h4>,
      );
      return;
    }

    if (line.startsWith("## ")) {
      flushList(`h2-${idx}`);
      blocks.push(
        <h3 key={idx} className="mt-3.5 text-sm font-extrabold text-slate-900">
          {renderInline(line.slice(3))}
        </h3>,
      );
      return;
    }

    if (line.startsWith("# ")) {
      flushList(`h1-${idx}`);
      blocks.push(
        <h2 key={idx} className="mt-3.5 text-base font-extrabold text-slate-900">
          {renderInline(line.slice(2))}
        </h2>,
      );
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      if (listItems.length > 0 && listItems[0].ordered) {
        flushList(`sw-${idx}`);
      }
      listItems.push({ ordered: false, text: bulletMatch[1] });
      return;
    }

    const numMatch = line.match(/^\d+[.)]\s+(.*)$/);
    if (numMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) {
        flushList(`sw-${idx}`);
      }
      listItems.push({ ordered: true, text: numMatch[1] });
      return;
    }

    flushList(`p-${idx}`);
    blocks.push(
      <p key={idx} className="my-1.5 text-xs leading-relaxed text-slate-700 sm:text-[13px]">
        {renderInline(line)}
      </p>,
    );
  });

  flushList("end");

  return <div className={className}>{blocks}</div>;
};
