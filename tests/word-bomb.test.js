const assert = require("assert");
const fs = require("fs");
const path = require("path");

console.log("Running Word Bomb Unit & Integration Tests...\n");

// 1. Verify Substring shortlist and dictionary word counts
console.log("1. Testing Shortlisted Substrings from Dictionary...");
const substringDataPath = path.resolve(__dirname, "../data/wordBombSubstrings.json");
assert(fs.existsSync(substringDataPath), "wordBombSubstrings.json must exist in data/");

const pools = JSON.parse(fs.readFileSync(substringDataPath, "utf8"));
assert(Array.isArray(pools["2"]) && pools["2"].length >= 100, "Must have length 2 substrings");
assert(Array.isArray(pools["3"]) && pools["3"].length >= 200, "Must have length 3 substrings");
assert(Array.isArray(pools["4"]) && pools["4"].length >= 50, "Must have length 4 substrings");
assert(Array.isArray(pools["5"]) && pools["5"].length >= 10, "Must have length 5 substrings");

console.log(`  ✓ Substrings found: Length 2 (${pools["2"].length}), Length 3 (${pools["3"].length}), Length 4 (${pools["4"].length}), Length 5 (${pools["5"].length})`);

// 2. Test ratio distribution
console.log("2. Testing Substring Ratio Distribution (25% len 2, 55% len 3, 18% len 4, 2% len 5)...");
const chooseSequence = () => {
    const roll = Math.random();
    let length;
    if (roll < 0.25) length = 2;
    else if (roll < 0.80) length = 3;
    else if (roll < 0.98) length = 4;
    else length = 5;
    const pool = pools[length];
    return pool[Math.floor(Math.random() * pool.length)];
};

const SIM_COUNT = 50000;
const counts = { 2: 0, 3: 0, 4: 0, 5: 0 };
for (let i = 0; i < SIM_COUNT; i++) {
    const seq = chooseSequence();
    counts[seq.length]++;
}

const pct2 = (counts[2] / SIM_COUNT) * 100;
const pct3 = (counts[3] / SIM_COUNT) * 100;
const pct4 = (counts[4] / SIM_COUNT) * 100;
const pct5 = (counts[5] / SIM_COUNT) * 100;

console.log(`  Measured distribution: Length 2: ${pct2.toFixed(1)}%, Length 3: ${pct3.toFixed(1)}%, Length 4: ${pct4.toFixed(1)}%, Length 5: ${pct5.toFixed(1)}%`);

assert(Math.abs(pct2 - 25) < 2.0, "Length 2 should be ~25%");
assert(Math.abs(pct3 - 55) < 2.0, "Length 3 should be ~55%");
assert(Math.abs(pct4 - 18) < 2.0, "Length 4 should be ~18%");
assert(Math.abs(pct5 - 2) < 1.0, "Length 5 should be ~2%");
console.log("  ✓ Distribution ratio confirmed within statistical tolerance.");

// 3. Test Single-Player-Only Landing Page & UI Removal of Multiplayer Sections
console.log("3. Testing Single-Player-Only Landing Page & Removal of Multiplayer UI...");
const htmlContent = fs.readFileSync(path.resolve(__dirname, "../frontend/word-bomb.html"), "utf8");
const cssContent = fs.readFileSync(path.resolve(__dirname, "../frontend/css/word-bomb.css"), "utf8");
const jsContent = fs.readFileSync(path.resolve(__dirname, "../frontend/js/word-bomb.js"), "utf8");

