// Focus after an action removes the focused control (WCAG 2.4.3): a confirmed conflict card, a
// hidden queue row. Called before the action, it notes where the focus goes once the element is gone:
// the next (else previous) item's first control, else the scope's `[data-focus-fallback]` (a
// dialog's button, a section title with tabIndex -1), else the page's main content (#contenu).

const CONTROL = "button:not([disabled]), a[href], [tabindex='-1'][data-focus-fallback]";

export function focusAfterRemoval(element: HTMLElement | null): () => void {
  const sibling = (element?.nextElementSibling ?? element?.previousElementSibling) as HTMLElement | null;
  const scope = element?.closest<HTMLElement>("dialog, [data-focus-scope]") ?? null;
  return () => {
    requestAnimationFrame(() => {
      if (element?.isConnected && element.contains(document.activeElement)) return;
      const target =
        (sibling?.isConnected ? sibling.querySelector<HTMLElement>(CONTROL) : null) ??
        (scope?.isConnected ? scope.querySelector<HTMLElement>("[data-focus-fallback]") : null) ??
        document.getElementById("contenu");
      target?.focus();
    });
  };
}
