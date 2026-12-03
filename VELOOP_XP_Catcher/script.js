const playfield = document.getElementById("playfield");
const basket = document.getElementById("basket");
const timerLabel = document.getElementById("timer");
const scoreLabel = document.getElementById("score");
const caughtLabel = document.getElementById("caught");
const gameStatus = document.getElementById("gameStatus");
const startOverlay = document.getElementById("startOverlay");
const pauseOverlay = document.getElementById("pauseOverlay");
const resultModal = document.getElementById("resultModal");
const achievementModal = document.getElementById("achievementModal");
const levelNames = ["Rookie", "Runner", "Elite", "Champion", "Legend"];

const ROUND_SECONDS = 60;
const MAX_MISSES = 10;
const LEVEL_THRESHOLDS = [0, 2000, 4000, 6000, 8000];
const ITEM_TYPES = [
  { type: "xp", label: "XP", points: 10, weight: 0.46 },
  { type: "ve", label: "V", points: 5, weight: 0.36 },
  { type: "gem", label: "◆", points: 15, weight: 0.18 }
];

let score = 0;
let caught = 0;
let missed = 0;
let timeLeft = ROUND_SECONDS;
let basketX = 0.5;
let items = [];
let gameState = "ready"; // ready | playing | paused | finished
let lastFrame = 0;
let spawnElapsed = 0;
let animationId = null;
let countdownId = null;
let pointerActive = false;
let level = 1;
let totalPoints = 0;
let totalGems = 0;
let leaderboard = [];
let activePage = "play";
let achievementPausedGame = false;

try {
  totalPoints = Math.max(0, Number(localStorage.getItem("xpCatcherTotalPoints")) || 0);
  leaderboard = JSON.parse(localStorage.getItem("xpCatcherLeaderboard")) || [];
  totalGems = Math.max(0, Number(localStorage.getItem("xpCatcherTotalGems")) || 0);
} catch (error) {
  totalPoints = 0;
  leaderboard = [];
  totalGems = 0;
}

function getLevel(points) {
  if (points >= 8000) return 5;
  if (points >= 6000) return 4;
  if (points >= 4000) return 3;
  if (points >= 2000) return 2;
  return 1;
}

function updateLevelHUD() {
  level = getLevel(totalPoints);
  const levelIndex = level - 1;
  const levelStart = LEVEL_THRESHOLDS[levelIndex] || 0;
  let progress = 100;
  let progressText = `${totalPoints.toLocaleString()} points`;

  if (level < 5) {
    const levelEnd = LEVEL_THRESHOLDS[level];
    progress = ((totalPoints - levelStart) / (levelEnd - levelStart)) * 100;
    progressText = `${totalPoints.toLocaleString()} / ${levelEnd.toLocaleString()} points`;
  }

  document.querySelector(".level-sidebar").dataset.rank = level;
  document.getElementById("level").textContent = level;
  const rankGauge = document.getElementById("rankGauge");
  rankGauge.style.setProperty("--rank-progress", `${Math.min(100, Math.max(0, progress))}%`);
  rankGauge.setAttribute("aria-valuenow", Math.round(progress));
  rankGauge.setAttribute("aria-valuetext", level === 5 ? "Maximum rank achieved" : `${Math.round(progress)}% progress`);
  document.getElementById("levelName").textContent = levelNames[levelIndex];
  document.getElementById("sidebarTotalXP").textContent = totalPoints.toLocaleString();
  document.getElementById("levelProgress").textContent = level === 5
    ? `${totalPoints.toLocaleString()} points — max level`
    : progressText;
  document.getElementById("sidebarNextRank").textContent = level === 5 ? "MAX RANK" : levelNames[level];
  const rankProgression = document.getElementById("rankProgression");
  const ladderProgress = level === 5 ? 100 : ((level - 1 + progress / 100) / 4) * 100;
  rankProgression.style.setProperty("--rank-ladder-progress", `${Math.min(100, Math.max(0, ladderProgress))}%`);
  document.querySelectorAll(".rank-step").forEach(step => {
    const rank = Number(step.dataset.rank);
    step.classList.toggle("is-current", rank === level);
    step.classList.toggle("is-complete", rank < level);
    step.classList.toggle("is-locked", rank > level);
    if (rank === level) step.setAttribute("aria-current", "step");
    else step.removeAttribute("aria-current");
  });
  updateLevelsPage();
  updateHeader();
}

