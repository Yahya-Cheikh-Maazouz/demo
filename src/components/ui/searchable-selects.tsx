"use client";

import { Check, Search } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import { cn } from "@/lib/cn";
import { searchIn } from "@/lib/search";

type Opened = { select: HTMLSelectElement; query: string };

const listOf = (target: EventTarget | null) => {
  const select = target instanceof Element ? target.closest("select") : null;
  return select && !select.disabled && !select.multiple && select.size <= 1 ? select : null;
};

/** What the browser does when a choice is made in its own list. */
function choose(select: HTMLSelectElement, index: number) {
  if (index === select.selectedIndex) return;
  select.selectedIndex = index;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * Gives every drop-down list of the app a search field. The <select> stays the control: its look,
 * value, form and `onChange` are untouched, only the list it opens is replaced. Mounted once, in the
 * root layout. Without JavaScript or popovers, the browser's own list opens.
 */
export function SearchableSelects() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const current = useRef<HTMLSelectElement | null>(null);
  useEffect(() => {
    current.current = opened?.select ?? null;
  }, [opened]);

  useEffect(() => {
    if (!("showPopover" in HTMLElement.prototype)) return;
    let dragged = false;
    const open = (event: Event, select: HTMLSelectElement, query = "") => {
      event.preventDefault();
      event.stopPropagation();
      // At once: phones only show their keyboard for a focus given during the tap itself.
      flushSync(() => setOpened(current.current === select ? null : { select, query }));
    };
    const onMouseDown = (event: MouseEvent) => {
      const select = listOf(event.target);
      if (select && event.button === 0) open(event, select);
    };
    const onTouchStart = () => {
      dragged = false;
    };
    const onTouchMove = () => {
      dragged = true;
    };
    const onTouchEnd = (event: TouchEvent) => {
      const select = listOf(event.target);
      if (select && !dragged && event.cancelable) open(event, select);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const select = listOf(event.target);
      if (!select || event.ctrlKey || event.metaKey) return;
      if (["ArrowDown", "ArrowUp", " "].includes(event.key)) open(event, select);
      else if (event.key.length === 1 && !event.altKey) open(event, select, event.key);
    };
    const options = { capture: true };
    document.addEventListener("mousedown", onMouseDown, options);
    document.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
    document.addEventListener("touchmove", onTouchMove, { capture: true, passive: true });
    document.addEventListener("touchend", onTouchEnd, { capture: true, passive: false });
    document.addEventListener("keydown", onKeyDown, options);
    return () => {
      document.removeEventListener("mousedown", onMouseDown, options);
      document.removeEventListener("touchstart", onTouchStart, options);
      document.removeEventListener("touchmove", onTouchMove, options);
      document.removeEventListener("touchend", onTouchEnd, options);
      document.removeEventListener("keydown", onKeyDown, options);
    };
  }, []);

  // Inside the open window when there is one: the rest of the page is inert.
  return opened && createPortal(<Panel {...opened} onClose={() => setOpened(null)} />, opened.select.closest("dialog") ?? document.body);
}

