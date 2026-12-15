const make = (rows) => rows.map(([depth,content])=>({depth,content}));
export const TEMPLATES = [
 {id:"shuhari",name:"守破離",aliases:["守破離","shuhari"],items:make([[0,"守｜前提・現状"],[1,"定義"],[1,"背景"],[1,"現状・既存事例"],[0,"破｜仮説・推論"],[1,"前提への疑問"],[1,"仮説"],[1,"反証・検証"],[0,"離｜応用・創造"],[1,"異業種・関連事例"],[1,"独自のアイデア"]])},
 {id:"argument",name:"論証",aliases:["論証","argument"],items:make([[0,"主張"],[0,"根拠"],[0,"論拠"],[0,"反証"],[0,"追加検証"]])},
 {id:"sora",name:"空雨傘",aliases:["空雨傘","sora"],items:make([[0,"空｜事実"],[0,"雨｜解釈"],[0,"傘｜行動"]])},
 {id:"five",name:"五設計",aliases:["五設計","ろろけせし","five"],items:make([[0,"論理設計"],[0,"論証設計"],[0,"検証設計"],[0,"説得設計"],[0,"視覚化設計"]])},
];
export function templateFromSlash(text) {
 const value=text.normalize("NFKC").trim().toLowerCase();
 if(!value.startsWith("/"))return null;
 return TEMPLATES.find(t=>t.aliases.includes(value.slice(1)))??null;
}
export function templateFromCommand(id){return TEMPLATES.find(t=>"template-"+t.id===id)??null;}