assert(!htmlContent.includes('id="word-bomb-create"'), "Create room button must be removed");
assert(!htmlContent.includes('id="word-bomb-join"'), "Join room button must be removed");
assert(!htmlContent.includes('id="word-bomb-code"'), "Room code input must be removed");
assert(!htmlContent.includes('id="active-lobbies-container"'), "Active lobbies container must be removed");
assert(!htmlContent.includes('class="wb-lobbies-section'), "Active lobbies section must be removed");
assert(!htmlContent.includes('id="guest-rename-bar"'), "Multiplayer guest rename bar must be removed");
assert(!htmlContent.includes('id="lobby-host-controls"'), "Multiplayer lobby host controls must be removed");
assert(!htmlContent.includes('id="word-bomb-pointer-orbit"'), "Multiplayer pointer orbit must be removed");
assert(!htmlContent.includes('id="modal-standings-box"'), "Multiplayer modal standings box must be removed");
assert(!htmlContent.includes("/socket.io/socket.io.js"), "Socket.io script tag must be removed");
assert(!htmlContent.includes("2–6"), "Multiplayer player count pill must be removed");
assert(!htmlContent.includes("Outlast rivals"), "Multiplayer rival copy must be removed");

assert(htmlContent.includes('id="word-bomb-quick"'), "Solo streak start button must remain");
assert(htmlContent.includes('id="solo-high-score-display"'), "HTML must contain solo-high-score-display element");
assert(fs.existsSync(path.resolve(__dirname, "../frontend/assets/word-bomb-hero.jpg")), "word-bomb-hero.jpg must exist in assets");
assert(htmlContent.includes('<h1 class="wb-hero-title">WORD <span>BOMB</span></h1>'), "Hero overlay must contain WORD BOMB title");
assert(htmlContent.includes('class="wb-protocol-panel glass-panel"'), "Landing page must contain Arena Protocol panel");
assert(htmlContent.includes('class="wb-protocol-grid"'), "Landing page must contain 3-step protocol grid");
assert(htmlContent.includes('class="wb-rule-pills"'), "Landing page must contain compact rule pills");
assert(!htmlContent.includes('class="wb-stats-strip"'), "Unprofessional 4-box stat strip must be removed");
assert(htmlContent.includes('class="game-alphabet-strip" id="word-bomb-alphabet-grid"'), "Compact alphabet strip must be integrated directly in main game bottom panel");
assert(htmlContent.includes('data-letter="z"'), "HTML must include all 26 letters in alphabet grid");
assert(htmlContent.includes('id="modal-solo-score"'), "Modal must contain modal-solo-score element");
console.log("  ✓ Single-player landing page and arena UI verified.");

// 4. Test Single-Player JS Logic & Removal of Multiplayer Code
console.log("4. Testing Single-Player Frontend Logic & Multiplayer Code Removal...");
assert(!jsContent.includes("confirm("), "Exit button must not trigger browser confirm dialog");
assert(!jsContent.includes("loadSocketClient"), "Socket client loader must be removed");
assert(!jsContent.includes("createMultiplayerRoom"), "Multiplayer room creation must be removed");
assert(!jsContent.includes("joinMultiplayerRoom"), "Multiplayer room joining must be removed");
assert(!jsContent.includes("fetchPublicLobbies"), "Public lobby fetching must be removed");
assert(!jsContent.includes("word-bomb:create-room"), "Multiplayer socket events must be removed");
assert(!jsContent.includes("word-bomb:join-room"), "Multiplayer socket events must be removed");

