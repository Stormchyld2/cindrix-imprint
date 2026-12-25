import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// Database engines, drivers, ORMs and embedded stores are prohibited, including
// as transitive dependencies. See AGENTS.md. The list is a tripwire for known
// packages, not proof of absence: review new dependencies as well.
const prohibited =
  /sqlite|sqlx|sql\.js|sqljs|(^|[-_/])(my|ms|no|ali|ala)?sql\d*([-_.]|$)|duckdb|postgres|pglite|(^|[-_/])pg([-_]|$)|mongo|mariadb|tedious|knex|prisma|drizzle|typeorm|sequelize|diesel|sea-orm|rusqlite|surrealdb|libsql|turso|rocksdb|leveldb|classic-level|lmdb|heed|redb|(^|[-_])sled([-_]|$)|redis|couchdb|pouchdb|rxdb|lokijs|nedb|lowdb|dexie|idb|localforage|realm/i;

function npmPackages(): string[] {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8")) as {
    packages: Record<string, unknown>;
  };
  return Object.keys(lock.packages)
    .filter((path) => path.includes("node_modules/"))
    .map((path) => path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length));
}

// Cargo.lock covers every target platform, so this includes Windows-only crates.
function cargoPackages(): string[] {
  const lock = readFileSync("src-tauri/Cargo.lock", "utf8");
  return [...lock.matchAll(/^name = "(.+)"$/gm)].map((match) => match[1]);
}

test("the check recognises prohibited packages", () => {
  for (const name of ["better-sqlite3", "libsqlite3-sys", "mysql2", "pg", "mongoose", "idb-keyval", "sled", "tauri-plugin-sql"]) {
    expect(name).toMatch(prohibited);
  }
});

test.each([
  ["npm", npmPackages],
  ["Cargo", cargoPackages],
])("the locked %s dependency tree contains no database packages", (_, list) => {
  const packages = list();

  expect(packages.length).toBeGreaterThan(0);
  expect(packages.filter((name) => prohibited.test(name))).toEqual([]);
});

// Retired renderer must not return to the active dependency graph.
test("Vivliostyle is absent from active npm dependencies", () => {
  expect(npmPackages().filter(name => /vivliostyle/i.test(name))).toEqual([]);
});
