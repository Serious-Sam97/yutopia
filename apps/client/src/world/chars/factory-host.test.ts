import assert from "node:assert/strict";
import { test } from "node:test";
import { type LifeHost, setLifeHost } from "./life";
import { CharFactory } from "./model";

// (the user's, 12-02: getting in a car the body went to the old look — the cars' factory was made before the view set
// the life look's host up, and kept none)
test("a factory made before the view's life host is set takes it up once it is; one given none keeps none", () => {
  setLifeHost(null);
  const early = new CharFactory();
  const none = new CharFactory(20_000, 2, null);
  assert.equal(early.life, null);
  const host = { renderer: {}, lit: () => {} } as unknown as LifeHost;
  setLifeHost(host);
  assert.equal(early.life, host);
  assert.equal(new CharFactory().life, host);
  assert.equal(none.life, null);
  setLifeHost(null);
});
