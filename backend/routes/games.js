const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");

const TicTacToeMatch = require("../models/TicTacToeMatch");
const User = require("../models/User");
const { requireAuth } = require("../middleware/auth");
const {
    chooseComputerMove,
    chooseInfiniteComputerMove,
    getBoardResult
} = require("../games/ticTacToe");
const { awardTicTacToeWinXp, awardUserXp, TIC_TAC_TOE_WIN_XP } = require("../services/xp");
const { recordGamePerformance } = require("../services/leaderboard");
const { calculateLevelFromXp } = require("../utils/level");
const createHttpError = require("../utils/httpError");
const { games } = require("../games/registry");

const router = express.Router();
const matchLocks = new Map();

const asyncRoute = (handler) => (request, response, next) =>
    Promise.resolve(handler(request, response, next)).catch(next);

const withMatchLock = (matchId, operation) => {
    const previous = matchLocks.get(matchId) || Promise.resolve();
    const current = previous.catch(() => {}).then(operation);

    matchLocks.set(matchId, current);

    return current.finally(() => {
        if (matchLocks.get(matchId) === current) {
            matchLocks.delete(matchId);
        }
    });
};

const toPublicMatch = (match, totalXp = null) => ({
    matchId: match.matchId,
    mode: match.mode,
    variant: match.variant || "standard",
    moveOrder: {
        X: match.xMoves || [],
        O: match.oMoves || []
    },
    board: match.board,
    currentTurn: match.currentTurn,
    status: match.status,
    winner: match.winnerSymbol,
    winningCells: match.winningCells,
    xpAwarded: totalXp !== null,
    xpEarned: totalXp !== null ? TIC_TAC_TOE_WIN_XP : 0,
    totalXp,
    level: totalXp !== null ? calculateLevelFromXp(totalXp) : null,
    players: match.players.map((player) => ({
        username: player.username,
        symbol: player.symbol
    }))
});

router.get("/registry", (_request, response) => {
    response.json({ success: true, data: { games } });
});

router.get("/word-bomb/validate", (request, response) => {
    const word = String(request.query?.word || "").trim().toLowerCase();
    const { hasWord } = require("../services/wordnikDictionary");
    const valid = /^[a-z]{3,64}$/.test(word) && hasWord(word);
    response.json({ success: true, valid, word });
});

router.get("/word-bomb/dictionary", (_request, response) => {
    const { getDictionaryFilePath } = require("../services/wordnikDictionary");
    const file = getDictionaryFilePath();
    if (!file) {
        return response.status(404).json({ success: false, error: { message: "Dictionary unavailable." } });
    }
    response.setHeader("Cache-Control", "public, max-age=86400");
    response.sendFile(file);
});

router.get("/word-bomb/substrings", (_request, response) => {
    const path = require("path");
    const file = path.resolve(__dirname, "../../data/wordBombSubstrings.json");
    if (!require("fs").existsSync(file)) {
        return response.status(404).json({ success: false, error: { message: "Substrings unavailable." } });
    }
    response.setHeader("Cache-Control", "public, max-age=86400");
    response.sendFile(file);
});

router.use(requireAuth);

router.post(
    "/word-bomb/award-xp",
    asyncRoute(async (request, response) => {
        const xpEarned = parseInt(request.body?.xpEarned, 10) || 0;
        const soloScore = Math.max(0, Math.min(parseInt(request.body?.soloScore, 10) || 0, 100000));
        const validXp = xpEarned > 0 ? Math.min(xpEarned, 1000) : 0;
        if (validXp <= 0 && soloScore <= 0) {
            return response.json({
                success: true,
                data: {
                    xpEarned: 0,
                    totalXp: request.user.xp,
                    level: calculateLevelFromXp(request.user.xp || 0),
                    wordBombHighScore: request.user.wordBombHighScore || 0
                }
            });
        }
        const user = await awardUserXp(request.user._id, validXp, {
            maxUpdate: soloScore > 0 ? { wordBombHighScore: soloScore } : null,
            select: "xp level username wordBombHighScore"
        });
        if (soloScore > 0 && mongoose.connection.readyState === 1) {
            await recordGamePerformance({
                userId: request.user._id,
                gameId: "word-bomb",
                primaryScore: soloScore,
                tieBreaker: validXp,
                skipDedupe: true,
                achievedAt: new Date()
            }).catch(() => {});
        }
        const totalXp = user ? user.xp : (request.user.xp + validXp);
        response.json({
            success: true,
            data: {
                xpEarned: validXp,
                totalXp,
                level: user ? user.level : calculateLevelFromXp(totalXp),
                wordBombHighScore: user ? (user.wordBombHighScore || 0) : Math.max(request.user.wordBombHighScore || 0, soloScore)
            }
        });
    })
);

