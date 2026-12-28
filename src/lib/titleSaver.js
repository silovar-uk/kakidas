/**
 * 題名の保存を、最後に頼んだ題名を基準に進める。
 * 画面側の memo.title は保存が済むまで古いままなので、それと比べると「書いて、保存中に戻した」変更を
 * 「変わっていない」と見なして捨ててしまう。
 */
export function createTitleSaver(initialTitle) {
  let saved = initialTitle;
  let requested = initialTitle;
  let inFlight = 0;
  let last = Promise.resolve();

  return {
    /** 頼み済みの題名と同じなら書かず、その保存が済むのを待つ。 */
    save(title, write) {
      if (title === requested) return last;
      requested = title;
      inFlight += 1;
      last = (async () => {
        try {
          await write(title);
          saved = title;
        } catch (error) {
          if (requested === title) requested = saved;
          throw error;
        } finally {
          inFlight -= 1;
        }
      })();
      return last;
    },
    /** 保存先から届いた題名を画面に出してよいか。あとの保存を待つ間の、途中の題名は出さない。 */
    accept(title) {
      if (inFlight > 0 && title !== requested) return false;
      saved = title;
      requested = title;
      return true;
    },
  };
}
