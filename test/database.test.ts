import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ANDI = "00000000-0000-4000-8000-000000000001";
const SITI = "00000000-0000-4000-8000-000000000002";
const PNG = "data:image/png;base64,iVBORw0KGgo=";

let db: PGlite;

/** Runs a statement the way the Data API does: with the role and the token of whoever asks. */
async function as<T = Record<string, unknown>>(who: { id: string; email: string } | null, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(who ? { sub: who.id, email: who.email } : {})]);
    await tx.exec(`set local role ${who ? "authenticated" : "anon"}`);
    return (await tx.query<T>(sql, params)).rows;
  });
}
const andi = { id: ANDI, email: "andi@example.com" };
const siti = { id: SITI, email: "siti@example.com" };

beforeAll(async () => {
  db = new PGlite();
  // The parts of a Supabase project that the migrations rely on, open default grants on public included.
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    insert into auth.users values ('${ANDI}', 'andi@example.com'), ('${SITI}', 'siti@example.com');
  `);
  const folder = new URL("../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(folder).sort()) await db.exec(readFileSync(new URL(file, folder), "utf8"));
  for (const person of [andi, siti]) {
    await as(person, "insert into deceng_profiles (id, email) values ($1, $2)", [person.id, person.email]);
  }
});

describe("profiles", () => {
  it("can be made twice without harm, as the app does on every sign-in", async () => {
    await as(andi, "insert into deceng_profiles (id, email) values ($1, $2) on conflict (id) do nothing", [ANDI, andi.email]);
    expect(await as(andi, "select email from deceng_profiles")).toEqual([{ email: andi.email }]);
  });
  it("cannot be made for somebody else, or under another address", async () => {
    await expect(as(andi, "insert into deceng_profiles (id, email) values (gen_random_uuid(), $1)", [andi.email])).rejects.toThrow(/row-level security/);
    await expect(as({ id: ANDI, email: "x@example.com" }, "insert into deceng_profiles (id, email) values ($1, $2)", [ANDI, siti.email])).rejects.toThrow(/row-level security/);
  });
  it("let people change their name, not their address", async () => {
    await as(andi, "update deceng_profiles set full_name = 'Andi'");
    expect(await as(siti, "select full_name from deceng_profiles")).toEqual([{ full_name: null }]);
    await expect(as(andi, "update deceng_profiles set email = 'x'")).rejects.toThrow(/permission denied/);
  });
});

describe("signatures and watermarks", () => {
  it("are private to their owner", async () => {
    await as(andi, "insert into deceng_signatures (label, data_url) values ('Formal', $1)", [PNG]);
    await as(andi, "insert into deceng_watermarks (label, watermark_text) values ('ID copy', 'DOKUMEN PRIBADI')");
    expect(await as(andi, "select user_id from deceng_signatures")).toEqual([{ user_id: ANDI }]);
    expect(await as(andi, "select opacity, color_hex from deceng_watermarks")).toEqual([{ opacity: 0.25, color_hex: "#F43F5E" }]);
    for (const view of ["deceng_signatures", "deceng_watermarks"]) {
      expect(await as(siti, `select * from ${view}`)).toEqual([]);
      expect(await as(siti, `delete from ${view} returning id`)).toEqual([]);
    }
    expect(await as(andi, "select id from deceng_signatures")).toHaveLength(1);
  });
  it("cannot be filed under another owner", async () => {
    await expect(as(siti, "insert into deceng_signatures (user_id, label, data_url) values ($1, 'x', $2)", [ANDI, PNG])).rejects.toThrow(/permission denied/);
  });
  it("refuse anything that is not a small PNG drawing", async () => {
    const insert = "insert into deceng_signatures (label, data_url) values ('x', $1)";
    await expect(as(andi, insert, ["data:application/pdf;base64,JVBERi0="])).rejects.toThrow(/check constraint/);
    await expect(as(andi, insert, [`data:image/png;base64,${"A".repeat(520_000)}`])).rejects.toThrow(/check constraint/);
  });
  it("refuse a colour or an opacity that makes no sense", async () => {
    await expect(as(andi, "insert into deceng_watermarks (label, watermark_text, color_hex) values ('x', 'x', 'red')")).rejects.toThrow(/check constraint/);
    await expect(as(andi, "insert into deceng_watermarks (label, watermark_text, opacity) values ('x', 'x', 3)")).rejects.toThrow(/check constraint/);
  });
});

describe("processing logs", () => {
  it("have no column that could name or hold a file", async () => {
    const rows = await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_schema = 'deceng' and table_name = 'processing_logs' order by ordinal_position");
    expect(rows.rows.map((row) => row.column_name)).toEqual(["id", "user_id", "tool_name", "file_count", "original_bytes", "output_bytes", "created_at"]);
    await expect(as(andi, "insert into deceng_logs (tool_name, file_count, original_bytes, output_bytes) values ('ijazah.pdf', 1, 1, 1)")).rejects.toThrow(/check constraint/);
  });
  it("add up to the totals of one person", async () => {
    await as(andi, "insert into deceng_logs (tool_name, file_count, original_bytes, output_bytes) values ('COMPRESS_PDF', 2, 1000, 200), ('COMPRESS_PDF', 1, 100, 150), ('SCAN_TO_PDF', 1, 5000, 10)");
    expect(await as(andi, "select files::int, saved_bytes::int, signatures::int, watermarks::int from deceng_totals")).toEqual([{ files: 4, saved_bytes: 800, signatures: 1, watermarks: 1 }]);
    expect(await as(siti, "select files::int, saved_bytes::int from deceng_totals")).toEqual([{ files: 0, saved_bytes: 0 }]);
  });
  it("cannot be rewritten", async () => {
    await expect(as(andi, "update deceng_logs set output_bytes = 0")).rejects.toThrow(/permission denied|cannot update/);
  });
});

describe("guests", () => {
  it.each(["deceng_profiles", "deceng_signatures", "deceng_watermarks", "deceng_logs", "deceng_totals"])("cannot read %s", async (view) => {
    await expect(as(null, `select * from ${view}`)).rejects.toThrow(/permission denied/);
  });
});
