import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { configureMysqlTestTarget, mysqlSuiteFlags } from "./helpers/mysql-test-config.mjs";

async function main() {
    // Validation precedes directory creation, module loading and subprocesses.
    const target = configureMysqlTestTarget({ ...process.env });
    const env = {};
    for (const key of ["SystemRoot", "SYSTEMROOT", "WINDIR", "PATH", "Path", "PATHEXT", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "COMSPEC"]) {
        if (process.env[key]) env[key] = process.env[key];
    }
    Object.assign(env, { LIFEOS_MYSQL_TEST_ALLOW_DISPOSABLE: "1", LIFEOS_MYSQL_TEST_DATABASE_URL: target.url });
    for (const flag of mysqlSuiteFlags) env[flag] = "1";
    configureMysqlTestTarget(env);
    const repo = fileURLToPath(new URL("../", import.meta.url));
    const output = new URL(`../.next/mysql-integration-${randomUUID()}/`, import.meta.url);
    await mkdir(output, { recursive: false });
    const files = (await readdir(new URL("./", import.meta.url))).filter(name => name.endsWith(".mysql.test.mjs")).sort();
    const secrets = [target.url, new URL(target.url).password, decodeURIComponent(new URL(target.url).password)].filter(Boolean);
    const redact = text => secrets.reduce((value, secret) => value.split(secret).join("[redacted]"), text);
    const results = [];
    for (const file of files) {
        // One process/file at a time; the preload guards every child before imports.
        const result = await new Promise(resolve => {
            const child = spawn(process.execPath, ["--import", new URL("./helpers/mysql-test-target.mjs", import.meta.url).href,
                "--test", "--test-reporter=spec", "--test-concurrency=1", `tests/${file}`], {
                cwd: repo, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
            });
            let text = "";
            child.stdout.on("data", data => { text += data; });
            child.stderr.on("data", data => { text += data; });
            child.on("error", () => resolve({ exit: 1, output: "Test process could not start." }));
            child.on("close", code => resolve({ exit: code ?? 1, output: redact(text) }));
        });
        await writeFile(new URL(`${file}.log`, output), result.output);
        const count = key => Number(result.output.match(new RegExp(`ℹ ${key} (\\d+)`))?.[1] ?? 0);
        results.push({ file, status: result.exit === 0 ? "PASS" : "FAIL", exit: result.exit,
            tests: count("tests"), passed: count("pass"), failed: count("fail"), skipped: count("skipped") });
        console.log(`${file}: ${results.at(-1).status}`);
    }
    await writeFile(new URL("results.json", output), JSON.stringify({ database: target.database, results }, null, 2));
    console.log(`Results: ${fileURLToPath(output)}`);
    process.exitCode = results.some(result => result.exit !== 0) ? 1 : 0;
}

main().catch(() => {
    console.error("MySQL integration runner rejected configuration or could not complete. Supply LIFEOS_MYSQL_TEST_ALLOW_DISPOSABLE=1 and a valid LIFEOS_MYSQL_TEST_DATABASE_URL; no application datasource fallback is permitted.");
    process.exitCode = 1;
});
