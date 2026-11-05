import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

test("pipeline endpoint authenticates, validates cursors and scopes every page to the session owner", async (t) => {
    const key = Symbol.for("lifeos.pipeline-api-test");
    const boundary = { session: null, calls: [] };
    globalThis[key] = boundary;
    const ref = 'globalThis[Symbol.for("lifeos.pipeline-api-test")]';
    boundary.client = { careerApplication: {
        findMany: async (args) => {
            boundary.calls.push(args);
            return [];
        },
    } };
    const hooks = registerHooks({
        resolve(specifier, context, nextResolve) {
            const mock = specifier === "@/lib/auth"
                ? `export const auth = {api:{getSession:()=>${ref}.session}};`
                : specifier === "@/lib/prisma" ? `export const prisma = ${ref}.client;` : null;
            if (mock) return { url: `data:text/javascript,${encodeURIComponent(mock)}`, shortCircuit: true };
            if (specifier.startsWith("@/")) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
            return nextResolve(specifier, context);
        },
    });
    t.after(() => { hooks.deregister(); delete globalThis[key]; });
    const { GET } = await import("../src/app/api/career/pipeline/route.ts");
    const get = (query = "") => GET(new Request(`http://localhost/api/career/pipeline${query}`));
    assert.equal((await get()).status, 401);
    boundary.session = { user: { id: "owner" } };
    for (const query of ["?userId=foreign", "?after=", `?after=${"x".repeat(192)}`]) assert.equal((await get(query)).status, 400);
    const response = await get("?after=cursor");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.deepEqual(await response.json(), { applications: [], nextCursor: null });
    assert.deepEqual(boundary.calls, [{
        where: { userId: "owner", archivedAt: null, id: { gt: "cursor" } },
        orderBy: { id: "asc" }, take: 101,
    }]);
});
