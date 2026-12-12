"use strict";

const assert = require("assert");
const db = require("../frontend/js/penalty-shootout/database");
const engine = require("../frontend/js/penalty-shootout/engine");
const {
    createEmptyStats,
    computeDerivedRates,
    applyMatchToStats,
    calculateMatchXp
} = require("../backend/games/penaltyShootout");

console.log("Running Penalty Shootout test suite...\n");

// 1. Player and Country Database
console.log("1. Verifying FIFA 32-nation & 352-player database...");
assert.strictEqual(db.RANKING_SNAPSHOT.date, "2026-11-25", "Snapshot date must be recorded");
assert(db.RANKING_SNAPSHOT.source.includes("FIFA"), "Snapshot source must be recorded");

const teams = db.getAllTeams();
const allPlayers = db.getAllPlayers();
assert.strictEqual(teams.length, 32, "Must have top 32 FIFA nations");
assert.strictEqual(allPlayers.length, 352, "Must have 352 penalty takers (11 per nation)");

const seenNames = new Set();
const seenIds = new Set();
const seenCodes = new Set();

for (const t of teams) {
    assert(!seenCodes.has(t.code), `Duplicate country code: ${t.code}`);
    seenCodes.add(t.code);
    assert.strictEqual(t.players.length, 11, `${t.name} must have 11 penalty takers`);

    // Verify consistent normalization formula
    assert.strictEqual(
        t.countryRating,
        db.normalizeCountryRating(t.fifaPoints),
        `${t.name} rating must match normalization formula`
    );

    // Goalkeeper uniqueness & valid attributes
    assert(t.goalkeeper && t.goalkeeper.displayName, `${t.name} must have a goalkeeper`);
    assert(!seenNames.has(t.goalkeeper.displayName), `Duplicate GK name: ${t.goalkeeper.displayName}`);
    seenNames.add(t.goalkeeper.displayName);

    for (const p of t.players) {
        assert(!seenIds.has(p.id), `Duplicate player id: ${p.id}`);
        assert(!seenNames.has(p.displayName), `Duplicate player name across teams: ${p.displayName}`);
        seenIds.add(p.id);
        seenNames.add(p.displayName);

        assert(p.playerRating >= 1 && p.playerRating <= 100, `playerRating out of bounds for ${p.displayName}`);
        assert(p.penaltyRating >= 1 && p.penaltyRating <= 100, `penaltyRating out of bounds for ${p.displayName}`);
        assert(p.nationality === t.name, `Nationality mismatch for ${p.displayName}`);
        assert(p.shirtName && typeof p.shirtName === "string", `Missing shirtName for ${p.displayName}`);
        assert(Number.isInteger(p.shirtNumber) && p.shirtNumber >= 1, `Invalid shirtNumber for ${p.displayName}`);
        assert(p.status === "active" || p.status === "retired", `Invalid status for ${p.displayName}`);
        if (p.status === "retired") {
            assert(p.historicalShirtNumber, `Retired legend ${p.displayName} should identify historical shirt number`);
        }
    }
}

// Verify iconic stars & legends
const requiredNames = ["Cristiano Ronaldo", "Lionel Messi", "Pelé", "Diego Maradona"];
for (const name of requiredNames) {
    assert(allPlayers.some((p) => p.displayName === name), `Missing iconic player: ${name}`);
}

// Verify higher-ranked teams generally have stronger penalty takers & goalkeepers
const top8AvgPen = teams.slice(0, 8).reduce((s, t) => s + t.avgPenaltyRating, 0) / 8;
const bot8AvgPen = teams.slice(24, 32).reduce((s, t) => s + t.avgPenaltyRating, 0) / 8;
const top8AvgGk = teams.slice(0, 8).reduce((s, t) => s + t.goalkeeper.gkRating, 0) / 8;
const bot8AvgGk = teams.slice(24, 32).reduce((s, t) => s + t.goalkeeper.gkRating, 0) / 8;
assert(top8AvgPen > bot8AvgPen, `Top 8 avg penalty (${top8AvgPen}) should exceed bottom 8 (${bot8AvgPen})`);
assert(top8AvgGk > bot8AvgGk, `Top 8 avg GK (${top8AvgGk}) should exceed bottom 8 (${bot8AvgGk})`);
console.log("  ✓ 32 nations, 352 unique takers, normalization formula, and historical shirt numbers verified.");

