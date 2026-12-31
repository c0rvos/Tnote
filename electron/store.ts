import { DatabaseSync } from "node:sqlite";
import { Journal } from "../packages/core/journal";
export class Store extends Journal {
  constructor(path: string) {
    super(new DatabaseSync(path));
  }
}
