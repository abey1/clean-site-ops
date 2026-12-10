import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { issueAccessToken, verifyAccessToken } from "../dist/access-token.js";

const key = "access-token-signing-key";
const sessionId = "11111111-1111-4111-8111-111111111111";

describe("access token", () => {
  it("stays valid for 15 minutes and rejects a changed token", () => {
    const now = new Date("2026-12-10T00:00:00.000Z");
    const issued = issueAccessToken(sessionId, key, now);
    assert.equal(issued.expiresAt.toISOString(), "2026-12-10T00:15:00.000Z");
    assert.equal(issued.token.includes(key), false);

    const verified = verifyAccessToken(issued.token, key, new Date("2026-12-10T00:14:59.000Z"));
    assert.equal(verified?.sessionId, sessionId);

    assert.equal(verifyAccessToken(issued.token, key, issued.expiresAt), null);
    assert.equal(verifyAccessToken(`${issued.token}x`, key, now), null);
    assert.equal(verifyAccessToken(issued.token, "other-key", now), null);
  });
});
