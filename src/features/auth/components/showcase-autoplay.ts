export const SHOWCASE_ROTATION_MS = 6000;

/** One subscription owns one timer and all of its pause/resume listeners. */
export function subscribeShowcaseAutoplay(element: HTMLElement, advance: () => void) {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktop = window.matchMedia("(min-width: 1024px)");
    let hovering = element.matches(":hover");
    let focused = element.contains(document.activeElement);
    let timer: ReturnType<typeof setInterval> | undefined;
    function stop() { if (timer !== undefined) { clearInterval(timer); timer = undefined; } }
    function refresh() {
        stop();
        if (!motion.matches && desktop.matches && !document.hidden && !hovering && !focused) {
            timer = setInterval(advance, SHOWCASE_ROTATION_MS);
        }
    }
    const enter = () => { hovering = true; refresh(); };
    const leave = () => { hovering = false; refresh(); };
    const focus = () => { focused = true; refresh(); };
    const blur = (event: FocusEvent) => {
        focused = event.relatedTarget instanceof Node && element.contains(event.relatedTarget);
        refresh();
    };
    element.addEventListener("mouseenter", enter);
    element.addEventListener("mouseleave", leave);
    element.addEventListener("focusin", focus);
    element.addEventListener("focusout", blur);
    document.addEventListener("visibilitychange", refresh);
    motion.addEventListener("change", refresh);
    desktop.addEventListener("change", refresh);
    refresh();
    return () => {
        stop();
        element.removeEventListener("mouseenter", enter);
        element.removeEventListener("mouseleave", leave);
        element.removeEventListener("focusin", focus);
        element.removeEventListener("focusout", blur);
        document.removeEventListener("visibilitychange", refresh);
        motion.removeEventListener("change", refresh);
        desktop.removeEventListener("change", refresh);
    };
}
