const mongoose = require("mongoose");

const User = require("../models/User");
const TicTacToeMatch = require("../models/TicTacToeMatch");
const EstimateItAttempt = require("../models/EstimateItAttempt");
const { calculateLevelFromXp } = require("../utils/level");
const { recordPeriodXp, recordCumulativeGameWin } = require("./leaderboard");

const TIC_TAC_TOE_WIN_XP = 30;

/**
 * Atomically awards XP (and optional $max fields) to a user and keeps `level`
 * synchronized using XP_total = 100*(L-1) + 25*(L-1)*(L-2).
 */
const awardUserXp = async (userId, xpDelta = 0, options = {}) => {
    const { session = null, maxUpdate = null, select = "xp level" } = options;
    const validDelta = Number.isFinite(Number(xpDelta)) ? Math.max(0, Math.floor(Number(xpDelta))) : 0;

    const update = {};
    if (validDelta > 0) {
        update.$inc = { xp: validDelta };
    }
    if (maxUpdate && Object.keys(maxUpdate).length > 0) {
        update.$max = maxUpdate;
    }

    const selectSet = new Set(String(select || "xp level").split(/\s+/).filter(Boolean));
    selectSet.add("xp");
    selectSet.add("level");
    const selectFields = Array.from(selectSet).join(" ");

    const user = Object.keys(update).length > 0
        ? await User.findByIdAndUpdate(
            userId,
            update,
            { new: true, ...(session ? { session } : {}) }
        ).select(selectFields)
        : await User.findById(
            userId,
            null,
            session ? { session } : {}
        ).select(selectFields);

    if (!user) {
        return null;
    }

    const computedLevel = calculateLevelFromXp(user.xp || 0);
    if ((Number(user.level) || 0) < computedLevel) {
        await User.updateOne(
            { _id: user._id },
            { $max: { level: computedLevel } },
            session ? { session } : {}
        );
        user.level = computedLevel;
    }

    if (validDelta > 0 && mongoose.connection.readyState === 1) {
        await recordPeriodXp({ userId: user._id, xpDelta: validDelta, session });
    }

    return user;
};

const awardTicTacToeWinXp = async ({ matchId, userId }) => {
    const session = await mongoose.startSession();
    let totalXp = null;

    try {
        await session.withTransaction(async () => {
            const claimedMatch = await TicTacToeMatch.findOneAndUpdate(
                {
                    matchId,
                    status: "won",
                    winnerUserId: userId,
                    xpAwarded: false
                },
                {
                    $set: {
                        xpAwarded: true,
                        xpAwardedAt: new Date()
                    }
                },
                {
                    new: true,
                    session
                }
            );

            if (!claimedMatch) {
                return;
            }

            const updatedUser = await awardUserXp(userId, TIC_TAC_TOE_WIN_XP, { session });

            if (!updatedUser) {
                throw new Error("Winner account no longer exists.");
            }

            totalXp = updatedUser.xp;

            if (mongoose.connection.readyState === 1) {
                const winnerSymbol = claimedMatch.winnerSymbol || "X";
                const movesCount = Array.isArray(claimedMatch.board)
                    ? claimedMatch.board.filter((cell) => cell === winnerSymbol).length
                    : 0;
                await recordCumulativeGameWin({
                    userId,
                    gameId: "tic-tac-toe",
                    movesCount,
                    sessionRef: String(matchId),
                    achievedAt: new Date(),
                    session
                });
            }
        });
    } finally {
        await session.endSession();
    }

    return totalXp;
};

/* Estimate It ──────────────────────────────────────────── */

const awardEstimateItXp = async ({ attemptId, userId, xpAmount }) => {
    if (!xpAmount || xpAmount <= 0) return null;

    const claimed = await EstimateItAttempt.findOneAndUpdate(
        { _id: attemptId, userId, status: "completed", xpAwarded: false },
        { $set: { xpAwarded: true } },
        { new: true }
    );

    if (!claimed) return null;

    const updatedUser = await awardUserXp(userId, xpAmount);

    if (!updatedUser) throw new Error("User account no longer exists.");

    return updatedUser.xp;
};

module.exports = {
    TIC_TAC_TOE_WIN_XP,
    awardUserXp,
    awardTicTacToeWinXp,
    awardEstimateItXp /* Estimate It */
};