function updateHeader() {
  const isLevelsPage = activePage === "levels";
  const subtitle = document.getElementById("headerSubtitle");
  const eyebrow = document.getElementById("headerEyebrow");
  const context = document.getElementById("headerContext");
  const contextText = document.getElementById("headerContextText");
  const timerPill = document.getElementById("timerPill");

  document.getElementById("headerRank").textContent = String(level).padStart(2, "0");
  eyebrow.textContent = isLevelsPage ? "YOUR VELOOP PROGRESSION" : "VELOOP REWARDS ARCADE";
  context.classList.toggle("is-live", !isLevelsPage && gameState === "playing");
  context.classList.toggle("is-paused", !isLevelsPage && gameState === "paused");
  timerPill.classList.toggle("is-urgent", !isLevelsPage && gameState === "playing" && timeLeft <= 10);

  if (isLevelsPage) {
    subtitle.textContent = `Your journey so far · Level ${level} ${levelNames[level - 1]}`;
    contextText.textContent = "RANK PROGRESSION";
    return;
  }

  const messages = {
    ready: ["Catch XP orbs, VE coins, and gems to build your score.", "READY WHEN YOU ARE"],
    playing: ["Stay sharp — every catch brings you closer to the next rank.", "CHALLENGE LIVE"],
    paused: ["Your round is on pause. Jump back in when you’re ready.", "ROUND PAUSED"],
    finished: ["Round complete. Your rewards and progress are ready.", "ROUND COMPLETE"]
  };
  const [message, status] = messages[gameState];
  subtitle.textContent = message;
  contextText.textContent = status;
}

function updateGemAchievements(showUnlock = false) {
  document.getElementById("totalGems").textContent = totalGems.toLocaleString();
  let newlyUnlocked = null;
  document.querySelectorAll(".gem-achievement").forEach(achievement => {
    const goal = Number(achievement.dataset.gemGoal);
    const progress = Math.min(totalGems, goal);
    const unlocked = totalGems >= goal;
    const wasUnlocked = achievement.classList.contains("is-unlocked");
    achievement.classList.toggle("is-unlocked", unlocked);
    achievement.querySelector(".achievement-count").textContent = `${progress} / ${goal}`;
    achievement.querySelector(".achievement-progress i").style.width = `${(progress / goal) * 100}%`;
    achievement.querySelector(".achievement-state").textContent = unlocked ? "UNLOCKED" : "LOCKED";
    if (showUnlock && unlocked && !wasUnlocked) newlyUnlocked = achievement;
  });
  if (newlyUnlocked) showGemAchievement(newlyUnlocked);
}

function showGemAchievement(achievement) {
  achievementModal.dataset.achievement = achievement.dataset.achievement;
  document.getElementById("achievementModalKicker").textContent = achievement.dataset.unlockKicker;
  document.getElementById("achievementModalTitle").textContent =
    achievement.querySelector(".achievement-info strong").textContent;
  document.getElementById("achievementModalDescription").textContent = achievement.dataset.unlockDescription;
  document.getElementById("achievementModalIcon").textContent =
    achievement.querySelector(".achievement-badge").textContent;
  document.getElementById("achievementModalTotal").textContent = totalGems.toLocaleString();

  achievementPausedGame = gameState === "playing";
  if (achievementPausedGame) pauseGame();
  achievementModal.showModal();
  document.getElementById("achievementModalContinue").focus();
}

