declare module 'pagedjs' {
  export class Previewer {
    constructor(options?: object);
    preview(content: string | Node, stylesheets: Array<Record<string, string> | string>, renderTo: Element): Promise<unknown>;
  }
}
