import assert from "node:assert/strict";
import test from "node:test";
import { getGalleryPage } from "../src/lib/gallery-page";
import { prisma } from "../src/lib/prisma";
import { invalidatePublic } from "../src/lib/public-cache";

test("only the default first gallery page is shared and CMS edits invalidate it", async t => {
  let reads = 0;
  // Prisma exposes the query method through a proxy, without an own method descriptor.
  const original = prisma.$queryRaw;
  t.after(() => {
    Object.assign(prisma, { $queryRaw: original });
    invalidatePublic("gallery");
  });
  const queryRaw = async () => {
    reads++;
    return [{ items: [], total: 0, photoTotal: 0, causes: [], page: 1, pages: 1 }];
  };
  Object.assign(prisma, { $queryRaw: queryRaw });
  assert.equal(prisma.$queryRaw, queryRaw);
  const read = (query: string) => getGalleryPage(new URLSearchParams(query));
  invalidatePublic("gallery");

  const [first, duplicate] = await Promise.all([read("page=1"), read("page=1&cause=all")]);
  assert.equal(first, duplicate);
  assert.equal(first.limit, 9);
  assert.equal((await read("page=-2&limit=1000000")).limit, 9);
  assert.equal(reads, 1);

  for (const query of ["page=2", "page=1&cause=none", "page=1&photos=1", "page=1&limit=3"]) {
    assert.notEqual(await read(query), first);
  }
  assert.equal(await read("page=1"), first);
  assert.equal(reads, 5);
  invalidatePublic("causes");
  const changed = await read("page=1");
  assert.notEqual(changed, first);
  invalidatePublic("gallery");
  assert.notEqual(await read("page=1"), changed);
});
