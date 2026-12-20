// The tests run on Node, the Worker doesn't: only this one Node module is declared, so its types can't leak into src/.
declare module 'node:sqlite' {
  export type SQLInputValue = null | number | bigint | string;
  export class DatabaseSync {
    constructor(path: string);
    prepare(sql: string): { all(...values: SQLInputValue[]): unknown[]; get(...values: SQLInputValue[]): unknown };
  }
}
