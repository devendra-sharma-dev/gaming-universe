"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const { getXpForLevel, calculateLevelFromXp, getLevelProgress } = require("../backend/utils/level");

console.log("Running Level System unit & integration tests...");

// 1. Verify exact formula XP_total = 100*(L-1) + 25*(L-1)*(L-2)
const expectedThresholds = [
    [1, 0],
    [2, 100],
    [3, 250],
    [4, 450],
    [5, 700],
    [6, 1000],
    [7, 1350],
    [8, 1750],
    [10, 2700]
];

for (const [level, expectedXp] of expectedThresholds) {
    assert.equal(getXpForLevel(level), expectedXp, `Level ${level} threshold should be ${expectedXp} XP`);
    assert.equal(calculateLevelFromXp(expectedXp), level, `${expectedXp} XP should yield level ${level}`);
    if (expectedXp > 0) {
        assert.equal(
            calculateLevelFromXp(expectedXp - 1),
            level - 1,
            `${expectedXp - 1} XP should yield level ${level - 1}`
        );
    }
}

// Edge cases
assert.equal(calculateLevelFromXp(0), 1);
assert.equal(calculateLevelFromXp(-50), 1);
assert.equal(calculateLevelFromXp(null), 1);
assert.equal(calculateLevelFromXp(undefined), 1);
assert.equal(calculateLevelFromXp(NaN), 1);

for (let l = 1; l <= 100; l++) {
    const threshold = getXpForLevel(l);
    assert.equal(calculateLevelFromXp(threshold), l);
    if (threshold > 0) {
        assert.equal(calculateLevelFromXp(threshold - 1), l - 1);
    }
}

const progressSample = getLevelProgress(145);
assert.deepEqual(progressSample, {
    level: 2,
    xp: 145,
    currentLevelXp: 100,
    nextLevelXp: 250,
    xpIntoLevel: 45,
    xpForNextLevel: 150,
    xpRemaining: 105,
    progressPercent: 30
});
console.log("  ✓ Backend level formula and progress math verified.");

// 2. Verify frontend session.js level helpers & DOM badge/profile rendering
const sessionSource = fs.readFileSync(path.join(__dirname, "../frontend/js/session.js"), "utf8");

function makeMockElement(tagName, className = "") {
    return {
        tagName: tagName.toUpperCase(),
        className,
        textContent: "",
        title: "",
        hidden: false,
        attributes: {},
        children: [],
        parentNode: null,
        setAttribute(name, val) {
            this.attributes[name] = String(val);
        },
        removeAttribute(name) {
            delete this.attributes[name];
        },
        appendChild(child) {
            child.parentNode = this;
            this.children.push(child);
            return child;
        },
        insertAdjacentElement(position, el) {
            if (position === "afterend" && this.parentNode) {
                const idx = this.parentNode.children.indexOf(this);
                el.parentNode = this.parentNode;
                this.parentNode.children.splice(idx + 1, 0, el);
            }
        },
        querySelector(sel) {
            const cls = sel.startsWith(".") ? sel.slice(1) : null;
            return this.children.find((c) => (cls ? c.className.split(" ").includes(cls) : false)) || null;
        }
    };
}

const navPlayer = makeMockElement("div", "navigation-player");
const playerNameEl = makeMockElement("span", "player-name");
playerNameEl.textContent = "GUEST";
navPlayer.appendChild(playerNameEl);

const mockDoc = {
    createElement: (tag) => makeMockElement(tag),
    querySelectorAll: (sel) => (sel === ".navigation-player" ? [navPlayer] : [])
};

const stored = new Map();
const context = {
    window: { location: { hostname: "localhost", reload() {} } },
    document: mockDoc,
    navigator: {},
    crypto: { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) },
    Uint8Array,
    Headers,
    setTimeout,
    clearTimeout,
    sessionStorage: { getItem: (k) => stored.get(k), setItem: (k, v) => stored.set(k, v) },
    fetch: async () => ({ ok: true })
};
vm.runInNewContext(sessionSource, context, { filename: "session.js" });
const GamingSession = context.window.GamingSession;

// Parity check across 0..5000 XP
for (let xp = 0; xp <= 5000; xp += 25) {
    assert.equal(GamingSession.calculateLevelFromXp(xp), calculateLevelFromXp(xp));
}

// Badge creation & update beside .player-name
GamingSession.syncPlayerLevelBadge({ username: "Hero", xp: 0 });
let badge = navPlayer.querySelector(".player-level");
assert.ok(badge, "syncPlayerLevelBadge must create .player-level beside .player-name");
assert.equal(navPlayer.children[0], playerNameEl);
assert.equal(navPlayer.children[1], badge);
assert.equal(badge.textContent, "1");
assert.equal(badge.hidden, false);

