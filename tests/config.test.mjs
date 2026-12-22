import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const loadJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

test("DNS profile hosts and ids are unique and valid", async () => {
  const profiles = await loadJson("webroot/config/dns-profiles.json");
  const ids = profiles.map(({ id }) => id);
  const hosts = profiles.map(({ host }) => host);

  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(hosts).size, hosts.length);

  for (const profile of profiles) {
    assert.match(profile.id, /^[a-z0-9_-]+$/);
    assert(isObject(profile.name), `Invalid name object: ${profile.id}`);
    assert.equal(typeof profile.name.es, "string");
    assert.equal(typeof profile.name.en, "string");
    assert.equal(typeof profile.icon, "string");
    assert(profile.host.length <= 253);
    assert.doesNotMatch(profile.host, /^\./);
    assert.doesNotMatch(profile.host, /\.$/);
    assert.doesNotMatch(profile.host, /\.\./);
    assert.match(profile.host, /^[A-Za-z0-9.-]+$/);
    for (const label of profile.host.split(".")) {
      assert(label.length >= 1 && label.length <= 63);
      assert.doesNotMatch(label, /^-/);
      assert.doesNotMatch(label, /-$/);
    }
  }
});

test("TCP preset ids are unique and all sysctl keys are valid", async () => {
  const presets = await loadJson("webroot/config/tcp-presets.json");
  const ids = presets.map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
  const sysctlValuePattern = /^[A-Za-z0-9 _.,+-]{1,128}$/;

  for (const preset of presets) {
    assert.match(preset.id, /^[a-z0-9_-]+$/);
    assert(isObject(preset.name), `Invalid name object: ${preset.id}`);
    assert.equal(typeof preset.name.es, "string");
    assert.equal(typeof preset.name.en, "string");
    assert(isObject(preset.goal), `Invalid goal object: ${preset.id}`);
    assert.equal(typeof preset.goal.es, "string");
    assert.equal(typeof preset.goal.en, "string");
    assert.equal(typeof preset.icon, "string");
    assert(isObject(preset.base_sysctl), `Invalid base_sysctl: ${preset.id}`);
    assert(isObject(preset.sysctl), `Invalid sysctl: ${preset.id}`);
    assert(isObject(preset.congestion_control), `Invalid congestion_control: ${preset.id}`);
    assert.match(preset.congestion_control.preferred, /^[a-z0-9_-]+$/);
    assert.match(preset.congestion_control.fallback, /^[a-z0-9_-]+$/);
    assert(Array.isArray(preset.avoid));

    for (const [key, value] of Object.entries({ ...preset.base_sysctl, ...preset.sysctl })) {
      assert.match(key, /^[a-z0-9_.-]+$/);
      assert.match(value, sysctlValuePattern);
    }
    for (const key of preset.avoid || []) {
      assert.match(key, /^[a-z0-9_.-]+$/);
    }
  }
});

test("TCP option categories reference existing options", async () => {
  const schema = await loadJson("webroot/config/tcp-options.json");
  const optionIds = new Set(Object.keys(schema.options));

  for (const category of schema.categories) {
    assert.match(category.id, /^[a-z0-9_-]+$/);
    assert(isObject(category.name), `Invalid category name: ${category.id}`);
    assert.equal(typeof category.name.es, "string");
    assert.equal(typeof category.name.en, "string");
    assert.equal(typeof category.icon, "string");
    assert(Array.isArray(category.options));
    for (const optionId of category.options) {
      assert(optionIds.has(optionId), `Unknown option: ${optionId}`);
    }
  }

  for (const [optionId, option] of Object.entries(schema.options)) {
    assert(isObject(option.name), `Invalid name object: ${optionId}`);
    assert.equal(typeof option.name.es, "string", `Missing Spanish name: ${optionId}`);
    assert.equal(typeof option.name.en, "string", `Missing English name: ${optionId}`);
    assert(["toggle", "select"].includes(option.type), `Invalid type: ${optionId}`);
    if (option.type === "toggle") {
      assert.match(option.onValue, /^[A-Za-z0-9 _.,+-]{1,128}$/);
      assert.match(option.offValue, /^[A-Za-z0-9 _.,+-]{1,128}$/);
    }
    if (option.type === "select") {
      assert(
        Array.isArray(option.values) ||
        option.dynamic === true ||
        option.adaptive === "buffer",
        `Invalid select configuration: ${optionId}`
      );
      if (option.dynamic !== undefined) assert.equal(typeof option.dynamic, "boolean");
      if (option.values) {
        assert(Array.isArray(option.values));
        for (const value of option.values) {
          assert(isObject(value), `Invalid select value: ${optionId}`);
          assert.equal(typeof value.value, "string");
        }
      }
    }
    if (option.sysctl) {
      assert.match(option.sysctl, /^[a-z0-9_.-]+$/);
    }
    if (option.sysctls) {
      assert(Array.isArray(option.sysctls));
      for (const key of option.sysctls) {
        assert.match(key, /^[a-z0-9_.-]+$/);
      }
    }
    for (const key of option.sysctls || (option.sysctl ? [option.sysctl] : [])) {
      assert.match(key, /^[a-z0-9_.-]+$/, `Invalid sysctl for ${optionId}`);
    }
  }
});
