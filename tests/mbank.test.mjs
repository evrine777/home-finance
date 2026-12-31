import test from 'node:test';
import assert from 'node:assert/strict';
import {readTable,guessMapping,isMBank} from '../js/core/csv.js';
import {buildRows,dedupe,toTransaction,pairTransfers,previewTotals} from '../js/core/importer.js';
import {summarize,bankFlows,buildLedger} from '../js/core/finance.js';
import {DEFAULT_CATEGORIES} from '../js/core/categories.js';
import {categorize} from '../js/core/categorize.js';

// Fikcyjne dane do sprawdzania formatu. Uruchom: node --test tests/mbank.test.mjs
const header = '#Data księgowania;#Data operacji;#Opis operacji;#Tytuł;#Nadawca/Odbiorca;#Numer konta;#Kwota;';
const rows = [
  "03.02.2025;1.02.2025;ZAKUP PRZY UŻYCIU KARTY;LIDL TEST;;'';-41;",
  "03.02.2025;2.02.2025;BLIK ZAKUP;MOJ.TAURON.TEST;;'';-20,6;",
  "2025-02-04;2025-02-03;PRZELEW;123;NJU MOBILE;'TEST-ACCOUNT';-10,15;",
  "04.02.2025;3.02.2025;BLIK P2P-PRZYCHODZĄCY;Przelew na telefon;;'';1 234,50;",
  "04.02.2025;4.02.2025;POS ZWROT;Zara.com;;'';15,15;",
  "04.02.2025;4.02.2025;PRZELEW;Świadczenie testowe;ZUS TEST;'TEST-ACCOUNT';78;",
  '05.02.2025;4.02.2025;ZAKUP PRZY UŻYCIU KARTY;"SKLEP; TESTOWY";;;-1,01;'
];
const parse = (data=rows,head=header) => {
  const csv = ['\ufeffHistoria','Okres;1.02.2025;123,45','',head,...data].join('\r\n');
  const t = readTable(new TextEncoder().encode(csv));
  const h=t.rows[t.headerIndex], map=guessMapping(h);
  const x = buildRows(t.rows,t.headerIndex,map);
  return {...x, map, h, list:x.rows.map(r=>({...r,accountId:'test'}))};
};
const txs = list => list.map(r=>toTransaction(r,{rules:[],importId:'test'}));
const state = transactions => ({transactions,refundLinks:[],categories:DEFAULT_CATEGORIES,obligations:[],overpayments:[],payments:[]});
test('mBank z metadanymi, dwiema datami i tytułem',()=>{
 const {map,h,list,errors}=parse();
 assert.ok(isMBank(h));assert.equal(list.length,7);assert.equal(errors.length,0);
 assert.deepEqual([map.date,map.description,map.title,map.counterparty,map.account,map.amount],[1,2,3,4,-1,6]);
 assert.equal(list[0].date,'2025-02-01');assert.equal(list[0].bookingDate,'2025-02-03');
 assert.ok(!JSON.stringify(list).includes('TEST-ACCOUNT'));
 assert.equal(list.at(-1).title,'SKLEP; TESTOWY');
 assert.deepEqual(previewTotals(list),{inflow:132765,outflow:7276,change:125489,plus:3,minus:4,from:'2025-02-01',to:'2025-02-04'});
});
test('sprzedawcy, zwrot POS, neutralny przychodzący BLIK i świadczenie',()=>{
 const items=txs(parse().list);
 assert.deepEqual(items.map(t=>t.type),['expense','expense','expense','pending','refund','income','expense']);
 assert.deepEqual(items.slice(0,6).map(t=>t.merchant),['Lidl','Tauron','nju mobile','BLIK na telefon','Zara','ZUS']);
 const s=state(items);const total=summarize(buildLedger(s,'2025-03-01'));
 assert.equal(total.expense,5761);assert.equal(total.income,7800);
 assert.deepEqual(bankFlows(s),{inflow:132765,outflow:7276});
 const a=items[3];assert.ok(a.needsReview);
 assert.equal(pairTransfers([a,{accountId:'other',type:'transfer',amount:-a.amount,date:a.date}]).length,0);
 s.refundLinks=[{refundId:a.id,expenseId:items[0].id,amount:2200}];
 assert.equal(summarize(buildLedger(s,'2025-03-01')).expense,3561);
});
test('ta sama data i kwota, różne sklepy, ponowienie i ręczna korekta',()=>{
 const {list}=parse([rows[0],rows[0].replace('LIDL','ZARA'),rows[0]]);
 const saved=txs(list); saved[0].merchant='Poprawione'; saved[0].userEdited=true;
 assert.equal(dedupe(list,saved).fresh.length,0);
 assert.equal(dedupe(list,[saved[0]]).fresh.length,2);
 assert.equal(dedupe([list[1]],[saved[0]]).duplicates.length,0);
 const newer={...list[0],bankId:'xx',balance:32};
 const prior=txs([{...list[0],bankId:'yy',balance:31}]);
 assert.equal(dedupe([newer],prior).fresh.length,1);
 assert.equal(dedupe([newer,newer],[]).fresh.length,1);
 const legacy={...saved[0],title:undefined, original:{...saved[0].original,description:'ZAKUP PRZY UŻYCIU KARTY'}};
 assert.equal(dedupe([list[0]],[legacy]).duplicates.length,1);
});
test('pusta data operacji, nieczytelne daty, waluty i błędne kwoty',()=>{
 const testRows = [rows[0].replace('1.02.2025',''), rows[1].replace('2.02.2025','####'),rows[2].replace('-10,15','6,00 EUR'),rows[0].replace('-41','1,2,3')];
 const {list, errors}=parse(testRows);
 assert.equal(list.length,1); assert.equal(list[0].date,'2025-02-03');assert.equal(list[0].dateFallback,true);
 assert.equal(errors.length,3);
 assert.equal(parse([rows[0]+'USD;'],header+'#Waluta;').list.length,0);
});
test('różne separatory i kwota w polskim formacie',()=>{
 for(const delimiter of [',',';','\t','|']){
  const head=header.split(';').map(h=>'"'+h+'"').join(delimiter);
  const row=rows[3].split(';').map(x=>'"'+x+'"').join(delimiter);
  const {list}=parse([row],head);
  assert.equal(list[0].amount,123450);
 }
});
test('odrębne sklepy i rozróżnienie BLIK P2P od zakupu',()=>{
 const c=(title,desc='ZAKUP KARTĄ')=>categorize({description:desc+' · '+title,title,amount:-100});
 for (const [title,name] of [['PEPCO 555','Pepco'],['ZARA 11','Zara'],['Rossmann','Rossmann'],['JMP S.A. BIEDRONKA','Biedronka'],['DOZ APTEKA','DOZ'],['BP-TEST','BP'],['LIVEKID TEST','LiveKid'],['ALLEGROPAY','Allegro Pay']]) assert.equal(c(title).merchant,name);
 assert.ok(c('Przelew na telefon','BLIK P2P-WYCHODZĄCY').needsReview);
 assert.equal(c('Lidl','BLIK ZAKUP').categoryId,'food');
 assert.equal(categorize({description:'POS ZWROT',amount:100}).type,'refund');
});
test('podział jednego zakupu na kategorie zachowuje jeden paragon',()=>{
 const [tx]=txs(parse().list); tx.splits=[{amount:100,categoryId:'food'},{amount:4000,categoryId:'other'}];
 assert.equal(summarize(buildLedger(state([tx]),'2025-03-01')).byMerchant.Lidl.count,1);
});
