import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test, { beforeEach } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = new URL("../src/", import.meta.url);
const boundary = {};
globalThis[Symbol.for("lifeos.auth-presentation")] = boundary;
const ref = 'globalThis[Symbol.for("lifeos.auth-presentation")]';
const react = JSON.stringify(import.meta.resolve("react"));
const stubs = {
    "@hookform/resolvers/zod": "export const zodResolver=schema=>schema;",
    "next/link": `import React from ${react}; export default props=>React.createElement('a',props);`,
    "next/navigation": `export const useRouter=()=>({replace:path=>${ref}.routes.push(path),refresh:()=>${ref}.refreshes++});`,
    "@/lib/auth-client": `const submit=async values=>{${ref}.calls.push(values);if(${ref}.failure)throw new Error('Synthetic failure');return {error:${ref}.responseError};};export const authClient={signIn:{email:submit},signUp:{email:submit}};`,
    "react-hook-form": `export function useForm(options){${ref}.options=options;return {register:name=>({name}),handleSubmit:submit=>()=>submit(${ref}.values),formState:{errors:${ref}.errors,isSubmitting:${ref}.pending}};}`,
    "@/components/ui": `export {Input} from ${JSON.stringify(new URL("components/ui/input.tsx", root).href)};export {Button} from ${JSON.stringify(new URL("components/ui/button.tsx", root).href)};`,
};
registerHooks({
    resolve(specifier, context, nextResolve) {
        let stub = stubs[specifier];
        if (specifier === "react" && context.parentURL?.endsWith("/auth-showcase.tsx")) stub = `export * from ${react};import {useState as real,useRef as realRef,useEffect as realEffect} from ${react};
            export const useState=initial=>{if(!${ref}.carouselInvoke)return real(initial);const key=typeof initial==='number'?'slide':typeof initial==='boolean'?'rotationPaused':'announcement';return [${ref}[key],value=>{${ref}[key]=typeof value==='function'?value(${ref}[key]):value;}];};
            export const useRef=initial=>${ref}.carouselInvoke?{current:{reset:()=>${ref}.clockResets++,setPaused:value=>${ref}.playback.push(value)}}:realRef(initial);
            export const useEffect=(...args)=>${ref}.carouselInvoke?undefined:realEffect(...args);`;
        if (specifier === "react" && /\/(login|signup)\/page\.tsx$/.test(context.parentURL || "")) stub = `export * from ${react};export const useState=()=>[${ref}.error,value=>{${ref}.error=value;}];`;
        if (stub) return { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true };
        const file = specifier.startsWith("@/") ? new URL(specifier.slice(2), root)
            : specifier.startsWith(".") && context.parentURL?.startsWith(root.href) ? new URL(specifier, context.parentURL) : null;
        if (file && specifier.endsWith(".css")) return nextResolve(file.href, context);
        if (file && !specifier.endsWith(".css")) for (const ext of [".ts", ".tsx"]) if (existsSync(new URL(file.href + ext))) return nextResolve(file.href + ext, context);
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (url.endsWith(".module.css")) return { format: "module", shortCircuit: true, source: "export default new Proxy({}, {get:(_,key)=>String(key)});" };
        if (url.startsWith(root.href) && /\.tsx?$/.test(url)) return {
            format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
                compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
            }).outputText,
        };
        return nextLoad(url, context);
    },
});
const { default: LoginPage } = await import("../src/app/(auth)/login/page.tsx");
const { default: SignUpPage } = await import("../src/app/(auth)/signup/page.tsx");
const { default: AuthLayout } = await import("../src/app/(auth)/layout.tsx");
const { AuthShowcase } = await import("../src/features/auth/components/auth-showcase.tsx");
const { loginSchema, signUpSchema } = await import("../src/features/auth/schemas/auth-schemas.ts");
const html = Page => renderToStaticMarkup(Page());
const submit = Page => Page().props.children.props.onSubmit();

