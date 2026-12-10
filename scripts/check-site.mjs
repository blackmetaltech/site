// Checks the static site. Run: node --test scripts/check-site.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(root, "index.html"), "utf8");
const css = readFileSync(path.join(root, "style.css"), "utf8");
const launcherHtml = readFileSync(path.join(root, "launcher", "index.html"), "utf8");
const local = (ref) => ref && !/^(https?:|data:|#|\/\/)/.test(ref);
const onDisk = (ref) => existsSync(path.join(root, ref.replace(/^\//, "")));

function section(id) {
  const start = html.indexOf(`id="${id}"`);
  assert.ok(start >= 0, `no element with id ${id}`);
  const open = html.lastIndexOf("<article", start);
  const close = html.indexOf("</article>", start);
  return html.slice(open, close);
}

test("assets resolve", () => {
  const refs = [
    ...[...html.matchAll(/(?:src|href|poster)="([^"]+)"/g)].map((m) => m[1]),
    ...[...html.matchAll(/content="(https:\/\/blackmetal\.tech\/assets\/[^"]+)"/g)].map((m) => m[1].replace("https://blackmetal.tech/", "")),
    ...[...launcherHtml.matchAll(/(?:src|href|poster)="\.\.\/([^"]+)"/g)].map((m) => m[1]),
    ...[...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1]),
    ...[...readFileSync(path.join(root, "404.html"), "utf8").matchAll(/(?:src|href|poster)="([^"]+)"/g)].map((m) => m[1]),
  ].filter(local);
  const missing = [...new Set(refs)].filter((r) => !onDisk(r));
  assert.deepEqual(missing, [], `missing files: ${missing.join(", ")}`);
});

test("no unreferenced shots or clips", () => {
  const dir = path.join(root, "assets");
  const files = readdirSync(dir, { recursive: true }).filter((f) => /\.(webp|jpe?g|mp4|png)$/.test(f)).map((f) => `assets/${f}`);
  const orphans = files.filter((f) => !html.includes(f) && !css.includes(f) && !launcherHtml.includes(f));
  assert.deepEqual(orphans, [], `not used by the page: ${orphans.join(", ")}`);
});

const ORDER = ["gigawatt", "spike", "grid", "equilibrium", "circuits", "loadpath"];
const TIERS = { gigawatt: "stable", spike: "stable", grid: "beta", equilibrium: "beta", circuits: "beta", loadpath: "alpha" };
const VERSIONS = { gigawatt: "0.9.5", spike: "0.6.1", grid: "1.19.0", equilibrium: "0.14.1", circuits: "0.7.1" };

test("six acts in order", () => {
  assert.deepEqual([...html.matchAll(/<article class="act [^"]*" id="([^"]+)"/g)].map((m) => m[1]), ORDER);
});

test("tiers", () => {
  for (const [id, tier] of Object.entries(TIERS)) {
    const act = section(id);
    assert.match(html.slice(html.lastIndexOf("<article", html.indexOf(`id="${id}"`)), html.indexOf(`id="${id}"`)), new RegExp(`tier-${tier}\\b`), `${id} is not ${tier}`);
    assert.equal(act.match(/<p class="tier">([^<]+)</)?.[1].trim().toLowerCase(), tier, `${id} tier text`);
  }
});

test("loadpath has no way in; the others do", () => {
  const words = (id) => [...section(id).matchAll(/<a [^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim().split(/\s+/)[0]);
  assert.ok(!words("loadpath").some((w) => /^(Play|Download)$/.test(w)));
  for (const id of ORDER.filter((i) => i !== "loadpath")) assert.ok(words(id).includes("Play") && words(id).includes("Download"), `${id} links: ${words(id)}`);
});

test("versions", () => {
  for (const [id, v] of Object.entries(VERSIONS)) assert.match(section(id).match(/<p class="plat">([\s\S]*?)<\/p>/)?.[1] ?? "", new RegExp(v.replaceAll(".", "\\.")), `${id} version`);
});

test("alt and labels", () => {
  for (const m of (html + launcherHtml).matchAll(/<img ([^>]*)>/g)) assert.ok(/alt="[^"]+"/.test(m[1]), `img without alt: ${m[1].slice(0, 60)}`);
  for (const m of html.matchAll(/<video ([^>]*)>/g)) assert.ok(/aria-label="[^"]+"/.test(m[1]), "video without aria-label");
});

test("description names six games", () => {
  const d = html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "";
  for (const id of ORDER) assert.ok(d.toLowerCase().includes(id), `description lacks ${id}`);
});

test("minimal black", () => {
  assert.doesNotMatch(css, /gradient|glow|box-shadow|text-shadow|animation|@keyframes|url\(/, "no effects, no painted backgrounds");
  for (const m of css.matchAll(/(?:background|color):\s*(#[0-9a-f]{3,8})/gi)) assert.ok(m[1].toLowerCase() !== "#fff" && parseInt(m[1].slice(1, 3), 16) !== 255, `${m[1]} is not a black-page colour`);
  assert.match(css, /--night:\s*#000/);
  assert.doesNotMatch(css, /object-fit:\s*cover/, "pictures are shown whole, never cut");
  assert.match(css, /img, video \{[^}]*height: auto/, "pictures keep their own proportions");
  assert.match(css, /@media \(max-width: 700px\)/);
  assert.doesNotMatch(css, /outline:\s*(none|0)/);
});

const NAMES = { gigawatt: "Gigawatt", spike: "Spike", grid: "Grid", equilibrium: "Equilibrium", circuits: "Circuits", loadpath: "Loadpath" };

test("links name their game", () => {
  for (const [id, name] of Object.entries(NAMES)) {
    const links = [...section(id).matchAll(/<p class="links">([\s\S]*?)<\/p>/g)][0]?.[1] ?? "";
    for (const a of links.matchAll(/<a [^>]*>([\s\S]*?)<\/a>/g)) assert.ok(a[1].includes(name), `${id}: a link does not say which game it opens`);
  }
});

const MOVING = { spike: true, grid: true, equilibrium: true, circuits: true };

test("four pictures move, and only as quiet looping clips", () => {
  const ids = [...html.matchAll(/<article class="act [^"]*" id="([^"]+)">[\s\S]*?<\/article>/g)];
  for (const [, id, act] of ids.map((m) => [m[0], m[1], m[0]])) {
    assert.equal(act.includes("<video"), !!MOVING[id], `${id} moving picture`);
    if (!act.includes("<video")) continue;
    const v = act.match(/<video([^>]*)>/)[1];
    for (const x of ["muted", "loop", "playsinline", 'preload="none"', "data-src="]) assert.ok(v.includes(x), `${id} clip lacks ${x}`);
    assert.ok(!/\bautoplay\b/.test(v), `${id} clip must not start by itself`);
    const poster = v.match(/poster="([^"]+)"/)?.[1];
    assert.ok(poster && local(poster) && onDisk(poster), `${id} clip needs a poster that exists`);
    assert.match(act, /<button class="cliptoggle" type="button" aria-pressed="false">/, `${id} clip needs a pause button`);
    const src = v.match(/data-src="([^"]+)"/)[1];
    assert.ok(onDisk(src) && statSync(path.join(root, src)).size < 250 * 1024, `${src} is missing or over 250 KB`);
  }
  assert.match(html, /prefers-reduced-motion: reduce/, "clips stay still for people who ask for less motion");
});

test("each picture opens its game's site in a new tab", () => {
  for (const id of ORDER) {
    const act = section(id);
    const play = act.match(/<p class="links">[\s\S]*?<a class="go" href="([^"]+)"/)?.[1];
    const pic = act.match(/<a class="toplay"([^>]*)>[\s\S]*?<\/a>/);
    if (!play) { assert.ok(!pic, `${id}: picture must not link anywhere`); continue; }
    assert.ok(pic, `${id}: picture does not link to the site`);
    assert.ok(pic[1].includes(`href="${play}"`), `${id}: picture links to a different place than Play`);
    assert.ok(pic[1].includes('target="_blank"') && pic[1].includes('rel="noopener"'), `${id}: picture link must open a new tab safely`);
    assert.match(pic[1], /aria-label="[^"]+ in a new tab"/, `${id}: picture link needs a label`);
  }
});

const REL = "https://github.com/blackmetaltech/launcher/releases/latest";
const FILES = ["blackmetal-launcher-linux-x86_64.tar.gz", "blackmetal-launcher-linux-arm64.tar.gz", "blackmetal-launcher-macos-arm64.zip", "blackmetal-launcher-macos-x86_64.zip", "blackmetal-launcher-windows-x86_64.zip"];

test("launcher card on the front page", () => {
  const card = html.slice(html.indexOf('id="launcher-card"'), html.indexOf('class="forge"'));
  assert.ok(card.length > 0, "no launcher card before the forge line");
  assert.match(card, /Version 0\.1\.0/);
  for (const href of ['href="launcher/"', `href="${REL}"`, 'href="https://github.com/blackmetaltech/launcher"']) assert.ok(card.includes(href), `card lacks ${href}`);
  assert.match(html, /<footer[\s\S]*href="launcher\/"/, "footer lacks the launcher link");
});

test("launcher page: five downloads that do not go stale, checksums, repo, honest notes", () => {
  for (const f of FILES) assert.ok(launcherHtml.includes(`href="${REL}/download/${f}"`), `no download link for ${f}`);
  assert.ok(launcherHtml.includes(`href="${REL}/download/SHA256SUMS"`), "no SHA256SUMS link");
  assert.ok(launcherHtml.includes('href="https://github.com/blackmetaltech/launcher"'), "no repo link");
  assert.ok(!/releases\/download\/v\d/.test(launcherHtml), "download links must use releases/latest, not a pinned tag");
  assert.match(launcherHtml, /Version 0\.1\.0/);
  assert.match(launcherHtml, /unsigned/i);
  assert.match(launcherHtml, /SmartScreen/);
  assert.match(launcherHtml, /Coming soon/);
  assert.equal([...launcherHtml.matchAll(/<img /g)].length, 4, "four screenshots");
  assert.match(launcherHtml, /<link rel="canonical" href="https:\/\/blackmetal\.tech\/launcher\/">/);
});

test("launcher is in the sitemap and in the deploy", () => {
  assert.match(readFileSync(path.join(root, "sitemap.xml"), "utf8"), /<loc>https:\/\/blackmetal\.tech\/launcher\/<\/loc>/);
  assert.match(readFileSync(path.join(root, ".github/workflows/pages.yml"), "utf8"), /cp -r [^\n]*\blauncher\b[^\n]* _site\//);
});

test("launcher assets are small", () => {
  for (const f of readdirSync(path.join(root, "assets", "launcher"))) assert.ok(statSync(path.join(root, "assets", "launcher", f)).size < 120 * 1024, `${f} over 120 KB`);
});

test("no private details in the launcher files", () => {
  for (const t of [launcherHtml, html]) assert.doesNotMatch(t, /ixaxaar|\/home\/|\/run\/media|ghp_|github_pat_|@gmail/i);
});
