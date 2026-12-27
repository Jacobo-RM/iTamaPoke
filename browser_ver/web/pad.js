// The three buttons on the shell, tamagotchi style:
//   A  moves the selection       (hold: next page / next keyboard row)
//   B  presses what is selected
//   C  goes back
// Everything on screen can still be touched directly. Each target is just a
// rectangle: B replays it through handleTap(), so the buttons can never do
// something a finger could not.

let padSel = -1;          // selected target, -1 = nothing highlighted
let padCtx = "";          // which screen the selection belongs to
let padUsedAt = -1e9;     // last button press; the idle highlight fades after it
let padHitAt = 0;         // throttles B in the reaction minigame
const PAD_FADE = 8000;

const padR = (x, y, w, h) => ({ x, y, w, h });
const padText = (es, en) => (fns.language() === 0 ? es : en);
const padGame = () => [BallGame, CatchGame, MemoGame, CleanGame, TypeGame][gameMode];

function padContext() {
  const now = performance.now();
  if (fns.awaitingStarter() !== 0) return "starter" + starterPage;
  if (screen === "dex") return dexScreen === "detail" ? "detail" : `dex${dexPage}/${dexFilter}`;
  if (screen === "card") return "card" + cardPage + (cardPage === 7 && expeditionTrainChoiceOpen ? "t" : "");
  if (screen === "battle") {
    if (fns.battleResolved() !== 0)
      return fns.battleCatchOffered() !== 0 && fns.battleCatchDone() === 0 ? "catch" : "result";
    return fns.battleAttackMenuOpen() !== 0 ? "attack" : "battle";
  }
  if (screen === "game") return "game" + gameMode;
  if (screen !== "idle") return screen;
  if (choice !== "none") return "choice";
  if (now < confirmUntil) return "confirm";
  if (fns.ceremony() !== 0) return "ceremony";
  if (now < feedMenuUntil) return "feed";
  if (fns.isEgg() !== 0) return "egg";
  if (fns.wantsEvolve() === 0 && fns.canRunaway() === 0 && fns.wantsFarewell() === 0 &&
      fns.wildPromptActive() !== 0) return "wild";
  return "idle";
}

