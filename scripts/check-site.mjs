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
    ...[...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1]),
    ...[...readFileSync(path.join(root, "404.html"), "utf8").matchAll(/(?:src|href|poster)="([^"]+)"/g)].map((m) => m[1]),
  ].filter(local);
  const missing = [...new Set(refs)].filter((r) => !onDisk(r));
  assert.deepEqual(missing, [], `missing files: ${missing.join(", ")}`);
});

test("no unreferenced shots or clips", () => {
  const dir = path.join(root, "assets");
  const files = readdirSync(dir, { recursive: true }).filter((f) => /\.(webp|jpe?g|mp4|png)$/.test(f)).map((f) => `assets/${f}`);
  const orphans = files.filter((f) => !html.includes(f) && !css.includes(f));
  assert.deepEqual(orphans, [], `not used by the page: ${orphans.join(", ")}`);
});

const ORDER = ["gigawatt", "spike", "grid", "equilibrium", "circuits", "loadpath", "diagnostics", "passbook"];
const NOBUILD = ["loadpath", "diagnostics", "passbook"];
const BADGE = { gigawatt: "Version 0.10.0", spike: "Version 0.6.2", grid: "Version 1.20.0", equilibrium: "Version 0.15.0", circuits: "Version 0.8.0", loadpath: "Coming soon", diagnostics: "Coming soon", passbook: "Coming soon" };
const VERSIONS = { gigawatt: "0.10.0", spike: "0.6.2", grid: "1.20.0", equilibrium: "0.15.0", circuits: "0.8.0" };

