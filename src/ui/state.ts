import type { CardId } from '../config/cards';

/** View-only state shared by the map renderer and the side panel. */
export const ui = {
  selectedSpot: null as number | null,
  hoverSpot: null as number | null,
  previewCard: null as CardId | null,
};