GamingSession.syncPlayerLevelBadge({ username: "Hero", xp: 250 });
assert.equal(badge.textContent, "3");
assert.equal(badge.hidden, false);

GamingSession.syncPlayerLevelBadge(null);
assert.equal(badge.hidden, true);

// Profile overview modal HTML check
const profileHtml = GamingSession.renderAccountProfileHtml({ username: "Hero", email: "hero@example.com", xp: 450 });
assert.ok(profileHtml.includes("@Hero"));
assert.ok(profileHtml.includes("LVL 4"));
assert.ok(profileHtml.includes("450 XP"));
assert.ok(profileHtml.includes("LEVEL 4"));
assert.ok(profileHtml.includes("0 / 250 XP TO LVL 5"));
console.log("  ✓ Frontend session.js level calculation, top-right badge, and profile modal HTML verified.");

// 3. Verify all game pages include session.js & main.css, and profile modal pages use renderAccountProfileHtml
const htmlPages = [
    "index.html",
    "game.html",
    "cricket.html",
    "word-bomb.html",
    "penalty-shootout.html",
    "mini-olympics.html",
    "puzzle-quest.html",
    "estimate-it.html",
    "mystery-country.html",
    "timeline.html"
];

for (const page of htmlPages) {
    const content = fs.readFileSync(path.join(__dirname, "../frontend", page), "utf8");
    assert.ok(content.includes("session.js"), `${page} must load session.js`);
    assert.ok(content.includes("main.css"), `${page} must load main.css`);
    assert.ok(content.includes("navigation-player"), `${page} must render .navigation-player`);
    assert.ok(content.includes("player-name"), `${page} must render .player-name`);
}

for (const modalController of [
    "../frontend/js/main.js",
    "../frontend/cricket.html",
    "../frontend/js/word-bomb.js",
    "../frontend/js/penalty-shootout/app.js"
]) {
    const src = fs.readFileSync(path.join(__dirname, modalController), "utf8");
    assert.ok(src.includes("renderAccountProfileHtml"), `${modalController} must render profile modal with level via renderAccountProfileHtml`);
}
console.log("  ✓ All 10 frontend pages and 4 profile modals verified.");

// 4. Verify cricket.html inline script parses cleanly
const cricketHtml = fs.readFileSync(path.join(__dirname, "../frontend/cricket.html"), "utf8");
const scriptMatches = [...cricketHtml.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)];
assert.ok(scriptMatches.length > 0, "cricket.html should have inline script");
for (const match of scriptMatches) {
    new vm.Script(match[1], { filename: "cricket.html-inline.js" });
}
console.log("  ✓ cricket.html inline script parses cleanly.");

// 5. Verify Mongoose User schema defaults, toJSON level transform, and awardUserXp
const User = require("../backend/models/User");
const { awardUserXp } = require("../backend/services/xp");

const newUserDoc = new User({ username: "FreshUser", usernameNormalized: "freshuser", email: "fresh@example.com" });
assert.equal(newUserDoc.xp, 0);
assert.equal(newUserDoc.level, 1);
assert.equal(newUserDoc.toJSON().level, 1);

const highXpDoc = new User({ username: "VetUser", usernameNormalized: "vetuser", email: "vet@example.com", xp: 700 });
assert.equal(highXpDoc.toJSON().level, 5);

