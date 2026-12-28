/** چند رنگِ یادداشت در `app.css` هست (`.board-note--0` تا `--5`). */
export const NOTE_TONES = 6;

/** رنگِ بوردِ بی‌تصویر. از شناسه، نه از نام: بیشترِ بوردها نامِ پیش‌فرضِ یکسان دارند و با تغییرِ نام هم رنگ نباید عوض شود. */
export function noteTone(boardId: string): number {
  let hash = 0;
  for (const char of boardId) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % NOTE_TONES;
}

export function noteLetter(title: string): string {
  return Array.from(title.trim())[0] ?? "ب";
}
