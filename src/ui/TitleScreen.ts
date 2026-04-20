/**
 * TitleScreen
 * -----------
 * Manages the title / splash screen lifecycle.
 * Exposes an `onStart` callback so App can wire scene initialisation.
 */
export class TitleScreen {
  private el: HTMLElement;
  private startBtn: HTMLButtonElement;

  onStart?: () => void;

  constructor() {
    this.el = document.getElementById("title-screen")!;
    this.startBtn = document.getElementById("start-btn") as HTMLButtonElement;

    this.startBtn.addEventListener("click", () => this.handleStart());
  }

  private handleStart(): void {
    this.hide();
    this.onStart?.();
  }

  hide(): void {
    this.el.classList.add("hidden");
  }

  show(): void {
    this.el.classList.remove("hidden");
  }

  isVisible(): boolean {
    return !this.el.classList.contains("hidden");
  }
}
