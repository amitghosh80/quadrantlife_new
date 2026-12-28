export type Quadrant = 1 | 2 | 3 | 4;

// Matches the labels used in the QuadrantLife web app (EditTaskModal).
export const QUADRANT_LABELS: Record<Quadrant, string> = {
  1: 'Do First',
  2: 'Schedule',
  3: 'Delegate',
  4: 'Eliminate',
};

export function toQuadrant(isUrgent: boolean, isImportant: boolean): Quadrant {
  if (isUrgent && isImportant) return 1;
  if (!isUrgent && isImportant) return 2;
  if (isUrgent && !isImportant) return 3;
  return 4;
}

export function fromQuadrant(quadrant: Quadrant): { is_urgent: boolean; is_important: boolean } {
  switch (quadrant) {
    case 1:
      return { is_urgent: true, is_important: true };
    case 2:
      return { is_urgent: false, is_important: true };
    case 3:
      return { is_urgent: true, is_important: false };
    case 4:
      return { is_urgent: false, is_important: false };
  }
}
