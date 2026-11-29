import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { forgotPasswordSchema, resetPasswordSchema } from "../src/features/auth/schemas/auth-schemas.ts";

const { authOptions } = await import("../src/lib/server/auth-config.ts");

const origin = "https://lifeos.example.invalid";
const email = "member@example.invalid";
const originalPassword = "original-example-password";
const newPassword = "updated-example-password";

function fixture() {
    const db = { user: [], account: [], session: [], verification: [], rateLimit: [] };
    const deliveries = [];
    const options = authOptions({
        NODE_ENV: "production",
        BETTER_AUTH_URL: origin,
        BETTER_AUTH_SECRET: "synthetic-test-secret-only-123456-abcdefghijklmnopqrstuvwxyz",
    });
    const auth = betterAuth({
        ...options,
        database: memoryAdapter(db),
        logger: { disabled: true },
        emailAndPassword: {
            ...options.emailAndPassword,
            async sendResetPassword({ user, url }) {
                deliveries.push({ email: user.email, url });
            },
        },
    });
    function call(path, body, cookie) {
        const headers = new Headers({ Origin: origin, "Content-Type": "application/json" });
        if (cookie) headers.set("Cookie", cookie);
        return auth.handler(new Request(new URL(path, origin), {
            method: body === undefined ? "GET" : "POST",
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
        }));
    }
    const signup = () => call("/api/auth/sign-up/email", { email, name: "Fixture", password: originalPassword });
    const request = (address = email) => call("/api/auth/request-password-reset", { email: address, redirectTo: "/reset-password" });
    const reset = (token, password = newPassword) => call("/api/auth/reset-password", { token, newPassword: password });
    return { db, deliveries, call, signup, request, reset };
}

test("recovery forms validate email, password length and confirmation", () => {
    assert.equal(forgotPasswordSchema.parse({ email: " member@example.invalid " }).email, email);
    assert.equal(forgotPasswordSchema.safeParse({ email: "invalid" }).success, false);
    for (const length of [7, 8, 128, 129]) {
        const password = "x".repeat(length);
        assert.equal(resetPasswordSchema.safeParse({ password, confirmPassword: password }).success, length >= 8 && length <= 128);
    }
    const mismatch = resetPasswordSchema.safeParse({ password: originalPassword, confirmPassword: newPassword });
    assert.deepEqual(mismatch.error.issues[0].path, ["confirmPassword"]);
});

test("known and unknown addresses receive the same confirmation, with delivery only for the known address", async () => {
    const { signup, request, deliveries, db } = fixture();
    assert.equal((await signup()).status, 200);
    const before = Date.now();
    const known = await request();
    const unknown = await request("unknown@example.invalid");
    assert.equal(known.status, 200);
    assert.equal(unknown.status, 200);
    assert.deepEqual(await known.json(), await unknown.json());
    assert.equal(deliveries.length, 1);
    assert.equal(deliveries[0].email, email);
    assert.equal(new URL(deliveries[0].url).searchParams.get("callbackURL"), "/reset-password");
    assert.ok(db.verification[0].expiresAt.getTime() >= before + 3600_000);
    assert.ok(db.verification[0].expiresAt.getTime() <= Date.now() + 3600_000);
    const page = readFileSync(new URL("../src/app/(auth)/forgot-password/page.tsx", import.meta.url), "utf8");
    assert.match(page, /If an account exists for this email, we&apos;ll send you a password reset link\./);
});

