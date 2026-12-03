import { defaultProject } from "../types/project";
import type { ProjectState, TextLayer } from "../types/project";

export type ProjectStore = {
  project: ProjectState;
  past: ProjectState[];
  future: ProjectState[];
  update: (next: ProjectState) => void;
  undo: () => void;
  redo: () => void;
};

export function createProjectStore(initial = defaultProject()): ProjectStore {
  let project = structuredClone(initial);
  let past: ProjectState[] = [];
  let future: ProjectState[] = [];
  return {
    get project() { return project; },
    get past() { return past; },
    get future() { return future; },
    update(next) { past = [...past, structuredClone(project)].slice(-100); project = structuredClone(next); future = []; },
    undo() { if (!past.length) return; future = [structuredClone(project), ...future]; project = past.at(-1)!; past = past.slice(0, -1); },
    redo() { if (!future.length) return; past = [...past, structuredClone(project)]; project = future[0]; future = future.slice(1); },
  };
}

export const newTextLayer = (): TextLayer => ({
  type: "text", id: crypto.randomUUID(), name: "Texto", text: "Tu texto aquí", fontFamily: "sans-serif", fontSize: 64,
  color: "#ffffff", x: 50, y: 18, scale: 1, rotation: 0, opacity: 1, letterSpacing: 0, shadow: 8, blur: 0, reactive: false,
});
