import type { AppState, AppStateMachine } from "../core/AppStateMachine";

/**
 * HUD
 * ---
 * Owns all heads-up-display DOM updates:
 *   - Mode badge (NAVIGATE / CUT)
 *   - Mode toggle button label + style
 *   - Part count badge
 *   - Info panel (shape name, piece count)
 *
 * Listens to AppStateMachine transitions so it never needs to be called
 * manually from business logic — just call hud.init() and it self-updates.
 */
export class HUD {
  private modeBadge!: HTMLElement;
  private modeLabel!: HTMLElement;
  private modeToggleBtn!: HTMLButtonElement;
  private pieceCount!: HTMLElement;
  private infoParts!: HTMLElement;

  onToggleMode?: () => void;

  init(stateMachine: AppStateMachine): void {
    this.modeBadge = document.getElementById("mode-badge")!;
    this.modeLabel = document.getElementById("mode-label")!;
    this.modeToggleBtn = document.getElementById(
      "mode-toggle-btn",
    ) as HTMLButtonElement;
    this.pieceCount = document.getElementById("piece-count")!;
    this.infoParts = document.getElementById("info-parts")!;

    // Wire toggle button
    this.modeToggleBtn.addEventListener("click", () => this.onToggleMode?.());

    // Listen to state machine transitions
    stateMachine.onChange((prev, next) => this.onStateChange(prev, next));

    // Initialise to NAVIGATE visual
    this.setNavigateMode();
  }

  // ── State-driven updates ──────────────────────────────────────────────────

  private onStateChange(_prev: AppState, next: AppState): void {
    if (next === "CUT") {
      this.setCutMode();
    } else if (next === "NAVIGATE" || next === "DRAGGING") {
      this.setNavigateMode();
    }
  }

  private setCutMode(): void {
    this.modeLabel.textContent = "CUT";
    this.modeBadge.classList.add("cut-active");
    this.modeToggleBtn.classList.add("cut-mode");
    this.modeToggleBtn.innerHTML = `<span class="btn-icon">↩</span> Navigate`;
    document.getElementById("canvas")?.classList.add("cut-mode");
  }

  private setNavigateMode(): void {
    this.modeLabel.textContent = "NAVIGATE";
    this.modeBadge.classList.remove("cut-active");
    this.modeToggleBtn.classList.remove("cut-mode");
    this.modeToggleBtn.innerHTML = `<span class="btn-icon">✂</span> Cut Mode`;
    document.getElementById("canvas")?.classList.remove("cut-mode");
  }

  // ── Public update API ─────────────────────────────────────────────────────

  /** Call after every cut to refresh the piece counter */
  updatePartCount(count: number): void {
    if (this.infoParts) this.infoParts.textContent = String(count);

    const msg = count === 1 ? "1 piece" : `${count} pieces`;
    this.pieceCount.textContent = msg;
    this.pieceCount.classList.add("visible");

    // Auto-hide after 2 s
    clearTimeout((this as any)._hideTimer);
    (this as any)._hideTimer = setTimeout(() => {
      this.pieceCount.classList.remove("visible");
    }, 2000);
  }

  /** Call when the shape is reset so parts count goes back to 1 */
  resetPartCount(): void {
    this.updatePartCount(1);
    this.pieceCount.classList.remove("visible");
    if (this.infoParts) this.infoParts.textContent = "1";
  }
}
