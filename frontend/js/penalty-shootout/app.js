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

    function applyMatchLocally(match, activeWorldCup) {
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
        saveLocalProfile(profileState);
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
        postTimer = 1.25;
        const r = pendingResolution;

        callBannerEl.classList.remove("is-miss", "is-save");
        if (r.outcome === "goal") {
            sfxGoal();
            netRipple = { active: true, x: r.actualX, y: r.actualY, strength: r.power, t: 0 };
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
        callBannerEl.hidden = false;
    }

    function drawArena() {
        if (!screens.match.classList.contains("active")) return;
        const g = getGoalRect();
        ctx.clearRect(0, 0, canvasW, canvasH);

        // 1. Night Sky & Stadium Stands
        const skyGrad = ctx.createLinearGradient(0, 0, 0, g.bottom);
        skyGrad.addColorStop(0, "#030917");
        skyGrad.addColorStop(1, "#0b1e3d");
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, canvasW, g.bottom + 10);

        // Stadium Floodlights
        const drawFloodlight = (x) => {
            const rad = ctx.createRadialGradient(x, 12, 2, x, 12, canvasW * 0.28);
            rad.addColorStop(0, "rgba(255,255,235,0.45)");
            rad.addColorStop(0.35, "rgba(186,230,253,0.10)");
            rad.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = rad;
            ctx.fillRect(0, 0, canvasW, g.bottom + 60);
        };
        drawFloodlight(canvasW * 0.16);
        drawFloodlight(canvasW * 0.84);

        // Crowd tiers
        ctx.fillStyle = "#081429";
        ctx.fillRect(0, g.top - 16, canvasW, g.height + 16);
        for (let i = 0; i < 90; i++) {
            const cx = ((i * 53) % canvasW);
            const cy = g.top - 8 + ((i * 19) % (g.height + 4));
            ctx.fillStyle = i % 5 === 0 ? "rgba(245,158,11,0.35)" : i % 3 === 0 ? "rgba(56,189,248,0.28)" : "rgba(255,255,255,0.16)";
            ctx.fillRect(cx, cy, 3, 3);
        }

        // Stadium perimeter ad-boards behind goal line
        const boardH = Math.max(12, Math.min(18, canvasH * 0.04));
        ctx.fillStyle = "#071326";
        ctx.fillRect(0, g.bottom - boardH, canvasW, boardH);
        ctx.fillStyle = "rgba(16, 185, 129, 0.22)";
        ctx.fillRect(0, g.bottom - boardH, canvasW, 2);
        ctx.fillStyle = "rgba(255,255,255,0.28)";
        ctx.font = "800 8px sans-serif";
        ctx.textAlign = "center";
        for (let bx = canvasW * 0.14; bx < canvasW; bx += canvasW * 0.36) {
            ctx.fillText("PENALTY PULSE", bx, g.bottom - boardH * 0.32);
        }

        // 2. Emerald Pitch with Perspective Stripes
        const pitchGrad = ctx.createLinearGradient(0, g.bottom, 0, canvasH);
        pitchGrad.addColorStop(0, "#14532d");
        pitchGrad.addColorStop(0.5, "#166534");
        pitchGrad.addColorStop(1, "#15803d");
        ctx.fillStyle = pitchGrad;
        ctx.fillRect(0, g.bottom, canvasW, canvasH - g.bottom);

        ctx.fillStyle = "rgba(255,255,255,0.038)";
        const bandH = (canvasH - g.bottom) / 6;
        for (let b = 0; b < 6; b += 2) {
            ctx.fillRect(0, g.bottom + b * bandH, canvasW, bandH);
        }

        // 18-Yard Penalty Area, 6-Yard Goal Area, Goal Line & Penalty Arc ("D")
        const pitchH = canvasH - g.bottom;
        const sixYardTopW = g.width * 1.24;
        const sixYardBotW = g.width * 1.48;
        const sixYardY = g.bottom + pitchH * 0.32;

        const penBoxTopW = g.width * 1.88;
        const penBoxBotW = Math.min(canvasW * 1.15, g.width * 2.55);
        const penBoxY = Math.min(canvasH - 10, g.bottom + pitchH * 0.86);

        ctx.strokeStyle = "rgba(255,255,255,0.72)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        // Goal line
        ctx.moveTo(0, g.bottom);
        ctx.lineTo(canvasW, g.bottom);
        // 6-yard goal area box
        ctx.moveTo(g.centerX - sixYardTopW / 2, g.bottom);
        ctx.lineTo(g.centerX - sixYardBotW / 2, sixYardY);
        ctx.lineTo(g.centerX + sixYardBotW / 2, sixYardY);
        ctx.lineTo(g.centerX + sixYardTopW / 2, g.bottom);
        // 18-yard penalty area box
        ctx.moveTo(g.centerX - penBoxTopW / 2, g.bottom);
        ctx.lineTo(g.centerX - penBoxBotW / 2, penBoxY);
        ctx.lineTo(g.centerX + penBoxBotW / 2, penBoxY);
        ctx.lineTo(g.centerX + penBoxTopW / 2, g.bottom);
        ctx.stroke();

        // Penalty Arc ("D") extending below 18-yard box edge if space permits
        if (penBoxY < canvasH - 4) {
            ctx.beginPath();
            ctx.ellipse(g.centerX, penBoxY, g.width * 0.36, Math.max(8, pitchH * 0.11), 0, 0, Math.PI);
            ctx.stroke();
        }

        // Penalty Spot with crisp grass wear ring
        ctx.fillStyle = "rgba(0,0,0,0.16)";
        ctx.beginPath();
        ctx.ellipse(g.centerX, g.spotY, 12, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(g.centerX, g.spotY, 5.5, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();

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
        const base = goalToPixel(0, 0.28, g);
        let gkX = base.x;
        let gkY = base.y + Math.sin(animTime * 6) * 2.5;
        let tilt = 0;

        if ((phase === "flight" || phase === "post") && pendingResolution) {
            const t = phase === "post" ? 1 : Math.min(1, flightProgress * 1.18);
            const ease = 1 - Math.pow(1 - t, 2);
            const target = goalToPixel(pendingResolution.diveX, pendingResolution.diveY, g);
            gkX = base.x + (target.x - base.x) * ease;
            gkY = base.y + (target.y - base.y) * ease;
            tilt = Math.sign(pendingResolution.diveX) * ease * 1.15;
        }

        const scale = Math.max(0.75, g.height / 160);
        ctx.save();
        ctx.translate(gkX, gkY);
        ctx.rotate(tilt);
        ctx.scale(scale, scale);

        // Shadow
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.beginPath();
        ctx.ellipse(0, 34, 18, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        // Legs
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(-6, 12);
        ctx.lineTo(-9, 30);
        ctx.moveTo(6, 12);
        ctx.lineTo(9, 30);
        ctx.stroke();

        // Torso (distinct GK neon/gold jersey)
        ctx.fillStyle = activeKeeperTeam?.code === "BR" ? "#0284c7" : "#f59e0b";
        ctx.beginPath();
        ctx.roundRect(-12, -14, 24, 28, 5);
        ctx.fill();

        // Arms & Gloves
        ctx.strokeStyle = activeKeeperTeam?.code === "BR" ? "#0284c7" : "#f59e0b";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-12, -8);
        ctx.lineTo(-26, -18);
        ctx.moveTo(12, -8);
        ctx.lineTo(26, -18);
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(-27, -19, 5, 0, Math.PI * 2);
        ctx.arc(27, -19, 5, 0, Math.PI * 2);
        ctx.fill();

        // Head
        ctx.fillStyle = "#f1c27d";
        ctx.beginPath();
        ctx.arc(0, -22, 8, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    function drawBall(g) {
        let bx = g.centerX;
        let by = g.spotY;
        let radius = Math.max(6.5, canvasW * 0.012);
        let shadowY = g.spotY + 3;
        let spin = 0;

        if ((phase === "flight" || phase === "post") && pendingResolution) {
            const t = phase === "post" ? 1 : flightProgress;
            const target = goalToPixel(pendingResolution.actualX, pendingResolution.actualY, g);
            bx = g.centerX + (target.x - g.centerX) * t;
            const arc = Math.sin(t * Math.PI) * (g.height * 0.22);
            by = g.spotY + (target.y - g.spotY) * t - arc;
            if (phase === "post" && pendingResolution.outcome === "saved") {
                bx += Math.sign(pendingResolution.diveX || 1) * 18;
                by += 16;
            }
            shadowY = g.spotY + (g.bottom - g.spotY) * t;
            radius = radius * (1 - t * 0.35);
            spin = t * 14;
        }

        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.beginPath();
        ctx.ellipse(bx, shadowY, radius * 1.1, radius * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(spin);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    function drawTaker(g) {
        if (!activeTaker || !activeTakerTeam) return;
        const startX = g.centerX - (activeTaker.preferredFoot === "L" ? -28 : 28);
        const startY = Math.min(canvasH - 6, g.spotY + 46);
        const kickX = g.centerX - (activeTaker.preferredFoot === "L" ? -12 : 12);
        const kickY = g.spotY + 12;

        let t = 0;
        if (phase === "runup") t = runupProgress;
        else if (phase === "flight" || phase === "post") t = 1;

        const px = startX + (kickX - startX) * t;
        const py = startY + (kickY - startY) * t;
        const scale = Math.max(0.85, Math.min(1.25, canvasH / 420));

        ctx.save();
        ctx.translate(px, py);
        ctx.scale(scale, scale);

        // Shorts
        ctx.fillStyle = activeTakerTeam.colors.shorts;
        ctx.fillRect(-10, 6, 20, 12);

        // Legs (running stride)
        const stride = phase === "runup" ? Math.sin(runupProgress * 18) * 6 : 0;
        ctx.strokeStyle = "#f1c27d";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-5, 18);
        ctx.lineTo(-6, 30 + stride);
        ctx.moveTo(5, 18);
        ctx.lineTo(6, 30 - stride);
        ctx.stroke();

        // Jersey Back (Exact National Team Colors + Clamped Shirt Name & Number)
        ctx.fillStyle = activeTakerTeam.colors.primary;
        ctx.strokeStyle = activeTakerTeam.colors.secondary;
        ctx.lineWidth = 1.5;
        // Sleeves
        ctx.beginPath();
        ctx.roundRect(-21, -21, 7, 13, 3);
        ctx.roundRect(14, -21, 7, 13, 3);
        ctx.fill();
        ctx.stroke();

        // Torso
        ctx.beginPath();
        ctx.roundRect(-16, -22, 32, 30, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = activeTakerTeam.colors.text;
        ctx.textAlign = "center";
        ctx.font = "900 4.8px sans-serif";
        ctx.fillText(activeTaker.shirtName, 0, -12, 28);
        ctx.font = "900 13px sans-serif";
        ctx.fillText(String(activeTaker.shirtNumber), 0, 2.5);

        // Head
        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(0, -30, 8, 0, Math.PI * 2);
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

        updateScoreboard();
        const pTeam = DB.getTeamByCode(match.playerTeamCode);
        const aTeam = DB.getTeamByCode(match.aiTeamCode);
        const won = match.winner === "player";

        let wc = profileState.activeWorldCup;
        if (match.mode === "world_cup" && wc && wc.status === "active") {
            wc = Engine.advanceWorldCupTournament(wc, won, match.playerScore, match.aiScore);
            profileState.activeWorldCup = wc;
        }

        applyMatchLocally(match, wc);

        let xpEarned = match.mode === "world_cup"
            ? (wc && wc.status !== "active"
                ? 50 + (wc.status === "champion" ? 5 : wc.currentStageIndex) * 50
                : 0)
            : (won ? 100 : 30);

        // Populate and display the after-game modal IMMEDIATELY without waiting on network/DB I/O
        document.getElementById("res-kicker").textContent = match.isSuddenDeath
            ? `${match.stageName.toUpperCase()} • SUDDEN DEATH (${match.playerKicks.length} KICKS)`
            : `${match.stageName.toUpperCase()} • FULL TIME`;
        document.getElementById("res-headline").textContent =
            match.mode === "world_cup" && wc?.status === "champion"
                ? "🏆 WORLD CUP CHAMPIONS!"
                : won
                    ? "VICTORY!"
                    : "DEFEAT";

        document.getElementById("res-player-flag").innerHTML = Flags.getFlagSvg(pTeam.code);
        document.getElementById("res-ai-flag").innerHTML = Flags.getFlagSvg(aTeam.code);
        document.getElementById("res-player-name").textContent = pTeam.name;
        document.getElementById("res-ai-name").textContent = aTeam.name;
        document.getElementById("res-player-score").textContent = match.playerScore;
        document.getElementById("res-ai-score").textContent = match.aiScore;

        const renderTimelineRow = (code, kicks) => `
            <div class="ps-res-tl-row">
                <span class="ps-res-tl-team">${code}</span>
                <div class="ps-res-tl-kicks">
                    ${kicks.map((k) => {
                        const surname = k.shooterName.split(" ").pop();
                        const mark = k.outcome === "goal" ? "✓" : "✕";
                        return `<span class="ps-kick-chip ${k.outcome === "goal" ? "goal" : ""}">${mark} ${surname}</span>`;
                    }).join("")}
                </div>
            </div>
        `;
        document.getElementById("res-timeline").innerHTML =
            renderTimelineRow(pTeam.shortCode, match.playerKicks) +
            renderTimelineRow(aTeam.shortCode, match.aiKicks);

        const goalsCount = match.playerKicks.filter((k) => k.outcome === "goal").length;
        const gkSavesCount = match.aiKicks.filter((k) => k.outcome === "saved").length;
        const renderResultBadges = (xpVal) => {
            document.getElementById("res-badges").innerHTML = `
                <span class="ps-badge-pill">GOALS: ${goalsCount}/${match.playerKicks.length}</span>
                <span class="ps-badge-pill">GK SAVES: ${gkSavesCount}/${match.aiKicks.length}</span>
                ${xpVal > 0 ? `<span class="ps-badge-pill">+${xpVal} XP</span>` : ""}
            `;
        };
        renderResultBadges(xpEarned);

        const primaryBtn = document.getElementById("btn-res-primary");
        if (match.mode === "world_cup") {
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
                    playerTeamCode: match.playerTeamCode,
                    aiTeamCode: match.aiTeamCode,
                    aiDifficulty: match.aiDifficulty,
                    stageKey: null,
                    stageName: "Quick Match"
                });
            };
        }

        renderResumeBanner();
        showScreen("result");

        // Persist match stats, World Cup bracket, and XP in the background without blocking UI
        if (currentUser) {
            const completedMatchSnapshot = match;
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

        document.getElementById("stats-kpis").innerHTML = `
            <div class="ps-kpi"><strong>${s.matchWins}/${s.matchesPlayed}</strong><span>MATCH WINS</span></div>
            <div class="ps-kpi"><strong>${s.goals} / ${s.misses} / ${s.shotsSavedByOpponent}</strong><span>GOALS / MISS / SAVED</span></div>
            <div class="ps-kpi"><strong>${s.conversionRate}% • ${s.saveRate}%</strong><span>CONV % • GK SAVE %</span></div>
            <div class="ps-kpi"><strong>${s.longestScoringStreak} (🏆 ${s.worldCupTitles})</strong><span>BEST STREAK • WC</span></div>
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