// 2. Shooting Mechanics & Timing Profile
console.log("2. Testing timing windows, power tiers, and determinism...");
const lowProf = engine.computeTimingProfile(65);
const highProf = engine.computeTimingProfile(96);
assert(highProf.perfectWidth > lowProf.perfectWidth, "Higher penaltyRating must widen perfect timing window");
assert(highProf.baseSpread < lowProf.baseSpread, "Higher penaltyRating must tighten accuracy tolerance");
assert.strictEqual(engine.classifyPower(0.10, highProf), "weak");
assert.strictEqual(engine.classifyPower(highProf.perfectCenter, highProf), "perfect");
assert.strictEqual(engine.classifyPower(0.96, highProf), "overpowered");

// Determinism check: identical inputs + seed => identical output
const shooter = db.getPlayerById("pt-cristiano-ronaldo");
const gk = db.getTeamByCode("AR").goalkeeper;
const r1 = engine.resolvePenaltyKick({
    shooter,
    goalkeeper: gk,
    aimX: 0.72,
    aimY: 0.80,
    power: highProf.perfectCenter,
    gkZone: 2,
    aiDifficulty: 0.75,
    isHumanGK: false,
    seed: 123456
});
const r2 = engine.resolvePenaltyKick({
    shooter,
    goalkeeper: gk,
    aimX: 0.72,
    aimY: 0.80,
    power: highProf.perfectCenter,
    gkZone: 2,
    aiDifficulty: 0.75,
    isHumanGK: false,
    seed: 123456
});
assert.deepStrictEqual(r1, r2, "Same inputs and seed must produce identical result");

// Overpower shots miss much more frequently than perfect shots
let overMisses = 0;
let perfMisses = 0;
for (let i = 1; i <= 200; i++) {
    const pOver = engine.computeShotPlacement({ aimX: 0.65, aimY: 0.78, power: 0.98, penaltyRating: 82, seed: i });
    const pPerf = engine.computeShotPlacement({ aimX: 0.65, aimY: 0.78, power: 0.72, penaltyRating: 82, seed: i });
    if (!pOver.onTarget) overMisses++;
    if (!pPerf.onTarget) perfMisses++;
}
assert(overMisses > perfMisses + 30, `Overpower misses (${overMisses}) should far exceed perfect misses (${perfMisses})`);

// Weak shots easier to save than perfect shots when guessed correctly
let weakSaves = 0;
let perfSaves = 0;
for (let i = 1; i <= 200; i++) {
    const rw = engine.resolvePenaltyKick({ shooter, goalkeeper: gk, aimX: 0.68, aimY: 0.81, power: 0.14, gkZone: 2, aiDifficulty: 0.75, seed: i });
    const rp = engine.resolvePenaltyKick({ shooter, goalkeeper: gk, aimX: 0.68, aimY: 0.81, power: 0.72, gkZone: 2, aiDifficulty: 0.75, seed: i });
    if (rw.outcome === "saved") weakSaves++;
    if (rp.outcome === "saved") perfSaves++;
}
assert(weakSaves > perfSaves, `Weak shots (${weakSaves} saves) should be easier to save than optimal shots (${perfSaves} saves)`);
console.log("  ✓ Timing windows, overpower miss risk, weak-shot save curve, and determinism passed.");

// 3. Non-cheating AI verification
console.log("3. Testing non-cheating AI goalkeeper & shooter independence...");
const diveA = engine.decideAIGoalkeeperDive({ goalkeeper: gk, aiDifficulty: 0.85, seed: 999, recentPlayerZones: [] });
const diveB = engine.decideAIGoalkeeperDive({ goalkeeper: gk, aiDifficulty: 0.85, seed: 999, recentPlayerZones: [] });
assert.deepStrictEqual(diveA, diveB, "AI GK dive only depends on its own parameters and seed, never hidden player aim");
console.log("  ✓ AI independence verified.");

