"use strict";

// MongoDB is the authority for hosted games. Transactions serialize competing
// moves, matchmaking, deadlines and XP; no room belongs to a function instance.
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const User = require("../models/User");
const { getBoardResult } = require("../games/ticTacToe");
const { awardUserXp } = require("../services/xp");
const { recordCumulativeGameWin } = require("../services/leaderboard");
const { calculateLevelFromXp } = require("../utils/level");
const PRESENCE_MS = 20000;
const rejectAction = message => Object.assign(new Error(message), { publicMessage: message });
const terminal = room => !["lobby", "active"].includes(room.status);
const event = (room, name, data, target = null) => {
    room.sequenceNumber += 1;
    room.events.push({ number: room.sequenceNumber, name, data, target });
    room.events = room.events.slice(-50);
};
const publicRoom = room => ({
    matchId: room._id, mode: "multiplayer", board: room.board,
    currentTurn: room.currentTurn, status: room.status, winner: room.winnerSymbol,
    winnerUsername: room.players.find(p => p.symbol === room.winnerSymbol)?.username || null,
    winningCells: room.winningCells,
    players: room.players.map(({ username, symbol }) => ({ username, symbol }))
});

function createSharedGames({ now = Date.now } = {}) {
    const rooms = mongoose.connection.collection("realtimeRooms");
    const players = mongoose.connection.collection("realtimePlayers");
    const init = async () => {
        await rooms.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
        await rooms.createIndex({ code: 1 }, { unique: true, partialFilterExpression: { code: { $type: "string" } } });
        await players.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
        await players.createIndex({ queueGame: 1, queueUntil: 1 });
    };
    const transaction = async operation => {
        const session = await mongoose.startSession();
        try { return await session.withTransaction(() => operation(session)); }
        finally { await session.endSession(); }
    };
    const save = (room, session) => rooms.replaceOne({ _id: room._id }, room, { session });
    const reward = async (room, winner, session) => {
        if (!winner || winner.isGuest || room.xpAwarded) return null;
        const user = await awardUserXp(winner.userId, 30, { session });
        room.xpAwarded = Boolean(user);
        if (user && mongoose.connection.readyState === 1) {
            const movesCount = Array.isArray(room.board)
                ? room.board.filter((cell) => cell === winner.symbol).length
                : 0;
            await recordCumulativeGameWin({
                userId: winner.userId,
                gameId: "tic-tac-toe",
                movesCount,
                sessionRef: String(room._id),
                achievedAt: new Date(),
                session
            });
        }
        return user?.xp ?? null;
    };
    const removePlayer = async (room, key) => {
        const player = room.players.find(p => p.key === key);
        if (!player || terminal(room) || player.eliminated) return;
        room.status = "abandoned";
        event(room, "tic-tac-toe:opponent-left", { message: "Your opponent left the match." });
    };
    const settle = async (room, session) => {
        if (terminal(room)) return false;
        let changed = false;
        const present = await players.find({ _id: { $in: room.players.map(p => p.key) }, lastSeen: { $gt: now() - PRESENCE_MS } }, { session }).toArray();
        const live = new Set(present.map(p => p._id));
        for (const player of [...room.players]) {
            if (!player.eliminated && !live.has(player.key)) {
                await removePlayer(room, player.key);
                changed = true;
            }
        }
        return changed;
    };
    const touch = async actor => {
        await players.updateOne({ _id: actor.key }, {
            $set: { actor, lastSeen: now(), expiresAt: new Date(now() + 86400000) },
            $setOnInsert: { roomId: null, queueGame: null }
        }, { upsert: true });
    };
    const leave = async (actor, session) => {
        const member = await players.findOne({ _id: actor.key }, { session });
        if (member?.roomId) {
            const room = await rooms.findOne({ _id: member.roomId }, { session });
            if (room) { await removePlayer(room, actor.key); await save(room, session); }
        }
        await players.updateOne({ _id: actor.key }, { $set: { roomId: null, queueGame: null } }, { session });
    };
    const newPlayer = actor => ({ ...actor, eliminated: false });
    const makeRoom = (game) => ({
        _id: crypto.randomUUID(), game, mode: "multiplayer", code: null, status: "lobby", players: [],
        board: Array(9).fill(null), currentTurn: "X", winnerSymbol: null, winningCells: [],
        winnerId: null, xpAwarded: false, sequenceNumber: 0, events: [],
        expiresAt: new Date(now() + 86400000)
    });
    const start = room => {
        room.status = "active";
    };
    const assign = async (room, actors, session) => {
        for (const actor of actors) {
            const player = newPlayer(actor);
            player.symbol = room.players.length ? "O" : "X";
            room.players.push(player);
            await players.updateOne({ _id: actor.key }, { $set: { roomId: room._id, queueGame: null } }, { session });
        }
    };
    const act = (actor, name, payload = {}) => transaction(async session => {
        if (!name.startsWith("tic-tac-toe:")) throw rejectAction("Unknown game action.");
        const game = "tic-tac-toe";
        if (actor.isGuest) throw rejectAction("Sign in to play against another player.");
        const member = await players.findOne({ _id: actor.key }, { session });
        if (!member) throw rejectAction("Reconnect to the game server.");
        if (name === "tic-tac-toe:cancel") { await leave(actor, session); return {}; }
        if (name === "tic-tac-toe:queue") {
            // A retry while already queued must not discard another match.
            if (member.queueGame === game && member.queueUntil > now()) return { queued: true, game };
            if (member.roomId) {
                const existing = await rooms.findOne({ _id: member.roomId }, { session });
                if (existing && !terminal(existing)) throw rejectAction("Leave your current match before joining another.");
            }
            const opponent = await players.findOne({
                _id: { $ne: actor.key }, queueGame: game, queueUntil: { $gt: now() },
                lastSeen: { $gt: now() - PRESENCE_MS }, "actor.id": { $ne: actor.id }
            }, { session });
            if (!opponent) {
                await players.updateOne({ _id: actor.key }, { $set: { roomId: null, queueGame: game, queueUntil: now() + 8000 } }, { session });
                return { queued: true, game };
            }
            const room = makeRoom(game);
            await assign(room, [opponent.actor, actor], session);
            start(room);
            await rooms.insertOne(room, { session });
            return {};
        }
        const room = member.roomId && await rooms.findOne({ _id: member.roomId, game }, { session });
        const player = room?.players.find(p => p.key === actor.key);
        if (!room || !player) throw rejectAction("Match not found.");
        if (name === "tic-tac-toe:move" && payload.matchId !== room._id) throw rejectAction("Match not found.");
        if (await settle(room, session)) { await save(room, session); return {}; }
        if (room.status !== "active" || player.eliminated) throw rejectAction("This match is not active.");
        if (name === "tic-tac-toe:move") {
            const cell = payload.cell;
            if (room.currentTurn !== player.symbol) throw rejectAction("It is not your turn.");
            if (!Number.isInteger(cell) || cell < 0 || cell > 8 || room.board[cell]) throw rejectAction("Choose an empty board cell.");
            room.board[cell] = player.symbol;
            const result = getBoardResult(room.board);
            room.status = result.status; room.winnerSymbol = result.winner; room.winningCells = result.winningCells;
            if (result.status === "active") room.currentTurn = player.symbol === "X" ? "O" : "X";
            if (result.status === "won") {
                const totalXp = await reward(room, player, session);
                if (totalXp !== null) event(room, "tic-tac-toe:xp-awarded", { xpEarned: 30, totalXp, level: calculateLevelFromXp(totalXp) }, player.key);
            }
        } else throw rejectAction("Unknown game action.");
        await save(room, session);
        return {};
    });
    const read = async actor => {
        const member = await players.findOne({ _id: actor.key });
        if (!member) return {};
        if (member.queueGame && member.queueUntil <= now()) {
            return transaction(async session => {
                const freshMember = await players.findOne({ _id: actor.key }, { session });
                if (!freshMember) return {};
                if (freshMember.queueGame && freshMember.queueUntil <= now()) {
                    await players.updateOne({ _id: actor.key }, { $set: { queueGame: null } }, { session });
                    return { timeout: freshMember.queueGame };
                }
                const room = freshMember.roomId && await rooms.findOne({ _id: freshMember.roomId }, { session });
                if (room && room.players.some(p => p.key === actor.key)) {
                    if (await settle(room, session)) await save(room, session);
                    return { room };
                }
                return { queued: freshMember.queueGame };
            });
        }
        const room = member.roomId && await rooms.findOne({ _id: member.roomId });
        if (room && room.players.some(p => p.key === actor.key)) {
            let needsSettle = false;
            if (!terminal(room)) {
                const activePlayerKeys = room.players.filter(p => !p.eliminated).map(p => p.key);
                if (activePlayerKeys.length > 0) {
                    const presentCount = await players.countDocuments({
                        _id: { $in: activePlayerKeys },
                        lastSeen: { $gt: now() - PRESENCE_MS }
                    });
                    if (presentCount < activePlayerKeys.length) needsSettle = true;
                }
            }
            if (!needsSettle) return { room };
            return transaction(async session => {
                const freshRoom = await rooms.findOne({ _id: room._id }, { session });
                if (!freshRoom || !freshRoom.players.some(p => p.key === actor.key)) return {};
                if (await settle(freshRoom, session)) await save(freshRoom, session);
                return { room: freshRoom };
            });
        }
        return { queued: member.queueGame };
    };
    return { init, touch, act, read };
}

module.exports = { createSharedGames, publicRoom, PRESENCE_MS };
