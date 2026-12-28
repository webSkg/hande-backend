import test from "node:test";
import assert from "node:assert/strict";
import { publicRead, refreshAfter, invalidatePublic } from "../src/lib/public-cache";

test("parallel requests share a query, failed queries can retry", async () => {
  let calls = 0;
  const read = async () => ++calls;
  invalidatePublic("campaigns");
  const values = await Promise.all(Array.from({ length: 20 }, () => publicRead("campaigns", read)));
  assert.equal(calls, 1);
  assert.equal(values.every(v => v === 1), true);
  invalidatePublic("campaigns");
  await assert.rejects(publicRead("campaigns", async () => { throw new Error("offline"); }));
  assert.equal(await publicRead("campaigns", read), 2);
});

test("cached public reads expire after a minute", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  let reads = 0;
  const query = async () => ++reads;
  invalidatePublic("gallery");
  await publicRead("gallery", query);
  t.mock.timers.tick(59_999);
  assert.equal(await publicRead("gallery", query), 1);
  t.mock.timers.tick(1);
  assert.equal(await publicRead("gallery", query), 2);
});

test("only successful saves invalidate, including related sections", async () => {
  for (const [change, key] of [
    ["causes", "campaigns"], ["causes", "gallery"], ["programs", "campaigns"],
    ["events", "campaigns"], ["resources", "documents"], ["team", "board"],
  ]) {
    invalidatePublic(key);
    let calls = 0;
    const read = async () => ++calls;
    const save = refreshAfter(change, async (status: number) => new Response(null, { status }));
    await publicRead(key, read);
    await save(401);
    assert.equal(await publicRead(key, read), 1);
    await save(200);
    assert.equal(await publicRead(key, read), 2);
  }
});

test("a slow query finishing after an edit cannot refill the cleared cache", async () => {
  let finish!: (value: string) => void;
  invalidatePublic("campaigns");
  const prior = publicRead("campaigns", () => new Promise<string>((resolve) => { finish = resolve; }));
  invalidatePublic("causes");
  await publicRead("campaigns", async () => "fresh");
  finish("old");
  await prior;
  assert.equal(await publicRead("campaigns", async () => "unexpected"), "fresh");
});
