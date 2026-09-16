export type PickedFile = {
  name: string;
  text: string;
};

export type SaveResult = 'shared' | 'downloaded' | 'saved';

export type FileTransfer = {
  saveTextFile: (fileName: string, content: string, mimeType: string) => Promise<SaveResult>;
  saveBinaryFile: (fileName: string, base64: string, mimeType: string) => Promise<SaveResult>;
  pickTextFile: () => Promise<PickedFile | null>;
};
