import type { ReactNode } from "react";

/**
 * Approved copy carries inline markdown — [label](/path/) links and **bold** —
 * which a bare expression would print as visible brackets. Every page renders
 * its frozen prose through this one helper.
 */
export function renderCopy(text: string): ReactNode {
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
  const parts: ReactNode[] = [];
  let last = 0;
  let key = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[1] !== undefined) {
      parts.push(
        <a key={`l${key++}`} href={match[2]}>
          {match[1]}
        </a>,
      );
    } else {
      parts.push(<strong key={`b${key++}`}>{match[3]}</strong>);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