test("every act is on the page, in order", () => {
  assert.deepEqual([...html.matchAll(/<article class="act [^"]*" id="([^"]+)"/g)].map((m) => m[1]), ORDER);
});

test("badges show the version or Coming soon, and no quality label", () => {
  for (const [id, badge] of Object.entries(BADGE)) {
    const act = section(id);
    assert.equal(act.match(/<p class="tier">([^<]+)</)?.[1].trim(), badge, `${id} badge text`);
    assert.doesNotMatch(act.slice(0, act.indexOf(`id="${id}"`) + 40), /tier-/, `${id} still carries a tier class`);
  }
  assert.doesNotMatch(html + launcherHtml, /untested|\balpha\b|\bbeta\b|early access|preview|experimental|work in progress|pre-?release|not (yet )?(hand-)?tested|unstable|in development/i, "no quality labels on the page");
});

test("a game with no build offers no way in; the others do", () => {
  const words = (id) => [...section(id).matchAll(/<a [^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim().split(/\s+/)[0]);
  for (const id of NOBUILD) assert.ok(!words(id).some((w) => /^(Play|Download)$/.test(w)), `${id} offers a way in it does not have`);
  for (const id of ORDER.filter((i) => !NOBUILD.includes(i))) assert.ok(words(id).includes("Play") && words(id).includes("Download"), `${id} links: ${words(id)}`);
});

test("versions", () => {
  for (const [id, v] of Object.entries(VERSIONS)) assert.match(section(id).match(/<p class="plat">([\s\S]*?)<\/p>/)?.[1] ?? "", new RegExp(v.replaceAll(".", "\\.")), `${id} version`);
});

test("alt and labels", () => {
  for (const m of html.matchAll(/<img ([^>]*)>/g)) assert.ok(/alt="[^"]+"/.test(m[1]), `img without alt: ${m[1].slice(0, 60)}`);
  for (const m of html.matchAll(/<video ([^>]*)>/g)) assert.ok(/aria-label="[^"]+"/.test(m[1]), "video without aria-label");
});

test("the description names every game", () => {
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

const NAMES = { gigawatt: "Gigawatt", spike: "Spike", grid: "Grid", equilibrium: "Equilibrium", circuits: "Circuits", loadpath: "Loadpath", diagnostics: "Diagnostics", passbook: "Passbook" };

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
const launcher = () => html.slice(html.indexOf('id="launcher"'), html.indexOf('class="ours"'));

test("the launcher block opens the page, before the first game", () => {
  const at = html.indexOf('id="launcher"');
  assert.ok(at > 0, "no launcher block");
  assert.ok(at < html.indexOf('class="ours"'), "launcher block must come before the games heading");
  assert.ok(at < html.indexOf('id="gigawatt"'), "launcher block must come before the first game card");
  assert.ok(html.indexOf('<main>') < at, "launcher block belongs inside main");
  assert.ok(!html.includes('id="launcher-card"'), "the old standalone launcher card is gone");
});

test("launcher block: five downloads that do not go stale, checksums, repo, honest notes, one picture", () => {
  const b = launcher();
  for (const f of FILES) assert.ok(b.includes(`href="${REL}/download/${f}"`), `no download link for ${f}`);
  assert.ok(b.includes(`href="${REL}/download/SHA256SUMS"`), "no SHA256SUMS link");
  assert.ok(b.includes('href="https://github.com/blackmetaltech/launcher"'), "no repo link");
  assert.ok(!/releases\/download\/v\d/.test(b), "launcher links must use releases/latest, not a pinned tag");
  assert.match(b, /id="primary"/, "no primary button");
  assert.match(b, /It installs and updates all the games/);
  assert.match(b, /Version 0\.1\.0/);
  assert.match(b, /unsigned/i);
  assert.match(b, /SmartScreen/);
  assert.match(b, /Coming soon/);
  assert.equal([...b.matchAll(/<img /g)].length, 1, "one screenshot");
  assert.match(html, /<footer[\s\S]*href="#launcher"/, "footer lacks the launcher link");
});

const DIRECT = {
  gigawatt: ["gigawatt", "v0.10.0", ["GIGAWATT-v0.10.0-linux.tar.gz", "GIGAWATT-v0.10.0-windows.zip", "GIGAWATT-v0.10.0-macos-arm64.zip", "GIGAWATT-v0.10.0-macos-x64.zip", "GIGAWATT-0.10.0-android-debug.apk"]],
  spike: ["spikes", "v0.6.2", ["spike-linux-x86_64.zip", "spike-windows-x86_64.zip", "spike-macos-arm64.zip"]],
  grid: ["grid", "v1.20.0", ["GRID-v1.20.0-linux.tar.gz", "GRID-v1.20.0-windows.zip", "GRID-v1.20.0-macos.zip", "GRID-1.20.0-android-debug.apk"]],
  equilibrium: ["equilibrium", "v0.15.0", ["EQUILIBRIUM-v0.15.0-linux.tar.gz", "EQUILIBRIUM-v0.15.0-windows.zip", "EQUILIBRIUM-v0.15.0-macos.zip", "EQUILIBRIUM-0.15.0-android-debug.apk"]],
  circuits: ["circuits", "v0.8.0", ["CIRCUITS-v0.8.0-linux.tar.gz", "CIRCUITS-v0.8.0-windows.zip", "CIRCUITS-v0.8.0-macos.zip", "CIRCUITS-0.8.0-android-debug.apk"]],
};

test("each game offers both ways: the launcher and a direct download from its own releases", () => {
  for (const [id, [repo, tag, files]] of Object.entries(DIRECT)) {
    const act = section(id);
    assert.ok(act.includes('href="#launcher"'), `${id}: no pointer to the launcher`);
    const direct = act.match(/<p class="direct">([\s\S]*?)<\/p>/)?.[1] ?? "";
    const hrefs = [...direct.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(hrefs, files.map((f) => `https://github.com/blackmetaltech/${repo}/releases/download/${tag}/${f}`), `${id} direct links`);
    assert.ok(tag.slice(1) === VERSIONS[id], `${id}: direct-download tag ${tag} does not match the card version ${VERSIONS[id]}`);
    assert.equal(/Android \(APK\)/.test(direct), id !== "spike", `${id}: Android (APK) link only where there is a build`);
    if (id !== "spike") assert.match(act, /allow installing from unknown sources/, `${id}: no Android install note`);
    assert.ok(act.includes(`href="https://github.com/blackmetaltech/${repo}/releases/latest"`), `${id}: the releases link is kept`);
    for (const a of direct.matchAll(/<a [^>]*>([\s\S]*?)<\/a>/g)) assert.ok(a[1].includes("direct download"), `${id}: a direct link does not say which game it is for`);
  }
  for (const id of NOBUILD) assert.ok(!/class="direct"/.test(section(id)), `${id} has no build`);
});

test("/launcher/ only redirects to the front-page block, and is not in the sitemap", () => {
  assert.match(launcherHtml, /http-equiv="refresh" content="0; url=\/#launcher"/);
  assert.match(launcherHtml, /<a href="\/#launcher"/, "no plain link for browsers that do not redirect");
  assert.doesNotMatch(readFileSync(path.join(root, "sitemap.xml"), "utf8"), /launcher/);
  assert.match(readFileSync(path.join(root, ".github/workflows/pages.yml"), "utf8"), /cp -r [^\n]*\blauncher\b[^\n]* _site\//, "the redirect page must be staged for deploy");
});

test("launcher assets are small", () => {
  for (const f of readdirSync(path.join(root, "assets", "launcher"))) assert.ok(statSync(path.join(root, "assets", "launcher", f)).size < 120 * 1024, `${f} over 120 KB`);
});

test("no private details", () => {
  for (const t of [launcherHtml, html]) assert.doesNotMatch(t, /ixaxaar|\/home\/|\/run\/media|ghp_|github_pat_|@gmail/i);
});
