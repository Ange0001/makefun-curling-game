// Arctic Curling — classic browser entry for the page defined in index.html.
// Team and difficulty values match the array indices used by game.js.
type Team = 0 | 1; // Red, yellow
type Difficulty = 0 | 1 | 2; // Easy, normal, hard
type TeamCounts = [red: number, yellow: number];
type Phase = "aim" | "thinking" | "slide" | "settle" | "result";
type RemovalReason = "" | "Side line" | "Back line" | "Hog line" | "Short of hog line";

interface ThrowParams {
  angle: number; // Radians from the center line
  power: number; // 0 to 100
  turn: -1 | 1; // Out-turn or in-turn
}

interface Stone {
  team: Team;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  rotation: number;
  touched: boolean;
  clearedHog: boolean;
  out: RemovalReason;
}

interface GameState {
  end: number;
  hammer: Team;
  team: Team;
  number: number; // Delivery number within this end
  phase: Phase;
  totals: TeamCounts;
  history: TeamCounts[];
  used: TeamCounts;
  stones: Stone[];
  stone: Stone | null;
  before?: Stone[];
  cpu?: ThrowParams & {
    type: "Draw" | "Guard" | "Takeout" | "Tap back";
    rating?: number;
  };
  feedback?: { title: string; detail?: string; warning?: boolean };
  fast: boolean;
  timer: number;
  clock: number;
  elapsed?: number;
  swept?: number;
}

interface GameConfig {
  canvas: { id: string; minWidth: number; height: number; maxAspect: number };
  ends: number;
  stonesPerTeamPerEnd: number;
  protectedDeliveries: number;
  initialHammer: Team;
  defaultDifficulty: Difficulty;
  sheet: {
    halfWidth: number;
    houseRadius: number;
    hogLine: number;
    nearHogLine: number;
    backLine: number;
    startY: number;
  };
  physics: {
    timeStep: number;
    stoneRadius: number;
    drag: number;
    sweepDragFactor: number;
    sweepCurlFactor: number;
    scoringTolerance: number;
  };
}

// Logical dimensions and simulation defaults mirror the standalone runtime.
const arcticConfig: GameConfig = {
  canvas: { id: "game", minWidth: 1120, height: 900, maxAspect: 2.45 },
  ends: 4,
  stonesPerTeamPerEnd: 8,
  protectedDeliveries: 5,
  initialHammer: 1,
  defaultDifficulty: 1,
  sheet: {
    halfWidth: 3.04,
    houseRadius: 2.05,
    hogLine: 4.75,
    nearHogLine: 12.7,
    backLine: -2.05,
    startY: 15
  },
  physics: {
    timeStep: 1 / 120,
    stoneRadius: 0.204,
    drag: 2.4,
    sweepDragFactor: 0.8,
    sweepCurlFactor: 0.32,
    scoringTolerance: 0.00001
  }
};

function startGame(): void {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startGame, { once: true });
    return;
  }

  // The static page already loads game.js. Never reset its canvas or start
  // another animation loop if that script is present or still loading.
  const runtimeURL = new URL("game.js", document.baseURI).href;
  for (let i = 0; i < document.scripts.length; i++) {
    if (document.scripts[i].src === runtimeURL) return;
  }

  const size = arcticConfig.canvas;
  const rink = document.getElementById(size.id);
  const controlsHost = document.getElementById("controls");
  const statusHost = document.getElementById("status");
  if (!(rink instanceof HTMLCanvasElement) || !controlsHost || !statusHost) {
    throw new Error("Arctic Curling requires the game canvas, controls and status elements.");
  }

  // Seed the logical canvas. The runtime handles pixel density and resizing.
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  rink.width = Math.max(size.minWidth, Math.round(size.height * Math.min(size.maxAspect, aspect)));
  rink.height = size.height;

  const runtime = document.createElement("script");
  runtime.src = runtimeURL;
  runtime.onerror = () => {
    runtime.remove();
    const message = "Could not load Arctic Curling. Keep game.js beside index.html.";
    controlsHost.textContent = message;
    statusHost.textContent = message;
  };
  // game.js calls boot() on evaluation and opens the title screen.
  document.head.appendChild(runtime);
}

if (typeof document !== "undefined") {
  startGame();
}