function updateLevelsPage() {
  const levelIndex = level - 1;
  const levelStart = LEVEL_THRESHOLDS[levelIndex] || 0;
  const nextThreshold = LEVEL_THRESHOLDS[level];
  const progressRange = level === 5 ? 0 : nextThreshold - levelStart;
  const progress = level === 5
    ? 100
    : ((totalPoints - levelStart) / progressRange) * 100;

  document.getElementById("navLevelBadge").textContent = String(level).padStart(2, "0");
  document.getElementById("heroRankName").textContent = levelNames[levelIndex];
  document.getElementById("heroLevelNumber").textContent = String(level).padStart(2, "0");
  document.getElementById("heroTotalXP").textContent = totalPoints.toLocaleString();
  document.getElementById("heroEmblem").dataset.rank = level;
  document.getElementById("heroProgressLabel").textContent = level === 5
    ? "Maximum rank achieved"
    : `${(totalPoints - levelStart).toLocaleString()} / ${progressRange.toLocaleString()} rank XP`;
  document.getElementById("heroProgressStart").textContent = `${levelStart.toLocaleString()} XP`;
  document.getElementById("heroProgressEnd").textContent = level === 5
    ? "MAX RANK"
    : `${nextThreshold.toLocaleString()} XP`;
  document.querySelector(".hero-progress-track").setAttribute("aria-valuenow", Math.round(progress));
  document.getElementById("heroProgressBar").style.width = `${Math.min(100, Math.max(0, progress))}%`;
  document.getElementById("heroNextLabel").textContent = level === 5 ? "RANK STATUS" : "NEXT RANK";
  document.getElementById("heroNextRank").textContent = level === 5 ? "Legend reached" : levelNames[level];
  document.getElementById("nextRankRequirement").textContent = level === 5
    ? "All five ranks unlocked"
    : `${(nextThreshold - totalPoints).toLocaleString()} XP to unlock`;

  document.querySelectorAll(".rank-card").forEach(card => {
    const rank = Number(card.dataset.rank);
    const status = card.querySelector(".rank-status");
    card.classList.toggle("is-current", rank === level);
    card.classList.toggle("is-complete", rank < level);
    card.classList.toggle("is-locked", rank > level);
    status.textContent = rank < level ? "UNLOCKED" : rank === level ? "CURRENT" : "LOCKED";
  });
}

function saveLeaderboard(roundScore, caughtCount) {
  leaderboard.push({ score: roundScore, caught: caughtCount, date: new Date().toLocaleDateString() });
  leaderboard.sort((a, b) => b.score - a.score);
  leaderboard = leaderboard.slice(0, 5);
  try {
    localStorage.setItem("xpCatcherLeaderboard", JSON.stringify(leaderboard));
  } catch (error) {
    // The list remains available for this session if storage is unavailable.
  }
  updateLeaderboard();
}

function updateLeaderboard() {
  const list = document.getElementById("leaderboardList");
  list.innerHTML = "";

  if (leaderboard.length === 0) {
    list.innerHTML = '<li class="leaderboard-empty">No completed rounds yet</li>';
    return;
  }

  leaderboard.forEach((entry, index) => {
    const row = document.createElement("li");
    const rank = document.createElement("span");
    rank.className = "leaderboard-rank";
    rank.textContent = index + 1;
    const entryScore = document.createElement("strong");
    entryScore.textContent = Number(entry.score).toLocaleString();
    const details = document.createElement("small");
    details.textContent = `${Number(entry.caught)} caught · ${entry.date}`;
    row.append(rank, entryScore, details);
    list.appendChild(row);
  });
}

function setBasketPosition(clientX) {
  const rect = playfield.getBoundingClientRect();
  const halfBasket = basket.offsetWidth / 2;
  const localX = clientX - rect.left;
  const clamped = Math.max(halfBasket, Math.min(rect.width - halfBasket, localX));
  basketX = clamped / rect.width;
  basket.style.left = `${clamped - halfBasket}px`;
}

function centerBasket() {
  basketX = 0.5;
  basket.style.left = `calc(50% - ${basket.offsetWidth / 2}px)`;
}

function updateHUD() {
  scoreLabel.textContent = score;
  caughtLabel.textContent = caught;
  document.getElementById("missed").textContent = `${missed}/${MAX_MISSES}`;
  timerLabel.textContent = `${String(Math.floor(timeLeft / 60)).padStart(2, "0")}:${String(timeLeft % 60).padStart(2, "0")}`;
  updateHeader();
}

function chooseItem() {
  const random = Math.random();
  let sum = 0;
  for (const item of ITEM_TYPES) {
    sum += item.weight;
    if (random <= sum) return item;
  }
  return ITEM_TYPES[0];
}