router.post(
    "/word-bomb/solo-score",
    asyncRoute(async (request, response) => {
        const score = Math.max(0, Math.min(parseInt(request.body?.score, 10) || 0, 100000));
        if (score <= 0) {
            return response.json({
                success: true,
                data: { wordBombHighScore: request.user.wordBombHighScore || 0 }
            });
        }
        const user = await User.findByIdAndUpdate(
            request.user._id,
            { $max: { wordBombHighScore: score } },
            { new: true }
        ).select("wordBombHighScore");
        if (score > 0 && mongoose.connection.readyState === 1) {
            await recordGamePerformance({
                userId: request.user._id,
                gameId: "word-bomb",
                primaryScore: score,
                tieBreaker: 0,
                skipDedupe: true,
                achievedAt: new Date()
            }).catch(() => {});
        }
        response.json({
            success: true,
            data: { wordBombHighScore: user ? (user.wordBombHighScore || 0) : Math.max(request.user.wordBombHighScore || 0, score) }
        });
    })
);

router.post(
    "/cricket/award-xp",
    asyncRoute(async (request, response) => {
        const xpEarned = parseInt(request.body?.xpEarned, 10) || 0;
        if (xpEarned <= 0) {
            return response.json({
                success: true,
                data: {
                    xpEarned: 0,
                    totalXp: request.user.xp,
                    level: calculateLevelFromXp(request.user.xp || 0)
                }
            });
        }

        const validXp = Math.min(xpEarned, 2000);
        const runs = Math.max(0, Math.min(parseInt(request.body?.runs, 10) || 0, 500));
        const sixes = Math.max(0, Math.min(parseInt(request.body?.sixes, 10) || 0, 50));
        const user = await awardUserXp(request.user._id, validXp, { select: "xp level username" });
        if (runs > 0 && mongoose.connection.readyState === 1) {
            await recordGamePerformance({
                userId: request.user._id,
                gameId: "cricket",
                primaryScore: runs,
                tieBreaker: sixes,
                skipDedupe: true,
                achievedAt: new Date()
            }).catch(() => {});
        }
        const totalXp = user ? user.xp : (request.user.xp + validXp);

        response.json({
            success: true,
            data: {
                xpEarned: validXp,
                totalXp,
                level: user ? user.level : calculateLevelFromXp(totalXp)
            }
        });
    })
);

router.post(
    "/tic-tac-toe/computer/matches",
    asyncRoute(async (request, response) => {
        const variant = request.body?.variant === "infinite" ? "infinite" : "standard";

        const match = await TicTacToeMatch.create({
            matchId: crypto.randomUUID(),
            mode: "computer",
            variant,
            xMoves: [],
            oMoves: [],
            players: [
                {
                    userId: request.user._id,
                    username: request.user.username,
                    symbol: "X"
                }
            ],
            board: Array(9).fill(null),
            currentTurn: "X",
            status: "active"
        });

        response.status(201).json({
            success: true,
            data: {
                match: toPublicMatch(match)
            }
        });
    })
);

router.get(
    "/tic-tac-toe/computer/matches/:matchId",
    asyncRoute(async (request, response) => {
        const match = await TicTacToeMatch.findOne({
            matchId: request.params.matchId,
            mode: "computer",
            "players.userId": request.user._id
        });

        if (!match) {
            throw createHttpError(404, "Match not found.");
        }

        response.json({
            success: true,
            data: {
                match: toPublicMatch(match)
            }
        });
    })
);

