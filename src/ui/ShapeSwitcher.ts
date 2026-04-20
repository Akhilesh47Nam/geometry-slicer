import type { ShapeType } from "../mesh/primitives";

/**
 * ShapeSwitcher
 * -------------
 * Wires the bottom shape-selector button bar.
 * Calls `onSwitch` when the user picks a new shape.
 */
export class ShapeSwitcher {
  private buttons: NodeListOf<HTMLButtonElement>;
  private infoShape: HTMLElement | null;

  onSwitch?: (shape: ShapeType) => void;

  constructor() {
    this.buttons = document.querySelectorAll<HTMLButtonElement>(".shape-btn");
    this.infoShape = document.getElementById("info-shape");

    this.buttons.forEach((btn) => {
      btn.addEventListener("click", () => this.select(btn));
    });
  }

  private select(btn: HTMLButtonElement): void {
    this.buttons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");

    const shape = (btn.dataset["shape"] ?? "cube") as ShapeType;

    if (this.infoShape) {
      this.infoShape.textContent =
        shape.charAt(0).toUpperCase() + shape.slice(1);
    }

    this.onSwitch?.(shape);
  }

  /** Programmatically activate a shape button (e.g. on reset) */
  setActive(shape: ShapeType): void {
    this.buttons.forEach((btn) => {
      const match = btn.dataset["shape"] === shape;
      btn.classList.toggle("active", match);
    });
    if (this.infoShape) {
      this.infoShape.textContent =
        shape.charAt(0).toUpperCase() + shape.slice(1);
    }
  }

  getActive(): ShapeType {
    for (const btn of Array.from(this.buttons)) {
      if (btn.classList.contains("active")) {
        return (btn.dataset["shape"] ?? "cube") as ShapeType;
      }
    }
    return "cube";
  }
}