beforeEach(() => Object.assign(boundary, { calls: [], routes: [], refreshes: 0, error: "", errors: {}, pending: false, failure: false, responseError: null, carouselInvoke: false, slide: 0, rotationPaused: false, announcement: "", clockResets: 0, playback: [],
    values: { name: " Alex Morgan ", email: " Alex@EXAMPLE.TEST ", password: "test-password-123", confirmPassword: "test-password-123" } }));

test("both pages share the labelled form card, existing field requirements and alternate auth destinations", () => {
    for (const [Page, heading, alternate, fields] of [[LoginPage, "Sign in to LifeOS", "/signup", 2], [SignUpPage, "Create your account", "/login", 4]]) {
        const markup = html(Page);
        assert.match(markup, /<section class="card" aria-labelledby="auth-title">/);
        assert.ok(markup.includes(heading));
        assert.ok(markup.includes(`href="${alternate}"`));
        assert.equal((markup.match(/<input /g) || []).length, fields);
        assert.equal((markup.match(/ required=""/g) || []).length, fields);
        assert.match(markup, /type="email"[^>]*autoComplete="email"/);
        assert.match(markup, /maxLength="128"/);
    }
    assert.match(html(LoginPage), /autoComplete="current-password"/);
    assert.match(html(SignUpPage), /autoComplete="new-password"/);
});

test("the right-aligned recovery link shares the login password row and precedes submit", () => {
    const markup = html(LoginPage);
    assert.match(markup, /autoComplete="current-password"[^>]*><\/div><div class="flex justify-end"><a href="\/forgot-password"/);
    assert.ok(markup.indexOf('href="/forgot-password"') < markup.indexOf('type="submit"'));
    assert.doesNotMatch(html(SignUpPage), /href="\/forgot-password"/);
});

test("login and signup preserve normalized payloads, successful redirects and router refresh", async () => {
    await submit(LoginPage);
    await submit(SignUpPage);
    assert.deepEqual(boundary.calls, [
        { email: "alex@example.test", password: "test-password-123" },
        { name: "Alex Morgan", email: "alex@example.test", password: "test-password-123" },
    ]);
    assert.deepEqual(boundary.routes, ["/dashboard", "/dashboard"]);
    assert.equal(boundary.refreshes, 2);
});

test("rejected and failed submissions retain the form and display accessible existing error messages", async () => {
    boundary.responseError = { message: "Synthetic account error" };
    await submit(LoginPage);
    assert.match(html(LoginPage), /role="alert"[^>]*aria-live="polite"/);
    assert.match(html(LoginPage), /Unable to sign in/);
    await submit(SignUpPage);
    assert.match(html(SignUpPage), /Synthetic account error/);
    boundary.failure = true;
    await submit(SignUpPage);
    assert.match(html(SignUpPage), /Something went wrong/);
    assert.deepEqual(boundary.routes, []);
    assert.equal(boundary.values.password, "test-password-123");
});

test("pending state disables every input and submit action with the existing busy labels", () => {
    boundary.pending = true;
    for (const [Page, label, fields] of [[LoginPage, "Signing in...", 2], [SignUpPage, "Creating account...", 4]]) {
        const markup = html(Page);
        assert.match(markup, /aria-busy="true"/);
        assert.equal((markup.match(/ disabled=""/g) || []).length, fields + 1);
        assert.ok(markup.includes(label));
    }
});

test("existing Zod rules and field-level accessible errors are retained", () => {
    assert.equal(loginSchema.safeParse({ email: "wrong", password: "" }).success, false);
    assert.equal(loginSchema.safeParse({ email: "alex@example.test", password: "x" }).success, true);
    assert.equal(signUpSchema.safeParse({ ...boundary.values, password: "short", confirmPassword: "different" }).success, false);
    assert.equal(signUpSchema.safeParse(boundary.values).success, true);
    boundary.errors = { email: { message: "Enter a valid email address." } };
    const markup = html(LoginPage);
    assert.match(markup, /aria-invalid="true"/);
    assert.match(markup, /aria-describedby="[^"]+-error"/);
    assert.match(markup, /role="alert"[^>]*>Enter a valid email address\./);
});

