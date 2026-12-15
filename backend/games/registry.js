const games = [
    {
        id: "001",
        slug: "tic-tac-toe",
        title: "Tic Tac Toe",
        multiplayer: true,
        status: "active",
        entryPoint: "/"
    },
    {
        id: "002",
        slug: "word-bomb",
        title: "Word Bomb",
        multiplayer: false,
        status: "active",
        entryPoint: "/word-bomb.html"
    },
    {
        id: "003",
        slug: "timeline",
        title: "Timeline",
        multiplayer: false,
        status: "active",
        entryPoint: "/timeline.html"
    },
    { id: "004", slug: "mystery-country", title: "Mystery Country", multiplayer: false, status: "daily", entryPoint: "/mystery-country.html" },
    { id: "005", slug: "estimate-it", title: "Estimate It", multiplayer: false, status: "daily", entryPoint: "/estimate-it.html" }, /* Estimate It */
    { id: "006", slug: "mini-olympics", title: "Mini Olympics", multiplayer: false, status: "active", entryPoint: "/mini-olympics.html" },
    { id: "009", slug: "penalty-shootout", title: "Penalty Pulse", multiplayer: false, status: "active", entryPoint: "/penalty-shootout.html" }
];

const getGame = (slug) => games.find((game) => game.slug === slug) || null;

module.exports = { games, getGame };
