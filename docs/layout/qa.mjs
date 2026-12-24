import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {selectKind,writerOf,writeEntry} from '../amu/kinds.mjs';
const base=process.env.PW_FROM?pathToFileURL(resolve(process.env.PW_FROM)+'/').href:import.meta.url;
const {chromium}=createRequire(base)('playwright');
const URL0=process.env.BASE_URL||'http://127.0.0.1:4173/';
const widths=[320,360,375,390,430,560,768,920,921,1024,1200,1366,1600];
const out=process.env.QA_SHOTS_DIR||'./layout-shots';
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true});
let passes=0,failures=0;
for(const width of widths){
 const mobile=width<=920;
 const ctx=await browser.newContext({viewport:{width,height:720},locale:'ja-JP',timezoneId:'Asia/Tokyo',...(mobile?{isMobile:true,hasTouch:true,deviceScaleFactor:2}:{})});
 ctx.setDefaultTimeout(8000);
 await ctx.route('**/api/link-preview**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"title":"URL"}'}));
 const page=await ctx.newPage(),problems=[];
 try{
  await page.goto(URL0,{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:/新しいメモ/}).first().click();
  await page.waitForURL(/\/memos\//);
  await page.getByRole('textbox',{name:'メモのタイトル'}).fill('長いタイトルで操作ボタンが重ならないことを検証する');
  for(const [kind,value] of [['sentence','文字数が長いアウトラインと操作ボタンの重なりを確認する。'.repeat(2)],['sentence','二つ目のアウトライン'],['paragraph','本文の段落を追加する'],['word','https://example.com/path/long-123456789']])await writeEntry(page,kind,value);
  // 書きかけのときだけ「置く」と添える道具が出る。段落の書き口に書きかけを残し、その棚で重なりを測る
  await selectKind(page,'paragraph');await writerOf(page,'paragraph').fill('書きかけの段落');
  const formOverlap=await page.evaluate(()=>{
   const rects=sel=>[...document.querySelectorAll(sel)].map(e=>e.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
   const buttons=rects('.desk-host[data-kind="paragraph"] .entry-composer__submit'),meta=rects('.desk-host[data-kind="paragraph"] .entry-composer__meta-controls button');
   return {found:buttons.length,off:[...buttons,...meta].filter(r=>r.left<-1||r.right>innerWidth+1).length,hits:buttons.flatMap(a=>meta.filter(b=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))>24)).length};
  });
  if(!formOverlap.found)problems.push('書きかけの「置く」が見つからない');
  if(formOverlap.hits||formOverlap.off)problems.push('入力操作 '+JSON.stringify(formOverlap));
  if(mobile)await page.getByRole('tab',{name:/^アウトライン/}).first().click();
  const m=await page.evaluate(()=>{
   const R=e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,width:b.width,height:b.height}};
   const valid=e=>{if(!e)return false;const r=R(e),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'&&+s.opacity>0.1};
   const rects=sel=>[...document.querySelectorAll(sel)].filter(valid);
   const coll=(a,b)=>Math.max(0,Math.min(R(a).right,R(b).right)-Math.max(R(a).x,R(b).x))*Math.max(0,Math.min(R(a).bottom,R(b).bottom)-Math.max(R(a).y,R(b).y));
   const header=rects('.editor-header--shitate input,.editor-header--shitate button,.editor-header--shitate .back-link');
   const name=e=>e.getAttribute('aria-label')||e.textContent.trim().slice(0,15);
   const overlap=[];
   for(let i=0;i<header.length;i++)for(let j=i+1;j<header.length;j++)if(!header[i].contains(header[j])&&!header[j].contains(header[i])&&coll(header[i],header[j])>32)overlap.push([name(header[i]),name(header[j]),Math.round(coll(header[i],header[j]))]);
   const rail=document.querySelector('.entry-column--collapsed .entry-column__collapsed-rail');
   const label=rail?.querySelector('.entry-column__collapsed-label');
   const count=rail?.querySelector('.entry-column__collapsed-count');
   const chevron=rail?.querySelector('.entry-column__collapsed-chevron');
   const railOverlap=rail&&label&&count&&chevron?Math.max(coll(label,count),coll(label,chevron),coll(count,chevron)):0;
   const row=rects('.outline__item')[0],text=row?.querySelector('.outline__content'),actions=row?.querySelector('.outline__actions');
   const visibleActions=row?[...row.querySelectorAll('.outline__actions button')].filter(valid):[];
   const col=document.querySelector('.entry-column--sentence');
   const outOfColumn=col?[...col.querySelectorAll('.outline__content')].filter(e=>R(e).right>R(col).right+2).length:0;
   const clickable=[...header,...visibleActions];
   const offscreen=clickable.filter(x=>R(x).x<-1||R(x).right>innerWidth+1).map(name);
   return {width:innerWidth,scroll:document.documentElement.scrollWidth,overlap,rowOverlap:text&&actions?coll(text,actions):0,outOfColumn,railOverlap,mobileActions:visibleActions.length,offscreen};
  });
  if(m.scroll>m.width+2)problems.push('水平スクロール '+m.scroll+'/'+m.width);
  if(m.overlap.length)problems.push('ヘッダー '+JSON.stringify(m.overlap));
  if(m.rowOverlap>16)problems.push('行本文とボタン '+m.rowOverlap);
  if(m.outOfColumn)problems.push('アウトラインの本文が隣の列へはみ出す '+m.outOfColumn);
  if(m.railOverlap>4)problems.push('収納URLレール内の操作が重なる '+m.railOverlap);
  if(mobile&&m.mobileActions!==1)problems.push('行のメニュー数 '+m.mobileActions);
  if(m.offscreen.length)problems.push('画面外 '+m.offscreen.join(','));
  // 移り変わりが落ち着いた通常画面も保存。操作シートを開いた後の画像と混同しない。
  await page.waitForTimeout(380);
  await page.screenshot({path:resolve(out,'layout-'+width+'.png')});
  if(mobile){
   // 行を押すと編集と同時に操作バーが出る。「階層を1段下げる」が画面内にあり、押すと深さが変わる
   const item=page.locator('.outline__item[data-outline-id]').nth(1);
   const before=Number(await item.getAttribute('aria-level'));
   await item.locator('.outline__content').click({timeout:3000});
   const bar=page.getByRole('toolbar'),down=bar.getByRole('button',{name:'階層を1段下げる',exact:true});
   await down.waitFor({state:'visible'});
   const off=await bar.getByRole('button').evaluateAll(els=>els.filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.left<-1||r.right>innerWidth+1||r.top<-1||r.bottom>innerHeight+1)}).map(e=>e.getAttribute('aria-label')));
   if(off.length)problems.push('操作バーが画面外 '+off.join(','));
   await down.click({timeout:3000});
   await page.waitForTimeout(500);
   const after=Number(await page.locator('.outline__item[data-outline-id]').nth(1).getAttribute('aria-level'));
   if(after!==before+1)problems.push('「階層を1段下げる」で深さが変わらない '+before+'→'+after);
  }
  if(problems.length){failures++;console.error('NG',width,problems.join('; '));}
  else{passes++;console.log('OK',width,'overflow',m.scroll-m.width);}
 }catch(e){failures++;console.error('NG',width,String(e.stack||e).slice(0,850));try{await page.screenshot({path:resolve(out,'error-'+width+'.png')})}catch{}}
 finally{await ctx.close()}
}
await browser.close();
console.log('responsive-layout QA',passes,'passed',failures,'failed');
if(failures)process.exitCode=1;
