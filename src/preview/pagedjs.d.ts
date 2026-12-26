declare module 'pagedjs' {
  export class Previewer {
    constructor(options?: object);
    chunker: { hooks: { onPageLayout: { register(fn: (wrapper: unknown, token: unknown, layout: object) => void): void } } };
    preview(content: string | Node, stylesheets: Array<Record<string, string> | string>, renderTo: Element): Promise<unknown>;
  }
}
