export type PrintTransfer = {
  printHtml: (html: string) => Promise<void>;
  sharePdf: (html: string, fileName: string) => Promise<void>;
};