test("shared layout retains introduction and home navigation with a synthetic three-slide showcase", () => {
    const markup = renderToStaticMarkup(React.createElement(AuthLayout, null, React.createElement("p", null, "Auth form")));
    assert.match(markup, /href="\/" aria-label="LifeOS home"/);
    assert.match(markup, /Make room for/);
    assert.match(markup, /aria-roledescription="carousel"/);
    assert.match(markup, /Sample data/);
    assert.match(markup, /1 of 3: LifeOS Overview/);
    assert.match(markup, /2 of 3: Goals &amp; Habits/);
    assert.match(markup, /3 of 3: Finance &amp; Health/);
    assert.match(markup, /A calmer way to manage everyday life/);
    assert.match(markup, /<main[^>]*>.*Auth form/);
});

function findControl(element, label) {
    if (!React.isValidElement(element)) return null;
    if (element.props["aria-label"] === label) return element;
    return React.Children.toArray(element.props.children).map(child => findControl(child, label)).find(Boolean);
}

test("showcase buttons select each slide, wrap in both directions and expose a single active slide", () => {
    boundary.carouselInvoke = true;
    findControl(AuthShowcase(), "Previous showcase slide").props.onClick();
    assert.equal(boundary.slide, 2);
    findControl(AuthShowcase(), "Next showcase slide").props.onClick();
    assert.equal(boundary.slide, 0);
    findControl(AuthShowcase(), "Show Goals & Habits").props.onClick();
    assert.equal(boundary.slide, 1);
    const markup = renderToStaticMarkup(AuthShowcase());
    assert.equal((markup.match(/aria-hidden="false"/g) || []).length, 1);
    assert.equal((markup.match(/inert=""/g) || []).length, 2);
    assert.equal((markup.match(/aria-pressed="true"/g) || []).length, 1);
    assert.match(markup, /class="activeIndicator" style="left:50%" aria-hidden="true"/);
    assert.equal((markup.match(/class="indicatorFill"/g) || []).length, 1);
});

test("carousel supports arrow, Home and End keys without consuming modified shortcuts or unrelated keys", () => {
    boundary.carouselInvoke = true;
    let prevented = 0;
    const press = (key, extra = {}) => AuthShowcase().props.onKeyDown({ key, preventDefault: () => prevented++, ...extra });
    press("ArrowRight"); assert.equal(boundary.slide, 1);
    press("ArrowLeft"); assert.equal(boundary.slide, 0);
    press("End"); assert.equal(boundary.slide, 2);
    press("Home"); assert.equal(boundary.slide, 0);
    press("ArrowRight", { ctrlKey: true }); assert.equal(boundary.slide, 0);
    press("Tab"); assert.equal(prevented, 4);
});

test("manual navigation resets the rotation clock, while pause/resume remains available independently of focus", () => {
    boundary.carouselInvoke = true;
    findControl(AuthShowcase(), "Show LifeOS Overview").props.onClick();
    assert.equal(boundary.clockResets, 1, "same-slide selection still resets the clock");
    findControl(AuthShowcase(), "Pause automatic slide rotation").props.onClick();
    assert.equal(boundary.rotationPaused, true);
    findControl(AuthShowcase(), "Resume automatic slide rotation").props.onClick();
    assert.equal(boundary.rotationPaused, false);
    assert.equal(boundary.clockResets, 1);
    assert.deepEqual(boundary.playback, [true, false]);
    assert.match(renderToStaticMarkup(AuthShowcase()), /aria-live="off"/);
    assert.equal(boundary.announcement, "LifeOS Overview, slide 1 of 3");
});
