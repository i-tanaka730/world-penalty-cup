/** Shot archetypes. Every number here feeds the ball simulation – nothing is display-only. */
export type ShotType = 'power' | 'curve' | 'knuckle' | 'chip' | 'control';
export const SHOT_TYPES: ShotType[] = ['power', 'curve', 'knuckle', 'chip', 'control'];

export interface ShotSpec {
  /** mean horizontal speed (m/s) at power 0 and 1 */
  speed: [number, number];
  /** 1-sigma placement error (m) at the goal for an average kicker with ideal power */
  spread: number;
  /** ideal power window */
  sweet: [number, number];
  /** side spin (rad/s), back(+)/top(-) spin (rad/s) */
  side: number; back: number;
  /** aerodynamic flutter acceleration (m/s²) for low-spin balls */
  flutter: number;
  /** which kicker ability adds to accuracy for this shot */
  skill: 'power' | 'curve' | 'chip' | 'accuracy';
}
export const SHOTS: Record<ShotType, ShotSpec> = {
  power: { speed: [20, 33], spread: 0.40, sweet: [0.6, 0.8], side: 4, back: 18, flutter: 0, skill: 'power' },
  curve: { speed: [17.5, 26], spread: 0.34, sweet: [0.55, 0.78], side: 125, back: 12, flutter: 0, skill: 'curve' },
  knuckle: { speed: [20, 30.5], spread: 0.32, sweet: [0.66, 0.84], side: 0, back: 0, flutter: 13, skill: 'power' },
  chip: { speed: [7.3, 11.2], spread: 0.27, sweet: [0.35, 0.6], side: 0, back: 42, flutter: 0, skill: 'chip' },
  control: { speed: [15.5, 23.5], spread: 0.22, sweet: [0.5, 0.8], side: 14, back: 10, flutter: 0, skill: 'accuracy' },
};
