export type TitleSaver = {
  save(title: string, write: (title: string) => Promise<unknown>): Promise<void>;
  accept(title: string): boolean;
};
export function createTitleSaver(initialTitle: string): TitleSaver;
