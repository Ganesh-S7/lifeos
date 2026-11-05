import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import test from "node:test";
const { CareerApiError, requestCareer, changeApplicationStatus, loadCareerPipeline } = await import("../src/features/career/api/career-api.ts");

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

test("pipeline loader includes every cursor page and stops without an extra request", async (t) => {
    const controller = new AbortController();
    const calls = [];
    const rows = Array.from({ length: 205 }, (_, id) => ({ id: String(id).padStart(3, "0"), status: "APPLIED" }));
    t.mock.method(globalThis, "fetch", async (path, options) => {
        assert.equal(options.signal, controller.signal);
        calls.push(path);
        const after = new URL(path, "http://localhost").searchParams.get("after");
        const start = after === null ? 0 : Number(after) + 1;
        return Response.json({ applications: rows.slice(start, start + 100), nextCursor: start + 100 < rows.length ? rows[start + 99].id : null });
    });
    assert.deepEqual(await loadCareerPipeline("/api/career/pipeline", { signal: controller.signal }), rows);
    assert.deepEqual(calls, ["/api/career/pipeline", "/api/career/pipeline?after=099", "/api/career/pipeline?after=199"]);
});

test("pipeline page failures and cancellation never return a partial pipeline", async (t) => {
    let calls = 0;
    t.mock.method(globalThis, "fetch", async () => {
        calls++;
        return calls === 1 ? Response.json({ applications: [{ id: "first" }], nextCursor: "first" })
            : Response.json({ error: "INTERNAL_SERVER_ERROR", message: "Failure" }, { status: 500 });
    });
    await assert.rejects(loadCareerPipeline("/api/career/pipeline", {}), { status: 500 });
    assert.equal(calls, 2);
    const controller = new AbortController();
    calls = 0;
    t.mock.method(globalThis, "fetch", async () => {
        calls++;
        controller.abort();
        return Response.json({ applications: [], nextCursor: "next" });
    });
    await assert.rejects(loadCareerPipeline("/api/career/pipeline", { signal: controller.signal }), { name: "AbortError" });
    assert.equal(calls, 1);
});