function spawnItem() {
  const config = chooseItem();
  const element = document.createElement("div");
  element.className = `falling-item ${config.type}`;
  if (config.type === "gem") element.innerHTML = `<span>${config.label}</span>`;
  else element.textContent = config.label;
  const fieldWidth = playfield.clientWidth;
  const x = 18 + Math.random() * Math.max(1, fieldWidth - 54);
  element.style.left = `${x}px`;
  element.style.top = "-38px";
  playfield.appendChild(element);
  items.push({
    element,
    x,
    y: -38,
    speed: 125 + Math.random() * 95,
    points: config.points,
    type: config.type,
    width: 31,
    height: 31
  });
}

function removeItem(index) {
  items[index].element.remove();
  items.splice(index, 1);
}

function gameLoop(timestamp) {
  if (gameState !== "playing") return;
  const delta = Math.min((timestamp - (lastFrame || timestamp)) / 1000, 0.04);
  lastFrame = timestamp;
  spawnElapsed += delta;
  if (spawnElapsed > 0.48) {
    spawnItem();
    spawnElapsed = 0;
  }

  const fieldHeight = playfield.clientHeight;
  const basketLeft = basket.offsetLeft;
  const basketTop = fieldHeight - basket.offsetHeight - 20;
  const basketRight = basketLeft + basket.offsetWidth;
  const basketCatchTop = basketTop + 4;

  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    item.y += item.speed * delta;
    item.element.style.top = `${item.y}px`;

    const itemCenterX = item.x + item.width / 2;
    const itemBottom = item.y + item.height;
    const caughtByBasket =
      itemBottom >= basketCatchTop &&
      item.y < basketTop + basket.offsetHeight &&
      itemCenterX >= basketLeft - 3 &&
      itemCenterX <= basketRight + 3;

    if (caughtByBasket) {
      score += item.points;
      caught += 1;
      if (item.type === "gem") {
        totalGems += 1;
        try {
          localStorage.setItem("xpCatcherTotalGems", String(totalGems));
        } catch (error) {
          // Gem progress remains available for this session if storage is unavailable.
        }
        updateGemAchievements(true);
      }
      updateHUD();
      item.element.animate(
        [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.8)", opacity: 0 }],
        { duration: 180, easing: "ease-out" }
      );
      removeItem(i);
    } else if (item.y > fieldHeight + 35) {
      removeItem(i);
      missed += 1;
      updateHUD();
      if (missed >= MAX_MISSES) {
        finishGame("misses");
        return;
      }
    }
  }

  animationId = requestAnimationFrame(gameLoop);
}

function startGame() {
  clearInterval(countdownId);
  cancelAnimationFrame(animationId);
  clearItems();
  score = 0;
  caught = 0;
  missed = 0;
  timeLeft = ROUND_SECONDS;
  spawnElapsed = 0;
  lastFrame = 0;
  updateHUD();
  centerBasket();
  gameState = "playing";
  startOverlay.classList.add("hidden");
  pauseOverlay.classList.add("hidden");
  resultModal.classList.add("hidden");
  document.getElementById("levelUpModal").classList.add("hidden");
  document.getElementById("pauseButton").disabled = false;
  gameStatus.textContent = "CHALLENGE IN PROGRESS";
  updateHeader();
  animationId = requestAnimationFrame(gameLoop);

  countdownId = setInterval(() => {
    if (gameState !== "playing") return;
    timeLeft -= 1;
    updateHUD();
    if (timeLeft <= 0) finishGame();
  }, 1000);
}

function clearItems() {
  items.forEach(item => item.element.remove());
  items = [];
  playfield.querySelectorAll(".falling-item").forEach(item => item.remove());
}

function pauseGame() {
  if (gameState !== "playing") return;
  gameState = "paused";
  clearInterval(countdownId);
  cancelAnimationFrame(animationId);
  pauseOverlay.classList.remove("hidden");
  gameStatus.textContent = "PAUSED";
  updateHeader();
  document.getElementById("pauseButton").textContent = "▶";
}

function resumeGame() {
  if (gameState !== "paused") return;
  gameState = "playing";
  pauseOverlay.classList.add("hidden");
  gameStatus.textContent = "CHALLENGE IN PROGRESS";
  updateHeader();
  document.getElementById("pauseButton").textContent = "Ⅱ";
  lastFrame = 0;
  animationId = requestAnimationFrame(gameLoop);
  countdownId = setInterval(() => {
    if (gameState !== "playing") return;
    timeLeft -= 1;
    updateHUD();
    if (timeLeft <= 0) finishGame();
  }, 1000);
}

