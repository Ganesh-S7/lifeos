import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { configureMysqlTestTarget, validateMysqlTestTarget } from "./helpers/mysql-test-config.mjs";

const valid = {
    LIFEOS_MYSQL_TEST_ALLOW_DISPOSABLE: "1",
    LIFEOS_MYSQL_TEST_DATABASE_URL: "mysql://synthetic:temporary-only@localhost:43819/lifeos_audit_1234abcd",
};

for (const [name, overrides] of [
    ["missing opt-in", { LIFEOS_MYSQL_TEST_ALLOW_DISPOSABLE: undefined }],
    ["incorrect opt-in", { LIFEOS_MYSQL_TEST_ALLOW_DISPOSABLE: "true" }],
    ["missing dedicated URL despite ordinary DATABASE_URL", { LIFEOS_MYSQL_TEST_DATABASE_URL: undefined, DATABASE_URL: valid.LIFEOS_MYSQL_TEST_DATABASE_URL }],
    ["production mode", { NODE_ENV: "production" }],
    ...[
        ["remote host", "mysql://synthetic:temporary-only@db.example.invalid/lifeos_audit_1234abcd"],
        ["hostname suffix trick", "mysql://synthetic:temporary-only@localhost.example.invalid/lifeos_audit_1234abcd"],
        ["wrong provider", "postgresql://synthetic:temporary-only@localhost/lifeos_audit_1234abcd"],
        ["missing name", "mysql://synthetic:temporary-only@localhost/"],
        ["normal development database", "mysql://synthetic:temporary-only@localhost/lifeos"],
        ["short/non-unique suffix", "mysql://synthetic:temporary-only@localhost/lifeos_audit_1"],
        ["encoded database name", "mysql://synthetic:temporary-only@localhost/lifeos_audit_%31%32%33%34abcd"],
        ["socket override", "mysql://synthetic:temporary-only@localhost/lifeos_audit_1234abcd?socket=/tmp/mysql.sock"],
        ["connection option", "mysql://synthetic:temporary-only@localhost/lifeos_audit_1234abcd?host=remote"],
        ["fragment", "mysql://synthetic:temporary-only@localhost/lifeos_audit_1234abcd#socket"],
        ["invalid port", "mysql://synthetic:temporary-only@localhost:65536/lifeos_audit_1234abcd"],
        ["zero port", "mysql://synthetic:temporary-only@localhost:0/lifeos_audit_1234abcd"],
        ["missing credentials", "mysql://localhost/lifeos_audit_1234abcd"],
        ["malformed credentials", "mysql://synthetic:%Q@localhost/lifeos_audit_1234abcd"],
        ["malformed URL", "not-a-url"],
    ].map(([name, url]) => [name, { LIFEOS_MYSQL_TEST_DATABASE_URL: url }]),
]) {
    test(`disposable guard rejects ${name} without revealing credentials or mutating configuration`, () => {
        const env = { ...valid, ...overrides };
        const before = { ...env };
        assert.throws(() => configureMysqlTestTarget(env), error => {
            assert.match(error.message, /Disposable MySQL test target rejected/);
            assert.doesNotMatch(error.message, /synthetic|temporary-only|mysql:\/\//);
            return true;
        });
        assert.deepEqual(env, before);
    });
}

test("explicit localhost and IPv4 targets accept custom ports and unique names", () => {
    for (const host of ["localhost", "127.0.0.1"]) {
        const target = validateMysqlTestTarget({ ...valid, LIFEOS_MYSQL_TEST_DATABASE_URL:
            `mysql://synthetic:temporary-only@${host}:43819/lifeos_audit_1234abcd` });
        assert.equal(target.host, "127.0.0.1");
        assert.equal(target.port, 43819);
        assert.equal(target.database, "lifeos_audit_1234abcd");
    }
});

test("legacy adapter configuration derives solely from the dedicated target", () => {
    const env = { ...valid, DATABASE_URL: "mysql://forbidden", DATABASE_SSL_CA: "forbidden", SHADOW_DATABASE_URL: "forbidden",
        LIFEOS_PRISMA_DATABASE_URL: "forbidden", DOTENV_CONFIG_PATH: ".env", DATABASE_SSL_MODE: "verify" };
    const target = configureMysqlTestTarget(env);
    assert.equal(env.DATABASE_URL, target.url);
    assert.equal(env.DATABASE_SSL_MODE, "disable");
    assert.equal(env.NODE_ENV, "test");
    for (const key of ["DATABASE_SSL_CA", "SHADOW_DATABASE_URL", "LIFEOS_PRISMA_DATABASE_URL"]) assert.equal(env[key], undefined);
    assert.notEqual(env.DOTENV_CONFIG_PATH, ".env");
});

test("preload rejects invalid explicit configuration before loading the test module", () => {
    const env = {};
    for (const key of ["SystemRoot", "WINDIR", "PATH", "Path", "TEMP", "TMP"]) if (process.env[key]) env[key] = process.env[key];
    const result = spawnSync(process.execPath, ["--import", new URL("./helpers/mysql-test-target.mjs", import.meta.url).href,
        "--eval", "throw new Error('TEST_MODULE_RAN')"], {
        env: { ...env, LIFEOS_TEST_MYSQL_CAREER: "1", DATABASE_URL: valid.LIFEOS_MYSQL_TEST_DATABASE_URL }, encoding: "utf8", timeout: 10000,
    });
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /LIFEOS_MYSQL_TEST_ALLOW_DISPOSABLE/);
    assert.doesNotMatch(result.stderr, /TEST_MODULE_RAN|temporary-only/);
});

test("all seventeen MySQL suites load the guard first and never load dotenv or an ordinary datasource", () => {
    const files = readdirSync(new URL("./", import.meta.url)).filter(file => file.endsWith(".mysql.test.mjs"));
    assert.equal(files.length, 17);
    for (const file of files) {
        const source = readFileSync(new URL(file, import.meta.url), "utf8");
        assert.match(source.split("\n")[0], /import .*helpers\/mysql-test-target\.mjs/);
        assert.doesNotMatch(source, /dotenv\/config|process\.env\.DATABASE_URL/);
    }
});
