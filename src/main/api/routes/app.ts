import * as v from "valibot";

import { base } from "#main/api/context.ts";
import { THEMES } from "#main/shared.ts";

export default {
  /** Native chrome (title bar, menus, dialogs) follows the theme the renderer keeps. */
  setTheme: base.input(v.picklist(THEMES)).handler(({ input, context }) => {
    context.setTheme(input);
  }),
};
