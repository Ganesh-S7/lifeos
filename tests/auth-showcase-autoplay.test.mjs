import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { subscribeShowcaseAutoplay, SHOWCASE_ROTATION_MS } from "../src/features/auth/components/showcase-autoplay.ts";

const originals = { window: globalThis.window, document: globalThis.document, Node: globalThis.Node };
afterEach(() => {
    for (const [key, value] of Object.entries(originals)) {
        if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
});
class Target extends EventTarget {
    listeners = new Set();
    addEventListener(name, handler) { super.addEventListener(name, handler); this.listeners.add(handler); }
    removeEventListener(name, handler) { super.removeEventListener(name, handler); this.listeners.delete(handler); }
}
class Element extends Target {
    hovering = false;
    children = new Set();
    matches() { return this.hovering; }
    contains(node) { return node === this || this.children.has(node); }
}
function setup({ reduced = false, hidden = false, desktop = true } = {}) {
    const element = new Element(), document = new Target(), motion = new Target(), viewport = new Target();
    Object.assign(document, { hidden, activeElement: null });
    motion.matches = reduced; viewport.matches = desktop;
    globalThis.Node = Element;
    globalThis.document = document;
    globalThis.window = { matchMedia: query => query.includes("reduced-motion") ? motion : viewport };
    let advances = 0;
    let animation;
    let instances = 0;
    const fill = {
        animate(keyframes, options) {
            assert.deepEqual(keyframes, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }]);
            assert.equal(options.duration, SHOWCASE_ROTATION_MS);
            assert.equal(options.easing, "linear");
            instances++;
            animation = {
                currentTime: 0, playState: "running", onfinish: null,
                play() { this.playState = "running"; },
                pause() { this.playState = "paused"; },
                cancel() { this.playState = "idle"; instances--; },
            };
            return animation;
        },
    };
    const subscribe = () => subscribeShowcaseAutoplay(element, fill, () => advances++);
    const fire = (target, name, props = {}) => { const event = new Event(name); Object.assign(event, props); target.dispatchEvent(event); };
    function tick(ms) {
        while (ms > 0 && animation.playState === "running") {
            const elapsed = Math.min(ms, SHOWCASE_ROTATION_MS - animation.currentTime);
            animation.currentTime += elapsed;
            ms -= elapsed;
            if (animation.currentTime === SHOWCASE_ROTATION_MS) {
                animation.playState = "finished";
                animation.onfinish?.();
            }
        }
    }
    return {
        element, document, motion, viewport, subscribe, fire, tick,
        count: () => advances, elapsed: () => animation.currentTime, instances: () => instances,
    };
}

test("the fill animation advances the slide once at each six-second completion", () => {
    const s = setup(); const clock = s.subscribe();
    assert.equal(SHOWCASE_ROTATION_MS, 6000);
    s.tick(5999); assert.equal(s.count(), 0);
    assert.equal(s.elapsed(), 5999);
    s.tick(1); assert.equal(s.count(), 1);
    assert.equal(s.elapsed(), 0);
    s.tick(12000); assert.equal(s.count(), 3);
    clock.dispose(); s.tick(12000); assert.equal(s.count(), 3);
});

test("hover and focus freeze the fill and resume from the remaining time", () => {
    const s = setup(); const clock = s.subscribe();
    s.tick(1500);
    s.fire(s.element, "mouseenter"); s.tick(12000); assert.equal(s.count(), 0);
    assert.equal(s.elapsed(), 1500);
    s.fire(s.element, "mouseleave"); s.tick(4499); assert.equal(s.count(), 0);
    s.tick(1); assert.equal(s.count(), 1);
    s.fire(s.element, "focusin");
    const child = new Element(); s.element.children.add(child);
    s.fire(s.element, "focusout", { relatedTarget: child }); s.tick(12000); assert.equal(s.count(), 1);
    s.fire(s.element, "focusout", { relatedTarget: new Element() }); s.tick(6000); assert.equal(s.count(), 2);
    clock.dispose();
});

test("hidden tabs, reduced motion and hidden mobile showcases cannot rotate and resume only when eligible", () => {
    const s = setup({ reduced: true, hidden: true, desktop: false }); const clock = s.subscribe();
    s.tick(18000); assert.equal(s.count(), 0);
    s.motion.matches = false; s.fire(s.motion, "change");
    s.document.hidden = false; s.fire(s.document, "visibilitychange"); s.tick(6000); assert.equal(s.count(), 0);
    s.viewport.matches = true; s.fire(s.viewport, "change"); s.tick(6000); assert.equal(s.count(), 1);
    s.document.hidden = true; s.fire(s.document, "visibilitychange"); s.tick(12000); assert.equal(s.count(), 1);
    s.document.hidden = false; s.fire(s.document, "visibilitychange"); s.tick(6000); assert.equal(s.count(), 2);
    s.motion.matches = true; s.fire(s.motion, "change"); s.tick(12000); assert.equal(s.count(), 2);
    clock.dispose();
});

test("pause, resume and manual navigation share one animation and clean up on remount", () => {
    const s = setup();
    const clock = s.subscribe();
    s.tick(5000); clock.setPaused(true);
    s.tick(7000); assert.equal(s.count(), 0); assert.equal(s.elapsed(), 5000);
    clock.setPaused(false); s.tick(999); assert.equal(s.count(), 0);
    s.tick(1); assert.equal(s.count(), 1);
    s.tick(5000); clock.setPaused(true); clock.reset();
    assert.equal(s.elapsed(), 0);
    s.tick(6000); assert.equal(s.count(), 1);
    clock.setPaused(false); s.tick(5999); assert.equal(s.count(), 1);
    s.tick(1); assert.equal(s.count(), 2);
    assert.equal(s.instances(), 1);
    clock.dispose();
    for (const target of [s.element, s.document, s.motion, s.viewport]) assert.equal(target.listeners.size, 0);
    assert.equal(s.instances(), 0);
    s.fire(s.element, "mouseleave"); s.fire(s.document, "visibilitychange"); s.tick(12000); assert.equal(s.count(), 2);
    const remount = s.subscribe(); s.tick(6000); assert.equal(s.count(), 3); remount.dispose();
});
