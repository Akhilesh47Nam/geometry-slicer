// State definitions
export type AppState = "TITLE" | "NAVIGATE" | "CUT" | "DRAGGING";

// Transition mapping & state manager
const VALID_TRANSITIONS: Record<AppState, AppState[]> = {
  TITLE: ["NAVIGATE"],
  NAVIGATE: ["CUT", "DRAGGING"],
  CUT: ["NAVIGATE"],
  DRAGGING: ["NAVIGATE"],
};

// Callback types
type StateChangeCallback = (prev: AppState, next: AppState) => void;
type StateEnterCallback = (prev: AppState) => void;
type StateExitCallback = (next: AppState) => void;

// AppStateMachine
export class AppStateMachine {
  private current: AppState = "TITLE";

  // global listeners - fired on every transition
  private onChangeListeners: StateChangeCallback[] = [];

  // per-state enter-exit listeners
  private onEnterListeners: Partial<Record<AppState, StateEnterCallback[]>> =
    {};
  private onExitListeners: Partial<Record<AppState, StateExitCallback[]>> = {};

  // Read current state
  getState(): AppState {
    return this.current;
  }

  is(state: AppState): boolean {
    return this.current === state;
  }

  // Transitions
  transition(next: AppState): boolean {
    const allowed = VALID_TRANSITIONS[this.current];

    if (!allowed.includes(next)) {
      console.warn(
        `[StateMachine] Invalid transition: ${this.current} → ${next}. ` +
          `Allowed: ${allowed.join(", ")}`,
      );
      return false;
    }

    const prev = this.current;

    // fire exit listeners for current state
    this.onExitListeners[prev]?.forEach((cb) => cb(next));

    this.current = next;

    // fire enter listeners for new state
    this.onEnterListeners[next]?.forEach((cb) => cb(prev));

    // fire global change listeners
    this.onChangeListeners.forEach((cb) => cb(prev, next));

    console.log(`[StateMachine] ${prev} → ${next}`);
    return true;
  }

  // Convenience transition methods
  start(): boolean {
    return this.transition("NAVIGATE");
  }

  enterCut(): boolean {
    return this.transition("CUT");
  }

  exitCut(): boolean {
    return this.transition("NAVIGATE");
  }

  enterDragging(): boolean {
    // can enter dragging from NAVIGATE
    if (this.current === "NAVIGATE") {
      return this.transition("DRAGGING");
    }
    return false;
  }

  exitDragging(): boolean {
    return this.transition("NAVIGATE");
  }

  toggleCut(): boolean {
    if (this.current === "CUT") return this.exitCut();
    if (this.current === "NAVIGATE") return this.enterCut();
    return false;
  }

  // Event listeners

  // fired on every state change
  onChange(cb: StateChangeCallback): void {
    this.onChangeListeners.push(cb);
  }

  // fired when a specific state is entered
  onEnter(state: AppState, cb: StateEnterCallback): void {
    if (!this.onEnterListeners[state]) {
      this.onEnterListeners[state] = [];
    }
    this.onEnterListeners[state]!.push(cb);
  }

  // fired when a specific state is exited
  onExit(state: AppState, cb: StateExitCallback): void {
    if (!this.onExitListeners[state]) {
      this.onExitListeners[state] = [];
    }
    this.onExitListeners[state]!.push(cb);
  }

  // Remove listeners
  offChange(cb: StateChangeCallback): void {
    this.onChangeListeners = this.onChangeListeners.filter((fn) => fn !== cb);
  }

  offEnter(state: AppState, cb: StateEnterCallback): void {
    this.onEnterListeners[state] = this.onEnterListeners[state]?.filter(
      (fn) => fn !== cb,
    );
  }

  offExit(state: AppState, cb: StateExitCallback): void {
    this.onExitListeners[state] = this.onExitListeners[state]?.filter(
      (fn) => fn !== cb,
    );
  }

  // Debug
  toString(): string {
    return `[StateMachine: ${this.current}]`;
  }
}