function Panel({ select, query: typed, onClose }: Opened & { onClose: () => void }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(typed);
  const options = useMemo(
    () =>
      [...select.options]
        // « Choisir un moniteur »: a prompt, not a choice.
        .filter((o) => !o.hidden && !(o.disabled && o.value === ""))
        .map((o) => ({ index: o.index, label: o.text, disabled: o.disabled, group: o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : "" })),
    [select],
  );
  const shown = useMemo(
    () => [...new Set(options.map((o) => o.group))].flatMap((group) => searchIn(options.filter((o) => o.group === group), query, (o) => o.label)),
    [options, query],
  );
  const [active, setActive] = useState(() => (typed ? 0 : Math.max(0, shown.findIndex((o) => o.index === select.selectedIndex))));
  // A label may wrap the list: its choices are not part of the name.
  const named = [...(select.labels?.[0]?.childNodes ?? [])].filter((node) => !node.contains(select)).map((node) => node.textContent).join(" ");
  const label = (named.trim() || (select.getAttribute("aria-label") ?? "")).replace(/\*\s*$/, "").trim();

  useLayoutEffect(() => {
    const element = panel.current!;
    const place = () => {
      if (!select.isConnected || select.getClientRects().length === 0) return onClose();
      const rect = select.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      // The height left above a phone's keyboard.
      const height = window.visualViewport?.height ?? window.innerHeight;
      const below = height - rect.bottom - 12;
      const above = rect.top - 12;
      const under = below >= Math.min(260, element.scrollHeight) || below >= above;
      element.style.minWidth = `${Math.min(rect.width, width - 16)}px`;
      element.style.maxHeight = `${Math.max(140, Math.min(340, under ? below : above))}px`;
      element.style.left = `${Math.max(8, Math.min(rect.left, width - element.offsetWidth - 8))}px`;
      element.style.top = `${Math.max(8, under ? rect.bottom + 4 : rect.top - element.offsetHeight - 4)}px`;
    };
    element.showPopover();
    place();
    input.current?.focus({ preventScroll: true });
    const observer = new ResizeObserver(place);
    observer.observe(element);
    const outside = (event: PointerEvent) => {
      // On the list itself, its own press closes it.
      if (event.target !== select && !element.contains(event.target as Node)) onClose();
    };
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", outside, true);
    };
    // Placed once per opening; `onClose` only resets the state above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [select]);

  useEffect(() => {
    document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [id, active, shown]);

  function pick(option: (typeof options)[number] | undefined) {
    if (!option || option.disabled) return;
    onClose();
    select.focus({ preventScroll: true });
    choose(select, option.index);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowDown") setActive((i) => Math.min(i + 1, shown.length - 1));
    else if (event.key === "ArrowUp") setActive((i) => Math.max(i - 1, 0));
    else if (event.key === "Enter") pick(shown[active]);
    else if (event.key === "Escape" || event.key === "Tab") {
      onClose();
      select.focus({ preventScroll: true });
    } else return;
    event.stopPropagation();
    // Tab goes on from the list; Escape must not close the window around it.
    if (event.key !== "Tab") event.preventDefault();
  }

  return (
    <div
      ref={panel}
      popover="manual"
      className="fixed inset-auto m-0 max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border border-line bg-surface p-0 text-ink shadow-raised open:flex"
    >
      <div className="relative shrink-0 border-b border-line p-1.5">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label={label ? `Rechercher : ${label}` : "Rechercher dans la liste"}
          aria-expanded
          aria-autocomplete="list"
          aria-controls={`${id}-list`}
          aria-activedescendant={shown[active] ? `${id}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          // A short list is read at a glance: no phone keyboard over it.
          inputMode={options.length <= 7 ? "none" : undefined}
          placeholder="Rechercher…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-9 w-full rounded-lg bg-subtle pr-3 pl-9 text-base text-ink outline-none placeholder:text-ink-subtle focus:ring-2 focus:ring-brand/30 sm:text-sm"
        />
      </div>
      <ul id={`${id}-list`} role="listbox" aria-label={label || "Choix"} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
        {shown.map((option, i) => [
          option.group && option.group !== shown[i - 1]?.group && (
            <li key={`g-${option.group}`} role="presentation" className="px-3 pt-2 pb-1 text-xs font-bold text-ink-subtle">
              {option.group}
            </li>
          ),
          <li
            key={option.index}
            id={`${id}-${i}`}
            role="option"
            aria-selected={option.index === select.selectedIndex}
            aria-disabled={option.disabled || undefined}
            // The search field keeps the focus.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick(option)}
            onMouseMove={() => setActive(i)}
            className={cn(
              "flex min-h-10 items-center gap-2 rounded-lg px-3 py-1.5 text-sm",
              option.disabled ? "text-ink-subtle" : "cursor-pointer",
              i === active && !option.disabled && "bg-brand-soft",
              option.index === select.selectedIndex && "font-semibold text-brand",
            )}
          >
            <span className="min-w-0 flex-1">{option.label}</span>
            {option.index === select.selectedIndex && <Check className="size-4 shrink-0" aria-hidden />}
          </li>,
        ])}
      </ul>
      <p role="status" className={shown.length > 0 ? "sr-only" : "px-4 pb-3 text-sm text-ink-muted"}>
        {shown.length > 0 ? `${shown.length} choix` : `Aucun résultat pour « ${query.trim()} ».`}
      </p>
    </div>
  );
}