function padTargets(c) {
  if (c.startsWith("starter")) {
    const n = Math.min(STARTER_ROWS, fns.starterCount() - starterPage * STARTER_ROWS);
    const t = [];
    for (let i = 0; i < n; i++) t.push(padR(70, starterRowY(i), 326, STARTER_ROW_H));
    t.push({ ...padR(183, 384, 100, 32), act: () => { starterPage = (starterPage + 1) % starterPageCount(); } });
    t.push(STARTER_LANG_PILL);
    return t;
  }
  if (c === "settings") return [SND_PILL, LANG_PILL];
  if (c === "gamemenu") return GAME_TILES;
  if (c === "detail") {
    const t = [{ ...padR(183, 388, 100, 24), act: () => { stopCry(); dexDetailPage = 1 - dexDetailPage; } }];
    const known = fns.dexRegistered(dexDetailDex) !== 0 || fns.dexCaught(dexDetailDex) !== 0;
    if (dexDetailPage === 0 && known && hasCry(dexDetailDex)) t.push(cryBtnRect());
    return t;
  }
  if (c.startsWith("dex")) {
    const t = [];
    const left = Math.min(16, dexFilteredCount() - dexPage * 16);
    for (let i = 0; i < left; i++)
      t.push(padR(GAL_X + (i % 4) * GAL_CELL, GAL_Y + Math.floor(i / 4) * GAL_CELL, 66, 66));
    t.push({ ...padR(150, 430, 166, 24), act: () => { dexPage = (dexPage + 1) % dexPageCount(); } });
    for (const p of DEX_FILTER_PILLS) t.push(padR(p.x, 70, p.w, 18));
    return t;
  }
  if (c.startsWith("card")) {
    if (c.endsWith("t")) return [0, 1, 2].map((i) => padR(76 + i * 108, 174, 104, 62));
    const t = [{ ...padR(130, 370, 206, 24), act: () => { cardPage = (cardPage + 1) % CARD_PAGE_COUNT; } }];
    if (cardPage === 0) t.push(padR(150, 320, 166, 24));
    if (cardPage === 3) t.push(padR(302, 30, 96, 26), padR(58, 296, 90, 32), padR(288, 296, 90, 32));
    if (cardPage === 4) t.push(padR(96, 290, 274, 36), padR(96, 332, 274, 36));
    if (cardPage === 7) {
      if (fns.expeditionReady() !== 0) t.push(padR(98, 98, 270, 48));
      else {
        if (fns.expeditionActive() === 0) for (const x of EXP_TILE_X) t.push(padR(x, 94, 106, 54));
        for (const [x, y] of EXP_ITEM_POS) t.push(padR(x, y, 172, 54));
      }
    }
    return t;
  }
  if (c === "keyboard") {
    const kh = kbKorean ? 42 : KB_H, t = [];
    for (let i = 0; i < kbSlots(); i++) {
      if (i >= kbCount() && i < kbSlots() - 2) continue;
      t.push(padR(KB_X + (i % KB_COLS) * KB_W, KB_Y + Math.floor(i / KB_COLS) * kh, KB_W - 4, kh - 4));
    }
    t.push(KB_LANG_PILL);
    return t;
  }
  if (c === "battle") return [padR(60, 357, 104, 56), padR(181, 357, 104, 56), padR(302, 357, 104, 56), padR(186, 104, 94, 30)];
  if (c === "attack") return [padR(68, 294, 162, 56), padR(236, 294, 162, 56)];
  if (c === "catch") return [padR(76, 392, 148, 56), padR(242, 392, 148, 56)];
  if (c === "result") return [padR(118, 392, 230, 60)];
  if (c === "game2") return [0, 1, 3, 2].map((i) => padR(MemoGame.padX[i] - 48, MemoGame.padY[i] - 48, 96, 96));
  if (c === "game3") {
    const t = [];
    for (let i = 0; i < 4; i++)
      t.push(CleanGame.alive[i] ? padR(CleanGame.x[i] - 26, CleanGame.y[i] - 26, 52, 52) : null);
    return t;
  }
  if (c === "game4") return [0, 1, 2].map((i) => padR(88, 210 + i * 60, 290, 48));
  if (c === "choice") return [padR(93, 206, 280, 52), padR(93, 268, 280, 52)];
  if (c === "confirm") return [RELEASE_NO, RELEASE_YES];
  if (c === "feed") return [0, 1, 2, 3].map((i) => padR(103 + i * 66, 290, 62, 60));
  if (c === "wild") return [padR(93, 226, 280, 44), padR(93, 278, 280, 44)];
  if (c === "idle") {
    const t = [];
    if (fns.wantsEvolve() !== 0) t.push(EVO_BTN);
    else if (fns.canRunaway() !== 0 || fns.wantsFarewell() !== 0) t.push(FAR_BTN);
    const sleeping = fns.sleeping() !== 0;
    BUTTONS.forEach((b, i) => {
      if (!sleeping || i === 2) t.push(padR(b.x - TP.btnHalf, b.y - TP.btnHalf, TP.btnHalf * 2, TP.btnHalf * 2));
    });
    if (fns.expeditionHudState() !== 0) t.push(EXP_HUD);
    // These three are swipes for a finger, so they have nothing drawn on
    // the screen to highlight: a caption stands in for them.
    t.push({ label: padText("FICHA", "CARD"), act: () => { screen = "card"; cardPage = 0; } });
    t.push({ label: "DEX", act: () => { dexScreen = "grid"; dexPage = 0; dexFilter = 0; screen = "dex"; } });
    t.push({ label: padText("AJUSTES", "SETTINGS"), act: () => { screen = "settings"; } });
    return t;
  }
  return [];
}

// Drops a selection that belongs to a screen no longer showing.
function padSync() {
  const c = padContext();
  if (c !== padCtx) {
    padCtx = c;
    const live = performance.now() - padUsedAt < PAD_FADE;
    padSel = live && c !== "idle" ? 0 : -1;
  }
  if (c === "idle" && performance.now() - padUsedAt > PAD_FADE) padSel = -1;
  return c;
}

function padNext(targets, step) {
  const n = targets.length;
  if (!n) { padSel = -1; return; }
  let i = padSel < 0 ? 0 : (padSel + step) % n;
  for (let k = 0; k < n && !targets[i]; k++) i = (i + 1) % n;
  padSel = targets[i] ? i : -1;
}