// 4. Match Rules: Early clinch when comeback impossible, and sudden death when tied after 5
console.log("4. Testing match rules, early clinch, and sudden death...");
const m1 = engine.createMatchState({ playerTeam: "AR", aiTeam: "FR", seed: 42 });
assert(m1.firstShooter === "player" || m1.firstShooter === "ai");

// Early clinch: AI takes 5 shots and scores 2; Player takes 4 shots and scores 3 -> Player wins immediately!
const clinchMatch = engine.createMatchState({ playerTeam: "AR", aiTeam: "FR", seed: 9, firstShooter: "ai" });
const aiSeq = ["goal", "miss", "goal", "miss", "miss"]; // 2 goals in 5 kicks
const plSeq = ["goal", "goal", "miss", "goal"]; // 3 goals in 4 kicks -> 3 > 2 + 0!
for (let r = 0; r < 5; r++) {
    const at = engine.getCurrentTaker(clinchMatch, "ai");
    engine.recordKickInMatch(clinchMatch, { shooterId: at.id, shooterName: at.displayName, outcome: aiSeq[r], outcomeDetail: aiSeq[r] });
    if (r < 4) {
        const pt = engine.getCurrentTaker(clinchMatch, "player");
        engine.recordKickInMatch(clinchMatch, { shooterId: pt.id, shooterName: pt.displayName, outcome: plSeq[r], outcomeDetail: plSeq[r] });
    }
}
assert.strictEqual(clinchMatch.status, "completed", "Match must end immediately when comeback is impossible");
assert.strictEqual(clinchMatch.winner, "player");
assert.strictEqual(clinchMatch.playerKicks.length, 4, "Winner does not take unnecessary 5th shot");
assert.strictEqual(clinchMatch.aiKicks.length, 5);

// Play 5 tied rounds (all goals) -> must enter sudden death, not finish early
const tiedMatch = engine.createMatchState({ playerTeam: "ES", aiTeam: "BR", seed: 10, firstShooter: "player" });
for (let i = 0; i < 10; i++) {
    const side = tiedMatch.currentTurnSide;
    const taker = engine.getCurrentTaker(tiedMatch, side);
    engine.recordKickInMatch(tiedMatch, {
        shooterId: taker.id,
        shooterName: taker.displayName,
        outcome: "goal",
        outcomeDetail: "goal",
        shotZone: { id: 0 },
        gkZone: 8
    });
}
assert.strictEqual(tiedMatch.status, "active", "Tied after 5 rounds must proceed to sudden death");
assert.strictEqual(tiedMatch.isSuddenDeath, true);
assert.strictEqual(tiedMatch.currentRound, 6);
assert.strictEqual(tiedMatch.playerKicks.length, 5);
assert.strictEqual(tiedMatch.aiKicks.length, 5);

// In Round 6, player scores, AI has NOT kicked yet -> match MUST stay active!
const sdPlayer = engine.getCurrentTaker(tiedMatch, "player");
engine.recordKickInMatch(tiedMatch, {
    shooterId: sdPlayer.id,
    shooterName: sdPlayer.displayName,
    outcome: "goal",
    outcomeDetail: "goal"
});
assert.strictEqual(tiedMatch.status, "active", "Match must wait for second team in sudden death");

// AI misses in Round 6 -> player wins
const sdAi = engine.getCurrentTaker(tiedMatch, "ai");
engine.recordKickInMatch(tiedMatch, {
    shooterId: sdAi.id,
    shooterName: sdAi.displayName,
    outcome: "miss",
    outcomeDetail: "over"
});
assert.strictEqual(tiedMatch.status, "completed");
assert.strictEqual(tiedMatch.winner, "player");
assert.strictEqual(tiedMatch.playerKicks.length, tiedMatch.aiKicks.length);
console.log("  ✓ Early clinch and 5-round + sudden death rules passed.");

