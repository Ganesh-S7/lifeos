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
function setup(t, { reduced = false, hidden = false, desktop = true } = {}) {
    t.mock.timers.enable({ apis: ["setInterval"] });
    const element = new Element(), document = new Target(), motion = new Target(), viewport = new Target();
    Object.assign(document, { hidden, activeElement: null });
    motion.matches = reduced; viewport.matches = desktop;
    globalThis.Node = Element;
    globalThis.document = document;
    globalThis.window = { matchMedia: query => query.includes("reduced-motion") ? motion : viewport };
    let advances = 0;
    const subscribe = () => subscribeShowcaseAutoplay(element, () => advances++);
    const fire = (target, name, props = {}) => { const event = new Event(name); Object.assign(event, props); target.dispatchEvent(event); };
    return { element, document, motion, viewport, subscribe, fire, count: () => advances, tick: ms => t.mock.timers.tick(ms) };
}

test("rotation waits six seconds and advances once per interval", t => {
    const s = setup(t); const stop = s.subscribe();
    assert.equal(SHOWCASE_ROTATION_MS, 6000);
    s.tick(5999); assert.equal(s.count(), 0);
    s.tick(1); assert.equal(s.count(), 1);
    s.tick(12000); assert.equal(s.count(), 3);
    stop(); s.tick(12000); assert.equal(s.count(), 3);
});

test("hover and focus pause, internal focus changes stay paused, and leaving starts a fresh interval", t => {
    const s = setup(t); const stop = s.subscribe();
    s.fire(s.element, "mouseenter"); s.tick(12000); assert.equal(s.count(), 0);
    s.fire(s.element, "mouseleave"); s.tick(5999); assert.equal(s.count(), 0);
    s.tick(1); assert.equal(s.count(), 1);
    s.fire(s.element, "focusin");
    const child = new Element(); s.element.children.add(child);
    s.fire(s.element, "focusout", { relatedTarget: child }); s.tick(12000); assert.equal(s.count(), 1);
    s.fire(s.element, "focusout", { relatedTarget: new Element() }); s.tick(6000); assert.equal(s.count(), 2);
    stop();
});

test("hidden tabs, reduced motion and hidden mobile showcases cannot rotate and resume only when eligible", t => {
    const s = setup(t, { reduced: true, hidden: true, desktop: false }); const stop = s.subscribe();
    s.tick(18000); assert.equal(s.count(), 0);
    s.motion.matches = false; s.fire(s.motion, "change");
    s.document.hidden = false; s.fire(s.document, "visibilitychange"); s.tick(6000); assert.equal(s.count(), 0);
    s.viewport.matches = true; s.fire(s.viewport, "change"); s.tick(6000); assert.equal(s.count(), 1);
    s.document.hidden = true; s.fire(s.document, "visibilitychange"); s.tick(12000); assert.equal(s.count(), 1);
    s.document.hidden = false; s.fire(s.document, "visibilitychange"); s.tick(6000); assert.equal(s.count(), 2);
    s.motion.matches = true; s.fire(s.motion, "change"); s.tick(12000); assert.equal(s.count(), 2);
    stop();
});

test("manual reset and Strict Mode remounts leave exactly one timer and cleanup removes every listener", t => {
    const s = setup(t);
    let stop = s.subscribe(); s.tick(5000); stop(); stop = s.subscribe();
    s.tick(1000); assert.equal(s.count(), 0);
    s.tick(5000); assert.equal(s.count(), 1);
    stop();
    for (const target of [s.element, s.document, s.motion, s.viewport]) assert.equal(target.listeners.size, 0);
    s.fire(s.element, "mouseleave"); s.fire(s.document, "visibilitychange"); s.tick(12000); assert.equal(s.count(), 1);
    stop = s.subscribe(); s.tick(6000); assert.equal(s.count(), 2); stop();
});
