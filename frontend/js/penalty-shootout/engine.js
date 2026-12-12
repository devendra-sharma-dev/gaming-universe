(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        const db = require("./database");
        module.exports = factory(db);
    } else {
        root.PenaltyEngine = factory(root.PenaltyDatabase);
    }
}(typeof self !== "undefined" ? self : this, function (DB) {
    "use strict";

    const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

    /**
     * FNV-1a 32-bit string/number hash to integer seed.
     */
    function hashSeed() {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < arguments.length; i++) {
            const s = String(arguments[i]);
            for (let j = 0; j < s.length; j++) {
                h ^= s.charCodeAt(j);
                h = Math.imul(h, 16777619);
            }
        }
        return h >>> 0;
    }

    /**
     * Mulberry32 deterministic PRNG.
     */
    function createRng(seed) {
        let a = (typeof seed === "number" ? seed : hashSeed(seed)) >>> 0;
        return function next() {
            a |= 0;
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /**
     * Approximate normal distribution sample in [-3, 3] using Box-Muller.
     */
    function nextGaussian(rng) {
        const u1 = Math.max(1e-7, rng());
        const u2 = rng();
        const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
        return clamp(z, -2.8, 2.8);
    }

    /**
     * 9 Target Zones inside goal:
     * x in [-1, +1] (Left -1, Center 0, Right +1)
     * y in [0, 1]   (Ground 0, Crossbar 1)
     */
    const ZONES = Object.freeze([
        { id: 0, row: 0, col: 0, label: "Top Left", short: "TL", cx: -0.68, cy: 0.81 },
        { id: 1, row: 0, col: 1, label: "Top Center", short: "TC", cx: 0.0, cy: 0.81 },
        { id: 2, row: 0, col: 2, label: "Top Right", short: "TR", cx: 0.68, cy: 0.81 },
        { id: 3, row: 1, col: 0, label: "Mid Left", short: "ML", cx: -0.68, cy: 0.50 },
        { id: 4, row: 1, col: 1, label: "Mid Center", short: "MC", cx: 0.0, cy: 0.50 },
        { id: 5, row: 1, col: 2, label: "Mid Right", short: "MR", cx: 0.68, cy: 0.50 },
        { id: 6, row: 2, col: 0, label: "Low Left", short: "LL", cx: -0.68, cy: 0.19 },
        { id: 7, row: 2, col: 1, label: "Low Center", short: "LC", cx: 0.0, cy: 0.19 },
        { id: 8, row: 2, col: 2, label: "Low Right", short: "LR", cx: 0.68, cy: 0.19 }
    ]);

    function getZoneById(zoneId) {
        const idx = clamp(Math.round(Number(zoneId) || 0), 0, 8);
        return ZONES[idx];
    }

    function getZoneFromCoords(x, y) {
        const col = x < -0.333 ? 0 : (x > 0.333 ? 2 : 1);
        const row = y >= 0.667 ? 0 : (y >= 0.333 ? 1 : 2);
        return ZONES[row * 3 + col];
    }

    /**
     * Player penaltyRating controls the size of the perfect timing window and
     * accuracy tolerance (more forgiving controls, NOT an automatic conversion bonus).
     */
    function computeTimingProfile(penaltyRating) {
        const r = clamp(Number(penaltyRating) || 75, 1, 100);
        const rNorm = clamp((r - 40) / 60, 0, 1);

        const perfectCenter = 0.74;
        const perfectHalfWidth = 0.024 + 0.034 * rNorm; // Tighter skill window: 0.024 .. 0.058
        const perfectMin = Number((perfectCenter - perfectHalfWidth).toFixed(4));
        const perfectMax = Number((perfectCenter + perfectHalfWidth).toFixed(4));

        // Lower scatter for higher penaltyRating
        const baseSpread = Number((0.068 + (1 - rNorm) * 0.135).toFixed(4));

        return {
            penaltyRating: r,
            perfectCenter,
            perfectMin,
            perfectMax,
            perfectWidth: Number((perfectMax - perfectMin).toFixed(4)),
            baseSpread
        };
    }

    function classifyPower(power, profile) {
        const p = clamp(Number(power) || 0, 0, 1);
        if (p < 0.22) return "weak";
        if (p >= profile.perfectMin && p <= profile.perfectMax) return "perfect";
        if (p > profile.perfectMax) return "overpowered";
        return "normal";
    }

    /**
     * Computes actual ball placement at the goal plane from aim, power, shooter rating, and rng.
     */
    function computeShotPlacement(params) {
        const aimX = clamp(Number.isFinite(params.aimX) ? params.aimX : 0, -0.95, 0.95);
        const aimY = clamp(Number.isFinite(params.aimY) ? params.aimY : 0.5, 0.05, 0.95);
        const power = clamp(Number(params.power) || 0, 0.05, 1.0);
        const profile = computeTimingProfile(params.penaltyRating);
        const powerTier = classifyPower(power, profile);
        const rng = params.rng || createRng(params.seed || 1);

        let powerScatterMult = 1.0;
        let upwardOverpowerPush = 0;
        let outwardOverpowerPush = 0;

        if (powerTier === "perfect") {
            powerScatterMult = 0.62;
        } else if (powerTier === "weak") {
            powerScatterMult = 0.95 + (0.22 - power) * 1.1;
        } else if (powerTier === "normal") {
            const distFromPerfect = (profile.perfectMin - power) / Math.max(0.01, profile.perfectMin - 0.22);
            powerScatterMult = 0.78 + distFromPerfect * 0.25;
        } else {
            // Overpowered: excessive holding dramatically raises miss risk
            const excess = (power - profile.perfectMax) / Math.max(0.01, 1 - profile.perfectMax);
            powerScatterMult = 1.15 + excess * 2.25;
            upwardOverpowerPush = excess * 0.34;
            outwardOverpowerPush = Math.sign(aimX || (rng() < 0.5 ? -1 : 1)) * excess * 0.18;
        }

        const spread = profile.baseSpread * powerScatterMult;
        const dx = nextGaussian(rng) * spread * 0.65 + outwardOverpowerPush;
        const dy = nextGaussian(rng) * spread * 0.55 + upwardOverpowerPush;

        const actualX = Number(clamp(aimX + dx, -1.45, 1.45).toFixed(4));
        const actualY = Number(Math.max(0.02, aimY + dy).toFixed(4));

        const absX = Math.abs(actualX);
        const hitPost = absX >= 0.95 && absX <= 1.04 && actualY <= 1.04;
        const hitBar = actualY >= 0.95 && actualY <= 1.04 && absX <= 1.04;
        const woodwork = hitPost || hitBar;
        const offTarget = absX > 1.04 || actualY > 1.04;
        const onTarget = !woodwork && !offTarget;

        let missReason = null;
        if (woodwork) {
            missReason = hitBar && !hitPost ? "crossbar" : "post";
        } else if (actualY > 1.04) {
            missReason = "over";
        } else if (actualX < -1.04) {
            missReason = "wide_left";
        } else if (actualX > 1.04) {
            missReason = "wide_right";
        }

        // Ball flight speed: weak shots are noticeably slower & easier to save
        let flightTimeSec;
        if (powerTier === "weak") {
            flightTimeSec = 0.74 - (power / 0.22) * 0.10;
        } else if (powerTier === "normal") {
            flightTimeSec = 0.58 - ((power - 0.22) / Math.max(0.01, profile.perfectMin - 0.22)) * 0.14;
        } else if (powerTier === "perfect") {
            flightTimeSec = 0.38;
        } else {
            flightTimeSec = 0.32;
        }

        return {
            aimX,
            aimY,
            actualX,
            actualY,
            power,
            powerTier,
            profile,
            onTarget,
            woodwork,
            offTarget,
            missReason,
            flightTimeSec: Number(flightTimeSec.toFixed(3)),
            shotZone: getZoneFromCoords(clamp(actualX, -0.95, 0.95), clamp(actualY, 0.05, 0.95))
        };
    }

    /**
     * AI Goalkeeper prediction WITHOUT access to player's target selection!
     * Uses only goalkeeper attributes, aiDifficulty, optional past pattern (never current shot), and seed.
     */
    function decideAIGoalkeeperDive(params) {
        const gk = params.goalkeeper || { gkRating: 82, reach: 82, reaction: 82, prediction: 82 };
        const aiDiff = clamp(Number.isFinite(params.aiDifficulty) ? params.aiDifficulty : 0.65, 0.2, 1.0);
        const rng = createRng(params.seed || 1);
        const recentZones = Array.isArray(params.recentPlayerZones) ? params.recentPlayerZones : [];

        // Base zone weights: corners are far more common in shootouts than center
        const weights = [
            1.25, 0.25, 1.25, // Top L, C, R
            1.35, 0.35, 1.35, // Mid L, C, R
            1.55, 0.30, 1.55  // Low L, C, R
        ];

        // Higher prediction + aiDifficulty slightly reads repetitive past patterns (NOT current input)
        const patternReadStrength = ((gk.prediction || 80) / 100) * aiDiff;
        if (recentZones.length >= 2) {
            const last = recentZones[recentZones.length - 1];
            const prev = recentZones[recentZones.length - 2];
            if (last === prev && last >= 0 && last <= 8) {
                weights[last] += 0.9 * patternReadStrength;
            }
        }

        // Low-difficulty AI slightly over-commits to center or hesitates
        if (aiDiff < 0.5) {
            weights[4] += (0.5 - aiDiff) * 1.4;
        }

        const total = weights.reduce((a, b) => a + b, 0);
        let roll = rng() * total;
        let chosenZoneId = 6;
        for (let i = 0; i < weights.length; i++) {
            roll -= weights[i];
            if (roll <= 0) {
                chosenZoneId = i;
                break;
            }
        }

        const zone = getZoneById(chosenZoneId);
        return {
            zoneId: zone.id,
            row: zone.row,
            col: zone.col,
            label: zone.label,
            diveX: zone.cx,
            diveY: zone.cy
        };
    }

    /**
     * AI Shooter execution WITHOUT access to human goalkeeper's dive selection!
     */
    function generateAIShot(params) {
        const shooter = params.shooter || { penaltyRating: 82, playerRating: 82 };
        const aiDiff = clamp(Number.isFinite(params.aiDifficulty) ? params.aiDifficulty : 0.65, 0.2, 1.0);
        const rng = createRng(params.seed || 1);

        const profile = computeTimingProfile(shooter.penaltyRating);
        const skillFactor = clamp(0.45 * aiDiff + 0.55 * ((shooter.penaltyRating - 50) / 50), 0.15, 1.0);

        // AI picks intended corner/placement independently
        const cornerPick = rng();
        let aimX;
        let aimY;
        if (cornerPick < 0.14) {
            // Down the middle / Panenka risk
            aimX = (rng() - 0.5) * 0.24;
            aimY = 0.42 + rng() * 0.34;
        } else {
            const side = rng() < 0.5 ? -1 : 1;
            const cornerDepth = 0.50 + skillFactor * 0.32 + (rng() - 0.5) * 0.14;
            aimX = side * clamp(cornerDepth, 0.36, 0.88);
            const heightRoll = rng();
            if (heightRoll < 0.34) {
                aimY = 0.72 + rng() * 0.16; // Top corner
            } else if (heightRoll < 0.70) {
                aimY = 0.14 + rng() * 0.18; // Bottom corner
            } else {
                aimY = 0.42 + rng() * 0.22; // Mid side
            }
        }

        // AI timing power: higher aiDifficulty + rating hits sweet spot more often,
        // lower difficulty sometimes under-hits or over-hits
        const errorSpread = (1 - skillFactor) * 0.28 + 0.045;
        const rawPower = profile.perfectCenter + nextGaussian(rng) * errorSpread;
        const power = Number(clamp(rawPower, 0.15, 0.98).toFixed(3));

        return {
            aimX: Number(aimX.toFixed(3)),
            aimY: Number(aimY.toFixed(3)),
            power
        };
    }

    /**
     * Resolves a full penalty kick deterministically given shooter, goalkeeper, aim, power, gkZone, and seed.
     */
    function resolvePenaltyKick(params) {
        const shooter = params.shooter || { displayName: "Player", penaltyRating: 82 };
        const goalkeeper = params.goalkeeper || { displayName: "Keeper", gkRating: 82, reach: 82, reaction: 82, prediction: 82 };
        const aiDiff = clamp(Number.isFinite(params.aiDifficulty) ? params.aiDifficulty : 0.65, 0.2, 1.0);
        const isHumanGK = Boolean(params.isHumanGK);
        const seed = params.seed || 1;
        const rng = createRng(hashSeed(seed, "resolve"));

        const placement = computeShotPlacement({
            aimX: params.aimX,
            aimY: params.aimY,
            power: params.power,
            penaltyRating: shooter.penaltyRating,
            rng
        });

        const gkZoneObj = getZoneById(params.gkZone !== undefined ? params.gkZone : 4);

        // Effective GK attributes:
        // When AI is GK, aiDifficulty scales GK reaction/reach effectiveness.
        // When Human is GK, GK relies on goalkeeper's own reach/reaction + human's zone prediction.
        const gkEffScale = isHumanGK ? 1.0 : (0.68 + 0.34 * aiDiff);
        const reachNorm = clamp(((goalkeeper.reach || 80) / 100) * gkEffScale, 0.45, 1.05);
        const reactionNorm = clamp(((goalkeeper.reaction || 80) / 100) * gkEffScale, 0.45, 1.05);
        const ratingNorm = clamp(((goalkeeper.gkRating || 80) / 100) * gkEffScale, 0.45, 1.05);

        // Keeper's glove center moves slightly within the chosen zone toward the shot if reaction is high
        const diveX = gkZoneObj.cx;
        const diveY = gkZoneObj.cy;

        if (!placement.onTarget) {
            return {
                outcome: "miss",
                outcomeDetail: placement.missReason,
                ...placement,
                gkZone: gkZoneObj.id,
                gkZoneLabel: gkZoneObj.label,
                diveX,
                diveY,
                saveProbability: 0,
                dramaticMoment: placement.woodwork
            };
        }

        const shotCol = placement.shotZone.col;
        const shotRow = placement.shotZone.row;
        const gkCol = gkZoneObj.col;
        const gkRow = gkZoneObj.row;

        const sameCol = shotCol === gkCol;
        const sameRow = shotRow === gkRow;
        const dist = Math.hypot(placement.actualX - diveX, placement.actualY - diveY);

        let saveProbability = 0;

        if (!sameCol) {
            // Wrong direction normally results in a goal.
            // Exception: weak central trickle or shots passing close to a central keeper's reach.
            if (placement.powerTier === "weak" && Math.abs(placement.actualX) < 0.36 && gkCol === 1) {
                saveProbability = clamp(0.34 + 0.25 * reactionNorm - dist * 0.35, 0.10, 0.60);
            } else if (Math.abs(shotCol - gkCol) === 1 && dist < 0.46) {
                saveProbability = clamp(0.18 + 0.14 * reachNorm - dist * 0.32, 0.03, 0.24);
            } else {
                saveProbability = 0;
            }
        } else if (!sameRow) {
            // Correct horizontal direction, nearby/different height:
            // Diving to the right side (e.g. Mid-Right vs Top-Right/Low-Right) creates a real reach save chance.
            const heightDiff = Math.abs(placement.actualY - diveY);
            const rowDiff = Math.abs(shotRow - gkRow);
            if (placement.powerTier === "weak") {
                saveProbability = clamp(0.56 + 0.25 * reactionNorm - heightDiff * 0.38, 0.24, 0.84);
            } else if (rowDiff === 1) {
                const powerPenalty = placement.powerTier === "perfect" ? 0.06 : 0.01;
                saveProbability = clamp(
                    0.39 + 0.18 * reachNorm + 0.12 * reactionNorm - dist * 0.28 - powerPenalty,
                    0.20,
                    0.58
                );
            } else {
                saveProbability = clamp(0.17 + 0.12 * reachNorm - dist * 0.08, 0.08, 0.28);
            }
        } else {
            // Correct direction AND height -> Strong Save Opportunity!
            // Low-power shots are far easier to save; top-stanchion rockets can still beat the keeper.
            const powerDefensePenalty =
                placement.powerTier === "weak"
                    ? -0.22
                    : placement.powerTier === "normal"
                        ? 0.01
                        : placement.powerTier === "perfect"
                            ? 0.12
                            : 0.11;

            const cornerDifficulty = clamp((Math.abs(placement.actualX) - 0.45) * 0.24 + (placement.actualY > 0.78 ? 0.08 : 0), 0, 0.22);
            const rawSaveProb =
                0.75 +
                0.15 * reachNorm +
                0.12 * reactionNorm +
                0.08 * ratingNorm -
                dist * 0.30 -
                powerDefensePenalty -
                cornerDifficulty;

            // Never 100% guaranteed or 0% impossible on a right guess
            saveProbability = clamp(rawSaveProb, 0.34, 0.95);
        }

        const saveRoll = rng();
        const isSaved = saveRoll < saveProbability;

        return {
            outcome: isSaved ? "saved" : "goal",
            outcomeDetail: isSaved ? "saved" : "goal",
            ...placement,
            gkZone: gkZoneObj.id,
            gkZoneLabel: gkZoneObj.label,
            diveX,
            diveY,
            saveProbability: Number(saveProbability.toFixed(3)),
            dramaticMoment: isSaved || (placement.powerTier === "perfect" && Math.abs(placement.actualX) > 0.72)
        };
    }

    /**
     * Separate AI difficulty calculation for Quick Match from countryRating.
     */
    function computeQuickMatchAiDifficulty(opponentTeam, modeOverride = "auto") {
        if (modeOverride === "casual") return 0.42;
        if (modeOverride === "pro") return 0.68;
        if (modeOverride === "legend") return 0.90;
        const rating = opponentTeam?.countryRating || 80;
        return Number(clamp(0.42 + ((rating - 72) / 24) * 0.44, 0.40, 0.88).toFixed(2));
    }

    const WORLD_CUP_STAGES = Object.freeze([
        { index: 0, key: "R32", name: "Round of 32", teamsCount: 32, baseDifficulty: 0.45 },
        { index: 1, key: "R16", name: "Round of 16", teamsCount: 16, baseDifficulty: 0.60 },
        { index: 2, key: "QF", name: "Quarter-Finals", teamsCount: 8, baseDifficulty: 0.74 },
        { index: 3, key: "SF", name: "Semi-Finals", teamsCount: 4, baseDifficulty: 0.86 },
        { index: 4, key: "FINAL", name: "World Cup Final", teamsCount: 2, baseDifficulty: 0.97 }
    ]);

    function computeWorldCupMatchDifficulty(stageIndex, opponentTeam) {
        const stage = WORLD_CUP_STAGES[clamp(stageIndex, 0, 4)];
        const ratingNorm = clamp(((opponentTeam?.countryRating || 80) - 72) / 24, 0, 1);
        const combined = stage.baseDifficulty * 0.82 + ratingNorm * 0.16;
        return Number(clamp(combined, 0.40, 0.99).toFixed(2));
    }

    /**
     * Creates a shootout match state.
     * Enforces:
     * - Randomly determined first shooter at match start
     * - 5 initial penalties per team
     * - Alternate shooting & goalkeeping
     * - Equal penalties always taken before checking end-of-round winner
     * - Sudden death when tied after 5 rounds
     */
    function createMatchState(options) {
        const pInput = options.playerTeam !== undefined ? options.playerTeam : options.playerTeamCode;
        const aInput = options.aiTeam !== undefined ? options.aiTeam : options.aiTeamCode;
        const playerTeam = typeof pInput === "string"
            ? DB.getTeamByCode(pInput)
            : pInput;
        const aiTeam = typeof aInput === "string"
            ? DB.getTeamByCode(aInput)
            : aInput;

        if (!playerTeam || !aiTeam) {
            throw new Error("Both playerTeam and aiTeam are required.");
        }

        const seed = options.seed !== undefined ? options.seed : Math.floor(Math.random() * 1e9);
        const rng = createRng(hashSeed(seed, "coin-toss"));
        const firstShooter = options.firstShooter || (rng() < 0.5 ? "player" : "ai");

        const aiDifficulty = Number.isFinite(options.aiDifficulty)
            ? clamp(options.aiDifficulty, 0.2, 0.99)
            : computeQuickMatchAiDifficulty(aiTeam);

        return {
            matchId: options.matchId || `ps-${hashSeed(seed, playerTeam.code, aiTeam.code).toString(16)}`,
            mode: options.mode || "quick", // "quick" | "world_cup"
            stageKey: options.stageKey || null,
            stageName: options.stageName || "International Friendly",
            seed,
            firstShooter,
            aiDifficulty,
            playerTeamCode: playerTeam.code,
            aiTeamCode: aiTeam.code,
            playerScore: 0,
            aiScore: 0,
            playerKicks: [],
            aiKicks: [],
            currentRound: 1, // 1..5, then 6+ sudden death
            currentTurnSide: firstShooter, // "player" | "ai"
            isSuddenDeath: false,
            status: "active", // "active" | "completed"
            winner: null // "player" | "ai"
        };
    }

    function getCurrentTaker(matchState, side) {
        const team = side === "player"
            ? DB.getTeamByCode(matchState.playerTeamCode)
            : DB.getTeamByCode(matchState.aiTeamCode);
        const kicksCount = side === "player"
            ? matchState.playerKicks.length
            : matchState.aiKicks.length;
        return team.players[kicksCount % team.players.length];
    }

    function recordKickInMatch(matchState, kickResult) {
        if (matchState.status === "completed") {
            return matchState;
        }

        const side = matchState.currentTurnSide;
        const entry = {
            round: matchState.currentRound,
            side,
            shooterId: kickResult.shooterId,
            shooterName: kickResult.shooterName,
            outcome: kickResult.outcome, // "goal" | "saved" | "miss"
            outcomeDetail: kickResult.outcomeDetail,
            shotZoneId: kickResult.shotZone?.id ?? null,
            gkZoneId: kickResult.gkZone ?? null
        };

        if (side === "player") {
            matchState.playerKicks.push(entry);
            if (kickResult.outcome === "goal") matchState.playerScore += 1;
        } else {
            matchState.aiKicks.push(entry);
            if (kickResult.outcome === "goal") matchState.aiScore += 1;
        }

        // Standard football shootout clinch check during initial 5 rounds:
        // end immediately if comeback is mathematically impossible.
        if (!matchState.isSuddenDeath && matchState.playerKicks.length <= 5 && matchState.aiKicks.length <= 5) {
            const playerRem = 5 - matchState.playerKicks.length;
            const aiRem = 5 - matchState.aiKicks.length;
            if (matchState.playerScore > matchState.aiScore + aiRem) {
                matchState.status = "completed";
                matchState.winner = "player";
                return matchState;
            }
            if (matchState.aiScore > matchState.playerScore + playerRem) {
                matchState.status = "completed";
                matchState.winner = "ai";
                return matchState;
            }
        }

        const roundCompleted = matchState.playerKicks.length === matchState.aiKicks.length;

        if (!roundCompleted) {
            matchState.currentTurnSide = side === "player" ? "ai" : "player";
            return matchState;
        }

        // Both teams have completed the round!
        if (matchState.currentRound >= 5) {
            if (matchState.playerScore !== matchState.aiScore) {
                matchState.status = "completed";
                matchState.winner = matchState.playerScore > matchState.aiScore ? "player" : "ai";
                return matchState;
            }
            matchState.isSuddenDeath = true;
        }

        matchState.currentRound += 1;
        matchState.currentTurnSide = matchState.firstShooter;
        return matchState;
    }

    /**
     * Simulates an AI-vs-AI shootout using team ratings + controlled randomness (for WC bracket).
     */
    function simulateAiVsAiMatch(teamA, teamB, stageIndex, seed) {
        const rng = createRng(hashSeed(seed, teamA.code, teamB.code, stageIndex));
        const aStrength = teamA.countryRating * 0.65 + teamA.avgPenaltyRating * 0.20 + teamA.goalkeeper.gkRating * 0.15;
        const bStrength = teamB.countryRating * 0.65 + teamB.avgPenaltyRating * 0.20 + teamB.goalkeeper.gkRating * 0.15;
        const diff = (aStrength - bStrength) / 100;
        const aConv = clamp(0.73 + diff * 0.35, 0.52, 0.90);
        const bConv = clamp(0.73 - diff * 0.35, 0.52, 0.90);

        let aScore = 0;
        let bScore = 0;
        let round = 1;
        while (round <= 5 || aScore === bScore) {
            if (rng() < aConv) aScore += 1;
            if (rng() < bConv) bScore += 1;
            round += 1;
            if (round > 20 && aScore === bScore) {
                if (rng() < 0.5) aScore += 1;
                else bScore += 1;
                break;
            }
        }

        return {
            winnerCode: aScore > bScore ? teamA.code : teamB.code,
            loserCode: aScore > bScore ? teamB.code : teamA.code,
            scoreA: aScore,
            scoreB: bScore
        };
    }

    function shuffleWithRng(list, rng) {
        const copy = list.slice();
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            const tmp = copy[i];
            copy[i] = copy[j];
            copy[j] = tmp;
        }
        return copy;
    }

    /**
     * Creates a seeded 32-team World Cup knockout bracket starting at Round of 32.
     * Top FIFA-ranked nations are seeded into separate bracket halves/quarters so
     * stronger opponents are more likely to appear in later rounds (QF/SF/Final).
     */
    function createWorldCupTournament(playerTeamCodeOrSeed, maybeSeed) {
        let requestedCode = null;
        let tournamentSeed = maybeSeed;
        if (typeof playerTeamCodeOrSeed === "string") {
            requestedCode = playerTeamCodeOrSeed;
        } else if (typeof playerTeamCodeOrSeed === "number") {
            tournamentSeed = playerTeamCodeOrSeed;
        }
        if (tournamentSeed === undefined) {
            tournamentSeed = Math.floor(Math.random() * 1e9);
        }

        const rng = createRng(hashSeed(tournamentSeed, "wc-seeded-draw"));
        const byRank = DB.getAllTeams().slice().sort((a, b) => a.fifaRank - b.fifaRank);

        const pot1 = shuffleWithRng(byRank.slice(0, 8), rng);
        const pot2 = shuffleWithRng(byRank.slice(8, 16), rng);
        const pot3 = shuffleWithRng(byRank.slice(16, 24), rng);
        const pot4 = shuffleWithRng(byRank.slice(24, 32), rng);

        const playerTeam = (requestedCode && DB.getTeamByCode(requestedCode))
            || byRank[Math.floor(rng() * byRank.length)];

        // Order top seeds so #1-seed half & #2-seed half separate cleanly
        const r32Matches = new Array(16);
        for (let k = 0; k < 8; k++) {
            const p1 = pot1[k];
            const p4 = pot4[k];
            const mA = k * 2;
            r32Matches[mA] = {
                matchIndex: mA,
                teamACode: p1.code,
                teamBCode: p4.code,
                containsPlayer: p1.code === playerTeam.code || p4.code === playerTeam.code,
                winnerCode: null,
                scoreA: null,
                scoreB: null
            };

            const p2 = pot2[k];
            const p3 = pot3[k];
            const mB = k * 2 + 1;
            r32Matches[mB] = {
                matchIndex: mB,
                teamACode: p2.code,
                teamBCode: p3.code,
                containsPlayer: p2.code === playerTeam.code || p3.code === playerTeam.code,
                winnerCode: null,
                scoreA: null,
                scoreB: null
            };
        }

        return {
            tournamentId: `wc-${hashSeed(tournamentSeed, playerTeam.code).toString(16)}`,
            seed: tournamentSeed,
            playerTeamCode: playerTeam.code,
            currentStageIndex: 0, // 0=R32, 1=R16, 2=QF, 3=SF, 4=FINAL
            status: "active", // "active" | "eliminated" | "champion"
            rounds: [r32Matches],
            championCode: null
        };
    }

    function getCurrentWorldCupFixture(tournament) {
        if (!tournament || tournament.status !== "active") return null;
        const stage = WORLD_CUP_STAGES[tournament.currentStageIndex];
        const roundMatches = tournament.rounds[tournament.currentStageIndex] || [];
        const match = roundMatches.find((m) => m.containsPlayer) || null;
        if (!match) return null;

        const opponentCode = match.teamACode === tournament.playerTeamCode
            ? match.teamBCode
            : match.teamACode;
        const playerTeam = DB.getTeamByCode(tournament.playerTeamCode);
        const opponentTeam = DB.getTeamByCode(opponentCode);

        return {
            stage,
            match,
            playerTeam,
            opponentTeam,
            aiDifficulty: computeWorldCupMatchDifficulty(tournament.currentStageIndex, opponentTeam)
        };
    }

    /**
     * Records the player's match result for the current WC stage, simulates all other matches
     * in that round, and advances the bracket to the next stage (or ends as eliminated/champion).
     */
    function advanceWorldCupTournament(tournament, playerWon, playerScore, opponentScore) {
        if (!tournament || tournament.status !== "active") return tournament;
        const stageIdx = tournament.currentStageIndex;
        const roundMatches = tournament.rounds[stageIdx];

        for (let i = 0; i < roundMatches.length; i++) {
            const m = roundMatches[i];
            if (m.containsPlayer) {
                const isPlayerA = m.teamACode === tournament.playerTeamCode;
                const oppCode = isPlayerA ? m.teamBCode : m.teamACode;
                m.winnerCode = playerWon ? tournament.playerTeamCode : oppCode;
                m.scoreA = isPlayerA ? playerScore : opponentScore;
                m.scoreB = isPlayerA ? opponentScore : playerScore;
            } else if (!m.winnerCode) {
                const tA = DB.getTeamByCode(m.teamACode);
                const tB = DB.getTeamByCode(m.teamBCode);
                const sim = simulateAiVsAiMatch(
                    tA,
                    tB,
                    stageIdx,
                    hashSeed(tournament.seed, stageIdx, i)
                );
                m.winnerCode = sim.winnerCode;
                m.scoreA = sim.scoreA;
                m.scoreB = sim.scoreB;
            }
        }

        if (!playerWon) {
            tournament.status = "eliminated";
            // Simulate remaining rounds to know eventual champion for the bracket display
            let prevMatches = roundMatches;
            let sIdx = stageIdx + 1;
            while (sIdx < 5) {
                const nextMatches = [];
                for (let i = 0; i < prevMatches.length; i += 2) {
                    const tA = DB.getTeamByCode(prevMatches[i].winnerCode);
                    const tB = DB.getTeamByCode(prevMatches[i + 1].winnerCode);
                    const sim = simulateAiVsAiMatch(
                        tA,
                        tB,
                        sIdx,
                        hashSeed(tournament.seed, sIdx, i / 2)
                    );
                    nextMatches.push({
                        matchIndex: i / 2,
                        teamACode: tA.code,
                        teamBCode: tB.code,
                        containsPlayer: false,
                        winnerCode: sim.winnerCode,
                        scoreA: sim.scoreA,
                        scoreB: sim.scoreB
                    });
                }
                tournament.rounds.push(nextMatches);
                prevMatches = nextMatches;
                sIdx += 1;
            }
            const finalMatch = tournament.rounds[4]?.[0];
            tournament.championCode = finalMatch?.winnerCode || null;
            return tournament;
        }

        if (stageIdx === 4) {
            tournament.status = "champion";
            tournament.championCode = tournament.playerTeamCode;
            return tournament;
        }

        // Build next knockout round pairings from adjacent winners
        const nextStageIdx = stageIdx + 1;
        const nextMatches = [];
        for (let i = 0; i < roundMatches.length; i += 2) {
            const teamACode = roundMatches[i].winnerCode;
            const teamBCode = roundMatches[i + 1].winnerCode;
            nextMatches.push({
                matchIndex: i / 2,
                teamACode,
                teamBCode,
                containsPlayer: teamACode === tournament.playerTeamCode || teamBCode === tournament.playerTeamCode,
                winnerCode: null,
                scoreA: null,
                scoreB: null
            });
        }
        tournament.rounds.push(nextMatches);
        tournament.currentStageIndex = nextStageIdx;
        return tournament;
    }

    return {
        hashSeed,
        createRng,
        ZONES,
        WORLD_CUP_STAGES,
        getZoneById,
        getZoneFromCoords,
        computeTimingProfile,
        classifyPower,
        computeShotPlacement,
        decideAIGoalkeeperDive,
        generateAIShot,
        resolvePenaltyKick,
        computeQuickMatchAiDifficulty,
        computeWorldCupMatchDifficulty,
        createMatchState,
        getCurrentTaker,
        recordKickInMatch,
        simulateAiVsAiMatch,
        createWorldCupTournament,
        getCurrentWorldCupFixture,
        advanceWorldCupTournament
    };
}));
