export const SHOWCASE_ROTATION_MS = 6000;

/** The fill animation is the autoplay clock, so its progress and slide changes stay together. */
export function subscribeShowcaseAutoplay(element: HTMLElement, fill: HTMLElement, advance: () => void) {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktop = window.matchMedia("(min-width: 1024px)");
    let hovering = element.matches(":hover");
    let focused = element.contains(document.activeElement);
    let manuallyPaused = false;
    const animation = fill.animate(
        [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
        { duration: SHOWCASE_ROTATION_MS, easing: "linear", fill: "both" },
    );
    const canPlay = () => !manuallyPaused && !motion.matches && desktop.matches && !document.hidden && !hovering && !focused;
    function refresh() {
        if (canPlay()) animation.play();
        else animation.pause();
    }
    function reset() {
        animation.currentTime = 0;
        refresh();
    }
    animation.onfinish = () => {
        // A manual selection may have already reset a queued completion.
        if (animation.playState !== "finished") return;
        if (canPlay()) advance();
        reset();
    };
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
    reset();
    return {
        reset,
        setPaused(paused: boolean) {
            manuallyPaused = paused;
            refresh();
        },
        dispose() {
            animation.onfinish = null;
            animation.cancel();
            element.removeEventListener("mouseenter", enter);
            element.removeEventListener("mouseleave", leave);
            element.removeEventListener("focusin", focus);
            element.removeEventListener("focusout", blur);
            document.removeEventListener("visibilitychange", refresh);
            motion.removeEventListener("change", refresh);
            desktop.removeEventListener("change", refresh);
        },
    };
}
