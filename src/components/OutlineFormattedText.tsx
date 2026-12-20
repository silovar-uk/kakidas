import { outlineEmphasisSegments, splitOutlineHeading } from "../lib/outlineEmphasis.js";

function renderEmphasis(text: string) {
  return outlineEmphasisSegments(text).map((part, i) =>
    part.emphasized
      ? <strong key={i} className="outline__red-bold">{part.text}</strong>
      : <span key={i}>{part.text}</span>
  );
}

/** Render the stored source without changing the row's numbering or parent/child relationship. */
export function OutlineFormattedText({ source }: { source: string }) {
  const { level, heading, rest } = splitOutlineHeading(source);
  if (level === null) return <>{renderEmphasis(source)}</>;
  return <>
    <span className="outline__markdown-heading" data-level={level}>{renderEmphasis(heading)}</span>
    {renderEmphasis(rest)}
  </>;
}