function padPress(btn, held) {
  if (!Module) return;
  const now = performance.now();
  const c = padSync();
  padUsedAt = now;
  if (now < feedMenuUntil) feedMenuUntil = now + 6000;
  const targets = padTargets(c);

  if (screen === "game") {
    const g = padGame();
    if (btn === "C" || (g && g.overUntil !== 0)) {
      if (gameMode === 0) BallGame.running = false;
      screen = gameMode === 5 ? "card" : "idle";
      return;
    }
    if (btn === "B") {
      // Ball: hit it when it drops to the creature. Catch: be quick.
      if (gameMode === 0) { handleTap(BallGame.petX, 320); return; }
      if (gameMode === 1) {
        if (now - padHitAt < 300) return;
        padHitAt = now;
        handleTap(CatchGame.targetX, CatchGame.targetY);
        return;
      }
      if (gameMode === 5) { handleTap(TP.cx, TP.cy); return; }
      if (gameMode === 3 && !targets[padSel]) padNext(targets, 1);
    }
  }

  if (btn === "A") {
    if (held && c.startsWith("dex")) dexPage = (dexPage + 1) % dexPageCount();
    else if (held && c.startsWith("card") && !c.endsWith("t")) cardPage = (cardPage + 1) % CARD_PAGE_COUNT;
    else padNext(targets, held && c === "keyboard" ? KB_COLS : 1);
    if (c !== "game2") playSfx(0);
    return;
  }

  if (btn === "B") {
    if (c === "egg") { handleTap(TP.cx, 200); return; }
    if (padSel < 0 || !targets[padSel]) {
      if (c === "idle") handleTap(TP.cx, 200);   // nothing selected: a caress
      else padNext(targets, 1);
      return;
    }
    const t = targets[padSel];
    if (t.act) { playSfx(0); t.act(); } else handleTap(t.x + t.w / 2, t.y + t.h / 2);
    return;
  }

  // C: one step back. A running battle is left with its own button only.
  if (c.startsWith("starter") || c === "battle" || c === "catch" || c === "result") return;
  playSfx(0);
  if (c === "attack") Module._tp_battle_close_attack_menu();
  else if (c === "detail") { stopCry(); dexScreen = "grid"; }
  else if (c === "keyboard") screen = "card";
  else if (c === "choice") choice = "none";
  else if (c === "confirm") confirmUntil = 0;
  else if (c === "feed") feedMenuUntil = 0;
  else if (c === "wild") Module._tp_wild_dismiss();
  else if (c.endsWith("t") && screen === "card") expeditionTrainChoiceOpen = false;
  else if (screen !== "idle") screen = "idle";
  else padSel = -1;
}

function padDraw() {
  if (!Module) return;
  const c = padSync();
  if (padSel < 0) return;
  if (screen === "game" && padGame() && padGame().overUntil !== 0) return;
  const t = padTargets(c)[padSel];
  if (!t) return;
  ctx.save();
  if (typeof t.label === "string") {
    ctx.font = "bold 18px monospace";
    const w = ctx.measureText(`< ${t.label} >`).width + 32;
    ctx.fillStyle = "#ffb347";
    roundRect(TP.cx - w / 2, 112, w, 36, 18); ctx.fill();
    ctx.strokeStyle = "#1a1a1a"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#1a1a1a";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(`< ${t.label} >`, TP.cx, 131);
  } else {
    const r = c === "game2" ? t.w / 2 + 5 : 14;
    ctx.strokeStyle = "#1a1a1a"; ctx.lineWidth = 8;
    roundRect(t.x - 4, t.y - 4, t.w + 8, t.h + 8, Math.min(r, t.h / 2 + 4)); ctx.stroke();
    ctx.strokeStyle = "#ffb347"; ctx.lineWidth = 5;
    ctx.stroke();
  }
  ctx.restore();
}

{
  const drawScreen = draw;
  draw = function () { drawScreen(); padDraw(); };

  // A finger on the screen takes over from the buttons.
  canvas.addEventListener("pointerdown", () => { padSel = -1; padUsedAt = -1e9; });

  for (const btn of ["A", "B", "C"]) {
    const el = document.getElementById("btn" + btn);
    let timer = 0, held = false;
    el.addEventListener("pointerdown", () => {
      held = false;
      clearTimeout(timer);
      if (btn === "A") timer = setTimeout(() => { held = true; padPress("A", true); }, 500);
    });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"])
      el.addEventListener(ev, () => clearTimeout(timer));
    el.addEventListener("click", () => {
      if (held) { held = false; return; }
      padPress(btn, false);
    });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }
}