test("reset rejects missing, expired and replayed tokens and revokes existing sessions after success", async () => {
    const { signup, request, reset, deliveries, db, call } = fixture();
    const signedUp = await signup();
    assert.equal(signedUp.status, 200);
    const cookie = signedUp.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
    assert.equal(db.session.length, 1);
    await request();
    const expiredUrl = new URL(deliveries[0].url);
    db.verification[0].expiresAt = new Date(0);
    const expired = await call(expiredUrl);
    assert.equal(new URL(expired.headers.get("location"), origin).searchParams.get("error"), "INVALID_TOKEN");
    assert.equal((await reset(expiredUrl.pathname.split("/").at(-1))).status, 400);
    assert.equal((await reset(undefined)).status, 400);
    assert.equal(db.session.length, 1);
    await request();
    const callback = await call(deliveries[1].url);
    const token = new URL(callback.headers.get("location"), origin).searchParams.get("token");
    assert.ok(token);
    assert.equal((await reset(token)).status, 200);
    assert.equal(db.session.length, 0);
    assert.equal(await (await call("/api/auth/get-session", undefined, cookie)).json(), null);
    assert.equal((await reset(token)).status, 429); // Fourth submission within the configured window.
    // A separate fixture exercises replay without a rate-limit response masking token validation.
    const replay = fixture();
    await replay.signup();
    await replay.request();
    const replayToken = new URL(replay.deliveries[0].url).pathname.split("/").at(-1);
    assert.equal((await replay.reset(replayToken)).status, 200);
    assert.equal((await (await replay.reset(replayToken)).json()).code, "INVALID_TOKEN");
    assert.equal((await call("/api/auth/sign-in/email", { email, password: originalPassword })).status, 401);
    assert.equal((await call("/api/auth/sign-in/email", { email, password: newPassword })).status, 200);
});

test("recovery request returns 429 on the fourth attempt, including for unknown addresses", async () => {
    const { request, deliveries } = fixture();
    for (let i = 0; i < 3; i++) assert.equal((await request("unknown@example.invalid")).status, 200);
    assert.equal((await request("unknown@example.invalid")).status, 429);
    assert.equal(deliveries.length, 0);
});

const emailModule = new URL("../src/lib/server/password-reset-email.ts", import.meta.url);
const sdk = Symbol.for("lifeos.recovery-test.resend");
registerHooks({
    resolve(specifier, context, next) {
        if (context.parentURL === emailModule.href) {
            if (specifier === "server-only") return { url: "data:text/javascript,export {}", shortCircuit: true };
            if (specifier === "resend") return {
                url: "data:text/javascript,export class Resend { emails = { send: args => globalThis[Symbol.for('lifeos.recovery-test.resend')](args) } }",
                shortCircuit: true,
            };
        }
        return next(specifier, context);
    },
});

test("email sends the supplied link in both formats and sanitizes provider failures", async t => {
    const { sendPasswordResetEmail } = await import(emailModule.href);
    const keys = ["NODE_ENV", "RESEND_API_KEY", "RESEND_FROM_EMAIL"];
    const original = keys.map(key => [key, process.env[key]]);
    const url = `${origin}/api/auth/reset-password/synthetic?callbackURL=%2Freset-password&fixture=1`;
    const submitted = [];
    const log = t.mock.method(console, "error", () => {});
    process.env.NODE_ENV = "production";
    process.env.RESEND_API_KEY = "synthetic-test-key";
    process.env.RESEND_FROM_EMAIL = "LifeOS <no-reply@example.invalid>";
    try {
        globalThis[sdk] = async payload => { submitted.push(payload); return { error: null }; };
        await sendPasswordResetEmail(email, url);
        assert.equal(submitted[0].to, email);
        assert.ok(submitted[0].text.includes(url));
        assert.ok(submitted[0].html.includes(`href="${url.replace("&", "&amp;")}"`));
        assert.equal(log.mock.callCount(), 0);
        globalThis[sdk] = async () => ({ error: { message: url } });
        await sendPasswordResetEmail(email, url);
        globalThis[sdk] = async () => { throw new Error(url); };
        await sendPasswordResetEmail(email, url);
        globalThis[sdk] = async () => { assert.fail("test sender must not send in Production"); };
        process.env.RESEND_FROM_EMAIL = "LifeOS <onboarding@resend.dev>";
        await sendPasswordResetEmail(email, url);
        assert.deepEqual(log.mock.calls.map(call => call.arguments), [
            ["[auth] Password reset email was rejected by the provider."],
            ["[auth] Password reset email delivery failed."],
            ["[auth] Password reset email sender is not configured."],
        ]);
    } finally {
        delete globalThis[sdk];
        for (const [key, value] of original) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
});