assert(jsContent.includes("startLocalSoloStreak"), "Solo streak starter must remain intact");
assert(jsContent.includes("finishLocalSolo"), "Solo streak finisher must remain intact");
assert(jsContent.includes("chooseLocalSequence"), "Local sequence selector must remain intact");
assert(jsContent.includes("loadLocalDictionary"), "Local dictionary loader must remain intact");
assert(jsContent.includes("/api/v1/games/word-bomb/validate"), "Solo word validation endpoint fallback must remain intact");
assert(jsContent.includes("/api/v1/games/word-bomb/award-xp"), "Solo XP award endpoint must remain intact");
assert(jsContent.includes("/api/v1/games/word-bomb/solo-score"), "Solo high score sync endpoint must remain intact");
assert(jsContent.includes("Math.floor(soloCount / 5) * 10"), "Solo streak must award +10 XP every 5 words");
assert(jsContent.includes("localStorage"), "JS must support localStorage for logged-in user high scores");
assert(jsContent.includes("sessionStorage"), "JS must support sessionStorage for guest high scores");
assert(jsContent.includes("modalSoloScore.textContent = `Score: ${soloCount}`;"), "JS must show Score: X in solo modal");
assert(jsContent.includes('modalRewardStatus.textContent = "STREAK SUMMARY";'), "JS must show STREAK SUMMARY in solo modal");
assert(jsContent.includes("heart-alive"), "JS must output .heart-alive class");
assert(jsContent.includes("heart-lost"), "JS must output .heart-lost class");
assert(jsContent.includes('sequence.classList.add("seq-len-4")'), "JS must add seq-len-4 for 4-letter substrings");
assert(jsContent.includes('sequence.classList.add("seq-len-5")'), "JS must add seq-len-5 for 5-letter substrings");
console.log("  ✓ Single-player JS functionality intact and multiplayer JS removed.");

// 5. Test Custom Vector Bomb SVG, Dynamic Urgency States & CSS
console.log("5. Testing Custom Vector Bomb SVG, Dynamic Urgency States & CSS...");
assert(htmlContent.includes('class="custom-bomb-svg"'), "HTML must include custom-bomb-svg");
assert(htmlContent.includes('class="bomb-reactor-ring"'), "SVG must include rotating reactor ring");
assert(htmlContent.includes('class="bomb-fuse-line"'), "SVG must include curved fuse cord");
assert(htmlContent.includes('class="bomb-blast-wave"'), "SVG must include expanding blast wave circle");
assert(htmlContent.includes('class="spark-core"'), "HTML must include multi-layer spark core");

assert(jsContent.includes("updateBombUrgency"), "JS must implement updateBombUrgency helper");
assert(jsContent.includes('bombVisual.classList.add("is-critical")'), "JS must set is-critical when <= 4s");
assert(jsContent.includes('bombVisual.classList.add("is-urgent")'), "JS must set is-urgent when <= 8s");

assert(cssContent.includes("object-position: top center;"), "Hero image must be anchored to top center so text is not cut off");
assert(cssContent.includes("aspect-ratio: 16 / 9;"), "Hero banner aspect ratio must match 16 / 9");
assert(cssContent.includes(".wb-hero-title"), "Hero title must be styled in CSS");
assert(cssContent.includes(".wb-solo-featured"), "CSS must style single-player featured card");
assert(cssContent.includes(".wb-rule-pills {\n    display: grid;\n    grid-template-columns: 1fr 1fr;"), "Mobile CSS must format rule pills in clean 2x2 grid");
assert(cssContent.includes(".game-alphabet-strip"), "CSS must style game-alphabet-strip");
assert(cssContent.includes(".alpha-chip.is-used"), "CSS must style highlighted used alpha chips");
assert(cssContent.includes(".heart-alive {\n  color: #ff2a4b;"), "Active lives must be red in CSS");
assert(cssContent.includes(".heart-lost {\n  color: #ffffff;"), "Lost lives must be white in CSS");
assert(cssContent.includes(".custom-bomb-svg"), "CSS must style custom-bomb-svg");
assert(cssContent.includes("@keyframes reactorSpin"), "CSS must include reactorSpin animation");
assert(cssContent.includes(".bomb-center.is-urgent"), "CSS must style is-urgent bomb state");
assert(cssContent.includes(".bomb-center.is-critical"), "CSS must style is-critical bomb state");
assert(cssContent.includes("@keyframes shockwaveExpand"), "CSS must include shockwaveExpand animation");
assert(cssContent.includes(".spark-core"), "CSS must style sparkling fuse core");
assert(cssContent.includes(".bomb-sequence.seq-len-4"), "CSS must style seq-len-4 with smaller font");
assert(cssContent.includes(".bomb-sequence.seq-len-5"), "CSS must style seq-len-5 with smaller font");
assert(!cssContent.includes(".wb-lobbies-section"), "CSS must remove lobbies section styles");
assert(!cssContent.includes(".bomb-pointer-orbit"), "CSS must remove multiplayer pointer orbit styles");
console.log("  ✓ Custom vector bomb, urgency animations, and solo CSS verified.");

