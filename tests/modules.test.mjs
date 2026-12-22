import assert from "node:assert/strict";
import test from "node:test";

test("core module validates sysctl keys and values", async () => {
  const core = await import("../webroot/js/core.js");

  assert.equal(core.isValidSysctlKey("net.ipv4.tcp_window_scaling"), true);
  assert.equal(core.isValidSysctlKey("bad key"), false);
  assert.equal(core.isValidSysctlKey("net.ipv4/tcp"), false);
  assert.equal(core.isValidSysctlValue("3"), true);
  assert.equal(core.isValidSysctlValue("safe value, 1"), true);
  assert.equal(core.isValidSysctlValue("bad;rm"), false);
});

test("core module validates DNS hostnames", async () => {
  const core = await import("../webroot/js/core.js");

  assert.equal(core.isValidDnsHostname("dns.google"), true);
  assert.equal(core.isValidDnsHostname("1.1.1.1"), true);
  assert.equal(core.isValidDnsHostname(".dns.google"), false);
  assert.equal(core.isValidDnsHostname("dns..google"), false);
  assert.equal(core.isValidDnsHostname("-dns.google"), false);
  assert.equal(core.isValidDnsHostname("dns.google-"), false);
});
