import test from "node:test";
import assert from "node:assert/strict";
import { toggleOutlineEmphasis, outlineEmphasisSegments, stripOutlineEmphasis, splitOutlineHeading } from "../src/lib/outlineEmphasis.js";

test("Ctrl+B: 選択文字列が赤太文字のトークンになる",()=>{
 const next=toggleOutlineEmphasis("国内企業を分析",0,4);
 assert.equal(next.value,"**国内企業**を分析");
 assert.deepEqual([next.start,next.end],[2,6]);
 assert.deepEqual(outlineEmphasisSegments(next.value),[
   {text:"国内企業",emphasized:true},{text:"を分析",emphasized:false}
 ]);
});
test("選択箇所をもう一度Ctrl+Bで解除できる",()=>{
 const next=toggleOutlineEmphasis("**国内企業**を分析",2,6);
 assert.equal(next.value,"国内企業を分析");
 assert.deepEqual([next.start,next.end],[0,4]);
});
test("未選択時は項目全体を強調、再実行で解除",()=>{
 const first=toggleOutlineEmphasis("TAM推計",4,4);
 assert.equal(first.value,"**TAM推計**");
 assert.equal(toggleOutlineEmphasis(first.value,4,4).value,"TAM推計");
});
test("クリップボードへのコピー時にはマークアップを除去",()=>{
 assert.equal(stripOutlineEmphasis("**重要**です"),"重要です");
 assert.equal(stripOutlineEmphasis("通常テキスト"),"通常テキスト");
});
test("部分強調した行を、選択なしCtrl+Bで全行強調へ変える",()=>{
 assert.equal(toggleOutlineEmphasis("前**強調**後",0,0).value,"**前強調後**");
});

test("アウトラインの #・##・### は3段階の表示用見出し", () => {
  for (const [marker, level] of [["#", 1], ["##", 2], ["###", 3]]) {
    const source = marker + " 見出し";
    assert.deepEqual(splitOutlineHeading(source), {level, heading: "見出し", rest: ""});
    assert.equal(source, marker + " 見出し");
  }
  assert.deepEqual(splitOutlineHeading("## 見出し\n次の行"), {level: 2, heading: "見出し", rest: "\n次の行"});
});
test("タグ・スペースなし・4個以上の # は従来どおりの文字", () => {
  for (const source of ["#タグ", "##見出し", "##　見出し", "#### 見出し", "#", "#  ", "途中の # 見出し"]) {
    assert.deepEqual(splitOutlineHeading(source), {level: null, heading: source, rest: ""});
  }
});
test("見出しのCtrl+Bは接頭辞を保ち、解除しても元の見出しに戻る", () => {
  const source = "## 市場";
  const bold = toggleOutlineEmphasis(source, 0, 0);
  assert.deepEqual(bold, {value: "## **市場**", start: 5, end: 7});
  assert.equal(toggleOutlineEmphasis(bold.value, 0, 0).value, source);
  assert.equal(toggleOutlineEmphasis(source, 0, source.length).value, bold.value);
  assert.equal(toggleOutlineEmphasis("# 見出し\n本文", 0, 0).value, "# **見出し**\n本文");
});
