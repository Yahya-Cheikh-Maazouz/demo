// Short label of the signing device recorded with each signature (« Tablette · Safari »,
// « Ordinateur · Chrome »). Browser only: call it from an effect or an event, never while rendering.

export function deviceLabel(): string {
  if (typeof navigator === "undefined") return "";
  const ua = navigator.userAgent;
  const touch = typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1;
  const kind = /iPad|Tablet/i.test(ua) || (touch && /Macintosh/.test(ua))
    ? "Tablette"
    : /Mobi|iPhone|Android/i.test(ua)
      ? "Téléphone"
      : "Ordinateur";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Navigateur";
  return `${kind} · ${browser}`.slice(0, 80);
}