// 5. World Cup R32 Seeded Draw & Progressive Difficulty
console.log("5. Testing World Cup R32 seeded draw & progressive difficulty...");
const wc = engine.createWorldCupTournament("BR", 777);
assert.strictEqual(wc.playerTeamCode, "BR", "World Cup must assign user's chosen nation");
assert.strictEqual(wc.rounds[0].length, 16, "R32 must have 16 matches (32 teams)");
const wcCodes = new Set();
for (const fx of wc.rounds[0]) {
    wcCodes.add(fx.teamACode);
    wcCodes.add(fx.teamBCode);
}
assert.strictEqual(wcCodes.size, 32, "All 32 nations must be uniquely placed in R32");

// Verify top-8 FIFA seeds are separated into Pot 1 vs Pot 4 matches (indices 0,2,4,...)
for (let idx = 0; idx < 16; idx += 2) {
    const tA = db.getTeamByCode(wc.rounds[0][idx].teamACode);
    const tB = db.getTeamByCode(wc.rounds[0][idx].teamBCode);
    assert(tA.fifaRank <= 8 && tB.fifaRank >= 25, `R32 match ${idx} should pair Pot 1 vs Pot 4`);
}

// Difficulty increases monotonically from R32 -> Final against the same benchmark team
const sampleOpp = db.getTeamByCode("DE");
const diffs = [0, 1, 2, 3, 4].map((s) => engine.computeWorldCupMatchDifficulty(s, sampleOpp));
for (let i = 1; i < diffs.length; i++) {
    assert(diffs[i] > diffs[i - 1], `WC difficulty at stage ${i} (${diffs[i]}) must exceed stage ${i - 1} (${diffs[i - 1]})`);
}

// Advance 1 round at a time cleanly
engine.advanceWorldCupTournament(wc, true, 5, 3);
assert.strictEqual(wc.status, "active", "Winning R32 must keep WC active in R16");
assert.strictEqual(wc.currentStageIndex, 1);
for (let s = 1; s < 5; s++) {
    assert.strictEqual(wc.currentStageIndex, s);
    engine.advanceWorldCupTournament(wc, true, 5, 4);
}
assert.strictEqual(wc.status, "champion");
assert.strictEqual(wc.championCode, wc.playerTeamCode);
console.log("  ✓ World Cup R32 seeded bracket and escalating Final difficulty verified.");

// 6. Stats & XP Persistence Helpers
console.log("6. Testing career stats, streak, player stats, and XP calculations...");
const empty = createEmptyStats();
const merged = applyMatchToStats(empty, {}, tiedMatch);
assert.strictEqual(merged.stats.matchesPlayed, 1);
assert.strictEqual(merged.stats.matchWins, 1);
assert.strictEqual(merged.stats.goals, 6);
assert.strictEqual(merged.stats.longestScoringStreak, 6);
assert.strictEqual(merged.stats.gkSaves, 0);
const derived = computeDerivedRates(merged.stats);
assert.strictEqual(derived.conversionRate, 100);
assert.strictEqual(calculateMatchXp({ mode: "quick", winner: "player" }), 100, "Quick match win must award 100 XP");
assert.strictEqual(calculateMatchXp({ mode: "quick", winner: "ai" }), 30, "Quick match loss must award 30 XP");
assert.strictEqual(calculateMatchXp({ mode: "world_cup", stageKey: "R32", winner: "player" }), 0, "Mid-tournament WC win must award 0 XP until tournament ends");
assert.strictEqual(calculateMatchXp({ mode: "world_cup", stageKey: "R32", winner: "ai" }), 50, "WC R32 elimination awards 50 participation XP");
assert.strictEqual(calculateMatchXp({ mode: "world_cup", stageKey: "QF", winner: "ai" }), 150, "WC QF elimination awards 50 + 2*50 = 150 XP");
assert.strictEqual(calculateMatchXp({ mode: "world_cup", stageKey: "FINAL", winner: "player" }), 300, "Winning full WC tournament (50 participation + 5 wins) must award 300 XP");
console.log("  ✓ Stats, streaks, player breakdown, and XP calculation verified.");

console.log("\nAll Penalty Shootout unit tests PASSED! ⚽✓");
