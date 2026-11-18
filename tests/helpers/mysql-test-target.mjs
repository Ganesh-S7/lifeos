import { configureMysqlTestTarget, mysqlSuiteFlags } from "./mysql-test-config.mjs";

// First import in every MySQL suite; also preloaded by the sequential runner.
// Ordinary runs retain their opt-in skips. Enabling a suite validates immediately,
// before its database-dependent dynamic imports or any client construction.
export const mysqlTestTarget = mysqlSuiteFlags.some(flag => process.env[flag] === "1") ||
    process.env.LIFEOS_MYSQL_TEST_ALLOW_DISPOSABLE !== undefined ||
    process.env.LIFEOS_MYSQL_TEST_DATABASE_URL !== undefined
    ? configureMysqlTestTarget(process.env) : null;