function finishGame(reason = "time") {
  if (gameState === "finished") return;
  gameState = "finished";
  clearInterval(countdownId);
  cancelAnimationFrame(animationId);
  document.getElementById("pauseButton").disabled = true;
  document.getElementById("pauseButton").textContent = "Ⅱ";
  gameStatus.textContent = reason === "misses" ? "GAME OVER" : "ROUND COMPLETE";
  updateHeader();
  clearItems();

  // Demo-only reward calculation. Replace with approved backend rules in production.
  const xp = Math.floor(score / 10);
  const ves = Math.floor(score / 20);
  document.getElementById("veReward").textContent = `+${ves} VEs`;
  document.getElementById("xpReward").textContent = `+${xp} XP`;
  document.getElementById("finalScore").textContent = score;
  document.getElementById("finalXP").textContent = `+${xp} XP`;
  document.getElementById("finalVE").textContent = `+${ves} VEs`;

  const previousLevel = level;
  totalPoints += score;
  level = getLevel(totalPoints);
  try {
    localStorage.setItem("xpCatcherTotalPoints", String(totalPoints));
  } catch (error) {
    // Progress remains available for this session if storage is unavailable.
  }
  saveLeaderboard(score, caught);
  updateLevelHUD();

  const leveledUp = level > previousLevel;
  const levelUpMessage = document.getElementById("levelUpMessage");
  if (level === 5) {
    levelUpMessage.textContent = leveledUp
      ? "Level up! You reached Level 5."
      : `${totalPoints.toLocaleString()} total points — counting points only`;
  } else {
    const nextThreshold = LEVEL_THRESHOLDS[level];
    levelUpMessage.textContent = leveledUp
      ? `Level up! You reached Level ${level}.`
      : `${(nextThreshold - totalPoints).toLocaleString()} points until Level ${level + 1}`;
  }
  levelUpMessage.classList.toggle("level-up", leveledUp);

  document.getElementById("resultEyebrow").textContent = reason === "misses" ? "GAME OVER" : "CHALLENGE COMPLETE";
  document.getElementById("resultTitle").textContent = reason === "misses"
    ? "Game over!"
    : leveledUp ? "Level up!" : score >= 100 ? "Outstanding!" : "Nice catching!";
  document.getElementById("resultMessage").textContent = reason === "misses"
    ? `You missed ${MAX_MISSES} items. Play again and try to catch more rewards.`
    : score >= 100 ? "A brilliant round. You're building momentum!" : "Good effort. Play again and try to beat your score.";
  if (leveledUp) {
    const levelUpModal = document.getElementById("levelUpModal");
    levelUpModal.dataset.level = level;
    document.getElementById("levelUpNumber").textContent = String(level).padStart(2, "0");
    document.getElementById("levelUpRankName").textContent = levelNames[level - 1];
    document.getElementById("levelUpDescription").textContent =
      `You advanced from ${levelNames[previousLevel - 1]} to ${levelNames[level - 1]}. Your new rank is ready.`;
    levelUpModal.classList.remove("hidden");
    document.getElementById("levelUpContinue").focus();
  } else {
    resultModal.classList.remove("hidden");
  }
}

function resetGame() {
  clearInterval(countdownId);
  cancelAnimationFrame(animationId);
  clearItems();
  score = 0;
  caught = 0;
  missed = 0;
  timeLeft = ROUND_SECONDS;
  gameState = "ready";
  updateHUD();
  centerBasket();
  startOverlay.classList.remove("hidden");
  pauseOverlay.classList.add("hidden");
  resultModal.classList.add("hidden");
  document.getElementById("levelUpModal").classList.add("hidden");
  document.getElementById("pauseButton").disabled = true;
  document.getElementById("pauseButton").textContent = "Ⅱ";
  document.getElementById("veReward").textContent = "+0 VEs";
  document.getElementById("xpReward").textContent = "+0 XP";
  gameStatus.textContent = "READY TO PLAY";
  updateHeader();
}

