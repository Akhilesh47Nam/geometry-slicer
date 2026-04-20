import { AppStateMachine } from "./core/AppStateMachine";
import { SceneManager } from "./core/SceneManager";
import { InputHandler } from "./core/InputHandler";
import { CutManager } from "./cutting/CutManager";
import { TitleScreen } from "./ui/TitleScreen";
import { ShapeSwitcher } from "./ui/ShapeSwitcher";
import { HUD } from "./ui/HUD";
import type { ShapeType } from "./mesh/primitives";

/**
 * App
 * ---
 * Root composition root. Creates every system, wires them together, and
 * starts the render loop after the user clicks Start.
 *
 * Dependency graph:
 *
 *   AppStateMachine
 *       │
 *       ├─► HUD  (reacts to state changes via onChange listener)
 *       │
 *   SceneManager  ←──── ShapeSwitcher (calls scene.loadShape)
 *       │
 *   InputHandler  ←──── canvas mouse / keyboard events
 *       │
 *   CutManager    ←──── InputHandler delegates cut gestures
 *                └────► SceneManager (adds / removes MeshParts)
 *                └────► HUD (updates part count via onCutComplete)
 */
export class App {
  private stateMachine = new AppStateMachine();
  private scene = new SceneManager();
  private input = new InputHandler();
  private cutManager = new CutManager();
  private titleScreen = new TitleScreen();
  private shapeSwitcher = new ShapeSwitcher();
  private hud = new HUD();

  private canvas!: HTMLCanvasElement;
  private cutCanvas!: HTMLCanvasElement;
  private currentShape: ShapeType = "cube";

  init(): void {
    this.canvas = document.getElementById("canvas") as HTMLCanvasElement;
    this.cutCanvas = document.getElementById("cut-canvas") as HTMLCanvasElement;

    // ── HUD init (listens to state machine) ───────────────────────────────
    this.hud.init(this.stateMachine);
    this.hud.onToggleMode = () => this.stateMachine.toggleCut();

    // ── Title screen ──────────────────────────────────────────────────────
    this.titleScreen.onStart = () => this.onStart();

    // ── Shape switcher ────────────────────────────────────────────────────
    this.shapeSwitcher.onSwitch = (shape) => this.switchShape(shape);

    // ── State machine → InputHandler orbit lock ───────────────────────────
    this.stateMachine.onEnter("CUT", () => this.input.disableOrbit());
    this.stateMachine.onExit("CUT", () => this.input.enableOrbit());
    this.stateMachine.onEnter("DRAGGING", () => this.input.disableOrbit());
    this.stateMachine.onExit("DRAGGING", () => this.input.enableOrbit());

    // ── Global keyboard shortcuts (before scene starts) ───────────────────
    window.addEventListener("keydown", (e) => {
      if (this.stateMachine.is("TITLE")) return;
      if (e.key === "r" || e.key === "R") this.resetScene();
    });

    // ── Overlay canvas resize ─────────────────────────────────────────────
    this.resizeOverlay();
    window.addEventListener("resize", () => this.resizeOverlay());
  }

  // ── Called when user clicks START ─────────────────────────────────────────

  private onStart(): void {
    // Initialise WebGL scene
    this.scene.init(this.canvas);

    // Initialise cut manager (needs scene, input, state machine, overlay)
    this.cutManager.init(
      this.scene,
      this.input,
      this.stateMachine,
      this.cutCanvas,
    );

    // Initialise input (needs everything)
    this.input.init(
      this.canvas,
      this.stateMachine,
      this.scene,
      this.cutManager,
    );

    // Wire cut-complete callback → HUD
    this.cutManager.onCutComplete = (count) => {
      this.hud.updatePartCount(count);
    };

    // Load initial shape
    this.scene.loadShape(this.currentShape);
    this.hud.resetPartCount();

    // Transition state machine
    this.stateMachine.start();

    // Start render loop
    this.scene.start();
  }

  // ── Shape switching ───────────────────────────────────────────────────────

  private switchShape(shape: ShapeType): void {
    this.currentShape = shape;
    if (this.stateMachine.is("TITLE")) return; // scene not ready yet

    // Exit cut mode if active so we go back to NAVIGATE cleanly
    if (this.stateMachine.is("CUT")) this.stateMachine.exitCut();

    this.scene.loadShape(shape);
    this.hud.resetPartCount();
  }

  // ── Reset (R key) ─────────────────────────────────────────────────────────

  private resetScene(): void {
    if (this.stateMachine.is("CUT")) this.stateMachine.exitCut();
    this.scene.loadShape(this.currentShape);
    this.hud.resetPartCount();
    this.shapeSwitcher.setActive(this.currentShape);
  }

  // ── Overlay canvas sizing ─────────────────────────────────────────────────

  private resizeOverlay(): void {
    this.cutCanvas.width = window.innerWidth;
    this.cutCanvas.height = window.innerHeight;
  }
}
