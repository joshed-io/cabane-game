export type Source = {
  id: string;
  imageBlob: (path: string) => Promise<Blob>;
  write: (name: string, args: object) => Promise<void>;
};
