// milestones.js — STREAK MILESTONES (Kahoot's lesson: the streak COUNT motivates more than its bonus): the capture
// stamp names the streak at these counts, then every 5 after the last, and the HUD's number punches with it.
const STREAK_MILESTONES = [3, 5, 10];
export function isStreakMilestone(n) {
  return STREAK_MILESTONES.includes(n) || (n > 10 && n % 5 === 0);
}