router.post(
    "/tic-tac-toe/computer/matches/:matchId/moves",
    asyncRoute(async (request, response) => {
        const { matchId } = request.params;

        const result = await withMatchLock(matchId, async () => {
            const match = await TicTacToeMatch.findOne({
                matchId,
                mode: "computer",
                "players.userId": request.user._id
            });

            if (!match) {
                throw createHttpError(404, "Match not found.");
            }

            if (match.status !== "active") {
                throw createHttpError(409, "This match has already ended.");
            }

            if (match.currentTurn !== "X") {
                throw createHttpError(409, "It is not your turn.");
            }

            const cell = request.body.cell;

            if (!Number.isInteger(cell) || cell < 0 || cell > 8) {
                throw createHttpError(400, "Choose a valid board cell.");
            }

            if (match.board[cell]) {
                throw createHttpError(409, "That board cell is already occupied.");
            }

            const isInfinite = match.variant === "infinite";

            if (isInfinite) {
                if (!Array.isArray(match.xMoves)) match.xMoves = [];
                if (!Array.isArray(match.oMoves)) match.oMoves = [];

                // When player places 4th marker, oldest vanishes automatically
                if (match.xMoves.length >= 3) {
                    const oldestX = match.xMoves.shift();
                    match.board[oldestX] = null;
                }

                match.board[cell] = "X";
                match.xMoves.push(cell);
                match.markModified("board");
                match.markModified("xMoves");

                let boardResult = getBoardResult(match.board);
                let totalXp = null;

                if (boardResult.status === "won") {
                    match.status = "won";
                    match.winnerSymbol = boardResult.winner;
                    match.winningCells = boardResult.winningCells;
                    match.winnerUserId = request.user._id;

                    await match.save();
                    totalXp = await awardTicTacToeWinXp({
                        matchId,
                        userId: request.user._id
                    });
                } else {
                    match.currentTurn = "O";
                    const computerCell = chooseInfiniteComputerMove(
                        match.board,
                        match.oMoves,
                        match.xMoves
                    );

                    if (computerCell !== null) {
                        if (match.oMoves.length >= 3) {
                            const oldestO = match.oMoves.shift();
                            match.board[oldestO] = null;
                        }

                        match.board[computerCell] = "O";
                        match.oMoves.push(computerCell);
                        match.markModified("board");
                        match.markModified("oMoves");

                        boardResult = getBoardResult(match.board);

                        if (boardResult.status === "won") {
                            match.status = "won";
                            match.winnerSymbol = boardResult.winner;
                            match.winningCells = boardResult.winningCells;
                            match.winnerUserId = null;
                        } else {
                            match.currentTurn = "X";
                        }
                    }

                    await match.save();
                }

                return toPublicMatch(match, totalXp);
            }

            // Standard Mode logic
            match.board[cell] = "X";

            let boardResult = getBoardResult(match.board);
            let totalXp = null;

            if (boardResult.status === "won") {
                match.status = "won";
                match.winnerSymbol = boardResult.winner;
                match.winningCells = boardResult.winningCells;
                match.winnerUserId = request.user._id;

                await match.save();
                totalXp = await awardTicTacToeWinXp({
                    matchId,
                    userId: request.user._id
                });
            } else if (boardResult.status === "draw") {
                match.status = "draw";
                match.winningCells = [];
                await match.save();
            } else {
                match.currentTurn = "O";
                const computerCell = chooseComputerMove(match.board);

                if (computerCell === null) {
                    match.status = "draw";
                    match.currentTurn = "X";
                    boardResult = getBoardResult(match.board);
                } else {
                    match.board[computerCell] = "O";
                    boardResult = getBoardResult(match.board);

                    if (boardResult.status === "won") {
                        match.status = "won";
                        match.winnerSymbol = boardResult.winner;
                        match.winningCells = boardResult.winningCells;
                        match.winnerUserId = null;
                    } else if (boardResult.status === "draw") {
                        match.status = "draw";
                        match.winningCells = [];
                    } else {
                        match.currentTurn = "X";
                    }
                }

                await match.save();
            }

            return toPublicMatch(match, totalXp);
        });

        response.json({
            success: true,
            data: {
                match: result
            }
        });
    })
);

module.exports = router;
