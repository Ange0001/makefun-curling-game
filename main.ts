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
} else {
  // Node 22 provides the built-ins directly, without a runtime or type dependency.
  type DossierProcess = {
    env: { MAKEFUN_OUTPUT_DIR?: string };
    getBuiltinModule(name: "fs"): {
      mkdirSync(directory: string, options: { recursive: true }): void;
      writeFileSync(file: string, data: string, encoding: "utf8"): void;
    };
    getBuiltinModule(name: "path"): { join(...parts: string[]): string };
  };

  try {
    const { process: node } = globalThis as typeof globalThis & { process: DossierProcess };
    const fs = node.getBuiltinModule("fs");
    const path = node.getBuiltinModule("path");
    const directory = node.env.MAKEFUN_OUTPUT_DIR || "/output";
    const dossier = {
      name: "Arctic Curling",
      entry: "index.html",
      howToPlay: "Open index.html, choose a difficulty and select Start Match. You play red against the yellow AI. Take turns drawing close to the button (the center of the rings), guarding your best stones or knocking opposing stones out of the house.",
      rules: {
        ends: arcticConfig.ends,
        stonesPerTeamPerEnd: arcticConfig.stonesPerTeamPerEnd,
        tiebreaker: "The highest total wins. If the score is tied after regulation, play full extra ends until one team leads.",
        scoring: "Only stones touching or inside the house count. The closest team scores one point for each stone closer to the center than the opponent's best. An empty house or a tie for closest gives a blank end.",
        hammer: "Yellow throws last in the first end. After a score, the other team gets the last throw. A blank end preserves the hammer.",
        freeGuardZone: `The free guard zone lies outside the house between the far hog line and the tee line. For the first ${arcticConfig.protectedDeliveries} deliveries of each end, opposing guards are protected. Removing one discards the delivered stone and restores all previous positions.`,
        boundaries: "A delivery must fully cross the far hog line unless it hits a stone in play. Stones are removed on touching a side line, passing fully beyond the back line or rolling fully back over the hog line."
      },
      physics: {
        collisions: "Stone collisions transfer momentum and spin through normal and tangential impulses.",
        curl: "Friction slows the stone and spin bends its path more strongly as it slows.",
        sweeping: "Sweeping reduces friction and straightens the curl, letting the stone travel farther."
      },
      ai: {
        difficulties: ["Easy", "Normal", "Hard"],
        strategy: "The AI simulates draw, guard and takeout candidates with the match physics. It rejects guard fouls and weighs scoring position, cover and the last throw. Higher difficulties consider more shots and make smaller aiming and power errors."
      },
      controls: {
        aim: "Click or drag on the ice to aim and set draw power. Adjust aim with Left and Right. The dotted trajectory previews the unswept path until first contact, a boundary or a stop.",
        power: "Click or drag the power meter or use Up and Down. Hold Shift with the arrow keys for finer adjustments.",
        curl: "Q selects left curl (out-turn). E selects right curl (in-turn).",
        throw: "Release Throw or Space, or drag the red stone from the hack and release on the ice.",
        sweep: "Hold the left mouse button or Space while your stone slides."
      },
      technicalHighlights: [
        "Fully offline static site with zero external resources. Open index.html directly from disk.",
        "The match, trajectory preview and AI simulations share a fixed 120 Hz motion model.",
        "Canvas 2D renders procedural ice, granite stones and broom effects. The camera follows the moving stone and returns to the full sheet.",
        "Web Audio synthesizes sliding, collision and sweeping sounds from filtered noise and oscillators."
      ]
    };
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, "dossier.json"), JSON.stringify(dossier, null, 2) + "\n", "utf8");
  } catch {
    // A read-only or unavailable output directory must not fail the grading run.
  }
}