playfield.addEventListener("pointerdown", event => {
  if (gameState !== "playing") return;
  pointerActive = true;
  playfield.setPointerCapture?.(event.pointerId);
  setBasketPosition(event.clientX);
});
playfield.addEventListener("pointermove", event => {
  if (pointerActive && gameState === "playing") setBasketPosition(event.clientX);
});
playfield.addEventListener("pointerup", () => { pointerActive = false; });
playfield.addEventListener("pointercancel", () => { pointerActive = false; });

document.addEventListener("keydown", event => {
  if (gameState !== "playing") return;
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const step = 0.055;
  basketX = Math.max(0.08, Math.min(0.92, basketX + (event.key === "ArrowLeft" ? -step : step)));
  basket.style.left = `${basketX * playfield.clientWidth - basket.offsetWidth / 2}px`;
});

document.getElementById("startButton").addEventListener("click", startGame);
document.getElementById("pauseButton").addEventListener("click", () => {
  if (gameState === "playing") pauseGame();
  else if (gameState === "paused") resumeGame();
});
document.getElementById("resumeButton").addEventListener("click", resumeGame);
document.getElementById("resetButton").addEventListener("click", resetGame);
document.getElementById("clearLeaderboard").addEventListener("click", () => {
  leaderboard = [];
  try {
    localStorage.removeItem("xpCatcherLeaderboard");
  } catch (error) {
    // The visible list will still be cleared.
  }
  updateLeaderboard();
});
document.getElementById("playAgain").addEventListener("click", startGame);
document.getElementById("closeResult").addEventListener("click", () => resultModal.classList.add("hidden"));
document.getElementById("levelUpContinue").addEventListener("click", () => {
  document.getElementById("levelUpModal").classList.add("hidden");
  resultModal.classList.remove("hidden");
  document.getElementById("playAgain").focus();
});
document.getElementById("achievementModalContinue").addEventListener("click", () => achievementModal.close());
achievementModal.addEventListener("close", () => {
  if (achievementPausedGame && gameState === "paused") resumeGame();
  achievementPausedGame = false;
});
achievementModal.addEventListener("click", event => {
  if (event.target === achievementModal) achievementModal.close();
});

const rulesDialog = document.getElementById("rulesDialog");
function openRules() {
  if (typeof rulesDialog.showModal === "function") rulesDialog.showModal();
  else alert(`Catch XP orbs (+10), VE coins (+5), and gems (+15) within 60 seconds. Missing ${MAX_MISSES} items ends the game. Move with mouse, touch, or arrow keys.`);
}
document.getElementById("infoButton").addEventListener("click", openRules);
document.getElementById("howToPlay").addEventListener("click", openRules);
document.getElementById("sidebarLevelsButton").addEventListener("click", () => showPage("levels"));
document.getElementById("closeDialog").addEventListener("click", () => rulesDialog.close());
document.getElementById("dialogGotIt").addEventListener("click", () => rulesDialog.close());

function showPage(page) {
  const showLevels = page === "levels";
  activePage = showLevels ? "levels" : "play";
  document.getElementById("levelsPage").classList.toggle("hidden", !showLevels);
  document.getElementById("gamePage").classList.toggle("hidden", showLevels);
  document.getElementById("navPlay").classList.toggle("active", !showLevels);
  document.getElementById("navLevels").classList.toggle("active", showLevels);
  document.getElementById("navPlay").toggleAttribute("aria-current", !showLevels);
  document.getElementById("navLevels").toggleAttribute("aria-current", showLevels);
  if (showLevels) updateLevelsPage();
  updateHeader();
}

document.getElementById("navPlay").addEventListener("click", () => showPage("play"));
document.getElementById("navLevels").addEventListener("click", () => showPage("levels"));
document.getElementById("levelsShortcut").addEventListener("click", event => {
  event.preventDefault();
  showPage("levels");
});
document.getElementById("levelsPlayButton").addEventListener("click", () => {
  showPage("play");
  startGame();
});

window.addEventListener("resize", () => {
  if (gameState === "playing" || gameState === "paused") {
    const rect = playfield.getBoundingClientRect();
    basket.style.left = `${basketX * rect.width - basket.offsetWidth / 2}px`;
  } else {
    centerBasket();
  }
});

centerBasket();
updateHUD();
updateLevelHUD();
updateLeaderboard();
updateGemAchievements();
updateHeader();
