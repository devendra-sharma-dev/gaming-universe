"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const API_ORIGIN = window.GamingSession?.apiOrigin || "";
    const API_BASE = `${API_ORIGIN}/api/v1/mini-olympics`;

    // DOM Elements
    const playerNameEl = document.getElementById("mo-player-name");
    const screens = {
        landing: document.getElementById("screen-landing"),
        countrySelect: document.getElementById("screen-country-select"),
        eventIntro: document.getElementById("screen-event-intro"),
        gameplay: document.getElementById("screen-gameplay"),
        eventScoreboard: document.getElementById("screen-event-scoreboard"),
        cumulativeStandings: document.getElementById("screen-cumulative-standings"),
        finalCeremony: document.getElementById("screen-final-ceremony")
    };

    // Nav / Buttons
    const btnToCountrySelect = document.getElementById("btn-to-country-select");
    const countrySearchInput = document.getElementById("mo-country-search");
    const countriesGrid = document.getElementById("mo-countries-grid");
    const selectedBanner = document.getElementById("mo-selected-banner");
    const selectedFlagEl = document.getElementById("mo-selected-flag");
    const selectedNameEl = document.getElementById("mo-selected-name");
    const btnStartGames = document.getElementById("btn-start-games");

    const introBadge = document.getElementById("intro-event-badge");
    const introIcon = document.getElementById("intro-event-icon");
    const introTitle = document.getElementById("intro-event-title");
    const introFocus = document.getElementById("intro-event-focus");
    const introRules = document.getElementById("intro-event-rules");
    const introControls = document.getElementById("intro-event-controls");
    const btnBeginGameplay = document.getElementById("btn-begin-gameplay");

    // Gameplay HUD
    const hudFlag = document.getElementById("hud-flag");
    const hudCountryName = document.getElementById("hud-country-name");
    const hudEventName = document.getElementById("hud-event-name");
    const hudStat1Label = document.getElementById("hud-stat-1-label");
    const hudStat1Val = document.getElementById("hud-stat-1-val");
    const hudStat2Label = document.getElementById("hud-stat-2-label");
    const hudStat2Val = document.getElementById("hud-stat-2-val");
    const canvas = document.getElementById("mo-canvas");
    const ctx = canvas.getContext("2d");
    const canvasOverlay = document.getElementById("canvas-overlay");
    const arenaControls = document.getElementById("arena-controls");

    // Event Results Screen Elements
    const resMedalBadge = document.getElementById("res-medal-badge");
    const resRankText = document.getElementById("res-rank-text");
    const resFlag = document.getElementById("res-flag");
    const resCountryName = document.getElementById("res-country-name");
    const resScoreText = document.getElementById("res-score-text");
    const resFeedbackText = document.getElementById("res-feedback-text");
    const eventScoreboardBody = document.getElementById("event-scoreboard-body");
    const eventScoreboardTitle = document.getElementById("event-scoreboard-title");
    const eventMetricHeader = document.getElementById("event-metric-header");
    const thPerformance = document.getElementById("th-performance");
    const btnToCumulativeStandings = document.getElementById("btn-to-cumulative-standings");

    // Cumulative Standings Screen Elements
    const cumulativeStandingsTitle = document.getElementById("cumulative-standings-title");
    const eventStandingsBody = document.getElementById("event-standings-body");
    const playerStandingText = document.getElementById("player-standing-text");
    const btnBackToScoreboard = document.getElementById("btn-back-to-scoreboard");
    const btnNextEventAction = document.getElementById("btn-next-event-action");

    // Ceremony Elements
    const podiumGoldFlag = document.getElementById("podium-gold-flag");
    const podiumGoldName = document.getElementById("podium-gold-name");
    const podiumGoldMedals = document.getElementById("podium-gold-medals");
    const podiumSilverFlag = document.getElementById("podium-silver-flag");
    const podiumSilverName = document.getElementById("podium-silver-name");
    const podiumSilverMedals = document.getElementById("podium-silver-medals");
    const podiumBronzeFlag = document.getElementById("podium-bronze-flag");
    const podiumBronzeName = document.getElementById("podium-bronze-name");
    const podiumBronzeMedals = document.getElementById("podium-bronze-medals");
    const playerFinalSummary = document.getElementById("player-final-summary");
    const finalStandingsBody = document.getElementById("final-standings-body");
    const btnPlayAgain = document.getElementById("btn-play-again");

    // State Variables
    let currentUser = null;
    let allCountries = [];
    let selectedCountry = null;
    let competition = null;
    let currentEventId = null;
    let activeGameLoop = null;
    let activeKeyHandler = null;

    // Country Flag Image Helper (resolves Windows Regional Indicator letters into real country flags)
    const getFlagImgHtml = (code, fallbackEmoji = "", size = "small") => {
        const c = String(code || "").toLowerCase();
        let sizeClass = "mo-flag-img";
        let width = 24;
        let height = 16;
        let urlWidth = 40;
        if (size === "large") {
            sizeClass = "mo-flag-img mo-flag-img-lg";
            width = 36;
            height = 24;
            urlWidth = 80;
        } else if (size === "xl") {
            sizeClass = "mo-flag-img mo-flag-img-xl";
            width = 56;
            height = 38;
            urlWidth = 160;
        }
        if (!c) {
            return `<span class="mo-flag">${fallbackEmoji || ""}</span>`;
        }
        return `<img src="https://flagcdn.com/w${urlWidth}/${c}.png" class="${sizeClass}" width="${width}" height="${height}" alt="${code}" loading="lazy" onerror="this.replaceWith(document.createTextNode('${fallbackEmoji || ""}'))" />`;
    };

    // Check account session username if available
    const initPlayerSession = async () => {
        try {
            if (window.GamingSession?.ready) {
                await window.GamingSession.ready;
            }
            const origin = window.GamingSession?.apiOrigin || API_ORIGIN;
            const resp = await window.GamingSession.fetch(`${origin}/api/v1/users/me`);
            if (resp.ok) {
                const json = await resp.json();
                const user = json.data?.user || json.data;
                currentUser = user?.username ? user : null;
                window.GamingSession?.syncPlayerLevelBadge(currentUser);
                const name = user?.username;
                if (name) {
                    if (playerNameEl) playerNameEl.textContent = `@${name}`;
                    const allPlayerEls = document.querySelectorAll(".player-name");
                    allPlayerEls.forEach((el) => { el.textContent = `@${name}`; });
                    const statusDot = document.querySelector(".player-status");
                    if (statusDot) statusDot.classList.add("is-active");
                }
            }
        } catch (_e) {}
    };
    initPlayerSession();

    const playerMenuBtn = document.getElementById("player-menu-button");
    if (playerMenuBtn) {
        playerMenuBtn.addEventListener("click", () => {
            window.location.href = "./index.html";
        });
        playerMenuBtn.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                window.location.href = "./index.html";
            }
        });
    }

    // Switch Screen Utility
    const showScreen = (name) => {
        // Cleanup existing loops & listeners
        if (activeGameLoop) {
            cancelAnimationFrame(activeGameLoop);
            activeGameLoop = null;
        }
        if (activeKeyHandler) {
            window.removeEventListener("keydown", activeKeyHandler);
            activeKeyHandler = null;
        }
        canvasOverlay.innerHTML = "";
        arenaControls.innerHTML = "";

        Object.keys(screens).forEach((key) => {
            if (screens[key]) {
                screens[key].classList.toggle("active", key === name);
            }
        });
        document.body.classList.toggle("mo-in-gameplay", name === "gameplay");
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    // Show Feedback Toast inside Canvas
    const showToast = (text, color = "var(--cyan)", singleLine = false) => {
        const toast = document.createElement("div");
        toast.className = "mo-feedback-toast";
        if (singleLine || text.length <= 26) {
            toast.classList.add("mo-toast-single-line");
        }
        toast.style.color = color;
        toast.textContent = text;
        canvasOverlay.innerHTML = "";
        canvasOverlay.appendChild(toast);
        setTimeout(() => {
            if (toast.parentNode) toast.parentNode.removeChild(toast);
        }, 1100);
    };

    // -------------------------------------------------------------
    // COUNTRY SELECTION SYSTEM
    // -------------------------------------------------------------
    const loadCountries = async () => {
        try {
            const cachedRaw = sessionStorage.getItem("mo-countries-v1");
            if (cachedRaw) {
                const cached = JSON.parse(cachedRaw);
                if (Array.isArray(cached) && cached.length > 0) {
                    allCountries = cached;
                    renderCountriesList(allCountries);
                    return;
                }
            }
        } catch (_cacheErr) {}
        try {
            const res = await window.GamingSession.fetch(`${API_BASE}/countries`);
            const json = await res.json();
            if (json.success && Array.isArray(json.data.countries)) {
                allCountries = json.data.countries;
                try { sessionStorage.setItem("mo-countries-v1", JSON.stringify(allCountries)); } catch (_cacheErr) {}
            }
        } catch (_e) {
            // Fallback countries list if network error
            allCountries = [
                { code: "US", name: "United States", flag: "🇺🇸" },
                { code: "CN", name: "China", flag: "🇨🇳" },
                { code: "IN", name: "India", flag: "🇮🇳" },
                { code: "AR", name: "Argentina", flag: "🇦🇷" },
                { code: "GB", name: "United Kingdom", flag: "🇬🇧" },
                { code: "FR", name: "France", flag: "🇫🇷" },
                { code: "JP", name: "Japan", flag: "🇯🇵" },
                { code: "DE", name: "Germany", flag: "🇩🇪" },
                { code: "BR", name: "Brazil", flag: "🇧🇷" },
                { code: "AU", name: "Australia", flag: "🇦🇺" },
                { code: "CA", name: "Canada", flag: "🇨🇦" },
                { code: "IT", name: "Italy", flag: "🇮🇹" },
                { code: "ES", name: "Spain", flag: "🇪🇸" },
                { code: "KE", name: "Kenya", flag: "🇰🇪" },
                { code: "JM", name: "Jamaica", flag: "🇯🇲" },
                { code: "SE", name: "Sweden", flag: "🇸🇪" }
            ];
        }
        renderCountriesList(allCountries);
    };

    const renderCountriesList = (list) => {
        countriesGrid.innerHTML = "";
        list.forEach((country) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "mo-country-item";
            btn.dataset.code = country.code;
            if (selectedCountry && selectedCountry.code === country.code) {
                btn.classList.add("selected");
            }
            btn.innerHTML = `
                <span class="mo-country-flag">${getFlagImgHtml(country.code, country.flag)}</span>
                <span class="mo-country-name">${country.name}</span>
            `;
            btn.addEventListener("click", () => {
                selectCountry(country);
            });
            countriesGrid.appendChild(btn);
        });
    };

    const selectCountry = (country) => {
        selectedCountry = country;
        btnStartGames.disabled = false;
        btnStartGames.innerHTML = 'CONFIRM & ENTER ARENA <span>➔</span>';
        // Update selection UI
        document.querySelectorAll(".mo-country-item").forEach((el) => {
            if (el.dataset.code === country.code) {
                el.classList.add("selected");
            } else {
                el.classList.remove("selected");
            }
        });

        selectedFlagEl.innerHTML = getFlagImgHtml(country.code, country.flag);
        selectedNameEl.textContent = country.name;
        selectedBanner.hidden = false;
        selectedBanner.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };

    // Filter search
    countrySearchInput.addEventListener("input", (e) => {
        const query = e.target.value.trim().toLowerCase();
        if (!query) {
            renderCountriesList(allCountries);
            return;
        }
        const filtered = allCountries.filter(
            (c) => c.name.toLowerCase().includes(query) || c.code.toLowerCase().includes(query)
        );
        renderCountriesList(filtered);
    });

    loadCountries();

    btnToCountrySelect.addEventListener("click", () => {
        showScreen("countrySelect");
        if (allCountries.length === 0) loadCountries();
    });

    // Start Competition Button
    btnStartGames.addEventListener("click", async () => {
        if (!selectedCountry) return;
        btnStartGames.disabled = true;
        btnStartGames.textContent = "DRAWING 15 OPPONENTS...";

        try {
            const res = await window.GamingSession.fetch(`${API_BASE}/competition/start`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ countryCode: selectedCountry.code })
            });
            const json = await res.json();
            if (json.success) {
                competition = json.data;
                prepareEventIntro();
            } else {
                alert(json.error?.message || "Failed to start competition.");
            }
        } catch (_err) {
            alert("Could not reach competition server. Check backend connection.");
        } finally {
            btnStartGames.disabled = false;
            btnStartGames.textContent = "CONFIRM & ENTER ARENA ➔";
        }
    });

    // Country Profiles
    const COUNTRY_PROFILES = {
        IN: { archery: 86, sprint: 76, tableTennis: 82, weightlifting: 85, fencing: 77 },
        US: { archery: 82, sprint: 93, tableTennis: 75, weightlifting: 84, fencing: 86 },
        JP: { archery: 85, sprint: 81, tableTennis: 91, weightlifting: 78, fencing: 88 },
        FR: { archery: 82, sprint: 83, tableTennis: 81, weightlifting: 76, fencing: 93 },
        GB: { archery: 81, sprint: 87, tableTennis: 77, weightlifting: 79, fencing: 85 },
        CN: { archery: 88, sprint: 79, tableTennis: 96, weightlifting: 94, fencing: 82 },
        AU: { archery: 82, sprint: 85, tableTennis: 77, weightlifting: 78, fencing: 79 },
        DE: { archery: 84, sprint: 83, tableTennis: 89, weightlifting: 83, fencing: 86 },
        IT: { archery: 87, sprint: 85, tableTennis: 75, weightlifting: 81, fencing: 92 },
        BR: { archery: 79, sprint: 81, tableTennis: 85, weightlifting: 78, fencing: 76 },
        CA: { archery: 78, sprint: 86, tableTennis: 76, weightlifting: 81, fencing: 81 },
        KR: { archery: 96, sprint: 76, tableTennis: 88, weightlifting: 80, fencing: 87 },
        ES: { archery: 80, sprint: 81, tableTennis: 76, weightlifting: 80, fencing: 84 },
        NL: { archery: 83, sprint: 84, tableTennis: 75, weightlifting: 76, fencing: 82 },
        SE: { archery: 79, sprint: 79, tableTennis: 91, weightlifting: 79, fencing: 81 },
        NZ: { archery: 78, sprint: 80, tableTennis: 74, weightlifting: 80, fencing: 78 }
    };

    const getCountryProfile = (code) => {
        const upper = String(code || "").toUpperCase();
        if (COUNTRY_PROFILES[upper]) return { ...COUNTRY_PROFILES[upper] };
        let hash = 0;
        for (let i = 0; i < upper.length; i++) hash = (hash * 31 + upper.charCodeAt(i)) % 1000;
        const offset = (hash % 11) - 5;
        return {
            archery: Math.max(65, Math.min(88, 75 + offset)),
            sprint: Math.max(65, Math.min(88, 75 + ((hash * 3) % 11 - 5))),
            tableTennis: Math.max(65, Math.min(88, 75 + ((hash * 7) % 11 - 5))),
            weightlifting: Math.max(65, Math.min(88, 75 + ((hash * 13) % 11 - 5))),
            fencing: Math.max(65, Math.min(88, 75 + ((hash * 17) % 11 - 5)))
        };
    };

    // -------------------------------------------------------------
    // EVENT INTRO SCREEN SETUP
    // -------------------------------------------------------------
    const eventIntros = {
        archery: {
            badge: "EVENT 1 OF 5",
            icon: "🎯",
            title: "ARCHERY",
            focus: "Precision & Target Aiming",
            rules: `
                <p>• You have <strong>25 seconds total</strong> to release all <strong>5 precision shots</strong>.</p>
                <p>• Aim crosshair oscillates with crosswinds. Release your arrow when aligned with the bullseye.</p>
                <p>• <strong>Bullseye: 10 pts</strong> | Inner: 8 | Middle: 6 | Outer: 4 | Edge: 2 | Miss: 0</p>
                <p>• Maximum score is <strong>50 points</strong>. Complete all 5 shots before the 25-second round clock expires!</p>
            `,
            controls: [
                `<span class="mo-control-pill"><kbd>SPACE</kbd> or <kbd>CLICK / TAP</kbd> Release Arrow</span>`
            ]
        },
        sprint: {
            badge: "EVENT 2 OF 5",
            icon: "🏃",
            title: "100m SPRINT",
            focus: "Reaction Time & Rhythm Cadence",
            rules: `
                <p>• Listen for the starter signal: <strong>READY</strong> → <strong>SET</strong> → <strong>BANG!</strong></p>
                <p>• False starts add a time penalty! Wait for the green signal.</p>
                <p>• Keep a steady rhythm: tap when the cadence indicator enters the <strong>green sweet spot</strong>.</p>
                <p>• Button mashing stumbles your sprinter! Pure cadence rhythm delivers Olympic gold.</p>
            `,
            controls: [
                `<span class="mo-control-pill"><kbd>SPACE</kbd> or <kbd>CLICK / TAP</kbd> Stride Cadence &amp; Pace</span>`
            ]
        },
        tableTennis: {
            badge: "EVENT 3 OF 5",
            icon: "🏓",
            title: "TABLE TENNIS",
            focus: "Knockout Bracket Tournament",
            rules: `
                <p>• <strong>16-Nation Knockout Tournament:</strong> Round of 16 ➔ Quarter-Finals ➔ Semi-Finals ➔ Final &amp; Bronze Match!</p>
                <p>• <strong>First to 3 Points:</strong> Win 3 points in each match to advance toward Olympic medals.</p>
                <p>• Opponents become progressively tougher in every round (sharper drives &amp; higher consistency).</p>
                <p>• Strike in the glowing hit zone. Semi-final losers battle in the Bronze Medal Match for 3rd place!</p>
            `,
            controls: [
                `<span class="mo-control-pill"><kbd>SPACE</kbd> or <kbd>CLICK / TAP</kbd> Return Shot &amp; Swing Paddle</span>`
            ]
        },
        weightlifting: {
            badge: "EVENT 4 OF 5",
            icon: "🏋️",
            title: "WEIGHTLIFTING",
            focus: "Timing & Barbell Control",
            rules: `
                <p>• Compete across <strong>9 levels</strong> from <strong>140kg to 220kg</strong> (10kg increments).</p>
                <p>• You receive <strong>2 chances</strong> at each weight level. Clear on Chance 1 or Chance 2 to advance.</p>
                <p>• Lock in your hoist when the oscillating needle aligns within the green zone.</p>
                <p>• <strong>Tie-breaker Rule:</strong> When athletes reach the same weight, the athlete with <strong>fewer failed attempts</strong> ranks higher!</p>
            `,
            controls: [
                `<span class="mo-control-pill"><kbd>SPACE</kbd> or <kbd>CLICK / TAP</kbd> Lock Lift &amp; Hoist Barbell</span>`
            ]
        },
        fencing: {
            badge: "EVENT 5 OF 5",
            icon: "🤺",
            title: "FENCING",
            focus: "Decisions & Response Speed",
            rules: `
                <p>• Face off in <strong>10 tactical bouts</strong>. Watch opponent telegraph animation and react instantly:</p>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; margin: 10px 0;">
                    <div style="background: rgba(0, 200, 255, 0.08); border: 1px solid rgba(0, 200, 255, 0.35); border-radius: 8px; padding: 10px; text-align: left;">
                        <strong style="color: #67e8f9; display: block;">🤺 HIGH THRUST</strong>
                        <span style="font-size: 11px; color: #94a3b8; display: block; margin: 2px 0 5px;">Blade aimed high at head</span>
                        <span style="background: #0284c7; color: #fff; padding: 2px 8px; border-radius: 4px; font-weight: 800; font-size: 11px;">PRESS [W] ➔ HIGH PARRY</span>
                    </div>
                    <div style="background: rgba(0, 200, 255, 0.08); border: 1px solid rgba(0, 200, 255, 0.35); border-radius: 8px; padding: 10px; text-align: left;">
                        <strong style="color: #67e8f9; display: block;">🗡️ LOW LUNGE</strong>
                        <span style="font-size: 11px; color: #94a3b8; display: block; margin: 2px 0 5px;">Blade thrust low at body</span>
                        <span style="background: #0284c7; color: #fff; padding: 2px 8px; border-radius: 4px; font-weight: 800; font-size: 11px;">PRESS [S] ➔ LOW PARRY</span>
                    </div>
                    <div style="background: rgba(245, 158, 11, 0.08); border: 1px solid rgba(245, 158, 11, 0.35); border-radius: 8px; padding: 10px; text-align: left;">
                        <strong style="color: #fde047; display: block;">⚔️ SWEEP SLASH</strong>
                        <span style="font-size: 11px; color: #94a3b8; display: block; margin: 2px 0 5px;">Wide arcing blade strike</span>
                        <span style="background: #d97706; color: #fff; padding: 2px 8px; border-radius: 4px; font-weight: 800; font-size: 11px;">PRESS [A] ➔ DODGE BACK</span>
                    </div>
                    <div style="background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.35); border-radius: 8px; padding: 10px; text-align: left;">
                        <strong style="color: #6ee7b7; display: block;">🎯 EXPOSED OPENING</strong>
                        <span style="font-size: 11px; color: #94a3b8; display: block; margin: 2px 0 5px;">Opponent guard dropped</span>
                        <span style="background: #059669; color: #fff; padding: 2px 8px; border-radius: 4px; font-weight: 800; font-size: 11px;">PRESS [D] ➔ RIPOSTE ATTACK</span>
                    </div>
                </div>
                <p>• Fast reaction before time runs out secures Olympic points!</p>
            `,
            controls: [
                `<span class="mo-control-pill"><kbd>W</kbd> High Parry (vs 🤺 High Thrust)</span>`,
                `<span class="mo-control-pill"><kbd>S</kbd> Low Parry (vs 🗡️ Low Lunge)</span>`,
                `<span class="mo-control-pill"><kbd>A</kbd> Dodge (vs ⚔️ Sweep Slash)</span>`,
                `<span class="mo-control-pill"><kbd>D</kbd> Riposte (vs 🎯 Exposed Opening)</span>`
            ]
        }
    };

    const prepareEventIntro = () => {
        const currentEvent = competition.events[competition.currentEventIndex];
        currentEventId = currentEvent.id;
        const info = eventIntros[currentEventId];

        introBadge.textContent = info.badge;
        introIcon.textContent = info.icon;
        introTitle.textContent = info.title;
        introFocus.textContent = info.focus;
        introRules.innerHTML = info.rules;
        introControls.innerHTML = info.controls.join("");

        showScreen("eventIntro");
    };

    btnBeginGameplay.addEventListener("click", () => {
        launchGameplay(currentEventId);
    });

    // -------------------------------------------------------------
    // GAMEPLAY ROUTER & ARENA INITIALIZER
    // -------------------------------------------------------------
    const launchGameplay = (eventId) => {
        showScreen("gameplay");

        // Set HUD
        hudFlag.innerHTML = getFlagImgHtml(competition.playerCountry.code, competition.playerCountry.flag);
        hudCountryName.textContent = competition.playerCountry.name;
        hudEventName.textContent = `EVENT ${competition.currentEventIndex + 1} / 5: ${eventId.toUpperCase()}`;

        // Resize Canvas cleanly based on screen ratio & active event
        const isMobile = window.innerWidth <= 640;
        canvas.width = Math.min(800, window.innerWidth - (isMobile ? 20 : 48));
        if (eventId === "fencing" && isMobile) {
            canvas.height = 200;
        } else if (eventId === "archery" && isMobile) {
            // Utilize mobile screen nicely for archery - prominent target board, zero empty dead space below
            canvas.height = Math.min(460, Math.max(360, window.innerHeight - 230));
        } else if (eventId === "sprint" && isMobile) {
            // Sprint on mobile: 3 running lanes + dedicated reaction bar area below track
            canvas.height = Math.min(350, Math.max(300, window.innerHeight - 340));
        } else if (eventId === "tableTennis" && isMobile) {
            // TT on mobile: Proportioned table fitting screen comfortably
            canvas.height = 360;
        } else if (eventId === "tableTennis") {
            // TT on desktop: Clean tournament arena height
            canvas.height = 380;
        } else if (isMobile) {
            canvas.height = Math.min(320, Math.max(260, window.innerHeight - 340));
        } else {
            canvas.height = Math.min(380, Math.max(280, window.innerHeight - 360));
        }

        switch (eventId) {
            case "archery":
                playArchery();
                break;
            case "sprint":
                playSprint();
                break;
            case "tableTennis":
                playTableTennis();
                break;
            case "weightlifting":
                playWeightlifting();
                break;
            case "fencing":
                playFencing();
                break;
        }
    };

    // -------------------------------------------------------------
    // MINI-GAME 1: ARCHERY (Precision & Accuracy)
    // -------------------------------------------------------------
    const playArchery = () => {
        hudStat1Label.textContent = "SHOTS";
        hudStat1Val.textContent = "0 / 5";
        hudStat2Label.textContent = "POINTS";
        hudStat2Val.textContent = "0 / 50";

        let shotsTaken = 0;
        let totalScore = 0;
        const maxShots = 5;
        let isAiming = true;
        let arrowFlying = false;
        let arrowProgress = 0;
        let arrowTargetX = 0;
        let arrowTargetY = 0;
        const hits = [];

        // 25-second round timer common for all 5 shots
        let roundTimeRemaining = 25.0;
        let isRoundActive = true;

        // Responsive target board geometry scaled to utilize screen nicely
        // Responsive target board & bow geometry scaled to prevent overlap and utilize screen nicely
        const isMobile = window.innerWidth <= 640;
        const bowX = isMobile ? 22 : Math.max(35, Math.min(60, canvas.width * 0.10));
        const bowR = isMobile ? 32 : 48;
        const bowFrontEdge = bowX + bowR; // Rightmost reach of bow

        // Target radius constrained so bow and target never overlap, keeping a clear flight channel
        const availableTargetWidth = canvas.width - bowFrontEdge - (isMobile ? 55 : 110);
        const maxRadiusW = Math.floor(availableTargetWidth * 0.5);
        const maxRadiusH = Math.floor((canvas.height * 0.5) - 46);
        const maxOuterR = Math.min(isMobile ? 108 : 125, Math.max(75, Math.min(maxRadiusW, maxRadiusH)));
        const targetScale = maxOuterR / 122;

        const baseRings = [
            { baseR: 18, pts: 10, color: "#ffd700", label: "BULLSEYE" },
            { baseR: 40, pts: 8, color: "#ff3d57", label: "INNER RING" },
            { baseR: 68, pts: 6, color: "#00c8ff", label: "MIDDLE RING" },
            { baseR: 96, pts: 4, color: "#1e293b", label: "OUTER RING" },
            { baseR: 122, pts: 2, color: "#ffffff", label: "TARGET EDGE" }
        ];
        const rings = baseRings.map((r) => ({
            r: Math.round(r.baseR * targetScale),
            pts: r.pts,
            color: r.color,
            label: r.label
        }));

        const maxOuterRadius = rings[rings.length - 1].r;
        const targetX = canvas.width - maxOuterRadius - (isMobile ? 12 : 32);
        const targetY = canvas.height * 0.5;

        // Aim crosshair motion
        let time = 0;
        let crosshairX = targetX;
        let crosshairY = targetY;

        // UI button for touch
        const fireBtn = document.createElement("button");
        fireBtn.className = "mo-btn mo-btn-gold mo-action-large";
        fireBtn.textContent = "RELEASE ARROW 🏹 (Shot 1/5 • 25s)";
        arenaControls.appendChild(fireBtn);

        const shoot = () => {
            if (!isAiming || arrowFlying || shotsTaken >= maxShots) return;
            isAiming = false;
            arrowFlying = true;
            arrowProgress = 0;
            arrowTargetX = crosshairX;
            arrowTargetY = crosshairY;
        };

        fireBtn.addEventListener("click", shoot);
        canvas.addEventListener("click", shoot);
        activeKeyHandler = (e) => {
            if (e.code === "Space") {
                e.preventDefault();
                shoot();
            }
        };
        window.addEventListener("keydown", activeKeyHandler);

        let lastFrameTime = performance.now();
        const render = () => {
            const now = performance.now();
            const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
            lastFrameTime = now;
            const dtScale = dt * 60;

            time += 0.035 * dtScale;

            // 30s Common Round Countdown Timer
            if (isRoundActive && shotsTaken < maxShots) {
                roundTimeRemaining = Math.max(0, roundTimeRemaining - dt);
                if (roundTimeRemaining <= 0) {
                    roundTimeRemaining = 0;
                    isRoundActive = false;
                    isAiming = false;
                    showToast("TIME'S UP! ARCHERY OVER ⏱️", "#ff3d57");
                    setTimeout(() => {
                        finishEvent("archery", { rawScore: totalScore });
                    }, 1200);
                }
            }

            // Update button label with round timer & shot counter
            if (isAiming) {
                fireBtn.textContent = `RELEASE ARROW 🏹 (Shot ${shotsTaken + 1}/${maxShots} • ${Math.max(1, Math.ceil(roundTimeRemaining))}s)`;
            } else if (arrowFlying) {
                fireBtn.textContent = "ARROW IN FLIGHT...";
            } else if (shotsTaken >= maxShots || roundTimeRemaining <= 0) {
                fireBtn.textContent = "ROUND FINISHED!";
            } else {
                fireBtn.textContent = `NEXT ARROW... (${Math.max(1, Math.ceil(roundTimeRemaining))}s)`;
            }

            // Oscillating crosshair (scaled to target scale)
            if (isAiming) {
                const waveX = (Math.sin(time * 2.2) * 75 + Math.cos(time * 1.1) * 35) * targetScale;
                const waveY = (Math.cos(time * 1.8) * 60 + Math.sin(time * 0.9) * 25) * targetScale;
                crosshairX = targetX + waveX;
                crosshairY = targetY + waveY;
            }

            // Draw Background
            ctx.fillStyle = "#030c1b";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // Archery Range Backdrop Grid / Grass
            ctx.strokeStyle = "rgba(0, 200, 255, 0.06)";
            ctx.lineWidth = 1;
            for (let x = 0; x < canvas.width; x += 40) {
                ctx.beginPath();
                ctx.moveTo(x, 0);
                ctx.lineTo(x, canvas.height);
                ctx.stroke();
            }

            // Target Stand Legs
            ctx.strokeStyle = "#475569";
            ctx.lineWidth = Math.max(3, Math.round(6 * targetScale));
            ctx.beginPath();
            ctx.moveTo(targetX, targetY);
            ctx.lineTo(targetX - 35 * targetScale, targetY + 160 * targetScale);
            ctx.moveTo(targetX, targetY);
            ctx.lineTo(targetX + 35 * targetScale, targetY + 160 * targetScale);
            ctx.stroke();

            // Draw Target Rings from outside in
            for (let i = rings.length - 1; i >= 0; i--) {
                const ring = rings[i];
                ctx.beginPath();
                ctx.arc(targetX, targetY, ring.r, 0, Math.PI * 2);
                ctx.fillStyle = ring.color;
                ctx.fill();
                ctx.strokeStyle = "#0f172a";
                ctx.lineWidth = 2;
                ctx.stroke();
            }

            // Draw Target Center Dot
            ctx.beginPath();
            ctx.arc(targetX, targetY, 4, 0, Math.PI * 2);
            ctx.fillStyle = "#000000";
            ctx.fill();

            // Render Previous Sticking Arrows
            hits.forEach((hit) => {
                ctx.save();
                ctx.fillStyle = "#ffffff";
                ctx.beginPath();
                ctx.arc(hit.x, hit.y, 4, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = "#e2e8f0";
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(hit.x, hit.y);
                ctx.lineTo(hit.x - 22, hit.y + 16);
                ctx.stroke();
                // Fletching
                ctx.fillStyle = "var(--gold)";
                ctx.fillRect(hit.x - 24, hit.y + 14, 6, 6);
                ctx.restore();
            });

            // Flying Arrow Animation
            if (arrowFlying) {
                arrowProgress += 0.08 * dtScale;
                const startX = bowX;
                const startY = canvas.height * 0.65;
                const curX = startX + (arrowTargetX - startX) * arrowProgress;
                const curY = startY + (arrowTargetY - startY) * arrowProgress - Math.sin(arrowProgress * Math.PI) * 40;

                ctx.save();
                ctx.strokeStyle = "#f8fafc";
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(curX - 25, curY + 12);
                ctx.lineTo(curX, curY);
                ctx.stroke();
                ctx.restore();

                if (arrowProgress >= 1) {
                    arrowFlying = false;
                    shotsTaken++;
                    hits.push({ x: arrowTargetX, y: arrowTargetY });

                    // Calculate distance to bullseye
                    const dist = Math.hypot(arrowTargetX - targetX, arrowTargetY - targetY);
                    let awardedPts = 0;
                    let label = "MISS";
                    let color = "#ff3d57";

                    for (const ring of rings) {
                        if (dist <= ring.r) {
                            awardedPts = ring.pts;
                            label = ring.label;
                            color = ring.pts >= 8 ? "var(--gold)" : "var(--cyan)";
                            break;
                        }
                    }

                    totalScore += awardedPts;
                    hudStat1Val.textContent = `${shotsTaken} / ${maxShots}`;
                    hudStat2Val.textContent = `${totalScore} / 50`;
                    showToast(`${label} +${awardedPts}`, color);

                    if (shotsTaken < maxShots && isRoundActive) {
                        setTimeout(() => {
                            if (isRoundActive && roundTimeRemaining > 0) {
                                isAiming = true;
                            }
                        }, 400);
                    } else {
                        // Finished
                        isRoundActive = false;
                        setTimeout(() => {
                            finishEvent("archery", { rawScore: totalScore });
                        }, 1200);
                    }
                }
            }

            // Draw Bow & Archer silhouette on the left
            ctx.save();
            ctx.strokeStyle = "rgba(0, 200, 255, 0.75)";
            ctx.lineWidth = Math.max(3, Math.round(4 * (bowR / 48)));
            ctx.beginPath();
            ctx.arc(bowX, canvas.height * 0.65, bowR, -Math.PI * 0.35, Math.PI * 0.35);
            ctx.stroke();

            // Bowstring
            ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
            ctx.lineWidth = 1.5;
            const topTipY = canvas.height * 0.65 - bowR * Math.sin(Math.PI * 0.35);
            const topTipX = bowX + bowR * Math.cos(Math.PI * 0.35);
            const btmTipY = canvas.height * 0.65 + bowR * Math.sin(Math.PI * 0.35);
            const btmTipX = bowX + bowR * Math.cos(Math.PI * 0.35);
            ctx.beginPath();
            ctx.moveTo(topTipX, topTipY);
            ctx.lineTo(btmTipX, btmTipY);
            ctx.stroke();
            ctx.restore();

            // Draw 30s Common Round Countdown Timer HUD at top of arena
            if (isRoundActive && shotsTaken < maxShots) {
                const timeSec = Math.max(0, roundTimeRemaining);
                const timeDisplay = timeSec.toFixed(1);
                ctx.save();

                const boxW = Math.min(180, canvas.width - 40);
                const boxH = 34;
                const boxX = (canvas.width - boxW) / 2;
                const boxY = 12;

                ctx.fillStyle = "rgba(4, 18, 36, 0.9)";
                ctx.strokeStyle = timeSec <= 5.0 ? "#ef4444" : timeSec <= 10.0 ? "#f59e0b" : "rgba(0, 200, 255, 0.4)";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.roundRect(boxX, boxY, boxW, boxH, 6);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = timeSec <= 5.0 ? "#ef4444" : timeSec <= 10.0 ? "#f59e0b" : "#38bdf8";
                ctx.font = "bold 13px 'Chakra Petch', sans-serif";
                ctx.textAlign = "center";
                ctx.fillText(`⏱️ ROUND TIME: ${timeDisplay}s`, canvas.width / 2, boxY + 22);

                // Progress line (25 seconds total)
                const barW = boxW - 16;
                const barH = 3;
                const barX = boxX + 8;
                const barY = boxY + 28;
                ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
                ctx.fillRect(barX, barY, barW, barH);
                ctx.fillStyle = timeSec <= 5.0 ? "#ef4444" : timeSec <= 10.0 ? "#f59e0b" : "#00e5ff";
                ctx.fillRect(barX, barY, barW * (timeSec / 25.0), barH);

                ctx.restore();
            }

            // Draw Crosshair Sight
            if (isAiming) {
                ctx.save();
                ctx.strokeStyle = "var(--cyan)";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(crosshairX, crosshairY, 18 * targetScale, 0, Math.PI * 2);
                ctx.moveTo(crosshairX - 26 * targetScale, crosshairY);
                ctx.lineTo(crosshairX + 26 * targetScale, crosshairY);
                ctx.moveTo(crosshairX, crosshairY - 26 * targetScale);
                ctx.lineTo(crosshairX, crosshairY + 26 * targetScale);
                ctx.stroke();

                // Glowing center pip
                ctx.fillStyle = "var(--gold)";
                ctx.beginPath();
                ctx.arc(crosshairX, crosshairY, 3, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }

            activeGameLoop = requestAnimationFrame(render);
        };

        render();
    };

    // -------------------------------------------------------------
    // MINI-GAME 2: 100M SPRINT (Reaction & Rhythm)
    // -------------------------------------------------------------
    const playSprint = () => {
        hudStat1Label.textContent = "DISTANCE";
        hudStat1Val.textContent = "0 m / 100 m";
        hudStat2Label.textContent = "TIME";
        hudStat2Val.textContent = "0.00 s";

        let raceState = "WAIT_READY"; // WAIT_READY -> SET -> GO -> RACING -> FINISHED
        let falseStart = false;
        let distance = 0;
        let speed = 0; // Speed in m/s
        let startTime = 0;
        let elapsed = 0;
        let strideCounts = 0;
        let perfectStrides = 0;

        // Anti-mashing / rhythm cadence tracking
        let lastStrideTime = 0;
        let stridedInPass = false;
        let stumbleUntil = 0;
        let hasStarted = false;

        // Rhythm indicator (-1 to 1)
        let rhythmPos = 0;
        let rhythmDir = 1;
        const rhythmSpeed = 0.055;

        // Stride button
        const strideBtn = document.createElement("button");
        strideBtn.className = "mo-btn mo-btn-gold mo-action-large";
        strideBtn.textContent = "WAIT FOR SIGNAL...";
        strideBtn.disabled = true;
        arenaControls.appendChild(strideBtn);

        // Sequence Countdown
        setTimeout(() => {
            raceState = "READY";
            showToast("ON YOUR MARKS!", "var(--silver)");
            setTimeout(() => {
                raceState = "SET";
                showToast("SET...", "var(--gold)");
                const delay = 1000 + Math.random() * 1200;
                setTimeout(() => {
                    if (raceState === "SET") {
                        raceState = "RACING";
                        startTime = performance.now();
                        speed = 4.0; // Initial speed out of starting blocks (m/s)
                        lastStrideTime = performance.now();
                        stridedInPass = false;
                        stumbleUntil = 0;
                        hasStarted = false;
                        rhythmPos = 0;
                        rhythmDir = 1;
                        showToast("BANG! GO!! 🔫", "var(--emerald)");
                        strideBtn.disabled = false;
                        strideBtn.textContent = "STRIDE 🏃";
                    }
                }, delay);
            }, 1200);
        }, 800);

        const handleStride = () => {
            const now = performance.now();
            if (raceState === "SET" || raceState === "READY") {
                // False start!
                falseStart = true;
                showToast("FALSE START! +1.5s PENALTY", "var(--crimson)");
                return;
            }
            if (raceState !== "RACING") return;

            // First stride: Reaction drive out of starting blocks!
            if (!hasStarted) {
                hasStarted = true;
                strideCounts = 1;
                lastStrideTime = now;
                const reactionMs = now - startTime;
                if (reactionMs < 90) {
                    falseStart = true;
                    showToast("ANTICIPATED GUN! +1.5s PENALTY", "var(--crimson)");
                    return;
                }
                if (reactionMs <= 380) {
                    perfectStrides++;
                    speed = Math.min(12.2, speed + 2.8);
                    showToast(`PERFECT START! 🚀 (${Math.round(reactionMs)}ms)`, "var(--gold)");
                } else {
                    speed = Math.min(10.5, speed + 1.4);
                    showToast("GOOD START! 👍", "var(--cyan)");
                }
                return;
            }

            strideCounts++;

            // Anti-mashing / cadence rate limit (160ms limit blocks spam/macros; stridedInPass blocks duplicate hits in one sweep)
            if (now - lastStrideTime < 160 || stridedInPass) {
                stumbleUntil = now + 480;
                speed = Math.max(1.8, speed * 0.4);
                showToast("MASHING! STUMBLED! ⚠️", "var(--crimson)");
                lastStrideTime = now;
                return;
            }

            lastStrideTime = now;
            stridedInPass = true;

            // If still recovering from prior stumble:
            if (now < stumbleUntil) {
                speed = Math.max(1.8, speed * 0.7);
                showToast("STUMBLED! RECOVERING ⚠️", "var(--crimson)");
                return;
            }


            const accuracy = 1 - Math.abs(rhythmPos); // 1 = perfect center

            if (accuracy >= 0.75) {
                perfectStrides++;
                speed = Math.min(12.2, speed + 2.3);
                showToast("PERFECT STRIDE! ⚡", "var(--gold)");
            } else if (accuracy >= 0.45) {
                speed = Math.min(10.5, speed + 1.4);
                showToast("GOOD PACE 👍", "var(--cyan)");
            } else {
                speed = Math.max(1.8, speed - 2.2);
                showToast("OFF BEAT ⚠️", "var(--crimson)");
            }
        };

        strideBtn.addEventListener("click", handleStride);
        canvas.addEventListener("click", handleStride);
        activeKeyHandler = (e) => {
            if (e.code === "Space") {
                e.preventDefault();
                if (e.repeat) return;
                handleStride();
            }
        };
        window.addEventListener("keydown", activeKeyHandler);

        // Pre-simulate sprint finish times for all 15 opponents based on rating
        const sprintOpponents = competition.opponents.map((opp) => {
            const profile = getCountryProfile(opp.code);
            const rating = profile.sprint || 75;
            const delta = (Math.random() + Math.random() + Math.random() - 1.5) * 4.2;
            const simScore = Math.max(45, Math.min(98, Math.round(rating + delta)));
            const sec = 14.35 - ((simScore - 20) / 80) * 4.95;
            const finishTime = Number(Math.max(9.35, Math.min(14.35, sec)).toFixed(2));
            return {
                code: opp.code,
                name: opp.name,
                flag: opp.flag,
                normalizedScore: simScore,
                rawScore: finishTime,
                finishTime,
                metricDisplay: `${finishTime.toFixed(2)} s`,
                isPlayer: false
            };
        });
        sprintOpponents.sort((a, b) => a.finishTime - b.finishTime);
        const topOpp1 = sprintOpponents[0]; // Fastest rival on Lane 1
        const topOpp2 = sprintOpponents[1]; // 2nd Fastest rival on Lane 3

        let oppDist1 = 0;
        let oppDist2 = 0;

        let lastFrameTime = performance.now();
        const render = () => {
            const now = performance.now();
            const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
            lastFrameTime = now;
            const dtScale = dt * 60;

            // Update Rhythm & reset pass at apex (stationary in blocks until gunshot)
            if (raceState === "RACING") {
                rhythmPos += rhythmDir * rhythmSpeed * dtScale;
                if (rhythmPos > 1) { rhythmPos = 1; rhythmDir = -1; stridedInPass = false; }
                if (rhythmPos < -1) { rhythmPos = -1; rhythmDir = 1; stridedInPass = false; }
            } else {
                rhythmPos = 0;
            }

            // Update Race Physics
            if (raceState === "RACING") {
                const isStumbling = now < stumbleUntil;
                const dragRate = isStumbling ? 0.985 : 0.996;
                speed = Math.max(1.5, speed * Math.pow(dragRate, dtScale)); // Natural friction / aerodynamic decay
                distance += (speed / 60) * dtScale; // Speed in m/s converted to meters per frame (at 60 FPS)
                elapsed = (performance.now() - startTime) / 1000 + (falseStart ? 1.5 : 0);

                if (strideBtn && !strideBtn.disabled) {
                    strideBtn.textContent = isStumbling ? "STUMBLED! ⚠️" : "STRIDE 🏃";
                }

                // Top 2 opponents pace according to their projected finish times:
                oppDist1 = Math.min(100, (elapsed / topOpp1.finishTime) * 100);
                oppDist2 = Math.min(100, (elapsed / topOpp2.finishTime) * 100);

                hudStat1Val.textContent = `${Math.min(100, Math.round(distance))} m / 100 m`;
                hudStat2Val.textContent = `${elapsed.toFixed(2)} s`;

                if (distance >= 100) {
                    raceState = "FINISHED";
                    strideBtn.disabled = true;
                    strideBtn.textContent = "FINISHED!";
                    showToast(`FINISH: ${elapsed.toFixed(2)}s! 🏁`, "#ffd700");

                    const rhythmAcc = strideCounts > 0 ? Math.round((perfectStrides / strideCounts) * 100) : 50;
                    setTimeout(() => {
                        finishEvent("sprint", {
                            finishTime: Number(elapsed.toFixed(2)),
                            rhythmAccuracy: rhythmAcc,
                            rawScore: Number(elapsed.toFixed(2))
                        }, sprintOpponents);
                    }, 1400);
                }
            }

            // Layout calculations: Running Track (top) + Cadence Cockpit Panel (strictly below track)
            const reactionAreaH = 68;
            const trackTop = 14;
            const trackBottom = canvas.height - reactionAreaH - 6;
            const trackH = trackBottom - trackTop;
            const laneH = trackH / 3;

            // Draw Track Perimeter / Infield Grass
            ctx.fillStyle = "#1e130b";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // Red Tartan Running Lanes
            ctx.fillStyle = "#a83232";
            ctx.fillRect(0, trackTop, canvas.width, trackH);

            // White Lane Dividers
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 2.5;
            for (let i = 0; i <= 3; i++) {
                ctx.beginPath();
                ctx.moveTo(0, trackTop + i * laneH);
                ctx.lineTo(canvas.width, trackTop + i * laneH);
                ctx.stroke();
            }

            // Track Distance markers passing by
            const trackOffset = (distance * 25) % 100;
            ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
            ctx.lineWidth = 1.5;
            for (let x = -trackOffset; x < canvas.width; x += 100) {
                ctx.beginPath();
                ctx.moveTo(x, trackTop);
                ctx.lineTo(x, trackBottom);
                ctx.stroke();
            }

            // Finish Line Ribbon (rushes from right towards runner as distance approaches 100)
            if (distance >= 75) {
                const finishX = 140 + (100 - distance) * 24;
                if (finishX <= canvas.width + 30 && finishX >= -50) {
                    ctx.save();
                    // Glow backdrop
                    ctx.strokeStyle = "rgba(0, 230, 118, 0.4)";
                    ctx.lineWidth = 10;
                    ctx.beginPath();
                    ctx.moveTo(finishX, trackTop);
                    ctx.lineTo(finishX, trackBottom);
                    ctx.stroke();

                    // Solid Green Finish Line
                    ctx.strokeStyle = "#00e676";
                    ctx.lineWidth = 4;
                    ctx.beginPath();
                    ctx.moveTo(finishX, trackTop);
                    ctx.lineTo(finishX, trackBottom);
                    ctx.stroke();

                    // White Checkered Hash Marks
                    ctx.strokeStyle = "#ffffff";
                    ctx.lineWidth = 4;
                    ctx.setLineDash([6, 6]);
                    ctx.beginPath();
                    ctx.moveTo(finishX, trackTop);
                    ctx.lineTo(finishX, trackBottom);
                    ctx.stroke();

                    // "FINISH" Marker Flag
                    ctx.fillStyle = "#00e676";
                    ctx.font = "bold 11px sans-serif";
                    ctx.textAlign = "center";
                    ctx.fillText("FINISH 🏁", finishX, Math.max(12, trackTop - 3));
                    ctx.restore();
                }
            }

            // Draw Runners (Lane 1: Opponent 1, Lane 2: Player, Lane 3: Opponent 2)
            const rScale = Math.min(1.0, Math.max(0.72, laneH / 80));
            const drawRunner = (x, y, jerseyColor, isPlayer = false, flag = "", countryName = "") => {
                ctx.save();

                // 1. Head (Realistic skin tone with clear outline)
                const skinColor = isPlayer ? "#fed7aa" : "#e2e8f0";
                ctx.fillStyle = skinColor;
                ctx.beginPath();
                ctx.arc(x, y - (20 * rScale), 9 * rScale, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = "#0f172a";
                ctx.lineWidth = 1.5;
                ctx.stroke();

                // Headband
                ctx.fillStyle = isPlayer ? "#00c8ff" : "#f59e0b";
                ctx.fillRect(x - 8 * rScale, y - 26 * rScale, 16 * rScale, 4 * rScale);

                // 2. Torso / Athletic Singlet
                ctx.fillStyle = jerseyColor;
                ctx.beginPath();
                ctx.roundRect(x - 8 * rScale, y - 9 * rScale, 16 * rScale, 20 * rScale, 3);
                ctx.fill();
                ctx.strokeStyle = "#ffffff";
                ctx.lineWidth = 1;
                ctx.stroke();

                // 3. Cadence-animated Pumping Arms
                const speedVisual = Math.min(1.5, Math.max(0.3, speed / 8));
                const isStumblingRunner = isPlayer && now < stumbleUntil;
                const armSwing = Math.sin(performance.now() * 0.018 * (speedVisual + 0.5)) * (13 * rScale);
                ctx.strokeStyle = skinColor;
                ctx.lineWidth = 3 * rScale;
                ctx.lineCap = "round";
                // Left arm
                ctx.beginPath();
                ctx.moveTo(x - 6 * rScale, y - 4 * rScale);
                ctx.lineTo(x + armSwing, y + 4 * rScale);
                ctx.stroke();
                // Right arm
                ctx.beginPath();
                ctx.moveTo(x + 6 * rScale, y - 4 * rScale);
                ctx.lineTo(x - armSwing, y + 4 * rScale);
                ctx.stroke();

                // 4. Running Shorts & Legs
                const legSwing = Math.sin(performance.now() * 0.018 * (speedVisual + 0.5)) * (15 * rScale);
                ctx.fillStyle = isPlayer ? "#0284c7" : "#334155";
                ctx.fillRect(x - 6 * rScale, y + 11 * rScale, 12 * rScale, 7 * rScale);

                ctx.strokeStyle = skinColor;
                ctx.lineWidth = 3.5 * rScale;
                // Front leg
                ctx.beginPath();
                ctx.moveTo(x - 3 * rScale, y + 18 * rScale);
                ctx.lineTo(x + legSwing, y + 30 * rScale);
                ctx.stroke();
                // Back leg
                ctx.beginPath();
                ctx.moveTo(x + 3 * rScale, y + 18 * rScale);
                ctx.lineTo(x - legSwing, y + 30 * rScale);
                ctx.stroke();

                // Sprint Spikes / Shoes
                ctx.fillStyle = "#ffd700";
                ctx.fillRect(x + legSwing - 4 * rScale, y + 29 * rScale, 8 * rScale, 3 * rScale);
                ctx.fillRect(x - legSwing - 4 * rScale, y + 29 * rScale, 8 * rScale, 3 * rScale);

                // Flag & Name Banner above runner
                ctx.fillStyle = isPlayer ? "#38bdf8" : "#cbd5e1";
                ctx.font = isPlayer ? "bold 11px sans-serif" : "600 10px sans-serif";
                ctx.textAlign = "center";
                const label = isPlayer ? `${flag} ${countryName} (YOU)` : `${flag} ${countryName}`;
                ctx.fillText(label, x, y - (29 * rScale));

                ctx.restore();
            };

            const playerX = 140;
            // Relative position strictly determined by time/distance difference
            const oppX1 = 140 + (oppDist1 - distance) * 7.5;
            const oppX2 = 140 + (oppDist2 - distance) * 7.5;

            const lane1Y = Math.round(trackTop + laneH * 0.5);
            const lane2Y = Math.round(trackTop + laneH * 1.5);
            const lane3Y = Math.round(trackTop + laneH * 2.5);

            const isStumblingPlayer = now < stumbleUntil;
            const stumbleWobble = isStumblingPlayer ? Math.sin(now * 0.05) * 6 : 0;
            drawRunner(oppX1, lane1Y, "#475569", false, topOpp1.flag, topOpp1.name);
            drawRunner(playerX + stumbleWobble, lane2Y, "#00c8ff", true, competition.playerCountry.flag, competition.playerCountry.name);
            drawRunner(oppX2, lane3Y, "#334155", false, topOpp2.flag, topOpp2.name);

            // =========================================================
            // CADENCE REACTION COCKPIT (Strictly BELOW running track)
            // =========================================================
            ctx.save();
            const panelY = trackBottom + 2;
            const panelH = canvas.height - panelY;

            // Sleek Dark Cockpit Background
            ctx.fillStyle = "rgba(4, 14, 28, 0.96)";
            ctx.fillRect(0, panelY, canvas.width, panelH);

            // Glowing Metallic Separator Curb
            ctx.strokeStyle = "rgba(0, 200, 255, 0.4)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, panelY);
            ctx.lineTo(canvas.width, panelY);
            ctx.stroke();

            // Cadence Reaction Bar
            const barW = Math.min(340, canvas.width - 40);
            const barH = 22;
            const barX = (canvas.width - barW) / 2;
            const barY = panelY + 10;

            // Bar background
            ctx.fillStyle = "rgba(2, 8, 18, 0.9)";
            ctx.strokeStyle = "rgba(0, 200, 255, 0.35)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(barX, barY, barW, barH, 5);
            ctx.fill();
            ctx.stroke();

            // Center Sweet Spot (Green)
            const sweetSpotW = 54;
            ctx.fillStyle = "rgba(0, 230, 118, 0.45)";
            ctx.fillRect(barX + (barW - sweetSpotW) / 2, barY + 2, sweetSpotW, barH - 4);

            // Moving Rhythm Indicator (Yellow Pill)
            const indicatorX = barX + barW / 2 + (rhythmPos * (barW / 2 - 12));
            ctx.fillStyle = "#ffd700";
            ctx.beginPath();
            ctx.roundRect(indicatorX - 6, barY + 2, 12, barH - 4, 3);
            ctx.fill();

            // Label
            ctx.fillStyle = "#94a3b8";
            ctx.font = "bold 10px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("CADENCE RHYTHM • TAP ON GREEN SWEET SPOT", canvas.width / 2, barY + barH + 14);
            ctx.restore();

            activeGameLoop = requestAnimationFrame(render);
        };

        render();
    };

    // -------------------------------------------------------------
    // MINI-GAME 3: TABLE TENNIS (16-Nation Knockout Tournament)
    // -------------------------------------------------------------
    const playTableTennis = () => {
        const getRating = (code) => {
            const p = getCountryProfile(code);
            return (p && p.tableTennis) ? p.tableTennis : 75;
        };

        // Simulates an AI vs AI match weighted probabilistically by rating
        const simulateAIMatch = (teamA, teamB) => {
            const rA = getRating(teamA.code);
            const rB = getRating(teamB.code);
            const probA = 1 / (1 + Math.pow(10, (rB - rA) / 26));
            return Math.random() < probA
                ? { winner: teamA, loser: teamB }
                : { winner: teamB, loser: teamA };
        };

        const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5);

        // Sort all 15 opponents by TT rating
        const sortedOpps = [...competition.opponents].sort((a, b) => getRating(b.code) - getRating(a.code));

        // Draw Player's R16 opponent randomly from lower/mid seeds (index 8 to 14) so it's not always New Zealand
        const lowerSeeds = sortedOpps.slice(8);
        const oppR16 = lowerSeeds[Math.floor(Math.random() * lowerSeeds.length)];

        // Remaining 14 opponents distributed across tournament bracket
        const remaining = sortedOpps.filter((o) => o.code !== oppR16.code);
        const top4 = shuffle(remaining.slice(0, 4));
        const mids = shuffle(remaining.slice(4, 9));
        const rest = shuffle(remaining.slice(9));

        // Upper Half - Quarter 1: Match 2 (winner faces Player in QF if Player wins R16)
        const m2 = simulateAIMatch(top4[0], mids[0]);
        const oppQF = m2.winner;
        const r16Loser_m2 = m2.loser;

        // Upper Half - Quarter 2: Match 3 & Match 4 (winner of QF 2 faces Player in SF)
        const m3 = simulateAIMatch(top4[1], rest[0]);
        const m4 = simulateAIMatch(mids[1], mids[2]);
        const qf2 = simulateAIMatch(m3.winner, m4.winner);
        const oppSF = qf2.winner;
        const qfLoser_q2 = qf2.loser;
        const r16Loser_m3 = m3.loser;
        const r16Loser_m4 = m4.loser;

        // Lower Half - Quarter 3 & Quarter 4 (produces Finalist and Bronze Match opponent)
        const m5 = simulateAIMatch(top4[2], rest[1]);
        const m6 = simulateAIMatch(mids[3], mids[4]);
        const qf3 = simulateAIMatch(m5.winner, m6.winner);
        const r16Loser_m5 = m5.loser;
        const r16Loser_m6 = m6.loser;

        const m7 = simulateAIMatch(top4[3], rest[2]);
        const m8 = simulateAIMatch(rest[3], rest[4]);
        const qf4 = simulateAIMatch(m7.winner, m8.winner);
        const r16Loser_m7 = m7.loser;
        const r16Loser_m8 = m8.loser;

        // Lower Half Semi-Final 2:
        const sf2 = simulateAIMatch(qf3.winner, qf4.winner);
        const oppFinal = sf2.winner;
        const oppBronze = sf2.loser;
        const qfLoser_q3 = qf3.loser;
        const qfLoser_q4 = qf4.loser;

        let currentStage = "R16"; // "R16" -> "QF" -> "SF" -> "FINAL" or "BRONZE"
        let currentOpp = oppR16;
        let playerScore = 0;
        let oppScore = 0;
        const TARGET_POINTS = 3;

        let totalPlayerReturns = 0;
        let currentPointRally = 0;
        let lastHitWasPerfect = false;

        // Stage configurations (increased difficulty by 1 notch)
        const STAGE_CONFIG = {
            R16: {
                title: "ROUND OF 16",
                badge: "ROUND OF 16",
                baseSpeed: 0.0185,
                getMissChance: (rally) => rally <= 1 ? 0.15 : (rally === 2 ? 0.30 : 0.48),
                perfectBonus: 0.20
            },
            QF: {
                title: "QUARTER-FINALS",
                badge: "QUARTER-FINALS",
                baseSpeed: 0.022,
                getMissChance: (rally) => rally <= 1 ? 0.09 : (rally === 2 ? 0.20 : 0.36),
                perfectBonus: 0.16
            },
            SF: {
                title: "SEMI-FINALS",
                badge: "SEMI-FINALS",
                baseSpeed: 0.0255,
                getMissChance: (rally) => rally <= 1 ? 0.05 : (rally === 2 ? 0.12 : (rally === 3 ? 0.20 : 0.32)),
                perfectBonus: 0.13
            },
            BRONZE: {
                title: "BRONZE MEDAL MATCH",
                badge: "BRONZE MATCH",
                baseSpeed: 0.0245,
                getMissChance: (rally) => rally <= 1 ? 0.06 : (rally === 2 ? 0.13 : (rally === 3 ? 0.22 : 0.33)),
                perfectBonus: 0.13
            },
            FINAL: {
                title: "GOLD MEDAL FINAL",
                badge: "GOLD FINAL",
                baseSpeed: 0.0285,
                getMissChance: (rally) => rally <= 1 ? 0.03 : (rally === 2 ? 0.08 : (rally === 3 ? 0.14 : 0.24)),
                perfectBonus: 0.10
            }
        };

        const updateHud = () => {
            const cfg = STAGE_CONFIG[currentStage];
            hudStat1Label.textContent = "ROUND";
            hudStat1Val.textContent = cfg.badge;
            hudStat2Label.textContent = "MATCH SCORE";
            hudStat2Val.textContent = `${playerScore} - ${oppScore}`;
        };
        updateHud();

        // Ball 3D state
        let ball = { x: 0, y: 0, z: 0.1, vx: 0.015, vy: 0, vz: 0.018 };
        let ballState = "TOWARD_PLAYER"; // TOWARD_PLAYER, TOWARD_OPPONENT, BOT_MISSED, POINT_OVER
        let rallySpeedMult = 1.0;
        let pointActive = true;
        let botPaddleX = 0; // Relative offset from cx (-0.38 to 0.38)

        const swingBtn = document.createElement("button");
        swingBtn.className = "mo-btn mo-btn-gold mo-action-large";
        swingBtn.textContent = "RETURN BALL 🏓";
        arenaControls.appendChild(swingBtn);

        const serveBall = () => {
            const cfg = STAGE_CONFIG[currentStage];
            currentPointRally = 0;
            rallySpeedMult = 1.0;
            lastHitWasPerfect = false;
            botPaddleX = 0;
            ball = {
                x: (Math.random() - 0.5) * 0.3,
                y: 0.1,
                z: 0.12,
                vx: (Math.random() - 0.5) * 0.018,
                vy: -0.015,
                vz: cfg.baseSpeed
            };
            ballState = "TOWARD_PLAYER";
            pointActive = true;
            swingBtn.disabled = false;
        };

        const handlePointWonByPlayer = () => {
            if (!pointActive) return;
            pointActive = false;
            ballState = "POINT_OVER";
            playerScore++;
            updateHud();
            showToast(`POINT TO YOU! (${playerScore}-${oppScore}) 🏓`, "#10b981");

            if (playerScore >= TARGET_POINTS) {
                handleMatchWon();
            } else {
                setTimeout(serveBall, 1200);
            }
        };

        const handlePointWonByOpponent = () => {
            if (!pointActive) return;
            pointActive = false;
            ballState = "POINT_OVER";
            oppScore++;
            updateHud();
            showToast(`POINT TO ${currentOpp.name}! (${playerScore}-${oppScore}) ❌`, "#ef4444");

            if (oppScore >= TARGET_POINTS) {
                handleMatchLost();
            } else {
                setTimeout(serveBall, 1200);
            }
        };

        const handleMatchWon = () => {
            swingBtn.disabled = true;
            if (currentStage === "R16") {
                showToast("ROUND OF 16 WON! ADVANCING TO QUARTER-FINALS ➔", "#ffd700");
                setTimeout(() => {
                    currentStage = "QF";
                    currentOpp = oppQF;
                    playerScore = 0;
                    oppScore = 0;
                    updateHud();
                    serveBall();
                }, 1800);
            } else if (currentStage === "QF") {
                showToast("QUARTER-FINALS WON! ADVANCING TO SEMI-FINALS ➔", "#ffd700");
                setTimeout(() => {
                    currentStage = "SF";
                    currentOpp = oppSF;
                    playerScore = 0;
                    oppScore = 0;
                    updateHud();
                    serveBall();
                }, 1800);
            } else if (currentStage === "SF") {
                showToast("SEMI-FINALS WON! ADVANCING TO GOLD MEDAL FINAL! 🥇", "#ffd700");
                setTimeout(() => {
                    currentStage = "FINAL";
                    currentOpp = oppFinal;
                    playerScore = 0;
                    oppScore = 0;
                    updateHud();
                    serveBall();
                }, 1800);
            } else if (currentStage === "FINAL") {
                showToast("OLYMPIC CHAMPION! 🥇 GOLD MEDAL WON!!", "#ffd700");
                concludeTournament(1);
            } else if (currentStage === "BRONZE") {
                showToast("BRONZE MEDAL SECURED! 🥉", "#cd7f32");
                concludeTournament(3);
            }
        };

        const handleMatchLost = () => {
            swingBtn.disabled = true;
            if (currentStage === "R16") {
                showToast(`ROUND OF 16 DEFEAT (${playerScore}-${oppScore})`, "#ef4444");
                concludeTournament(10);
            } else if (currentStage === "QF") {
                showToast(`QUARTER-FINAL DEFEAT (${playerScore}-${oppScore})`, "#ef4444");
                concludeTournament(6);
            } else if (currentStage === "SF") {
                showToast("SEMI-FINAL DEFEAT! MOVING TO BRONZE MEDAL MATCH 🥉", "#f59e0b");
                setTimeout(() => {
                    currentStage = "BRONZE";
                    currentOpp = oppBronze;
                    playerScore = 0;
                    oppScore = 0;
                    updateHud();
                    serveBall();
                }, 1800);
            } else if (currentStage === "FINAL") {
                showToast(`SILVER MEDALIST! 🥈 (${playerScore}-${oppScore})`, "#e0e8f0");
                concludeTournament(2);
            } else if (currentStage === "BRONZE") {
                showToast(`4TH PLACE FINISH (${playerScore}-${oppScore})`, "#94a3b8");
                concludeTournament(4);
            }
        };

        const concludeTournament = (playerRank) => {
            setTimeout(() => {
                const assigned = new Map();

                if (playerRank === 1) {
                    // Player won Gold
                    assigned.set(competition.playerCountry.code, 1);
                    assigned.set(oppFinal.code, 2);
                    const bm = simulateAIMatch(oppSF, oppBronze);
                    assigned.set(bm.winner.code, 3);
                    assigned.set(bm.loser.code, 4);

                    const qfLosers = [oppQF, qfLoser_q2, qfLoser_q3, qfLoser_q4]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    qfLosers.forEach((team, idx) => assigned.set(team.code, 5 + idx));

                    const r16Losers = [oppR16, r16Loser_m2, r16Loser_m3, r16Loser_m4, r16Loser_m5, r16Loser_m6, r16Loser_m7, r16Loser_m8]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    r16Losers.forEach((team, idx) => assigned.set(team.code, 9 + idx));
                } else if (playerRank === 2) {
                    // Player won Silver
                    assigned.set(oppFinal.code, 1);
                    assigned.set(competition.playerCountry.code, 2);
                    const bm = simulateAIMatch(oppSF, oppBronze);
                    assigned.set(bm.winner.code, 3);
                    assigned.set(bm.loser.code, 4);

                    const qfLosers = [oppQF, qfLoser_q2, qfLoser_q3, qfLoser_q4]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    qfLosers.forEach((team, idx) => assigned.set(team.code, 5 + idx));

                    const r16Losers = [oppR16, r16Loser_m2, r16Loser_m3, r16Loser_m4, r16Loser_m5, r16Loser_m6, r16Loser_m7, r16Loser_m8]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    r16Losers.forEach((team, idx) => assigned.set(team.code, 9 + idx));
                } else if (playerRank === 3) {
                    // Player won Bronze match
                    const gm = simulateAIMatch(oppSF, oppFinal);
                    assigned.set(gm.winner.code, 1);
                    assigned.set(gm.loser.code, 2);
                    assigned.set(competition.playerCountry.code, 3);
                    assigned.set(oppBronze.code, 4);

                    const qfLosers = [oppQF, qfLoser_q2, qfLoser_q3, qfLoser_q4]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    qfLosers.forEach((team, idx) => assigned.set(team.code, 5 + idx));

                    const r16Losers = [oppR16, r16Loser_m2, r16Loser_m3, r16Loser_m4, r16Loser_m5, r16Loser_m6, r16Loser_m7, r16Loser_m8]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    r16Losers.forEach((team, idx) => assigned.set(team.code, 9 + idx));
                } else if (playerRank === 4) {
                    // Player lost Bronze match
                    const gm = simulateAIMatch(oppSF, oppFinal);
                    assigned.set(gm.winner.code, 1);
                    assigned.set(gm.loser.code, 2);
                    assigned.set(oppBronze.code, 3);
                    assigned.set(competition.playerCountry.code, 4);

                    const qfLosers = [oppQF, qfLoser_q2, qfLoser_q3, qfLoser_q4]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    qfLosers.forEach((team, idx) => assigned.set(team.code, 5 + idx));

                    const r16Losers = [oppR16, r16Loser_m2, r16Loser_m3, r16Loser_m4, r16Loser_m5, r16Loser_m6, r16Loser_m7, r16Loser_m8]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    r16Losers.forEach((team, idx) => assigned.set(team.code, 9 + idx));
                } else if (playerRank <= 8) {
                    // Player lost in Quarter-Finals
                    const sf1 = simulateAIMatch(oppQF, oppSF);
                    const gm = simulateAIMatch(sf1.winner, oppFinal);
                    const bm = simulateAIMatch(sf1.loser, oppBronze);
                    assigned.set(gm.winner.code, 1);
                    assigned.set(gm.loser.code, 2);
                    assigned.set(bm.winner.code, 3);
                    assigned.set(bm.loser.code, 4);

                    const qfLosers = [competition.playerCountry, qfLoser_q2, qfLoser_q3, qfLoser_q4]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    qfLosers.forEach((team, idx) => assigned.set(team.code, 5 + idx));

                    const r16Losers = [oppR16, r16Loser_m2, r16Loser_m3, r16Loser_m4, r16Loser_m5, r16Loser_m6, r16Loser_m7, r16Loser_m8]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    r16Losers.forEach((team, idx) => assigned.set(team.code, 9 + idx));
                } else {
                    // Player lost in Round of 16
                    const qf1 = simulateAIMatch(oppR16, oppQF);
                    const sf1 = simulateAIMatch(qf1.winner, oppSF);
                    const gm = simulateAIMatch(sf1.winner, oppFinal);
                    const bm = simulateAIMatch(sf1.loser, oppBronze);
                    assigned.set(gm.winner.code, 1);
                    assigned.set(gm.loser.code, 2);
                    assigned.set(bm.winner.code, 3);
                    assigned.set(bm.loser.code, 4);

                    const qfLosers = [qf1.loser, qfLoser_q2, qfLoser_q3, qfLoser_q4]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    qfLosers.forEach((team, idx) => assigned.set(team.code, 5 + idx));

                    const r16Losers = [competition.playerCountry, r16Loser_m2, r16Loser_m3, r16Loser_m4, r16Loser_m5, r16Loser_m6, r16Loser_m7, r16Loser_m8]
                        .sort((a, b) => getRating(b.code) - getRating(a.code));
                    r16Losers.forEach((team, idx) => assigned.set(team.code, 9 + idx));
                }

                const getScoreForRank = (rank) => {
                    if (rank === 1) return { score: 100, text: "🥇 Gold Champion" };
                    if (rank === 2) return { score: 92, text: "🥈 Silver Finalist" };
                    if (rank === 3) return { score: 86, text: "🥉 Bronze Winner" };
                    if (rank === 4) return { score: 80, text: "4th Place (Semi-Finals)" };
                    if (rank <= 8) return { score: Math.max(68, 76 - (rank - 5) * 2), text: "Quarter-Finalist" };
                    return { score: Math.max(40, 54 - (rank - 9) * 2), text: "Round of 16" };
                };

                const simOpponents = competition.opponents.map((opp) => {
                    const r = assigned.get(opp.code) || 12;
                    const meta = getScoreForRank(r);
                    return {
                        code: opp.code,
                        name: opp.name,
                        flag: opp.flag,
                        knockoutRank: r,
                        normalizedScore: meta.score,
                        rawScore: meta.score,
                        metricDisplay: meta.text,
                        isPlayer: false
                    };
                });

                const actualPlayerRank = assigned.get(competition.playerCountry.code) || playerRank;
                const playerMeta = getScoreForRank(actualPlayerRank);

                finishEvent("tableTennis", {
                    knockoutRank: actualPlayerRank,
                    stageName: playerMeta.text,
                    rawScore: playerMeta.score
                }, simOpponents);
            }, 1200);
        };

        const handleSwing = () => {
            if (!pointActive || ballState !== "TOWARD_PLAYER") return;

            // Check if ball is inside the hit zone (z between 0.72 and 0.95)
            if (ball.z >= 0.72 && ball.z <= 0.95) {
                totalPlayerReturns++;
                currentPointRally++;
                const timingDiff = Math.abs(ball.z - 0.835);
                let hitQuality = "GOOD RETURN! 🏓";
                let hitColor = "#00c8ff";
                lastHitWasPerfect = false;

                if (timingDiff <= 0.05) {
                    hitQuality = "PERFECT DRIVE! 🔥";
                    hitColor = "#ffd700";
                    lastHitWasPerfect = true;
                }

                showToast(hitQuality, hitColor, true);

                // Drive ball back across table
                rallySpeedMult = Math.min(1.85, rallySpeedMult + 0.08);
                const cfg = STAGE_CONFIG[currentStage];
                ballState = "TOWARD_OPPONENT";
                ball.vz = -cfg.baseSpeed * rallySpeedMult * 1.25;
                ball.vx = (Math.random() - 0.5) * 0.024;
            } else if (ball.z < 0.72) {
                showToast("TOO EARLY! ❌", "#ef4444", true);
            }
        };

        swingBtn.addEventListener("click", handleSwing);
        canvas.addEventListener("click", handleSwing);
        activeKeyHandler = (e) => {
            if (e.code === "Space") {
                e.preventDefault();
                handleSwing();
            }
        };
        window.addEventListener("keydown", activeKeyHandler);

        serveBall();

        let lastFrameTime = performance.now();
        const render = () => {
            const now = performance.now();
            const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
            lastFrameTime = now;
            const dtScale = dt * 60;

            // Update physics
            ball.x += ball.vx * dtScale;
            ball.z += ball.vz * dtScale;
            ball.y = Math.sin(ball.z * Math.PI * 2) * 0.28; // Bounce arc

            // Opponent defensive reaction
            if (pointActive && ballState === "TOWARD_OPPONENT" && ball.z <= 0.12) {
                const cfg = STAGE_CONFIG[currentStage];
                const missChance = cfg.getMissChance(currentPointRally) + (lastHitWasPerfect ? cfg.perfectBonus : 0);

                if (Math.random() < missChance) {
                    // Bot error - point to player!
                    ballState = "BOT_MISSED";
                    ball.vz = -0.028;
                    ball.vx = (Math.random() - 0.5) * 0.035;
                    ball.vy = -0.04;
                    setTimeout(handlePointWonByPlayer, 350);
                } else {
                    // Bot clean return
                    ballState = "TOWARD_PLAYER";
                    ball.vz = cfg.baseSpeed * rallySpeedMult;
                    ball.vx = (Math.random() - 0.5) * 0.022;
                }
            }

            // Player misses ball
            if (pointActive && ballState === "TOWARD_PLAYER" && ball.z > 1.05) {
                handlePointWonByOpponent();
            }

            // Background
            ctx.fillStyle = "#040d1a";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            const cx = canvas.width / 2;

            // Top Broadcast Scoreboard Banner
            const scoreBarW = Math.min(440, canvas.width - 24);
            const scoreBarH = 46;
            const scoreBarY = 8;
            ctx.fillStyle = "rgba(4, 18, 36, 0.92)";
            ctx.strokeStyle = "#ffd700";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(cx - scoreBarW / 2, scoreBarY, scoreBarW, scoreBarH, 8);
            ctx.fill();
            ctx.stroke();

            // Match header
            ctx.fillStyle = "#ffd700";
            ctx.font = "bold 11px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(`${STAGE_CONFIG[currentStage].title} • FIRST TO 3 POINTS`, cx, scoreBarY + 16);

            // Score details
            ctx.fillStyle = "#ffffff";
            ctx.font = "bold 15px sans-serif";
            ctx.fillText(`${competition.playerCountry.flag} ${competition.playerCountry.name}  ${playerScore}  :  ${oppScore}  ${currentOpp.name} ${currentOpp.flag}`, cx, scoreBarY + 36);

            // Perspective depth projection helper (near player side is wider and longer)
            const proj = (z) => z / (1 + (1 - z) * 0.55);

            // Table geometry (Player's near side is properly longer and wider in 3D perspective)
            const topY = scoreBarY + scoreBarH + 28;
            const botY = canvas.height - 30;
            const tableH = botY - topY;

            const botW = Math.min(520, Math.max(300, canvas.width * (canvas.width <= 640 ? 0.86 : 0.72)));
            const topW = Math.round(botW * 0.46);

            // Opponent bat tracking (Stays at center ready position when point is won, lost, or not in active rally)
            let botTarget = 0;
            if (pointActive && ballState === "TOWARD_OPPONENT") {
                botTarget = Math.max(-0.35, Math.min(0.35, ball.x));
            } else {
                botTarget = 0;
            }
            botPaddleX += (botTarget - botPaddleX) * Math.min(1, 0.18 * dtScale);
            botPaddleX = Math.max(-0.38, Math.min(0.38, botPaddleX));

            // Opponent Silhouette across table
            const oppX = cx + botPaddleX * (topW * 0.4);
            const oppY = topY - 12;

            ctx.fillStyle = "#fed7aa";
            ctx.beginPath();
            ctx.arc(oppX, oppY - 10, 7, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = "#0284c7";
            ctx.beginPath();
            ctx.roundRect(oppX - 9, oppY - 3, 18, 12, 3);
            ctx.fill();

            ctx.fillStyle = "#94a3b8";
            ctx.font = "bold 10px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(`${currentOpp.flag} ${currentOpp.name}`, oppX, oppY - 20);

            // Red dot representing opponent TT bat (strictly clamped on table, stays centered on point win/loss)
            const oppBatX = cx + botPaddleX * (topW * 0.75);
            ctx.fillStyle = "#ef4444";
            ctx.beginPath();
            ctx.arc(oppBatX, topY - 3, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.5;
            ctx.stroke();

            // Table trapezoid
            ctx.fillStyle = "#0c4a6e"; // Classic Olympic blue table
            ctx.beginPath();
            ctx.moveTo(cx - topW / 2, topY);
            ctx.lineTo(cx + topW / 2, topY);
            ctx.lineTo(cx + botW / 2, botY);
            ctx.lineTo(cx - botW / 2, botY);
            ctx.closePath();
            ctx.fill();

            // White table border
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 3.5;
            ctx.stroke();

            // Center dividing line
            ctx.beginPath();
            ctx.moveTo(cx, topY);
            ctx.lineTo(cx, botY);
            ctx.lineWidth = 2;
            ctx.stroke();

            // Net positioned at genuine 3D perspective midpoint (z = 0.5)
            // Near player side occupies ~60% of vertical depth, far opponent side occupies ~40%
            const netZ = proj(0.5);
            const netY = topY + tableH * netZ;
            const netW = topW + (botW - topW) * netZ + 18;
            const netH = 18;

            ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
            ctx.fillRect(cx - netW / 2, netY, netW, 3);

            ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 2;
            ctx.strokeRect(cx - netW / 2, netY - netH, netW, netH);
            ctx.fillRect(cx - netW / 2, netY - netH, netW, netH);

            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(cx - netW / 2 - 3, netY - netH);
            ctx.lineTo(cx + netW / 2 + 3, netY - netH);
            ctx.stroke();

            // Hit Zone indicator in player court (z = 0.835 in perspective)
            const hitZoneZ = proj(0.835);
            const hitZoneY = topY + tableH * hitZoneZ;
            const hitZoneW = topW + (botW - topW) * hitZoneZ;
            ctx.save();
            const isOptimalHitWindow = ballState === "TOWARD_PLAYER" && ball.z >= 0.72 && ball.z <= 0.95;
            ctx.strokeStyle = isOptimalHitWindow ? "#ffd700" : "rgba(0, 200, 255, 0.4)";
            ctx.lineWidth = isOptimalHitWindow ? 4 : 2.5;
            if (isOptimalHitWindow) {
                ctx.shadowColor = "#ffd700";
                ctx.shadowBlur = 10;
            }
            ctx.beginPath();
            ctx.ellipse(cx, hitZoneY, hitZoneW * 0.38, 16, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();

            // Project ball coordinates to screen with perspective depth foreshortening
            const ballProjZ = proj(ball.z);
            const bounceArc = Math.sin(ball.z * Math.PI) * 38;
            const screenBallY = topY + tableH * ballProjZ - bounceArc;
            const currentW = topW + (botW - topW) * ballProjZ;
            const screenBallX = cx + ball.x * (currentW * 0.8);
            const ballRadius = Math.max(5, 5 + ballProjZ * 7);

            // Ball shadow on table
            ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
            ctx.beginPath();
            ctx.ellipse(screenBallX, topY + tableH * ballProjZ, ballRadius * 1.1, ballRadius * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();

            // Ball (Bright orange ping-pong)
            ctx.fillStyle = "#ff9800";
            ctx.beginPath();
            ctx.arc(screenBallX, screenBallY, ballRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#fff3e0";
            ctx.lineWidth = 1.5;
            ctx.stroke();

            activeGameLoop = requestAnimationFrame(render);
        };

        render();
    };

    // -------------------------------------------------------------
    // MINI-GAME 4: WEIGHTLIFTING (Timing & Barbell Control)
    // -------------------------------------------------------------
    const playWeightlifting = () => {
        // 9 progressive levels from 140kg to 220kg (marginally calibrated speed for fair gold achievement)
        const levels = [
            { weight: 140, speed: 0.028, zoneWidth: 0.35 },
            { weight: 150, speed: 0.033, zoneWidth: 0.31 },
            { weight: 160, speed: 0.038, zoneWidth: 0.28 },
            { weight: 170, speed: 0.044, zoneWidth: 0.25 },
            { weight: 180, speed: 0.050, zoneWidth: 0.22 },
            { weight: 190, speed: 0.056, zoneWidth: 0.19 },
            { weight: 200, speed: 0.063, zoneWidth: 0.16 },
            { weight: 210, speed: 0.070, zoneWidth: 0.13 },
            { weight: 220, speed: 0.077, zoneWidth: 0.11 }
        ];

        let currentLevelIdx = 0;
        let currentChance = 1; // 1 or 2
        let bestLiftKg = 0;
        let totalFails = 0;
        const attemptsHistory = [];
        let attemptActive = true;
        let lifterState = "READY"; // READY -> LIFTING_SUCCESS -> LIFTING_FAIL

        // Oscillating Needle (-1 to 1)
        let needlePos = 0;
        let needleDir = 1;

        hudStat1Label.textContent = "LEVEL & CHANCE";
        hudStat1Val.textContent = "1 / 9 (CHANCE 1)";
        hudStat2Label.textContent = "BEST LIFT / FAILS";
        hudStat2Val.textContent = "0 kg (0 fails)";

        const liftBtn = document.createElement("button");
        liftBtn.className = "mo-btn mo-btn-gold mo-action-large";
        liftBtn.textContent = `HOIST ${levels[0].weight} KG (CHANCE 1) 🏋️`;
        arenaControls.appendChild(liftBtn);

        const executeLift = () => {
            if (!attemptActive) return;
            attemptActive = false;

            const curLvl = levels[currentLevelIdx];
            const inZone = Math.abs(needlePos) <= curLvl.zoneWidth;

            if (inZone) {
                // Success: Good lift!
                lifterState = "LIFTING_SUCCESS";
                bestLiftKg = Math.max(bestLiftKg, curLvl.weight);

                if (currentChance === 1) {
                    showToast(`GOOD LIFT! ${curLvl.weight} KG! ⚪⚪⚪`, "var(--emerald)");
                    attemptsHistory.push({ weight: curLvl.weight, status: "⚪", fails: 0, cleared: true });
                } else {
                    showToast(`CLEARED ON 2ND CHANCE! ${curLvl.weight} KG! ⚪`, "var(--gold)");
                    attemptsHistory.push({ weight: curLvl.weight, status: "🔴⚪", fails: 1, cleared: true });
                }

                hudStat2Val.textContent = `${bestLiftKg} kg (${totalFails} ${totalFails === 1 ? "fail" : "fails"})`;

                setTimeout(() => {
                    currentLevelIdx++;
                    currentChance = 1;

                    if (currentLevelIdx < levels.length) {
                        attemptActive = true;
                        lifterState = "READY";
                        hudStat1Val.textContent = `${currentLevelIdx + 1} / 9 (CHANCE 1)`;
                        liftBtn.textContent = `HOIST ${levels[currentLevelIdx].weight} KG (CHANCE 1) 🏋️`;
                    } else {
                        // Flawless run: Cleared all 9 levels up to 220kg!
                        liftBtn.disabled = true;
                        setTimeout(() => {
                            finishEvent("weightlifting", {
                                bestLiftKg,
                                totalFails,
                                attempts: attemptsHistory,
                                rawScore: bestLiftKg
                            });
                        }, 1200);
                    }
                }, 1600);
            } else {
                // Missed lift
                lifterState = "LIFTING_FAIL";
                totalFails++;

                if (currentChance === 1) {
                    // First failure at this weight: Give Chance 2
                    showToast(`NO LIFT (CHANCE 1)! 🔴 ONE CHANCE REMAINING`, "var(--crimson)");
                    hudStat2Val.textContent = `${bestLiftKg} kg (${totalFails} ${totalFails === 1 ? "fail" : "fails"})`;

                    setTimeout(() => {
                        currentChance = 2;
                        attemptActive = true;
                        lifterState = "READY";
                        hudStat1Val.textContent = `${currentLevelIdx + 1} / 9 (CHANCE 2)`;
                        liftBtn.textContent = `RE-HOIST ${curLvl.weight} KG (CHANCE 2) 🏋️`;
                    }, 1400);
                } else {
                    // Second failure: Eliminated from competition
                    showToast(`NO LIFT (CHANCE 2)! 🔴🔴 ELIMINATED AT ${curLvl.weight} KG`, "var(--crimson)");
                    hudStat2Val.textContent = `${bestLiftKg} kg (${totalFails} ${totalFails === 1 ? "fail" : "fails"})`;
                    attemptsHistory.push({ weight: curLvl.weight, status: "🔴🔴", fails: 2, cleared: false });

                    // Mark unattempted levels
                    for (let r = currentLevelIdx + 1; r < levels.length; r++) {
                        attemptsHistory.push({ weight: levels[r].weight, status: "—", fails: 0, cleared: false });
                    }

                    liftBtn.disabled = true;
                    setTimeout(() => {
                        finishEvent("weightlifting", {
                            bestLiftKg,
                            totalFails,
                            attempts: attemptsHistory,
                            rawScore: bestLiftKg
                        });
                    }, 1800);
                }
            }
        };

        liftBtn.addEventListener("click", executeLift);
        canvas.addEventListener("click", executeLift);
        activeKeyHandler = (e) => {
            if (e.code === "Space") {
                e.preventDefault();
                executeLift();
            }
        };
        window.addEventListener("keydown", activeKeyHandler);

        let lastFrameTime = performance.now();
        const render = () => {
            const now = performance.now();
            const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
            lastFrameTime = now;
            const dtScale = dt * 60;

            const att = levels[currentLevelIdx] || levels[levels.length - 1];

            if (attemptActive) {
                needlePos += needleDir * att.speed * dtScale;
                if (needlePos > 1) { needlePos = 1; needleDir = -1; }
                if (needlePos < -1) { needlePos = -1; needleDir = 1; }
            }

            // Draw Background Platform
            ctx.fillStyle = "#071326";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // Responsive Platform & Gauge Meter positioning
            const isMobile = window.innerWidth <= 640;
            const meterW = Math.min(360, canvas.width - (isMobile ? 32 : 60));
            const meterH = isMobile ? 24 : 28;
            const meterX = (canvas.width - meterW) / 2;
            const meterY = canvas.height - (isMobile ? 36 : 44);

            // Platform Wood Floor sits above gauge meter with ample buffer
            const platH = isMobile ? 18 : 24;
            const platY = meterY - platH - (isMobile ? 10 : 16);
            const platW = Math.min(canvas.width * 0.78, canvas.width - (isMobile ? 24 : 60));
            const platX = (canvas.width - platW) / 2;

            ctx.fillStyle = "#b45309";
            ctx.fillRect(platX, platY, platW, platH);
            ctx.strokeStyle = "#ffd700";
            ctx.lineWidth = 2.5;
            ctx.strokeRect(platX, platY, platW, platH);

            // Draw Lifter Athlete
            const lx = canvas.width / 2;
            const ly = platY; // Lifter feet planted on platform
            const scale = isMobile ? 0.78 : 1.0;

            ctx.save();

            // Lifter Legs & Shoes on Platform
            ctx.strokeStyle = "#0284c7";
            ctx.lineWidth = Math.round(7 * scale);
            ctx.beginPath();
            // Left leg
            ctx.moveTo(lx - 12 * scale, ly - 32 * scale);
            ctx.lineTo(lx - 16 * scale, ly);
            // Right leg
            ctx.moveTo(lx + 12 * scale, ly - 32 * scale);
            ctx.lineTo(lx + 16 * scale, ly);
            ctx.stroke();

            // Shoes
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(lx - 22 * scale, ly - 5 * scale, 12 * scale, 5 * scale);
            ctx.fillRect(lx + 10 * scale, ly - 5 * scale, 12 * scale, 5 * scale);

            // Torso
            ctx.strokeStyle = "#00c8ff";
            ctx.lineWidth = Math.round(14 * scale);
            ctx.beginPath();
            ctx.moveTo(lx, ly - 70 * scale);
            ctx.lineTo(lx, ly - 32 * scale);
            ctx.stroke();

            // Lifter Head
            ctx.fillStyle = "#fed7aa";
            ctx.beginPath();
            ctx.arc(lx, ly - 86 * scale, 14 * scale, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#1e293b";
            ctx.lineWidth = 2;
            ctx.stroke();

            // Barbell Height based on state - generous distance above brownish platform
            // Ready/Chest height: 82*scale above platform, plate radius is 26*scale -> bottom of plates is ~56*scale above platform!
            let barY = ly - Math.round(82 * scale);
            if (lifterState === "LIFTING_SUCCESS") barY = ly - Math.round(132 * scale); // Locked Overhead
            if (lifterState === "LIFTING_FAIL") barY = ly - Math.round(44 * scale); // Dropped above platform

            // Lifter Arms gripping barbell
            ctx.strokeStyle = "#fed7aa";
            ctx.lineWidth = Math.round(5 * scale);
            ctx.beginPath();
            ctx.moveTo(lx - 10 * scale, ly - 62 * scale);
            ctx.lineTo(lx - 44 * scale, barY);
            ctx.moveTo(lx + 10 * scale, ly - 62 * scale);
            ctx.lineTo(lx + 44 * scale, barY);
            ctx.stroke();

            // Barbell Shaft
            const barHalfW = Math.min(canvas.width * 0.38, 120 * scale);
            ctx.strokeStyle = "#e2e8f0";
            ctx.lineWidth = Math.max(3, Math.round(5 * scale));
            ctx.beginPath();
            ctx.moveTo(lx - barHalfW, barY);
            ctx.lineTo(lx + barHalfW, barY);
            ctx.stroke();

            // Weight Plates
            const plateR = Math.round(26 * scale);
            const plateW = Math.round(14 * scale);
            ctx.fillStyle = att.weight >= 210 ? "#dc2626" : att.weight >= 180 ? "#2563eb" : att.weight >= 160 ? "#d97706" : "#16a34a";
            ctx.fillRect(lx - barHalfW - plateW, barY - plateR, plateW, plateR * 2);
            ctx.fillRect(lx + barHalfW, barY - plateR, plateW, plateR * 2);

            // Weight Text Label
            ctx.fillStyle = "#ffffff";
            ctx.font = isMobile ? "bold 16px sans-serif" : "bold 20px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(`${att.weight} KG (LEVEL ${currentLevelIdx + 1}/9)`, lx, isMobile ? 32 : 44);

            // Chance Indicator Text
            ctx.fillStyle = currentChance === 1 ? "#00c8ff" : "#fbbf24";
            ctx.font = isMobile ? "600 12px sans-serif" : "600 13px sans-serif";
            ctx.fillText(currentChance === 1 ? "CHANCE 1 OF 2" : "CHANCE 2 (FINAL ATTEMPT)", lx, isMobile ? 52 : 68);
            ctx.restore();

            // Draw Gauge Meter at bottom
            ctx.fillStyle = "rgba(4, 18, 36, 0.92)";
            ctx.strokeStyle = "rgba(0, 200, 255, 0.3)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(meterX, meterY, meterW, meterH, 6);
            ctx.fill();
            ctx.stroke();

            // Green Sweet Spot
            const zonePx = att.zoneWidth * (meterW / 2);
            ctx.fillStyle = "rgba(0, 230, 118, 0.45)";
            ctx.fillRect(meterX + meterW / 2 - zonePx, meterY + 2, zonePx * 2, meterH - 4);

            // Needle
            const nx = meterX + meterW / 2 + needlePos * (meterW / 2 - 8);
            ctx.fillStyle = "#ffd700";
            ctx.fillRect(nx - 4, meterY + 1, 8, meterH - 2);

            activeGameLoop = requestAnimationFrame(render);
        };

        render();
    };

    // -------------------------------------------------------------
    // MINI-GAME 5: FENCING (Decisions & Response Speed)
    // -------------------------------------------------------------
    const playFencing = () => {
        const maxBouts = 10;
        let currentBout = 0;
        let correctCount = 0;
        let totalReactionTime = 0;
        let boutActive = false;
        let startTime = 0;
        let timerDuration = 1200; // ms
        let timerRemaining = 1200;

        const attacks = [
            { cue: "HIGH THRUST 🤺", correctAction: "highParry", name: "High Parry", key: "W" },
            { cue: "LOW LUNGE 🗡️", correctAction: "lowParry", name: "Low Parry", key: "S" },
            { cue: "SWEEP SLASH ⚔️", correctAction: "dodge", name: "Dodge", key: "A" },
            { cue: "EXPOSED OPENING 🎯", correctAction: "riposte", name: "Riposte", key: "D" }
        ];

        let currentAttack = attacks[0];

        hudStat1Label.textContent = "BOUT";
        hudStat1Val.textContent = "1 / 10";
        hudStat2Label.textContent = "HITS LANDED";
        hudStat2Val.textContent = "0";

        // Action Buttons in Diamond Controller Pad (PlayStation controller layout)
        // Buttons show strictly WASD and nothing else
        const diamondPad = document.createElement("div");
        diamondPad.className = "mo-diamond-pad";
        diamondPad.setAttribute("role", "group");
        diamondPad.setAttribute("aria-label", "Fencing directional controls");

        const btnMap = {};

        const createDiamondBtn = (keyLetter, actionId, cls) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `mo-diamond-btn ${cls}`;
            btn.textContent = keyLetter;
            btn.setAttribute("aria-label", keyLetter);
            btn.addEventListener("click", () => handleAction(actionId));
            btnMap[keyLetter] = btn;
            return btn;
        };

        const btnW = createDiamondBtn("W", "highParry", "mo-btn-w");
        const btnA = createDiamondBtn("A", "dodge", "mo-btn-a");
        const centerIcon = document.createElement("div");
        centerIcon.className = "mo-diamond-center";
        centerIcon.textContent = "🤺";
        const btnD = createDiamondBtn("D", "riposte", "mo-btn-d");
        const btnS = createDiamondBtn("S", "lowParry", "mo-btn-s");

        diamondPad.appendChild(btnW);
        diamondPad.appendChild(btnA);
        diamondPad.appendChild(centerIcon);
        diamondPad.appendChild(btnD);
        diamondPad.appendChild(btnS);

        arenaControls.innerHTML = "";
        arenaControls.appendChild(diamondPad);

        // Ensure the entire arena and controls are completely in visible viewport
        window.scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(() => {
            diamondPad.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 80);

        const flashBtn = (k) => {
            if (btnMap[k]) {
                btnMap[k].classList.add("is-active");
                setTimeout(() => btnMap[k]?.classList.remove("is-active"), 140);
            }
        };

        const startBout = () => {
            if (currentBout >= maxBouts) {
                const avgMs = correctCount > 0 ? Math.round(totalReactionTime / correctCount) : 1000;
                finishEvent("fencing", {
                    correctCount: correctCount,
                    avgReactionMs: avgMs
                });
                return;
            }

            currentBout++;
            hudStat1Val.textContent = `${currentBout} / ${maxBouts}`;
            currentAttack = attacks[Math.floor(Math.random() * attacks.length)];
            timerDuration = Math.max(750, 1250 - currentBout * 40);
            timerRemaining = timerDuration;
            boutActive = true;
            startTime = performance.now();
        };

        const handleAction = (chosenAction) => {
            if (!boutActive) return;
            boutActive = false;
            const elapsed = performance.now() - startTime;

            if (chosenAction === currentAttack.correctAction) {
                correctCount++;
                totalReactionTime += elapsed;
                hudStat2Val.textContent = `${correctCount}`;
                showToast(`PARRY & TOUCHÉ! (${Math.round(elapsed)}ms) 💥`, "#10b981");
            } else {
                showToast("TOUCHED AGAINST! ❌", "#ef4444");
            }

            setTimeout(startBout, 1200);
        };

        activeKeyHandler = (e) => {
            if (e.code === "KeyW") {
                flashBtn("W");
                handleAction("highParry");
            } else if (e.code === "KeyS") {
                flashBtn("S");
                handleAction("lowParry");
            } else if (e.code === "KeyA") {
                flashBtn("A");
                handleAction("dodge");
            } else if (e.code === "KeyD") {
                flashBtn("D");
                handleAction("riposte");
            }
        };
        window.addEventListener("keydown", activeKeyHandler);

        setTimeout(startBout, 700);

        const render = () => {
            if (boutActive) {
                const elapsed = performance.now() - startTime;
                timerRemaining = Math.max(0, timerDuration - elapsed);

                if (timerRemaining <= 0) {
                    boutActive = false;
                    showToast("TOO SLOW! TIME OUT ⏱️", "#ef4444");
                    setTimeout(startBout, 1200);
                }
            }

            // Draw Piste
            ctx.fillStyle = "#030e20";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // Metallic Fencing Piste Strip
            const stripY = Math.round(canvas.height * 0.70);
            const stripH = canvas.height <= 240 ? 18 : 24;
            ctx.fillStyle = "#334155";
            ctx.fillRect(40, stripY, canvas.width - 80, stripH);
            ctx.strokeStyle = "#00c8ff";
            ctx.lineWidth = 2;
            ctx.strokeRect(40, stripY, canvas.width - 80, stripH);

            // Center warning lines
            ctx.strokeStyle = "#ffd700";
            ctx.strokeRect(canvas.width / 2 - 40, stripY, 80, stripH);

            // Fencer Silhouettes
            const playerX = canvas.width * 0.32;
            const oppX = canvas.width * 0.68;
            const fy = stripY - 6;
            const fScale = canvas.height <= 240 ? 0.78 : 1.0;

            // Player Fencer (White jacket)
            ctx.fillStyle = "#f8fafc";
            ctx.beginPath();
            ctx.arc(playerX, fy - Math.round(58 * fScale), Math.round(11 * fScale), 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#f8fafc";
            ctx.lineWidth = Math.round(5 * fScale);
            ctx.beginPath();
            ctx.moveTo(playerX, fy - Math.round(47 * fScale));
            ctx.lineTo(playerX + Math.round(18 * fScale), fy - Math.round(12 * fScale));
            ctx.stroke();

            // Opponent Fencer (Dark grey jacket)
            ctx.fillStyle = "#94a3b8";
            ctx.beginPath();
            ctx.arc(oppX, fy - Math.round(58 * fScale), Math.round(11 * fScale), 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#94a3b8";
            ctx.lineWidth = Math.round(5 * fScale);
            ctx.beginPath();
            ctx.moveTo(oppX, fy - Math.round(47 * fScale));
            ctx.lineTo(oppX - Math.round(18 * fScale), fy - Math.round(12 * fScale));
            ctx.stroke();

            // Opponent Attack Cue Banner (Emoji and attack name only - no button cheat text)
            if (boutActive) {
                const bW = Math.min(320, canvas.width - 30);
                const bH = canvas.height <= 240 ? 44 : 50;
                const bY = canvas.height <= 240 ? 10 : 20;
                ctx.fillStyle = "rgba(4, 18, 36, 0.94)";
                ctx.strokeStyle = "#ffd700";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.roundRect(canvas.width / 2 - bW / 2, bY, bW, bH, 8);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = "#ffd700";
                ctx.font = canvas.height <= 240 ? "bold 16px sans-serif" : "bold 18px sans-serif";
                ctx.textAlign = "center";
                ctx.fillText(currentAttack.cue, canvas.width / 2, bY + Math.round(bH / 2) + 6);

                // Reaction Timer Gauge Bar
                const timerRatio = timerRemaining / timerDuration;
                ctx.fillStyle = timerRatio > 0.35 ? "#00c8ff" : "#ef4444";
                ctx.fillRect(canvas.width / 2 - bW / 2 + 2, bY + bH - 3, (bW - 4) * timerRatio, 3);
            }

            activeGameLoop = requestAnimationFrame(render);
        };

        render();
    };

    // -------------------------------------------------------------
    // EVENT COMPLETION & RESULTS ENGINE
    // -------------------------------------------------------------
    let isSubmittingEvent = false;
    const finishEvent = async (eventId, metrics, simOpponents = null) => {
        if (isSubmittingEvent) return;
        isSubmittingEvent = true;
        try {
            const bodyPayload = {
                competitionId: competition.competitionId,
                eventId: eventId,
                metrics: metrics,
                competitionSnapshot: { playerCountry: competition.playerCountry, opponents: competition.opponents, events: competition.events, standings: competition.standings, currentEventIndex: competition.currentEventIndex, eventResults: competition.eventResults || [] },
                rawScore: metrics.rawScore
            };
            if (simOpponents) {
                bodyPayload.simOpponents = simOpponents;
            }

            const res = await window.GamingSession.fetch(`${API_BASE}/competition/event-result`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(bodyPayload)
            });

            const json = await res.json();
            if (json.success) {
                displayEventResults(json.data);
            } else {
                alert(json.error?.message || "Error submitting score.");
            }
        } catch (_e) {
            alert("Could not reach server to finalize event.");
        } finally {
            isSubmittingEvent = false;
        }
    };

    const displayEventResults = (data) => {
        if (competition) {
            if (Array.isArray(data.standings)) competition.standings = data.standings;
            if (typeof data.currentEventIndex === "number") competition.currentEventIndex = data.currentEventIndex;
            if (data.eventRanked) {
                competition.eventResults = competition.eventResults || [];
                if (!competition.eventResults.some((er) => er.eventId === data.eventRanked.eventId)) {
                    competition.eventResults.push(data.eventRanked);
                }
            }
            if (data.isCompleted) {
                competition.status = "completed";
                competition.winnerCountry = data.winnerCountry || competition.winnerCountry;
            }
        }
        showScreen("eventResults");

        const ranked = data.eventRanked;
        const playerEntry = ranked.rankings.find((r) => r.isPlayer);

        // Player Result Card
        resFlag.innerHTML = getFlagImgHtml(playerEntry.code, playerEntry.flag, "large");
        resCountryName.textContent = playerEntry.name;

        if (data.eventId === "archery") {
            resScoreText.textContent = `Points: ${playerEntry.rawScore} / 50 pts`;
        } else if (data.eventId === "sprint") {
            const sprintTime = playerEntry.metricDisplay || (playerEntry.finishTime ? Number(playerEntry.finishTime).toFixed(2) + " s" : playerEntry.rawScore + " s");
            resScoreText.textContent = `Time: ${sprintTime}`;
        } else if (data.eventId === "tableTennis") {
            resScoreText.textContent = `Finish: ${playerEntry.metricDisplay || playerEntry.rawScore}`;
        } else if (data.eventId === "weightlifting") {
            const fText = playerEntry.totalFails === 0 ? "Flawless (0 fails)" : `${playerEntry.totalFails} ${playerEntry.totalFails === 1 ? 'fail' : 'fails'}`;
            resScoreText.textContent = `Best Cleared: ${playerEntry.bestLiftKg || playerEntry.rawScore} kg (${fText})`;
        } else if (data.eventId === "fencing") {
            resScoreText.textContent = `Hits: ${playerEntry.metricDisplay || playerEntry.rawScore} • Score: ${playerEntry.normalizedScore} / 100`;
        } else {
            resScoreText.textContent = `Performance: ${playerEntry.metricDisplay || playerEntry.rawScore}`;
        }

        if (playerEntry.rank === 1) {
            resMedalBadge.className = "mo-medal-badge mo-medal-gold";
            resMedalBadge.textContent = "🥇";
            resRankText.textContent = "1ST PLACE — GOLD MEDAL";
            resFeedbackText.textContent = "Olympic Champion! A peerless performance takes top podium honors.";
        } else if (playerEntry.rank === 2) {
            resMedalBadge.className = "mo-medal-badge mo-medal-silver";
            resMedalBadge.textContent = "🥈";
            resRankText.textContent = "2ND PLACE — SILVER MEDAL";
            resFeedbackText.textContent = "Outstanding display! Silver medal secured in a tight contest.";
        } else if (playerEntry.rank === 3) {
            resMedalBadge.className = "mo-medal-badge mo-medal-bronze";
            resMedalBadge.textContent = "🥉";
            resRankText.textContent = "3RD PLACE — BRONZE MEDAL";
            resFeedbackText.textContent = "On the podium! A bronze medal captured for your country.";
        } else {
            resMedalBadge.className = "mo-medal-badge mo-medal-none";
            resMedalBadge.textContent = `${playerEntry.rank}`;
            resRankText.textContent = `${playerEntry.rank}TH PLACE`;
            resFeedbackText.textContent = "Solid contest against 15 global competitors.";
        }

        const eventMeta = {
            archery: { name: "ARCHERY", metric: "POINTS", col: "POINTS" },
            sprint: { name: "100m SPRINT", metric: "TIME", col: "TIME" },
            tableTennis: { name: "TABLE TENNIS", metric: "STAGE", col: "STAGE" },
            weightlifting: { name: "WEIGHTLIFTING", metric: "PROGRESSION & BEST LIFT", col: "BEST LIFT & FAILS" },
            fencing: { name: "FENCING", metric: "BOUTS & SCORE", col: "SCORE" }
        };

        const eInfo = eventMeta[data.eventId] || { name: (data.eventId || "").toUpperCase(), metric: "PERFORMANCE", col: "RESULT" };

        if (eventScoreboardTitle) eventScoreboardTitle.textContent = `🎯 ${eInfo.name} SCOREBOARD (ALL 16 NATIONS)`;
        if (eventMetricHeader) eventMetricHeader.textContent = eInfo.metric;
        if (thPerformance) thPerformance.textContent = eInfo.col;

        // 1. RENDER EVENT SCOREBOARD FOR ALL 16 NATIONS
        renderEventScoreboard(eventScoreboardBody, ranked.rankings, data.eventId);

        // SHOW EVENT SCOREBOARD SCREEN FIRST
        showScreen("eventScoreboard");

        // When user clicks "NEXT: VIEW MEDAL STANDINGS", show cumulative standings
        if (btnToCumulativeStandings) {
            btnToCumulativeStandings.onclick = () => {
                displayCumulativeStandings(data);
            };
        }
    };

    /**
     * Step 2 of Post-Game Flow: Displays the cumulative Olympic medal standings
     * up to this point across all completed events.
     */
    const displayCumulativeStandings = (data) => {
        showScreen("cumulativeStandings");

        const completedEventNumber = data.currentEventIndex;
        if (cumulativeStandingsTitle) {
            cumulativeStandingsTitle.textContent = `🏅 MEDAL TALLY (AFTER EVENT ${completedEventNumber} OF 5)`;
        }

        // Highlight player's overall standing up to this point
        const playerStanding = data.standings.find((s) => s.isPlayer);
        if (playerStanding && playerStandingText) {
            playerStandingText.innerHTML = `
                <div style="display:inline-flex; align-items:center; gap:8px; margin-bottom:4px;">
                    ${getFlagImgHtml(competition.playerCountry.code, competition.playerCountry.flag)}
                    <strong>${competition.playerCountry.name}: Currently Ranked #${playerStanding.rank} Overall</strong>
                </div><br>
                Medals Earned: <strong>${playerStanding.gold} Gold</strong>, <strong>${playerStanding.silver} Silver</strong>, <strong>${playerStanding.bronze} Bronze</strong> (${playerStanding.totalMedals} total medals).
            `;
        }

        // Render cumulative medal standings table for all 16 nations
        renderStandingsTable(eventStandingsBody, data.standings);

        // Allow navigating back to the event scoreboard
        if (btnBackToScoreboard) {
            btnBackToScoreboard.onclick = () => {
                showScreen("eventScoreboard");
            };
        }

        // Next event button action
        if (btnNextEventAction) {
            if (data.isCompleted) {
                btnNextEventAction.textContent = "PROCEED TO CLOSING CEREMONY 🏆";
                btnNextEventAction.onclick = () => displayFinalCeremony(data);
            } else {
                competition.currentEventIndex = data.currentEventIndex;
                competition.standings = data.standings;
                btnNextEventAction.textContent = `CONTINUE TO EVENT ${competition.currentEventIndex + 1} OF 5 ➔`;
                btnNextEventAction.onclick = prepareEventIntro;
            }
        }
    };

    const renderAttemptsStrip = (attempts) => {
        if (!attempts || !attempts.length) return '<span style="color: #64748b;">—</span>';
        const cells = attempts.map((a) => {
            const status = a.status || (a.cleared ? "⚪" : a.fails >= 2 ? "🔴🔴" : a.fails === 1 ? "🔴⚪" : "—");
            let cls = "mo-cell-idle";
            let mark = "—";
            let tooltip = `${a.weight}kg: Did not attempt`;

            if (status === "⚪") {
                cls = "mo-cell-good";
                mark = "✓";
                tooltip = `${a.weight}kg: Cleared on 1st attempt (0 fails)`;
            } else if (status === "🔴⚪") {
                cls = "mo-cell-second";
                mark = "2nd";
                tooltip = `${a.weight}kg: Cleared on 2nd attempt (1 fail)`;
            } else if (status === "🔴🔴") {
                cls = "mo-cell-fail";
                mark = "✗";
                tooltip = `${a.weight}kg: Missed both attempts (2 fails)`;
            }

            return `
                <div class="mo-attempt-cell ${cls}" title="${tooltip}">
                    <span class="cell-weight">${a.weight}</span>
                    <span class="cell-mark">${mark}</span>
                </div>
            `;
        }).join("");

        return `<div class="mo-attempts-strip">${cells}</div>`;
    };

    const renderEventScoreboard = (tbody, rankings, eventId) => {
        if (!tbody) return;
        tbody.innerHTML = "";

        // Dynamic Olympic Legend for Weightlifting
        const legendContainer = document.getElementById("mo-event-scoreboard-legend");
        if (legendContainer) {
            if (eventId === "weightlifting") {
                legendContainer.style.display = "flex";
                legendContainer.className = "mo-attempts-legend";
                legendContainer.innerHTML = `
                    <span class="mo-attempts-legend-item"><span class="mo-legend-dot mo-dot-good"></span> <strong>1st Try (✓)</strong></span>
                    <span class="mo-attempts-legend-item"><span class="mo-legend-dot mo-dot-second"></span> <strong>2nd Try (2nd)</strong></span>
                    <span class="mo-attempts-legend-item"><span class="mo-legend-dot mo-dot-fail"></span> <strong>Missed (✗)</strong></span>
                    <span class="mo-attempts-legend-item"><span class="mo-legend-dot mo-dot-idle"></span> <strong>Unattempted (—)</strong></span>
                `;
            } else {
                legendContainer.style.display = "none";
                legendContainer.innerHTML = "";
            }
        }

        const headRow = document.getElementById("event-scoreboard-head-row");
        if (headRow) {
            if (eventId === "weightlifting") {
                headRow.innerHTML = `
                    <th class="col-rank">#</th>
                    <th>NATION</th>
                    <th style="text-align: center; min-width: 320px;">LIFT PROGRESSION (140 – 220 KG)</th>
                    <th style="text-align: right; padding-right: 20px;">BEST LIFT &amp; FAILS</th>
                `;
            } else if (eventId === "archery") {
                headRow.innerHTML = `
                    <th class="col-rank">#</th>
                    <th>NATION</th>
                    <th style="text-align: right; padding-right: 20px;">POINTS</th>
                `;
            } else if (eventId === "sprint") {
                headRow.innerHTML = `
                    <th class="col-rank">#</th>
                    <th>NATION</th>
                    <th style="text-align: right; padding-right: 20px;">TIME</th>
                `;
            } else if (eventId === "tableTennis") {
                headRow.innerHTML = `
                    <th class="col-rank">#</th>
                    <th>NATION</th>
                    <th style="text-align: right; padding-right: 20px;">STAGE</th>
                `;
            } else if (eventId === "fencing") {
                headRow.innerHTML = `
                    <th class="col-rank">#</th>
                    <th>NATION</th>
                    <th style="text-align: center;">BOUTS WON</th>
                    <th style="text-align: right; padding-right: 20px;">SCORE</th>
                `;
            }
        }

        rankings.forEach((entry) => {
            const tr = document.createElement("tr");
            let rowClasses = [];
            if (entry.isPlayer) rowClasses.push("is-player");
            if (entry.medal) rowClasses.push(`row-medal row-${entry.medal}`);
            tr.className = rowClasses.join(" ");

            const rankBadge =
                entry.medal === "gold" ? `<span class="mo-rank-badge rank-gold"><span class="mo-medal-ico">🥇</span> 1</span>` :
                entry.medal === "silver" ? `<span class="mo-rank-badge rank-silver"><span class="mo-medal-ico">🥈</span> 2</span>` :
                entry.medal === "bronze" ? `<span class="mo-rank-badge rank-bronze"><span class="mo-medal-ico">🥉</span> 3</span>` :
                `<span class="mo-rank-num">${entry.rank}</span>`;

            const medalPill =
                entry.medal === "gold" ? `<span class="mo-medal-pill pill-gold">GOLD</span>` :
                entry.medal === "silver" ? `<span class="mo-medal-pill pill-silver">SILVER</span>` :
                entry.medal === "bronze" ? `<span class="mo-medal-pill pill-bronze">BRONZE</span>` : "";

            const nationHtml = `
                <div class="mo-country-cell">
                    ${getFlagImgHtml(entry.code, entry.flag)}
                    <span class="mo-country-name">${entry.name}</span>
                    ${entry.isPlayer ? '<span class="mo-player-tag">YOU</span>' : ""}
                    ${medalPill}
                </div>
            `;

            if (eventId === "weightlifting") {
                const stripHtml = renderAttemptsStrip(entry.attempts);
                const failsCount = entry.totalFails !== undefined ? entry.totalFails : 0;
                const failsText = `${failsCount} ${failsCount === 1 ? "fail" : "fails"}`;
                tr.innerHTML = `
                    <td class="col-rank">${rankBadge}</td>
                    <td class="col-country">${nationHtml}</td>
                    <td style="text-align: center; padding: 6px 10px;">${stripHtml}</td>
                    <td style="text-align: right; padding-right: 20px; font-weight: 700; color: var(--gold);">
                        <div style="font-size: 15px;">${entry.bestLiftKg || entry.rawScore} kg</div>
                        <div style="font-size: 11px; color: ${failsCount === 0 ? 'var(--emerald)' : '#94a3b8'}; font-weight: 600;">
                            ${failsCount === 0 ? 'FLAWLESS (0 fails)' : `(${failsText})`}
                        </div>
                    </td>
                `;
            } else if (eventId === "archery") {
                const pts = Number(entry.rawScore) > 50 ? Math.round(Number(entry.rawScore) / 10) : entry.rawScore;
                tr.innerHTML = `
                    <td class="col-rank">${rankBadge}</td>
                    <td class="col-country">${nationHtml}</td>
                    <td style="text-align: right; padding-right: 20px; font-weight: 700; color: var(--gold); font-size: 15px;">
                        ${pts} / 50 pts
                    </td>
                `;
            } else if (eventId === "sprint") {
                const timeText = entry.metricDisplay || (entry.finishTime ? Number(entry.finishTime).toFixed(2) + " s" : entry.rawScore + " s");
                tr.innerHTML = `
                    <td class="col-rank">${rankBadge}</td>
                    <td class="col-country">${nationHtml}</td>
                    <td style="text-align: right; padding-right: 20px; font-weight: 700; color: var(--gold); font-size: 15px;">
                        ${timeText}
                    </td>
                `;
            } else if (eventId === "tableTennis") {
                tr.innerHTML = `
                    <td class="col-rank">${rankBadge}</td>
                    <td class="col-country">${nationHtml}</td>
                    <td style="text-align: right; padding-right: 20px; font-weight: 700; color: var(--gold); font-size: 14px;">
                        ${entry.metricDisplay || entry.rawScore}
                    </td>
                `;
            } else if (eventId === "fencing") {
                tr.innerHTML = `
                    <td class="col-rank">${rankBadge}</td>
                    <td class="col-country">${nationHtml}</td>
                    <td style="text-align: center; font-weight: 600; color: #94a3b8;">
                        ${entry.metricDisplay || (entry.metrics?.correctCount !== undefined ? entry.metrics.correctCount + ' / 10 hits' : '')}
                    </td>
                    <td style="text-align: right; padding-right: 20px; font-weight: 700; color: var(--gold); font-size: 15px;">
                        ${entry.normalizedScore} / 100
                    </td>
                `;
            }

            tbody.appendChild(tr);
        });
    };

    const renderStandingsTable = (tbody, standings) => {
        tbody.innerHTML = "";
        standings.forEach((entry, idx) => {
            const tr = document.createElement("tr");
            if (entry.isPlayer) tr.className = "is-player";
            tr.innerHTML = `
                <td class="col-rank">${entry.rank || idx + 1}</td>
                <td class="col-country">
                    <div class="mo-country-cell">
                        ${getFlagImgHtml(entry.code, entry.flag)}
                        <span class="mo-country-name">${entry.name}</span>
                        ${entry.isPlayer ? '<span class="mo-player-tag">YOU</span>' : ""}
                    </div>
                </td>
                <td class="col-medals badge-gold">${entry.gold}</td>
                <td class="col-medals badge-silver">${entry.silver}</td>
                <td class="col-medals badge-bronze">${entry.bronze}</td>
                <td class="col-medals" style="font-weight:800;">${entry.totalMedals}</td>
            `;
            tbody.appendChild(tr);
        });
    };

    // -------------------------------------------------------------
    // CLOSING CEREMONY & FINAL MEDAL PRESENTATION
    // -------------------------------------------------------------
    const displayFinalCeremony = async (data) => {
        showScreen("finalCeremony");

        const finalStandings = data.standings;
        const goldNation = finalStandings[0];
        const silverNation = finalStandings[1];
        const bronzeNation = finalStandings[2];

        // Podium Populate
        podiumGoldFlag.innerHTML = getFlagImgHtml(goldNation.code, goldNation.flag, "xl");
        podiumGoldName.textContent = goldNation.name;
        podiumGoldMedals.textContent = `${goldNation.gold}G • ${goldNation.silver}S • ${goldNation.bronze}B`;

        podiumSilverFlag.innerHTML = getFlagImgHtml(silverNation.code, silverNation.flag, "xl");
        podiumSilverName.textContent = silverNation.name;
        podiumSilverMedals.textContent = `${silverNation.gold}G • ${silverNation.silver}S • ${silverNation.bronze}B`;

        podiumBronzeFlag.innerHTML = getFlagImgHtml(bronzeNation.code, bronzeNation.flag, "xl");
        podiumBronzeName.textContent = bronzeNation.name;
        podiumBronzeMedals.textContent = `${bronzeNation.gold}G • ${bronzeNation.silver}S • ${bronzeNation.bronze}B`;

        // Highlight Player Finish
        const playerFinal = finalStandings.find((s) => s.isPlayer);
        const goldXp = (playerFinal?.gold || 0) * 30;
        const silverXp = (playerFinal?.silver || 0) * 20;
        const bronzeXp = (playerFinal?.bronze || 0) * 10;
        const totalXpEarned = 30 + goldXp + silverXp + bronzeXp;

        playerFinalSummary.innerHTML = `
            <span class="info-icon">${playerFinal.rank <= 3 ? "🏆" : "🎖️"}</span>
            <div class="info-content" style="flex: 1; min-width: 0; text-align: left;">
                <div style="display:inline-flex; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
                    ${getFlagImgHtml(competition.playerCountry.code, competition.playerCountry.flag)}
                    <span style="font-size:16px; font-weight:800; color:#ffffff;">${competition.playerCountry.name}: Finished ${playerFinal.rank}${getOrdinal(playerFinal.rank)} Worldwide!</span>
                </div>
                <div style="font-size:13px; color:#e0e8f0; line-height:1.6; margin-bottom:8px;">
                    Medals Earned: <strong style="color:var(--gold);">${playerFinal.gold} Gold</strong>, <strong style="color:#cbd5e1;">${playerFinal.silver} Silver</strong>, <strong style="color:#f59e0b;">${playerFinal.bronze} Bronze</strong> (${playerFinal.totalMedals} total medals). Overall Champions: <strong style="color:#ffffff;">${goldNation.name}</strong>.
                </div>
                <div>
                    <span style="display:inline-flex; align-items:center; gap:6px; padding:4px 12px; background:rgba(0,200,255,0.12); border:1px solid rgba(0,200,255,0.35); border-radius:6px; font-weight:800; color:var(--gold); font-size:13px;">
                        ⚡ +${totalXpEarned} XP Earned
                    </span>
                </div>
            </div>
        `;

        // Render Complete 16-Country Final Medal Table
        renderStandingsTable(finalStandingsBody, finalStandings);

        // Optionally persist to DB
        try {
            const compRes = await window.GamingSession.fetch(`${API_BASE}/competition/complete`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ competitionId: competition.competitionId, competitionSnapshot: { playerCountry: competition.playerCountry, opponents: competition.opponents, events: competition.events, standings: competition.standings, currentEventIndex: competition.currentEventIndex, eventResults: competition.eventResults || [], status: "completed", winnerCountry: competition.winnerCountry } })
            });
            if (compRes.ok && currentUser) {
                const compJson = await compRes.json().catch(() => null);
                if (typeof compJson?.data?.totalXp === "number") {
                    currentUser.xp = compJson.data.totalXp;
                    currentUser.level = compJson.data.level ?? window.GamingSession?.calculateLevelFromXp(compJson.data.totalXp);
                    window.GamingSession?.syncPlayerLevelBadge(currentUser);
                }
            }
        } catch (_e) {}
    };

    const getOrdinal = (n) => {
        const s = ["th", "st", "nd", "rd"];
        const v = n % 100;
        return s[(v - 20) % 10] || s[v] || s[0];
    };

    // Play Again button
    btnPlayAgain.addEventListener("click", () => {
        const prevCountry = selectedCountry || competition?.playerCountry;
        competition = null;
        btnStartGames.disabled = false;
        btnStartGames.innerHTML = 'CONFIRM & ENTER ARENA <span>➔</span>';
        showScreen("countrySelect");
        if (allCountries.length === 0) {
            loadCountries().then(() => {
                if (prevCountry) selectCountry(prevCountry);
            });
        } else {
            renderCountriesList(allCountries);
            if (prevCountry) {
                selectCountry(prevCountry);
            }
        }
    });
});

