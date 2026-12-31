import test from 'node:test';
import assert from 'node:assert/strict';
import { purchaseStore, shopChange, shopTargets } from '../js/core/shops.js';
import { toTransaction, dedupe } from '../js/core/importer.js';
import { categorize } from '../js/core/categorize.js';

const row = (title, date='2026-03-16', amount=-2700, kind='ZAKUP KARTĄ') => ({
  accountId:'test', title, date, amount, description:kind+' · '+title, counterparty:'', raw:{'#Tytuł':title}
});
const bank = (title, date, amount, kind, rules=[]) => toTransaction(row(title,date,amount,kind),{importId:'test',rules});
const pepco = () => bank('PEPCO 701');

test('Jedna zmiana obejmuje różne oddziały, rachunki i miesiące oraz następny import',()=>{
  const a=pepco(), b={...bank('Pepco 002', '2025-11-02', -3400, 'BLIK ZAKUP'),accountId:'two'};
  const {put,undo}=shopChange({transactions:[a,b,bank('Action')],rules:[]},{...a,categoryId:'clothes',userEdited:true});
  assert.deepEqual(put.transactions.map(t=>t.id),[a.id,b.id]);
  assert.ok(put.transactions.every(t=>t.categoryId==='clothes' && !t.needsReview && t.confidence===1));
  assert.equal(put.transactions[1].fingerprint,b.fingerprint);
  assert.equal(dedupe([row('PEPCO 701')],put.transactions).duplicates.length,1);
  const next=bank('PEPCO 955', '2026-05-01', -900, 'BLIK ZAKUP', put.rules);
  assert.equal(next.categoryId,'clothes');
  assert.equal(next.needsReview,false);
  assert.deepEqual(undo.put.transactions,[a,b]);
  assert.deepEqual(undo.del.rules,[put.rules[0].id]);
});

test('OK przy bieżącej kategorii zatwierdza grupę i pozostawia Allegro Pay osobno',()=>{
  const a=bank('Allegro.pl'), b=bank('ALLEGRO'), pay=bank('AllegroPay');
  const {put}=shopChange({transactions:[a,b,pay],rules:[]},a);
  assert.equal(put.transactions.length,2);
  assert.ok(put.transactions.every(t=>!t.needsReview && t.categoryId==='shopping'));
  assert.equal(categorize(row('Allegro.pl'),put.rules).needsReview,false);
  assert.equal(categorize(row('Allegro Pay'),put.rules).needsReview,true);
  assert.equal(categorize(row('ALLEGROPAY'),put.rules).ruleId,undefined);
  assert.equal(categorize(row('Allegro',undefined,100,'POS ZWROT'),put.rules).type,'refund');
});

test('Przy zmianie reguły zostają wyjątki, podziały, operacje neutralne i demo',()=>{
  const a=pepco(), b=pepco();
  const others=[{userEdited:true}, {splits:[{amount:10}]}, {type:'transfer'}, {type:'loan'},
    {obligationId:'loan'}, {transferPairId:'linked'}, {demo:true}].map(p=>({...pepco(),...p}));
  const state={transactions:[a,b,...others],rules:[]};
  const first=shopChange(state,{...a,categoryId:'home',userEdited:true}).put;
  assert.equal(first.transactions.length,2);
  const {put,undo}=shopChange(first,{...first.transactions[1],categoryId:'child'});
  assert.equal(put.transactions.length,2);
  assert.equal(put.rules[0].id,first.rules[0].id);
  assert.deepEqual(undo.put.rules,first.rules);
  assert.ok(put.transactions.every(t=>t.categoryId==='child'));
  assert.equal(shopTargets(others,put.rules[0]).length,0);
  assert.equal(categorize({...row('PEPCO'),demo:true},put.rules).ruleId,undefined);
});

test('Reguła nie obejmuje zwrotów, przelewów na telefon ani ogólnych opisów',()=>{
  const a=pepco(), p2p=bank('Pepco',undefined,-100,'BLIK P2P-WYCHODZĄCY');
  const skip=[p2p,bank('Pepco',undefined,100,'POS ZWROT'),bank('Przelew'),bank('BLIK'),bank('PayU'),bank('')];
  for (const t of skip) assert.equal(purchaseStore(t),'');
  const {put}=shopChange({transactions:[a,...skip],rules:[]},a);
  assert.equal(put.transactions.length,1);
  assert.equal(categorize(p2p,put.rules).ruleId,undefined);
  assert.equal(categorize(row('PEPCO',undefined,-100,'PRZELEW WŁASNY'),put.rules).ruleId,undefined);
});

test('Zmiana nazwy nie gubi dopasowania, poprzednie zapisy reguły można cofnąć',()=>{
  const a=pepco(), old={id:'old',pattern:'Pepco',direction:'out',learned:true,categoryId:'clothes',priority:10};
  const {put,undo}=shopChange({transactions:[a],rules:[old]},{...a,merchant:'Moje Pepco',categoryId:'home'});
  assert.equal(put.rules[0].id,old.id);
  assert.equal(categorize(row('PEPCO 456'),put.rules).merchant,'Moje Pepco');
  assert.deepEqual(undo.put.rules,[old]);
  assert.equal(purchaseStore({...a,title:undefined,original:{raw:{'#Tytuł':'PEPCO 22'},description:'ZAKUP KARTĄ'}}),'Pepco');
});