// Test awardUserXp updating level as XP crosses thresholds
const fakeDbRecord = { _id: "u1", xp: 0, level: 1 };
const origFindByIdAndUpdate = User.findByIdAndUpdate;
const origFindById = User.findById;
const origUpdateOne = User.updateOne;
(async () => {
    try {
        User.findByIdAndUpdate = (_id, update) => ({
            select: async () => {
                if (update.$inc?.xp) fakeDbRecord.xp += update.$inc.xp;
                return { ...fakeDbRecord };
            }
        });
        User.findById = () => ({
            select: async () => ({ ...fakeDbRecord })
        });
        User.updateOne = async (_filter, update) => {
            if (update.$set?.level !== undefined) fakeDbRecord.level = update.$set.level;
            if (update.$max?.level !== undefined) fakeDbRecord.level = Math.max(fakeDbRecord.level || 1, update.$max.level);
        };

        let res = await awardUserXp("u1", 99);
        assert.equal(res.xp, 99);
        assert.equal(res.level, 1);
        assert.equal(fakeDbRecord.level, 1);

        res = await awardUserXp("u1", 1); // 100 XP -> LVL 2
        assert.equal(res.xp, 100);
        assert.equal(res.level, 2);
        assert.equal(fakeDbRecord.level, 2);

        res = await awardUserXp("u1", 150); // 250 XP -> LVL 3
        assert.equal(res.xp, 250);
        assert.equal(res.level, 3);
        assert.equal(fakeDbRecord.level, 3);

        res = await awardUserXp("u1", 750); // 1000 XP -> LVL 6
        assert.equal(res.xp, 1000);
        assert.equal(res.level, 6);
        assert.equal(fakeDbRecord.level, 6);
        console.log("  ✓ User model defaults, toJSON level, and awardUserXp level sync verified.");

        // 6. Playwright browser verification of top-right level badge and Player Profile modal
        const express = require("express");
        const { chromium } = require("@playwright/test");
        const apiApp = express();
        apiApp.use((req, res, next) => {
            res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
            res.setHeader("Access-Control-Allow-Credentials", "true");
            res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Browser-Session");
            if (req.method === "OPTIONS") return res.sendStatus(204);
            next();
        });
        apiApp.get("/api/v1/users/me", (_req, res) => {
            res.json({
                success: true,
                data: {
                    id: "u1",
                    username: "LevelHero",
                    email: "hero@example.com",
                    xp: 250,
                    level: 3,
                    notifiedLevel: 3
                }
            });
        });
        apiApp.get("/api/v1/penalty-shootout/profile", (_req, res) => {
            res.json({ success: true, data: { isGuest: true } });
        });
        apiApp.get("/api/v1/estimate-it/daily", (_req, res) => {
            res.json({ success: true, data: { gameDate: "2026-12-15", status: "completed", totalXp: 100, completedRounds: [], roundsTotal: 5 } });
        });

        const staticApp = express();
        staticApp.use(express.static(path.join(__dirname, "../frontend")));

        const apiSrv = await new Promise((resolve) => {
            const s = apiApp.listen(0, "127.0.0.1", () => resolve(s));
        });
        const frontSrv = await new Promise((resolve) => {
            const s = staticApp.listen(0, "127.0.0.1", () => resolve(s));
        });

        const apiPort = apiSrv.address().port;
        const frontUrl = `http://127.0.0.1:${frontSrv.address().port}`;
        let browser;
        try {
            try {
                browser = await chromium.launch({ headless: true, channel: "msedge" });
            } catch (_e1) {
                try {
                    browser = await chromium.launch({ headless: true, channel: "chrome" });
                } catch (_e2) {
                    browser = await chromium.launch({ headless: true });
                }
            }
            const context = await browser.newContext();
            const page = await context.newPage();
            await page.addInitScript((origin) => {
                window.GAMING_UNIVERSE_API_ORIGIN = origin;
            }, `http://127.0.0.1:${apiPort}`);

            for (const pagePath of ["/index.html", "/cricket.html", "/word-bomb.html", "/penalty-shootout.html"]) {
                await page.goto(`${frontUrl}${pagePath}`, { waitUntil: "domcontentloaded" });
                await page.waitForFunction(() => {
                    const name = document.querySelector(".navigation-player .player-name")?.textContent?.trim();
                    const lvl = document.querySelector(".navigation-player .player-level");
                    return name === "@LevelHero" && lvl && !lvl.hidden && lvl.textContent.trim() === "3";
                });
                await page.locator(".navigation-player").click();
                await page.locator(".auth-account-level").waitFor({ state: "visible" });
                const modalLevel = (await page.locator(".auth-account-level").textContent()).trim();
                const modalXp = (await page.locator(".auth-account-xp").textContent()).trim();
                const progressText = (await page.locator(".auth-account-progress-head").textContent()).trim();
                assert.equal(modalLevel, "LVL 3", `${pagePath}: modal must display LVL 3`);
                assert.equal(modalXp, "250 XP", `${pagePath}: modal must display 250 XP`);
                assert.ok(progressText.includes("LEVEL 3"), `${pagePath}: modal progress must display LEVEL 3`);
            }

            // Also check daily game page top-right level badge
            await page.goto(`${frontUrl}/estimate-it.html`, { waitUntil: "domcontentloaded" });
            await page.waitForFunction(() => {
                const name = document.querySelector(".navigation-player .player-name")?.textContent?.trim();
                const lvl = document.querySelector(".navigation-player .player-level");
                return name === "@LevelHero" && lvl && !lvl.hidden && lvl.textContent.trim() === "3";
            });
            console.log("  ✓ Playwright verified top-right LVL badge & Player Profile modal across pages.");
        } finally {
            if (browser) await browser.close();
            apiSrv.close();
            frontSrv.close();
        }

        console.log("\nAll Level System tests PASSED! ✓");
    } finally {
        User.findByIdAndUpdate = origFindByIdAndUpdate;
        User.findById = origFindById;
        User.updateOne = origUpdateOne;
    }
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
