import type { Design } from "../plan/schema";
import { bench } from "./bench";
import { bookcase } from "./bookcase";
import { platformBed } from "./bed";
import { coffeeTable } from "./coffee";
import { consoleTable } from "./console";
import { nightstand } from "./nightstand";

/** Hand-authored reference designs, keyed by URL slug. */
export const SAMPLES: Record<string, () => Design> = {
  "slatted-oak-console-table": consoleTable,
  "birch-plywood-bookcase": bookcase,
  "farmhouse-entry-bench": bench,
  "queen-platform-bed": platformBed,
  "mid-century-nightstand": nightstand,
  "pine-coffee-table": coffeeTable,
};
