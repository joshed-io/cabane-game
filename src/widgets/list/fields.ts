export type ListItem = string | { text: string; detail?: string; done?: boolean };
export type ListBody = { title?: string; items: ListItem[] };
