"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const DB = window.PenaltyDatabase;
    const Engine = window.PenaltyEngine;
    const Flags = window.PenaltyFlags;

    const API_ORIGIN = window.GamingSession?.apiOrigin || "";
    const API_PS = `${API_ORIGIN}/api/v1/penalty-shootout`;
    const LOCAL_STORAGE_KEY = "gu_penalty_shootout_v1";

    /* ======================================================================
       1. SOUND SYNTHESIZER (WEB AUDIO API)
       ====================================================================== */
    let soundEnabled = true;
    let audioCtx = null;

    function ensureAudio() {
        if (!soundEnabled) return null;
        if (!audioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (Ctx) audioCtx = new Ctx();
        }
        if (audioCtx && audioCtx.state === "suspended") {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    }

    function playTone(freq, duration, type = "sine", gainVal = 0.12, slideTo = null) {
        const ac = ensureAudio();
        if (!ac) return;
        const now = ac.currentTime;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
        gain.gain.setValueAtTime(gainVal, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now);
        osc.stop(now + duration);
    }

    function sfxWhistle() {
        playTone(2650, 0.18, "sine", 0.08, 2850);
        setTimeout(() => playTone(2780, 0.22, "sine", 0.07, 2500), 110);
    }

    function sfxKick(power = 0.7) {
        playTone(135 + power * 45, 0.11, "triangle", 0.22, 48);
    }

    function sfxWoodwork() {
        playTone(540, 0.32, "square", 0.14, 210);
        playTone(810, 0.28, "sine", 0.10, 320);
    }

    function sfxSave() {
        playTone(220, 0.16, "triangle", 0.18, 95);
        setTimeout(() => playTone(360, 0.18, "sine", 0.08, 490), 80);
    }

    function sfxGoal() {
        playTone(330, 0.14, "triangle", 0.12, 440);
        setTimeout(() => playTone(523.25, 0.26, "triangle", 0.14, 659.25), 90);
    }

    /* ======================================================================
       2. PERSISTENCE & USER STATE (GUEST + REGISTERED)
       ====================================================================== */
    let currentUser = null;

    function createEmptyLocalProfile() {
        return {
            stats: {
                matchesPlayed: 0,
                matchWins: 0,
                matchLosses: 0,
                worldCupRuns: 0,
                worldCupTitles: 0,
                shotsTaken: 0,
                goals: 0,
                misses: 0,
                shotsSavedByOpponent: 0,
                gkFaced: 0,
                gkSaves: 0,
                gkGoalsConceded: 0,
                currentScoringStreak: 0,
                longestScoringStreak: 0,
                conversionRate: 0,
                saveRate: 0
            },
            playerStats: {},
            activeMatch: null,
            activeWorldCup: null,
            recentMatches: []
        };
    }

    function loadLocalProfile() {
        try {
            const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
            if (!raw) return createEmptyLocalProfile();
            const parsed = JSON.parse(raw);
            return { ...createEmptyLocalProfile(), ...parsed };
        } catch (_e) {
            return createEmptyLocalProfile();
        }
    }

    function saveLocalProfile(profile) {
        try {
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(profile));
        } catch (_e) {}
    }

    let profileState = loadLocalProfile();

    function computeRates(stats) {
        const s = { ...createEmptyLocalProfile().stats, ...stats };
        s.conversionRate = s.shotsTaken > 0 ? Number(((s.goals / s.shotsTaken) * 100).toFixed(1)) : 0;
        s.saveRate = s.gkFaced > 0 ? Number(((s.gkSaves / s.gkFaced) * 100).toFixed(1)) : 0;
        return s;
    }

    function applyMatchLocally(match, activeWorldCup, persist = true) {
        const s = computeRates(profileState.stats);
        const won = match.winner === "player";
        s.matchesPlayed += 1;
        if (won) s.matchWins += 1;
        else s.matchLosses += 1;
        if (match.mode === "world_cup" && match.stageKey === "R32") s.worldCupRuns += 1;
        if (match.mode === "world_cup" && match.stageKey === "FINAL" && won) s.worldCupTitles += 1;

        const pStats = { ...(profileState.playerStats || {}) };
        for (const k of match.playerKicks || []) {
            s.shotsTaken += 1;
            if (k.shooterId) {
                const cur = pStats[k.shooterId] || {
                    playerId: k.shooterId,
                    shooterName: k.shooterName,
                    shots: 0,
                    goals: 0,
                    misses: 0,
                    saved: 0
                };
                cur.shots += 1;
                if (k.outcome === "goal") cur.goals += 1;
                else if (k.outcome === "saved") cur.saved += 1;
                else cur.misses += 1;
                pStats[k.shooterId] = cur;
            }
            if (k.outcome === "goal") {
                s.goals += 1;
                s.currentScoringStreak += 1;
                if (s.currentScoringStreak > s.longestScoringStreak) {
                    s.longestScoringStreak = s.currentScoringStreak;
                }
            } else {
                s.currentScoringStreak = 0;
                if (k.outcome === "saved") s.shotsSavedByOpponent += 1;
                else s.misses += 1;
            }
        }

        for (const k of match.aiKicks || []) {
            s.gkFaced += 1;
            if (k.outcome === "saved") s.gkSaves += 1;
            else if (k.outcome === "goal") s.gkGoalsConceded += 1;
        }

        profileState.stats = computeRates(s);
        profileState.playerStats = pStats;
        profileState.activeMatch = null;
        if (activeWorldCup !== undefined) {
            profileState.activeWorldCup = activeWorldCup;
        }
        if (persist) {
            saveLocalProfile(profileState);
        }
    }

    async function syncActiveStateToServer() {
        saveLocalProfile(profileState);
        if (!currentUser) return;
        try {
            await window.GamingSession.fetch(`${API_PS}/state`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    activeMatch: profileState.activeMatch,
                    activeWorldCup: profileState.activeWorldCup
                })
            });
        } catch (_e) {}
    }

    async function loadProfileFromServerIfLoggedIn() {
        if (!currentUser) {
            profileState = loadLocalProfile();
            renderResumeBanner();
            return;
        }
        try {
            const res = await window.GamingSession.fetch(`${API_PS}/profile`);
            if (res.ok) {
                const json = await res.json();
                if (json.success && json.data && !json.data.isGuest) {
                    profileState = {
                        ...createEmptyLocalProfile(),
                        ...json.data,
                        stats: computeRates(json.data.stats || {})
                    };
                    saveLocalProfile(profileState);
                }
            }
        } catch (_e) {}
        renderResumeBanner();
    }

    /* ======================================================================
       3. DOM REFERENCES & SCREEN ROUTING
       ====================================================================== */
    const screens = {
        menu: document.getElementById("screen-menu"),
        quickSetup: document.getElementById("screen-quick-setup"),
        worldCup: document.getElementById("screen-world-cup"),
        match: document.getElementById("screen-match"),
        result: document.getElementById("screen-result"),
        stats: document.getElementById("screen-stats"),
        database: document.getElementById("screen-database"),
        rules: document.getElementById("screen-rules")
    };

    function showScreen(key) {
        Object.entries(screens).forEach(([k, el]) => {
            if (el) el.classList.toggle("active", k === key);
        });
        if (key === "match") {
            resizeCanvas();
        }
    }

    /* ======================================================================
       4. MAIN MENU & RESUME BANNER
       ====================================================================== */
    const wcResumeBanner = document.getElementById("wc-resume-banner");
    const wcResumeFlag = document.getElementById("wc-resume-flag");
    const wcResumeTitle = document.getElementById("wc-resume-title");
    const wcResumeSub = document.getElementById("wc-resume-sub");

    function renderResumeBanner() {
        const wc = profileState.activeWorldCup;
        if (wc && wc.status === "active") {
            const team = DB.getTeamByCode(wc.playerTeamCode);
            const stage = Engine.WORLD_CUP_STAGES[wc.currentStageIndex];
            if (team && stage) {
                wcResumeFlag.innerHTML = Flags.getFlagSvg(team.code);
                wcResumeTitle.textContent = `${team.name.toUpperCase()} — WORLD CUP`;
                wcResumeSub.textContent = `${stage.name} • Difficulty ${Math.round(stage.baseDifficulty * 100)}%`;
                wcResumeBanner.hidden = false;
                return;
            }
        }
        wcResumeBanner.hidden = true;
    }

    document.getElementById("btn-mode-quick").addEventListener("click", () => {
        ensureAudio();
        openTeamSetup("quick");
    });

    document.getElementById("btn-mode-wc").addEventListener("click", () => {
        ensureAudio();
        if (profileState.activeWorldCup && profileState.activeWorldCup.status === "active") {
            wcSelectedTab = profileState.activeWorldCup.currentStageIndex;
            renderWorldCupHub();
            showScreen("worldCup");
        } else {
            openTeamSetup("world_cup");
        }
    });

    document.getElementById("btn-resume-wc").addEventListener("click", () => {
        ensureAudio();
        wcSelectedTab = profileState.activeWorldCup?.currentStageIndex || 0;
        renderWorldCupHub();
        showScreen("worldCup");
    });

    document.getElementById("btn-open-stats").addEventListener("click", () => {
        statsPage = 0;
        renderStatsScreen();
        showScreen("stats");
    });

    document.getElementById("btn-open-db").addEventListener("click", () => {
        renderDatabaseScreen();
        showScreen("database");
    });

    document.getElementById("btn-open-rules").addEventListener("click", () => showScreen("rules"));
    document.getElementById("btn-stats-back").addEventListener("click", () => showScreen("menu"));
    document.getElementById("btn-db-back").addEventListener("click", () => showScreen("menu"));
    document.getElementById("btn-rules-back").addEventListener("click", () => showScreen("menu"));

    const soundToggleBtn = document.getElementById("btn-sound-toggle");
    soundToggleBtn.addEventListener("click", () => {
        soundEnabled = !soundEnabled;
        soundToggleBtn.textContent = `SOUND: ${soundEnabled ? "ON" : "OFF"}`;
        soundToggleBtn.setAttribute("aria-pressed", String(!soundEnabled));
    });

    /* ======================================================================
       5. NATION PICKER (QUICK MATCH & WORLD CUP)
       ====================================================================== */
    let setupMode = "quick"; // "quick" | "world_cup"
    let quickPickSide = "player"; // "player" | "ai"
    let quickPlayerCode = null;
    let quickAiCode = null;
    let quickDiffMode = "auto";

    const quickGrid = document.getElementById("quick-nations-grid");
    const quickDiffSelect = document.getElementById("quick-ai-diff");
    const tabPickPlayer = document.getElementById("tab-pick-player");
    const tabPickAi = document.getElementById("tab-pick-ai");
    const setupStepTabs = document.getElementById("setup-step-tabs");
    const wcPickBanner = document.getElementById("wc-pick-banner");
    const quickDiffWrap = document.getElementById("quick-diff-wrap");
    const setupFooter = document.getElementById("setup-matchup-footer");
    const startSetupBtn = document.getElementById("btn-start-quick");

    function openTeamSetup(mode) {
        setupMode = mode;
        quickPlayerCode = null;
        quickAiCode = null;
        const isWc = mode === "world_cup";
        setupStepTabs.hidden = isWc;
        wcPickBanner.hidden = !isWc;
        quickDiffWrap.hidden = isWc;
        document.getElementById("quick-matchup-vs").hidden = isWc;
        document.getElementById("quick-preview-ai").hidden = isWc;
        setupFooter.classList.toggle("is-single-pick", isWc);
        startSetupBtn.textContent = isWc ? "START WORLD CUP ↗" : "KICK OFF ↗";
        quickPickSide = "player";
        tabPickPlayer.classList.add("active");
        tabPickAi.classList.remove("active");
        renderQuickSetup();
        showScreen("quickSetup");
    }

    function setQuickPickSide(side) {
        if (setupMode === "world_cup") return;
        quickPickSide = side;
        tabPickPlayer.classList.toggle("active", side === "player");
        tabPickAi.classList.toggle("active", side === "ai");
        renderQuickSetup();
    }

    tabPickPlayer.addEventListener("click", () => setQuickPickSide("player"));
    tabPickAi.addEventListener("click", () => setQuickPickSide("ai"));
    quickDiffSelect.addEventListener("change", () => {
        quickDiffMode = quickDiffSelect.value;
        renderQuickMatchupPreview();
    });
    document.getElementById("btn-quick-back").addEventListener("click", () => showScreen("menu"));

    function renderQuickSetup() {
        const teams = DB.getAllTeams().slice().sort((a, b) => a.name.localeCompare(b.name));
        const isWc = setupMode === "world_cup";
        quickGrid.innerHTML = teams
            .map((t) => {
                const isP = t.code === quickPlayerCode;
                const isA = !isWc && t.code === quickAiCode;
                const cls = isP ? "is-player" : isA ? "is-ai" : "";
                return `
                    <button type="button" class="ps-nation-tile ${cls}" data-team-code="${t.code}" role="option" aria-selected="${isP || isA}">
                        <div class="ps-nation-top">
                            ${Flags.getFlagSvg(t.code)}
                        </div>
                        <span class="ps-nation-name">${t.name}</span>
                        <span class="ps-nation-rat">RTG ${t.countryRating}</span>
                    </button>
                `;
            })
            .join("");
        renderQuickMatchupPreview();
    }

    function renderQuickMatchupPreview() {
        const pTeam = quickPlayerCode ? DB.getTeamByCode(quickPlayerCode) : null;
        const aTeam = quickAiCode ? DB.getTeamByCode(quickAiCode) : null;
        const isWc = setupMode === "world_cup";

        document.getElementById("quick-preview-player").innerHTML = pTeam
            ? `
                ${Flags.getFlagSvg(pTeam.code)}
                <div>
                    <strong>${pTeam.name}</strong>
                    <small>${isWc ? "WORLD CUP SQUAD" : "YOU"} • RTG ${pTeam.countryRating}</small>
                </div>
            `
            : `
                <div>
                    <strong>SELECT YOUR TEAM</strong>
                    <small>${isWc ? "Tap any nation above" : "Tap any nation for Slot 1"}</small>
                </div>
            `;

        document.getElementById("quick-preview-ai").innerHTML = aTeam
            ? `
                <div>
                    <strong>${aTeam.name}</strong>
                    <small>CPU • RTG ${aTeam.countryRating}</small>
                </div>
                ${Flags.getFlagSvg(aTeam.code)}
            `
            : `
                <div>
                    <strong>SELECT OPPONENT</strong>
                    <small>Tap any nation for Slot 2</small>
                </div>
            `;

        const aiDiff = aTeam ? Engine.computeQuickMatchAiDifficulty(aTeam, quickDiffMode) : null;
        document.getElementById("quick-diff-readout").textContent = aiDiff !== null
            ? `AI DIFF: ${Math.round(aiDiff * 100)}%`
            : "AI DIFF: --";

        startSetupBtn.disabled = isWc ? !pTeam : (!pTeam || !aTeam);
    }

    quickGrid.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-team-code]");
        if (!btn) return;
        const code = btn.dataset.teamCode;
        if (setupMode === "world_cup") {
            quickPlayerCode = code;
            renderQuickSetup();
            return;
        }
        if (quickPickSide === "player") {
            quickPlayerCode = code;
            setQuickPickSide("ai");
        } else {
            quickAiCode = code;
            renderQuickSetup();
        }
    });

    startSetupBtn.addEventListener("click", () => {
        if (setupMode === "world_cup") {
            if (!quickPlayerCode) return;
            profileState.activeWorldCup = Engine.createWorldCupTournament(quickPlayerCode);
            wcSelectedTab = 0;
            syncActiveStateToServer();
            renderWorldCupHub();
            showScreen("worldCup");
            return;
        }
        if (!quickPlayerCode || !quickAiCode) return;
        const aTeam = DB.getTeamByCode(quickAiCode);
        const aiDiff = Engine.computeQuickMatchAiDifficulty(aTeam, quickDiffMode);
        startMatch({
            mode: "quick",
            playerTeamCode: quickPlayerCode,
            aiTeamCode: quickAiCode,
            aiDifficulty: aiDiff,
            stageKey: null,
            stageName: "Quick Match"
        });
    });

    /* ======================================================================
       6. WORLD CUP R32 KNOCKOUT HUB
       ====================================================================== */
    let wcSelectedTab = 0;

    document.getElementById("btn-wc-back").addEventListener("click", () => {
        renderResumeBanner();
        showScreen("menu");
    });

    function renderWorldCupHub() {
        const wc = profileState.activeWorldCup;
        if (!wc) return;

        const playerTeam = DB.getTeamByCode(wc.playerTeamCode);
        document.getElementById("wc-player-chip").innerHTML =
            `${Flags.getFlagSvg(playerTeam.code)} <span>${playerTeam.name}</span>`;

        const tabsEl = document.getElementById("wc-stage-tabs");
        tabsEl.innerHTML = Engine.WORLD_CUP_STAGES.map((st, idx) => {
            const hasRound = idx < wc.rounds.length;
            const isDone = idx < wc.currentStageIndex || wc.status === "champion";
            const active = idx === wcSelectedTab ? "active" : "";
            const done = isDone && idx !== wcSelectedTab ? "is-done" : "";
            const locked = hasRound ? "" : "is-locked";
            return `<button type="button" class="ps-wc-pill ${active} ${done} ${locked}" data-wc-stage="${idx}">${st.key}</button>`;
        }).join("");

        const panelEl = document.getElementById("wc-bracket-panel");
        const roundMatches = wc.rounds[wcSelectedTab] || [];

        panelEl.classList.remove("is-compact-round", "is-final-round");
        panelEl.style.gridTemplateColumns = "";

        if (!roundMatches.length) {
            panelEl.style.gridTemplateColumns = "1fr";
            panelEl.innerHTML = `<div style="text-align:center;color:var(--ps-muted);font-size:13px;">Win earlier knockout ties to unlock ${Engine.WORLD_CUP_STAGES[wcSelectedTab].name}!</div>`;
        } else {
            const isFinal = roundMatches.length === 1;
            const isCompact = roundMatches.length === 2 || roundMatches.length === 4;
            if (isFinal) {
                panelEl.classList.add("is-final-round");
            } else if (isCompact) {
                panelEl.classList.add("is-compact-round");
                panelEl.style.gridTemplateColumns = roundMatches.length === 2 && window.innerWidth <= 640
                    ? "1fr"
                    : "repeat(2, minmax(0, 1fr))";
            } else {
                const cols = roundMatches.length >= 8 ? 4 : 2;
                panelEl.style.gridTemplateColumns = window.innerWidth <= 640 && cols > 2
                    ? "repeat(2, minmax(0, 1fr))"
                    : `repeat(${cols}, minmax(0, 1fr))`;
            }

            const cardsHtml = roundMatches.map((m) => {
                const tA = DB.getTeamByCode(m.teamACode);
                const tB = DB.getTeamByCode(m.teamBCode);
                const clsA = m.winnerCode ? (m.winnerCode === tA.code ? "is-winner" : "is-loser") : "";
                const clsB = m.winnerCode ? (m.winnerCode === tB.code ? "is-winner" : "is-loser") : "";
                const pCls = m.containsPlayer ? "is-player-match" : "";
                return `
                    <div class="ps-wc-fixture ${pCls}">
                        <div class="ps-wc-team-row ${clsA}">
                            <span class="ps-wc-team-id">${Flags.getFlagSvg(tA.code)} ${tA.name}</span>
                            <span class="ps-wc-score-tag">${m.scoreA !== null ? m.scoreA : "-"}</span>
                        </div>
                        <div class="ps-wc-team-row ${clsB}">
                            <span class="ps-wc-team-id">${Flags.getFlagSvg(tB.code)} ${tB.name}</span>
                            <span class="ps-wc-score-tag">${m.scoreB !== null ? m.scoreB : "-"}</span>
                        </div>
                    </div>
                `;
            }).join("");

            panelEl.innerHTML = isFinal
                ? `<div class="ps-wc-final-badge">WORLD CUP FINAL</div>${cardsHtml}`
                : cardsHtml;
        }

        const spotEl = document.getElementById("wc-spotlight");

        if (wc.status === "champion") {
            spotEl.innerHTML = `
                <div class="ps-wc-spot-info">
                    ${Flags.getFlagSvg(playerTeam.code)}
                    <div class="ps-wc-spot-text">
                        <strong>🏆 WORLD CUP CHAMPIONS — ${playerTeam.name.toUpperCase()}!</strong>
                    </div>
                </div>
                <button type="button" class="ps-kickoff-btn" id="btn-wc-play-next">NEW TOURNAMENT</button>
            `;
            document.getElementById("btn-wc-play-next").addEventListener("click", () => openTeamSetup("world_cup"));
            return;
        }

        if (wc.status === "eliminated") {
            const champ = DB.getTeamByCode(wc.championCode);
            spotEl.innerHTML = `
                <div class="ps-wc-spot-info">
                    ${Flags.getFlagSvg(playerTeam.code)}
                    <div class="ps-wc-spot-text">
                        <strong>ELIMINATED IN ${Engine.WORLD_CUP_STAGES[wc.currentStageIndex].name.toUpperCase()}</strong>
                        <small>Champion: ${champ ? champ.name : "TBD"}</small>
                    </div>
                </div>
                <button type="button" class="ps-kickoff-btn" id="btn-wc-play-next">NEW WORLD CUP</button>
            `;
            document.getElementById("btn-wc-play-next").addEventListener("click", () => openTeamSetup("world_cup"));
            return;
        }

        const fixture = Engine.getCurrentWorldCupFixture(wc);
        if (!fixture) return;
        const { stage, opponentTeam, aiDifficulty } = fixture;

        spotEl.innerHTML = `
            <div class="ps-wc-spot-info">
                ${Flags.getFlagSvg(playerTeam.code)}
                <div class="ps-wc-spot-text">
                    <strong>${stage.name.toUpperCase()}: ${playerTeam.name} vs ${opponentTeam.name}</strong>
                </div>
                ${Flags.getFlagSvg(opponentTeam.code)}
            </div>
            <button type="button" class="ps-kickoff-btn" id="btn-wc-play-next">PLAY ${stage.key} ↗</button>
        `;

        document.getElementById("btn-wc-play-next").addEventListener("click", () => {
            startMatch({
                mode: "world_cup",
                playerTeamCode: playerTeam.code,
                aiTeamCode: opponentTeam.code,
                aiDifficulty,
                stageKey: stage.key,
                stageName: `WC ${stage.key}`
            });
        });
    }

    document.getElementById("wc-stage-tabs").addEventListener("click", (e) => {
        const btn = e.target.closest("[data-wc-stage]");
        if (!btn) return;
        wcSelectedTab = Number(btn.dataset.wcStage);
        renderWorldCupHub();
    });

    /* ======================================================================
       7. MATCH ARENA STATE, CONTROLS & CANVAS RENDERER
       ====================================================================== */
    const canvas = document.getElementById("ps-canvas");
    const ctx = canvas.getContext("2d");
    const arenaWrap = document.getElementById("ps-arena-wrap");

    const shootControlsEl = document.getElementById("ps-shoot-controls");
    const gkControlsEl = document.getElementById("ps-gk-controls");
    const shootHoldBtn = document.getElementById("btn-shoot-hold");
    const powerPerfectEl = document.getElementById("ps-power-perfect");
    const powerOverEl = document.getElementById("ps-power-over");
    const powerFillEl = document.getElementById("ps-power-fill");
    const powerNeedleEl = document.getElementById("ps-power-needle");
    const powerReadoutEl = document.getElementById("ps-power-readout");
    const gkTimerFillEl = document.getElementById("ps-gk-timer-fill");
    const slowmoBadgeEl = document.getElementById("ps-slowmo-badge");
    const callBannerEl = document.getElementById("ps-call-banner");
    const callMainEl = document.getElementById("ps-call-main");
    const callSubEl = document.getElementById("ps-call-sub");

    let match = null;
    let phase = "idle"; // "aim" | "charging" | "gk_wait" | "runup" | "flight" | "post"
    let aimX = 0;
    let aimY = 0.5;
    let chargePower = 0;
    let isCharging = false;
    let gkTimer = 0;
    const GK_DECISION_WINDOW = 3.2;

    let animTime = 0;
    let runupProgress = 0;
    let flightProgress = 0;
    let postTimer = 0;
    let postDuration = 1.05;
    let slowMoTimer = 0;
    let netRipple = { active: false, x: 0, y: 0.5, strength: 0, t: 0 };

    let activeTaker = null;
    let activeKeeper = null;
    let activeTakerTeam = null;
    let activeKeeperTeam = null;
    let pendingResolution = null;
    let recentPlayerZones = [];

    let canvasW = 800;
    let canvasH = 450;
    let backdropCanvas = null;
    let backdropCacheKey = "";
    let cachedMistGrad = null;

    function resizeCanvas() {
        if (!arenaWrap) return;
        const rect = arenaWrap.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvasW = Math.floor(rect.width);
        canvasH = Math.floor(rect.height);
        canvas.width = Math.floor(canvasW * dpr);
        canvas.height = Math.floor(canvasH * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        backdropCacheKey = "";
        cachedMistGrad = null;
    }

    if (typeof ResizeObserver === "function") {
        new ResizeObserver(() => resizeCanvas()).observe(arenaWrap);
    }
    window.addEventListener("resize", resizeCanvas);

    /**
     * Goal geometry inside canvas (in pixels), responsive to both wide desktop & tall mobile.
     */
    function getGoalRect() {
        const maxGoalW = Math.min(canvasW * 0.76, canvasH * 1.48);
        const goalW = Math.max(210, maxGoalW);
        const goalH = goalW * 0.38;
        const left = (canvasW - goalW) / 2;
        const top = Math.max(28, canvasH * 0.17);
        return {
            left,
            top,
            width: goalW,
            height: goalH,
            right: left + goalW,
            bottom: top + goalH,
            centerX: canvasW / 2,
            spotY: Math.min(canvasH - 28, top + goalH + (canvasH - (top + goalH)) * 0.66)
        };
    }

    function goalToPixel(gx, gy, g) {
        const px = g.centerX + gx * (g.width / 2);
        const py = g.bottom - gy * g.height;
        return { x: px, y: py };
    }

    function pixelToGoal(px, py, g) {
        const gx = (px - g.centerX) / (g.width / 2);
        const gy = (g.bottom - py) / g.height;
        return { gx, gy };
    }

    function startMatch(opts) {
        finishingMatchId = null;
        match = Engine.createMatchState(opts);
        recentPlayerZones = [];
        callBannerEl.hidden = true;
        slowmoBadgeEl.hidden = true;
        profileState.activeMatch = match;
        syncActiveStateToServer();
        showScreen("match");
        sfxWhistle();
        prepareNextTurn();
    }

    function updateScoreboard() {
        if (!match) return;
        const pTeam = DB.getTeamByCode(match.playerTeamCode);
        const aTeam = DB.getTeamByCode(match.aiTeamCode);

        document.getElementById("sb-player-flag").innerHTML = Flags.getFlagSvg(pTeam.code);
        document.getElementById("sb-ai-flag").innerHTML = Flags.getFlagSvg(aTeam.code);
        document.getElementById("sb-player-code").textContent = pTeam.shortCode;
        document.getElementById("sb-ai-code").textContent = aTeam.shortCode;
        document.getElementById("sb-player-score").textContent = match.playerScore;
        document.getElementById("sb-ai-score").textContent = match.aiScore;
        document.getElementById("sb-stage-label").textContent = match.stageName.toUpperCase();
        document.getElementById("sb-round-label").textContent = match.isSuddenDeath
            ? `SUDDEN DEATH #${match.currentRound}`
            : `PEN ${Math.min(match.currentRound, 5)}/5`;

        const totalDots = Math.max(5, match.currentRound, match.playerKicks.length, match.aiKicks.length);

        const renderDots = (kicks, isTurn) => {
            let html = "";
            for (let i = 0; i < totalDots; i++) {
                const k = kicks[i];
                if (k) {
                    html += `<span class="ps-dot ${k.outcome === "goal" ? "goal" : "miss"}"></span>`;
                } else if (i === kicks.length && isTurn && match.status === "active") {
                    html += `<span class="ps-dot active"></span>`;
                } else {
                    html += `<span class="ps-dot"></span>`;
                }
            }
            return html;
        };

        document.getElementById("sb-player-dots").innerHTML = renderDots(
            match.playerKicks,
            match.currentTurnSide === "player"
        );
        document.getElementById("sb-ai-dots").innerHTML = renderDots(
            match.aiKicks,
            match.currentTurnSide === "ai"
        );
    }

    function updateTakerIntroCard() {
        const pTeam = DB.getTeamByCode(match.playerTeamCode);
        const aTeam = DB.getTeamByCode(match.aiTeamCode);
        const isPlayerShooting = match.currentTurnSide === "player";

        activeTakerTeam = isPlayerShooting ? pTeam : aTeam;
        activeKeeperTeam = isPlayerShooting ? aTeam : pTeam;
        activeTaker = Engine.getCurrentTaker(match, match.currentTurnSide);
        activeKeeper = activeKeeperTeam.goalkeeper;

        const shirtEl = document.getElementById("ps-taker-shirt");
        shirtEl.style.background = activeTakerTeam.colors.primary;
        shirtEl.style.color = activeTakerTeam.colors.text;
        shirtEl.style.borderColor = activeTakerTeam.colors.secondary;

        document.getElementById("ps-shirt-name").textContent = activeTaker.shirtName;
        document.getElementById("ps-shirt-num").textContent = activeTaker.shirtNumber;
        document.getElementById("ps-taker-flag").innerHTML = Flags.getFlagSvg(activeTakerTeam.code);
        document.getElementById("ps-taker-name").textContent = activeTaker.displayName;
        document.getElementById("ps-taker-ratings").textContent = `PEN ${activeTaker.penaltyRating}`;
        document.getElementById("ps-gk-line").textContent =
            `GK: ${activeKeeper.displayName} (${activeKeeper.gkRating})`;
    }

    function prepareNextTurn() {
        if (!match) return;
        if (match.status === "completed") {
            finishMatch();
            return;
        }

        updateScoreboard();
        updateTakerIntroCard();

        callBannerEl.hidden = true;
        slowmoBadgeEl.hidden = true;
        slowMoTimer = 0;
        netRipple.active = false;
        runupProgress = 0;
        flightProgress = 0;
        pendingResolution = null;

        if (match.currentTurnSide === "player") {
            // Aim defaults to goal center
            aimX = 0;
            aimY = 0.5;
            chargePower = 0;
            isCharging = false;
            phase = "aim";

            shootControlsEl.hidden = false;
            gkControlsEl.hidden = true;
            shootHoldBtn.disabled = false;
            shootHoldBtn.classList.remove("is-charging");

            const profile = Engine.computeTimingProfile(activeTaker.penaltyRating);
            powerPerfectEl.style.left = `${profile.perfectMin * 100}%`;
            powerPerfectEl.style.width = `${profile.perfectWidth * 100}%`;
            powerOverEl.style.left = `${profile.perfectMax * 100}%`;
            powerOverEl.style.width = `${(1 - profile.perfectMax) * 100}%`;
            updatePowerMeterUI(0);
        } else {
            // Human Goalkeeping turn
            phase = "gk_wait";
            gkTimer = GK_DECISION_WINDOW;
            shootControlsEl.hidden = true;
            gkControlsEl.hidden = false;
            gkTimerFillEl.style.width = "100%";
            document.getElementById("ps-gk-timer-label").textContent = `${GK_DECISION_WINDOW.toFixed(1)}s`;
        }
    }

    function updatePowerMeterUI(power) {
        const pct = Math.round(power * 100);
        powerFillEl.style.width = `${pct}%`;
        powerNeedleEl.style.left = `calc(${pct}% - 1.5px)`;
        powerReadoutEl.textContent = `${pct}%`;
    }

    function beginCharge() {
        if (phase !== "aim") return;
        ensureAudio();
        phase = "charging";
        isCharging = true;
        chargePower = 0.04;
        shootHoldBtn.classList.add("is-charging");
    }

    function releaseShot() {
        if (phase !== "charging" || !isCharging) return;
        isCharging = false;
        shootHoldBtn.classList.remove("is-charging");
        shootHoldBtn.disabled = true;

        const kickSeed = Engine.hashSeed(
            match.seed,
            match.currentRound,
            match.currentTurnSide,
            match.playerKicks.length
        );

        // AI Goalkeeper predicts WITHOUT seeing aimX / aimY
        const aiDive = Engine.decideAIGoalkeeperDive({
            goalkeeper: activeKeeper,
            aiDifficulty: match.aiDifficulty,
            seed: Engine.hashSeed(kickSeed, "ai-gk"),
            recentPlayerZones
        });

        const res = Engine.resolvePenaltyKick({
            shooter: activeTaker,
            goalkeeper: activeKeeper,
            aimX,
            aimY,
            power: Math.max(0.06, chargePower),
            gkZone: aiDive.zoneId,
            aiDifficulty: match.aiDifficulty,
            isHumanGK: false,
            seed: kickSeed
        });

        // Record player's chosen zone AFTER shot is resolved (only for next-round pattern history)
        const aimedZone = Engine.getZoneFromCoords(aimX, aimY).id;
        recentPlayerZones.push(aimedZone);

        launchKickAnimation(res);
    }

    function commitHumanGkDive(zoneId) {
        if (phase !== "gk_wait") return;
        ensureAudio();

        const kickSeed = Engine.hashSeed(
            match.seed,
            match.currentRound,
            match.currentTurnSide,
            match.aiKicks.length
        );

        // AI Shooter generates shot WITHOUT seeing human GK's dive zone
        const aiShot = Engine.generateAIShot({
            shooter: activeTaker,
            aiDifficulty: match.aiDifficulty,
            seed: Engine.hashSeed(kickSeed, "ai-shot")
        });

        const res = Engine.resolvePenaltyKick({
            shooter: activeTaker,
            goalkeeper: activeKeeper,
            aimX: aiShot.aimX,
            aimY: aiShot.aimY,
            power: aiShot.power,
            gkZone: zoneId,
            aiDifficulty: match.aiDifficulty,
            isHumanGK: true,
            seed: kickSeed
        });

        launchKickAnimation(res);
    }

    function launchKickAnimation(resolution) {
        pendingResolution = {
            ...resolution,
            shooterId: activeTaker.id,
            shooterName: activeTaker.displayName
        };
        phase = "runup";
        runupProgress = 0;
        flightProgress = 0;
    }

    // Shooting Input Events (Pointer + Keyboard Spacebar)
    shootHoldBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        beginCharge();
    });
    window.addEventListener("pointerup", () => {
        if (phase === "charging") releaseShot();
    });
    window.addEventListener("keydown", (e) => {
        if (e.code === "Space" && screens.match.classList.contains("active")) {
            if (phase === "aim" && !e.repeat) {
                e.preventDefault();
                beginCharge();
            }
        }
    });
    window.addEventListener("keyup", (e) => {
        if (e.code === "Space" && phase === "charging") {
            e.preventDefault();
            releaseShot();
        }
    });

    // Direct Canvas Interaction:
    // - Aiming: click/drag anywhere in goal during shooting turn
    // - Holding on penalty spot area below goal also charges shot
    // - Goalkeeping: click inside goal to choose dive direction and height
    let draggingAim = false;
    function handleCanvasPointer(e, isDown) {
        if (!screens.match.classList.contains("active")) return;
        const rect = canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const g = getGoalRect();
        const { gx, gy } = pixelToGoal(px, py, g);

        const insideGoal = gx >= -1.05 && gx <= 1.05 && gy >= -0.05 && gy <= 1.08;

        if (phase === "aim") {
            if (insideGoal) {
                aimX = Math.max(-0.94, Math.min(0.94, gx));
                aimY = Math.max(0.06, Math.min(0.94, gy));
                if (isDown) draggingAim = true;
            } else if (isDown && py > g.bottom + 12) {
                beginCharge();
            }
        } else if (phase === "gk_wait" && isDown && insideGoal) {
            const z = Engine.getZoneFromCoords(
                Math.max(-0.95, Math.min(0.95, gx)),
                Math.max(0.05, Math.min(0.95, gy))
            );
            commitHumanGkDive(z.id);
        }
    }

    canvas.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        handleCanvasPointer(e, true);
    });
    canvas.addEventListener("pointermove", (e) => {
        if (draggingAim && phase === "aim") {
            handleCanvasPointer(e, false);
        }
    });
    window.addEventListener("pointerup", () => {
        draggingAim = false;
    });

    /* ======================================================================
       8. GAME LOOP & STADIUM CANVAS RENDERER
       ====================================================================== */
    let lastFrameTime = performance.now();

    function updateArena(dt) {
        animTime += dt;
        if (netRipple.active) {
            netRipple.t += dt * 4.5;
            if (netRipple.t > 3.2) netRipple.active = false;
        }

        if (!screens.match.classList.contains("active") || !match) return;

        if (phase === "charging" && isCharging) {
            // Tougher, accelerating sweep so timing the narrow green zone requires precision
            chargePower = Math.min(1.0, chargePower + dt * (1.28 + 0.65 * chargePower));
            updatePowerMeterUI(chargePower);
            if (chargePower >= 1.0) {
                releaseShot();
            }
        } else if (phase === "gk_wait") {
            gkTimer -= dt;
            gkTimerFillEl.style.width = `${Math.max(0, (gkTimer / GK_DECISION_WINDOW) * 100)}%`;
            document.getElementById("ps-gk-timer-label").textContent = `${Math.max(0, gkTimer).toFixed(1)}s`;
            if (gkTimer <= 0) {
                commitHumanGkDive(4); // Default Mid-Center if player didn't dive in time
            }
        } else if (phase === "runup") {
            runupProgress += dt * 2.1;
            if (runupProgress >= 1) {
                runupProgress = 1;
                phase = "flight";
                sfxKick(pendingResolution.power);
                if (pendingResolution.dramaticMoment) {
                    slowMoTimer = 0.65;
                    slowmoBadgeEl.hidden = false;
                }
            }
        } else if (phase === "flight") {
            const slowScale = slowMoTimer > 0 ? 0.34 : 1.0;
            if (slowMoTimer > 0) {
                slowMoTimer -= dt;
                if (slowMoTimer <= 0) slowmoBadgeEl.hidden = true;
            }
            const flightDur = pendingResolution.flightTimeSec || 0.45;
            flightProgress += (dt * slowScale) / flightDur;

            if (flightProgress >= 1) {
                flightProgress = 1;
                slowmoBadgeEl.hidden = true;
                onBallReachedGoal();
            }
        } else if (phase === "post") {
            postTimer -= dt;
            if (postTimer <= 0) {
                Engine.recordKickInMatch(match, pendingResolution);
                profileState.activeMatch = match;
                if (match.status === "completed") {
                    phase = "finished"; // Prevent multi-frame re-entry while async finishMatch runs
                    finishMatch();
                } else {
                    prepareNextTurn();
                }
            }
        }
    }

    function onBallReachedGoal() {
        phase = "post";
        const probeMatch = {
            ...match,
            playerKicks: match.playerKicks.slice(),
            aiKicks: match.aiKicks.slice()
        };
        Engine.recordKickInMatch(probeMatch, pendingResolution);
        postDuration = probeMatch.status === "completed" ? 0.68 : 1.05;
        postTimer = postDuration;
        const r = pendingResolution;

        callBannerEl.classList.remove("is-goal", "is-miss", "is-save");
        if (r.outcome === "goal") {
            sfxGoal();
            netRipple = { active: true, x: r.actualX, y: r.actualY, strength: r.power, t: 0 };
            callBannerEl.classList.add("is-goal");
            callMainEl.textContent = "GOAL!";
            callSubEl.textContent = `${r.shooterName.toUpperCase()} • ${r.shotZone.label.toUpperCase()}`;
        } else if (r.outcome === "saved") {
            sfxSave();
            callBannerEl.classList.add("is-save");
            callMainEl.textContent = "SAVED!";
            callSubEl.textContent = `DENIED BY ${activeKeeper.displayName.toUpperCase()}!`;
        } else {
            if (r.outcomeDetail === "post" || r.outcomeDetail === "crossbar") {
                sfxWoodwork();
                callMainEl.textContent = r.outcomeDetail === "crossbar" ? "CROSSBAR!" : "OFF THE POST!";
            } else {
                callMainEl.textContent = r.outcomeDetail === "over" ? "OVER THE BAR!" : "WIDE!";
            }
            callBannerEl.classList.add("is-miss");
            callSubEl.textContent = r.powerTier === "overpowered" ? "OVERPOWERED STRIKE" : "OFF TARGET";
        }
        // Re-trigger CSS pop animation on each kick outcome
        callBannerEl.hidden = false;
        callBannerEl.style.animation = "none";
        void callBannerEl.offsetWidth;
        callBannerEl.style.animation = "";
    }

    // Pre-computed dense stadium audience layout (deterministic positions & muted realistic tones)
    const AUDIENCE_PALETTE = [
        "#293548", "#3b485e", "#1e3a5f", "#3a3d4a", "#1f2937",
        "#526075", "#144955", "#4c2635", "#354b44", "#444861", "#2b364a"
    ];
    const CROWD_HAIR = ["#0f172a", "#1e293b", "#27272a", "#3f2e21", "#1c1917"];
    const AUDIENCE_ROWS = 6;
    const AUDIENCE_COLS = 74;
    const crowdRng = Engine.createRng("ps-stadium-crowd-v3");
    const CROWD_FANS = Array.from({ length: AUDIENCE_ROWS * AUDIENCE_COLS }, (_, i) => {
        const row = Math.floor(i / AUDIENCE_COLS);
        const col = i % AUDIENCE_COLS;
        const rowShift = (row * 0.37) % 1;
        const jitterX = (crowdRng() - 0.5) * 0.0055;
        const jitterY = (crowdRng() - 0.5) * 0.016;
        return {
            row,
            xNorm: ((col + 0.3 + rowShift) / AUDIENCE_COLS) + jitterX,
            yJitter: jitterY,
            phase: crowdRng() * Math.PI * 2,
            speed: 1.8 + crowdRng() * 1.9,
            cheerMask: crowdRng() < 0.74,
            scarfHolder: crowdRng() < 0.075,
            teamTint: crowdRng() < 0.16,
            cap: crowdRng() < 0.11,
            widthScale: 0.88 + crowdRng() * 0.24,
            baseColor: AUDIENCE_PALETTE[Math.floor(crowdRng() * AUDIENCE_PALETTE.length)],
            hairColor: CROWD_HAIR[Math.floor(crowdRng() * CROWD_HAIR.length)]
        };
    });

    function ensureBackdropCache(g, boardH) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const key = `${canvasW}x${canvasH}x${dpr}`;
        if (backdropCanvas && backdropCacheKey === key) return;

        backdropCanvas = backdropCanvas || document.createElement("canvas");
        backdropCanvas.width = Math.floor(canvasW * dpr);
        backdropCanvas.height = Math.floor(canvasH * dpr);
        const bctx = backdropCanvas.getContext("2d");
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // 1. Night Sky & Stadium Stands Backdrop
        const skyGrad = bctx.createLinearGradient(0, 0, 0, g.bottom);
        skyGrad.addColorStop(0, "#030917");
        skyGrad.addColorStop(1, "#0b1e3d");
        bctx.fillStyle = skyGrad;
        bctx.fillRect(0, 0, canvasW, g.bottom + 10);

        const drawFloodlight = (x) => {
            const rad = bctx.createRadialGradient(x, 12, 2, x, 12, canvasW * 0.28);
            rad.addColorStop(0, "rgba(255,255,235,0.45)");
            rad.addColorStop(0.35, "rgba(186,230,253,0.10)");
            rad.addColorStop(1, "rgba(0,0,0,0)");
            bctx.fillStyle = rad;
            bctx.fillRect(0, 0, canvasW, g.bottom + 60);
        };
        drawFloodlight(canvasW * 0.16);
        drawFloodlight(canvasW * 0.84);

        const standTop = Math.max(8, g.top - canvasH * 0.14);
        const standBottom = g.bottom - boardH;
        const standH = Math.max(36, standBottom - standTop);
        const standGrad = bctx.createLinearGradient(0, standTop, 0, standBottom);
        standGrad.addColorStop(0, "#050d1d");
        standGrad.addColorStop(1, "#0b1a33");
        bctx.fillStyle = standGrad;
        bctx.fillRect(0, standTop, canvasW, standH);

        bctx.fillStyle = "rgba(148, 163, 184, 0.12)";
        bctx.fillRect(0, standTop, canvasW, 2);

        const rowH = standH / AUDIENCE_ROWS;
        for (let r = 0; r < AUDIENCE_ROWS; r++) {
            const ry = standTop + r * rowH;
            bctx.fillStyle = r % 2 === 0 ? "rgba(15, 23, 42, 0.45)" : "rgba(30, 41, 59, 0.28)";
            bctx.fillRect(0, ry, canvasW, rowH);
            bctx.fillStyle = "rgba(255, 255, 255, 0.035)";
            bctx.fillRect(0, ry, canvasW, 1);
        }

        // Stadium perimeter ad-boards
        bctx.fillStyle = "#071326";
        bctx.fillRect(0, g.bottom - boardH, canvasW, boardH);
        bctx.fillStyle = "rgba(16, 185, 129, 0.22)";
        bctx.fillRect(0, g.bottom - boardH, canvasW, 2);
        bctx.fillStyle = "rgba(255,255,255,0.28)";
        bctx.font = "800 8px sans-serif";
        bctx.textAlign = "center";
        for (let bx = canvasW * 0.14; bx < canvasW; bx += canvasW * 0.36) {
            bctx.fillText("PENALTY PULSE", bx, g.bottom - boardH * 0.32);
        }

        // 2. Emerald Pitch with Perspective Stripes & Markings
        const pitchGrad = bctx.createLinearGradient(0, g.bottom, 0, canvasH);
        pitchGrad.addColorStop(0, "#14532d");
        pitchGrad.addColorStop(0.5, "#166534");
        pitchGrad.addColorStop(1, "#15803d");
        bctx.fillStyle = pitchGrad;
        bctx.fillRect(0, g.bottom, canvasW, canvasH - g.bottom);

        bctx.fillStyle = "rgba(255,255,255,0.038)";
        const bandH = (canvasH - g.bottom) / 6;
        for (let b = 0; b < 6; b += 2) {
            bctx.fillRect(0, g.bottom + b * bandH, canvasW, bandH);
        }

        const pitchH = canvasH - g.bottom;
        const sixYardTopW = g.width * 1.24;
        const sixYardBotW = g.width * 1.48;
        const sixYardY = g.bottom + pitchH * 0.32;
        const penBoxTopW = g.width * 1.88;
        const penBoxBotW = Math.min(canvasW * 1.15, g.width * 2.55);
        const penBoxY = Math.min(canvasH - 10, g.bottom + pitchH * 0.86);

        bctx.strokeStyle = "rgba(255,255,255,0.72)";
        bctx.lineWidth = 2;
        bctx.beginPath();
        bctx.moveTo(0, g.bottom);
        bctx.lineTo(canvasW, g.bottom);
        bctx.moveTo(g.centerX - sixYardTopW / 2, g.bottom);
        bctx.lineTo(g.centerX - sixYardBotW / 2, sixYardY);
        bctx.lineTo(g.centerX + sixYardBotW / 2, sixYardY);
        bctx.lineTo(g.centerX + sixYardTopW / 2, g.bottom);
        bctx.moveTo(g.centerX - penBoxTopW / 2, g.bottom);
        bctx.lineTo(g.centerX - penBoxBotW / 2, penBoxY);
        bctx.lineTo(g.centerX + penBoxBotW / 2, penBoxY);
        bctx.lineTo(g.centerX + penBoxTopW / 2, g.bottom);
        bctx.stroke();

        if (penBoxY < canvasH - 4) {
            bctx.beginPath();
            bctx.ellipse(g.centerX, penBoxY, g.width * 0.36, Math.max(8, pitchH * 0.11), 0, 0, Math.PI);
            bctx.stroke();
        }

        bctx.fillStyle = "rgba(0,0,0,0.16)";
        bctx.beginPath();
        bctx.ellipse(g.centerX, g.spotY, 12, 5, 0, 0, Math.PI * 2);
        bctx.fill();
        bctx.fillStyle = "#ffffff";
        bctx.beginPath();
        bctx.ellipse(g.centerX, g.spotY, 5.5, 2.6, 0, 0, Math.PI * 2);
        bctx.fill();

        backdropCacheKey = key;
    }

    function drawAudience(g, boardH) {
        const standTop = Math.max(8, g.top - canvasH * 0.14);
        const standBottom = g.bottom - boardH;
        const standH = Math.max(36, standBottom - standTop);

        const isGoalCheer = phase === "post" && pendingResolution?.outcome === "goal";
        const isSaveCheer = phase === "post" && pendingResolution?.outcome === "saved";
        const isMildCheer = isGoalCheer || isSaveCheer;
        const postFrac = phase === "post" ? Math.min(1, (postDuration - postTimer) / Math.max(0.1, postDuration)) : 0;
        const cheerIntensity = isMildCheer ? Math.sin(postFrac * Math.PI) : 0;

        const teamColor = activeTakerTeam?.colors?.primary || "#38bdf8";
        const keeperColor = activeKeeperTeam?.colors?.primary || "#f59e0b";
        const cheerColor = isSaveCheer ? keeperColor : teamColor;

        // Dense packed crowd rendered back-to-front without per-fan save/restore overhead
        for (let i = 0; i < CROWD_FANS.length; i++) {
            const f = CROWD_FANS[i];
            const rowProgress = (f.row + 0.72) / AUDIENCE_ROWS + f.yJitter;
            const fx = f.xNorm * canvasW;
            const baseY = standTop + rowProgress * standH;
            const scale = 0.58 + (f.row / (AUDIENCE_ROWS - 1)) * 0.42;

            const sway = Math.sin(animTime * f.speed + f.phase) * 0.55;
            const bounce = cheerIntensity > 0 && f.cheerMask
                ? Math.abs(Math.sin(animTime * (7.2 + (f.phase % 2)) + f.phase)) * (isGoalCheer ? 2.8 : 1.9) * cheerIntensity
                : Math.sin(animTime * 2.1 + f.phase) * 0.35;
            const fy = baseY - bounce;

            const depthAlpha = 0.42 + (f.row / (AUDIENCE_ROWS - 1)) * 0.24;
            ctx.globalAlpha = f.teamTint ? depthAlpha + 0.08 : depthAlpha;

            // Torso / Shoulders
            const tw = 6.8 * scale * f.widthScale;
            const th = 5.6 * scale;
            const shirt = f.teamTint ? cheerColor : f.baseColor;
            ctx.fillStyle = shirt;
            ctx.fillRect(fx - tw / 2 + sway * 0.25, fy - th * 0.28, tw, th);

            // Mild raised cheering arms & occasional team scarves on goals/saves
            if (cheerIntensity > 0.16 && f.cheerMask) {
                const armLift = (2.6 + Math.sin(animTime * 9 + f.phase) * 0.9) * scale * cheerIntensity;
                ctx.strokeStyle = shirt;
                ctx.lineWidth = Math.max(1.1, 1.45 * scale);
                ctx.lineCap = "round";
                ctx.beginPath();
                ctx.moveTo(fx - tw * 0.42, fy);
                ctx.lineTo(fx - tw * 0.76, fy - armLift);
                ctx.moveTo(fx + tw * 0.42, fy);
                ctx.lineTo(fx + tw * 0.76, fy - armLift);
                ctx.stroke();

                if (f.scarfHolder) {
                    ctx.globalAlpha = 0.38;
                    ctx.strokeStyle = cheerColor;
                    ctx.lineWidth = 1.8 * scale;
                    ctx.beginPath();
                    ctx.moveTo(fx - tw * 0.75, fy - armLift);
                    ctx.lineTo(fx + tw * 0.75, fy - armLift + Math.sin(animTime * 8 + f.phase) * 1.2);
                    ctx.stroke();
                    ctx.globalAlpha = depthAlpha + 0.08;
                }
            }

            // Head & hair/cap silhouette
            const headR = 1.95 * scale;
            const hx = fx + sway * 0.35;
            const hy = fy - th * 0.54;
            ctx.fillStyle = "#cbd5e1";
            ctx.beginPath();
            ctx.arc(hx, hy, headR, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = f.cap ? cheerColor : f.hairColor;
            ctx.beginPath();
            ctx.arc(hx, hy - headR * 0.22, headR * 1.02, Math.PI, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Cached atmospheric depth vignette over crowd
        if (!cachedMistGrad) {
            cachedMistGrad = ctx.createLinearGradient(0, standTop, 0, standBottom);
            cachedMistGrad.addColorStop(0, "rgba(4, 10, 22, 0.44)");
            cachedMistGrad.addColorStop(0.55, "rgba(6, 19, 38, 0.18)");
            cachedMistGrad.addColorStop(1, "rgba(6, 19, 38, 0.08)");
        }
        ctx.fillStyle = cachedMistGrad;
        ctx.fillRect(0, standTop, canvasW, standH);
    }

    function drawArena() {
        if (!screens.match.classList.contains("active")) return;
        const g = getGoalRect();
        const boardH = Math.max(12, Math.min(18, canvasH * 0.04));

        ensureBackdropCache(g, boardH);
        ctx.clearRect(0, 0, canvasW, canvasH);
        ctx.drawImage(backdropCanvas, 0, 0, canvasW, canvasH);

        // Mild cheering stadium audience in tiered stands behind goal
        drawAudience(g, boardH);

        // 3. Realistic 3D Goal Net (dense mesh + side depth + back frame)
        const netInsetX = g.width * 0.045;
        const netInsetY = g.height * 0.11;
        const backLeft = g.left + netInsetX;
        const backRight = g.right - netInsetX;
        const backTop = g.top + netInsetY;
        const backBottom = g.bottom - 2;

        // Subtle interior net shadow
        ctx.fillStyle = "rgba(2, 6, 23, 0.38)";
        ctx.beginPath();
        ctx.moveTo(g.left, g.bottom);
        ctx.lineTo(g.left, g.top);
        ctx.lineTo(g.right, g.top);
        ctx.lineTo(g.right, g.bottom);
        ctx.closePath();
        ctx.fill();

        // Back stanchion support frame
        ctx.strokeStyle = "rgba(226, 232, 240, 0.32)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(g.left, g.top);
        ctx.lineTo(backLeft, backTop);
        ctx.lineTo(backRight, backTop);
        ctx.lineTo(g.right, g.top);
        ctx.moveTo(backLeft, backTop);
        ctx.lineTo(backLeft, backBottom);
        ctx.lineTo(backRight, backBottom);
        ctx.lineTo(backRight, backTop);
        ctx.moveTo(g.left, g.bottom);
        ctx.lineTo(backLeft, backBottom);
        ctx.moveTo(g.right, g.bottom);
        ctx.lineTo(backRight, backBottom);
        ctx.stroke();

        // Fine square net mesh everywhere (back, top roof, left side, right side)
        // Denser fine mesh on desktop, clean mesh on mobile
        const isDesktopMesh = canvasW >= 760;
        const cols = isDesktopMesh ? 42 : 24;
        const rows = isDesktopMesh ? 16 : 10;
        const sideDepthCols = isDesktopMesh ? 6 : 4;
        const roofDepthRows = isDesktopMesh ? 5 : 3;

        ctx.strokeStyle = "rgba(255,255,255,0.22)";
        ctx.lineWidth = 0.85;

        // 1) Back net vertical & horizontal squares
        for (let c = 1; c < cols; c++) {
            const topX = backLeft + ((backRight - backLeft) * c) / cols;
            ctx.beginPath();
            ctx.moveTo(topX, backTop);
            let wave = 0;
            if (netRipple.active) {
                const dist = Math.abs((c / cols) * 2 - 1 - netRipple.x);
                wave = Math.sin(netRipple.t * 4) * Math.max(0, 1 - dist * 1.5) * 11 * netRipple.strength;
            }
            ctx.quadraticCurveTo(topX + wave * 0.45, (backTop + backBottom) * 0.5, topX, backBottom);
            ctx.stroke();
        }
        for (let r = 1; r < rows; r++) {
            const ny = backTop + ((backBottom - backTop) * r) / rows;
            ctx.beginPath();
            ctx.moveTo(backLeft, ny);
            ctx.lineTo(backRight, ny);
            ctx.stroke();
        }

        // 2) Top roof net squares (crossbar -> backTop)
        for (let c = 1; c < cols; c++) {
            const frontX = g.left + (g.width * c) / cols;
            const backX = backLeft + ((backRight - backLeft) * c) / cols;
            ctx.beginPath();
            ctx.moveTo(frontX, g.top);
            ctx.lineTo(backX, backTop);
            ctx.stroke();
        }
        for (let rr = 1; rr < roofDepthRows; rr++) {
            const t = rr / roofDepthRows;
            const ry = g.top + (backTop - g.top) * t;
            const rLeft = g.left + (backLeft - g.left) * t;
            const rRight = g.right + (backRight - g.right) * t;
            ctx.beginPath();
            ctx.moveTo(rLeft, ry);
            ctx.lineTo(rRight, ry);
            ctx.stroke();
        }

        // 3) Left & right side net squares (front posts -> back stanchions)
        for (let s = 1; s < sideDepthCols; s++) {
            const t = s / sideDepthCols;
            const lx = g.left + (backLeft - g.left) * t;
            const rx = g.right + (backRight - g.right) * t;
            const sy = g.top + (backTop - g.top) * t;
            const ey = g.bottom + (backBottom - g.bottom) * t;
            ctx.beginPath();
            ctx.moveTo(lx, sy);
            ctx.lineTo(lx, ey);
            ctx.moveTo(rx, sy);
            ctx.lineTo(rx, ey);
            ctx.stroke();
        }
        for (let r = 1; r < rows; r++) {
            const frac = r / rows;
            const frontY = g.top + g.height * frac;
            const backY = backTop + (backBottom - backTop) * frac;
            ctx.beginPath();
            ctx.moveTo(g.left, frontY);
            ctx.lineTo(backLeft, backY);
            ctx.moveTo(g.right, frontY);
            ctx.lineTo(backRight, backY);
            ctx.stroke();
        }

        // 5. Visible Aim Marker (during shooting turn)
        if ((phase === "aim" || phase === "charging") && match.currentTurnSide === "player") {
            const ap = goalToPixel(aimX, aimY, g);
            const pulse = 1 + Math.sin(animTime * 6) * 0.12;
            ctx.save();
            ctx.strokeStyle = "#34d399";
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(ap.x, ap.y, 13 * pulse, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(ap.x - 18, ap.y);
            ctx.lineTo(ap.x + 18, ap.y);
            ctx.moveTo(ap.x, ap.y - 18);
            ctx.lineTo(ap.x, ap.y + 18);
            ctx.stroke();
            ctx.fillStyle = "rgba(16,185,129,0.32)";
            ctx.beginPath();
            ctx.arc(ap.x, ap.y, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // 6. Goalposts & Crossbar (realistic metallic highlight + shadow)
        ctx.strokeStyle = "rgba(0,0,0,0.35)";
        ctx.lineWidth = 8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(g.left + 2, g.bottom + 1);
        ctx.lineTo(g.left + 2, g.top + 2);
        ctx.lineTo(g.right + 2, g.top + 2);
        ctx.lineTo(g.right + 2, g.bottom + 1);
        ctx.stroke();

        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(g.left, g.bottom);
        ctx.lineTo(g.left, g.top);
        ctx.lineTo(g.right, g.top);
        ctx.lineTo(g.right, g.bottom);
        ctx.stroke();

        // 7. Goalkeeper Sprite
        drawGoalkeeper(g);

        // 8. Ball (before/during/after flight)
        drawBall(g);

        // 9. Penalty Taker with Country Kit + Shirt Name & Number
        drawTaker(g);
    }

    function drawGoalkeeper(g) {
        const base = goalToPixel(0, 0.25, g);
        const readyBob = Math.sin(animTime * 5.2) * 1.8;
        const readySway = Math.sin(animTime * 2.6) * 2.2;
        let gkX = base.x + readySway;
        let gkY = base.y + readyBob;
        let tilt = 0;
        let diveEase = 0;
        let diveDir = 0;

        if ((phase === "flight" || phase === "post") && pendingResolution) {
            const t = phase === "post" ? 1 : Math.min(1, flightProgress * 1.18);
            diveEase = 1 - Math.pow(1 - t, 2);
            const target = goalToPixel(pendingResolution.diveX, pendingResolution.diveY, g);
            gkX = base.x + (target.x - base.x) * diveEase;
            gkY = base.y + (target.y - base.y) * diveEase;
            diveDir = Math.sign(pendingResolution.diveX);
            tilt = diveDir * diveEase * 1.08;
        }

        const scale = Math.max(0.76, g.height / 158);
        const isBlueKit = activeKeeperTeam?.code === "BR";
        const gkMain = isBlueKit ? "#0284c7" : "#f59e0b";
        const gkShade = isBlueKit ? "#0369a1" : "#d97706";
        const gkTrim = isBlueKit ? "#bae6fd" : "#fef3c7";
        const skinTone = "#e7b98f";

        // Ground shadow projected on the goal line turf
        const airLift = Math.max(0, base.y - gkY);
        const shadowW = (19 + diveEase * 10) * scale;
        ctx.save();
        ctx.fillStyle = "rgba(0,0,0,0.32)";
        ctx.beginPath();
        ctx.ellipse(gkX, g.bottom + 2, shadowW, Math.max(2.5, 4.8 * scale - airLift * 0.03), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(gkX, gkY);
        ctx.rotate(tilt);
        ctx.scale(scale, scale);

        // Athletic legs, knees & socks
        const crouch = (1 - diveEase) * 2.5;
        const kneeSpread = 8 + crouch * 0.6;
        const lFootX = diveEase > 0.1 ? -7 : -10;
        const rFootX = diveEase > 0.1 ? 7 : 10;
        const footY = 30 - crouch * 0.8;

        // Thighs (shorts & skin)
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 6.2;
        ctx.beginPath();
        ctx.moveTo(-5, 11);
        ctx.lineTo(-kneeSpread, 20);
        ctx.moveTo(5, 11);
        ctx.lineTo(kneeSpread, 20);
        ctx.stroke();

        // Knees & calves (socks)
        ctx.strokeStyle = gkShade;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-kneeSpread, 20);
        ctx.lineTo(lFootX, footY);
        ctx.moveTo(kneeSpread, 20);
        ctx.lineTo(rFootX, footY);
        ctx.stroke();

        // Sock top bands
        ctx.strokeStyle = gkTrim;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-kneeSpread - 2, 21.5);
        ctx.lineTo(-kneeSpread + 2.5, 21.5);
        ctx.moveTo(kneeSpread - 2.5, 21.5);
        ctx.lineTo(kneeSpread + 2, 21.5);
        ctx.stroke();

        // Football cleats/boots
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.ellipse(lFootX - 1.5, footY + 1.5, 5, 2.7, -0.15, 0, Math.PI * 2);
        ctx.ellipse(rFootX + 1.5, footY + 1.5, 5, 2.7, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = gkTrim;
        ctx.fillRect(lFootX - 3, footY + 0.5, 3, 1.4);
        ctx.fillRect(rFootX, footY + 0.5, 3, 1.4);

        // Shorts
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.roundRect(-11, 6, 22, 10, 3);
        ctx.fill();
        ctx.strokeStyle = gkTrim;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-10.5, 7);
        ctx.lineTo(-10.5, 15);
        ctx.moveTo(10.5, 7);
        ctx.lineTo(10.5, 15);
        ctx.stroke();

        // Sculpted GK Torso Jersey
        ctx.fillStyle = gkMain;
        ctx.beginPath();
        ctx.moveTo(-12.5, -13);
        ctx.quadraticCurveTo(0, -16, 12.5, -13);
        ctx.lineTo(10.5, 8);
        ctx.lineTo(-10.5, 8);
        ctx.closePath();
        ctx.fill();

        // Jersey side shading & V-collar
        ctx.fillStyle = gkShade;
        ctx.fillRect(-11.2, -11, 3.2, 18);
        ctx.fillRect(8, -11, 3.2, 18);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-4.5, -14.2);
        ctx.lineTo(0, -9.5);
        ctx.lineTo(4.5, -14.2);
        ctx.stroke();

        // Subtle GK crest & chest band
        ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
        ctx.beginPath();
        ctx.arc(5.5, -6, 2.2, 0, Math.PI * 2);
        ctx.fill();

        // Long-sleeve Arms & Detailed Padded Gloves
        const armExtend = diveEase * 7;
        const lHandX = -22 - (diveDir < 0 ? armExtend : armExtend * 0.3);
        const lHandY = -12 - (diveEase > 0.1 ? 10 : Math.sin(animTime * 4) * 1.5);
        const rHandX = 22 + (diveDir > 0 ? armExtend : armExtend * 0.3);
        const rHandY = -12 - (diveEase > 0.1 ? 10 : Math.cos(animTime * 4) * 1.5);

        ctx.strokeStyle = gkMain;
        ctx.lineWidth = 4.8;
        ctx.beginPath();
        ctx.moveTo(-11.5, -10.5);
        ctx.quadraticCurveTo(-17, -7, lHandX, lHandY);
        ctx.moveTo(11.5, -10.5);
        ctx.quadraticCurveTo(17, -7, rHandX, rHandY);
        ctx.stroke();

        // Wrist straps + Authentic Multi-Finger Goalkeeper Gloves
        const drawGlove = (hx, hy, dir) => {
            ctx.save();
            ctx.translate(hx, hy);
            ctx.rotate(dir * 0.24);

            // Inner thumb angled toward center
            ctx.fillStyle = "#f1f5f9";
            ctx.strokeStyle = "#1e293b";
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.roundRect(dir < 0 ? 2.6 : -6.2, -5.2, 3.6, 2.2, 1.1);
            ctx.fill();
            ctx.stroke();

            // 4 separate padded fingers (index, middle, ring, pinky scaled naturally)
            const fingerSpecs = [
                { x: -3.9, w: 1.75, h: 3.7, tip: 1.2 },
                { x: -1.95, w: 1.85, h: 4.4, tip: 1.3 },
                { x: 0.1, w: 1.85, h: 4.2, tip: 1.3 },
                { x: 2.15, w: 1.75, h: 3.3, tip: 1.1 }
            ];
            if (dir < 0) fingerSpecs.reverse();
            for (let f = 0; f < fingerSpecs.length; f++) {
                const fn = fingerSpecs[f];
                const fx = fn.x;
                const fy = -5.2 - fn.h;
                ctx.fillStyle = "#ffffff";
                ctx.beginPath();
                ctx.roundRect(fx, fy, fn.w, fn.h + 1.2, 0.9);
                ctx.fill();
                ctx.stroke();

                // Latex grip fingertip accent
                ctx.fillStyle = gkMain;
                ctx.beginPath();
                ctx.roundRect(fx + 0.2, fy + 0.2, fn.w - 0.4, fn.tip, 0.5);
                ctx.fill();
            }

            // Broad structured palm base
            ctx.fillStyle = "#f8fafc";
            ctx.beginPath();
            ctx.roundRect(-4.3, -5.8, 8.6, 5.2, 1.6);
            ctx.fill();
            ctx.stroke();

            // Subtle palm pad seam & heel grip
            ctx.fillStyle = "rgba(148, 163, 184, 0.28)";
            ctx.beginPath();
            ctx.roundRect(-2.8, -4.4, 5.6, 2.6, 0.9);
            ctx.fill();

            // Athletic wrist cuff & strap
            ctx.fillStyle = "#0f172a";
            ctx.beginPath();
            ctx.roundRect(-3.5, -1.2, 7.0, 3.0, 1.0);
            ctx.fill();
            ctx.fillStyle = gkMain;
            ctx.fillRect(-2.6, -0.3, 5.2, 1.2);

            ctx.restore();
        };
        drawGlove(lHandX, lHandY, -1);
        drawGlove(rHandX, rHandY, 1);

        // Neck, Ears & Smoothly Shaded Face + Styled Athletic Hair
        const neckGrad = ctx.createLinearGradient(0, -18, 0, -13);
        neckGrad.addColorStop(0, "#cf9b70");
        neckGrad.addColorStop(1, skinTone);
        ctx.fillStyle = neckGrad;
        ctx.fillRect(-2.5, -18, 5, 5);

        // Ears
        ctx.fillStyle = "#dca97d";
        ctx.beginPath();
        ctx.ellipse(-7.7, -23.1, 1.35, 2.1, 0, 0, Math.PI * 2);
        ctx.ellipse(7.7, -23.1, 1.35, 2.1, 0, 0, Math.PI * 2);
        ctx.fill();

        // Smooth radial facial skin shading (no harsh 2-tone split)
        const faceGrad = ctx.createRadialGradient(-1.4, -25.0, 1.2, 0, -23.5, 8.2);
        faceGrad.addColorStop(0, "#f4cba5");
        faceGrad.addColorStop(0.62, skinTone);
        faceGrad.addColorStop(1, "#cb9569");
        ctx.fillStyle = faceGrad;
        ctx.beginPath();
        ctx.ellipse(0, -23.5, 7.4, 7.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Natural swept athletic hairstyle with sideburns & textured fringe
        ctx.fillStyle = "#241d19";
        ctx.beginPath();
        ctx.moveTo(-7.5, -24.2);
        ctx.quadraticCurveTo(-8.1, -28.6, -5.2, -30.7);
        ctx.quadraticCurveTo(-1.2, -33.0, 3.6, -31.6);
        ctx.quadraticCurveTo(7.9, -30.2, 7.5, -24.2);
        // Tapered temples & swept forehead fringe
        ctx.lineTo(6.7, -23.6);
        ctx.quadraticCurveTo(6.2, -26.8, 3.5, -27.4);
        ctx.quadraticCurveTo(0.4, -26.4, -2.4, -27.9);
        ctx.quadraticCurveTo(-5.6, -27.4, -6.7, -23.6);
        ctx.closePath();
        ctx.fill();

        // Soft top hair highlight for depth
        ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-3.8, -29.8);
        ctx.quadraticCurveTo(0.2, -31.2, 4.2, -29.4);
        ctx.stroke();

        // Determined eyebrows
        ctx.strokeStyle = "#241d19";
        ctx.lineWidth = 1.05;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-4.4, -25.1);
        ctx.lineTo(-1.6, -24.7);
        ctx.moveTo(4.4, -25.1);
        ctx.lineTo(1.6, -24.7);
        ctx.stroke();

        // Realistic eyes (sclera + dark iris)
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(-2.7, -23.6, 1.35, 0.85, 0, 0, Math.PI * 2);
        ctx.ellipse(2.7, -23.6, 1.35, 0.85, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(-2.65, -23.6, 0.72, 0, Math.PI * 2);
        ctx.arc(2.65, -23.6, 0.72, 0, Math.PI * 2);
        ctx.fill();

        // Subtle nose shadow & focused mouth line
        ctx.strokeStyle = "rgba(138, 84, 52, 0.55)";
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(0, -23.6);
        ctx.lineTo(-0.3, -21.7);
        ctx.lineTo(0.5, -21.5);
        ctx.stroke();

        ctx.strokeStyle = "rgba(124, 62, 45, 0.7)";
        ctx.lineWidth = 0.95;
        ctx.beginPath();
        ctx.moveTo(-1.6, -19.6);
        ctx.quadraticCurveTo(0, -19.3, 1.6, -19.6);
        ctx.stroke();

        ctx.restore();
    }

    // 12 icosahedral pentagon directions on a unit sphere for authentic 3D-projected football panels
    const BALL_PHI = (1 + Math.sqrt(5)) / 2;
    const BALL_PENTAGONS = (() => {
        const raw = [
            [0, 1, BALL_PHI], [0, -1, BALL_PHI], [0, 1, -BALL_PHI], [0, -1, -BALL_PHI],
            [1, BALL_PHI, 0], [-1, BALL_PHI, 0], [1, -BALL_PHI, 0], [-1, -BALL_PHI, 0],
            [BALL_PHI, 0, 1], [-BALL_PHI, 0, 1], [BALL_PHI, 0, -1], [-BALL_PHI, 0, -1]
        ];
        return raw.map(([x, y, z]) => {
            const len = Math.hypot(x, y, z);
            return [x / len, y / len, z / len];
        });
    })();

    function rotateSpherePoint(pt, rx, ry, rz) {
        let [x, y, z] = pt;
        // Rotate around X (topspin / tumble)
        const cx = Math.cos(rx), sx = Math.sin(rx);
        const y1 = y * cx - z * sx;
        const z1 = y * sx + z * cx;
        y = y1;
        z = z1;
        // Rotate around Y (sidespin / curl)
        const cy = Math.cos(ry), sy = Math.sin(ry);
        const x2 = x * cy + z * sy;
        const z2 = -x * sy + z * cy;
        x = x2;
        z = z2;
        // Rotate around Z (roll)
        const cz = Math.cos(rz), sz = Math.sin(rz);
        return [x * cz - y * sz, x * sz + y * cz, z];
    }

    function drawFootballSphere(bx, by, radius, rx, ry, rz) {
        ctx.save();
        ctx.translate(bx, by);

        // Clip all panels strictly inside spherical boundary
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.clip();

        // 3D lit leather base gradient
        const baseGrad = ctx.createRadialGradient(
            -radius * 0.34,
            -radius * 0.36,
            radius * 0.12,
            0,
            0,
            radius * 1.05
        );
        baseGrad.addColorStop(0, "#ffffff");
        baseGrad.addColorStop(0.55, "#e2e8f0");
        baseGrad.addColorStop(0.86, "#94a3b8");
        baseGrad.addColorStop(1, "#475569");
        ctx.fillStyle = baseGrad;
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);

        // Project 12 pentagon centers & seam network
        const projected = BALL_PENTAGONS.map((pt) => rotateSpherePoint(pt, rx, ry, rz));

        // Draw subtle hexagon seam lines connecting adjacent front-facing pentagons
        ctx.strokeStyle = "rgba(30, 41, 59, 0.36)";
        ctx.lineWidth = Math.max(0.75, radius * 0.085);
        for (let i = 0; i < projected.length; i++) {
            const a = projected[i];
            if (a[2] < -0.25) continue;
            for (let j = i + 1; j < projected.length; j++) {
                const b = projected[j];
                if (b[2] < -0.25) continue;
                const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
                if (d < 1.15) {
                    ctx.beginPath();
                    ctx.moveTo(a[0] * radius * 0.94, a[1] * radius * 0.94);
                    ctx.lineTo(b[0] * radius * 0.94, b[1] * radius * 0.94);
                    ctx.stroke();
                }
            }
        }

        // Draw dark pentagon patches foreshortened by sphere curvature
        for (let i = 0; i < projected.length; i++) {
            const [px, py, pz] = projected[i];
            if (pz <= -0.15) continue;

            const patchR = radius * 0.33 * Math.max(0.25, Math.sqrt(Math.max(0, 1 - (px * px + py * py) * 0.45)));
            const ang = Math.atan2(py, px);
            const squash = Math.max(0.28, pz);

            ctx.save();
            ctx.translate(px * radius * 0.92, py * radius * 0.92);
            ctx.rotate(ang);
            ctx.scale(squash, 1);

            ctx.beginPath();
            for (let v = 0; v < 5; v++) {
                const va = (v * Math.PI * 2) / 5 + rz * 0.35;
                const vx = Math.cos(va) * patchR;
                const vy = Math.sin(va) * patchR;
                if (v === 0) ctx.moveTo(vx, vy);
                else ctx.lineTo(vx, vy);
            }
            ctx.closePath();

            const patchAlpha = Math.min(1, (pz + 0.15) * 1.15);
            ctx.fillStyle = `rgba(15, 23, 42, ${(0.92 * patchAlpha).toFixed(2)})`;
            ctx.fill();
            ctx.strokeStyle = `rgba(255, 255, 255, ${(0.22 * patchAlpha).toFixed(2)})`;
            ctx.lineWidth = Math.max(0.6, radius * 0.05);
            ctx.stroke();
            ctx.restore();
        }

        // Glossy top-left specular highlight
        const specGrad = ctx.createRadialGradient(
            -radius * 0.36,
            -radius * 0.38,
            radius * 0.04,
            -radius * 0.3,
            -radius * 0.32,
            radius * 0.55
        );
        specGrad.addColorStop(0, "rgba(255, 255, 255, 0.52)");
        specGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = specGrad;
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);

        ctx.restore();

        // Crisp rim stroke
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx, by, radius, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(15, 23, 42, 0.72)";
        ctx.lineWidth = Math.max(1, radius * 0.11);
        ctx.stroke();
        ctx.restore();
    }

    function drawBall(g) {
        let bx = g.centerX;
        let by = g.spotY;
        const baseRadius = Math.max(7.2, canvasW * 0.0135);
        let radius = baseRadius;
        let shadowY = g.spotY + 3.5;
        let shadowScale = 1;
        let spinRx = 0.35;
        let spinRy = 0.25;
        let spinRz = 0.15;

        if ((phase === "flight" || phase === "post") && pendingResolution) {
            const target = goalToPixel(pendingResolution.actualX, pendingResolution.actualY, g);
            const curveSign = Math.sign(pendingResolution.actualX) || 1;
            const shotPower = pendingResolution.power || 0.7;
            const spinRate = 10 + shotPower * 16;

            if (phase === "flight") {
                const t = flightProgress;
                const arc = Math.sin(t * Math.PI) * (g.height * 0.22);
                const curl = Math.sin(t * Math.PI) * (pendingResolution.actualX * g.width * 0.045);
                bx = g.centerX + (target.x - g.centerX) * t - curl;
                by = g.spotY + (target.y - g.spotY) * t - arc;
                shadowY = g.spotY + (g.bottom - g.spotY) * t;
                shadowScale = Math.max(0.55, 1 - t * 0.35);
                radius = baseRadius * (1 - t * 0.34);

                spinRx = 0.35 - t * spinRate * 1.15;
                spinRy = 0.25 + t * curveSign * spinRate * 0.95;
                spinRz = 0.15 + t * curveSign * spinRate * 0.55;

                // Crisp motion-spin trail during shot flight
                const trailSteps = 4;
                for (let s = trailSteps; s >= 1; s--) {
                    const tt = Math.max(0, t - s * 0.032);
                    const tArc = Math.sin(tt * Math.PI) * (g.height * 0.22);
                    const tCurl = Math.sin(tt * Math.PI) * (pendingResolution.actualX * g.width * 0.045);
                    const tx = g.centerX + (target.x - g.centerX) * tt - tCurl;
                    const ty = g.spotY + (target.y - g.spotY) * tt - tArc;
                    const tr = baseRadius * (1 - tt * 0.34) * (1 - s * 0.11);
                    ctx.save();
                    ctx.fillStyle = `rgba(226, 232, 240, ${(0.14 - s * 0.025).toFixed(3)})`;
                    ctx.beginPath();
                    ctx.arc(tx, ty, Math.max(1.5, tr), 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                }
            } else {
                // Smooth post-impact physics (no teleport/freeze)
                const postT = Math.min(1, (postDuration - postTimer) / Math.max(0.1, postDuration));
                const easeOut = 1 - Math.pow(1 - postT, 2);
                radius = baseRadius * 0.66;
                shadowY = g.bottom + 2;
                shadowScale = 0.72;

                if (pendingResolution.outcome === "saved") {
                    const deflectDir = Math.sign(pendingResolution.diveX || pendingResolution.actualX || 1);
                    bx = target.x + deflectDir * 36 * easeOut;
                    const bounce = Math.abs(Math.sin(postT * Math.PI * 1.4)) * 12 * (1 - postT);
                    by = target.y + (g.bottom - target.y + 8) * easeOut - bounce;
                    spinRx = 0.35 - spinRate * (1.15 + postT * 0.55);
                    spinRy = 0.25 + curveSign * spinRate * (0.95 - postT * 0.3);
                    spinRz = 0.15 + deflectDir * postT * 4.5;
                } else if (pendingResolution.woodwork) {
                    const bounceDir = pendingResolution.outcomeDetail === "crossbar" ? 0.35 : -Math.sign(pendingResolution.actualX || 1);
                    bx = target.x + bounceDir * 44 * easeOut;
                    by = target.y + 38 * easeOut - Math.sin(postT * Math.PI) * 14;
                    spinRx = 0.35 - spinRate * (1.15 + postT * 0.9);
                    spinRy = 0.25 + bounceDir * postT * 6;
                    spinRz = 0.15 + bounceDir * postT * 5;
                } else if (pendingResolution.outcome === "miss") {
                    bx = target.x + Math.sign(pendingResolution.actualX || 0) * 18 * easeOut;
                    by = target.y + Math.max(8, (g.bottom - target.y) * 0.45) * easeOut;
                    spinRx = 0.35 - spinRate * (1.15 + postT * 0.45);
                    spinRy = 0.25 + curveSign * spinRate * (0.95 + postT * 0.3);
                    spinRz = 0.15 + curveSign * spinRate * 0.6;
                } else {
                    // Goal: settle softly down inside net
                    bx = target.x + pendingResolution.actualX * 4 * easeOut;
                    by = target.y + Math.max(0, (g.bottom - 5 - target.y) * 0.45) * easeOut;
                    spinRx = 0.35 - spinRate * (1.15 + postT * 0.22);
                    spinRy = 0.25 + curveSign * spinRate * (0.95 + postT * 0.18);
                    spinRz = 0.15 + curveSign * spinRate * 0.55;
                }
            }
        }

        // Pitch shadow under ball
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.beginPath();
        ctx.ellipse(bx, shadowY, radius * 1.15 * shadowScale, radius * 0.42 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();

        drawFootballSphere(bx, by, radius, spinRx, spinRy, spinRz);
    }

    function drawTaker(g) {
        if (!activeTaker || !activeTakerTeam) return;
        const isLefty = activeTaker.preferredFoot === "L";
        const footSign = isLefty ? -1 : 1; // +1 right-footed approaches from left
        const startX = g.centerX - footSign * 28;
        const startY = Math.min(canvasH - 6, g.spotY + 46);
        const kickX = g.centerX - footSign * 12;
        const kickY = g.spotY + 12;

        let t = 0;
        if (phase === "runup") t = runupProgress;
        else if (phase === "flight" || phase === "post") t = 1;

        const px = startX + (kickX - startX) * t;
        const py = startY + (kickY - startY) * t;
        const scale = Math.max(0.86, Math.min(1.26, canvasH / 415));
        const leanAngle = phase === "runup"
            ? footSign * 0.06
            : (phase === "flight" || phase === "post")
                ? -footSign * 0.12
                : 0;

        const primary = activeTakerTeam.colors.primary;
        const secondary = activeTakerTeam.colors.secondary;
        const shortsColor = activeTakerTeam.colors.shorts;
        const socksColor = activeTakerTeam.colors.socks || primary;
        const skinTone = "#e7b98f";

        ctx.save();
        ctx.translate(px, py);
        ctx.scale(scale, scale);

        // Ground shadow beneath shooter
        ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
        ctx.beginPath();
        ctx.ellipse(0, 32.5, 14, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(leanAngle);

        // Dynamic leg stride during runup + kicking follow-through on strike
        const stride = phase === "runup" ? Math.sin(runupProgress * 18) * 6 : 0;
        const followKick = (phase === "flight" || phase === "post")
            ? Math.min(1, phase === "post" ? 1 : flightProgress * 3.5) * 9
            : 0;

        const leftStrideY = isLefty ? (-followKick + stride) : -stride;
        const rightStrideY = !isLefty ? (-followKick - stride) : stride;

        // Exposed thighs/knees + Football Socks + Cleats
        const drawLeg = (hipX, kneeX, footX, yShift, isKickFoot) => {
            const kneeY = 20 + yShift * 0.45;
            const ankleY = 30 + yShift * 0.85;

            // Upper leg (skin)
            ctx.strokeStyle = skinTone;
            ctx.lineWidth = 5.4;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(hipX, 15);
            ctx.lineTo(kneeX, kneeY);
            ctx.stroke();

            // Lower leg (football sock)
            ctx.strokeStyle = socksColor;
            ctx.lineWidth = 5.2;
            ctx.beginPath();
            ctx.moveTo(kneeX, kneeY);
            ctx.lineTo(footX, ankleY);
            ctx.stroke();

            // Sock cuff stripe
            ctx.strokeStyle = secondary;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(kneeX - 2.3, kneeY + 1.2);
            ctx.lineTo(kneeX + 2.3, kneeY + 1.2);
            ctx.stroke();

            // Cleat/Boot
            ctx.fillStyle = isKickFoot ? "#0f172a" : "#1e293b";
            ctx.beginPath();
            ctx.ellipse(footX + (isKickFoot ? footSign * 1.2 : 0), ankleY + 1.6, 4.4, 2.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = secondary;
            ctx.fillRect(footX - 1.5, ankleY + 0.6, 3, 1.3);
        };

        drawLeg(-5.2, -5.8, -6.2, leftStrideY, isLefty);
        drawLeg(5.2, 5.8, 6.2, rightStrideY, !isLefty);

        // Tailored Shorts with side trim
        ctx.fillStyle = shortsColor;
        ctx.beginPath();
        ctx.roundRect(-11.5, 6, 23, 12, 3);
        ctx.fill();
        ctx.strokeStyle = secondary;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-11, 7);
        ctx.lineTo(-11, 17);
        ctx.moveTo(11, 7);
        ctx.lineTo(11, 17);
        ctx.stroke();

        // Arms & hands (swing during run-up, counter-balance during strike)
        const armSwing = phase === "runup" ? Math.sin(runupProgress * 18) * 5 : 0;
        const lArmLift = (phase === "flight" || phase === "post") && !isLefty ? -7 : armSwing;
        const rArmLift = (phase === "flight" || phase === "post") && isLefty ? -7 : -armSwing;

        const drawArm = (sx, ex, ey) => {
            // Bare forearm
            ctx.strokeStyle = skinTone;
            ctx.lineWidth = 4.2;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(sx, -11);
            ctx.lineTo(ex, ey);
            ctx.stroke();
            // Hand
            ctx.fillStyle = skinTone;
            ctx.beginPath();
            ctx.arc(ex, ey, 2.3, 0, Math.PI * 2);
            ctx.fill();
        };
        drawArm(-17, -21, -2 + lArmLift);
        drawArm(17, 21, -2 - rArmLift);

        // Jersey Sleeves
        ctx.fillStyle = primary;
        ctx.strokeStyle = secondary;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(-21, -21, 7, 12, 3);
        ctx.roundRect(14, -21, 7, 12, 3);
        ctx.fill();
        ctx.stroke();

        // Tapered Athletic Jersey Back
        ctx.beginPath();
        ctx.moveTo(-15.5, -21.5);
        ctx.quadraticCurveTo(0, -24, 15.5, -21.5);
        ctx.lineTo(13, 7.5);
        ctx.lineTo(-13, 7.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Subtle collar & shoulder shading
        ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
        ctx.fillRect(-13.5, -18, 2.8, 24);
        ctx.fillRect(10.7, -18, 2.8, 24);
        ctx.strokeStyle = secondary;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, -22.5, 5, 0.1, Math.PI - 0.1);
        ctx.stroke();

        // Shirt Name & Number
        ctx.fillStyle = activeTakerTeam.colors.text;
        ctx.textAlign = "center";
        ctx.font = "900 4.8px sans-serif";
        ctx.fillText(activeTaker.shirtName, 0, -12, 26);
        ctx.font = "900 13px sans-serif";
        ctx.fillText(String(activeTaker.shirtNumber), 0, 2.5);

        // Neck & Head with realistic hair silhouette (facing goal)
        ctx.fillStyle = skinTone;
        ctx.fillRect(-2.5, -26, 5, 4);
        // Ears
        ctx.beginPath();
        ctx.arc(-7.6, -30.5, 1.8, 0, Math.PI * 2);
        ctx.arc(7.6, -30.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
        // Head base
        ctx.beginPath();
        ctx.arc(0, -31, 7.6, 0, Math.PI * 2);
        ctx.fill();
        // Back-of-head hair crown
        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(0, -31.8, 7.8, Math.PI * 0.88, Math.PI * 2.12);
        ctx.quadraticCurveTo(0, -27.5, -7.2, -29.2);
        ctx.fill();

        ctx.restore();
    }

    function loop(now) {
        const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
        lastFrameTime = now;
        updateArena(dt);
        drawArena();
        requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);

    /* ======================================================================
       9. MATCH COMPLETION, STATS & WORLD CUP ADVANCEMENT
       ====================================================================== */
    let finishingMatchId = null;

    function finishMatch() {
        if (!match || finishingMatchId === match.matchId) return;
        finishingMatchId = match.matchId;

        const completedMatchSnapshot = match;
        const pTeam = DB.getTeamByCode(completedMatchSnapshot.playerTeamCode);
        const aTeam = DB.getTeamByCode(completedMatchSnapshot.aiTeamCode);
        const won = completedMatchSnapshot.winner === "player";

        let wc = profileState.activeWorldCup;
        if (completedMatchSnapshot.mode === "world_cup" && wc && wc.status === "active") {
            wc = Engine.advanceWorldCupTournament(wc, won, completedMatchSnapshot.playerScore, completedMatchSnapshot.aiScore);
            profileState.activeWorldCup = wc;
        }

        // Update stats in memory immediately without synchronous localStorage JSON serialization
        applyMatchLocally(completedMatchSnapshot, wc, false);

        const xpEarned = completedMatchSnapshot.mode === "world_cup"
            ? (wc && wc.status !== "active"
                ? 50 + (wc.status === "champion" ? 5 : wc.currentStageIndex) * 50
                : 0)
            : (won ? 100 : 30);

        // Populate and display the after-game modal IMMEDIATELY without waiting on network/DB/storage I/O
        const resultCardEl = document.getElementById("ps-result-card");
        const isChampion = completedMatchSnapshot.mode === "world_cup" && wc?.status === "champion";
        if (resultCardEl) {
            resultCardEl.classList.remove("is-victory", "is-defeat", "is-champion");
            resultCardEl.classList.add(isChampion ? "is-champion" : won ? "is-victory" : "is-defeat");
        }

        document.getElementById("res-kicker").textContent = completedMatchSnapshot.isSuddenDeath
            ? `${completedMatchSnapshot.stageName.toUpperCase()} • SUDDEN DEATH (${completedMatchSnapshot.playerKicks.length} KICKS)`
            : `${completedMatchSnapshot.stageName.toUpperCase()} • FULL TIME`;
        document.getElementById("res-headline").textContent =
            isChampion
                ? "WORLD CUP CHAMPIONS!"
                : won
                    ? "VICTORY!"
                    : "DEFEAT";

        document.getElementById("res-player-flag").innerHTML = Flags.getFlagSvg(pTeam.code);
        document.getElementById("res-ai-flag").innerHTML = Flags.getFlagSvg(aTeam.code);
        document.getElementById("res-player-name").textContent = pTeam.name;
        document.getElementById("res-ai-name").textContent = aTeam.name;
        document.getElementById("res-player-score").textContent = completedMatchSnapshot.playerScore;
        document.getElementById("res-ai-score").textContent = completedMatchSnapshot.aiScore;

        const renderTimelineRow = (code, kicks) => `
            <div class="ps-res-tl-row">
                <span class="ps-res-tl-team">${code}</span>
                <div class="ps-res-tl-kicks">
                    ${kicks.map((k) => {
                        const surname = k.shooterName.split(" ").pop();
                        const mark = k.outcome === "goal" ? "✓" : k.outcome === "saved" ? "🧤" : "✕";
                        const chipCls = k.outcome === "goal" ? "goal" : k.outcome === "saved" ? "saved" : "";
                        return `<span class="ps-kick-chip ${chipCls}">${mark} ${surname}</span>`;
                    }).join("")}
                </div>
            </div>
        `;
        document.getElementById("res-timeline").innerHTML =
            renderTimelineRow(pTeam.shortCode, completedMatchSnapshot.playerKicks) +
            renderTimelineRow(aTeam.shortCode, completedMatchSnapshot.aiKicks);

        const goalsCount = completedMatchSnapshot.playerKicks.filter((k) => k.outcome === "goal").length;
        const gkSavesCount = completedMatchSnapshot.aiKicks.filter((k) => k.outcome === "saved").length;
        const renderResultBadges = (xpVal) => {
            document.getElementById("res-badges").innerHTML = `
                <span class="ps-badge-pill">GOALS: ${goalsCount}/${completedMatchSnapshot.playerKicks.length}</span>
                <span class="ps-badge-pill">GK SAVES: ${gkSavesCount}/${completedMatchSnapshot.aiKicks.length}</span>
                ${xpVal > 0 ? `<span class="ps-badge-pill">+${xpVal} XP</span>` : ""}
            `;
        };
        renderResultBadges(xpEarned);

        const primaryBtn = document.getElementById("btn-res-primary");
        if (completedMatchSnapshot.mode === "world_cup") {
            primaryBtn.textContent = wc?.status === "active" ? "NEXT KNOCKOUT ROUND ↗" : "VIEW TOURNAMENT BRACKET";
            primaryBtn.onclick = () => {
                wcSelectedTab = profileState.activeWorldCup?.currentStageIndex || 0;
                renderWorldCupHub();
                showScreen("worldCup");
            };
        } else {
            primaryBtn.textContent = "REMATCH ↗";
            primaryBtn.onclick = () => {
                startMatch({
                    mode: "quick",
                    playerTeamCode: completedMatchSnapshot.playerTeamCode,
                    aiTeamCode: completedMatchSnapshot.aiTeamCode,
                    aiDifficulty: completedMatchSnapshot.aiDifficulty,
                    stageKey: null,
                    stageName: "Quick Match"
                });
            };
        }

        // Paint aftergame modal immediately before background storage/API/menu-banner work
        showScreen("result");

        // Defer localStorage serialization & off-screen DOM updates until after modal paints
        setTimeout(() => {
            saveLocalProfile(profileState);
            updateScoreboard();
            renderResumeBanner();
        }, 0);

        // Persist match stats, World Cup bracket, and XP in the background without blocking UI
        if (currentUser) {
            window.GamingSession.fetch(`${API_PS}/match/complete`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ match: completedMatchSnapshot, activeWorldCup: wc })
            }).then(async (res) => {
                if (!res.ok) return;
                const json = await res.json();
                if (json.success && json.data && !json.data.isGuest) {
                    if (finishingMatchId === completedMatchSnapshot.matchId) {
                        profileState.stats = computeRates(json.data.stats || profileState.stats);
                        profileState.playerStats = json.data.playerStats || profileState.playerStats;
                        profileState.recentMatches = json.data.recentMatches || profileState.recentMatches;
                        saveLocalProfile(profileState);
                        if (typeof json.data.totalXp === "number" && currentUser) {
                            currentUser.xp = json.data.totalXp;
                            currentUser.level = json.data.level ?? window.GamingSession?.calculateLevelFromXp(json.data.totalXp);
                            updateNavUser(currentUser);
                        }
                        if (
                            typeof json.data.xpEarned === "number" &&
                            json.data.xpEarned !== xpEarned &&
                            screens.result.classList.contains("active")
                        ) {
                            renderResultBadges(json.data.xpEarned);
                        }
                    }
                }
            }).catch(() => {});
        }
    }

    document.getElementById("btn-res-menu").addEventListener("click", () => {
        renderResumeBanner();
        showScreen("menu");
    });

    /* ======================================================================
       10. CAREER STATS & 32-NATION DATABASE SCREENS (ZERO-SCROLL)
       ====================================================================== */
    let statsPage = 0;
    const STATS_PER_PAGE = 6;

    function renderStatsScreen() {
        const s = computeRates(profileState.stats);
        document.getElementById("stats-sync-pill").textContent = currentUser
            ? `@${currentUser.username} (SYNCED)`
            : "GUEST (LOCAL)";

        const winRate = s.matchesPlayed > 0 ? Math.round((s.matchWins / s.matchesPlayed) * 100) : 0;
        document.getElementById("stats-kpis").innerHTML = `
            <div class="ps-kpi">
                <strong>${s.matchWins}/${s.matchesPlayed}</strong>
                <span>MATCH WINS (${winRate}%)</span>
                <div class="ps-kpi-bar"><i style="width:${winRate}%"></i></div>
            </div>
            <div class="ps-kpi">
                <strong>${s.goals} / ${s.misses} / ${s.shotsSavedByOpponent}</strong>
                <span>GOALS / MISS / SAVED</span>
            </div>
            <div class="ps-kpi">
                <strong>${s.conversionRate}% • ${s.saveRate}%</strong>
                <span>CONV % • GK SAVE %</span>
                <div class="ps-kpi-bar"><i style="width:${Math.min(100, s.conversionRate)}%"></i></div>
            </div>
            <div class="ps-kpi">
                <strong>${s.longestScoringStreak} (🏆 ${s.worldCupTitles})</strong>
                <span>BEST STREAK • WC</span>
            </div>
        `;

        const list = Object.values(profileState.playerStats || {}).sort((a, b) => b.goals - a.goals || b.shots - a.shots);
        const totalPages = Math.max(1, Math.ceil(list.length / STATS_PER_PAGE));
        statsPage = Math.max(0, Math.min(statsPage, totalPages - 1));
        document.getElementById("stats-page-label").textContent = `${statsPage + 1} / ${totalPages}`;

        const slice = list.slice(statsPage * STATS_PER_PAGE, (statsPage + 1) * STATS_PER_PAGE);
        const tableEl = document.getElementById("stats-player-table");
        if (!slice.length) {
            tableEl.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:var(--ps-muted);padding-top:20px;font-size:12px;">Play a shootout to record individual player penalty stats!</div>`;
        } else {
            tableEl.innerHTML = slice.map((p) => {
                const rate = p.shots > 0 ? Math.round((p.goals / p.shots) * 100) : 0;
                return `
                    <div class="ps-stat-player-row">
                        <strong>${p.shooterName}</strong>
                        <span>${p.goals}G / ${p.shots}K (${rate}%)</span>
                    </div>
                `;
            }).join("");
        }
    }

    document.getElementById("btn-stats-prev").addEventListener("click", () => {
        if (statsPage > 0) {
            statsPage -= 1;
            renderStatsScreen();
        }
    });
    document.getElementById("btn-stats-next").addEventListener("click", () => {
        const total = Math.max(1, Math.ceil(Object.keys(profileState.playerStats || {}).length / STATS_PER_PAGE));
        if (statsPage + 1 < total) {
            statsPage += 1;
            renderStatsScreen();
        }
    });

    let selectedDbCode = "ES";
    function renderDatabaseScreen() {
        const snap = DB.RANKING_SNAPSHOT;
        document.getElementById("db-snapshot-pill").textContent = `FIFA ${snap.date} • 32 / 352`;
        const teams = DB.getAllTeams();

        document.getElementById("db-team-bar").innerHTML = teams.map((t) => `
            <button type="button" class="ps-db-team-btn ${t.code === selectedDbCode ? "active" : ""}" data-db-code="${t.code}" title="${t.name}">
                ${Flags.getFlagSvg(t.code)}
                <span>${t.shortCode}</span>
            </button>
        `).join("");

        const team = DB.getTeamByCode(selectedDbCode);
        const gk = team.goalkeeper;
        const gkCard = `
            <div class="ps-db-player-card is-gk">
                <div>
                    <strong>GK #${gk.shirtNumber} ${gk.displayName}</strong>
                    <small>${gk.shirtName} • ${gk.status.toUpperCase()}</small>
                </div>
                <div class="ps-db-ratings">GK ${gk.gkRating}<br/>RCH ${gk.reach}</div>
            </div>
        `;

        const takerCards = team.players.map((p) => `
            <div class="ps-db-player-card">
                <div>
                    <strong>#${p.shirtNumber} ${p.displayName}</strong>
                    <small>${p.shirtName} • ${p.status.toUpperCase()}</small>
                </div>
                <div class="ps-db-ratings">OVR ${p.playerRating}<br/>PEN ${p.penaltyRating}</div>
            </div>
        `).join("");

        document.getElementById("db-squad-view").innerHTML = gkCard + takerCards;
    }

    document.getElementById("db-team-bar").addEventListener("click", (e) => {
        const btn = e.target.closest("[data-db-code]");
        if (!btn) return;
        selectedDbCode = btn.dataset.dbCode;
        renderDatabaseScreen();
    });

    /* ======================================================================
       11. GAMING UNIVERSE NAV, SEARCH & AUTH MODAL INTEGRATION
       ====================================================================== */
    const playerNameEl = document.getElementById("ps-player-name");
    const playerStatusEl = document.getElementById("ps-player-status");

    function updateNavUser(user) {
        currentUser = user || null;
        if (user && user.username) {
            if (playerNameEl) playerNameEl.textContent = `@${user.username}`;
            if (playerStatusEl) playerStatusEl.classList.add("is-active");
        } else {
            if (playerNameEl) playerNameEl.textContent = "GUEST";
            if (playerStatusEl) playerStatusEl.classList.remove("is-active");
        }
        window.GamingSession?.syncPlayerLevelBadge(currentUser);
    }

    async function refreshUserSession() {
        try {
            if (window.GamingSession?.ready) await window.GamingSession.ready;
            const res = await window.GamingSession.fetch(`${API_ORIGIN}/api/v1/users/me`);
            if (res.ok) {
                const body = await res.json();
                updateNavUser(body.data?.user || body.data);
            } else {
                updateNavUser(null);
            }
        } catch (_e) {
            updateNavUser(null);
        }
        await loadProfileFromServerIfLoggedIn();
    }
    refreshUserSession();

    // Global Game Search
    (() => {
        const searchInput = document.getElementById("game-search");
        const searchResults = document.getElementById("game-search-results");
        if (!searchInput || !searchResults) return;

        const catalog = [
            { id: "001", title: "Tic Tac Toe", type: "STRATEGY", url: "game.html?game=tic-tac-toe" },
            { id: "002", title: "Word Bomb", type: "WORD ARENA", url: "word-bomb.html" },
            { id: "003", title: "Timeline", type: "DAILY", url: "timeline.html" },
            { id: "004", title: "Mystery Country", type: "GEOGRAPHY", url: "mystery-country.html" },
            { id: "005", title: "Estimate It", type: "ESTIMATION", url: "estimate-it.html" },
            { id: "006", title: "Mini Olympics", type: "SPORTS", url: "mini-olympics.html" },
            { id: "007", title: "Clever Chaos", type: "PUZZLE", url: "puzzle-quest.html" },
            { id: "008", title: "Cricket Arcade", type: "SPORTS RUN CHASE", url: "cricket.html" },
            { id: "009", title: "Penalty Pulse", type: "SPORTS WORLD CUP", url: "penalty-shootout.html" }
        ];

        searchInput.addEventListener("input", () => {
            const q = searchInput.value.trim().toLowerCase();
            if (!q) {
                searchResults.hidden = true;
                searchResults.innerHTML = "";
                return;
            }
            const matches = catalog.filter((g) => g.title.toLowerCase().includes(q) || g.type.toLowerCase().includes(q));
            searchResults.innerHTML = matches.length
                ? matches.map((g) => `<a href="./${g.url}"><span>${g.id}</span><strong>${g.title}</strong><small>${g.type}</small></a>`).join("")
                : `<p class="search-empty">NO MATCHING GAMES</p>`;
            searchResults.hidden = false;
        });

        document.addEventListener("click", (e) => {
            if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) {
                searchResults.hidden = true;
            }
        });
    })();

    // Auth Modal Controller (matches Gaming Universe auth flow)
    (() => {
        const overlay = document.getElementById("auth-overlay");
        const authView = document.getElementById("auth-view");
        const authMessage = document.getElementById("auth-message");
        const authTitle = document.getElementById("auth-title");
        const navEl = document.getElementById("auth-navigation");
        const playerBtn = document.getElementById("player-menu-button");
        const closeBtn = document.getElementById("auth-close-button");
        let authStep = "login";
        let authContext = {};
        let usernameTimer = null;

        const setMessage = (msg) => { if (authMessage) authMessage.textContent = msg || ""; };
        const openAuth = (step = "login", ctx = {}) => {
            authStep = step;
            authContext = ctx;
            overlay.hidden = false;
            overlay.setAttribute("aria-hidden", "false");
            renderAuth();
        };
        const closeAuth = () => {
            overlay.hidden = true;
            overlay.setAttribute("aria-hidden", "true");
        };

        const renderAuth = () => {
            clearTimeout(usernameTimer);
            setMessage("");
            if (authStep === "account") {
                authTitle.innerHTML = "PLAYER <span>PROFILE</span>";
                authView.innerHTML = window.GamingSession.renderAccountProfileHtml(currentUser, { showUpdatePassword: false });
                if (navEl) navEl.hidden = true;
                return;
            }

            if (authStep === "otp") {
                authTitle.innerHTML = "EMAIL <span>VERIFICATION</span>";
                setMessage(`Enter the 6-digit code sent to ${authContext.email}.`);
                authView.innerHTML = `
                    <form class="auth-form" data-auth-action="verify-otp">
                        <div class="auth-field">
                            <label class="auth-field-label" for="auth-otp-input">VERIFICATION CODE</label>
                            <input id="auth-otp-input" name="otp" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>
                        </div>
                        <button class="game-action-button" type="submit">VERIFY CODE</button>
                    </form>`;
                if (navEl) navEl.hidden = false;
                return;
            }

            if (authStep === "username") {
                authTitle.innerHTML = "SETUP <span>IDENTITY</span>";
                authView.innerHTML = `
                    <form class="auth-form" data-auth-action="register">
                        <div class="auth-field">
                            <label class="auth-field-label" for="auth-reg-user">CHOOSE USERNAME</label>
                            <input id="auth-reg-user" name="username" type="text" minlength="3" maxlength="20" pattern="[A-Za-z0-9_]{3,20}" required>
                            <p id="username-status" class="username-status"></p>
                        </div>
                        <div class="auth-field">
                            <label class="auth-field-label" for="auth-reg-pass">PASSWORD</label>
                            <input id="auth-reg-pass" name="password" type="password" minlength="6" required>
                        </div>
                        <div class="auth-field">
                            <label class="auth-field-label" for="auth-reg-conf">CONFIRM PASSWORD</label>
                            <input id="auth-reg-conf" name="confirmPassword" type="password" minlength="6" required>
                        </div>
                        <button class="game-action-button" type="submit">COMPLETE SIGN UP</button>
                    </form>`;
                if (navEl) navEl.hidden = true;
                return;
            }

            if (authStep === "signup") {
                authTitle.innerHTML = "JOIN THE <span>UNIVERSE</span>";
                authView.innerHTML = `
                    <form class="auth-form" data-auth-action="send-otp">
                        <div class="auth-field">
                            <label class="auth-field-label" for="auth-signup-email">EMAIL ADDRESS</label>
                            <input id="auth-signup-email" name="email" type="email" required>
                        </div>
                        <button class="game-action-button" type="submit">SEND VERIFICATION CODE</button>
                    </form>`;
                if (navEl) {
                    navEl.hidden = false;
                    navEl.innerHTML = `<div class="auth-nav-row"><button type="button" class="auth-nav-link" data-auth-switch="login">ALREADY REGISTERED? SIGN IN</button></div>`;
                }
                return;
            }

            authTitle.innerHTML = "ENTER THE <span>UNIVERSE</span>";
            authView.innerHTML = `
                <div class="auth-mode-switch">
                    <button type="button" class="auth-tab active" data-auth-switch="login">PASSWORD SIGN IN</button>
                    <button type="button" class="auth-tab" data-auth-switch="signup">EMAIL CODE / SIGN UP</button>
                </div>
                <form class="auth-form" data-auth-action="login">
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-login-identifier">USERNAME OR EMAIL</label>
                        <input id="auth-login-identifier" name="identifier" type="text" required>
                    </div>
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-login-password">PASSWORD</label>
                        <input id="auth-login-password" name="password" type="password" required>
                    </div>
                    <button class="game-action-button" type="submit">SIGN IN</button>
                </form>`;
            if (navEl) {
                navEl.hidden = false;
                navEl.innerHTML = `<div class="auth-nav-row"><button type="button" class="auth-nav-link" data-auth-switch="signup">NEW HERE? CREATE ACCOUNT</button></div>`;
            }
        };

        authView?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const form = e.target;
            const action = form.dataset.authAction;
            try {
                if (action === "login") {
                    const res = await window.GamingSession.fetch(`${API_ORIGIN}/api/v1/auth/login`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ identifier: form.identifier.value.trim(), password: form.password.value })
                    });
                    const body = await res.json();
                    if (!res.ok) throw new Error(body.error?.message || "Login failed.");
                    updateNavUser(body.data?.user || body.data);
                    await loadProfileFromServerIfLoggedIn();
                    closeAuth();
                } else if (action === "send-otp") {
                    const email = form.email.value.trim().toLowerCase();
                    const res = await window.GamingSession.fetch(`${API_ORIGIN}/api/v1/auth/otp/send`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ email })
                    });
                    const body = await res.json();
                    if (!res.ok) throw new Error(body.error?.message || "Could not send code.");
                    openAuth("otp", { email });
                } else if (action === "verify-otp") {
                    const otp = form.otp.value.trim();
                    const res = await window.GamingSession.fetch(`${API_ORIGIN}/api/v1/auth/otp/verify`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ email: authContext.email, otp })
                    });
                    const body = await res.json();
                    if (!res.ok) throw new Error(body.error?.message || "Invalid code.");
                    openAuth("username", { email: authContext.email, otp });
                } else if (action === "register") {
                    if (form.password.value !== form.confirmPassword.value) throw new Error("Passwords do not match.");
                    const res = await window.GamingSession.fetch(`${API_ORIGIN}/api/v1/auth/register`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            email: authContext.email,
                            otp: authContext.otp,
                            username: form.username.value.trim(),
                            password: form.password.value
                        })
                    });
                    const body = await res.json();
                    if (!res.ok) throw new Error(body.error?.message || "Registration failed.");
                    updateNavUser(body.data?.user || body.data);
                    await loadProfileFromServerIfLoggedIn();
                    closeAuth();
                }
            } catch (err) {
                setMessage(err.message || "Error");
            }
        });

        document.addEventListener("click", async (e) => {
            const sw = e.target.closest("[data-auth-switch]");
            if (sw) {
                openAuth(sw.dataset.authSwitch);
                return;
            }
            if (e.target.closest("[data-auth-logout]")) {
                try {
                    await window.GamingSession.fetch(`${API_ORIGIN}/api/v1/auth/logout`, { method: "POST" });
                } catch (_e) {}
                window.GamingSession?.clearSession();
                updateNavUser(null);
                await loadProfileFromServerIfLoggedIn();
                closeAuth();
            }
        });

        playerBtn?.addEventListener("click", () => openAuth(currentUser ? "account" : "login"));
        closeBtn?.addEventListener("click", closeAuth);
        overlay?.addEventListener("click", (e) => { if (e.target === overlay) closeAuth(); });
    })();
});
