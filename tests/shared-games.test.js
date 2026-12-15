"use strict";
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const { createSharedGames, publicRoom, PRESENCE_MS } = require("../backend/realtime/sharedGames");
const User = require("../backend/models/User");

async function run() {
    const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    try {
        await mongoose.connect(mongo.getUri());
        await User.init();
        let clock = Date.now();
        const first = createSharedGames({ now: () => clock });
        const second = createSharedGames({ now: () => clock });
        await first.init();
        const MongoRateLimitStore = require("../backend/services/rateLimitStore");
        const limitA = new MongoRateLimitStore("test"), limitB = new MongoRateLimitStore("test");
        limitA.init({ windowMs: 60000 }); limitB.init({ windowMs: 60000 });
        const hits = await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? limitA : limitB).increment("127.0.0.1")));
        assert.equal(Math.max(...hits.map(hit => hit.totalHits)), 8);
        await mongoose.connection.collection("authRateLimits").updateOne({ _id: limitA.key("127.0.0.1") }, { $set: { resetTime: new Date(0) } });
        assert.equal((await limitB.increment("127.0.0.1")).totalHits, 1);
        console.log("PASS shared request limits and atomic window reset");
        const actor = async name => {
            const user = await User.create({ email: `${name}@example.com`, username: name, usernameNormalized: name.toLowerCase(), xp: 0 });
            return { key: name, id: String(user._id), userId: String(user._id), username: name, isGuest: false };
        };
        const a = await actor("Alpha"), b = await actor("Bravo"), c = await actor("Charlie");
        for (const player of [a, b, c]) await first.touch(player);
        await first.act(a, "tic-tac-toe:queue");
        await Promise.all([second.act(b, "tic-tac-toe:queue"), first.act(c, "tic-tac-toe:queue")]);
        let room = (await second.read(a)).room;
        assert.equal(room.players.length, 2);
        const opponent = room.players.find(p => p.key !== a.key);
        const other = opponent.key === b.key ? c : b;
        assert.equal((await first.read(other)).queued, "tic-tac-toe");
        await assert.rejects(second.act(other, "tic-tac-toe:move", { matchId: room._id, cell: 0 }), /Match not found/);
        const duplicate = await Promise.allSettled([
            first.act(a, "tic-tac-toe:move", { matchId: room._id, cell: 0 }),
            second.act(a, "tic-tac-toe:move", { matchId: room._id, cell: 1 })
        ]);
        assert.equal(duplicate.filter(r => r.status === "fulfilled").length, 1);
        room = (await second.read(a)).room;
        assert.equal(room.board.filter(Boolean).length, 1);
        const firstCell = room.board.indexOf("X");
        await second.act(opponent, "tic-tac-toe:move", { matchId: room._id, cell: 3 });
        await first.act(a, "tic-tac-toe:move", { matchId: room._id, cell: firstCell === 0 ? 1 : 0 });
        await second.act(opponent, "tic-tac-toe:move", { matchId: room._id, cell: 4 });
        await Promise.allSettled([
            first.act(a, "tic-tac-toe:move", { matchId: room._id, cell: 2 }),
            second.act(a, "tic-tac-toe:move", { matchId: room._id, cell: 2 })
        ]);
        assert.equal((await User.findById(a.id)).xp, 30);
        assert.equal((await second.read(a)).room.status, "won");
        assert.equal((await second.read(a)).room.events.filter(e => e.name === "tic-tac-toe:xp-awarded").length, 1);
        const state = publicRoom(room);
        assert(!JSON.stringify(state).includes('"key"'));
        assert(PRESENCE_MS > 0);
        console.log("PASS cross-instance matchmaking, concurrent moves, membership and atomic XP");
    } finally {
        await mongoose.disconnect();
        await mongo.stop();
    }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
