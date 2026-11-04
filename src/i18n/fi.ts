import { FI_MENU } from './fi_menu';
import { FI_HUD } from './fi_hud';
import { FI_PANELS } from './fi_panels';
import { FI_GUIDE } from './fi_guide';
import { FI_BODY } from './fi_body';
import { FI_SIM } from './fi_sim';
import { FI_DATA } from './fi_data';
import { FI_ITEMS_A } from './fi_items_a';
import { FI_ITEMS_B } from './fi_items_b';
import { FI_ITEMS_C } from './fi_items_c';
import { FI_BOOKS } from './fi_books';

/**
 * Suomi (Finnish). UI keys mirror en.ts; `data.*` keys translate registry names and
 * `prompt.*` / `msg.*` keys translate fixed English texts made by the sim (keyed by
 * the English text itself). Item tables are compact `id: [name, description]` pairs.
 *
 * Terms: zombi, lauma (horde), selviytyjä, tavarat (inventory), barrikadi / laudoittaa,
 * lankku, naulat, aggregaatti (generator), tavaratila (trunk), hiipiä, juosta.
 */

type ItemTable = Readonly<Record<string, readonly [string, string?]>>;

function expandItems(...tables: ItemTable[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const table of tables) {
    for (const [id, [name, desc]] of Object.entries(table)) {
      out[`data.items.${id}.name`] = name;
      if (desc) out[`data.items.${id}.desc`] = desc;
    }
  }
  return out;
}

export const FI: Readonly<Record<string, string>> = {
  ...FI_MENU, ...FI_HUD, ...FI_PANELS, ...FI_BODY, ...FI_GUIDE, ...FI_SIM, ...FI_DATA,
  ...expandItems(FI_ITEMS_A, FI_ITEMS_B, FI_ITEMS_C, FI_BOOKS),
};
