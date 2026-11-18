import { fileURLToPath } from "node:url";

// Pure validation: never read .env, open a connection, or echo supplied values.
export const mysqlSuiteFlags = [
    "LIFEOS_TEST_MYSQL_RATE_LIMIT", "LIFEOS_TEST_MYSQL_CAREER",
    "LIFEOS_TEST_MYSQL_DASHBOARD_ACTIVITY", "LIFEOS_TEST_MYSQL_DASHBOARD",
    "LIFEOS_TEST_MYSQL_DATA_TRANSFER", "LIFEOS_TEST_MYSQL_EXPENSE_CATEGORIES",
    "LIFEOS_TEST_MYSQL_GOALS_HABITS", "LIFEOS_TEST_MYSQL_MONTHLY_BREAKDOWN",
    "LIFEOS_TEST_MYSQL_CLEANUP", "LIFEOS_TEST_MYSQL_UNTRACKED_EXPENSES",
    "LIFEOS_TEST_MYSQL_HEALTH",
];

export function validateMysqlTestTarget(env) {
    const reject = (reason) => { throw new Error(`Disposable MySQL test target rejected: ${reason}.`); };
    if (env.NODE_ENV === "production") reject("production mode is forbidden");
    if (env.LIFEOS_MYSQL_TEST_ALLOW_DISPOSABLE !== "1") reject("set LIFEOS_MYSQL_TEST_ALLOW_DISPOSABLE=1");
    if (!env.LIFEOS_MYSQL_TEST_DATABASE_URL) reject("LIFEOS_MYSQL_TEST_DATABASE_URL is required");
    let url;
    try { url = new URL(env.LIFEOS_MYSQL_TEST_DATABASE_URL); } catch { reject("invalid URL"); }
    if (url.protocol !== "mysql:") reject("MySQL protocol is required");
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) reject("only explicit loopback hosts are permitted");
    if (url.search || url.hash) reject("connection options, sockets and fragments are forbidden");
    if (!/^\/lifeos_audit_[a-z0-9]{8,64}$/.test(url.pathname)) reject("use a unique lifeos_audit_ database name");
    if (!url.username || !url.password) reject("temporary account credentials are required");
    try { decodeURIComponent(url.username); decodeURIComponent(url.password); } catch { reject("invalid account encoding"); }
    const port = Number(url.port || "3306");
    if (!Number.isInteger(port) || port < 1 || port > 65535) reject("invalid TCP port");
    // Pin localhost to IPv4 loopback; DNS or hosts-file changes cannot redirect it.
    url.hostname = "127.0.0.1";
    return Object.freeze({ url: url.toString(), database: url.pathname.slice(1), host: url.hostname, port });
}

export function configureMysqlTestTarget(env) {
    const target = validateMysqlTestTarget(env);
    // Application adapters still use DATABASE_URL, derived only from this guard.
    env.DATABASE_URL = target.url;
    env.NODE_ENV = "test";
    env.DATABASE_SSL_MODE = "disable";
    delete env.DATABASE_SSL_CA;
    delete env.LIFEOS_PRISMA_DATABASE_URL;
    delete env.SHADOW_DATABASE_URL;
    // Imported application modules must not load the repository's .env.
    env.DOTENV_CONFIG_PATH = fileURLToPath(new URL("./.mysql-test-no-env", import.meta.url));
    return target;
}
