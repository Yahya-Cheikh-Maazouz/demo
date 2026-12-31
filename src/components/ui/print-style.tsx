"use client";

/**
 * The print rules of a page. Next keeps the pages already seen in the document, hidden: their rules
 * stop with them, or a quote opened before a contract would hide the header of the printed contract.
 */
export function PrintStyle({ css }: { css: string }) {
  return (
    <style
      ref={(style) => {
        if (style) style.media = "";
        return () => {
          if (style) style.media = "not all";
        };
      }}
    >
      {css}
    </style>
  );
}
