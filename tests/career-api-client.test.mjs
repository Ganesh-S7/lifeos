import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import test from "node:test";
const { CareerApiError, requestCareer, changeApplicationStatus } = await import("../src/features/career/api/career-api.ts");

test("Career API errors preserve HTTP status, structured code and server message with existing display behavior", async (t) => {
    for (const status of [400, 404, 409, 500]) {
        const message = "Synthetic server message";
        t.mock.method(globalThis, "fetch", async () => Response.json({ error: "SYNTHETIC_CODE", message }, { status }));
        await assert.rejects(requestCareer("/api/career/applications"), (error) => {
            assert.ok(error instanceof CareerApiError);
            assert.ok(error instanceof Error);
            assert.equal(error.status, status);
            assert.equal(error.code, "SYNTHETIC_CODE");
            assert.equal(error.serverMessage, message);
            assert.equal(error.message, status < 500 ? message : "Career Tracker is unavailable. Try again.");
            return true;
        });
        t.mock.restoreAll();
    }
    t.mock.method(globalThis, "fetch", async () => new Response("<html>unavailable</html>", { status: 502 }));
    await assert.rejects(requestCareer("/api/career/applications"), (error) =>
        error.status === 502 && error.code === null && error.serverMessage === null);
});

test("status client uses the guarded PUT contract and preserves transport cancellation", async (t) => {
    const controller = new AbortController();
    const input = { status: "APPLIED", expectedStatusVersion: 3, confirmReopen: true };
    t.mock.method(globalThis, "fetch", async (path, options) => {
        assert.equal(path, "/api/career/applications/id%2Fencoded/status");
        assert.equal(options.method, "PUT");
        assert.equal(options.credentials, "same-origin");
        assert.equal(options.cache, "no-store");
        assert.equal(options.signal, controller.signal);
        assert.deepEqual(JSON.parse(options.body), input);
        return Response.json({ application: { status: "APPLIED", statusVersion: 4 } });
    });
    assert.deepEqual(await changeApplicationStatus("id/encoded", input, controller.signal), {
        application: { status: "APPLIED", statusVersion: 4 },
    });
    const failure = new DOMException("Aborted", "AbortError");
    t.mock.method(globalThis, "fetch", async () => { throw failure; });
    await assert.rejects(requestCareer("/api/career/applications"), (error) => error === failure);
});
