declare module 'vscode' {
  const vscode: any;
  export = vscode;
}

declare module '@github/copilot-sdk/extension' {
  export function createCanvas(def: any): any;
  export function defineWorkflow(def: any): any;
  export function joinSession(opts?: any): Promise<any>;
}

interface Window {
  __CONTEXTARIUM_STANDALONE__?: any;
  __CONTEXTARIUM_NARRATION__?: any;
  showSaveFilePicker?: (options?: any) => Promise<any>;
}

interface Error {
  statusCode?: number;
  status?: number;
  source?: string;
  stdout?: string | Buffer;
  stderr?: string | Buffer;
}
