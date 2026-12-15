"use strict";
document.addEventListener("DOMContentLoaded", async () => {
    const apiOrigin = window.GamingSession.apiOrigin;
    const $ = (id) => document.getElementById(id);

    // Screens
    const screenLanding = $("screen-landing");
    const screenGame = $("screen-game");

    // Landing elements
    const message = $("word-bomb-message");
    const soloHighScoreDisplay = $("solo-high-score-display");

    // Game screen elements
    const arena = $("word-bomb-arena");
    const orbit = $("word-bomb-orbit");
    const sequence = $("word-bomb-sequence");
    const timerWrap = $("word-bomb-timer-wrap");
    const timer = $("word-bomb-timer");
    const turn = $("word-bomb-turn");
    const form = $("word-bomb-form");
    const input = $("word-bomb-input");
    const feed = $("word-bomb-feed");
    const exitBtn = $("word-bomb-exit-btn");
    const gameVisibilityBadge = $("game-visibility-badge");
    const alphabetBadge = $("alphabet-progress-badge");
    const alphabetGrid = $("word-bomb-alphabet-grid");
    const alphabetStatus = $("alphabet-tracker-status");

    // Modal elements
    const modal = $("word-bomb-modal");
    const modalEmoji = $("modal-emoji");
    const modalTitle = $("modal-title");
    const modalSubtitle = $("modal-subtitle");
    const modalSoloScore = $("modal-solo-score");
    const modalXpVal = $("modal-xp-val");
    const modalRewardStatus = $("modal-reward-status");
    const modalTotalXp = $("modal-total-xp");
    const modalPlayAgain = $("modal-play-again");
    const modalClose = $("modal-close");

    let room = null;
    let timerId = null;
    let identity = null;
    let currentUser = null;
    let guestXp = 0;
    const rewardedMatches = new Set();
    let localSoloActive = false;
    let localDictionarySet = null;
    let dictionaryLoadPromise = null;
    let isSubmittingWord = false;

    const loadLocalDictionary = () => {
        if (dictionaryLoadPromise) return dictionaryLoadPromise;
        dictionaryLoadPromise = (async () => {
            const parseDictText = (text) => {
                const parsed = new Set();
                let start = 0;
                const len = text.length;
                while (start < len) {
                    let end = text.indexOf("\n", start);
                    if (end === -1) end = len;
                    const w = text.slice(start, end).trim().toLowerCase();
                    if (w) parsed.add(w);
                    start = end + 1;
                }
                return parsed;
            };
            try {
                const res = await fetch("./data/dictionary.txt", { cache: "force-cache" });
                if (res.ok) {
                    const text = await res.text();
                    const parsed = parseDictText(text);
                    if (parsed.size > 1000) {
                        localDictionarySet = parsed;
                        return localDictionarySet;
                    }
                }
            } catch (_err) {}
            try {
                const apiRes = await window.GamingSession.fetch(`${apiOrigin}/api/v1/games/word-bomb/dictionary`, { cache: "force-cache" });
                if (apiRes.ok) {
                    const text = await apiRes.text();
                    const parsed = parseDictText(text);
                    if (parsed.size > 1000) {
                        localDictionarySet = parsed;
                        return localDictionarySet;
                    }
                }
            } catch (_err) {}
            return null;
        })();
        return dictionaryLoadPromise;
    };
    loadLocalDictionary();

    let localSoloRecentSequences = [];
    let localSubstrings = {
        2: ["AT", "AN", "IN", "ER", "RE", "ST", "ON", "OU", "EA", "AR", "CO", "DE", "EN", "ES", "LA", "MA", "NE", "OR", "RA", "RO", "TE", "TI", "AL", "LE", "ME", "SE", "CH", "SH", "TH"],
        3: ["ING", "ESS", "ATI", "ION", "TER", "NES", "TIO", "ATE", "ENT", "OUS", "CON", "FOR", "PRO", "STA", "TRA", "RES", "VER", "ALL", "INT", "AND", "PER", "COM", "EST", "EAR", "STR"],
        4: ["TION", "NESS", "ATIO", "ICAL", "ABLE", "OVER", "TING", "ALLY", "MENT", "ENCE", "ANCE", "PORT", "FORM", "LINE", "RING", "STAR", "HAND", "LAND", "WALL", "BACK"],
        5: ["ATION", "ENESS", "CALLY", "ICALL", "INTER", "TICAL", "GRAPH", "STAND", "LIGHT", "WATER", "ROUND", "PLACE", "HEART", "POINT", "POWER", "WORLD"]
    };

    const loadLocalSubstrings = async () => {
        for (const url of ["./data/substrings.json", `${apiOrigin}/api/v1/games/word-bomb/substrings`]) {
            try {
                const res = await (url.startsWith("./")
                    ? fetch(url, { cache: "force-cache" })
                    : window.GamingSession.fetch(url, { cache: "force-cache" }));
                if (!res.ok) continue;
                const data = await res.json();
                if (data && data[2]?.length && data[3]?.length && data[4]?.length && data[5]?.length) {
                    localSubstrings = data;
                    return;
                }
            } catch (_err) {}
        }
    };
    loadLocalSubstrings();

    const chooseLocalSequence = () => {
        const roll = Math.random();
        let length = 3;
        if (roll < 0.25) length = 2;
        else if (roll < 0.80) length = 3;
        else if (roll < 0.98) length = 4;
        else length = 5;

        const pool = localSubstrings[length] || localSubstrings[3];
        const candidates = pool.filter((s) => !localSoloRecentSequences.includes(s));
        const finalPool = candidates.length > 0 ? candidates : pool;
        const chosen = finalPool[Math.floor(Math.random() * finalPool.length)];
        localSoloRecentSequences.push(chosen);
        if (localSoloRecentSequences.length > 60) localSoloRecentSequences.shift();
        return chosen;
    };

    // Solo High Score tracking (localStorage for logged in, sessionStorage for guests)
    const getSoloHighScore = () => {
        try {
            const storage = window.localStorage;
            let maxScore = 0;

            // 1. If logged-in identity is known, include server-synced high score
            if (identity && !identity.isGuest) {
                const serverHigh = Number(currentUser?.wordBombHighScore) || 0;
                if (serverHigh > maxScore) maxScore = serverHigh;
                const candidates = [
                    identity.id ? storage.getItem(`gaming_universe_wb_solo_high_${identity.id}`) : null,
                    identity.username ? storage.getItem(`gaming_universe_wb_solo_high_${identity.username}`) : null,
                    identity.username ? storage.getItem(`gaming_universe_wb_solo_high_${identity.username.toLowerCase()}`) : null,
                    storage.getItem("gaming_universe_wb_solo_high")
                ];
                for (const c of candidates) {
                    if (c) {
                        const parsed = parseInt(c, 10);
                        if (!isNaN(parsed) && parsed > maxScore) maxScore = parsed;
                    }
                }
            }

            // 2. Legacy key in localStorage
            const legacyVal = storage.getItem("gaming_universe_wb_solo_high");
            if (legacyVal) {
                const parsed = parseInt(legacyVal, 10);
                if (!isNaN(parsed) && parsed > maxScore) maxScore = parsed;
            }

            // 3. Scan all keys in localStorage starting with gaming_universe_wb_solo_high
            try {
                for (let i = 0; i < storage.length; i++) {
                    const k = storage.key(i);
                    if (k && k.startsWith("gaming_universe_wb_solo_high") && !k.endsWith("_guest")) {
                        const val = parseInt(storage.getItem(k), 10);
                        if (!isNaN(val) && val > maxScore) maxScore = val;
                    }
                }
            } catch {}

            if (maxScore > 0) return maxScore;

            // 4. Guest fallback in sessionStorage
            const guestVal = window.sessionStorage.getItem("gaming_universe_wb_solo_high_guest");
            return guestVal ? parseInt(guestVal, 10) || 0 : 0;
        } catch {
            return 0;
        }
    };

    const updateSoloHighScoreDisplay = () => {
        if (!soloHighScoreDisplay) return;
        const score = getSoloHighScore();
        soloHighScoreDisplay.textContent = `${score} ${score === 1 ? "WORD" : "WORDS"}`;
    };

    const syncHighScoreToServer = (score) => {
        if (!identity || identity.isGuest || !(score > 0)) return;
        window.GamingSession.fetch(`${apiOrigin}/api/v1/games/word-bomb/solo-score`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ score })
        })
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                const serverVal = Number(data?.data?.wordBombHighScore);
                if (currentUser && serverVal > (Number(currentUser.wordBombHighScore) || 0)) {
                    currentUser.wordBombHighScore = serverVal;
                    updateSoloHighScoreDisplay();
                }
            })
            .catch(() => {});
    };

    const recordSoloScore = (count) => {
        try {
            const current = getSoloHighScore();
            if (count > current) {
                const storage = window.localStorage;
                if (identity && !identity.isGuest) {
                    if (currentUser) currentUser.wordBombHighScore = Math.max(Number(currentUser.wordBombHighScore) || 0, count);
                    if (identity.id) storage.setItem(`gaming_universe_wb_solo_high_${identity.id}`, String(count));
                    if (identity.username) storage.setItem(`gaming_universe_wb_solo_high_${identity.username}`, String(count));
                    storage.setItem("gaming_universe_wb_solo_high", String(count));
                } else {
                    window.sessionStorage.setItem("gaming_universe_wb_solo_high_guest", String(count));
                    storage.setItem("gaming_universe_wb_solo_high", String(count));
                }
                updateSoloHighScoreDisplay();
            }
        } catch {}
    };

    // Render lives: Active Remaining = Red ♥, Lost = White Broken Heart 💔 (supports A-Z extra lives)
    const renderLifeHearts = (lives) => {
        const currentLives = Math.max(0, Number(lives) || 0);
        const totalSlots = Math.max(3, currentLives);
        const alive = `<span class="heart-alive">♥</span>`.repeat(currentLives);
        const lost = `<span class="heart-lost">💔</span>`.repeat(totalSlots - currentLives);
        return `<span class="life-hearts" aria-label="${currentLives} lives">${alive}${lost}</span>`;
    };

    const setScreen = (name) => {
        if (name === "game") {
            screenLanding.classList.remove("active");
            screenLanding.hidden = true;
            screenGame.classList.add("active");
            screenGame.hidden = false;
        } else {
            screenGame.classList.remove("active");
            screenGame.hidden = true;
            screenLanding.classList.add("active");
            screenLanding.hidden = false;
            updateSoloHighScoreDisplay();
            if (message) message.textContent = "";
            if (feed) feed.textContent = "";
        }
    };

    const render = (next) => {
        room = next;
        const roster = next.players || [];
        const isActive = next.status === "active";

        setScreen("game");
        if (isActive) {
            modal.hidden = true;
            modal.style.display = "none";
        }

        if (gameVisibilityBadge) {
            gameVisibilityBadge.hidden = false;
            gameVisibilityBadge.style.display = "inline-flex";
            gameVisibilityBadge.textContent = "🔥 SOLO STREAK";
        }

        // Sequence / Center Bomb text
        if (sequence) {
            sequence.classList.remove("seq-len-4", "seq-len-5");
            if (isActive) {
                const seq = next.sequence || "—";
                sequence.textContent = seq;
                if (seq.length === 4) {
                    sequence.classList.add("seq-len-4");
                } else if (seq.length >= 5) {
                    sequence.classList.add("seq-len-5");
                }
            } else {
                sequence.textContent = "—";
            }
        }

        if (timerWrap) timerWrap.style.display = isActive ? "flex" : "none";
        if (isActive && next.usedWords?.length) {
            recordSoloScore(next.usedWords.length);
        }

        // Render solo player card with red remaining lives & white broken hearts
        const nodeMarkup = roster.map((p) => {
            const isTurn = p.id === next.turnPlayerId && isActive;
            const isEliminated = p.eliminated || p.lives <= 0;
            const classes = [
                "orbit-player",
                isTurn ? "is-active" : "",
                isEliminated ? "is-eliminated" : ""
            ].filter(Boolean).join(" ");
            return `<div class="${classes}" style="--player-angle:0deg;">` +
                `<strong>${p.username} (YOU)</strong>` +
                renderLifeHearts(p.lives) +
            `</div>`;
        }).join("");
        if (orbit) orbit.innerHTML = nodeMarkup;

        // Bottom Controls
        if (isActive) {
            if (form) {
                form.hidden = false;
                form.style.display = "flex";
            }
            if (turn) {
                turn.textContent = "KEEP THE CORE ALIVE";
            }
            input?.focus();
        } else {
            if (form) {
                form.hidden = true;
                form.style.display = "none";
            }
            if (turn) turn.textContent = "MATCH CONCLUDED";
        }

        // Helper to update bomb urgency styling
        const bombCenter = $("word-bomb-center");
        const bombVisual = $("word-bomb-visual");
        const updateBombUrgency = (remain) => {
            if (!bombCenter || !bombVisual) return;
            if (remain <= 4) {
                bombCenter.classList.add("is-critical");
                bombCenter.classList.remove("is-urgent");
                bombVisual.classList.add("is-critical");
                bombVisual.classList.remove("is-urgent");
            } else if (remain <= 8) {
                bombCenter.classList.add("is-urgent");
                bombCenter.classList.remove("is-critical");
                bombVisual.classList.add("is-urgent");
                bombVisual.classList.remove("is-critical");
            } else {
                bombCenter.classList.remove("is-urgent", "is-critical");
                bombVisual.classList.remove("is-urgent", "is-critical");
            }
        };

        // Timer countdown
        clearInterval(timerId);
        if (isActive) {
            const effectiveDeadline = next.deadline;
            const initialRemain = Math.max(0, (effectiveDeadline - Date.now()) / 1000);
            if (timer) timer.textContent = initialRemain.toFixed(1);
            updateBombUrgency(initialRemain);

            timerId = setInterval(() => {
                const remain = Math.max(0, (effectiveDeadline - Date.now()) / 1000);
                if (timer) timer.textContent = remain.toFixed(1);
                updateBombUrgency(remain);

                if (remain <= 0) {
                    clearInterval(timerId);
                    if (localSoloActive && room && room.status === "active") {
                        const me = room.players[0];
                        me.lives -= 1;
                        arena?.classList.remove("arena-blast", "arena-shake");
                        void arena?.offsetWidth;
                        arena?.classList.add("arena-blast", "arena-shake");
                        setTimeout(() => arena?.classList.remove("arena-blast", "arena-shake"), 900);

                        if (me.lives <= 0) {
                            me.eliminated = true;
                            finishLocalSolo("no-lives");
                        } else {
                            room.round += 1;
                            room.sequence = chooseLocalSequence();
                            room.deadline = Date.now() + 20000;
                            render(room);
                        }
                    }
                }
            }, 100);
        } else {
            if (timer) timer.textContent = "20.0";
            if (bombCenter) bombCenter.classList.remove("is-urgent", "is-critical");
            if (bombVisual) bombVisual.classList.remove("is-urgent", "is-critical");
        }

        if (feed && !isActive) {
            feed.textContent = "";
        }

        // Update A-Z Alphabet Tracker
        const me = roster.find((p) => p.id === identity?.id) || roster[0];
        const usedLetters = Array.isArray(me?.alphabetUsed)
            ? me.alphabetUsed
            : (Array.isArray(me?.alphabetProgress) ? me.alphabetProgress : []);
        const usedSet = new Set(usedLetters.map((c) => String(c).toLowerCase()));
        if (alphabetBadge) {
            alphabetBadge.textContent = `${usedSet.size}/26 LETTERS`;
        }
        if (alphabetGrid) {
            alphabetGrid.querySelectorAll(".alpha-chip").forEach((chip) => {
                const letter = chip.getAttribute("data-letter");
                if (letter && usedSet.has(letter.toLowerCase())) {
                    chip.classList.add("is-used");
                } else {
                    chip.classList.remove("is-used");
                }
            });
        }
    };

    const startLocalSoloStreak = () => {
        localSoloActive = true;
        localSoloRecentSequences = [];
        const initialSeq = chooseLocalSequence();

        const localPlayer = {
            id: identity?.id || "local-player",
            username: identity?.username || (identity?.isGuest ? "GUEST" : "YOU"),
            lives: 3,
            eliminated: false,
            streak: 0,
            alphabetProgress: [],
            isGuest: identity?.isGuest ?? true
        };

        const localRoom = {
            mode: "solo",
            status: "active",
            round: 1,
            sequence: initialSeq,
            deadline: Date.now() + 20000,
            turnPlayerId: localPlayer.id,
            players: [localPlayer],
            usedWords: []
        };

        if (feed) feed.textContent = "";
        if (message) message.textContent = "";
        render(localRoom);
        input?.focus();
    };

    const finishLocalSolo = (reason) => {
        clearInterval(timerId);
        localSoloActive = false;
        const soloCount = room?.usedWords?.length || 0;
        recordSoloScore(soloCount);

        const myXpEarned = Math.floor(soloCount / 5) * 10;
        const matchId = "local-" + Date.now();

        if (identity?.isGuest && myXpEarned > 0) {
            guestXp += myXpEarned;
            $("word-bomb-identity").textContent = `${identity?.username || "GUEST"} • ${guestXp} XP (UNSAVED)`;
        }

        showFinishModal({
            matchId,
            reason,
            wordsCount: soloCount,
            players: [{
                id: identity?.id || "local-player",
                username: identity?.username || (identity?.isGuest ? "GUEST" : "YOU"),
                streak: soloCount,
                lives: 0,
                eliminated: true,
                xpEarned: myXpEarned,
                totalXp: null
            }]
        });

        if (identity && !identity.isGuest && (myXpEarned > 0 || soloCount > 0)) {
            window.GamingSession.fetch(`${apiOrigin}/api/v1/games/word-bomb/award-xp`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ xpEarned: myXpEarned, soloScore: soloCount })
            })
                .then((res) => (res.ok ? res.json() : null))
                .then((data) => {
                    const totalXp = data?.data?.totalXp;
                    if (totalXp !== null && totalXp !== undefined) {
                        if (currentUser) {
                            currentUser.xp = totalXp;
                            currentUser.level = data?.data?.level ?? window.GamingSession?.calculateLevelFromXp(totalXp);
                            window.GamingSession?.syncPlayerLevelBadge(currentUser);
                        }
                        if (modalTotalXp && !modal.hidden) {
                            modalTotalXp.textContent = `TOTAL PLATFORM XP: ${totalXp}`;
                        }
                    }
                    const serverHigh = Number(data?.data?.wordBombHighScore);
                    if (currentUser && serverHigh > (Number(currentUser.wordBombHighScore) || 0)) {
                        currentUser.wordBombHighScore = serverHigh;
                        updateSoloHighScoreDisplay();
                    }
                })
                .catch(() => {});
        }
    };

    // Button Actions
    $("word-bomb-quick").onclick = () => {
        if (feed) feed.textContent = "";
        startLocalSoloStreak();
    };

    const leaveActiveRoom = () => {
        clearInterval(timerId);
        localSoloActive = false;
        isSubmittingWord = false;
        room = null;
        if (feed) feed.textContent = "";
        if (modal) {
            modal.hidden = true;
            modal.style.display = "none";
        }
        setScreen("landing");
    };

    exitBtn?.addEventListener("click", leaveActiveRoom);

    // Clear error message when user starts typing a new word
    input?.addEventListener("input", () => {
        if (feed) feed.textContent = "";
    });

    // Submission
    form.onsubmit = async (event) => {
        event.preventDefault();
        if (!localSoloActive || !room || room.status !== "active") return;
        if (isSubmittingWord) return;
        const word = (input.value || "").normalize("NFKC").trim().toLowerCase();
        if (!word) return;

        if (!/^[a-z]{3,64}$/.test(word) || !word.includes(room.sequence.toLowerCase())) {
            if (feed) feed.textContent = "✕ That word is not accepted for this sequence.";
            arena?.classList.remove("arena-shake");
            void arena?.offsetWidth;
            arena?.classList.add("arena-shake");
            setTimeout(() => arena?.classList.remove("arena-shake"), 600);
            return;
        }

        if (room.usedWords && room.usedWords.includes(word)) {
            if (feed) feed.textContent = "✕ Word already used this run.";
            arena?.classList.remove("arena-shake");
            void arena?.offsetWidth;
            arena?.classList.add("arena-shake");
            setTimeout(() => arena?.classList.remove("arena-shake"), 600);
            return;
        }

        // Quick dictionary validation check
        let isValid = false;
        const expectedSoloRound = room.round;
        if (localDictionarySet) {
            isValid = localDictionarySet.has(word);
        } else {
            isSubmittingWord = true;
            await loadLocalDictionary().catch(() => {});
            if (localDictionarySet) {
                isValid = localDictionarySet.has(word);
                isSubmittingWord = false;
            }
        }
        if (!localDictionarySet) {
            try {
                const resp = await window.GamingSession.fetch(`${apiOrigin}/api/v1/games/word-bomb/validate?word=${encodeURIComponent(word)}`);
                if (resp.ok) {
                    const data = await resp.json();
                    isValid = Boolean(data?.valid);
                } else {
                    isValid = true;
                }
            } catch {
                isValid = true;
            }
        }

        isSubmittingWord = false;
        if (!localSoloActive || !room || room.status !== "active" || room.round !== expectedSoloRound) {
            return;
        }
        if (!isValid) {
            if (feed) feed.textContent = "✕ That word is not accepted for this sequence.";
            arena?.classList.remove("arena-shake");
            void arena?.offsetWidth;
            arena?.classList.add("arena-shake");
            setTimeout(() => arena?.classList.remove("arena-shake"), 600);
            return;
        }

        // Word accepted!
        if (feed) feed.textContent = "";
        room.usedWords.push(word);
        const me = room.players[0];
        me.streak = room.usedWords.length;

        // A-Z tracking
        if (!me.alphabetProgress) me.alphabetProgress = [];
        for (const char of word) {
            if (char >= "a" && char <= "z" && !me.alphabetProgress.includes(char)) {
                me.alphabetProgress.push(char);
            }
        }
        if (me.alphabetProgress.length >= 26) {
            me.lives += 1;
            me.alphabetProgress = [];
            if (alphabetStatus) {
                alphabetStatus.textContent = "⭐ +1 EXTRA LIFE! A–Z COMPLETED!";
                alphabetStatus.classList.add("is-bonus");
                setTimeout(() => {
                    alphabetStatus?.classList.remove("is-bonus");
                    if (alphabetStatus) alphabetStatus.textContent = "26 LETTERS REMAINING FOR +1 LIFE";
                }, 3500);
            }
        }

        // Next sequence
        room.round += 1;
        room.sequence = chooseLocalSequence();
        room.deadline = Date.now() + 20000;
        input.value = "";
        render(room);
    };

    // ─────────────────────────────────────────────────────────────
    // AUTH MODAL & PROFILE CONTROLLER
    // ─────────────────────────────────────────────────────────────
    const authOverlay = $("auth-overlay");
    const authView = $("auth-view");
    const authMessage = $("auth-message");
    const authTitle = $("auth-title");
    const authNavEl = $("auth-navigation");
    const playerMenuBtn = $("player-menu-button");
    const authCloseBtn = $("auth-close-button");
    const playerStatusDot = document.querySelector(".player-status");

    let authStep = "login";
    let authContext = {};
    let authResendTimer = null;
    let authUsernameTimer = null;

    // User session identity
    window.GamingSession.fetch(`${apiOrigin}/api/v1/users/me`, { credentials: "include" })
        .then((response) => (response.ok ? response.json() : null))
        .then((body) => {
            const user = body?.data?.user || body?.data;
            if (user?.username) {
                currentUser = user;
                $("word-bomb-identity").textContent = `@${user.username}`;
                playerStatusDot?.classList.add("is-active");
                window.GamingSession?.syncPlayerLevelBadge(currentUser);
                identity = {
                    id: String(user.id || user._id || ""),
                    username: user.username,
                    isGuest: false
                };
                const localBest = getSoloHighScore();
                const serverBest = Number(user.wordBombHighScore) || 0;
                if (localBest > serverBest) {
                    syncHighScoreToServer(localBest);
                }
                updateSoloHighScoreDisplay();
            } else {
                currentUser = null;
                playerStatusDot?.classList.remove("is-active");
                window.GamingSession?.syncPlayerLevelBadge(null);
                window.GamingSession.socketAuth(({ browserToken }) => {
                    if (identity && !identity.isGuest) return;
                    let savedName = "";
                    try {
                        savedName = (window.sessionStorage.getItem("gaming_universe_wb_guest_name") || "").trim();
                    } catch {}
                    const fallbackName = savedName || (browserToken ? `Guest${browserToken.slice(0, 6).toUpperCase()}` : "GUEST");
                    identity = {
                        id: browserToken ? `guest:${browserToken.slice(0, 16)}` : "",
                        username: fallbackName,
                        isGuest: true
                    };
                    $("word-bomb-identity").textContent = guestXp > 0
                        ? `${identity.username} • ${guestXp} XP (UNSAVED)`
                        : identity.username;
                });
            }
        })
        .catch(() => {});

    const setAuthMessage = (msg, isError = false) => {
        if (authMessage) {
            authMessage.textContent = msg || "";
            authMessage.className = `auth-message ${isError ? "is-error" : ""}`;
        }
    };

    const openAuth = (step = "login", ctx = {}) => {
        authStep = step;
        authContext = ctx;
        if (authOverlay) {
            authOverlay.hidden = false;
            authOverlay.setAttribute("aria-hidden", "false");
        }
        renderAuth();
    };

    const closeAuth = () => {
        if (!authOverlay) return;
        authOverlay.hidden = true;
        authOverlay.setAttribute("aria-hidden", "true");
    };

    const renderAuth = () => {
        if (!authView) return;
        clearInterval(authResendTimer);
        clearTimeout(authUsernameTimer);
        setAuthMessage("");

        if (authStep === "account") {
            authTitle.innerHTML = "PLAYER <span>PROFILE</span>";
            setAuthMessage("Manage your player profile and security credentials.");
            authView.innerHTML = window.GamingSession.renderAccountProfileHtml(currentUser, { showUpdatePassword: true });
            if (authNavEl) authNavEl.hidden = true;
            return;
        }

        if (authStep === "update-password") {
            authTitle.innerHTML = "SECURITY <span>SETTINGS</span>";
            setAuthMessage("We sent a 6-digit verification code to " + (currentUser?.email || "your email") + ". Enter code and new password.");
            authView.innerHTML = `
                <form class="auth-form" data-auth-action="update-password">
                    <h3>UPDATE YOUR PASSWORD</h3>
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-upd-otp">EMAIL VERIFICATION CODE</label>
                        <input id="auth-upd-otp" name="otp" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="6-digit code" required>
                    </div>
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-upd-newpass">NEW PASSWORD</label>
                        <input id="auth-upd-newpass" name="newPassword" type="password" minlength="6" autocomplete="new-password" placeholder="At least 6 characters" required>
                    </div>
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-upd-confpass">CONFIRM NEW PASSWORD</label>
                        <input id="auth-upd-confpass" name="confirmNewPassword" type="password" minlength="6" autocomplete="new-password" placeholder="Repeat new password" required>
                    </div>
                    <button class="game-action-button" type="submit">SAVE NEW PASSWORD</button>
                    <button class="game-secondary-button" type="button" data-auth-switch="account">BACK TO PROFILE</button>
                </form>
            `;
            if (authNavEl) authNavEl.hidden = true;
            authView.querySelector("input")?.focus();
            return;
        }

        if (authStep === "otp") {
            authTitle.innerHTML = "EMAIL <span>VERIFICATION</span>";
            setAuthMessage("We sent a 6-digit code to " + authContext.email + ". Enter it below to continue creating your account.");
            authView.innerHTML = `
                <form class="auth-form" data-auth-action="verify-otp">
                    <h3>ENTER 6-DIGIT CODE</h3>
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-otp-input">VERIFICATION CODE</label>
                        <input id="auth-otp-input" name="otp" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="6 digit code" required>
                    </div>
                    <button class="game-action-button" type="submit">VERIFY CODE</button>
                    <button class="game-secondary-button" type="button" data-auth-resend>RESEND CODE</button>
                </form>
            `;
            if (authNavEl) {
                authNavEl.hidden = false;
                authNavEl.innerHTML = `
                    <div class="auth-nav-row">
                        <button type="button" class="auth-nav-link secondary" data-auth-switch="login">BACK TO SIGN IN</button>
                    </div>
                `;
            }
            authView.querySelector("input")?.focus();
            return;
        }

        if (authStep === "username") {
            authTitle.innerHTML = "SETUP <span>IDENTITY</span>";
            setAuthMessage("Choose your unique gaming handle and password.");
            authView.innerHTML = `
                <form class="auth-form" data-auth-action="register">
                    <h3>CREATE PROFILE & PASSWORD</h3>
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-reg-user">CHOOSE USERNAME</label>
                        <input id="auth-reg-user" name="username" type="text" minlength="3" maxlength="20" pattern="[A-Za-z0-9_]{3,20}" autocomplete="username" placeholder="Unique handle" required>
                        <p id="username-status" class="username-status" aria-live="polite">Use 3–20 letters, numbers, or underscores.</p>
                    </div>
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-reg-pass">PASSWORD</label>
                        <input id="auth-reg-pass" name="password" type="password" minlength="6" autocomplete="new-password" placeholder="At least 6 characters" required>
                    </div>
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-reg-conf">CONFIRM PASSWORD</label>
                        <input id="auth-reg-conf" name="confirmPassword" type="password" minlength="6" autocomplete="new-password" placeholder="Repeat your password" required>
                    </div>
                    <button class="game-action-button" type="submit" disabled>COMPLETE SIGN UP</button>
                </form>
            `;
            if (authNavEl) authNavEl.hidden = true;
            authView.querySelector("input")?.focus();
            return;
        }

        if (authStep === "signup") {
            authTitle.innerHTML = "JOIN THE <span>UNIVERSE</span>";
            setAuthMessage("Enter your email address to receive a 6-digit verification code to create your account.");
            authView.innerHTML = `
                <form class="auth-form" data-auth-action="send-otp">
                    <h3>CREATE ACCOUNT</h3>
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-signup-email">EMAIL ADDRESS</label>
                        <input id="auth-signup-email" name="email" type="email" maxlength="254" autocomplete="email" placeholder="you@example.com" required>
                    </div>
                    <button class="game-action-button" type="submit">SEND VERIFICATION CODE</button>
                </form>
            `;
            if (authNavEl) {
                authNavEl.hidden = false;
                authNavEl.innerHTML = `
                    <div class="auth-nav-row">
                        <button type="button" class="auth-nav-link" data-auth-switch="login">ALREADY REGISTERED? SIGN IN</button>
                    </div>
                `;
            }
            authView.querySelector("input")?.focus();
            return;
        }

        // Default: 'login' (Password sign in)
        authTitle.innerHTML = "ENTER THE <span>UNIVERSE</span>";
        setAuthMessage("Sign in with your username/email and password.");
        authView.innerHTML = `
            <div class="auth-mode-switch">
                <button type="button" class="auth-tab active" data-auth-switch="login">PASSWORD SIGN IN</button>
                <button type="button" class="auth-tab" data-auth-switch="signup">EMAIL CODE / SIGN UP</button>
            </div>
            <form class="auth-form" data-auth-action="login">
                <div class="auth-field">
                    <label class="auth-field-label" for="auth-login-identifier">USERNAME OR EMAIL</label>
                    <input id="auth-login-identifier" name="identifier" type="text" autocomplete="username" placeholder="Enter username or email" required>
                </div>
                <div class="auth-field">
                    <label class="auth-field-label" for="auth-login-password">PASSWORD</label>
                    <input id="auth-login-password" name="password" type="password" autocomplete="current-password" placeholder="Enter your password" required>
                </div>
                <button class="game-action-button" type="submit">SIGN IN</button>
            </form>
        `;
        if (authNavEl) {
            authNavEl.hidden = false;
            authNavEl.innerHTML = `
                <div class="auth-nav-row">
                    <button type="button" class="auth-nav-link" data-auth-switch="signup">NEW HERE? CREATE ACCOUNT</button>
                </div>
            `;
        }
        authView.querySelector("input")?.focus();
    };

    const handleAuthSubmit = async (authForm) => {
        const action = authForm.dataset.authAction;
        const submitBtn = authForm.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;

        try {
            if (action === "login") {
                const identifier = authForm.identifier.value.trim();
                const password = authForm.password.value;
                const res = await window.GamingSession.fetch(`${apiOrigin}/api/v1/auth/login`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ identifier, password })
                });
                const body = await res.json();
                if (!res.ok) throw new Error(body.error?.message || "Login failed.");
                const user = body.data?.user || body.data;
                currentUser = user;
                if (user?.username) {
                    $("word-bomb-identity").textContent = `@${user.username}`;
                    playerStatusDot?.classList.add("is-active");
                    window.GamingSession?.syncPlayerLevelBadge(currentUser);
                    identity = {
                        id: String(user.id || user._id || ""),
                        username: user.username,
                        isGuest: false
                    };
                    updateSoloHighScoreDisplay();
                }
                closeAuth();
                window.GamingSession?.identityChanged();
            } else if (action === "send-otp") {
                const email = authForm.email.value.trim().toLowerCase();
                const res = await window.GamingSession.fetch(`${apiOrigin}/api/v1/auth/otp/send`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ email })
                });
                const body = await res.json();
                if (!res.ok) throw new Error(body.error?.message || "Could not send verification code.");
                openAuth("otp", { email });
            } else if (action === "verify-otp") {
                const otp = authForm.otp.value.trim();
                const res = await window.GamingSession.fetch(`${apiOrigin}/api/v1/auth/otp/verify`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ email: authContext.email, otp })
                });
                const body = await res.json();
                if (!res.ok) throw new Error(body.error?.message || "Invalid verification code.");
                openAuth("username", { email: authContext.email, otp });
            } else if (action === "register") {
                const username = authForm.username.value.trim();
                const password = authForm.password.value;
                const confirmPassword = authForm.confirmPassword.value;
                if (password !== confirmPassword) throw new Error("Passwords do not match.");
                const res = await window.GamingSession.fetch(`${apiOrigin}/api/v1/auth/register`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ email: authContext.email, otp: authContext.otp, username, password })
                });
                const body = await res.json();
                if (!res.ok) throw new Error(body.error?.message || "Registration failed.");
                const user = body.data?.user || body.data;
                currentUser = user;
                if (user?.username) {
                    $("word-bomb-identity").textContent = `@${user.username}`;
                    playerStatusDot?.classList.add("is-active");
                    window.GamingSession?.syncPlayerLevelBadge(currentUser);
                    identity = {
                        id: String(user.id || user._id || ""),
                        username: user.username,
                        isGuest: false
                    };
                    updateSoloHighScoreDisplay();
                }
                closeAuth();
                window.GamingSession?.identityChanged();
            } else if (action === "update-password") {
                const otp = authForm.otp.value.trim();
                const newPassword = authForm.newPassword.value;
                const confirmNewPassword = authForm.confirmNewPassword.value;
                if (newPassword !== confirmNewPassword) throw new Error("Passwords do not match.");
                const res = await window.GamingSession.fetch(`${apiOrigin}/api/v1/auth/password/update`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ otp, newPassword })
                });
                const body = await res.json();
                if (!res.ok) throw new Error(body.error?.message || "Password update failed.");
                setAuthMessage("Password updated successfully!");
                setTimeout(() => openAuth("account"), 1200);
            }
        } catch (err) {
            setAuthMessage(err.message || "An error occurred.", true);
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    };

    authView?.addEventListener("submit", (e) => {
        e.preventDefault();
        handleAuthSubmit(e.target);
    });

    document.addEventListener("click", async (e) => {
        const switchBtn = e.target.closest("[data-auth-switch]");
        if (switchBtn) {
            openAuth(switchBtn.dataset.authSwitch);
            return;
        }

        if (e.target.closest("[data-auth-start-update-pw]")) {
            try {
                const res = await window.GamingSession.fetch(`${apiOrigin}/api/v1/auth/password/otp/send`, { method: "POST" });
                const body = await res.json();
                if (!res.ok) throw new Error(body.error?.message || "Could not send verification code.");
                openAuth("update-password");
            } catch (err) {
                setAuthMessage(err.message || "Could not send update code.", true);
            }
            return;
        }

        if (e.target.closest("[data-auth-logout]")) {
            try {
                await window.GamingSession.fetch(`${apiOrigin}/api/v1/auth/logout`, { method: "POST" });
            } catch (_err) {}
            window.GamingSession?.clearSession();
            currentUser = null;
            identity = { id: "", username: "GUEST", isGuest: true };
            $("word-bomb-identity").textContent = "GUEST";
            playerStatusDot?.classList.remove("is-active");
            window.GamingSession?.syncPlayerLevelBadge(null);
            updateSoloHighScoreDisplay();
            closeAuth();
            window.GamingSession?.identityChanged();
            window.location.reload();
            return;
        }
    });

    authView?.addEventListener("input", async (e) => {
        if (e.target.id === "auth-reg-user") {
            const val = e.target.value.trim();
            const statusEl = document.getElementById("username-status");
            const submitBtn = authView.querySelector('button[type="submit"]');
            if (val.length < 3) {
                if (statusEl) { statusEl.textContent = "Minimum 3 characters."; statusEl.className = "username-status is-error"; }
                if (submitBtn) submitBtn.disabled = true;
                return;
            }
            clearTimeout(authUsernameTimer);
            authUsernameTimer = setTimeout(async () => {
                try {
                    const res = await window.GamingSession.fetch(`${apiOrigin}/api/v1/auth/username/check?username=${encodeURIComponent(val)}`);
                    const data = await res.json();
                    if (data.data?.available) {
                        if (statusEl) { statusEl.textContent = `@${val} is available!`; statusEl.className = "username-status is-available"; }
                        if (submitBtn) submitBtn.disabled = false;
                    } else {
                        if (statusEl) { statusEl.textContent = `@${val} is taken. Try another.`; statusEl.className = "username-status is-error"; }
                        if (submitBtn) submitBtn.disabled = true;
                    }
                } catch (_e) {}
            }, 300);
        }
    });

    playerMenuBtn?.addEventListener("click", () => {
        if (currentUser) openAuth("account");
        else openAuth("login");
    });
    playerMenuBtn?.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (currentUser) openAuth("account");
            else openAuth("login");
        }
    });
    authCloseBtn?.addEventListener("click", closeAuth);
    authOverlay?.addEventListener("click", (e) => {
        if (e.target === authOverlay) closeAuth();
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && authOverlay && !authOverlay.hidden) closeAuth();
    });

    // Liquid Glass Navigation Mouse Glow
    (() => {
        const nav = document.querySelector(".main-navigation");
        if (!nav) return;
        nav.addEventListener("mousemove", (e) => {
            const r = nav.getBoundingClientRect();
            if (r.width && r.height) {
                nav.style.setProperty("--mouse-x", `${((e.clientX - r.left) / r.width) * 100}%`);
                nav.style.setProperty("--mouse-y", `${((e.clientY - r.top) / r.height) * 100}%`);
            }
        });
        nav.addEventListener("mouseleave", () => {
            nav.style.setProperty("--mouse-x", "50%");
            nav.style.setProperty("--mouse-y", "50%");
        });
    })();

    // Global Game Search in Header
    (() => {
        const searchInput = $("game-search");
        const searchResults = $("game-search-results");
        if (!searchInput || !searchResults) return;

        const catalog = [
            { id: "001", title: "Tic Tac Toe", type: "STRATEGY / 2 PLAYERS", url: "index.html" },
            { id: "002", title: "Word Bomb", type: "WORD / SOLO STREAK", url: "word-bomb.html" },
            { id: "003", title: "Timeline", type: "KNOWLEDGE / DAILY CHALLENGE", url: "timeline.html" },
            { id: "004", title: "Mystery Country", type: "GEOGRAPHY / DAILY CHALLENGE", url: "mystery-country.html" },
            { id: "005", title: "Estimate It", type: "ESTIMATION / DAILY CHALLENGE", url: "estimate-it.html" },
            { id: "006", title: "Mini Olympics", type: "SPORTS / 5-EVENT CHAMPIONSHIP", url: "mini-olympics.html" },
            { id: "007", title: "Clever Chaos", type: "PUZZLE / 50-STAGE SAGA", url: "puzzle-quest.html" },
            { id: "008", title: "Cricket Arcade", type: "SPORTS / RUN CHASE", url: "cricket.html" }
        ];

        searchInput.addEventListener("input", () => {
            const query = searchInput.value.trim().toLowerCase();
            if (!query) {
                searchResults.hidden = true;
                searchResults.innerHTML = "";
                return;
            }
            const matches = catalog.filter((g) => g.title.toLowerCase().includes(query) || g.type.toLowerCase().includes(query));
            if (matches.length === 0) {
                searchResults.innerHTML = '<p class="search-empty">NO MATCHING GAMES</p>';
            } else {
                searchResults.innerHTML = matches.map((g) => `
                    <a href="./${g.url}">
                        <span>${g.id}</span>
                        <strong>${g.title}</strong>
                        <small>${g.type}</small>
                    </a>
                `).join("");
            }
            searchResults.hidden = false;
        });

        document.addEventListener("click", (e) => {
            if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) {
                searchResults.hidden = true;
            }
        });
    })();

    // Match Finished / Solo Streak Summary Modal
    const showFinishModal = ({ matchId, reason, wordsCount, players: finalPlayers }) => {
        clearInterval(timerId);
        const bombCenter = $("word-bomb-center");
        const bombVisual = $("word-bomb-visual");
        if (bombCenter) bombCenter.classList.remove("is-urgent", "is-critical");
        if (bombVisual) bombVisual.classList.remove("is-urgent", "is-critical");

        const soloCount = wordsCount ?? room?.usedWords?.length ?? finalPlayers?.[0]?.streak ?? 0;
        const myResult = finalPlayers?.find((p) => p.id === identity?.id) || finalPlayers?.[0];

        recordSoloScore(soloCount);

        if (modalEmoji) modalEmoji.textContent = reason === "no-lives" ? "💥" : "🏆";
        if (modalTitle) {
            modalTitle.textContent = reason === "no-lives" ? "STREAK ENDED" : "SOLO RUN COMPLETE";
        }

        if (modalSubtitle) {
            modalSubtitle.textContent = "";
            modalSubtitle.hidden = true;
            modalSubtitle.style.display = "none";
        }

        // Solo streak: +10 XP every 5 words
        const myXpEarned = myResult?.xpEarned ?? (Math.floor(soloCount / 5) * 10);

        if (modalSoloScore) {
            modalSoloScore.textContent = `Score: ${soloCount}`;
            modalSoloScore.hidden = false;
            modalSoloScore.style.display = "block";
        }
        if (modalXpVal) modalXpVal.textContent = `+${myXpEarned} XP`;
        if (modalRewardStatus) modalRewardStatus.textContent = "STREAK SUMMARY";
        if (modalTotalXp) {
            if (identity?.isGuest) {
                if (myXpEarned > 0 && !rewardedMatches.has(matchId || room?.matchId)) {
                    rewardedMatches.add(matchId || room?.matchId);
                    guestXp += myXpEarned;
                    $("word-bomb-identity").textContent = `${identity?.username || "GUEST"} • ${guestXp} XP (UNSAVED)`;
                }
                modalTotalXp.textContent = `GUEST SESSION: ${guestXp} XP (SIGN IN TO SAVE)`;
            } else {
                modalTotalXp.textContent = myResult?.totalXp !== null && myResult?.totalXp !== undefined
                    ? `TOTAL PLATFORM XP: ${myResult.totalXp}`
                    : "XP SAVED TO ACCOUNT";
            }
        }

        if (modalPlayAgain) {
            modalPlayAgain.disabled = false;
            modalPlayAgain.textContent = "PLAY AGAIN 🔁";
            modalPlayAgain.onclick = () => {
                modal.hidden = true;
                modal.style.display = "none";
                startLocalSoloStreak();
            };
        }

        if (modalClose) {
            modalClose.onclick = leaveActiveRoom;
        }

        modal.hidden = false;
        modal.style.display = "flex";
    };

    updateSoloHighScoreDisplay();
});