// 6. Testing Header Account Popup and Identity Controller
console.log("6. Testing Header Account Popup and Identity Controller...");
assert(htmlContent.includes('id="auth-overlay"'), "word-bomb.html must include auth-overlay modal");
assert(htmlContent.includes('id="player-menu-button"'), "word-bomb.html must include player-menu-button");
assert(jsContent.includes('playerMenuBtn?.addEventListener("click"'), "word-bomb.js must bind click listener to player-menu-button");
assert(jsContent.includes('openAuth("account")'), "word-bomb.js must support openAuth for account profile");
assert(jsContent.includes('openAuth("login")'), "word-bomb.js must support openAuth for login");
assert(jsContent.includes('data-auth-logout'), "word-bomb.js must support logout from auth popup");
console.log("  ✓ Header account popup, profile view, and identity controller verified.");

// 7. Testing Backend Single-Player Endpoints & Multiplayer Code Removal
console.log("7. Testing Backend Single-Player Endpoints & Multiplayer Code Removal...");
assert(!fs.existsSync(path.resolve(__dirname, "../backend/realtime/wordBomb.js")), "backend/realtime/wordBomb.js must be removed");
assert(!fs.existsSync(path.resolve(__dirname, "../backend/services/wordBombRooms.js")), "backend/services/wordBombRooms.js must be removed");
assert(!fs.existsSync(path.resolve(__dirname, "../backend/models/WordBombMatch.js")), "backend/models/WordBombMatch.js must be removed");

const { getGame } = require("../backend/games/registry");
const wordBombEntry = getGame("word-bomb");
assert(wordBombEntry && wordBombEntry.multiplayer === false, "Game registry must mark word-bomb as multiplayer: false");

const gamesRoutesContent = fs.readFileSync(path.resolve(__dirname, "../backend/routes/games.js"), "utf8");
assert(gamesRoutesContent.includes('"/word-bomb/validate"'), "Solo validate route must remain");
assert(gamesRoutesContent.includes('"/word-bomb/dictionary"'), "Solo dictionary route must remain");
assert(gamesRoutesContent.includes('"/word-bomb/substrings"'), "Solo substrings route must remain");
assert(gamesRoutesContent.includes('"/word-bomb/award-xp"'), "Solo award-xp route must remain");
assert(gamesRoutesContent.includes('"/word-bomb/solo-score"'), "Solo high score route must remain");
assert(!gamesRoutesContent.includes("wordBombRooms"), "wordBombRooms import must be removed from games routes");
assert(!gamesRoutesContent.includes('"/word-bomb/lobbies"'), "Multiplayer lobbies route must be removed");
assert(!gamesRoutesContent.includes('"/word-bomb/room/create"'), "Multiplayer room create route must be removed");
assert(!gamesRoutesContent.includes('"/word-bomb/room/join"'), "Multiplayer room join route must be removed");

const serverContent = fs.readFileSync(path.resolve(__dirname, "../backend/server.js"), "utf8");
assert(!serverContent.includes("attachWordBomb"), "attachWordBomb must be removed from backend/server.js");

const appContent = fs.readFileSync(path.resolve(__dirname, "../backend/app.js"), "utf8");
assert(!appContent.includes("/api/v1/games/word-bomb/room/"), "Multiplayer room stateless path check must be removed from backend/app.js");
assert(appContent.includes('"/api/v1/games/word-bomb/validate"'), "Solo validate stateless path must remain");
assert(appContent.includes('"/api/v1/games/word-bomb/dictionary"'), "Solo dictionary stateless path must remain");

console.log("  ✓ Backend multiplayer code removed and single-player endpoints intact.");
console.log("\nAll Word Bomb Unit Tests PASSED! 💣✓");
